// SESS §6.3, §6.4 in-process: relink, the recap, merge and its undo, delete, the days in no session.
import { describe, expect, test } from "bun:test";
import { NOTE_BIN_MAX, NOTE_BODY_MAX_BYTES, type NoteRecord } from "@shared/linked-notes/schemas";
import { LOOT_ENTRY_TYPE } from "@shared/party-loot/schemas";
import { SESSION_DM_NOTE_TYPE, SESSIONS_INTENTS } from "@shared/sessions/schemas";
import { sessionList } from "@ui/features/sessions/store";
import { eq } from "drizzle-orm";
import type { CommandError } from "../../commands/errors";
import { encounter, gameLogEntry, lootEntry, note } from "../../db/schema";
import { readEventLog } from "../../events/log";
import type { Viewer } from "../../ws/records";
import { NOTES_INTENTS } from "../linked-notes/commands";
import { startOfDay } from "./build";
import { plays } from "./play";
import { sessionsSetup } from "./testing";

const refusal = (f: () => unknown) => {
  try {
    f();
  } catch (err) {
    const { code, message } = err as CommandError;
    return { code, message };
  }
  throw new Error("expected a refusal");
};

/** Two played sessions a week apart, Session 1 on 1 Dec and Session 2 on 8 Dec; now 10 Dec. */
function played() {
  const t = sessionsSetup("2026-12-01");
  t.roll(t.p1Actor);
  const one = t.save({ name: "Session 1" });
  t.to("2026-12-08");
  t.roll(t.p1Actor);
  const two = t.save({ name: "Session 2" });
  t.to("2026-12-10");
  /** The session a loot entry reads, by the rules both clients use. */
  const label = (entryId: string, v: Viewer = t.p1V): string | null => {
    const e = t.s.db.select().from(lootEntry).where(eq(lootEntry.id, entryId)).get();
    return sessionList(t.list(v)).ofLoot(e as never)?.name ?? null;
  };
  const lootOn = (day: string, text?: string) => {
    t.to(day);
    const id = t.loot(text);
    return id;
  };
  const fight = (status: "planned" | "started" | "ended" = "ended") => {
    const at = t.clock.iso();
    const id = `fight-${status}`;
    t.s.db
      .insert(encounter)
      .values({
        id,
        campaignId: t.campaignId,
        seq: status === "planned" ? 2 : 1,
        name: "Ambush",
        status,
        createdAt: at,
        updatedAt: at,
      })
      .run();
    return id;
  };
  const fightAt = (id: string) =>
    t.s.db.select().from(encounter).where(eq(encounter.id, id)).get()?.sessionId ?? null;
  return { ...t, one, two, label, lootOn, fight, fightAt };
}

