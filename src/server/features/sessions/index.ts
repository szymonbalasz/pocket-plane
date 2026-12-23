// sessions (SESS, ADR-0084): record types `session` and `session-dm-note`; the DM's intents. The log
// stays the truth about what happened: a session holds a name, a date and what the DM moved.
import { SessionDmNoteSaved, SessionSaved, SessionsRefreshed } from "@shared/sessions/events";
import type { Feature, Services } from "../../services";
import { activeCampaign } from "../campaign-management/commands";
import { refreshSessions, saveDmNote, saveSession } from "./commands";
import { sessionDmNoteType, sessionType } from "./records";
import { SessionsRuntime } from "./runtime";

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
    r.event(SessionsRefreshed);
    r.recordType(sessionType((db, campaignId) => rt.records(db, campaignId)));
    r.recordType(sessionDmNoteType);
    r.command(saveSession(rt.sources), { intent: true });
    r.command(saveDmNote, { intent: true });
    r.command(refreshSessions((campaignId) => rt.state(campaignId)));
    r.afterCommit("sessions.known", (e) => rt.committed(e));
    r.listener("sessions.refresh", (e) => rt.listen(e));
    r.onStart("sessions", (s) => {
      const c = activeCampaign(s.db);
      if (c) rt.warm(c.id);
    });
  },
};
