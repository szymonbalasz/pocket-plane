// Server bootstrap: guards, lock, DB, services, Hono + WS on one port.
import { existsSync } from "node:fs";
import path from "node:path";
import { WS_PATH, WS_PROBE_PARAM } from "@shared/protocol/frames";
import type { Server, ServerWebSocket } from "bun";
import { createApp } from "./app";
import type { Clock } from "./commands/context";
import { armCrashHook } from "./commands/crash";
import { type Config, formatCrashSpec, localUrl } from "./config";
import { closeDb, type Db, openFileDb } from "./db/client";
import { pushSchema, SchemaPushError } from "./db/push";
import type { Logger } from "./log";
import { acquireLock, type HeldLock, RESTORE_ASIDE } from "./runtime/lock";
import { readManifest } from "./runtime/manifest";
import { createServices, type Services } from "./services";
import { type Connection, Hub, type HubOptions, SEND_BUFFER_LIMIT } from "./ws/hub";

interface WsData {
  conn: Connection | null;
}

export interface StartOptions {
  config: Config;
  log: Logger;
  /** Serve the built client from dist/client (`start`); dev uses Vite instead. */
  serveClient?: boolean;
  /** Tests: in-memory DB, no lock file. */
  db?: Db;
  lock?: boolean;
  clock?: Clock;
  hub?: HubOptions;
}

export interface RunningServer {
  port: number;
  url: string;
  services: Services;
  hub: Hub;
  server: Server<WsData>;
  /** Removes server.lock now (one rmSync). Idempotent; stopSync calls it too. */
  releaseLock(): void;
  /** Closes connections, DB and releases the lock without awaiting anything. */
  stopSync(): void;
  stop(): Promise<void>;
}

export class StartupError extends Error {
  override name = "StartupError";
}

export async function startServer(opts: StartOptions): Promise<RunningServer> {
  const { config, log } = opts;

  if (config.disposable) {
    const m = readManifest(config.dataDir);
    if (m && (m.status === "resetting" || m.status === "loading")) {
      throw new StartupError(
        `Data dir has an unfinished fixture ${m.status === "resetting" ? "reset" : "load"}. Run \`bun run fixtures:reset-load <bundle>\`.`,
      );
    }
  }

  let lock: HeldLock | null = null;
  if (opts.lock !== false) {
    lock = acquireLock(config.dataDir, "server", new Date().toISOString(), (m) => log.warn(m));
  }

  try {
    let db = opts.db;
    if (!db) {
      if (existsSync(config.dbPath + RESTORE_ASIDE)) {
        throw new StartupError(
          `A restore of ${config.dbPath} was interrupted. \`bun run play\` puts it right; no server starts before that.`,
        );
      }
      db = openFileDb(config.dbPath);
      try {
        const { applied, backup } = await pushSchema(db.$client);
        if (backup) log.info(`schema: backed up the DB to ${backup}`);
        if (applied > 0) log.info(`schema: applied ${applied} statement(s)`);
      } catch (err) {
        closeDb(db);
        if (err instanceof SchemaPushError) throw new StartupError(err.message);
        throw err;
      }
    }
    const services = createServices({ config, db, log, clock: opts.clock });
    // Test-mode crash hook (#163): the server arms command / asset points; fixtures:* arms its own.
    const crash = config.testCrash;
    if (crash && crash.point !== "fixture") {
      if (!services.commands.has(crash.target)) {
        throw new StartupError(`PP_TEST_CRASH: unknown command "${crash.target}"`);
      }
      armCrashHook(crash);
      log.warn(`PP_TEST_CRASH armed: the process kills itself at ${formatCrashSpec(crash)}`);
    }
    // Start hooks (r.onStart): after the schema push, before listening. Real servers only.
    for (const h of services.startHooks) {
      try {
        await h.fn(services);
      } catch (err) {
        throw new StartupError(`start hook "${h.name}" failed: ${(err as Error).message}`);
      }
    }
    const hub = new Hub(services, opts.hub);
    services.hub = hub;
    const app = createApp(services, {
      clientDir: opts.serveClient ? path.join(config.root, "dist", "client") : undefined,
    });

    let server: Server<WsData>;
    try {
      server = Bun.serve<WsData>({
        hostname: config.host,
        port: config.port,
        fetch(req, srv) {
          const url = new URL(req.url);
          if (url.pathname === WS_PATH) {
            if (srv.upgrade(req, { data: { conn: null } })) return undefined;
            // Client reconnect probe (protocol §3.1): 2xx so browsers don't log it as an error.
            // No auth, no body.
            if (url.searchParams.has(WS_PROBE_PARAM)) {
              return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
            }
            return new Response("Expected a WebSocket upgrade", { status: 426 });
          }
          return app.fetch(req);
        },
        websocket: {
          // Hub enforces the 64 KB client-frame limit with close 1009 (FR-SYNC-12). Both well
          // above the largest allowed snapshot (CON-44), so backpressure never closes one (#163).
          maxPayloadLength: SEND_BUFFER_LIMIT,
          backpressureLimit: SEND_BUFFER_LIMIT,
          idleTimeout: 120,
          open(ws: ServerWebSocket<WsData>) {
            ws.data.conn = hub.open({
              send: (d) => ws.send(d),
              close: (code, reason) => ws.close(code, reason),
              getBufferedAmount: () => ws.getBufferedAmount(),
            });
          },
          message(ws, msg) {
            if (ws.data.conn) hub.message(ws.data.conn, msg);
          },
          close(ws) {
            if (ws.data.conn) hub.closed(ws.data.conn);
          },
        },
      });
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code === "EADDRINUSE") {
        throw new StartupError(
          `Port ${config.port} on ${config.host} is in use. Stop the other process (no fallback ports).`,
        );
      }
      throw err;
    }

    const port = server.port ?? config.port;
    lock?.setPort(port);
    const url = localUrl(config.host, port);
    let stopped = false;
    // Synchronous on purpose: on Windows a Ctrl+C can tear the process down before any
    // await resumes, so nothing after the first await is guaranteed to run (AGENTS §9.2).
    const stopSync = () => {
      if (stopped) return;
      stopped = true;
      try {
        hub.shutdown();
        // Not awaited: in Bun 1.3 the promise never settles after a server-initiated WS close.
        void server.stop(true);
        if (!opts.db) closeDb(db);
      } finally {
        lock?.release();
      }
    };
    return {
      port,
      url,
      services,
      hub,
      server,
      releaseLock: () => lock?.release(),
      stopSync,
      async stop() {
        stopSync();
        await Bun.sleep(0);
      },
    };
  } catch (err) {
    lock?.release();
    throw err;
  }
}
