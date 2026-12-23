// Recap on read (FR-RECAP-01–18): one session, filtered per viewer before counting
// (FR-RECAP-03), composed only from stats' compute helpers and formulas (FR-RECAP-04, FR-STATS-78)
// plus the session's loot (FR-RECAP-14, FR-SESS-05). Nothing is stored.
//
// Split for the memo (FR-RECAP-29): `recapBody` (fights, party, loot, rolls, awards) is memoised;
// the header (label, span) and `shared` are read per query outside it.
import { labelAfterActor } from "@shared/dice-roll-log/actor-label";
import {
  DmRecap,
  OMITTABLE_SECTIONS,
  PlayerRecap,
  RECAP_FIGHTS_MAX,
  RECAP_LOOT_MAX,
  RECAP_ROLLS_MAX,
  type RecapCoins,
  type RecapLoot,
  type RecapPartyRow,
  type RecapShared,
  SESSION_RECAP_KIND,
  StoredRecapPayload,
} from "@shared/session-recap/schemas";
import { lootRanges } from "@shared/session-timeline/loot-ranges";
import { tableSessions } from "@shared/session-timeline/table-sessions";
import { lootAnchors } from "@shared/sessions/rules";
import { SESSION_NOT_FOUND } from "@shared/sessions/schemas";
import { dayLabel, type SessionBounds, sessionOf, visibleSpan } from "@shared/stats/rules";
import {
  addLuck,
  addTrophies,
  avgOf,
  fightHighlights,
  type LuckTally,
  luckKeyOf,
  type TrophyTally,
} from "@shared/stats/rules-b";
import { type Award, DM_DICE_KEY, type DmHighlights } from "@shared/stats/schemas";
import { noticeOf, sessionLabel } from "@shared/stats/session-ref";
import { and, desc, eq, inArray } from "drizzle-orm";
import { notFound } from "../../commands/errors";
import { gameLogEntry, notification, roll } from "../../db/schema";
import { type CombatFact, type FightRow, standingOf } from "../combat-tracker/stats-read";
import type { RollFact } from "../dice-roll-log/stats-read";
import { type LootScope, lootRows } from "../party-loot/recap-read";
import type { SessionPlay } from "../sessions/play";
import {
  awardsOf,
  characters,
  fightsFor,
  type PlayScope,
  type StatsRead,
  scopeNumbers,
  seenFacts,
  stretchScope,
} from "../stats/compute";
import type { SessionsRead } from "../stats/sessions-read";

// ---------- what a recap is of ----------

/** One recap's subject: a stored session, or (`n`) a derived session alone. */
export interface RecapOf {
  scope: PlayScope;
  loot: LootScope;
  session: SessionPlay | null;
  header: {
    sessionId?: string;
    label: string;
    played: boolean;
    span: { from: string; to: string } | null;
  };
}

const spanOf = (r: StatsRead, stretches: readonly SessionBounds[]) => {
  const only = stretches.length === 1 ? stretches[0] : undefined;
  const span = only ? visibleSpan(only, r.viewer.role, r.viewer.features) : null;
  return span ? { from: span.from, to: span.to } : null;
};

export const recapOfSession = (sessions: SessionsRead, s: SessionPlay): RecapOf => ({
  scope: s,
  loot: lootScope(sessions, s),
  session: s,
  header: {
    sessionId: s.id,
    label: sessionLabel(s, sessions.thisYear),
    played: sessions.hasPlay(s),
    span: spanOf(sessions.r, s.stretches),
  },
});

/** The derived session holding line `n`, as the Sessions tab lists them; one it doesn't: `not_found`. */
export function recapOfLine(r: StatsRead, all: readonly SessionBounds[], n: number): RecapOf {
  const s = sessionOf(all, n);
  const span = s ? spanOf(r, [s]) : null;
  if (!s || !span) throw notFound(SESSION_NOT_FOUND);
  const range = lootRanges(tableSessions(all, r.viewer.features)).find(
    (x) => x.session.fromN === s.fromN,
  );
  return {
    scope: stretchScope(s),
    loot: { sessionId: null, ranges: range ? [range] : [] },
    session: null,
    header: { label: dayLabel(span.from), played: true, span },
  };
}

/**
 * FR-SESS-05: a session's loot, by the same rule the clients label loot with: from each of its days
 * until the next session's, and the entries moved to it.
 */
function lootScope(sessions: SessionsRead, s: SessionPlay): LootScope {
  const anchors = lootAnchors(sessions.records().map((x) => x.dm));
  // biome-ignore lint/style/noRestrictedGlobals: a stored session's own midnight, not a clock read.
  const iso = (ms: number) => new Date(ms).toISOString();
  return {
    sessionId: s.id,
    ranges: anchors.flatMap((a, i) => {
      if (a.session.id !== s.id) return [];
      const next = anchors[i + 1];
      return [{ fromAt: iso(a.at), toAt: next ? iso(next.at) : null }];
    }),
  };
}

// ---------- share (per query) ----------

