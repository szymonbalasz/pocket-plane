// What this server last told clients about each campaign's sessions, so a change nobody commanded (a
// stretch that begins, a line or a stronghold hidden) is sent as before → after like any other: a
// session that stops being visible is then removed, and an upcoming one is never named.

import { GAME_LOG_ENTRY_TYPE } from "@shared/dice-roll-log/schemas";
import { CampaignActivated } from "@shared/events/campaign-management";
import { LogEntryHiddenSet } from "@shared/events/dice-roll-log";
import { LOOT_ENTRY_TYPE } from "@shared/party-loot/schemas";
import { dayOf } from "@shared/session-timeline/days";
import { SESSION_TYPE, type SessionRecord } from "@shared/sessions/schemas";
import { visibleSpan } from "@shared/stats/rules";
import { STRONGHOLD_TYPE } from "@shared/strongholds/schemas";
import type { DispatchedEvent, RecordChange } from "../../events/types";
import type { Services } from "../../services";
import { campaignFeatures } from "../campaign-management/features";
import { statsMemory } from "../stats";
import { buildSessions, type Read, type SessionSources } from "./build";
import { REFRESH_SESSIONS } from "./commands";

export class SessionsRuntime {
  readonly sources: SessionSources;
  private known = new Map<string, SessionRecord[]>();
  /** What of the newest stretch decides days and plays: a line that leaves it alone costs no build. */
  private newest = new Map<string, string>();

  constructor(private readonly s: Services) {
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

  /** After a commit that changed `session` records: they are what clients hold now. */
  committed({ event }: DispatchedEvent): void {
    const cid = event.campaignId;
    if (cid === null || !event.changes.some((c) => c.type === SESSION_TYPE)) return;
    this.warm(cid);
  }

  listen({ event }: DispatchedEvent): void {
    if (event.type === CampaignActivated.type) {
      this.warm(CampaignActivated.payload.parse(event.payload).campaignId);
      return;
    }
    const cid = event.campaignId;
    if (cid === null) return;
    if (!this.known.has(cid)) {
      this.warm(cid);
      return;
    }
    const line = event.changes.some((c) => c.type === GAME_LOG_ENTRY_TYPE);
    if (
      (line && this.stretchMoved(cid)) ||
      event.type === LogEntryHiddenSet.type ||
      moves(event.changes)
    )
      this.refresh(cid);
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
