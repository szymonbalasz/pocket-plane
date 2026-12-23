// Stats on read (FR-STATS-01–15, ADR-0059): the viewer filter first (players: the hub filter for
// a viewer with no `playerId`, public lines only; DM all; feature-tagged kinds skipped while off),
// then the pure formulas of `@shared/stats/rules`. Reads only, through the owners' read helpers.

import { tableSessions } from "@shared/session-timeline/table-sessions";
import { notPlayedYet } from "@shared/sessions/schemas";
import { campaignAwards, campaignRecords, campaignRows } from "@shared/stats/campaign";
import {
  fightRows,
  rollsForParty,
  type SessionBounds,
  type StatsCharacter,
  sessionAwards,
  sessionOf,
  type UnseenKind,
  unseenKindsOf,
  visibleSpan,
} from "@shared/stats/rules";
import {
  addLuck,
  fightHighlights,
  type LuckTally,
  luckRows,
  trophyCase,
} from "@shared/stats/rules-b";
import {
  type Award,
  DM_ONLY_SESSIONS_MAX,
  FIGHTS_MAX,
  type FightSummary,
  SESSIONS_MAX,
  type SessionAwards,
  type SessionRow,
  type StatsAwardsPayload,
} from "@shared/stats/schemas";
import { type SessionRef, sessionLabel } from "@shared/stats/session-ref";
import { and, eq, sql } from "drizzle-orm";
import { forbidden, invalid, notFound } from "../../commands/errors";
import type { Tx } from "../../db/client";
import { entity } from "../../db/schema";
import {
  type CombatFact,
  combatFacts,
  type FightRow,
  factRefs,
  fightActorIds,
  fightCombatants,
  fightsOf,
  ownedActors,
  ownedCombatantKey,
  publicFactEncounters,
  standingOf,
} from "../combat-tracker/stats-read";
import {
  entryVisible,
  lastEntryAt,
  nSpanOf,
  type RollFact,
  rollFacts,
  type StatsViewer,
} from "../dice-roll-log/stats-read";
import type { SessionPlay } from "../sessions/play";
import type { Partials } from "./partials";
import type { SessionsRead } from "./sessions-read";

type Read = Pick<Tx, "select" | "all">;

export interface StatsRead {
  db: Read;
  viewer: StatsViewer;
  campaignId: string;
}

/** FR-STATS-03: a fact counts for the viewer only if its line is visible to them. */
const visibleFacts = (v: StatsViewer, facts: readonly CombatFact[]) =>
  facts.filter((f) => entryVisible(v, { public: f.public, kind: f.entryKind }));

/** The DM's view with the viewer's features (what the DM counts that the viewer may not see). */
export const dmView = (v: StatsViewer): StatsViewer => ({ role: "dm", features: v.features });

/**
 * Sprint 10 BL-111 / sprint 12 BL-121 (FR-STATS-12, DM #343 / #353): a window's facts the viewer
 * counts (FR-STATS-03) and `unseen`: the kinds of party line the DM counts in it that this viewer
 * doesn't see (`unseenKindsOf`: dealt, healed, taken), so they don't get the awards those could
 * change. Existence only, never an amount, a name or a side: the same answer for every player.
 */
export function seenFacts(
  v: StatsViewer,
  all: readonly CombatFact[],
  chars: ReadonlyMap<string, StatsCharacter>,
): { facts: CombatFact[]; unseen: Set<UnseenKind> } {
  const facts = visibleFacts(v, all);
  const unseen = new Set<UnseenKind>();
  if (v.role === "dm" || facts.length === all.length) return { facts, unseen };
  const dm = dmView(v);
  for (const f of all) {
    const e = { public: f.public, kind: f.entryKind };
    if (!entryVisible(dm, e) || entryVisible(v, e)) continue;
    for (const k of unseenKindsOf(f, chars)) unseen.add(k);
  }
  return { facts, unseen };
}

/** A roll of a counted entry that isn't public, by a party character with a kept d20 (BL-121). */
export interface HiddenPartyRoll {
  rollId: string;
  n: number;
  encounterId: string | null;
  category: string;
  actorId: string | null;
}

/**
 * BL-121: the rolls listed by counted entries in `fromN…toN` that aren't public (FR-DICE-72's
 * counting: not undone, not superseded; a feature-tagged kind only while it's on), by a party
 * character with a kept d20 (`rollsForParty`): what could change players' Most nat 20s / 1s. One
 * pass over the non-public entries only, read for players (never the DM). A roll a public entry
 * lists too is theirs: `rolledUnseen` drops the ones they count.
 */