describe("FR-SESS-13 relink", () => {
  test("a loot entry moves to a session and back to by date; its awarded items' time goes along", () => {
    const t = played();
    const sword = t.lootOn("2026-12-10");
    expect(t.label(sword)).toBe("Session 2");
    const sent = t.sent(t.p1V, () => t.relink({ loot: sword, sessionId: t.one }));
    expect(sent).toMatchObject([{ type: "session", op: "upsert", id: t.one }]);
    expect(t.label(sword)).toBe("Session 1");
    expect(t.view(t.one, t.p1V).movedLoot).toHaveLength(1);
    t.relink({ loot: sword, sessionId: null });
    expect(t.label(sword)).toBe("Session 2");
    expect(t.view(t.one, t.p1V).movedLoot).toEqual([]);
  });

  test("players get the entry with its session; where it already is → ack, no event", () => {
    const t = played();
    const sword = t.lootOn("2026-12-10");
    const from = t.events.length;
    t.relink({ loot: sword, sessionId: t.one });
    const wire = t.events
      .slice(from)
      .flatMap((e) => t.s.records.filterChanges(e.event.changes, t.p1V).changes);
    expect(wire.find((c) => c.type === LOOT_ENTRY_TYPE)).toMatchObject({
      data: { sessionId: t.one },
    });
    const n = t.events.length;
    t.relink({ loot: sword, sessionId: t.one });
    expect(t.events).toHaveLength(n);
  });

  test("loot players can't see isn't moved, but a move of it can be undone", () => {
    const t = played();
    const sword = t.lootOn("2026-12-10");
    const hide = () =>
      t.s.db.update(lootEntry).set({ itemHidden: true }).where(eq(lootEntry.id, sword)).run();
    t.relink({ loot: sword, sessionId: t.one });
    hide();
    expect(refusal(() => t.relink({ loot: sword, sessionId: t.two })).code).toBe("invalid");
    t.relink({ loot: sword, sessionId: null });
    expect(t.view(t.one).movedLoot).toEqual([]);
  });

  test("a fight's stats go to that session only; one that hasn't started is refused", () => {
    const t = played();
    const id = t.fight();
    t.relink({ fight: id, sessionId: t.one });
    const play = (s: string) =>
      plays(t.sources, {
        db: t.s.db,
        campaignId: t.campaignId,
        role: "player",
        today: "2026-12-10",
      }).find((x) => x.id === s);
    expect([...(play(t.one)?.fightsIn ?? [])]).toEqual([id]);
    expect([...(play(t.two)?.fightsOut ?? [])]).toEqual([id]);
    t.relink({ fight: id, sessionId: null });
    expect(t.fightAt(id)).toBeNull();
    expect(refusal(() => t.relink({ fight: t.fight("planned"), sessionId: t.one })).code).toBe(
      "invalid",
    );
  });

  test("a day: linked, moved on, back in no session and set aside", () => {
    const t = played();
    t.roll(t.p2Actor);
    expect(t.loose()).toEqual([{ day: "2026-12-10", lines: 1, players: 1 }]);
    t.relink({ day: "2026-12-10", sessionId: t.one });
    expect(t.loose()).toEqual([]);
    expect(t.view(t.one, t.p1V).play).toHaveLength(2);
    t.relink({ day: "2026-12-10", sessionId: t.two });
    expect(t.view(t.one, t.p1V).play).toHaveLength(1);
    t.relink({ day: "2026-12-10", sessionId: null });
    expect(t.days()).toEqual([{ day: "2026-12-10", sessionId: null }]);
    expect(t.loose()).toHaveLength(1);
    expect(refusal(() => t.relink({ day: "2026-12-01", sessionId: t.two }))).toEqual({
      code: "conflict",
      message: "Session 1 is already on 1 Dec",
    });
    expect(refusal(() => t.relink({ day: "2026-12-05", sessionId: t.two })).code).toBe("invalid");
  });

  test("FR-SESS-05 a linked day of DM-only lines stays out of players' records and counts for no loot", () => {
    const t = played();
    t.roll(t.dm);
    t.relink({ day: "2026-12-10", sessionId: t.one });
    const sword = t.lootOn("2026-12-11");
    expect(t.label(sword)).toBe("Session 2");
    expect(t.label(sword, t.dmV)).toBe("Session 2");
    expect(JSON.stringify(t.list(t.p1V))).not.toContain("2026-12-10");
  });

  test("an upcoming target, an unknown one, another campaign's loot, a player", () => {
    const t = played();
    const sword = t.lootOn("2026-12-10");
    const next = t.save({ name: "SECRET", date: "2026-12-20" });
    expect(refusal(() => t.relink({ loot: sword, sessionId: next }))).toEqual({
      code: "invalid",
      message: "SECRET hasn't been played yet",
    });
    expect(refusal(() => t.relink({ loot: sword, sessionId: "nope" })).code).toBe("not_found");
    expect(refusal(() => t.relink({ loot: "nope", sessionId: t.one })).code).toBe("not_found");
    expect(refusal(() => t.relink({ fight: "nope", sessionId: t.one })).code).toBe("not_found");
    const asPlayer = [next, "nope"].map((sessionId) =>
      refusal(() => t.relink({ loot: sword, sessionId }, t.p1Actor)),
    );
    expect(asPlayer[0]).toEqual(asPlayer[1]);
    expect(asPlayer[0]?.code).toBe("forbidden");
  });
});

