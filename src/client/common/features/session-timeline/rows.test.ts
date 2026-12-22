// The Sessions tab's rows and page memory (FR-TLINE-06, -07, -08, -11, -12, -14).
import { describe, expect, test } from "bun:test";
import type { NoteRecord } from "@shared/linked-notes/schemas";
import {
  canWrite,
  newestRecap,
  noSessionText,
  type OpenRow,
  openKey,
  rowTitle,
  severalText,
  statsSession,
  timelineRows,
} from "./rows";
import type { TimelineSession } from "./sessions";
import { createTimelineView } from "./view";

const by = { role: "dm" as const, playerId: null };
const note = (id: string, title: string, playedOn: string | null, over = {}): NoteRecord => ({
  id,
  campaignId: "c",
  title,
  category: "session",
  playedOn,
  createdBy: by,
  updatedAt: "2026-12-20T00:00:00.000Z",
  updatedBy: by,
  deletedAt: null,
  deletedBy: null,
  ...over,
});
let n = 0;
const session = (day: string, from: string, to: string, fights = 1): TimelineSession => ({
  fromN: ++n,
  day,
  from: `${day}T${from}:00.000Z`,
  to: `${day}T${to}:00.000Z`,
  fights,
});
const S28 = session("2026-11-28", "18:00", "22:00");
const S05 = session("2026-12-05", "18:00", "18:40");
const S12 = session("2026-12-12", "18:00", "22:00");
const S19 = session("2026-12-19", "18:00", "21:00");
const ALL = [S28, S05, S12, S19];
const LEDGER = note("ledger", "The burnt ledger", "2026-12-12");
const JOB = note("job", "The first job", null);

const rows = (notes: NoteRecord[], open: OpenRow | null = null, sessions = ALL) =>
  timelineRows({ sessions, notes, open });
const ids = (list: { key: string }[]) => list.map((r) => r.key);

