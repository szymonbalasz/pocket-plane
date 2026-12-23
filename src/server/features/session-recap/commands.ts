// session-recap commands (RECAP §9): `recap.query` (DM, player) is read-only: no write, event, log
// row or `seq`, so the hub answers it in frame order (FR-RECAP-01). `recap.share` (DM) notifies
// all in one transaction with its log row (FR-RECAP-20). Results parse with the viewer's role
// schema (FR-RECAP-08).
import {
  type DmRecapResult,
  type PlayerRecapResult,
  RECAP_QUERY_INTENT,
  RECAP_SHARE_INTENT,
  RecapQueryInput,
  RecapShareInput,
  type RecapShareResult,
  recapShareText,
  SESSION_RECAP_KIND,
} from "@shared/session-recap/schemas";
import { dayOf } from "@shared/session-timeline/days";
import { sessionLabel } from "@shared/stats/session-ref";
import { type CommandEnv, defineCommand } from "../../commands/commands";
import { conflict } from "../../commands/errors";
import { activeCampaign } from "../campaign-management/commands";
import { campaignFeatures } from "../campaign-management/features";
import type { StatsViewer } from "../dice-roll-log/stats-read";
import { notify } from "../notifications";
import { lootHighWater } from "../party-loot/recap-read";
import type { SessionSources } from "../sessions/build";
import type { SessionCache } from "../stats/cache";
import { awardsPayload, type StatsRead, shareable } from "../stats/compute";
import { playStamp, SessionsRead } from "../stats/sessions-read";
import { recapBody, recapFor, recapOfLine, recapOfSession, sharedOf } from "./compose";
import type { RecapGate } from "./memo";

/** The actor's campaign (WS: the connection's; REST / system: the active one). */
function readOf(env: CommandEnv): StatsRead {
  const campaignId = env.actor.campaignId ?? activeCampaign(env.tx)?.id;
  if (!campaignId) throw conflict("No active campaign");
  const viewer: StatsViewer = {
    role: env.actor.role === "player" ? "player" : "dm",
    features: campaignFeatures(env.tx, campaignId),
  };
  return { db: env.tx, viewer, campaignId };
}

export function recapCommands(
  cache: () => SessionCache,
  sources: () => SessionSources,
  gate: RecapGate,
) {
  const stored = (r: StatsRead, env: CommandEnv) =>
    new SessionsRead(sources(), r, dayOf(env.ctx.clock.iso()));

  const query = defineCommand({
    name: RECAP_QUERY_INTENT,
    input: RecapQueryInput,
    roles: ["dm", "player"],
    execute({ n, ...ref }, env): DmRecapResult | PlayerRecapResult {
      const r = readOf(env);
      const sessions = stored(r, env);
      const s = n === undefined ? sessions.resolve(ref) : null;
      if (n === undefined && !s) return { recap: null };
      const of = s
        ? recapOfSession(sessions, s)
        : recapOfLine(r, cache().sessions(r.db, r.campaignId), n as number);
      const body = gate.answer({
        campaignId: r.campaignId,
        actorKey: `${r.campaignId}|${env.actor.role}|${env.actor.playerId ?? ""}`,
        // FR-RECAP-29: every player shares one entry (FR-RECAP-03).
        memoKey: `${s?.id ?? n}|${r.viewer.role}|${r.viewer.features.join(",")}`,
        // A new line that isn't a roll can still bring a stretch into the session, or out of it.
        stamp: `${lootHighWater(r.db, r.campaignId, of.loot)}|${s ? playStamp(s) : ""}`,
        now: env.ctx.clock.now(),
        compute: () => recapBody(sessions, of),
      });
      const shared = s ? sharedOf(sessions, s) : null;
      return { recap: recapFor(r.viewer.role, of.header, body, shared) } as
        | DmRecapResult
        | PlayerRecapResult;
    },
  });

  const share = defineCommand({
    name: RECAP_SHARE_INTENT,
    input: RecapShareInput,
    execute({ sessionId, note, omit }, env): RecapShareResult {
      const sessions = stored(readOf(env), env);
      const s = shareable(sessions, sessionId);
      const payload = {
        ...awardsPayload(s),
        ...(note ? { note } : {}),
        omit: omit ?? [],
      };
      const notificationId = notify(env, {
        kind: SESSION_RECAP_KIND,
        audience: "all",
        text: recapShareText(sessionLabel(s, sessions.thisYear)),
        payload,
      });
      return { notificationId };
    },
  });

  return { query, share };
}