describe("FR-SESS-17 setRecap", () => {
  const set = (t: ReturnType<typeof played>, id: string, noteId: string | null) =>
    t.run(SESSIONS_INTENTS.setRecap, { id, noteId });

  test("a Session note takes the session's name, links follow, its old title stays as a heading", () => {
    const t = played();
    const heist = t.sessionNote("The heist", "We got in.");
    const other = t.sessionNote("Loose ends", "See [[The heist]] and [[the heist|that night]].");
    set(t, t.one, heist);
    expect(t.noteOf(heist).title).toBe("Session 1");
    expect(t.bodyOf(heist)).toBe("## The heist\n\nWe got in.");
    expect(t.bodyOf(other)).toBe("See [[Session 1]] and [[Session 1|that night]].");
    expect(t.view(t.one, t.p1V).recapNoteId).toBe(heist);
    // Off again: under No session, title unchanged.
    set(t, t.one, null);
    expect(t.view(t.one, t.p1V).recapNoteId).toBeNull();
    expect(t.noteOf(heist).title).toBe("Session 1");
  });

  test("a title that is only a date isn't kept", () => {
    const t = played();
    const n = t.sessionNote("Session 1 Dec 2026", "We got in.");
    set(t, t.one, n);
    expect(t.bodyOf(n)).toBe("We got in.");
  });

  test("refused: a session with a recap, another's recap, another category, a binned note, upcoming, too full", () => {
    const t = played();
    const had = t.writeRecap(t.one).noteId;
    const n = t.sessionNote("The heist");
    expect(refusal(() => set(t, t.one, n))).toEqual({
      code: "conflict",
      message: "Session 1 already has a recap",
    });
    expect(refusal(() => set(t, t.two, had)).code).toBe("conflict");
    const quest = t.run<{ noteId: string }>(NOTES_INTENTS.create, {
      title: "Q",
      category: "quest",
    });
    expect(refusal(() => set(t, t.two, quest.noteId)).code).toBe("invalid");
    const next = t.save({ name: "Next", date: "2026-12-20" });
    expect(refusal(() => set(t, next, n)).message).toBe("Next hasn't been played yet");
    t.setBody(n, "x".repeat(NOTE_BODY_MAX_BYTES - 5));
    expect(refusal(() => set(t, t.two, n)).code).toBe("conflict");
    expect(t.noteOf(n).title).toBe("The heist");
    expect(t.view(t.two).recapNoteId).toBeNull();
    t.run(NOTES_INTENTS.delete, { noteId: n });
    expect(refusal(() => set(t, t.two, n)).code).toBe("not_found");
    // A binned recap counts as none.
    t.run(NOTES_INTENTS.delete, { noteId: had });
    const fresh = t.sessionNote("Fresh");
    set(t, t.one, fresh);
    expect(t.view(t.one).recapNoteId).toBe(fresh);
  });
});

