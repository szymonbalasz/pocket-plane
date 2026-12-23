// FR-SESS-20, SESS §9 "Game log": where the dividers go.
import { expect, test } from "bun:test";
import type { SessionView } from "@shared/sessions/schemas";
import { withDate } from "../sessions/labels";
import { sessionList } from "../sessions/store";
import { logDividers } from "./dividers";

const session = (id: string, date: string, play: SessionView["play"]): SessionView => ({
  id,
  name: id,
  date,
  recapNoteId: null,
  days: [{ day: date, startsAt: `${date}T00:00:00.000Z` }],
  movedLoot: [],
  play,
});
const line = (n: number, at: string) => ({ id: `e${n}`, n, at: `${at}:00.000Z` });
const of = (sessions: SessionView[], ...lines: ReturnType<typeof line>[]) =>
  [...logDividers(lines, sessionList(sessions).ofLine, 2026)].map(([id, l]) => [id, withDate(l)]);

test("FR-SESS-20 a divider above a session's first line, by its play's line numbers and not the time", () => {
  const list = [
    session("Session 37", "2026-12-01", [{ fromN: 1, toN: 3 }]),
    session("Session 38", "2026-12-06", [{ fromN: 6, toN: null }]),
  ];
  expect(
    of(
      list,
      line(1, "2026-12-01T18:00"),
      // Past midnight, still that session's.
      line(3, "2026-12-02T00:30"),
      line(6, "2026-12-06T18:00"),
      line(9, "2026-12-06T21:00"),
    ),
  ).toEqual([
    ["e1", "Session 37 · 1 Dec"],
    ["e6", "Session 38 · 6 Dec"],
  ]);
});

test("FR-SESS-20 lines in no session: the date of the first on the page, again for the next stretch", () => {
  const list = [session("Session 1", "2026-12-06", [{ fromN: 5, toN: 5 }])];
  expect(
    of(
      list,
      line(2, "2026-12-02T12:00"),
      line(3, "2026-12-02T17:59"),
      line(4, "2026-12-04T12:00"),
      line(5, "2026-12-06T12:00"),
      line(7, "2026-12-06T13:00"),
    ),
  ).toEqual([
    ["e2", "2 Dec"],
    ["e4", "4 Dec"],
    ["e5", "Session 1 · 6 Dec"],
    ["e7", "6 Dec"],
  ]);
});

test("FR-SESS-20 a session of several days heads each part of its play with its own name and date", () => {
  const list = [
    session("Session 2", "2026-12-06", [
      { fromN: 1, toN: 2 },
      { fromN: 9, toN: 9 },
    ]),
  ];
  expect(
    of(list, line(1, "2026-12-01T12:00"), line(5, "2026-12-04T12:00"), line(9, "2026-12-06T12:00")),
  ).toEqual([
    ["e1", "Session 2 · 6 Dec"],
    ["e5", "4 Dec"],
    ["e9", "Session 2 · 6 Dec"],
  ]);
  expect(of(list)).toEqual([]);
});

test("FR-SESS-20 a session named by its date: the date once", () => {
  const named = { ...session("s", "2026-12-22", [{ fromN: 1, toN: 1 }]), name: "22 Dec 2026" };
  expect(of([named], line(1, "2026-12-22T18:00"))).toEqual([["e1", "22 Dec 2026"]]);
});
