// FR-SESS-18: the DM note's draft: when it is saved, and that nothing typed is ever lost.
import { expect, test } from "bun:test";
import type { SaveDmNoteInput } from "@shared/sessions/schemas";
import {
  createDmNotes,
  DM_NOTE_MAX_MS,
  DM_NOTE_SAVE_MS,
  type DmNoteLink,
  type SavedNote,
} from "./dm-note";

function desk(saved: SavedNote = { text: "", version: 0 }) {
  const timers = new Map<number, { at: number; fn: () => void }>();
  let now = 0;
  let next = 0;
  const notes = createDmNotes({
    setTimeout: (fn, ms) => {
      timers.set(++next, { at: now + ms, fn });
      return next;
    },
    clearTimeout: (h) => timers.delete(h as number),
  });
  const landed = () => new Promise((r) => setImmediate(r));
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
    /** `ms` pass; every answer lands. */
    async wait(ms: number) {
      now += ms;
      for (const [h, t] of [...timers]) if (t.at <= now && timers.delete(h)) t.fn();
      await landed();
    },
    /** The typing pause ends. */
    pause(): Promise<void> {
      return this.wait(DM_NOTE_SAVE_MS);
    },
    leave: () => notes.leave(),
    landed,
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

test("FR-SESS-18 typing without a pause is saved every 3 s", async () => {
  const d = desk();
  let text = "";
  // A key every 200 ms for 8 s.
  for (let i = 0; i < 40; i++) {
    text += "x";
    d.type(text);
    await d.wait(200);
  }
  expect(d.sent.length).toBeGreaterThanOrEqual(2);
  expect(DM_NOTE_MAX_MS).toBe(3000);
  // Each on the version the one before made.
  expect(d.sent.map((s) => s.version)).toEqual(d.sent.map((_s, i) => i));
  await d.pause();
  expect(d.sent.at(-1)?.text).toBe(text);
  expect(d.draft()?.state).toBe("saved");
  const count = d.sent.length;
  await d.wait(10_000);
  expect(d.sent).toHaveLength(count);
});

test("FR-SESS-18 leaving the page sends what waits for its pause, once", async () => {
  const d = desk({ text: "", version: 7 });
  d.type("half a sent");
  // `pagehide`, then `visibilitychange`.
  d.leave();
  d.leave();
  expect(d.sent).toEqual([{ id: "s", version: 7, text: "half a sent" }]);
  await d.landed();
  await d.wait(10_000);
  expect(d.sent).toHaveLength(1);
  // Nothing unsaved: nothing to send.
  d.leave();
  expect(d.sent).toHaveLength(1);
});

test("FR-SESS-18 leaving during a save: the rest goes with its answer; refused, it never overwrites", async () => {
  const d = desk();
  d.type("a");
  d.leave();
  d.type("ab");
  d.leave();
  expect(d.sent).toHaveLength(1);
  await d.landed();
  expect(d.sent.at(-1)).toEqual({ id: "s", version: 1, text: "ab" });
  expect(d.draft()).toMatchObject({ text: "ab", state: "saved", base: 2 });

  const c = desk();
  c.type("a");
  c.record({ text: "theirs", version: 1 });
  c.answers(refuse("conflict", "This note was changed somewhere else"));
  c.leave();
  c.type("ab");
  c.leave();
  await c.landed();
  c.leave();
  await c.wait(10_000);
  expect(c.sent).toHaveLength(1);
  expect(c.draft()).toMatchObject({ text: "ab", state: "conflict" });
});

test("FR-SESS-18 typed on after a save whose answer was lost: no conflict with our own text, but with another's", async () => {
  const lost = async () => {
    const d = desk();
    d.type("one");
    d.answers(refuse("disconnected", "Connection lost"));
    await d.pause();
    d.type("one two");
    return d;
  };
  const older = refuse("conflict", "This note was changed somewhere else");
  const mine = await lost();
  mine.record({ text: "one", version: 1 });
  mine.answers((i) => (i.version === 0 ? older() : Promise.resolve({ version: 2 })));
  await mine.pause();
  expect(mine.sent.at(-1)).toEqual({ id: "s", version: 1, text: "one two" });
  expect(mine.draft()).toMatchObject({ text: "one two", state: "saved", base: 2 });

  const theirs = await lost();
  theirs.record({ text: "someone else's", version: 1 });
  theirs.answers(older);
  await theirs.pause();
  expect(theirs.draft()).toMatchObject({ text: "one two", state: "conflict" });
});
