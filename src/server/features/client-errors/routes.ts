// `POST /api/client-errors` (protocol §216, #489), mounted at /api: one `error` log line per report,
// nothing stored, nothing sent to other clients. Auth as compendium search (FR-CMP-13):
// `Bearer <DM secret>` or `Player <link token>`; the campaign doesn't have to be active, a page
// can fail on the waiting screen too.

import { redact } from "@shared/client-errors/redact";
import { CLIENT_ERRORS_PER_MINUTE, ClientErrorReport } from "@shared/client-errors/schemas";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { createMiddleware } from "hono/factory";
import { player } from "../../db/schema";
import { errorBody, jsonBody } from "../../http";
import type { Services } from "../../services";

const WINDOW_MS = 60_000;
/** Both texts at their limits, every character escaped (`\u0000`), and the rest. */
const MAX_BODY_BYTES = 32 * 1024;
const CREDENTIAL = /^(Bearer|Player)\s+(\S+)\s*$/i;

interface Reporter {
  /** Limit key: the DM, or one player. */
  key: string;
  /** In the log line. */
  who: string;
  /** What they signed in with: never in a line. */
  credential: string;
}
type Env = { Variables: { reporter: Reporter } };

/** One line: no line breaks, other control or invisible (e.g. right-to-left) characters. */
const oneLine = (s: string) =>
  s
    .replace(/\s*[\r\n\u2028\u2029]+\s*/g, " | ")
    .replace(/[\p{Cc}\p{Cf}]+/gu, " ")
    .trim();

function reporterAuth(s: Services) {
  return createMiddleware<Env>(async (c, next) => {
    const m = CREDENTIAL.exec(c.req.header("authorization") ?? "");
    const credential = m?.[2];
    if (!m?.[1] || !credential) {
      return c.json(errorBody("unauthorized", "DM secret or player link required"), 401);
    }
    if (m[1].toLowerCase() === "bearer") {
      const r = s.auth.checkDmSecret(credential);
      if (r === "throttled") {
        return c.json(errorBody("throttled", "Too many attempts. Try again in a minute."), 429);
      }
      if (r === "invalid") return c.json(errorBody("unauthorized", "Wrong DM secret"), 401);
      c.set("reporter", { key: "dm", who: "dm", credential });
    } else {
      const link = s.auth.resolvePlayerLink(credential);
      if (!link) return c.json(errorBody("unauthorized", "Unknown player link"), 401);
      const row = s.db
        .select({ name: player.name })
        .from(player)
        .where(eq(player.id, link.playerId))
        .get();
      c.set("reporter", { key: link.playerId, who: `player "${row?.name ?? "?"}"`, credential });
    }
    await next();
  });
}

export function clientErrorRoutes(s: Services) {
  /** Times of each person's reports in the last minute; in memory, like the login throttle. */
  const recent = new Map<string, number[]>();
  const allow = (key: string): boolean => {
    const now = s.clock.now();
    const times = (recent.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
    const ok = times.length < CLIENT_ERRORS_PER_MINUTE;
    if (ok) times.push(now);
    recent.set(key, times);
    return ok;
  };

  return new Hono<Env>().post(
    "/client-errors",
    reporterAuth(s),
    bodyLimit({
      maxSize: MAX_BODY_BYTES,
      onError: (c) => c.json(errorBody("invalid", "Report too large"), 400),
    }),
    jsonBody(ClientErrorReport),
    (c) => {
      const { key, who, credential } = c.get("reporter");
      if (!allow(key)) return c.json(errorBody("throttled", "Too many error reports"), 429);
      const r = c.req.valid("json");
      const line =
        `client error: ${who}, ${r.client} client, in ${r.where}: ${r.message}` +
        (r.stack ? ` | ${r.stack}` : "");
      s.log.error(oneLine(redact(line, [credential, s.config.dmSecret])));
      return c.body(null, 204);
    },
  );
}
