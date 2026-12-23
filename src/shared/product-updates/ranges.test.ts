import { expect, test } from "bun:test";
import { tableSessions } from "@shared/session-timeline/table-sessions";
import { extendSessions, type SessionBounds } from "@shared/stats/rules";
import { firstRunDayOf, firstRunOf, morningAfter } from "./first-run";
import { lastSessionOf, sinceSession } from "./last-session";
import { copiedText, rowsInRange, tickedAtFirst } from "./ranges";
import { shownText } from "./schemas";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** 20:00 where the test runs, so "the same evening" crosses its midnight. */
const T0 = new Date(2026, 11, 14, 20, 0, 0).getTime();
const iso = (ms: number) => new Date(ms).toISOString();

/** [hours after T0, players see it] → the last session as of `now` (hours after T0). */
function last(lines: [number, boolean][], now: number) {
  const sessions: SessionBounds[] = [];
  extendSessions(
    sessions,
    lines.map(([h, pub], i) => ({ n: i + 1, at: iso(T0 + h * HOUR), public: pub, feature: null })),
  );
  const s = lastSessionOf(tableSessions(sessions, []), T0 + now * HOUR);
  return (
    s && { day: s.day, from: (Date.parse(s.from) - T0) / HOUR, to: (Date.parse(s.to) - T0) / HOUR }
  );
}

test("FR-UPD-09 last session: the newest table session of an hour, finished 6 h ago", () => {
  const evening: [number, boolean][] = [
    [0, true],
    [3, true],
  ];
  expect(last([], 10)).toBeNull();
  expect(last(evening, 8.9)).toBeNull(); // still going on
  expect(last(evening, 9)).toEqual({ day: "2026-12-14", from: 0, to: 3 });
  // Under an hour, or lines only the DM sees: not a session; the one before counts.
  expect(last([...evening, [30, true], [30.9, true]], 100)?.from).toBe(0);
  expect(last([...evening, [30, false], [33, false]], 100)?.from).toBe(0);
  // The next evening while it is still going on doesn't move it; finished, it does.
  const two: [number, boolean][] = [...evening, [168, true], [171, true]];
  expect(last(two, 172)?.from).toBe(0);
  expect(last(two, 177)).toEqual({ day: "2026-12-21", from: 168, to: 171 });
  // Hidden lines after the last one players saw don't lengthen it, nor keep it going.
  expect(last([...evening, [6, false]], 9)).toEqual({ day: "2026-12-14", from: 0, to: 3 });
  // Across midnight it keeps the day it started.
  expect(
    last(
      [
        [0, true],
        [5.5, true],
      ],
      24,
    ),
  ).toEqual({ day: "2026-12-14", from: 0, to: 5.5 });
});

test("FR-SESS-20 What's new counts from the newest session before today: its last line players saw 6 h ago, or none and the end of its date", () => {
  const s = (name: string, date: string, seen: number | null) => ({
    name,
    date,
    lastSeenAt: seen === null ? null : iso(seen),
  });
  const s37 = s("Session 37", "2026-12-07", T0 - 7 * DAY);
  const s38 = s("Session 38", "2026-12-14", T0 + 5 * HOUR); // to 01:00
  const at = (list: Parameters<typeof sinceSession>[0], today: string, now: number) =>
    sinceSession(list, today, now);
  expect(at([], "2026-12-15", T0)).toBeNull();
  // Today's never counts, even once it is over; nor does yesterday's until 6 h after its last line.
  expect(at([s37, s38], "2026-12-14", T0 + 3 * HOUR)?.name).toBe("Session 37");
  expect(at([s38], "2026-12-15", T0 + 10.9 * HOUR)).toBeNull();
  expect(at([s37, s38], "2026-12-15", T0 + 10.9 * HOUR)?.name).toBe("Session 37");
  expect(at([s37, s38], "2026-12-15", T0 + 11 * HOUR)).toEqual({
    name: "Session 38",
    date: "2026-12-14",
    to: iso(T0 + 5 * HOUR),
  });
  // No line players saw: from the end of its date.
  expect(at([s37, s("At Ana's", "2026-12-12", null)], "2026-12-14", T0)).toEqual({
    name: "At Ana's",
    date: "2026-12-12",
    to: iso(new Date(2026, 11, 13).getTime()),
  });
});

