// The MCP server's caller (AGENT §6 core, ADR-0072 D2–D4): the DM's existing REST routes and WS
// intents with the DM secret, one WS per call, nothing kept between calls but the auth latch.
import { CampaignRecord } from "@shared/campaign-management/schemas";
import { CloseCode } from "@shared/protocol/codes";
import {
  MAX_CLIENT_FRAME_BYTES,
  ServerFrame,
  type SnapshotFrame,
  WS_PATH,
} from "@shared/protocol/frames";
import { LoadResult, SYNC_LOAD } from "@shared/protocol/lazy";
import { REM_INTENTS } from "@shared/reminders/schemas";
import { RECAP_QUERY_INTENT } from "@shared/session-recap/schemas";
import { SESSIONS_INTENTS } from "@shared/sessions/schemas";
import { HOLD_INTENTS } from "@shared/strongholds/schemas";
import { z } from "zod";
import {
  AgentError,
  authRejected,
  noActiveCampaign,
  notRunning,
  rejectError,
  restError,
  stopped,
  throttled,
} from "./errors";
import { findServer, type LockReader } from "./lock";

/**
 * FR-AGENT-14: every route / intent a tool may reach (spec §9). Two deletes: a custom creature
 * (FR-ENT-14, DM 2026-12-19), refused while used, and a session (`sessions.delete`, FR-SESS-25).
 */
export const ALLOWED_ROUTES = [
  "POST /api/dm/login",
  "GET /api/campaigns",
  "GET /api/compendium/search",
  "GET /api/compendium/entries/:id",
  "POST /api/entities",
  "PUT /api/entities/:id",
  // FR-ENT-45 / FR-AGENT-22: a custom creature's tags.
  "PUT /api/entities/:id/tags",
  // FR-ENT-14 / FR-AGENT-14 amended: `creature_delete`.
  "DELETE /api/entities/:id",
  "POST /api/compendium/derive-monster",
  "POST /api/compendium/entries",
  "PUT /api/compendium/entries/:id",
  "POST /api/assets",
] as const;
export type AllowedRoute = (typeof ALLOWED_ROUTES)[number];
export const ALLOWED_INTENTS = [
  SYNC_LOAD,
  "char.putRow",
  "char.edit",
  "mod.putPreset",
  "mod.putTrigger",
  "mod.toggle",
  // map-variants §6.3 (FR-MVAR-44)
  "map.putVariants",
  "map.showVariant",
  "map.setPlayerSwitches",
  // sessions §6.8 (FR-SESS-24 – -26): a recap is written as any DM editor writes it.
  SESSIONS_INTENTS.save,
  SESSIONS_INTENTS.saveDmNote,
  SESSIONS_INTENTS.days,
  SESSIONS_INTENTS.merge,
  SESSIONS_INTENTS.delete,
  SESSIONS_INTENTS.relink,
  SESSIONS_INTENTS.setRecap,
  RECAP_QUERY_INTENT,
  "notes.writeRecap",
  "notes.open",
  "notes.push",
  "notes.close",
  // FR-AGENT-50 – -54: handouts. No delete and no present.
  "party.createHandout",
  "party.updateHandout",
  "party.shareHandout",
  // stronghold-reports §6.6 (FR-HREP-38 – -40): strongholds, their reminders and Stores. No remove.
  HOLD_INTENTS.create,
  HOLD_INTENTS.update,
  HOLD_INTENTS.saveFacility,
  HOLD_INTENTS.saveStaff,
  HOLD_INTENTS.startWork,
  HOLD_INTENTS.finishWork,
  HOLD_INTENTS.saveDefence,
  HOLD_INTENTS.savePlan,
  HOLD_INTENTS.makeReport,
  HOLD_INTENTS.editReport,
  HOLD_INTENTS.saveReportLine,
  HOLD_INTENTS.removeReportLine,
  HOLD_INTENTS.askRolls,
  HOLD_INTENTS.approveReport,
  REM_INTENTS.save,
  "loot.move",
  "party.addItem",
  "party.moveItem",
] as const;
export type AllowedIntent = (typeof ALLOWED_INTENTS)[number];

