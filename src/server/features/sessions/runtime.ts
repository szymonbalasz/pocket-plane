// What this server last told clients about each campaign's sessions, so a change nobody commanded (a
// stretch that begins, a line or a stronghold hidden) is sent as before → after like any other: a
// session that stops being visible is then removed, and an upcoming one is never named.

import { GAME_LOG_ENTRY_TYPE } from "@shared/dice-roll-log/schemas";
import { CampaignActivated } from "@shared/events/campaign-management";
import { LOOT_ENTRY_TYPE } from "@shared/party-loot/schemas";
import { dayOf } from "@shared/session-timeline/days";
import { SESSION_TYPE, type SessionRecord } from "@shared/sessions/schemas";
import { visibleSpan } from "@shared/stats/rules";
import { STRONGHOLD_TYPE } from "@shared/strongholds/schemas";
import type { DispatchedEvent, RecordChange } from "../../events/types";
import type { Services } from "../../services";
import { campaignFeatures } from "../campaign-management/features";
import { statsMemory } from "../stats";
import { publicMoved } from "../stats/cache";
import { buildSessions, type Read, type SessionSources } from "./build";
import { REFRESH_SESSIONS } from "./commands";
import { DETECT_SESSION, undetectedDay } from "./detect";

export class SessionsRuntime {
  readonly sources: SessionSources;
  private known = new Map<string, SessionRecord[]>();
  /** What of the newest stretch decides days and plays: a line that leaves it alone costs no build. */
  private newest = new Map<string, string>();
  /** The date `known` was worked out for (SESS §9 Midnight). */
  private today: string;
  /** FR-SESS-19: campaigns whose upgrade failed at this start: no detection there until one works. */
  failed: ReadonlySet<string> = new Set();
  /** FR-SESS-07: only a server that runs detects; a fixture load makes its sessions itself. */
  private detecting = false;

  constructor(private readonly s: Services) {
    this.today = dayOf(s.clock.iso());
    // Asked for when used: stats registers its memory on its own.
    const cache = () => statsMemory(s).cache;
    this.sources = {
      stretches: (db, cid) => cache().sessions(db, cid),
      players: (db, cid) => cache().players(db, cid),
      features: (cid) => campaignFeatures(s.db, cid),
    };
  }

  records(db: Read, campaignId: string): SessionRecord[] {
    return buildSessions(this.sources, db, campaignId, dayOf(this.s.clock.iso()));
  }

  /** Server start, a campaign switch: clients load what is true now. */
  warm(campaignId: string): void {
    this.known.set(campaignId, this.records(this.s.db, campaignId));
    this.newest.set(campaignId, this.newestStretch(campaignId));
  }

  state(campaignId: string): { known: SessionRecord[]; now: SessionRecord[] } {
    const now = this.records(this.s.db, campaignId);
    return { known: this.known.get(campaignId) ?? now, now };
  }

  /** Server start: a detection a crash lost, then one after every line. */
  start(campaignId: string | null): void {
    this.detecting = true;
    if (campaignId === null) return;
    this.warm(campaignId);
    this.detect(campaignId);
  }

  /**
   * After a commit that changed `session` records: clients hold those now. Only those: another whose
   * derived part moved on meanwhile (its date came at midnight) is still to be sent.
   */
  committed({ event }: DispatchedEvent): void {
    const cid = event.campaignId;
    const known = cid === null ? undefined : this.known.get(cid);
    if (cid === null || !known) return;
    const changed = event.changes.filter((c) => c.type === SESSION_TYPE);
    if (changed.length === 0) return;
    const ids = new Set(changed.map((c) => c.id));
    const after = changed.flatMap((c) => (c.after === null ? [] : [c.after as SessionRecord]));
    this.known.set(cid, [...known.filter((s) => !ids.has(s.id)), ...after]);
  }

  /**
   * SESS §9 Midnight, every minute: on another date than the last one (a clock set back too) the
   * sessions that start or stop being upcoming are sent. A failure is tried again a minute later.
   */
  tick(): void {
    const today = dayOf(this.s.clock.iso());
    if (today === this.today) return;
    for (const cid of this.known.keys()) this.refresh(cid);
    this.today = today;
  }

  listen({ event }: DispatchedEvent): void {
    if (event.type === CampaignActivated.type) {
      // Every connection is closed by a switch: nobody holds the other campaigns' records.
      this.known.clear();
      this.warm(CampaignActivated.payload.parse(event.payload).campaignId);
      return;
    }
    const cid = event.campaignId;
    if (cid === null) return;
    const line = event.changes.some((c) => c.type === GAME_LOG_ENTRY_TYPE);
    if (!this.known.has(cid)) this.warm(cid);
    else if ((line && this.stretchMoved(cid)) || publicMoved(event.changes) || moves(event.changes))
      this.refresh(cid);
    if (line && this.detecting) this.detect(cid);
  }

  private detect(campaignId: string): void {
    // Its upgrade is still to come, and names the day's session after its recap (FR-SESS-19).
    if (this.failed.has(campaignId)) return;
    if (undetectedDay(this.sources, this.s.db, campaignId) === null) return;
    const actor = { role: "system" as const, playerId: null, campaignId };
    this.s.commands.run(DETECT_SESSION, {}, { actor });
  }

  /** Sends what differs from what clients hold. */
  refresh(campaignId: string): void {
    const actor = { role: "system" as const, playerId: null, campaignId };
    this.s.commands.run(REFRESH_SESSIONS, { campaignId }, { actor });
  }

  private stretchMoved(campaignId: string): boolean {
    const now = this.newestStretch(campaignId);
    const moved = this.newest.get(campaignId) !== now;
    this.newest.set(campaignId, now);
    return moved;
  }

  private newestStretch(campaignId: string): string {
    const { db } = this.s;
    const last = this.sources.stretches(db, campaignId).at(-1);
    if (!last) return "";
    const features = this.sources.features(campaignId);
    const first = (role: "dm" | "player") => visibleSpan(last, role, features)?.fromN ?? null;
    const firstAt = this.sources.players(db, campaignId).get(last.fromN)?.firstAt ?? null;
    return JSON.stringify([last.fromN, first("dm"), first("player"), firstAt]);
  }
}

/** A change outside the log that can change a `session` record: feature switches, hidden loot. */
function moves(changes: readonly RecordChange[]): boolean {
  const dmOnly = (x: unknown) => (x as { dmOnly?: boolean } | null)?.dmOnly;
  return changes.some(
    (c) =>
      c.type === "campaign" ||
      (c.type === LOOT_ENTRY_TYPE && c.before !== null) ||
      (c.type === STRONGHOLD_TYPE && dmOnly(c.before) !== dmOnly(c.after)),
  );
}