describe("FR-SESS-15 FR-SESS-16 a recap in Notes", () => {
  test("the DM's rename renames the session; a player's is refused; its category stays", () => {
    const t = played();
    const { noteId } = t.writeRecap(t.one);
    const rename = (title: string, actor = t.dm) =>
      t.run(NOTES_INTENTS.rename, { noteId, title }, actor);
    rename("The cellar");
    expect(t.view(t.one, t.p1V).name).toBe("The cellar");
    expect(t.noteOf(noteId).title).toBe("The cellar");
    expect(refusal(() => rename("Mine", t.p1Actor))).toEqual({
      code: "forbidden",
      message: "The DM names sessions",
    });
    expect(refusal(() => rename("session 2")).code).toBe("conflict");
    expect(
      refusal(() => t.run(NOTES_INTENTS.setCategory, { noteId, category: "npc" }, t.p1Actor)),
    ).toEqual({ code: "invalid", message: "This note is a session's recap" });
    // Any other note is as before.
    const free = t.sessionNote("Free");
    t.run(NOTES_INTENTS.rename, { noteId: free, title: "Freer" }, t.p1Actor);
    t.run(NOTES_INTENTS.setCategory, { noteId: free, category: "npc" }, t.p1Actor);
    expect(t.noteOf(free)).toMatchObject({ title: "Freer", category: "npc" });
  });

  test("a binned recap that comes back is the recap again, under its session's name", () => {
    const t = played();
    const { noteId } = t.writeRecap(t.one);
    t.run(NOTES_INTENTS.delete, { noteId });
    t.sessionNote("Session 1");
    t.run(NOTES_INTENTS.restore, { noteId });
    expect(t.noteOf(noteId)).toMatchObject({ title: "Session 1 (2)", deletedAt: null });
    expect(t.view(t.one).recapNoteId).toBe(noteId);
  });
});