export function hiddenPartyRolls(
  r: StatsRead,
  chars: ReadonlyMap<string, StatsCharacter>,
  fromN: number,
  toN: number,
): HiddenPartyRoll[] {
  const rows = r.db.all<{
    n: number;
    kind: string;
    encounterId: string | null;
    rollId: string;
    natural: number | null;
    category: string;
    actorKind: string;
    actorId: string | null;
  }>(sql`SELECT e.n AS n, e.kind AS kind, e.encounter_id AS encounterId, r.id AS rollId,
      r.natural AS natural, r.category AS category, r.actor_kind AS actorKind, r.actor_id AS actorId
    FROM game_log_entry e, json_each(e.roll_ids) j JOIN roll r ON r.id = j.value
    WHERE e.campaign_id = ${r.campaignId} AND e.undone = 0 AND e.superseded_by IS NULL
      AND e.public = 0 AND e.n BETWEEN ${fromN} AND ${toN} AND r.natural IS NOT NULL`);
  const dm = dmView(r.viewer);
  return rows
    .filter((x) => entryVisible(dm, { public: false, kind: x.kind }) && rollsForParty(x, chars))
    .map(({ rollId, n, encounterId, category, actorId }) => ({
      rollId,
      n,
      encounterId,
      category,
      actorId,
    }));
}

/** BL-121: a hidden party roll the viewer doesn't count (`seen`: their counted rolls). */
export function rolledUnseen(
  hidden: readonly HiddenPartyRoll[],
  seen: readonly { rollId: string }[],
): boolean {
  if (hidden.length === 0) return false;
  const ids = new Set(seen.map((x) => x.rollId));
  return hidden.some((x) => !ids.has(x.rollId));
}

export interface Fights {
  /** The viewer's fights, oldest `startedAt` first. */
  listed: FightRow[];
  /** The fight itself: the DM's encounter name; a player's "Fight 2 · Session 37". "" = not listed. */
  name(id: string): string;
  /** With the session it began in, for everyone: "Old Crypt · Session 37" (FR-SESS-20). */
  where(id: string): string;
}

/** Room left of a session's name in a fight label. */
const FIGHT_NAME_MAX = 64;

/**
 * FR-STATS-15: the DM lists every started / ended encounter under its name; a player only those
 * with a counted public fact, as "Fight N" (N by `startedAt` among them, OQ-STATS-19). Its session
 * (none → its date) is worked out when a label is asked for.
 */
export function fightsFor(r: StatsRead, sessions: SessionsRead): Fights {
  const dm = r.viewer.role === "dm";
  const all = fightsOf(r.db, r.campaignId);
  const withFact = dm ? null : publicFactEncounters(r.db, r.campaignId);
  const listed = withFact ? all.filter((f) => withFact.has(f.id)) : all;
  const index = new Map(listed.map((f, i) => [f.id, { f, n: i + 1 }]));
  const where = (id: string) => {
    const x = index.get(id);
    if (!x) return "";
    const name = dm ? x.f.name.slice(0, FIGHT_NAME_MAX) : `Fight ${x.n}`;
    return `${name} · ${sessions.whenOf(x.f)}`;
  };
  return { listed, where, name: dm ? (id) => index.get(id)?.f.name ?? "" : where };
}

const summaries = (f: Fights): FightSummary[] =>
  [...f.listed]
    .reverse()
    .slice(0, FIGHTS_MAX)
    .map((x) => ({ key: x.id, label: f.where(x.id), status: x.status }));

/** FR-STATS-52: a player's label for the started fight before it has a public fact. */
export const THIS_FIGHT_LABEL = "This fight";

/** FR-STATS-32: the categories a combatant's roll counts in its fight by. */
const FIGHT_ROLL_CATEGORIES: ReadonlySet<string> = new Set(["attack", "saving-throw"]);

/** FR-STATS-32: a fight's `n` span `startedAt…endedAt` (now while started) and its actors. */
interface FightScope {
  fromN: number;
  toN: number;
  actors: ReadonlySet<string>;
}

function fightScope(r: StatsRead, fight: FightRow): FightScope | null {
  if (!fight.startedAt) return null;
  const span = nSpanOf(r.db, r.campaignId, fight.startedAt, fight.endedAt);
  return span ? { ...span, actors: fightActorIds(r.db, fight.id) } : null;
}

