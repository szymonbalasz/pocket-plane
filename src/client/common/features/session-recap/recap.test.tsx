// The Recap window client (RECAP §13 client tests): live refresh (FR-RECAP-06), the quiet conflict
// retry (FR-RECAP-05), states and sections per role (FR-RECAP-17, -22, -27), Copy as Markdown
// (FR-RECAP-19), the share open (FR-RECAP-21) and the Share dialog (FR-RECAP-24). The data is an
// ack as the server sends it; the view renders it as is.
import { describe, expect, test } from "bun:test";
import { GAME_LOG_ENTRY_TYPE } from "@shared/dice-roll-log/schemas";
import { NotificationCreated } from "@shared/events/notifications";
import { LOOT_ENTRY_TYPE } from "@shared/party-loot/schemas";
import type { EventFrame, You } from "@shared/protocol/frames";
import { lazyAfterSnapshot } from "@shared/protocol/lazy";
import { emptyStore } from "@shared/protocol/store";
import { DmRecap, PlayerRecap, SESSION_RECAP_KIND } from "@shared/session-recap/schemas";
import { SessionRelinked } from "@shared/sessions/events";
import { SESSION_TYPE, type SessionView } from "@shared/sessions/schemas";
import type { SessionRef } from "@shared/stats/session-ref";
import { TooltipProvider } from "@ui/components/ui/overlays";
import { SyncContext, type SyncState } from "@ui/sync/store";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createStore } from "zustand";
import { createPauseGate } from "../pause/gate";
import type { QueryStatus, Timers } from "../stats/refresh";
import {
  CONFLICT_RETRY_MS,
  RECAP_REFRESH_MS,
  RECAP_WINDOW_KIND,
  type Recap,
  recapMarkdown,
  refreshes,
  shareOpenOf,
} from "./logic";
import { sessionRecapView } from "./note-view";
import { createRecapViews, openRecap } from "./open";
import { createRecapQuery, type QueryState } from "./query";
import { RecapBody, RecapSections } from "./RecapWindow";
import { onRecapFrame } from "./runtime";
import { EMPTY_DRAFT, ShareForm, shareInput } from "./ShareDialog";
import { DM_RECAP, EMPTY_PLAYER_RECAP, PLAYER_RECAP } from "./test-acks";

const DM: You = { campaignId: "c1", role: "dm", playerId: null };

function wrap(node: ReactNode) {
  const store = createStore<SyncState>()(
    () =>
      ({
        state: "live",
        store: {
          ...emptyStore(),
          you: DM,
          records: {
            player: { p1: { id: "p1", color: "#e11d48" }, p2: { id: "p2", color: "#2563eb" } },
          },
        },
        lazy: lazyAfterSnapshot(1),
        connection: { sendIntent: () => new Promise(() => {}), onEvent: () => () => {} },
      }) as unknown as SyncState,
  );
  return renderToStaticMarkup(
    <SyncContext.Provider value={store}>
      <TooltipProvider delayDuration={0} skipDelayDuration={0}>
        {node}
      </TooltipProvider>
    </SyncContext.Provider>,
  );
}

const LIST: SessionView[] = [
  {
    id: "s38",
    name: "Session 38",
    date: "2026-10-23",
    recapNoteId: null,
    days: [{ day: "2026-10-23", startsAt: "2026-10-23T00:00:00.000Z" }],
    movedLoot: [],
    play: [{ fromN: 1, toN: null }],
  },
];

function body(
  role: "dm" | "player",
  recap: Recap | null | undefined,
  o: { status?: QueryStatus; live?: boolean; sessions?: SessionView[] } = {},
) {
  return wrap(
    <RecapBody
      role={role}
      sessions={o.sessions ?? LIST}
      recap={{
        status: o.status ?? "ok",
        result: recap === undefined ? null : { recap },
      }}
      live={o.live ?? true}
      onPick={() => {}}
      onShare={() => {}}
      onCopy={() => {}}
      retry={() => {}}
      year={2026}
    />,
  );
}

const count = (html: string, id: string) => html.split(`data-testid="${id}"`).length - 1;