/** FR-RECAP-22: the session's newest share: the newest `session-recap` row that means it (SESS §9). */
export function sharedOf(sessions: SessionsRead, s: SessionPlay): RecapShared | null {
  const { db, campaignId } = sessions.r;
  const rows = db
    .select({ payload: notification.payload, at: notification.createdAt })
    .from(notification)
    .where(and(eq(notification.campaignId, campaignId), eq(notification.kind, SESSION_RECAP_KIND)))
    .orderBy(desc(notification.seq))
    .all();
  for (const row of rows) {
    const p = StoredRecapPayload.safeParse(row.payload);
    if (!p.success || sessions.ofNotice(noticeOf(p.data))?.id !== s.id) continue;
    return { note: p.data.note ?? null, omit: p.data.omit, at: row.at };
  }
  return null;
}

// ---------- body (memoised) ----------

/** The DM's body; players' is the same shape before their schema strips it (FR-RECAP-08). */
export interface RecapBody {
  fights: unknown[];
  fightsMore?: number;
  party: RecapPartyRow[];
  loot: RecapLoot;
  rolls: { rows: unknown[]; more?: number };
  awards: Award[];
}

const more = (total: number, max: number) => (total > max ? { more: total - max } : {});

/**
 * FR-RECAP-12, FR-SESS-06: one fight line: kills, downs and MVP from the session's part of the fight
 * (`part`: its counted facts, seen or not), rounds, duration and Still standing from the whole.
 */
function fightLine(
  r: StatsRead,
  f: FightRow,
  part: readonly CombatFact[],
  head: { label: string; continued: boolean },
  chars: ReturnType<typeof characters>,
) {
  // FR-STATS-03 + BL-111 / BL-121: the viewer's facts; players get no MVP while party damage is
  // unseen.
  const seen = seenFacts(r.viewer, part, chars);
  const h = fightHighlights({
    role: r.viewer.role,
    facts: seen.facts,
    unseen: seen.unseen,
    rolls: [],
    characters: chars,
    round: f.round,
    // An ended fight's Start → End; a running one shows "running" (no duration).
    span: f.endedAt ? { from: f.startedAt, to: f.endedAt } : null,
    standing: r.viewer.role === "dm" ? standingOf(r.db, f.id) : [],
  }) as DmHighlights;
  return {
    key: f.id,
    label: head.label,
    ...(head.continued ? { continued: true as const } : {}),
    status: f.status,
    rounds: f.round,
    duration: f.endedAt ? h.duration : null,
    mvp: h.mvp,
    kills: h.kills,
    downed: h.downed,
    ...(r.viewer.role === "dm" ? { standing: h.standing } : {}),
  };
}

/** FR-RECAP-13: party characters with a counted fact or roll, by Dealt (then name). */
function partyRows(
  trophies: ReadonlyMap<string, TrophyTally>,
  luck: ReadonlyMap<string, LuckTally>,
  chars: ReturnType<typeof characters>,
): RecapPartyRow[] {
  const ids = new Set([...trophies.keys(), ...luck.keys()].filter((id) => chars.has(id)));
  return [...ids]
    .map((id) => {
      const c = chars.get(id) as NonNullable<ReturnType<typeof chars.get>>;
      const t = trophies.get(id);
      const l = luck.get(id);
      return {
        characterId: id,
        name: c.name,
        playerId: c.playerId,
        dealt: t?.dealt ?? 0,
        kills: t?.kills ?? 0,
        downed: t?.downed ?? 0,
        healed: t?.healing ?? 0,
        nat20: l?.nat20 ?? 0,
        nat1: l?.nat1 ?? 0,
        avg: l ? avgOf(l) : null,
      };
    })
    .sort((a, b) => b.dealt - a.dealt || a.name.localeCompare(b.name));
}

const COIN_KEYS = ["cp", "sp", "ep", "gp", "pp"] as const;

/** FR-RECAP-14: ledger rows ≤ 60, then "+N more"; totals per coin and item name over all. */
function lootOf(r: StatsRead, scope: LootScope): RecapLoot {
  const rows = lootRows(r.db, r.campaignId, scope);
  const chars = characters(r.db, r.campaignId);
  const coins: RecapCoins = { cp: 0, sp: 0, ep: 0, gp: 0, pp: 0 };
  const items = new Map<string, { name: string; qty: number }>();
  const listed = rows.map((x) => {
    const c: RecapCoins = { cp: 0, sp: 0, ep: 0, gp: 0, pp: 0 };
    for (const k of COIN_KEYS) {
      c[k] = x.sign * x[k];
      coins[k] += c[k];
    }
    const isItem = x.kind === "item";
    if (isItem) {
      const key = x.text.toLowerCase();
      const t = items.get(key) ?? { name: x.text, qty: 0 };
      t.qty += x.sign * (x.qty ?? 1);
      items.set(key, t);
    }
    return {
      id: x.id,
      kind: isItem ? ("item" as const) : ("coins" as const),
      holder:
        x.side.kind === "character"
          ? {
              kind: "character" as const,
              characterId: x.side.characterId,
              name: chars.get(x.side.characterId)?.name ?? "",
            }
          : { kind: "party" as const },
      text: x.text,
      coins: c,
      ...(isItem ? { qty: x.sign * (x.qty ?? 1) } : {}),
    };
  });
  return {
    rows: listed.slice(0, RECAP_LOOT_MAX),
    ...more(listed.length, RECAP_LOOT_MAX),
    totals: { coins, items: [...items.values()] },
  };
}