/** FR-STATS-32: a roll in the fight's span counts in it (its entry's encounter, or its actor's). */
const inFight = (
  x: Pick<RollFact, "encounterId" | "category" | "actorId">,
  fight: FightRow,
  scope: FightScope,
) =>
  x.encounterId === fight.id ||
  (FIGHT_ROLL_CATEGORIES.has(x.category) && x.actorId !== null && scope.actors.has(x.actorId));

/**
 * FR-STATS-32: a fight's rolls: counted rolls in its `n` span `startedAt…endedAt` (now while
 * started) listed by an entry with its `encounterId`, plus attack / saving-throw rolls by its
 * combatants' actors.
 */
export function fightRolls(
  r: StatsRead,
  fight: FightRow,
  scope: FightScope | null = fightScope(r, fight),
): RollFact[] {
  if (!scope) return [];
  return rollFacts(r.db, r.viewer, r.campaignId, scope.fromN, scope.toN).filter((x) =>
    inFight(x, fight, scope),
  );
}

/**
 * `stats.query {scope: "fight"}`: the given fight (unknown or not listed → `not_found`), else the
 * started one, else the newest ended; none → `fight: null`. FR-STATS-52 (BL-69): a player's
 * default (and the started fight by id) is the started one even before a public fact, labelled
 * "This fight", and it heads the picker's list then (SB1 walkthrough). Sprint 8: + `highlights` per role (FR-STATS-31).
 */
export function fightStats(r: StatsRead, sessions: SessionsRead, encounterId: string | undefined) {
  const f = fightsFor(r, sessions);
  const started =
    r.viewer.role === "dm"
      ? undefined
      : fightsOf(r.db, r.campaignId).find((x) => x.status === "started");
  const pick = encounterId
    ? (f.listed.find((x) => x.id === encounterId) ??
      (started?.id === encounterId ? started : undefined))
    : (f.listed.find((x) => x.status === "started") ??
      started ??
      [...f.listed].reverse().find((x) => x.status === "ended"));
  if (encounterId && !pick) throw notFound("Fight not found");
  // FR-STATS-52: a player's started fight before a public fact heads the picker as "This fight".
  const unlisted = started && !f.listed.some((x) => x.id === started.id) ? started : undefined;
  const fights = unlisted
    ? [
        { key: unlisted.id, label: THIS_FIGHT_LABEL, status: unlisted.status },
        ...summaries(f),
      ].slice(0, FIGHTS_MAX)
    : summaries(f);
  if (!pick) return { fight: null, fights };
  const chars = characters(r.db, r.campaignId);
  const seen = seenFacts(r.viewer, combatFacts(r.db, { encounterId: pick.id }), chars);
  const facts = seen.facts;
  const scope = fightScope(r, pick);
  const rolls = fightRolls(r, pick, scope);
  // BL-121: a party roll of the fight (FR-STATS-32's rule) the DM counts and players don't see.
  if (r.viewer.role !== "dm" && scope) {
    const hidden = hiddenPartyRolls(r, chars, scope.fromN, scope.toN).filter((x) =>
      inFight(x, pick, scope),
    );
    if (rolledUnseen(hidden, rolls)) seen.unseen.add("rolled");
  }
  const combatants = fightCombatants(r.db, pick.id);
  // A started fight's duration runs to the newest entry (the same answer after a restart).
  const until = pick.endedAt ?? lastEntryAt(r.db, r.campaignId) ?? pick.startedAt;
  return {
    fight: {
      key: pick.id,
      label: f.where(pick.id) || THIS_FIGHT_LABEL,
      round: pick.round,
      status: pick.status,
      rows: fightRows(r.viewer.role, facts, combatants),
      highlights: fightHighlights({
        role: r.viewer.role,
        facts,
        rolls,
        characters: chars,
        round: pick.round,
        span: pick.startedAt ? { from: pick.startedAt, to: until } : null,
        standing: r.viewer.role === "dm" ? standingOf(r.db, pick.id) : [],
        unseen: seen.unseen,
      }),
    },
    fights,
  };
}

/** Sessions the viewer can list, ascending, with their clipped spans (FR-STATS-13). */
function listable(r: StatsRead, sessions: readonly SessionBounds[]) {
  return sessions.flatMap((s) => {
    const span = visibleSpan(s, r.viewer.role, r.viewer.features);
    return span ? [{ s, span }] : [];
  });
}

