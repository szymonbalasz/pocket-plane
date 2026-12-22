// The log file of `bun run play` (#489): `<play dir>/logs/play-<yyyymmdd>.log`, what the terminal
// shows plus crashes, 14 days kept. Every line is redacted here, whatever printed it. Logging never
// stops a game: a file that can't be written is reported once on the terminal.
import { appendFileSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";
import { redact } from "../../src/shared/client-errors/redact";
import { dayStamp, ensureDir } from "./play-backup";

export const LOG_KEEP_DAYS = 14;
const LOG_NAME = /^play-(\d{8})\.log$/;

export const logName = (now: Date) => `play-${dayStamp(now)}.log`;

/** Pure: the log files older than the last 14 days, today included. */
export function logsToDelete(files: readonly string[], now: Date): string[] {
  const first = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (LOG_KEEP_DAYS - 1));
  return files.filter((f) => {
    const day = LOG_NAME.exec(f)?.[1];
    return day !== undefined && day < dayStamp(first);
  });
}

export interface PlayLog {
  /** The file lines go to now. */
  file(): string;
  /** A line as printed (the server's own lines carry their time). */
  raw(line: string): void;
  /** A line of `play` itself: time and level are added. */
  say(line: string, level?: "INFO" | "WARN" | "ERROR"): void;
}

export function openPlayLog(opts: {
  dir: string;
  secrets: readonly (string | undefined)[];
  now?: () => Date;
  warn?: (msg: string) => void;
}): PlayLog {
  const now = opts.now ?? (() => new Date());
  const warn = opts.warn ?? ((m) => console.warn(m));
  let day = "";
  let broken = false;
  const file = () => path.join(opts.dir, logName(now()));

  const raw = (line: string) => {
    try {
      if (day !== dayStamp(now())) {
        day = dayStamp(now());
        ensureDir(opts.dir);
        for (const f of logsToDelete(readdirSync(opts.dir), now())) {
          rmSync(path.join(opts.dir, f), { force: true });
        }
      }
      appendFileSync(file(), `${redact(Bun.stripANSI(line), opts.secrets)}\n`, { mode: 0o600 });
      broken = false;
    } catch (err) {
      if (!broken) warn(`play: can't write the log file: ${(err as Error).message}`);
      broken = true;
    }
  };
  return {
    file,
    raw,
    say: (line, level = "INFO") => raw(`${now().toISOString()} ${level} ${line}`),
  };
}

/** An uncaught error's text: its stack, else whatever was thrown. */
export const errorText = (err: unknown): string =>
  err instanceof Error ? (err.stack ?? `${err.name}: ${err.message}`) : String(err);