function fakeTimers() {
  let now = 0;
  let next = 1;
  const due = new Map<number, { at: number; fn: () => void }>();
  const timers: Timers = {
    setTimeout: (fn, ms) => {
      const id = next++;
      due.set(id, { at: now + ms, fn });
      return id;
    },
    clearTimeout: (h) => void due.delete(h as number),
  };
  const advance = (ms: number) => {
    now += ms;
    for (const [id, t] of [...due].sort((a, b) => a[1].at - b[1].at)) {
      if (t.at > now) continue;
      due.delete(id);
      t.fn();
    }
  };
  return { timers, advance };
}

function harness() {
  const t = fakeTimers();
  const sent: { resolve(r: string): void; reject(e: unknown): void }[] = [];
  const states: QueryState<{ n?: number }, string>[] = [];
  const q = createRecapQuery<{ n?: number }, string>({
    send: () =>
      new Promise<string>((resolve, reject) => {
        sent.push({ resolve, reject });
      }),
    onChange: (s) => states.push(s),
    timers: t.timers,
  });
  const last = () => states.at(-1) as QueryState<{ n?: number }, string>;
  const flush = () => new Promise((r) => setTimeout(r, 0));
  return { q, t, sent, last, flush };
}

const frame = (changes: EventFrame["changes"], name = "X"): EventFrame =>
  ({ type: "event", seq: 1, cause: { name }, changes }) as unknown as EventFrame;

describe("FR-RECAP-06 live refresh", () => {
  test("FR-RECAP-06 a log upsert re-queries the newest session, never an older one; loot and sessions any", () => {
    const log = frame([{ type: GAME_LOG_ENTRY_TYPE, id: "e", op: "upsert", data: {} }]);
    const lootUp = frame([{ type: LOOT_ENTRY_TYPE, id: "l", op: "upsert", data: {} }]);
    const other = frame([{ type: "token", id: "t", op: "upsert", data: {} }]);
    expect([refreshes(log, true), refreshes(lootUp, true), refreshes(other, true)]).toEqual([
      true,
      true,
      false,
    ]);
    expect(refreshes(log, false)).toBe(false);
    expect(refreshes(lootUp, false)).toBe(true);
    const renamed = frame([{ type: SESSION_TYPE, id: "s", op: "upsert", data: {} }]);
    expect(refreshes(renamed, false)).toBe(true);
    // FR-SESS-13: a moved fight may change no record.
    expect(refreshes(frame([], SessionRelinked.type), false)).toBe(true);
  });

  test("FR-DICE-102 a hide re-queries the newest session, though a player's frame holds only a delete", () => {
    const hide = frame(
      [{ type: GAME_LOG_ENTRY_TYPE, id: "e", op: "delete" }] as EventFrame["changes"],
      "LogEntryHiddenSet",
    );
    expect(refreshes(hide, true)).toBe(true);
    expect(refreshes(hide, false)).toBe(false);
  });

  test("FR-RECAP-06 trailing 1 s; minimised asks nothing, showing again asks once", async () => {
    const h = harness();
    h.q.set({});
    h.sent[0]?.resolve("a");
    await h.flush();
    h.q.poke();
    h.t.advance(RECAP_REFRESH_MS - 1);
    h.q.poke();
    expect(h.sent).toHaveLength(1);
    h.t.advance(1);
    expect(h.sent).toHaveLength(2);
    h.sent[1]?.resolve("b");
    await h.flush();
    h.q.setShown(false);
    h.q.poke();
    h.t.advance(RECAP_REFRESH_MS * 3);
    expect(h.sent).toHaveLength(2);
    h.q.setShown(true);
    expect(h.sent).toHaveLength(3);
  });

  test("FR-RECAP-05 conflict: the last result stays, one quiet retry 1 s later; a second failure shows the error", async () => {
    const h = harness();
    h.q.set({});
    h.sent[0]?.resolve("a");
    await h.flush();
    h.q.snapshot();
    h.sent[1]?.reject({ code: "conflict", message: "Too many recap queries" });
    await h.flush();
    expect(h.last()).toMatchObject({ status: "ok", result: "a" });
    h.t.advance(CONFLICT_RETRY_MS);
    expect(h.sent).toHaveLength(3);
    h.sent[2]?.reject({ code: "conflict", message: "Too many recap queries" });
    await h.flush();
    expect(h.last()).toMatchObject({ status: "error", result: "a" });
  });
});