/**
 * `stats.query {scope: "sessions"}`, newest first (FR-TLINE-02): the newest 200 table sessions for
 * everyone, with the players' times in `table`, and for the DM the newest 100 of DM-only lines.
 * `olderTo` = when the newest table session left out ended.
 */
export function sessionsStats(r: StatsRead, sessions: readonly SessionBounds[]) {
  // Per-session fight counts from the counted facts the viewer sees (one read for all).
  const fights = new Map<SessionBounds, Set<string>>();
  for (const ref of factRefs(r.db, r.campaignId)) {
    if (!entryVisible(r.viewer, { public: ref.public, kind: ref.entryKind })) continue;
    const s = sessionOf(sessions, ref.n);
    if (!s) continue;
    let set = fights.get(s);
    if (!set) {
      set = new Set();
      fights.set(s, set);
    }
    set.add(ref.encounterId);
  }
  const all = tableSessions(sessions, r.viewer.features);
  const kept = all.slice(-SESSIONS_MAX);
  const tables = new Map(kept.map((t) => [t.fromN, { day: t.day, from: t.from, to: t.to }]));
  const older = all.at(-SESSIONS_MAX - 1);
  const isTable = new Set(all.map((t) => t.fromN));
  const list = listable(r, sessions);
  const dmOnly = new Set(
    list
      .filter(({ s }) => !isTable.has(s.fromN))
      .slice(-DM_ONLY_SESSIONS_MAX)
      .map(({ s }) => s.fromN),
  );
  const out: SessionRow[] = list
    .filter(({ s }) => tables.has(s.fromN) || dmOnly.has(s.fromN))
    .reverse()
    .map(({ s, span }) => ({
      fromN: s.fromN,
      toN: s.toN,
      from: span.from,
      to: span.to,
      fights: fights.get(s)?.size ?? 0,
      table: tables.get(s.fromN) ?? null,
    }));
  return { sessions: out, ...(older ? { olderTo: older.to } : {}) };
}

export function characters(db: Read, campaignId: string): Map<string, StatsCharacter> {
  const rows = db
    .select({ id: entity.id, name: entity.name, playerId: entity.ownerPlayerId })
    .from(entity)
    .where(and(eq(entity.campaignId, campaignId), eq(entity.kind, "character")))
    .all();
  return new Map(rows.map((c) => [c.id, c]));
}

// ---------- one session's numbers (SESS §6.1) ----------

/**
 * What counts for a session: its stretches, plus all of the fights moved in and none of those moved out
 * (FR-SESS-13). A `SessionPlay` is one.
 */
export interface PlayScope {
  stretches: readonly { fromN: number; toN: number }[];
  fightsIn: ReadonlySet<string>;
  fightsOut: ReadonlySet<string>;
}

/** One stretch alone (a derived session, FR-STATS-13). */
export const stretchScope = (s: { fromN: number; toN: number }): PlayScope => ({
  stretches: [s],
  fightsIn: new Set(),
  fightsOut: new Set(),
});

/** Every counted fact of the session, seen by the viewer or not, in log order. */
export function scopeFacts(r: StatsRead, p: PlayScope): CombatFact[] {
  const lines = p.stretches
    .flatMap(({ fromN, toN }) => combatFacts(r.db, { campaignId: r.campaignId, fromN, toN }))
    .filter((f) => !p.fightsIn.has(f.encounterId) && !p.fightsOut.has(f.encounterId));
  if (p.fightsIn.size === 0) return lines;
  const moved = [...p.fightsIn].flatMap((encounterId) => combatFacts(r.db, { encounterId }));
  return [...lines, ...moved].sort((a, b) => a.n - b.n);
}

type ScopedRoll = Pick<RollFact, "rollId" | "n" | "encounterId" | "category" | "actorId">;

/**
 * The session's rolls, each once: those `read` finds in its stretches but not in a fight moved out,
 * and those of the fights moved in (FR-STATS-32's rule, wherever their lines are), in log order.
 */
