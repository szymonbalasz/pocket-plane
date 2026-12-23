// A viewer's stored sessions as stats, recap and product updates read them (SESS §6.1, §9), worked out
// once per query: which session a query means, which fights are listed where, and their labels.
import { SESSION_NOT_FOUND } from "@shared/sessions/schemas";
import { dayLabel, type SessionBounds, visibleSpan } from "@shared/stats/rules";
import { SESSION_GAP_MS } from "@shared/stats/schemas";
import { DAY_IN_NO_SESSION, type SessionRef } from "@shared/stats/session-ref";
import { notFound } from "../../commands/errors";
import { combatFacts, type FightRow, publicFactEncounters } from "../combat-tracker/stats-read";
import { entryVisible } from "../dice-roll-log/stats-read";
import { buildSessions, dayStretches, type SessionSources } from "../sessions/build";
import { plays, type SessionPlay } from "../sessions/play";
import type { StatsRead } from "./compute";

// biome-ignore lint/style/noRestrictedGlobals: parses a stored stamp, not a clock read.
const toMs = (iso: string): number => Date.parse(iso);

type Records = ReturnType<typeof buildSessions>;

export class SessionsRead {
  /** Those the viewer may know of, oldest first; the DM's hold the upcoming ones too. */
  readonly list: readonly SessionPlay[];
  private readonly byStretch = new Map<number, SessionPlay>();
  private readonly movedTo = new Map<string, SessionPlay>();
  private built: Records | null = null;

  constructor(
    private readonly src: SessionSources,
    readonly r: StatsRead,
    /** The server's date now. */
    readonly today: string,
  ) {
    const { db, campaignId, viewer } = r;
    this.list = plays(src, { db, campaignId, role: viewer.role, today });
    for (const s of this.list) {
      for (const b of s.stretches) this.byStretch.set(b.fromN, s);
      for (const id of s.fightsIn) this.movedTo.set(id, s);
    }
  }

  get thisYear(): number {
    return Number(this.today.slice(0, 4));
  }

  /** The `session` records: days, and what is upcoming. */
  records(): Records {
    this.built ??= buildSessions(this.src, this.r.db, this.r.campaignId, this.today);
    return this.built;
  }

  isUpcoming(id: string): boolean {
    return this.records().find((x) => x.id === id)?.upcoming === true;
  }

  /** The viewer sees something of its play: a line, or a fact of a fight moved there. */
  hasPlay(s: SessionPlay): boolean {
    if (s.stretches.length > 0) return true;
    if (s.fightsIn.size === 0) return false;
    if (this.r.viewer.role === "dm") return true;
    const seen = publicFactEncounters(this.r.db, this.r.campaignId);
    return [...s.fightsIn].some((id) => seen.has(id));
  }

  /** The newest session with play, or null. */
  newest(): SessionPlay | null {
    return this.list.findLast((s) => this.hasPlay(s)) ?? null;
  }

  /** The session `ref` names (none = the newest with play); one the viewer can't have: `not_found`. */
  resolve(ref: SessionRef): SessionPlay | null {
    if (ref.sessionId !== undefined) {
      const hit = this.list.find((s) => s.id === ref.sessionId);
      if (!hit) throw notFound(SESSION_NOT_FOUND);
      return hit;
    }
    if (ref.notice === undefined) return this.newest();
    const hit = this.ofNotice(ref.notice);
    if (!hit) throw notFound(DAY_IN_NO_SESSION);
    return hit;
  }

  /**
   * SESS §9: the session a notification means now: that one, else the one holding its day. The day can
   * be a guess, so only days and lines the viewer has count: a linked day of DM-only lines answers a
   * player as a day in no session does.
   */
  ofNotice(n: NonNullable<SessionRef["notice"]>): SessionPlay | null {
    const byId = this.list.find((s) => s.id === n.sessionId);
    if (byId) return byId;
    const day = n.day ?? (n.fromN === undefined ? undefined : this.dayOfLine(n.fromN));
    if (day === undefined) return null;
    const { role } = this.r.viewer;
    const id = this.records().find((x) => x[role].days.some((d) => d.day === day))?.id;
    return this.list.find((s) => s.id === id) ?? null;
  }

  private dayOfLine(n: number): string | undefined {
    const { role, features } = this.r.viewer;
    const hit = dayStretches(this.src, this.r.db, this.r.campaignId).find(
      (s) => s.bounds.fromN <= n && n <= s.bounds.toN,
    );
    return hit && visibleSpan(hit.bounds, role, features) ? hit.day : undefined;
  }

  /**
   * FR-SESS-06, by the facts the viewer sees: the session each fight began in (null = in none) and,
   * in order, those that list it. A fight moved by hand is listed in its session only.
   */
  placeOf(f: FightRow): { began: SessionPlay | null; listedIn: string[] } {
    const moved = this.movedTo.get(f.id);
    if (moved) return { began: moved, listedIn: [moved.id] };
    const stretches = this.stretchesOfFight(f);
    const first = stretches[0];
    const sessions = stretches.flatMap((b) => this.byStretch.get(b.fromN) ?? []);
    return {
      began: (first && this.byStretch.get(first.fromN)) ?? null,
      listedIn: [...new Set(sessions.map((s) => s.id))],
    };
  }

  /** Oldest first. A fight inside one stretch (nearly all) costs no read. */
  private stretchesOfFight(f: FightRow): SessionBounds[] {
    const all = this.src.stretches(this.r.db, this.r.campaignId);
    const start = toMs(f.startedAt);
    const end = f.endedAt === null ? Number.POSITIVE_INFINITY : toMs(f.endedAt);
    // Every fact lies between Start and End; a line joins a stretch that ended less than 6 h before.
    let i = all.findIndex((b) => b.toMs + SESSION_GAP_MS > start);
    if (i < 0) return [];
    const near = [all[i] as SessionBounds];
    for (i += 1; i < all.length; i++) {
      const next = all[i] as SessionBounds;
      if (toMs(next.from) > end) break;
      near.push(next);
    }
    if (near.length < 2) return near;
    const seen = combatFacts(this.r.db, { encounterId: f.id }).filter((x) =>
      entryVisible(this.r.viewer, { public: x.public, kind: x.entryKind }),
    );
    const held = near.filter((b) => seen.some((x) => b.fromN <= x.n && x.n <= b.toN));
    return held.length > 0 ? held : near.slice(0, 1);
  }

  /** FR-SESS-20: "Session 37", the session a fight began in; none → its date, "Tue 20 Oct". */
  whenOf(f: FightRow): string {
    return this.placeOf(f).began?.name ?? dayLabel(f.startedAt);
  }
}

/** What of a session's play decides its numbers: part of a memo's stamp. `grown` = by its last line too. */
export const playStamp = (s: SessionPlay, grown = false): string =>
  JSON.stringify([
    s.stretches.map((b) => (grown ? [b.fromN, b.toN] : b.fromN)),
    [...s.fightsIn].sort(),
    [...s.fightsOut].sort(),
  ]);
