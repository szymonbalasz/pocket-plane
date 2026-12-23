// sessions (SESS, ADR-0084): record types `session` and `session-dm-note`; the DM's intents. The log
// stays the truth about what happened: a session holds a name, a date and what the DM moved.
import {
  SessionDeleted,
  SessionDmNoteSaved,
  SessionMerged,
  SessionRelinked,
  SessionSaved,
  SessionsMade,
  SessionsRefreshed,
} from "@shared/sessions/events";
import type { Feature, Services } from "../../services";
import { activeCampaign } from "../campaign-management/commands";
import { refreshSessions, saveDmNote, saveSession } from "./commands";
import { detectSession } from "./detect";
import { deleteSession, mergeSession, relinkSession, sessionDays, setSessionRecap } from "./manage";
import { sessionDmNoteType, sessionType } from "./records";
import { SessionsRuntime } from "./runtime";
import { makeSessionsCommand, seedOldShape, upgradeCampaigns } from "./upgrade";

const runtimes = new WeakMap<Services, SessionsRuntime>();

/** This server's sessions (stats, recap and notes read their sources through it). */
export function sessionsOf(s: Services): SessionsRuntime {
  let rt = runtimes.get(s);
  if (!rt) {
    rt = new SessionsRuntime(s);
    runtimes.set(s, rt);
  }
  return rt;
}

export const sessions: Feature = {
  name: "sessions",
  register(r) {
    const rt = sessionsOf(r.services);
    r.event(SessionSaved);
    r.event(SessionDmNoteSaved);
    r.event(SessionMerged);
    r.event(SessionDeleted);
    r.event(SessionRelinked);
    r.event(SessionsRefreshed);
    r.event(SessionsMade);
    r.recordType(sessionType((db, campaignId) => rt.records(db, campaignId)));
    r.recordType(sessionDmNoteType);
    r.command(saveSession(rt.sources), { intent: true });
    r.command(saveDmNote, { intent: true });
    r.command(relinkSession(rt.sources), { intent: true });
    r.command(setSessionRecap(rt.sources), { intent: true });
    r.command(
      sessionDays(rt.sources, (cid) => rt.failed.has(cid)),
      { intent: true },
    );
    r.command(mergeSession(rt.sources), { intent: true });
    r.command(deleteSession(rt.sources), { intent: true });
    r.command(detectSession(rt.sources));
    r.command(makeSessionsCommand(rt.sources));
    r.command(seedOldShape);
    r.command(refreshSessions((campaignId) => rt.state(campaignId)));
    r.afterCommit("sessions.known", (e) => rt.committed(e));
    r.listener("sessions.refresh", (e) => rt.listen(e));
    // FR-SESS-19: before stats reads the campaign's play (its answers name the sessions).
    r.onStart(
      "sessions.upgrade",
      (s) => {
        rt.failed = upgradeCampaigns(s);
      },
      { before: "stats-sessions" },
    );
    r.onStart("sessions", (s) => rt.start(activeCampaign(s.db)?.id ?? null));
    r.everyMinute("sessions.midnight", () => rt.tick());
  },
};