test("FR-UPD-07 first run: the first start counts from 06:00 the morning after the update's own day, never the future; later ones from the start", () => {
  const id = "2026-12-14-traps";
  expect(morningAfter("2026-12-14")).toBe(new Date(2026, 11, 15, 6).getTime());
  // A month's end; a game that ended at 01:00 is before it, so the day's updates are still new.
  expect(morningAfter("2026-12-31")).toBe(new Date(2027, 0, 1, 6).getTime());
  expect(firstRunOf(id, T0 + 5 * DAY, true)).toBe(iso(morningAfter("2026-12-14")));
  expect(firstRunOf(id, T0, true)).toBe(iso(T0));
  expect(firstRunOf("2027-01-01-later", T0, true)).toBe(iso(T0));
  expect(firstRunOf(id, T0 + 5 * DAY, false)).toBe(iso(T0 + 5 * DAY));
});

test("FR-UPD-12 the day a row shows: a backdated update's own date, not the morning after; else the day it first ran", () => {
  const id = "2026-12-20-folders";
  const at = (...t: [number, number, number, number?]) => iso(new Date(...t).getTime());
  expect(firstRunDayOf(id, firstRunOf(id, new Date(2026, 11, 22, 18).getTime(), true))).toBe(
    "2026-12-20",
  );
  // The first start came before that morning.
  expect(firstRunDayOf(id, at(2026, 11, 21, 2))).toBe("2026-12-20");
  expect(firstRunDayOf(id, at(2026, 11, 20, 18))).toBe("2026-12-20");
  expect(firstRunDayOf(id, at(2026, 11, 21, 9))).toBe("2026-12-21");
  expect(firstRunDayOf(id, at(2026, 11, 28, 9))).toBe("2026-12-28");
  expect(firstRunDayOf("2027-03-01-later", at(2026, 11, 22, 18))).toBe("2026-12-22");
});

test("FR-UPD-10 FR-UPD-11 ranges: after the last line players saw, 30 days, all; no session → 30 days", () => {
  const rows = [
    { id: "today", firstRunAt: iso(T0) },
    { id: "at-the-end", firstRunAt: iso(T0 - 2 * DAY) },
    { id: "before", firstRunAt: iso(T0 - 29 * DAY) },
    { id: "old", firstRunAt: iso(T0 - 31 * DAY) },
  ];
  const ids = (range: "session" | "month" | "all", to: number | null) =>
    rowsInRange(rows, range, to === null ? null : { to: iso(to) }, T0).map((r) => r.id);
  expect(ids("session", T0 - 2 * DAY)).toEqual(["today"]);
  expect(ids("session", T0 - 2 * DAY - 1)).toEqual(["today", "at-the-end"]);
  expect(ids("session", T0 - 60 * DAY)).toEqual(["today", "at-the-end", "before", "old"]);
  expect(ids("session", null)).toEqual(["today", "at-the-end", "before"]);
  expect(ids("month", T0)).toEqual(["today", "at-the-end", "before"]);
  expect(ids("all", T0)).toHaveLength(4);
});

test("FR-UPD-13 ticked at first: everyone's updates, the newest 20", () => {
  const rows = Array.from({ length: 25 }, (_, i) => ({
    id: `u${i}`,
    audience: i === 1 ? ("dm" as const) : ("all" as const),
  }));
  const ticked = tickedAtFirst(rows);
  expect(ticked).toHaveLength(20);
  expect(ticked).not.toContain("u1");
  expect(ticked.at(-1)).toBe("u20");
});

test("FR-UPD-14 copied text: a line per update, never a DM-only one", () => {
  expect(
    copiedText([
      { title: "Blind rolls", text: "Only the DM sees them.", audience: "all" },
      { title: "Obsidian lantern", text: "Dim the table.", audience: "dm" },
      { title: "Map notes", text: "Pin a note.", audience: "all" },
    ]),
  ).toBe("What's new\n• Blind rolls: Only the DM sees them.\n• Map notes: Pin a note.");
});

test("FR-UPD-18 the notification's line: the title of one, the number of more", () => {
  expect(shownText([{ title: "Blind rolls" }])).toBe("What's new: Blind rolls");
  expect(shownText([{ title: "A" }, { title: "B" }])).toBe("What's new: 2 updates");
});
