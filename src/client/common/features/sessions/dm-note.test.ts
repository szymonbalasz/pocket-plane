// FR-SESS-18: the DM note's draft: when it is saved, and that nothing typed is ever lost.
import { expect, test } from "bun:test";
import type { SaveDmNoteInput } from "@shared/sessions/schemas";
import { createDmNotes, type DmNoteLink, type SavedNote } from "./dm-note";

function desk(saved: SavedNote = { text: "", version: 0 }) {
  const timers: (() => void)[] = [];
  const notes = createDmNotes({
    setTimeout: (fn) => timers.push(fn) - 1,
    clearTimeout: (h) => {
      timers[h as number] = () => {};
    },
  });
  const sent: SaveDmNoteInput[] = [];
  let answer: (input: SaveDmNoteInput) => Promise<{ version: number }> = async (i) => ({
    version: i.version + 1,
  });
  const link: DmNoteLink = {
    send: (i) => {
      sent.push(i);
      return answer(i);
    },
    saved: () => saved,
  };
  return {
    notes,
    sent,
    type: (text: string) => notes.type("s", text, saved, link),
    /** The typing pause ends; every answer lands. */
    async pause() {
      for (const fn of timers.splice(0)) fn();
      await new Promise((r) => setImmediate(r));
    },
    answers: (fn: typeof answer) => {
      answer = fn;
    },
    draft: () => notes.store.getState().s,
    record: (next: SavedNote) => {
      saved = next;
      notes.settle("s", next);
    },
    resume: () => notes.resume("s", link),
  };
}
const refuse = (code: string, message: string) => () => Promise.reject({ code, message });

test("FR-SESS-18 one save after typing stops, on the version it was typed on; the draft goes once the record has it", async () => {
  const d = desk({ text: "", version: 3 });
  d.type("a");
  d.type("ab");
  expect(d.sent).toEqual([]);
  await d.pause();
  expect(d.sent).toEqual([{ id: "s", version: 3, text: "ab" }]);
  expect(d.draft()).toMatchObject({ text: "ab", state: "saved", base: 4 });
  d.record({ text: "", version: 3 });
  expect(d.draft()?.text).toBe("ab");
  d.record({ text: "ab", version: 4 });
  expect(d.draft()).toBeUndefined();
});

test("FR-SESS-18 what is typed during a save goes next, on the new version", async () => {
  const d = desk();
  d.type("a");
  d.answers(async (i) => {
    if (i.version === 0) d.type("a, then b");
    return { version: i.version + 1 };
  });
  await d.pause();
  expect(d.draft()).toMatchObject({ text: "a, then b", state: "typing", base: 1 });
  await d.pause();
  expect(d.sent.at(-1)).toEqual({ id: "s", version: 1, text: "a, then b" });
});

test("FR-SESS-18 an older version: conflict, the draft is kept, typed on and never sent again", async () => {
  const d = desk();
  d.type("mine");
  d.record({ text: "theirs", version: 1 });
  d.answers(refuse("conflict", "This note was changed somewhere else"));
  await d.pause();
  expect(d.draft()).toMatchObject({
    text: "mine",
    state: "conflict",
    message: "This note was changed somewhere else",
  });
  d.type("mine, more");
  await d.pause();
  expect(d.sent).toHaveLength(1);
  expect(d.draft()).toMatchObject({ text: "mine, more", state: "conflict" });
  d.notes.discard("s");
  expect(d.draft()).toBeUndefined();
});

test("FR-SESS-18 a lost connection: the draft waits and goes out on its return; a save whose answer was lost is no conflict", async () => {
  const d = desk();
  d.type("words");
  d.answers(refuse("disconnected", "Connection lost"));
  await d.pause();
  expect(d.draft()).toMatchObject({ text: "words", state: "waiting", message: null });
  // The server did save it, as version 1.
  d.record({ text: "words", version: 1 });
  d.answers(refuse("conflict", "This note was changed somewhere else"));
  d.resume();
  await d.pause();
  expect(d.draft()).toMatchObject({ state: "saved", base: 1 });
});

test("FR-SESS-18 a full note is refused with its reason; the next keystroke tries again", async () => {
  const d = desk();
  d.type("too long");
  d.answers(refuse("invalid", "The DM note is full"));
  await d.pause();
  expect(d.draft()).toMatchObject({ state: "failed", message: "The DM note is full" });
  d.answers(async () => ({ version: 1 }));
  d.type("short");
  await d.pause();
  expect(d.draft()).toMatchObject({ state: "saved" });
});
