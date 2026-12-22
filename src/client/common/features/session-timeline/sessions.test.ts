// The page's one session list (FR-TLINE-03) and its labels (FR-TLINE-19, -21), over a fake sender,
// clock and timers.
import { describe, expect, test } from "bun:test";
import type { EventFrame } from "@shared/protocol/frames";
import type { SessionsResult } from "@shared/stats/schemas";
import { type LabelSource, labelAt, labelOfDay, labelsOf, recapsByDay } from "./labels";
import { createSessionTarget, openSession } from "./open";
import { createSessionList, TAB_REFRESH_MS, timelineOf } from "./sessions";

const row = (fromN: number, day: string, from: string, to: string) => ({
  fromN,
  toN: fromN + 9,
  from,
  to,
  fights: 2,
  table: { day, from, to },
});
const OLD = row(1, "2026-12-05", "2026-12-05T18:00:00.000Z", "2026-12-05T22:00:00.000Z");
const NEW = row(20, "2026-12-12", "2026-12-12T18:00:00.000Z", "2026-12-12T22:00:00.000Z");
const PREP = {
  ...row(12, "2026-12-08", "2026-12-08T18:00:00.000Z", "2026-12-08T18:00:00.000Z"),
  table: null,
};
const RESULT: SessionsResult = { sessions: [NEW, PREP, OLD] };

const change = (type: string, data: unknown): Pick<EventFrame, "changes"> => ({
  changes: [{ type, id: "x", op: "upsert", data }],
});
const line = (at: string, pub = true) => change("game-log-entry", { at, public: pub });
const loot = (createdAt: string) => change("loot-entry", { createdAt });
const DURING = "2026-12-12T21:00:00.000Z";
const LATER = "2026-12-19T19:00:00.000Z";

function harness(answers: SessionsResult[] = [RESULT]) {
  let ms = 1_000_000;
  let asked = 0;
  let due: { at: number; fn: () => void }[] = [];
  const list = createSessionList({
    send: async () => answers[Math.min(asked++, answers.length - 1)] as SessionsResult,
    now: () => ms,
    timers: {
      setTimeout(fn, wait) {
        const t = { at: ms + wait, fn };
        due.push(t);
        return t;
      },
      clearTimeout(t) {
        due = due.filter((x) => x !== t);
      },
    },
  });
  const settle = () => new Promise((r) => setTimeout(r, 0));
  return {
    list,
    asked: () => asked,
    async pass(by: number) {
      ms += by;
      for (const t of due.filter((x) => x.at <= ms)) {
        due = due.filter((x) => x !== t);
        t.fn();
      }
      await settle();
    },
    settle,
  };
}
const SHOWN = { inView: true, tab: false };
const TAB = { inView: true, tab: true };
const HIDDEN = { inView: false, tab: true };

describe("FR-TLINE-03 one session list per page", () => {
  test("FR-TLINE-03 asks when a consumer is first in view, once for several, and drops DM-only sessions", async () => {
    const t = harness();
    t.list.watch("loot", { inView: false, tab: false });
    await t.settle();
    expect(t.asked()).toBe(0);
    expect(t.list.state.getState()).toMatchObject({ status: "loading", sessions: null });
    t.list.watch("loot", SHOWN);
    t.list.watch("inventory", SHOWN);
    await t.settle();
    expect(t.asked()).toBe(1);
    expect(t.list.state.getState().sessions?.map((s) => s.day)).toEqual([
      "2026-12-05",
      "2026-12-12",
    ]);
    t.list.leave("loot");
    t.list.watch("loot", SHOWN);
    await t.pass(10_000);
    expect(t.asked()).toBe(1);
  });

  test("FR-TLINE-03 a public line or loot outside every range asks; one inside, a hidden line and other records don't", async () => {
    const t = harness();
    t.list.watch("loot", SHOWN);
    await t.settle();
    for (const f of [line(DURING), loot(DURING), line(LATER, false), change("token", {})])
      t.list.frame(f);
    await t.pass(TAB_REFRESH_MS * 2);
    expect(t.asked()).toBe(1);
    t.list.frame(line(LATER));
    t.list.frame(line(LATER));
    await t.pass(1_000);
    expect(t.asked()).toBe(2);
    t.list.frame(loot(LATER));
    await t.pass(1_000);
    expect(t.asked()).toBe(3);
  });

  test("FR-CAL-10 a moved in-game date never asks, outside every range or with the tab in view", async () => {
    const t = harness();
    t.list.watch("tab", { inView: true, tab: true });
    await t.pass(0);
    const asked = t.asked();
    const move = change("game-log-entry", { public: true, at: LATER, kind: "cal.move" });
    t.list.frame(move);
    await t.pass(2 * TAB_REFRESH_MS);
    expect(t.asked()).toBe(asked);
    t.list.frame(line(LATER));
    await t.pass(2 * TAB_REFRESH_MS);
    expect(t.asked()).toBeGreaterThan(asked);
  });

  test("FR-TLINE-03 out of view nothing is asked; the next look asks for what was missed", async () => {
    const t = harness();
    t.list.watch("loot", SHOWN);
    await t.settle();
    t.list.leave("loot");
    t.list.frame(line(LATER));
    t.list.snapshot();
    await t.pass(5_000);
    expect(t.asked()).toBe(1);
    t.list.watch("loot", SHOWN);
    await t.settle();
    expect(t.asked()).toBe(2);
  });

  test("FR-TLINE-03 while the Sessions tab is in view any public line asks, at most once a minute", async () => {
    const t = harness();
    t.list.watch("tab", TAB);
    await t.settle();
    t.list.frame(line(DURING));
    t.list.frame(line(DURING));
    await t.pass(TAB_REFRESH_MS - 1);
    expect(t.asked()).toBe(1);
    await t.pass(1);
    await t.pass(1_000);
    expect(t.asked()).toBe(2);
    // Hidden meanwhile: nothing, then the next look catches up.
    t.list.watch("tab", HIDDEN);
    t.list.frame(line(DURING));
    await t.pass(TAB_REFRESH_MS * 3);
    expect(t.asked()).toBe(2);
    t.list.watch("tab", TAB);
    await t.pass(1_000);
    expect(t.asked()).toBe(3);
  });

  test("FR-TLINE-03 a snapshot asks again and keeps what shows meanwhile; earlier loot of a cut list never asks", async () => {
    const t = harness([RESULT, { sessions: [NEW], olderTo: OLD.to }]);
    t.list.watch("loot", SHOWN);
    await t.settle();
    t.list.snapshot();
    expect(t.list.state.getState().sessions).toHaveLength(2);
    await t.settle();
    expect(t.asked()).toBe(2);
    expect(t.list.state.getState()).toMatchObject({ status: "ok", olderTo: OLD.to });
    t.list.frame(loot("2026-12-01T10:00:00.000Z"));
    await t.pass(5_000);
    expect(t.asked()).toBe(2);
  });
});

