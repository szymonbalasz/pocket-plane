// Recap notes (TLINE FR-TLINE-12, -13, -15) in-process: `notes.setPlayedOn` and `notes.writeRecap`
// by the DM and players, title clashes, the bin, both caps, and nothing in any log.
import { beforeEach, describe, expect, test } from "bun:test";
import { NoteChanged } from "@shared/linked-notes/events";
import {
  NOTE_DATE_SESSION_ONLY,
  NOTE_LIMIT_MESSAGE,
  NOTE_LIVE_MAX,
  type NoteCategory,
  type NoteRecord,
  type WriteRecapResult,
} from "@shared/linked-notes/schemas";
import { eq } from "drizzle-orm";
import { manualClock } from "../../commands/context";
import type { CommandError } from "../../commands/errors";
import { eventLog, gameLogEntry, note } from "../../db/schema";
import type { Actor, DispatchedEvent } from "../../events/types";
import type { Services } from "../../services";
import { seedSyncProbe } from "../../testing/seed";
import { createTestServices } from "../../testing/services";
import { NOTES_INTENTS as N } from "./commands";

const DAY = "2026-12-12";
const TITLE = "Session 12 Dec 2026";

let s: Services;
let clock: ReturnType<typeof manualClock>;
let events: DispatchedEvent[];
let dm: Actor;
let p1: Actor;
let other: Actor;

beforeEach(() => {
  clock = manualClock(Date.parse("2026-12-13T10:00:00Z"));
  s = createTestServices({ clock });
  const t = seedSyncProbe(s);
  events = [];
  s.bus.subscribe("test.recap-notes", (e) => {
    if (e.event.type === NoteChanged.type) events.push(e);
  });
  dm = { role: "dm", playerId: null, campaignId: t.campaignId };
  p1 = { role: "player", playerId: t.p1.id, campaignId: t.campaignId };
  other = { role: "dm", playerId: null, campaignId: t.secondCampaignId };
});

const run = <R>(name: string, input: unknown, actor: Actor = dm) =>
  s.commands.run(name, input, { actor }) as R;
const create = (title: string, category: NoteCategory = "session", actor: Actor = dm) =>
  run<{ noteId: string }>(N.create, { title, category }, actor).noteId;
const write = (playedOn = DAY, actor: Actor = dm) =>
  run<WriteRecapResult>(N.writeRecap, { playedOn }, actor);
const date = (noteId: string, playedOn: string | null, actor: Actor = dm) =>
  run<void>(N.setPlayedOn, { noteId, playedOn }, actor);
const code = (fn: () => unknown) => {
  try {
    fn();
  } catch (err) {
    return [(err as CommandError).code, (err as CommandError).message];
  }
  throw new Error("expected a refusal");
};
const row = (id: string) => s.db.select().from(note).where(eq(note.id, id)).get();
const lastChange = () => {
  const e = events.at(-1)?.event;
  const c = e?.changes[0];
  return {
    change: (e?.payload as { change: string } | undefined)?.change,
    before: c?.before as NoteRecord | null,
    after: c?.after as NoteRecord,
  };
};

describe("FR-TLINE-13 notes.setPlayedOn", () => {
  test("FR-TLINE-13 anyone sets, changes and clears a Session note's date; it moves who and when", () => {
    const id = create("The first job");
    clock.advance(60_000);
    date(id, DAY, p1);
    const { change, before, after } = lastChange();
    expect([change, before?.playedOn, after.playedOn]).toEqual(["dated", null, DAY]);
    expect(after).toMatchObject({
      updatedAt: clock.iso(),
      updatedBy: { role: "player", playerId: p1.playerId },
    });
    date(id, "2026-12-05");
    expect(row(id)?.playedOn).toBe("2026-12-05");
    date(id, null, p1);
    expect(row(id)?.playedOn).toBeNull();
  });

  test("FR-TLINE-13 the same date acks without a write", () => {
    const id = create("The first job");
    date(id, DAY);
    const seen = events.length;
    const was = row(id);
    clock.advance(60_000);
    date(id, DAY, p1);
    expect(events).toHaveLength(seen);
    expect(row(id)).toEqual(was as NonNullable<typeof was>);
  });

  test("FR-TLINE-13 another category, a binned note, another campaign's note and a date that isn't one are refused", () => {
    const npc = create("Duke Varen", "npc");
    expect(code(() => date(npc, DAY))).toEqual(["invalid", NOTE_DATE_SESSION_ONLY]);
    const id = create("The first job");
    expect(code(() => date(id, DAY, other))[0]).toBe("not_found");
    expect(code(() => date(id, "2026-02-30"))[0]).toBe("invalid");
    expect(code(() => run(N.setPlayedOn, { noteId: id }))[0]).toBe("invalid");
    run(N.delete, { noteId: id });
    expect(code(() => date(id, DAY))[0]).toBe("not_found");
  });

  test("FR-TLINE-13 the date is kept through another category and through the Recycle bin", () => {
    const id = create("The first job");
    date(id, DAY);
    run(N.setCategory, { noteId: id, category: "quest" });
    // Not a recap while it isn't a Session note: the day has none.
    expect(write().noteId).not.toBe(id);
    run(N.setCategory, { noteId: id, category: "session" });
    run(N.delete, { noteId: id });
    run(N.restore, { noteId: id });
    expect(row(id)?.playedOn).toBe(DAY);
  });
});

