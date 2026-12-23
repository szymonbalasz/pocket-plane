// What the session dialogs promise (FR-SESS-10 – -12).
import { expect, test } from "bun:test";
import type { SessionView } from "@shared/sessions/schemas";
import { dateNotes, deleteNotes, mergeNotes, takenFrom } from "./dialog-text";

const session = (id: string, date: string, linked: string[] = [], played = true): SessionView => ({
  id,
  name: id,
  date,
  recapNoteId: null,
  days: [date, ...linked].map((day) => ({ day, startsAt: null })),
  movedLoot: [],
  play: played ? [{ fromN: 1, toN: 2 }] : [],
});
const A = session("Session 1", "2026-12-06", ["2026-12-07"]);
const B = session("Session 2", "2026-12-13");
const ALL = [A, B];

test("FR-SESS-10 the dialog names the session a linked day is taken from", () => {
  expect(takenFrom(ALL, "2026-12-07")?.name).toBe("Session 1");
  // Its own date is refused by the server, not taken; its own linked day isn't taken from anyone.
  expect(takenFrom(ALL, "2026-12-06")).toBeNull();
  expect(takenFrom(ALL, "2026-12-07", A)).toBeNull();
  const says = (date: string, s?: SessionView) =>
    dateNotes({ sessions: ALL, date, session: s, thisYear: 2026 });
  expect(says("2026-12-07")).toEqual(["7 Dec is taken from Session 1."]);
  expect(says("2026-12-07", B)).toEqual([
    "7 Dec is taken from Session 1.",
    "What players saw on 13 Dec stays with this session.",
  ]);
  expect(says("2026-12-13", B)).toEqual([]);
  expect(says("2026-12-20", session("Quiet", "2026-12-19", [], false))).toEqual([]);
});

test("FR-SESS-11 merge says what happens to the recap, and what New session brings back", () => {
  const says = (recap: boolean, intoRecap: boolean) =>
    mergeNotes({ session: A, into: B, recap, intoRecap, thisYear: 2026 }).join(" ");
  expect(says(false, true)).not.toContain("recap is");
  expect(says(true, false)).toContain("Its recap becomes Session 2's");
  expect(says(true, true)).toContain("the note goes to the Recycle bin");
  expect(says(false, false)).toContain("New session on 6 Dec brings back that day's play");
});

test("FR-SESS-12 delete says that the DM note goes and the recap stays", () => {
  const says = (recap: boolean) => deleteNotes({ session: A, recap, thisYear: 2026 }).join(" ");
  expect(says(true)).toContain("Its recap stays, under No session.");
  expect(says(false)).not.toContain("recap");
  expect(says(false)).toContain("Its DM note is deleted.");
});