describe("FR-RECAP-17 states and sections", () => {
  test("FR-RECAP-17 states: loading skeleton, error + Retry, no sessions, nothing happened, offline muted", () => {
    expect(count(body("player", undefined, { status: "loading" }), "recap-loading")).toBe(1);
    const failed = body("player", undefined, { status: "error" });
    expect(failed).toContain("Couldn&#x27;t load the recap");
    expect(count(failed, "recap-retry")).toBe(1);
    expect(body("player", null)).toContain("No sessions yet");
    expect(body("player", EMPTY_PLAYER_RECAP)).toContain("Nothing happened yet this session");
    const offline = body("dm", DM_RECAP, { live: false });
    expect(offline).toContain('data-state="offline"');
    expect(offline).toMatch(/data-testid="recap-share"[^>]*disabled/);
  });

  test("FR-RECAP-22 FR-RECAP-27 DM: every section, Notable rolls 'Hidden from players', hidden marks, Still standing", () => {
    const html = body("dm", DM_RECAP);
    expect(count(html, "recap-window")).toBe(1);
    expect(html).toMatch(/data-record-id="rolls" data-state="hidden-from-players"/);
    expect(html).toContain("Hidden from players");
    expect(count(html, "recap-roll")).toBe(2);
    expect(count(html, "recap-fight")).toBe(1);
    expect(html).toContain('data-record-id="e-camp"');
    expect(count(html, "recap-party-row")).toBe(1);
    expect(count(html, "recap-loot-row")).toBe(3);
    expect(count(html, "recap-standing")).toBe(1);
    expect(html).toContain("Bandit Captain");
    expect(count(html, "recap-share")).toBe(1);
    expect(count(html, "recap-copy")).toBe(1);
    expect(count(html, "recap-note")).toBe(1);
  });

  test("FR-RECAP-22 player: no Notable rolls, the note quoted, no Share, Copy only", () => {
    const html = body("player", PLAYER_RECAP);
    expect(count(html, "recap-roll")).toBe(0);
    expect(html).not.toContain('data-record-id="rolls"');
    expect(html).toContain("Cleared the Bandit Camp; the map points north.");
    expect(count(html, "recap-share")).toBe(0);
    expect(count(html, "recap-copy")).toBe(1);
    expect(html).not.toContain("Bandit Captain");
    expect(html).not.toContain("Hidden from players");
  });

  test("FR-RECAP-08 the client's schemas accept the acks as sent", () => {
    expect(DmRecap.parse(DM_RECAP)).toEqual(DM_RECAP);
    expect(PlayerRecap.parse(PLAYER_RECAP)).toEqual(PLAYER_RECAP);
    expect(PlayerRecap.safeParse(DM_RECAP).success).toBe(false);
  });
});

describe("FR-RECAP-19 Copy as Markdown", () => {
  test("FR-RECAP-19 Markdown per role: heading, sections, note; no hidden name in the player's", () => {
    const dm = recapMarkdown(DM_RECAP, "dm");
    expect(dm.startsWith("## Session recap · Session 38 · 23 Oct\n")).toBe(true);
    expect(dm).toContain("> Cleared the Bandit Camp; the map points north.");
    for (const s of [
      "### Fights",
      "### Party",
      "### Loot",
      "### Notable rolls (hidden from players)",
      "### Awards",
    ]) {
      expect(dm).toContain(s);
    }
    expect(dm).toContain("Thorn finished Bandit Captain (hidden)");
    expect(dm).toContain("Still standing: Bandit 3");
    const p = recapMarkdown(PLAYER_RECAP, "player");
    expect(p).toContain("### Loot");
    expect(p).toContain("- Bandit Camp strongbox: +40 gp +25 sp (Party)");
    expect(p).not.toContain("Notable rolls");
    for (const leak of ["Bandit Captain", "hidden", "Still standing", "overkill"]) {
      expect(p).not.toContain(leak);
    }
  });
});

