// Detection (FR-SESS-07): play makes its own session. A command of its own, run by a listener after the
// line is stored, so a failure never loses the roll; at server start once more for the newest stretch
// (a crash in between, SESS §11).
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { defineCommand } from "../../commands/commands";
import { session, sessionDay } from "../../db/schema";
import { campaignOf } from "../scenes-map/rows";
import { buildSessions, dayStretch, type Read, type SessionSources } from "./build";
import { save, todayOf } from "./commands";

export const DETECT_SESSION = "sessions.detect";

/**
 * The newest stretch's play day when two players have a public line in it and no session, link or
 * set-aside holds the day; else null. Runs on every line: the stretch comes from the cache, then two
 * reads by key.
 */
export function undetectedDay(src: SessionSources, db: Read, campaignId: string): string | null {
  const last = src.stretches(db, campaignId).at(-1);
  const players = last && src.players(db, campaignId).get(last.fromN);
  if (!last || !players || players.ids.length < 2) return null;
  const { day } = dayStretch(last, players);
  const own = db
    .select({ id: session.id })
    .from(session)
    .where(and(eq(session.campaignId, campaignId), eq(session.date, day)))
    .get();
  if (own) return null;
  const held = db
    .select({ day: sessionDay.day })
    .from(sessionDay)
    .where(and(eq(sessionDay.campaignId, campaignId), eq(sessionDay.day, day)))
    .get();
  return held ? null : day;
}

/** Server only: the earliest upcoming session takes the day, else a new one with the suggested name. */
export const detectSession = (src: SessionSources) =>
  defineCommand({
    name: DETECT_SESSION,
    input: z.strictObject({}),
    roles: [],
    execute(_input, env): void {
      const cid = campaignOf(env.actor);
      const day = undetectedDay(src, env.tx, cid);
      if (day === null) return;
      const next = buildSessions(src, env.tx, cid, todayOf(env)).find((s) => s.upcoming);
      save(src, env, next ? { id: next.id, date: day } : { date: day });
    },
  });