describe("Sessions tab rows", () => {
  test("FR-TLINE-06 newest day first: a row per dated recap and per hour-long day without one; a shorter session has none", () => {
    expect(ids(rows([LEDGER, JOB]).dated)).toEqual(["2026-12-19", "ledger", "2026-11-28"]);
  });

  test("FR-TLINE-06 a short session's row shows only while a label has it open", () => {
    const t = rows([LEDGER], { day: "2026-12-05" });
    expect(ids(t.dated)).toEqual(["2026-12-19", "ledger", "2026-12-05", "2026-11-28"]);
    expect(openKey(t, { day: "2026-12-05" })).toBe("2026-12-05");
    // It is not a day to write or to pick.
    expect(t.freeDays).toEqual(["2026-12-19", "2026-11-28"]);
    // A label for a day this list doesn't hold opens nothing.
    expect(openKey(rows([], { day: "2026-01-01" }), { day: "2026-01-01" })).toBeNull();
  });

  test("FR-TLINE-06 two recaps on one date are two rows, by title; a recap's day needs no session", () => {
    const t = rows([
      note("z", "Zebra", "2026-12-12"),
      LEDGER,
      note("old", "Prologue", "2025-01-02"),
    ]);
    expect(ids(t.dated)).toEqual(["2026-12-19", "ledger", "z", "2026-11-28", "old"]);
    expect(t.dated.at(-1)?.sessions).toEqual([]);
  });

  test("FR-TLINE-06 FR-TLINE-14 other categories and binned notes aren't recaps; undated Session notes by title", () => {
    const t = rows([
      note("q", "Quest", "2026-12-12", { category: "quest" }),
      note("bin", "Binned", "2026-12-12", { deletedAt: "2026-12-20T00:00:00.000Z" }),
      JOB,
      note("a", "A beginning", null),
      note("npc", "Duke", null, { category: "npc" }),
    ]);
    expect(ids(t.dated)).toEqual(["2026-12-19", "2026-12-12", "2026-11-28"]);
    expect(ids(t.undated)).toEqual(["a", "job"]);
  });

  test("FR-TLINE-08 the open recap stays while binned (its banner has Restore); its day reads No recap yet", () => {
    const binned = { ...LEDGER, deletedAt: "2026-12-20T00:00:00.000Z" };
    const t = rows([binned], { note: "ledger" });
    expect(ids(t.dated)).toEqual(["2026-12-19", "ledger", "2026-12-12", "2026-11-28"]);
    expect(openKey(t, { note: "ledger" })).toBe("ledger");
  });

  test("FR-TLINE-12 Write recap is on the newest hour-long day without a recap only", () => {
    expect(rows([LEDGER]).writeDay).toBe("2026-12-19");
    expect(rows([LEDGER, note("n", "x", "2026-12-19")]).writeDay).toBe("2026-11-28");
    expect(rows([], null, [S05]).writeDay).toBeNull();
    expect(rows([LEDGER], null, []).writeDay).toBeNull();
  });

  test("FR-TLINE-12 an open row without a recap has Write recap too: idle rolls the day after don't take it from game night", () => {
    const idle = session("2026-12-20", "10:00", "11:30", 0);
    const at = (open: OpenRow | null) => {
      const t = rows([LEDGER], open, [...ALL, idle]);
      const key = openKey(t, open);
      return t.dated.filter((r) => canWrite(r, r.key === key, t)).map((r) => r.day);
    };
    expect(at(null)).toEqual(["2026-12-20"]);
    expect(at({ day: "2026-12-19" })).toEqual(["2026-12-20", "2026-12-19"]);
    // A short session a label opened, and never a row that has a recap.
    expect(at({ day: "2026-12-05" })).toEqual(["2026-12-20", "2026-12-05"]);
    expect(at({ note: "ledger" })).toEqual(["2026-12-20"]);
  });

  test("FR-TLINE-08 Date offers the newest 8 days reading No recap yet", () => {
    const many = Array.from({ length: 12 }, (_x, i) =>
      session(`2026-10-${String(i + 1).padStart(2, "0")}`, "10:00", "12:00"),
    );
    const { freeDays } = rows([note("n", "x", "2026-10-12")], null, many);
    expect([freeDays.length, freeDays[0], freeDays.at(-1)]).toEqual([
      8,
      "2026-10-11",
      "2026-10-04",
    ]);
  });

  test("FR-TLINE-07 a title that is only the default for its own date reads Recap, in grey", () => {
    const title = (t: string, day: string | null) => rowTitle({ day, note: note("x", t, day) });
    expect(title("Session 12 Dec 2026", "2026-12-12")).toEqual({ text: "Recap", grey: true });
    const own = { text: "Session 12 Dec 2026", grey: false };
    expect(title("Session 12 Dec 2026", "2026-12-13")).toEqual(own);
    expect(title("Session 12 Dec 2026", null)).toEqual(own);
    expect(title("The burnt ledger", "2026-12-12").text).toBe("The burnt ledger");
    const none = rowTitle({ day: "2026-12-12", note: null });
    expect(none).toEqual({ text: "No recap yet", grey: true });
  });

  test("FR-TLINE-11 Stats: the longest session of the day, a tie the later, and the text that says so", () => {
    const a = session("2026-12-12", "08:00", "10:00");
    const b = session("2026-12-12", "17:00", "22:00");
    const c = session("2026-12-13", "08:00", "13:00");
    expect(statsSession([a, b])).toBe(b);
    expect(statsSession([b, c])).toBe(c);
    expect([statsSession([]), severalText([a])]).toEqual([null, null]);
    expect(severalText([a, b])).toMatch(
      /^2 sessions this day\. Stats are from the longest, \d\d:\d\d–\d\d:\d\d$/,
    );
    const list = { sessions: ALL, olderTo: null };
    expect(noSessionText("2025-01-02", list)).toBe("No session was played on this date");
    const cut = { ...list, olderTo: "2026-11-20T22:00:00.000Z" };
    expect(noSessionText("2025-01-02", cut)).toBe("Stats go back 200 sessions");
    expect(noSessionText("2026-12-01", cut)).toBe("No session was played on this date");
  });
});

describe("FR-TLINE-08 one row open at a time", () => {
  test("FR-TLINE-08 opening another row closes the first and its Stats; closing the window resets", () => {
    const v = createTimelineView();
    v.open({ note: "a" });
    v.toggleStats();
    v.open({ note: "b" });
    expect(v.state.getState()).toMatchObject({ open: { note: "b" }, stats: false, looked: true });
    v.reset();
    expect(v.state.getState()).toMatchObject({ open: null, looked: false });
  });

  test("FR-TLINE-08 FR-TLINE-19 the newest recap opens at the first look; a label's click opens its day once", () => {
    expect(newestRecap(rows([LEDGER, note("o", "Older", "2026-11-28")]))).toEqual({
      note: "ledger",
    });
    expect(newestRecap(rows([JOB]))).toBeNull();
    const v = createTimelineView();
    v.take({ day: "2026-12-12", ask: 1 });
    expect(v.state.getState()).toMatchObject({ open: { day: "2026-12-12" }, reveal: 1 });
    v.open(null);
    v.take({ day: "2026-12-12", ask: 1 });
    expect(v.state.getState().open).toBeNull();
    v.take({ day: "2026-12-12", ask: 2 });
    expect(v.state.getState()).toMatchObject({ open: { day: "2026-12-12" }, reveal: 2 });
    expect(openKey(rows([LEDGER]), { day: "2026-12-12" })).toBe("ledger");
    // From then on it is that recap's row: a new date doesn't close it.
    v.toggleStats();
    v.settle("ledger");
    expect(v.state.getState()).toMatchObject({ open: { note: "ledger" }, stats: true });
    const moved = rows([{ ...LEDGER, playedOn: "2026-11-28" }], { note: "ledger" });
    expect(openKey(moved, { note: "ledger" })).toBe("ledger");
  });
});