function scopeRolls<X extends ScopedRoll>(
  r: StatsRead,
  p: PlayScope,
  read: (fromN: number, toN: number) => X[],
): X[] {
  const out = new Map<string, X>();
  const add = (x: X) => {
    if (!out.has(x.rollId)) out.set(x.rollId, x);
  };
  if (p.fightsIn.size === 0 && p.fightsOut.size === 0) {
    for (const s of p.stretches) for (const x of read(s.fromN, s.toN)) add(x);
    return [...out.values()];
  }
  const moved = fightsOf(r.db, r.campaignId).flatMap((fight) => {
    const into = p.fightsIn.has(fight.id);
    if (!into && !p.fightsOut.has(fight.id)) return [];
    const scope = fightScope(r, fight);
    return scope ? [{ fight, scope, into }] : [];
  });
  const holds = (m: (typeof moved)[number], x: X) =>
    m.scope.fromN <= x.n && x.n <= m.scope.toN && inFight(x, m.fight, m.scope);
  const gone = moved.filter((m) => !m.into);
  for (const s of p.stretches)
    for (const x of read(s.fromN, s.toN)) if (!gone.some((m) => holds(m, x))) add(x);
  for (const m of moved)
    if (m.into) for (const x of read(m.scope.fromN, m.scope.toN)) if (holds(m, x)) add(x);
  return [...out.values()].sort((a, b) => a.n - b.n);
}

export interface ScopeNumbers {
  /** Every counted fact, seen or not: a fight's part is filtered from it (recap). */
  all: CombatFact[];
  /** The viewer's. */
  facts: CombatFact[];
  rolls: RollFact[];
  unseen: Set<UnseenKind>;
}

/**
 * A session's counted facts and rolls for the viewer, and BL-121's `unseen`: the kinds of party line
 * or roll in it the DM counts and they don't see.
 */
export function scopeNumbers(
  r: StatsRead,
  p: PlayScope,
  chars: ReadonlyMap<string, StatsCharacter>,
): ScopeNumbers {
  const all = scopeFacts(r, p);
  const { facts, unseen } = seenFacts(r.viewer, all, chars);
  const rolls = scopeRolls(r, p, rollReader(r));
  if (r.viewer.role !== "dm") {
    const hidden = scopeRolls(r, p, (fromN, toN) => hiddenPartyRolls(r, chars, fromN, toN));
    if (rolledUnseen(hidden, rolls)) unseen.add("rolled");
  }
  return { all, facts, rolls, unseen };
}

/** FR-STATS-12: the awards of a session's numbers, as the Session tab, the recap and Campaign count them. */
export const awardsOf = (
  r: StatsRead,
  x: ScopeNumbers,
  chars: ReadonlyMap<string, StatsCharacter>,
  fightLabel: (encounterId: string) => string,
): Award[] =>
  sessionAwards({
    role: r.viewer.role,
    facts: x.facts,
    rolls: x.rolls,
    characters: chars,
    fightLabel,
    unseen: x.unseen,
  });

/** `stats.query {scope: "session"}`: one session's awards for the viewer (FR-STATS-12). */
export function sessionStats(
  r: StatsRead,
  sessions: SessionsRead,
  ref: SessionRef = {},
): { session: SessionAwards | null } {
  const s = sessions.resolve(ref);
  if (!s) return { session: null };
  const chars = characters(r.db, r.campaignId);
  const x = scopeNumbers(r, s, chars);
  return {
    session: {
      sessionId: s.id,
      played: sessions.hasPlay(s),
      awards: awardsOf(r, x, chars, fightsFor(r, sessions).where),
    },
  };
}

/** FR-NOTE-48's payload: the session, its date and its label "Session 38 · 6 Dec". */
export const awardsPayload = (s: SessionPlay, thisYear: number): StatsAwardsPayload => ({
  sessionId: s.id,
  day: s.date,
  label: sessionLabel(s, thisYear),
});

/**
 * SESS §9: the session a DM shares or shows awards of. An upcoming one has nothing to show and players
 * must not learn of it.
 */
export function shareable(sessions: SessionsRead, sessionId: string): SessionPlay {
  const s = sessions.resolve({ sessionId }) as SessionPlay;
  if (sessions.isUpcoming(s.id)) throw invalid(notPlayedYet(s.name));
  return s;
}

// ---------- luck and trophies (sprint 8, FR-STATS-37–46) ----------

/**
 * Luck's counted rolls of `fromN…toN` (absent: the campaign), each marked `owned` when its actor is
 * an owned creature now (a pet entity, an owned token, an owned combatant by its line's encounter
 * and name): integrator ruling (SB0 gate pick 6), such rolls count nowhere.
 */