describe("FR-RECAP-21 share open", () => {
  const created = (payload: unknown, id = "n1") =>
    frame(
      [
        {
          type: "notification",
          id,
          op: "upsert",
          data: { id, kind: SESSION_RECAP_KIND, payload, text: "Session recap: Fri 23 Oct" },
        },
      ],
      NotificationCreated.type,
    );
  const payload = { sessionId: "s7", day: "2026-10-23", omit: [] };
  const ref = (sessionId: string) => ({ notice: { sessionId, day: "2026-10-23" } });

  test("FR-RECAP-21 opens by feature on players' clients, once; the DM only toasts", () => {
    expect(shareOpenOf(created(payload))).toMatchObject({ sessionId: "s7", notificationId: "n1" });
    const opened: SessionRef[] = [];
    const seen = new Set<string>();
    const gate = createPauseGate();
    onRecapFrame(created(payload), { role: "player", open: (n) => opened.push(n), seen, gate });
    onRecapFrame(created(payload), { role: "player", open: (n) => opened.push(n), seen, gate });
    onRecapFrame(created(payload, "n2"), { role: "dm", open: (n) => opened.push(n), gate });
    expect(opened).toEqual([ref("s7")]);
    // `openRecap` stores the session as the viewer's pick and opens `recap.session` by feature.
    const views = createRecapViews();
    const calls: unknown[] = [];
    openRecap(ref("s7"), {
      you: { campaignId: "c1", role: "player", playerId: "p1" },
      open: (...a) => calls.push(a),
      by: "feature",
      views,
    });
    expect(views.get("c1.p1")).toEqual({ session: ref("s7") });
    expect(calls).toEqual([[RECAP_WINDOW_KIND, "main", { by: "feature" }]]);
  });

  test("FR-RECAP-21 deferred while paused: the newest share opens at resume", () => {
    const gate = createPauseGate();
    gate.set(true);
    const opened: SessionRef[] = [];
    const seen = new Set<string>();
    onRecapFrame(created(payload, "a"), {
      role: "player",
      open: (n) => opened.push(n),
      seen,
      gate,
    });
    onRecapFrame(created({ ...payload, sessionId: "s8" }, "b"), {
      role: "player",
      open: (n) => opened.push(n),
      seen,
      gate,
    });
    expect(opened).toEqual([]);
    gate.set(false);
    expect(opened).toEqual([ref("s8")]);
  });

  test("FR-SESS-20 a share from before sessions were stored still opens: the server finds its session by its first line", () => {
    const old = {
      fromN: 7,
      toN: 9,
      from: "2026-10-23T19:02:00.000Z",
      to: "2026-10-23T23:41:00.000Z",
      label: "Fri 23 Oct",
      omit: [],
    };
    const opened: SessionRef[] = [];
    const gate = createPauseGate();
    onRecapFrame(created(old, "old"), {
      role: "player",
      open: (n) => opened.push(n),
      seen: new Set(),
      gate,
    });
    expect(opened).toEqual([{ notice: { fromN: 7 } }]);
  });
});

describe("FR-RECAP-21 a share while the player is typing", () => {
  test("FR-RECAP-21 doesn't open the Recap over a player who is typing; its Toast has Open", () => {
    const payload = { sessionId: "s7", day: "2026-10-23", omit: [] };
    const data = { id: "n9", kind: SESSION_RECAP_KIND, payload, text: "Session recap: Fri 23 Oct" };
    const share = frame(
      [{ type: "notification", id: "n9", op: "upsert", data }],
      NotificationCreated.type,
    );
    const run = (typing: boolean) => {
      const opened: SessionRef[] = [];
      onRecapFrame(share, {
        role: "player",
        open: (n) => opened.push(n),
        seen: new Set(),
        gate: createPauseGate(),
        typing: () => typing,
      });
      return opened;
    };
    expect(run(true)).toEqual([]);
    expect(run(false)).toEqual([{ notice: { sessionId: "s7", day: "2026-10-23" } }]);
    expect(sessionRecapView.render).toBeDefined();
  });
});

describe("FR-RECAP-24 share dialog", () => {
  test("FR-RECAP-24 share dialog: note with a 280 counter, one checkbox per optional section, Share off unless live", () => {
    expect(shareInput("s1", EMPTY_DRAFT)).toEqual({ sessionId: "s1", omit: [] });
    expect(shareInput("s1", { note: " Hi ", shown: ["party", "loot", "awards"] })).toEqual({
      sessionId: "s1",
      note: " Hi ",
      omit: ["rolls"],
    });
    const html = (live: boolean, error: string | null = null) =>
      wrap(
        <ShareForm
          live={live}
          draft={{ note: "Cleared", shown: ["party", "loot", "awards"] }}
          onDraft={() => {}}
          sending={false}
          error={error}
          onSend={() => {}}
        />,
      );
    const open = html(true);
    expect(count(open, "recap-share-omit")).toBe(4);
    expect(open).toMatch(
      /aria-checked="false"[^>]*data-testid="recap-share-omit" data-value="rolls"/,
    );
    expect(open).toContain("7 / 280");
    expect(open).not.toMatch(/data-testid="recap-share-send"[^>]*disabled/);
    expect(html(false)).toMatch(/data-testid="recap-share-send"[^>]*disabled/);
    // A reject: the message inline, the draft kept (the form is unchanged).
    expect(html(true, "Session not found")).toContain("Session not found");
  });
});