describe("FR-SESS-11 merge", () => {
  test("date, linked days, play, moved loot and fights go to the target; the session is gone", () => {
    const t = played();
    t.roll(t.p1Actor);
    t.relink({ day: "2026-12-10", sessionId: t.one });
    const sword = t.lootOn("2026-12-10");
    const fight = t.fight();
    t.relink({ loot: sword, sessionId: t.one });
    t.relink({ fight, sessionId: t.one });
    const sent = t.sent(t.p1V, () => t.merge(t.one, t.two));
    expect(sent).toMatchObject([
      { type: "session", id: t.one, op: "delete" },
      { type: "session", id: t.two, op: "upsert" },
    ]);
    expect(t.names(t.p1V)).toEqual(["Session 2"]);
    expect(t.view(t.two, t.p1V).days.map((d) => d.day)).toEqual([
      "2026-12-08",
      "2026-12-01",
      "2026-12-10",
    ]);
    expect(t.view(t.two, t.p1V).play).toHaveLength(3);
    expect(t.label(sword)).toBe("Session 2");
    expect(t.fightAt(fight)).toBe(t.two);
  });

  test("a session without a line: its date keeps counting for loot; New session there brings the loot back", () => {
    const t = played();
    t.to("2026-12-09");
    const talk = t.save({ name: "The talk" });
    const ring = t.loot("Ring");
    t.to("2026-12-10");
    // Into the session before last: without the date, the ring would fall to Session 2.
    t.merge(talk, t.one);
    expect(t.view(t.one, t.p1V).days).toEqual([
      { day: "2026-12-01", startsAt: startOfDay("2026-12-01") },
      { day: "2026-12-09", startsAt: startOfDay("2026-12-09") },
    ]);
    for (const v of [t.p1V, t.dmV]) expect(t.label(ring, v)).toBe("Session 1");
    // Carried along by a later merge.
    t.merge(t.one, t.two);
    expect(t.view(t.two, t.p1V).days.map((d) => d.day)).toContain("2026-12-09");
    expect(t.label(ring)).toBe("Session 2");
    t.save({ name: "The talk again", date: "2026-12-09" });
    expect(t.label(ring)).toBe("The talk again");
    expect(t.view(t.two, t.p1V).days.map((d) => d.day)).not.toContain("2026-12-09");
  });

  test("New session on the old date brings the day's play and by-date loot back, not what was moved", () => {
    const t = played();
    t.to("2026-12-02");
    const byDate = t.loot("Coins");
    t.to("2026-12-10");
    const moved = t.loot("Moved");
    t.relink({ loot: moved, sessionId: t.one });
    t.merge(t.one, t.two);
    expect([t.label(byDate), t.label(moved)]).toEqual(["Session 2", "Session 2"]);
    t.save({ name: "Back", date: "2026-12-01" });
    expect([t.label(byDate), t.label(moved)]).toEqual(["Back", "Session 2"]);
    expect(t.view(t.two).play).toHaveLength(1);
  });

  test("both recaps join in one change, links lead to the target's, the other goes to the bin", () => {
    const t = played();
    const [a, b] = [t.writeRecap(t.one).noteId, t.writeRecap(t.two).noteId];
    t.setBody(a, "First, see [[Session 2]].");
    t.setBody(b, "Second.");
    const third = t.sessionNote("Links", "[[Session 1|then]] and [[Session 2]]");
    t.merge(t.one, t.two);
    expect(t.bodyOf(b)).toBe("Second.\n\n## Session 1\n\nFirst, see [[Session 2]].");
    expect(t.bodyOf(third)).toBe("[[Session 2|then]] and [[Session 2]]");
    expect(t.noteOf(a).deletedAt).not.toBeNull();
    expect(t.view(t.two, t.p1V).recapNoteId).toBe(b);
  });

  test("only the merged one has a recap: it becomes the target's and takes its name", () => {
    const t = played();
    const a = t.writeRecap(t.one).noteId;
    t.setBody(a, "First.");
    t.merge(t.one, t.two);
    expect(t.noteOf(a)).toMatchObject({ title: "Session 2", deletedAt: null });
    expect(t.bodyOf(a)).toBe("First.");
    expect(t.view(t.two).recapNoteId).toBe(a);
  });

  test("only the target has one, or its own is in the bin", () => {
    const t = played();
    const b = t.writeRecap(t.two).noteId;
    t.merge(t.one, t.two);
    expect(t.view(t.two).recapNoteId).toBe(b);
    expect(t.bodyOf(b)).toBe("");

    const u = played();
    const binned = u.writeRecap(u.two).noteId;
    u.run(NOTES_INTENTS.delete, { noteId: binned });
    const live = u.writeRecap(u.one).noteId;
    u.merge(u.one, u.two);
    expect(u.view(u.two).recapNoteId).toBe(live);
    expect(u.noteOf(binned).deletedAt).not.toBeNull();
  });

  test("the DM notes join below a heading, for the DM only, and never in the event log", () => {
    const t = played();
    const put = (id: string, text: string) =>
      t.run(SESSIONS_INTENTS.saveDmNote, { id, version: 0, text });
    put(t.one, "SECRET-1");
    put(t.two, "SECRET-2");
    const toPlayer = t.sent(t.p1V, () => t.merge(t.one, t.two));
    expect(t.load(t.dmV, SESSION_DM_NOTE_TYPE, [t.two])).toMatchObject([
      { text: "SECRET-2\n\n## Session 1\n\nSECRET-1", version: 2 },
    ]);
    expect(JSON.stringify(toPlayer)).not.toContain("SECRET");
    expect(JSON.stringify(readEventLog(t.s.db, t.campaignId))).not.toContain("SECRET-");
  });

  test("refused, and nothing changes: itself, upcoming on either side, texts over 32 KiB, a full bin", () => {
    const t = played();
    const next = t.save({ name: "Next", date: "2026-12-20" });
    expect(refusal(() => t.merge(t.one, t.one)).code).toBe("invalid");
    for (const [a, b] of [
      [t.one, next],
      [next, t.one],
    ] as const)
      expect(refusal(() => t.merge(a, b))).toEqual({
        code: "invalid",
        message: "Next hasn't been played yet",
      });

    const half = "x".repeat(NOTE_BODY_MAX_BYTES / 2);
    for (const id of [t.one, t.two])
      t.run(SESSIONS_INTENTS.saveDmNote, { id, version: 0, text: half });
    const before = JSON.stringify(t.list());
    expect(refusal(() => t.merge(t.one, t.two)).code).toBe("conflict");
    t.run(SESSIONS_INTENTS.saveDmNote, { id: t.one, version: 1, text: "" });

    const [a, b] = [t.writeRecap(t.one).noteId, t.writeRecap(t.two).noteId];
    for (const id of [a, b]) t.setBody(id, half);
    expect(refusal(() => t.merge(t.one, t.two)).code).toBe("conflict");
    t.setBody(a, "short");
    const at = t.clock.iso();
    t.s.db.transaction((tx) => {
      for (let i = 0; i < NOTE_BIN_MAX; i++)
        tx.insert(note)
          .values({
            id: `bin-${i}`,
            campaignId: t.campaignId,
            title: `Bin ${i}`,
            titleFold: `bin ${i}`,
            createdByRole: "dm",
            createdAt: at,
            updatedAt: at,
            updatedByRole: "dm",
            deletedAt: at,
            deletedByRole: "dm",
          })
          .run();
    });
    expect(refusal(() => t.merge(t.one, t.two)).message).toContain("Recycle bin is full");
    expect(t.bodyOf(b)).toBe(half);
    expect(JSON.stringify(t.list().map((s) => ({ ...s, recapNoteId: null })))).toBe(before);
  });
});