export const luckRolls = (r: StatsRead, fromN?: number, toN?: number): RollFact[] =>
  rollReader(r)(fromN, toN);

/** `luckRolls` for several ranges: the owned creatures are read once. */
function rollReader(r: StatsRead): (fromN?: number, toN?: number) => RollFact[] {
  let owned: ReturnType<typeof ownedActors> | null = null;
  return (fromN, toN) => {
    const rolls = rollFacts(r.db, r.viewer, r.campaignId, fromN, toN);
    owned ??= ownedActors(r.db, r.campaignId);
    const o = owned;
    for (const x of rolls) {
      if (x.actorId === null) continue;
      if (x.actorKind === "token") x.owned = o.tokens.has(x.actorId);
      else if (x.actorKind === "entity") {
        x.owned =
          o.entities.has(x.actorId) ||
          (x.encounterId !== null &&
            o.combatants.has(ownedCombatantKey(x.encounterId, x.actorId, x.actorName))) ||
          o.named.has(`${x.actorId}|${x.actorName}`);
      }
    }
    return rolls;
  };
}

/**
 * `stats.query {scope: "luck"}` (FR-STATS-40): one session (absent: the newest with play)
 * read now, or the campaign from the session partials (FR-STATS-46).
 */
export function luckStats(
  r: StatsRead,
  sessions: SessionsRead,
  partials: Partials,
  input: { sessionId?: string | undefined; campaign?: true | undefined },
) {
  const chars = characters(r.db, r.campaignId);
  if (input.campaign) {
    const all = partials.campaign(r, chars);
    if (all.pending)
      return { luck: { scope: "campaign" as const, pending: true as const, rows: [] } };
    return { luck: { scope: "campaign" as const, rows: luckRows(all.luck, chars, r.viewer.role) } };
  }
  const s = sessions.resolve({ sessionId: input.sessionId });
  if (!s) return { luck: { scope: "session" as const, rows: [] } };
  const tallies = new Map<string, LuckTally>();
  addLuck(tallies, scopeRolls(r, s, rollReader(r)), chars, r.viewer.role);
  return {
    luck: {
      scope: "session" as const,
      sessionId: s.id,
      rows: luckRows(tallies, chars, r.viewer.role),
    },
  };
}

/**
 * `stats.query {scope: "trophies", characterId}` (FR-STATS-42, -43): the DM any character, a player
 * only their own (else `forbidden`), campaign-wide from the session partials.
 */
export function trophiesStats(
  r: StatsRead,
  sessions: SessionsRead,
  partials: Partials,
  characterId: string,
  playerId: string | null,
) {
  const chars = characters(r.db, r.campaignId);
  const c = chars.get(characterId);
  if (!c) throw notFound("Character not found");
  if (r.viewer.role !== "dm" && (playerId === null || c.playerId !== playerId)) {
    throw forbidden("Only your own character's trophies");
  }
  const all = partials.campaign(r, chars);
  if (all.pending) return { trophies: { characterId, pending: true as const } };
  return {
    trophies: {
      characterId,
      ...trophyCase(
        all.trophies.get(characterId),
        all.luck.get(characterId),
        fightsFor(r, sessions).where,
        all.unseen,
      ),
    },
  };
}

// ---------- campaign (sprint 10 T3, FR-STATS-81–87) ----------

/**
 * `stats.query {scope: "campaign"}` (FR-STATS-81–84): the header (sessions with play the viewer sees,
 * FR-SESS-29; fights with a counted fact they see; monsters slain), the party's lifetime table and the
 * records from the stretch partials (FR-STATS-46, ADR-0062), and the awards won, per session.
 */
export function campaignStats(r: StatsRead, sessions: SessionsRead, partials: Partials) {
  const chars = characters(r.db, r.campaignId);
  const all = partials.campaign(r, chars);
  const wins = all.pending ? null : partials.wins(r, sessions, chars);
  if (all.pending || wins === null) return { campaign: { pending: true as const } };
  return {
    campaign: {
      sessions: sessions.list.filter((s) => sessions.hasPlay(s)).length,
      fights: all.fights.size,
      slain: all.slain,
      rows: campaignRows(all.trophies, all.luck, chars),
      records: campaignRecords(all.trophies, chars, fightsFor(r, sessions).where, all.unseen),
      awards: campaignAwards(wins, chars),
    },
  };
}