describe("session labels", () => {
  const note = (id: string, title: string, playedOn: string | null, over = {}) => ({
    id,
    title,
    playedOn,
    category: "session" as const,
    deletedAt: null,
    ...over,
  });
  const source = (notes: ReturnType<typeof note>[], result = RESULT): LabelSource => ({
    list: timelineOf(result),
    recaps: recapsByDay(notes),
    thisYear: 2026,
  });

  test("FR-TLINE-19 title and date with a recap note (the first by title), else the date", () => {
    const src = source([
      note("b", "The burnt ledger", "2026-12-12"),
      note("a", "Zebra", "2026-12-12"),
      note("c", "Undated", null),
      note("d", "Binned", "2026-12-05", { deletedAt: "2026-12-06T00:00:00.000Z" }),
      note("e", "A quest", "2026-12-05", { category: "quest" }),
    ]);
    expect(labelAt(DURING, src)).toEqual({
      key: "2026-12-12",
      text: "The burnt ledger · 12 Dec",
      day: "2026-12-12",
    });
    expect(labelOfDay("2026-12-05", src).text).toBe("5 Dec");
    expect(labelOfDay("2025-12-05", src).text).toBe("5 Dec 2025");
    // A title that is only the default for its date isn't repeated; one for another date is a title.
    const plain = source([
      note("a", "Session 12 Dec 2026", "2026-12-12"),
      note("b", "Session 12 Dec 2026", "2026-12-05"),
    ]);
    expect(labelOfDay("2026-12-12", plain).text).toBe("12 Dec");
    expect(labelOfDay("2026-12-05", plain).text).toBe("Session 12 Dec 2026 · 5 Dec");
  });

  test("FR-TLINE-19 the three texts aren't links", () => {
    const src = source([]);
    expect(labelAt(LATER, src)).toEqual({ key: "since", text: "Since last session", day: null });
    expect(labelAt("2026-12-01T10:00:00.000Z", src)).toEqual({
      key: "before",
      text: "Before the first session",
      day: null,
    });
    const cut = source([], { sessions: [NEW], olderTo: OLD.to });
    expect(labelAt(OLD.from, cut)).toEqual({ key: "earlier", text: "Earlier", day: null });
  });

  test("FR-TLINE-21 several times: each session once, newest first", () => {
    const src = source([note("b", "The burnt ledger", "2026-12-12")]);
    expect(labelsOf([OLD.from, DURING, LATER, OLD.to, DURING], src).map((l) => l.text)).toEqual([
      "Since last session",
      "The burnt ledger · 12 Dec",
      "5 Dec",
    ]);
    expect(labelsOf([], src)).toEqual([]);
  });

  test("FR-TLINE-19 a click opens Party Manager on Sessions at that day; the same label again asks again", () => {
    const opened: unknown[] = [];
    const chosen: unknown[] = [];
    const target = createSessionTarget();
    const deps = {
      you: { campaignId: "c1", role: "player" as const, playerId: "p1" },
      open: (kind: string) => void opened.push(kind),
      tabs: { choose: (_key: string | null, tab: string) => void chosen.push(tab) } as never,
      target,
    };
    openSession("2026-12-12", deps);
    const first = target.getState().target;
    expect(first).toMatchObject({ day: "2026-12-12", ask: 1 });
    openSession("2026-12-12", deps);
    expect(target.getState().target).toEqual({ ...first, ask: 2 } as never);
    expect([opened, chosen]).toEqual([
      ["party.board", "party.board"],
      ["sessions", "sessions"],
    ]);
  });
});