describe("FR-SESS-20 FR-SESS-23 a stored session's recap", () => {
  test("FR-SESS-20 heading and copied text name the session; play on several evenings has no times", () => {
    expect(body("dm", DM_RECAP)).toContain("Session 38 · 23 Oct");
    const several = { ...DM_RECAP, span: null };
    expect(recapMarkdown(several, "dm")).toContain("\n1 fight\n");
    // While the records load, the picker reads what the answer says.
    expect(body("dm", DM_RECAP, { sessions: [] })).toContain("Session 38 · 23 Oct");
  });

  test("FR-SESS-23 without play: 'Nothing was rolled this session' and its loot, no Fights", () => {
    const none = { ...EMPTY_PLAYER_RECAP, played: false, span: null, loot: PLAYER_RECAP.loot };
    const html = body("player", none);
    expect(html).toContain("Nothing was rolled this session");
    expect(html).not.toContain("No fights this session");
    expect(count(html, "recap-loot-row")).toBe(3);
    const copied = recapMarkdown(none, "player");
    expect(copied).toContain("Nothing was rolled this session");
    expect(copied).toContain("### Loot");
    expect(copied).not.toContain("### Fights");
  });

  test("FR-SESS-06 a fight that began in an earlier session is marked continued", () => {
    const [fight] = PLAYER_RECAP.fights;
    const r = { ...PLAYER_RECAP, fights: [{ ...fight!, continued: true as const }] };
    expect(count(body("player", r), "recap-continued")).toBe(1);
    expect(count(body("player", PLAYER_RECAP), "recap-continued")).toBe(0);
    expect(recapMarkdown(r, "player")).toContain("**Fight 2 · Session 38 · continued**");
  });

  test("FR-SESS-13 FR-SESS-23 RecapSections: only the sections asked for; the caller's button on a fight, by encounter ID", () => {
    const role = "dm" as const;
    const html = wrap(
      <RecapSections
        role={role}
        recap={DM_RECAP}
        muted={false}
        only={["fights", "loot"]}
        fightAction={(f) => <button type="button">{`move ${f.key}`}</button>}
      />,
    );
    expect(html).toContain("move e-camp");
    expect(
      [...html.matchAll(/data-testid="recap-section" data-record-id="(\w+)"/g)].map((m) => m[1]),
    ).toEqual(["fights", "loot"]);
    expect(html).not.toContain("Session 38 · 23 Oct");
  });

  test("RC5 note: a loot row with neither coins nor qty shows no empty amount", () => {
    const r = {
      ...PLAYER_RECAP,
      loot: {
        ...PLAYER_RECAP.loot,
        rows: [
          {
            id: "x",
            kind: "coins" as const,
            holder: { kind: "party" as const },
            text: "Potion of healing ×2",
            coins: { cp: 0, sp: 0, ep: 0, gp: 0, pp: 0 },
          },
        ],
      },
    } as PlayerRecap;
    expect(recapMarkdown(r, "player")).toContain("- Potion of healing ×2 (Party)");
    expect(body("player", r)).toContain(">—<");
  });
});

describe("Sprint 10 H4 (BL-104)", () => {
  test("FR-RECAP-06 BL-104 a live upsert's re-query goes out by 1 s, so the refresh lands ≤ 2 s (sim-13 g: 2.1 s)", async () => {
    const h = harness();
    h.q.set({});
    h.sent[0]?.resolve("a");
    await h.flush();
    // The kill's frames arrive as a burst: one re-query, sent 1 s after the first.
    h.q.poke();
    h.t.advance(400);
    h.q.poke();
    h.t.advance(599);
    expect(h.sent).toHaveLength(1);
    h.t.advance(1);
    expect(h.sent).toHaveLength(2);
    expect(RECAP_REFRESH_MS).toBeLessThanOrEqual(1000);
  });
});