/** FR-AGENT-06: no answer within this → `server_stopped`. */
export const CALL_TIMEOUT_MS = 10_000;
/** FR-AGENT-48: an upload's timeout (sharp processing a large image). */
export const UPLOAD_TIMEOUT_MS = 60_000;

/** stderr only (FR-AGENT-02). */
export interface Log {
  info(msg: string): void;
  warn(msg: string): void;
  error(msg: string): void;
}

export interface CallerOptions {
  dataDir: string;
  profile: string;
  /** Never logged, returned or quoted (FR-AGENT-03). */
  dmSecret: string;
  log: Log;
  timeoutMs?: number;
  lock?: LockReader;
  /** Tests: each request as `"<METHOD> <route>"`, `"ws"` or `"intent <name>"`, before it is sent. */
  trace?: (reach: string) => void;
}

export interface RestRequest {
  id?: string;
  query?: Record<string, string>;
  body?: unknown;
  /** Multipart body instead of JSON `body` (`POST /api/assets`, FR-AGENT-42). */
  form?: FormData;
  /** Overrides the call timeout (FR-AGENT-48). */
  timeoutMs?: number;
  /** Picks the `server_stopped` wording (FR-AGENT-06). */
  write?: boolean;
}

export interface WsSession {
  snapshot: SnapshotFrame;
  /** The snapshot's campaign: WS results name it (FR-AGENT-10). */
  campaign: { id: string; name: string };
  /**
   * The snapshot's rows of `type` plus every change since, each parsed with its `@shared`
   * schema. An intent's own changes are in once it resolves (events before the ack, FR-SYNC-14).
   */
  records<S extends z.ZodType>(type: string, schema: S): z.output<S>[];
  /** An allow-listed intent; resolves with the ack's `result`, throws on a reject. */
  intent(name: AllowedIntent, payload: unknown): Promise<unknown>;
  /** `sync.load {type, ids?}` (ADR-0045): the ack's rows of `type`, parsed. */
  load<S extends z.ZodType>(type: string, schema: S, ids?: string[]): Promise<z.output<S>[]>;
}

const isRefused = (err: unknown) => {
  const code = (err as { code?: unknown } | null)?.code;
  return code === "ConnectionRefused" || code === "ECONNREFUSED";
};

function parseRows<S extends z.ZodType>(rows: unknown[], schema: S, what: string): z.output<S>[] {
  return rows.map((row) => {
    const r = schema.safeParse(row);
    if (!r.success) throw new AgentError("internal", `Unexpected ${what} record from the server.`);
    return r.data;
  });
}

export class Caller {
  /** FR-AGENT-08: set by a REST 401 (or a confirmed WS 4401); no DM check until restart. */
  private authLatched = false;
  private readonly timeoutMs: number;

  constructor(private readonly opts: CallerOptions) {
    this.timeoutMs = opts.timeoutMs ?? CALL_TIMEOUT_MS;
  }

  get profile() {
    return this.opts.profile;
  }

  private locate() {
    if (this.authLatched) throw authRejected();
    return findServer(this.opts.dataDir, this.opts.profile, this.opts.lock);
  }

  /** One REST request; its answer parsed with `schema` (204 → `undefined`). */
  async rest<S extends z.ZodType>(
    route: AllowedRoute,
    req: RestRequest,
    schema: S,
  ): Promise<z.output<S>> {
    const server = this.locate();
    return (await this.send(server.http, route, req, schema)).data;
  }

  /** As `rest`, with the answer's status (an upload's 201 created / 200 existing). */
  async restStatus<S extends z.ZodType>(
    route: AllowedRoute,
    req: RestRequest,
    schema: S,
  ): Promise<{ status: number; data: z.output<S> }> {
    const server = this.locate();
    return this.send(server.http, route, req, schema);
  }

