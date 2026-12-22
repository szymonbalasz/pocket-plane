// Browser errors go to the server's log (protocol §216, #489), so a crash at someone's table leaves
// a trace. Sources: uncaught errors, unhandled rejections and every React error boundary
// (`reportClientError` in each `componentDidCatch`; `client-errors.test.ts` scans for one without).
// Quiet by design: noise is skipped, the same message goes once a minute, a refused report stops it.
import { redact } from "@shared/client-errors/redact";
import {
  CLIENT_ERRORS_PER_MINUTE,
  type ClientErrorReport,
  MAX_ERROR_MESSAGE,
  MAX_ERROR_STACK,
  MAX_ERROR_WHERE,
} from "@shared/client-errors/schemas";
import { linkTokenFromPath, readDmSecret } from "../session";

const MINUTE = 60_000;
/** Browser noise: a harmless layout notice, and another origin's script (no details at all). */
const NOISE = /ResizeObserver loop|^(Uncaught )?Script error\.?$/i;

export interface ReporterEnv {
  client: "dm" | "player";
  /** The DM secret / link token of this page; null = not signed in, nothing is sent. */
  credential(): string | null;
  /** The answer's status. */
  send(report: ClientErrorReport, authorization: string): Promise<number>;
  now(): number;
}

export type Report = (err: unknown, where: string) => void;

const messageOf = (err: unknown): string =>
  err instanceof Error ? `${err.name}: ${err.message}` : String(err);

export function createReporter(env: ReporterEnv): Report {
  const lastSent = new Map<string, number>();
  let quietUntil = 0;
  return (err, where) => {
    try {
      const raw = messageOf(err);
      if (NOISE.test(err instanceof Error ? err.message : raw)) return;
      const credential = env.credential();
      const now = env.now();
      if (!credential || now < quietUntil) return;
      for (const [m, t] of lastSent) if (now - t >= MINUTE) lastSent.delete(m);
      const clean = (s: string, max: number) => redact(s, [credential]).slice(0, max);
      const message = clean(raw, MAX_ERROR_MESSAGE) || "unknown error";
      if (lastSent.has(message) || lastSent.size >= CLIENT_ERRORS_PER_MINUTE) return;
      lastSent.set(message, now);
      const report: ClientErrorReport = {
        client: env.client,
        where: clean(where, MAX_ERROR_WHERE) || "page",
        message,
      };
      if (err instanceof Error && err.stack) report.stack = clean(err.stack, MAX_ERROR_STACK);
      const scheme = env.client === "dm" ? "Bearer" : "Player";
      env.send(report, `${scheme} ${credential}`).then(
        (status) => {
          // A wrong secret counts towards the DM's login lockout: never knock again with it.
          if (status === 401) quietUntil = Number.POSITIVE_INFINITY;
          else if (status === 429) quietUntil = env.now() + MINUTE;
        },
        () => {}, // server down: the error stays in this browser's console
      );
    } catch {
      // Reporting never makes a failure worse.
    }
  };
}

let current: Report | null = null;

/** Reports an error a boundary caught; does nothing before `installErrorReports`. */
export function reportClientError(err: unknown, where: string): void {
  current?.(err, where);
}

/** Once per page, before React renders. */
export function installErrorReports(client: "dm" | "player"): void {
  current = createReporter({
    client,
    credential: () =>
      client === "dm" ? readDmSecret() : linkTokenFromPath(window.location.pathname),
    // `keepalive`: the report still leaves when the page is reloaded right after.
    send: (report, authorization) =>
      fetch("/api/client-errors", {
        method: "POST",
        keepalive: true,
        headers: { "content-type": "application/json", authorization },
        body: JSON.stringify(report),
      }).then((r) => r.status),
    now: () => Date.now(),
  });
  window.addEventListener("error", (e) => reportClientError(e.error ?? e.message, "script"));
  window.addEventListener("unhandledrejection", (e) => reportClientError(e.reason, "promise"));
}
