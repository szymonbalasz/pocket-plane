// `useSessions`' pure part: order, and which session a loot entry, an award and a log line belong to.
import { expect, test } from "bun:test";
import type { SessionView } from "@shared/sessions/schemas";
import { createOpenTarget, openSession } from "./open";
import { sessionList } from "./store";

const session = (id: string, date: string, o: Partial<SessionView> = {}): SessionView => ({
  id,
  name: id,
  date,
  recapNoteId: null,
  days: [{ day: date, startsAt: `${date}T00:00:00.000Z` }],
  movedLoot: [],
  play: [],
  ...o,
});
const SWORD = "2026-12-08T20:00:00.000Z";
const list = sessionList([
  session("one", "2026-12-01", { movedLoot: [SWORD], play: [{ fromN: 1, toN: 9 }] }),
  session("next", "2027-01-10", { upcoming: true }),
  session("two", "2026-12-06", { play: [{ fromN: 12, toN: null }] }),
]);

test("FR-SESS-20 newest first, upcoming included", () => {
  expect(list.sessions.map((s) => s.id)).toEqual(["next", "two", "one"]);
});

test("FR-SESS-05 FR-SESS-13 loot by date, or where it was moved; an item follows its entry", () => {
  const at = (createdAt: string, sessionId?: string) =>
    list.ofLoot({ createdAt, ...(sessionId ? { sessionId } : {}) })?.id ?? null;
  expect(at("2026-11-30T20:00:00.000Z")).toBeNull();
  expect(at(SWORD)).toBe("two");
  expect(at(SWORD, "one")).toBe("one");
  // A session this viewer doesn't hold: by date.
  expect(at(SWORD, "gone")).toBe("two");
  expect(at("2027-02-01T20:00:00.000Z")).toBe("two");
  expect(list.ofAward(SWORD)?.id).toBe("one");
  expect(list.ofAward("2026-12-08T20:00:00.001Z")?.id).toBe("two");
});

test("FR-SESS-20 a Game log line's session", () => {
  expect([1, 10, 12, 500].map((n) => list.ofLine(n)?.id ?? null)).toEqual([
    "one",
    null,
    "two",
    "two",
  ]);
});

test("FR-SESS-20 a second click on the same name asks again", () => {
  const target = createOpenTarget();
  const opened: string[] = [];
  const click = () => openSession("one", { you: null, open: (id) => void opened.push(id), target });
  click();
  click();
  expect(target.getState().target).toMatchObject({ sessionId: "one", ask: 2 });
  expect(opened).toHaveLength(2);
});