  private async send<S extends z.ZodType>(
    http: string,
    route: AllowedRoute,
    req: RestRequest,
    schema: S,
  ): Promise<{ status: number; data: z.output<S> }> {
    if (!(ALLOWED_ROUTES as readonly string[]).includes(route)) {
      throw new AgentError("internal", `Route not allowed: ${route}`);
    }
    const [method, pattern] = route.split(" ") as [string, string];
    let path = pattern;
    if (path.includes(":id")) {
      if (req.id === undefined) throw new AgentError("internal", `${route} needs an id`);
      path = path.replace(":id", encodeURIComponent(req.id));
    }
    const qs = req.query ? new URLSearchParams(req.query).toString() : "";
    const write = req.write ?? false;
    this.opts.trace?.(route);
    let res: Response;
    let text: string;
    try {
      res = await fetch(`${http}${path}${qs ? `?${qs}` : ""}`, {
        method,
        headers: {
          authorization: `Bearer ${this.opts.dmSecret}`,
          ...(req.body === undefined ? {} : { "content-type": "application/json" }),
        },
        // FormData sets its own multipart content type and boundary.
        ...(req.form !== undefined
          ? { body: req.form }
          : req.body === undefined
            ? {}
            : { body: JSON.stringify(req.body) }),
        signal: AbortSignal.timeout(req.timeoutMs ?? this.timeoutMs),
      });
      text = await res.text();
    } catch (err) {
      // FR-AGENT-05/06: refused before anything was sent = not running; anything else = stopped.
      if (isRefused(err)) throw notRunning(this.opts.profile);
      throw stopped(write);
    }
    let json: unknown;
    try {
      json = text === "" ? undefined : JSON.parse(text);
    } catch {
      json = undefined;
    }
    if (res.status === 401) {
      this.authLatched = true;
      throw authRejected();
    }
    if (!res.ok) throw restError(res.status, json, route);
    const parsed = schema.safeParse(json);
    if (!parsed.success) throw new AgentError("internal", `Unexpected answer from ${route}.`);
    return { status: res.status, data: parsed.data };
  }

  /** One WS for one call (FR-AGENT-09): hello → snapshot → `run` → close 1000. */
  async ws<T>(opts: { write?: boolean }, run: (s: WsSession) => Promise<T>): Promise<T> {
    const server = this.locate();
    const write = opts.write ?? false;
    this.opts.trace?.("ws");
    const conn = new WsConn(`${server.ws}${WS_PATH}`, this.timeoutMs);
    try {
      const open = await conn.opened();
      if (open === "refused") throw notRunning(this.opts.profile);
      if (open === "timeout") throw stopped(write);
      conn.send({ type: "hello", credential: { role: "dm", secret: this.opts.dmSecret } });
      const snap = await conn.wait((f) => f.type === "snapshot");
      if (!snap.ok) throw await this.wsFailure(snap, server.http, write);
      const snapshot = snap.frame as SnapshotFrame;
      const campaign = parseRows(snapshot.records.campaign ?? [], CampaignRecord, "campaign").find(
        (c) => c.id === snapshot.you.campaignId,
      );
      let n = 0;
      const intent = async (name: AllowedIntent, payload: unknown) => {
        if (!(ALLOWED_INTENTS as readonly string[]).includes(name)) {
          throw new AgentError("internal", `Intent not allowed: ${name}`);
        }
        const intentId = `mcp-${++n}`;
        const frame = { type: "intent", intentId, name, payload };
        // The hub closes the connection on a bigger frame, which would read as "server stopped".
        if (Buffer.byteLength(JSON.stringify(frame), "utf8") > MAX_CLIENT_FRAME_BYTES) {
          throw new AgentError("invalid", "Too much for one call: send less text at once");
        }
        this.opts.trace?.(`intent ${name}`);
        conn.send(frame);
        const r = await conn.wait(
          (f) => (f.type === "ack" || f.type === "reject") && f.intentId === intentId,
        );
        if (!r.ok) throw await this.wsFailure(r, server.http, write);
        if (r.frame.type === "reject") throw rejectError(r.frame, name);
        return r.frame.type === "ack" ? r.frame.result : undefined;
      };
      const session: WsSession = {
        snapshot,
        campaign: { id: snapshot.you.campaignId, name: campaign?.name ?? "" },
        records: (type, schema) => parseRows(conn.rows(type), schema, type),
        intent,
        async load(type, schema, ids) {
          const result = LoadResult.safeParse(
            await intent(SYNC_LOAD, ids === undefined ? { type } : { type, ids }),
          );
          if (!result.success) throw new AgentError("internal", "Unexpected sync.load answer.");
          return parseRows(result.data.records[type] ?? [], schema, type);
        },
      };
      return await run(session);
    } finally {
      conn.close();
    }
  }