describe("FR-SESS-12 delete", () => {
  test("nothing else is gone: loot falls to the session before, what was moved is by date, the recap stays", () => {
    const t = played();
    const byDate = t.lootOn("2026-12-10");
    const moved = t.loot("Moved");
    const fight = t.fight();
    t.relink({ loot: moved, sessionId: t.two });
    t.relink({ fight, sessionId: t.two });
    const recap = t.writeRecap(t.two).noteId;
    const lines = t.s.db.select().from(gameLogEntry).all().length;
    expect(t.sent(t.p1V, () => t.remove(t.two))).toMatchObject([
      { type: "session", id: t.two, op: "delete" },
    ]);
    expect([t.label(byDate), t.label(moved)]).toEqual(["Session 1", "Session 1"]);
    expect(t.fightAt(fight)).toBeNull();
    const kept: NoteRecord = t.noteOf(recap);
    expect(kept).toMatchObject({ title: "Session 2", category: "session", deletedAt: null });
    expect(t.s.db.select().from(gameLogEntry).all()).toHaveLength(lines);
    // The day has lines: set aside, listed, and New session there brings it back.
    expect(t.days()).toEqual([{ day: "2026-12-08", sessionId: null }]);
    expect(t.loose()).toEqual([{ day: "2026-12-08", lines: 1, players: 1 }]);
    const again = t.save({ date: "2026-12-08" });
    expect(t.view(again).play).toHaveLength(1);
    expect(t.days()).toEqual([]);
  });

  test("a day without a line is free again; an upcoming one goes without a word to players", () => {
    const t = played();
    const talk = t.save({ name: "Talk", date: "2026-12-09" });
    t.remove(talk);
    expect(t.days()).toEqual([]);
    const next = t.save({ name: "SECRET", date: "2026-12-20" });
    expect(t.sent(t.p1V, () => t.remove(next))).toEqual([]);
    expect(refusal(() => t.remove(next)).code).toBe("not_found");
  });
});

test("sessions.days: the DM's midweek rolls and a lone player's, newest first; players can't ask", () => {
  const t = played();
  t.to("2026-12-03");
  t.to("2026-12-10");
  t.roll(t.dm);
  t.roll(t.dm);
  t.to("2026-12-11");
  t.roll(t.p1Actor);
  t.roll(t.dm);
  expect(t.loose()).toEqual([
    { day: "2026-12-11", lines: 2, players: 1 },
    { day: "2026-12-10", lines: 2, players: 0 },
  ]);
  expect(refusal(() => t.run(SESSIONS_INTENTS.days, {}, t.p1Actor)).code).toBe("forbidden");
});