/** FR-RECAP-15: counted nat 20s / 1s by luck's rule (players: party characters only). */
function notableRolls(
  r: StatsRead,
  rolls: readonly RollFact[],
  chars: ReturnType<typeof characters>,
) {
  const notable = rolls.filter((x) => {
    if (x.natural !== 20 && x.natural !== 1) return false;
    const key = luckKeyOf(x, chars);
    return key !== null && (key !== DM_DICE_KEY || r.viewer.role === "dm");
  });
  const shown = notable.slice(0, RECAP_ROLLS_MAX);
  // Two reads for ≤ 12 lines: the listing entries' ids (by `n`) and the rolls' labels.
  const entryIds = new Map(
    shown.length === 0
      ? []
      : r.db
          .select({ n: gameLogEntry.n, id: gameLogEntry.id })
          .from(gameLogEntry)
          .where(
            and(
              eq(gameLogEntry.campaignId, r.campaignId),
              inArray(
                gameLogEntry.n,
                shown.map((x) => x.n),
              ),
            ),
          )
          .all()
          .map((e) => [e.n, e.id] as const),
  );
  const labels = new Map(
    shown.length === 0
      ? []
      : r.db
          .select({ id: roll.id, label: roll.label, expression: roll.expression })
          .from(roll)
          .where(
            inArray(
              roll.id,
              shown.map((x) => x.rollId),
            ),
          )
          .all()
          .map((x) => [x.id, x.label ?? x.expression] as const),
  );
  return {
    rows: shown.map((x) => {
      const ch = x.actorId !== null ? chars.get(x.actorId) : undefined;
      return {
        id: entryIds.get(x.n) ?? x.rollId,
        name: ch && x.actorKind === "entity" ? ch.name : x.actorName,
        natural: x.natural as 20 | 1,
        // BL-162: the roll's stored actor name, the one its label was written with.
        label: labelAfterActor(labels.get(x.rollId) ?? "", x.actorName).slice(0, 120),
        ...(r.viewer.role === "dm" ? { hidden: !x.public } : {}),
      };
    }),
    ...more(notable.length, RECAP_ROLLS_MAX),
  };
}

/** FR-RECAP-12–16: the memoised part of one session's recap for one viewer class. */
export function recapBody(sessions: SessionsRead, of: RecapOf): RecapBody {
  const { r } = sessions;
  const chars = characters(r.db, r.campaignId);
  const x = scopeNumbers(r, of.scope, chars);
  const { facts, rolls } = x;
  // FR-RECAP-25: one `fightsFor` per query (labels, the session's fights, the awards' details).
  const fights = fightsFor(r, sessions);
  const here = new Set(facts.map((f) => f.encounterId));
  const inSession = fights.listed.filter((f) => here.has(f.id));
  const headOf = (f: FightRow) => ({
    label: fights.name(f.id),
    continued: of.session !== null && sessions.placeOf(f).listedIn.indexOf(of.session.id) > 0,
  });
  const trophies = new Map<string, TrophyTally>();
  addTrophies(trophies, facts, chars, r.viewer.role);
  const luck = new Map<string, LuckTally>();
  addLuck(luck, rolls, chars, r.viewer.role);
  return {
    fights: inSession.slice(0, RECAP_FIGHTS_MAX).map((f) =>
      fightLine(
        r,
        f,
        x.all.filter((y) => y.encounterId === f.id),
        headOf(f),
        chars,
      ),
    ),
    ...(inSession.length > RECAP_FIGHTS_MAX
      ? { fightsMore: inSession.length - RECAP_FIGHTS_MAX }
      : {}),
    party: partyRows(trophies, luck, chars),
    loot: lootOf(r, of.loot),
    rolls: notableRolls(r, rolls, chars),
    // BL-111 / BL-121: players' cards leave out each award an unseen line could change.
    awards: awardsOf(r, x, chars, fights.where),
  };
}

/**
 * FR-RECAP-08, -22: the recap for the viewer's role, parsed with its strict schema (a field it
 * lacks is a bug, never sent). Players' acks leave the sections the newest share omits out.
 */
export function recapFor(
  role: "dm" | "player",
  header: RecapOf["header"],
  body: RecapBody,
  shared: RecapShared | null,
): DmRecap | PlayerRecap {
  if (role === "dm") return DmRecap.parse({ ...header, ...body, shared });
  const omit = new Set(shared?.omit ?? []);
  const kept = Object.fromEntries(
    OMITTABLE_SECTIONS.filter((k) => !omit.has(k)).map((k) => [k, body[k]]),
  );
  return PlayerRecap.parse({
    ...header,
    fights: body.fights,
    ...(body.fightsMore ? { fightsMore: body.fightsMore } : {}),
    ...kept,
    shared,
  });
}