  /** A WS that closed or went quiet mid-call → the §11 code. */
  private async wsFailure(f: WaitFailure, http: string, write: boolean): Promise<AgentError> {
    if (f.reason === "timeout") return stopped(write);
    if (f.code === CloseCode.campaignInactive) return noActiveCampaign();
    if (f.code !== CloseCode.credentialInvalid) return stopped(write);
    // FR-AGENT-08: 4401 is a wrong secret *or* the server-wide throttle; the login probe tells.
    try {
      await this.send(http, "POST /api/dm/login", { write }, z.unknown());
      return throttled();
    } catch (err) {
      if (err instanceof AgentError && (err.code === "auth" || err.code === "throttled")) {
        return err;
      }
      return stopped(write);
    }
  }
}

type WaitFailure = { ok: false; reason: "closed"; code: number } | { ok: false; reason: "timeout" };
type WaitResult = { ok: true; frame: ServerFrame } | WaitFailure;

/** A minimal frame queue over Bun's WebSocket (ADR-0072 D5: not the browser client). */
class WsConn {
  private readonly ws: WebSocket;
  private readonly frames: ServerFrame[] = [];
  private closedCode: number | null = null;
  private wasOpen = false;
  private wake: (() => void) | null = null;
  /** The snapshot's records by type and id, kept current by event frames, in frame order. */
  private readonly live = new Map<string, Map<string, unknown>>();
  private readonly openP: Promise<"open" | "refused">;

  constructor(
    url: string,
    private readonly timeoutMs: number,
  ) {
    this.ws = new WebSocket(url);
    this.openP = new Promise((resolve) => {
      this.ws.addEventListener("open", () => {
        this.wasOpen = true;
        resolve("open");
      });
      this.ws.addEventListener("close", (e) => {
        this.closedCode = e.code;
        resolve(this.wasOpen ? "open" : "refused");
        this.wake?.();
      });
    });
    this.ws.addEventListener("message", (e) => {
      try {
        const f = ServerFrame.safeParse(JSON.parse(String(e.data)));
        if (f.success) {
          this.track(f.data);
          this.frames.push(f.data);
        }
      } catch {
        // Not JSON: not a frame this client knows; ignored like an unknown frame type.
      }
      this.wake?.();
    });
  }

  /** `refused`: closed before it opened (FR-AGENT-05); `timeout`: no answer (FR-AGENT-06). */
  opened(): Promise<"open" | "refused" | "timeout"> {
    return Promise.race([this.openP, Bun.sleep(this.timeoutMs).then(() => "timeout" as const)]);
  }

  private track(f: ServerFrame) {
    const byId = (rows: unknown[]) =>
      new Map(rows.map((r) => [String((r as { id?: unknown } | null)?.id), r]));
    if (f.type === "snapshot") {
      for (const [type, rows] of Object.entries(f.records)) this.live.set(type, byId(rows));
    } else if (f.type === "event") {
      for (const c of f.changes) {
        const rows = this.live.get(c.type) ?? new Map<string, unknown>();
        this.live.set(c.type, rows);
        if (c.op === "delete") rows.delete(c.id);
        else if (c.data !== undefined) rows.set(c.id, c.data);
      }
    }
  }

  rows(type: string): unknown[] {
    return [...(this.live.get(type)?.values() ?? [])];
  }

  send(frame: unknown) {
    this.ws.send(JSON.stringify(frame));
  }

  /** The next frame matching `pred` (others are skipped), or why none came. */
  async wait(pred: (f: ServerFrame) => boolean): Promise<WaitResult> {
    const deadline = Date.now() + this.timeoutMs;
    for (;;) {
      while (this.frames.length > 0) {
        const f = this.frames.shift() as ServerFrame;
        if (pred(f)) return { ok: true, frame: f };
      }
      if (this.closedCode !== null) return { ok: false, reason: "closed", code: this.closedCode };
      const left = deadline - Date.now();
      if (left <= 0) return { ok: false, reason: "timeout" };
      await new Promise<void>((r) => {
        this.wake = r;
        setTimeout(r, Math.min(left, 100));
      });
      this.wake = null;
    }
  }

  close() {
    if (this.closedCode === null) this.ws.close(1000);
  }
}