describe("FR-TLINE-12 FR-TLINE-15 notes.writeRecap", () => {
  test("FR-TLINE-12 two callers land in one Session note with the default title", () => {
    const first = write(DAY, p1);
    expect(first.created).toBe(true);
    expect(lastChange()).toMatchObject({
      change: "created",
      before: null,
      after: { title: TITLE, category: "session", playedOn: DAY, createdBy: { role: "player" } },
    });
    const seen = events.length;
    expect(write()).toEqual({ noteId: first.noteId, created: false });
    expect(events).toHaveLength(seen);
    expect(write("2026-12-05").noteId).not.toBe(first.noteId);
    // Another campaign's day is its own.
    expect(write(DAY, other).created).toBe(true);
  });

  test("FR-TLINE-15 several notes on that date → the oldest", () => {
    const old = create("Zebra");
    clock.advance(1000);
    const young = create("Aardvark");
    date(young, DAY);
    date(old, DAY);
    expect(write()).toEqual({ noteId: old, created: false });
  });

  test("FR-TLINE-15 the title taken: an undated Session note gets the date, any other note makes it (2), then (3)", () => {
    const undated = create(TITLE.toUpperCase());
    expect(write()).toEqual({ noteId: undated, created: false });
    expect(lastChange()).toMatchObject({ change: "dated", after: { playedOn: DAY } });
    // Now the title belongs to a note of another day, then "(2)" to another category.
    date(undated, "2026-12-01");
    const second = write();
    expect(row(second.noteId)?.title).toBe(`${TITLE} (2)`);
    run(N.setCategory, { noteId: second.noteId, category: "other" });
    const third = write();
    expect([third.created, row(third.noteId)?.title]).toEqual([true, `${TITLE} (3)`]);
  });

  test("FR-TLINE-15 a binned recap note doesn't count: its day gets a new one, and the bin's comes back with its date", () => {
    const first = write().noteId;
    run(N.delete, { noteId: first });
    const next = write();
    expect(next.created).toBe(true);
    expect(next.noteId).not.toBe(first);
    run(N.restore, { noteId: first });
    expect(row(first)).toMatchObject({ playedOn: DAY, title: `${TITLE} (restored)` });
  });

  test("FR-TLINE-15 1,000 live notes: a new one is refused, an existing recap note still answers", () => {
    const had = write().noteId;
    const base = row(had) as NonNullable<ReturnType<typeof row>>;
    const rows = Array.from({ length: NOTE_LIVE_MAX - 1 }, (_, i) => ({
      ...base,
      id: `fill-${i}`,
      title: `Fill ${i}`,
      titleFold: `fill ${i}`,
      playedOn: null,
    }));
    for (let i = 0; i < rows.length; i += 100) {
      s.db
        .insert(note)
        .values(rows.slice(i, i + 100))
        .run();
    }
    expect(code(() => write("2026-12-05"))).toEqual(["conflict", NOTE_LIMIT_MESSAGE]);
    expect(write()).toEqual({ noteId: had, created: false });
  });

  test("FR-TLINE-13 neither command adds a game log line or an event log row", () => {
    const logs = () => [
      s.db.select().from(eventLog).all().length,
      s.db.select().from(gameLogEntry).all().length,
    ];
    const before = logs();
    const { noteId } = write(DAY, p1);
    date(noteId, "2026-12-05");
    date(noteId, null);
    expect(logs()).toEqual(before);
  });

  test("FR-TLINE-12 input is a real day only", () => {
    for (const playedOn of ["2026-02-30", "1999-12-31", "12 Dec 2026", null, undefined]) {
      expect(code(() => run(N.writeRecap, { playedOn }))[0]).toBe("invalid");
    }
    expect(code(() => run(N.writeRecap, { playedOn: DAY, title: "x" }))[0]).toBe("invalid");
  });
});
