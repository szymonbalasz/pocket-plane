// Recap notes in-process: what `notes.writeRecap` makes when titles clash, the bin or the cap is in the
// way, and what it refuses. Two callers, a rename and upcoming sessions: `sessions/sessions.test.ts`.
import { beforeEach, describe, expect, test } from "bun:test";
import { NOTE_LIMIT_MESSAGE, NOTE_LIVE_MAX } from "@shared/linked-notes/schemas";
import { eq } from "drizzle-orm";
import type { CommandError } from "../../commands/errors";
import { gameLogEntry, note } from "../../db/schema";
import { sessionsSetup } from "../sessions/testing";
import { NOTES_INTENTS as N } from "./commands";

const NAME = "Session 38";
let t: ReturnType<typeof sessionsSetup>;
let id: string;

beforeEach(() => {
  t = sessionsSetup("2026-12-12");
  id = t.save({ name: NAME });
});

const row = (noteId: string) => t.s.db.select().from(note).where(eq(note.id, noteId)).get();
const refusal = (fn: () => unknown) => {
  try {
    fn();
  } catch (err) {
    return [(err as CommandError).code, (err as CommandError).message];
  }
  throw new Error("expected a refusal");
};

describe("FR-SESS-15 notes.writeRecap", () => {
  test("a new Session note by whoever pressed, with no date of its own", () => {
    const { noteId } = t.writeRecap(id, t.p1Actor);
    expect(t.noteOf(noteId)).toMatchObject({
      title: NAME,
      category: "session",
      createdBy: { role: "player", playerId: t.p1.id },
    });
    expect(t.noteOf(noteId)).not.toHaveProperty("playedOn");
    expect(row(noteId)?.playedOn).toBeNull();
  });

  test("the title taken by any other note, a Session note too: (2), then (3); theirs stay as they are", () => {
    const other = t.sessionNote(NAME.toUpperCase());
    t.run(N.create, { title: `${NAME} (2)`, category: "other" });
    const made = t.writeRecap(id);
    expect([made.created, row(made.noteId)?.title]).toEqual([true, `${NAME} (3)`]);
    expect(row(other)?.title).toBe(NAME.toUpperCase());
  });

  test("a binned recap comes back beside the new one, as a note of its own", () => {
    const first = t.writeRecap(id).noteId;
    t.run(N.delete, { noteId: first });
    const next = t.writeRecap(id).noteId;
    t.run(N.restore, { noteId: first });
    expect(row(first)).toMatchObject({ deletedAt: null, title: `${NAME} (restored)` });
    expect(t.view(id).recapNoteId).toBe(next);
  });

  test("1,000 live notes: a new one is refused and links nothing, a recap that exists still answers", () => {
    const had = t.writeRecap(id).noteId;
    const second = t.save({ name: "Session 39", date: "2026-12-05" });
    const base = row(had) as NonNullable<ReturnType<typeof row>>;
    const rows = Array.from({ length: NOTE_LIVE_MAX - 1 }, (_, i) => ({
      ...base,
      id: `fill-${i}`,
      title: `Fill ${i}`,
      titleFold: `fill ${i}`,
    }));
    for (let i = 0; i < rows.length; i += 100)
      t.s.db
        .insert(note)
        .values(rows.slice(i, i + 100))
        .run();
    expect(refusal(() => t.writeRecap(second))).toEqual(["conflict", NOTE_LIMIT_MESSAGE]);
    expect(t.view(second).recapNoteId).toBeNull();
    expect(t.writeRecap(id)).toEqual({ noteId: had, created: false });
  });

  test("adds no game log line", () => {
    const lines = () => t.s.db.select().from(gameLogEntry).all().length;
    const before = lines();
    t.writeRecap(id);
    expect(lines()).toBe(before);
  });

  test("takes a session's ID and nothing else: a day, as before stored sessions, is refused", () => {
    const old = { playedOn: "2026-12-12" };
    for (const input of [old, { sessionId: id, ...old }, { sessionId: id, title: "x" }, {}])
      expect(refusal(() => t.run(N.writeRecap, input))[0]).toBe("invalid");
  });
});
