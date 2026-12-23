// Sessions in-process (SESS §6): saving, what belongs to one, recaps, the DM note, and what each role
// is sent.
import { describe, expect, test } from "bun:test";
import { SESSION_DM_NOTE_TYPE, SESSIONS_INTENTS } from "@shared/sessions/schemas";
import { eq } from "drizzle-orm";
import { encounter, lootEntry, sessionDay } from "../../db/schema";
import { readEventLog } from "../../events/log";
import { SET_FEATURE_INTENT } from "../campaign-management/features";
import { NOTES_INTENTS } from "../linked-notes/commands";
import { SessionsRead } from "../stats/sessions-read";
import { codeOf, errorOf } from "../strongholds/testing";
import { startOfDay } from "./build";
import { plays } from "./play";
import { HOUR, sessionsSetup } from "./testing";

describe("FR-SESS-01 FR-SESS-02 FR-SESS-09 a new session", () => {
  test("FR-SESS-09 without input: today, with the suggested name", () => {
    const t = sessionsSetup("2026-12-06");
    const first = t.save();
    expect(t.view(first)).toMatchObject({ name: "6 Dec 2026", date: "2026-12-06" });
    t.save({ name: "Session 37", date: "2026-11-01" });
    t.to("2026-12-13");
    expect(t.view(t.save()).name).toBe("Session 38");
  });

  test("FR-SESS-01 a date holds one session; FR-SESS-02 a name is unique ignoring case", () => {
    const t = sessionsSetup("2026-12-06");
    const id = t.save({ name: "Session 38" });
    expect(errorOf(() => t.save({ name: "Other" }))).toMatchObject({
      code: "conflict",
      message: "Session 38 is already on 6 Dec",
    });
    expect(errorOf(() => t.save({ name: "SESSION 38", date: "2025-12-01" }))).toMatchObject({
      code: "conflict",
      message: "A session with that name exists",
    });
    expect(codeOf(() => t.save({ name: "a [[b]]", date: "2025-12-01" }))).toBe("invalid");
    expect(codeOf(() => t.save({ date: "2026-02-30" }))).toBe("invalid");
    expect(codeOf(() => t.save({ id: "nope", name: "x" }))).toBe("not_found");
    // Its own name in another case is no clash; the same values write nothing.
    t.save({ id, name: "session 38" });
    expect(t.names()).toEqual(["session 38"]);
    const logged = readEventLog(t.s.db, t.campaignId).length;
    t.save({ id, name: "session 38" });
    expect(readEventLog(t.s.db, t.campaignId)).toHaveLength(logged);
  });

  test("SESS §10 only the DM; another campaign's session is unknown", () => {
    const t = sessionsSetup();
    const id = t.save();
    expect(codeOf(() => t.save({ name: "Mine" }, t.p1Actor))).toBe("forbidden");
    expect(codeOf(() => t.save({ id, name: "Theirs" }, t.dmSecond))).toBe("not_found");
    expect(
      codeOf(() => t.run(SESSIONS_INTENTS.saveDmNote, { id, version: 0, text: "" }, t.p1Actor)),
    ).toBe("forbidden");
  });
});

describe("FR-SESS-03 FR-SESS-04 play", () => {
  test("FR-SESS-04 both players' stretch is the session's; the DM's test that day and midweek isn't", () => {
    const t = sessionsSetup("2026-12-06");
    t.roll(t.dm); // n 1: a hidden test, over 6 h before the players
    t.clock.advance(7 * HOUR);
    t.roll(t.p1Actor); // 2
    t.roll(t.dm); // 3, hidden
    const id = t.save();
    expect(t.view(id).play).toEqual([{ fromN: 2, toN: null }]);
    t.to("2026-12-09");
    t.roll(t.dm); // 4, in no session
    expect(t.view(id).play).toEqual([{ fromN: 2, toN: 3 }]);
    // Players' stay open until a line they see begins another, then end at the last one they saw.
    expect(t.view(id, t.p1V).play).toEqual([{ fromN: 2, toN: null }]);
    t.roll(t.dm, { public: true });
    expect(t.view(id, t.p1V).play).toEqual([{ fromN: 2, toN: 2 }]);
  });

  test("FR-SESS-03 play past midnight stays on the day of the first player's line", () => {
    const t = sessionsSetup("2026-12-06");
    // Five hours apart: one stretch over at least one midnight anywhere.
    for (let i = 0; i < 6; i++) {
      t.roll(t.p1Actor);
      t.clock.advance(5 * HOUR);
    }
    const id = t.save({ date: "2026-12-06" });
    expect(t.view(id).play).toEqual([{ fromN: 1, toN: null }]);
    expect(t.view(t.save({ date: "2026-12-07" })).play).toEqual([]);
  });

  test("a line that leaves the days alone resends nothing; a new stretch closes the last one", () => {
    const t = sessionsSetup("2026-12-06");
    const id = t.save();
    expect(t.sent(t.p1V, () => t.roll(t.p1Actor))).toMatchObject([
      { op: "upsert", id, data: { play: [{ fromN: 1, toN: null }] } },
    ]);
    expect(t.sent(t.dmV, () => t.roll(t.p2Actor))).toEqual([]);
    // The DM's hidden roll begins one: the DM's record closes, no player's does.
    t.to("2026-12-09");
    expect(t.sent(t.dmV, () => t.roll(t.dm))).toMatchObject([
      { op: "upsert", id, data: { play: [{ fromN: 1, toN: 2 }] } },
    ]);
    expect(t.view(id, t.p1V).play).toEqual([{ fromN: 1, toN: null }]);
    expect(t.sent(t.p1V, () => t.roll(t.dm))).toEqual([]);
    expect(t.sent(t.p1V, () => t.roll(t.dm, { public: true }))).toMatchObject([
      { op: "upsert", id, data: { play: [{ fromN: 1, toN: 2 }] } },
    ]);
  });
});

describe("FR-SESS-10 another date", () => {
  test("play players can see stays with the session as a linked day; hidden rolls don't", () => {
    const t = sessionsSetup("2026-12-06");
    t.roll(t.p1Actor);
    const id = t.save();
    t.save({ id, date: "2026-12-05" });
    expect(t.days()).toEqual([{ day: "2026-12-06", sessionId: id }]);
    expect(t.view(id, t.p1V)).toMatchObject({
      date: "2026-12-05",
      days: [
        { day: "2026-12-05", startsAt: startOfDay("2026-12-05") },
        { day: "2026-12-06", startsAt: startOfDay("2026-12-06") },
      ],
      play: [{ fromN: 1, toN: null }],
    });
    // Back again: the day is its own date, not a link too.
    t.save({ id, date: "2026-12-06" });
    expect(t.days()).toEqual([]);

    t.to("2026-12-09");
    t.roll(t.dm);
    const prep = t.save();
    t.save({ id: prep, date: "2026-12-08" });
    expect(t.days()).toEqual([]);
    expect(t.view(prep).play).toEqual([]);
  });

  test("a linked day's own new session takes it, and both records are sent", () => {
    const t = sessionsSetup("2026-12-06");
    t.roll(t.p1Actor);
    const id = t.save({ name: "Session 1" });
    t.save({ id, date: "2026-12-05" });
    const changes = t.sent(t.p1V, () => t.save({ name: "Session 2", date: "2026-12-06" }));
    expect(changes).toHaveLength(2);
    expect(t.view(id).play).toEqual([]);
    expect(t.view(t.list()[1]?.id as string).play).toEqual([{ fromN: 1, toN: null }]);
  });

  test("FR-SESS-05 a linked day of DM-only lines: the DM's stats only, no loot, not in players' records", () => {
    const t = sessionsSetup("2026-12-06");
    t.roll(t.dm);
    const id = t.save({ date: "2026-12-01" });
    t.s.db
      .insert(sessionDay)
      .values({ campaignId: t.campaignId, day: "2026-12-06", sessionId: id })
      .run();
    expect(t.view(id).days[1]).toEqual({ day: "2026-12-06", startsAt: null });
    expect(t.view(id).play).toEqual([{ fromN: 1, toN: null }]);
    expect(t.view(id, t.p1V)).toMatchObject({ days: [{ day: "2026-12-01" }], play: [] });
    expect(JSON.stringify(t.view(id, t.p1V))).not.toContain("2026-12-06");
  });
});

describe("FR-SESS-08 upcoming", () => {
  test("never for a player: not loaded, not sent, not by a rename or a note; the DM's is flagged", () => {
    const t = sessionsSetup("2026-12-06");
    let id = "";
    const toPlayer = t.sent(t.p1V, () => {
      id = t.save({ name: "SECRET", date: "2026-12-20" });
      t.save({ id, name: "SECRET 2" });
      t.run(SESSIONS_INTENTS.saveDmNote, { id, version: 0, text: "SECRET note" });
    });
    expect(toPlayer).toEqual([]);
    expect(t.list(t.p1V)).toEqual([]);
    expect(t.view(id).upcoming).toBe(true);
    // A player naming its ID gets what an unknown one gets.
    const unknown = errorOf(() => t.writeRecap("nope"));
    expect(errorOf(() => t.writeRecap(id))).toEqual(unknown);
    expect(errorOf(() => t.writeRecap(id, t.dm))).toMatchObject({
      code: "invalid",
      message: "SECRET 2 hasn't been played yet",
    });
  });

  test("moved to the future a session is removed for players; back again it is an upsert", () => {
    const t = sessionsSetup("2026-12-06");
    const id = t.save();
    expect(t.sent(t.p1V, () => t.save({ id, date: "2026-12-20" }))).toEqual([
      { type: "session", id, op: "delete" },
    ]);
    expect(t.sent(t.p1V, () => t.save({ id, date: "2026-12-06" }))).toMatchObject([
      { op: "upsert", id },
    ]);
  });

  test("a session with a recap or play stays visible whatever its date", () => {
    const t = sessionsSetup("2026-12-06");
    t.roll(t.p1Actor);
    const played = t.save({ name: "Played" });
    t.save({ id: played, date: "2026-12-20" });
    const told = t.save({ name: "Told", date: "2026-12-05" });
    t.writeRecap(told);
    t.save({ id: told, date: "2026-12-21" });
    expect(t.names(t.p1V).sort()).toEqual(["Played", "Told"]);
  });
});

describe("FR-SESS-15 FR-SESS-16 the recap", () => {
  test("two Write recaps land in one note, named after the session", () => {
    const t = sessionsSetup("2026-12-06");
    const id = t.save({ name: "Session 38" });
    const a = t.writeRecap(id);
    expect(t.writeRecap(id, t.p2Actor)).toEqual({ noteId: a.noteId, created: false });
    expect(a.created).toBe(true);
    expect(t.noteOf(a.noteId)).toMatchObject({ title: "Session 38", category: "session" });
    expect(t.view(id, t.p1V).recapNoteId).toBe(a.noteId);
  });

  test("a binned recap: Write recap makes a new one", () => {
    const t = sessionsSetup("2026-12-06");
    const id = t.save({ name: "Session 38" });
    const old = t.writeRecap(id).noteId;
    t.run(NOTES_INTENTS.delete, { noteId: old });
    const next = t.writeRecap(id);
    expect(next.created).toBe(true);
    expect(t.view(id).recapNoteId).toBe(next.noteId);
  });

  test("a rename takes the recap along, in the bin too; a taken title gets (2)", () => {
    const t = sessionsSetup("2026-12-06");
    const id = t.save({ name: "Session 38" });
    const { noteId } = t.writeRecap(id);
    t.save({ id, name: "The cellar" });
    expect(t.noteOf(noteId).title).toBe("The cellar");
    t.run(NOTES_INTENTS.create, { title: "The attic", category: "location" });
    t.save({ id, name: "The attic" });
    expect(t.noteOf(noteId).title).toBe("The attic (2)");
    t.run(NOTES_INTENTS.delete, { noteId });
    t.save({ id, name: "The roof" });
    expect(t.noteOf(noteId).title).toBe("The roof");
  });
});

test('FR-SESS-16 a recap stuck at "(2)" takes the session\'s name once that title is free', () => {
  const t = sessionsSetup("2026-12-06");
  const { noteId: other } = t.run<{ noteId: string }>(NOTES_INTENTS.create, {
    title: "Session 38",
    category: "other",
  });
  const id = t.save({ name: "Session 38" });
  const { noteId } = t.writeRecap(id);
  const rename = () => t.run(NOTES_INTENTS.rename, { noteId, title: "Session 38" });
  // Still taken: nothing changes, nothing is written.
  const n = t.events.length;
  rename();
  expect(t.noteOf(noteId).title).toBe("Session 38 (2)");
  expect(t.events).toHaveLength(n);
  t.run(NOTES_INTENTS.delete, { noteId: other });
  rename();
  expect(t.noteOf(noteId).title).toBe("Session 38");
  expect(t.view(id).name).toBe("Session 38");
});

test("FR-SESS-18 the DM note: a version each save, an older one refused; never logged, never a player's", () => {
  const t = sessionsSetup("2026-12-06");
  const id = t.save();
  const put = (version: number, text: string) =>
    t.run<{ version: number }>(SESSIONS_INTENTS.saveDmNote, { id, version, text });
  expect(put(0, "NOTE-1")).toEqual({ version: 1 });
  expect(put(1, "NOTE-1")).toEqual({ version: 1 });
  expect(codeOf(() => put(0, "NOTE-2"))).toBe("conflict");
  expect(codeOf(() => put(1, "ż".repeat(16 * 1024 + 1)))).toBe("invalid");
  expect(put(1, "ż".repeat(16 * 1024))).toEqual({ version: 2 });
  expect(t.load(t.dmV, SESSION_DM_NOTE_TYPE, [id])).toMatchObject([{ id, version: 2 }]);
  expect(t.load(t.p1V, SESSION_DM_NOTE_TYPE, [id])).toEqual([]);
  expect(t.sent(t.p1V, () => put(2, "NOTE-3"))).toEqual([]);
  expect(JSON.stringify(readEventLog(t.s.db, t.campaignId))).not.toContain("NOTE-");
});

test("SESS §8 movedLoot holds times of loot players can see; hidden later, it drops out", () => {
  const t = sessionsSetup("2026-12-06");
  const id = t.save();
  const { entryId } = t.run<{ entryId: string }>("loot.add", { text: "Sword", gp: 1 });
  const set = (o: Partial<typeof lootEntry.$inferInsert>) =>
    t.s.db.update(lootEntry).set(o).where(eq(lootEntry.id, entryId)).run();
  set({ sessionId: id });
  expect(t.view(id, t.p1V).movedLoot).toHaveLength(1);
  set({ itemHidden: true });
  expect(t.view(id, t.p1V).movedLoot).toEqual([]);
  expect(t.view(id).movedLoot).toEqual([]);
});

test("a feature switch or a switch of campaign leaves nothing stale", () => {
  const t = sessionsSetup("2026-12-06");
  const id = t.save();
  t.run(SET_FEATURE_INTENT, { feature: "calendar", on: true });
  expect(t.view(id).name).toBe("6 Dec 2026");
  expect(t.load(t.viewer("dm", null, t.secondCampaignId))).toEqual([]);
});

describe("SESS §6.1 the read seam", () => {
  const reader = (t: ReturnType<typeof sessionsSetup>, role: "dm" | "player", today: string) => ({
    db: t.s.db,
    campaignId: t.campaignId,
    role,
    today,
  });

  test("each session's stretches, oldest first; an upcoming one only for the DM", () => {
    const t = sessionsSetup("2026-12-06");
    t.roll(t.p1Actor);
    t.save({ name: "Session 1" });
    t.to("2026-12-13");
    t.roll(t.p1Actor);
    t.save({ name: "Session 2" });
    t.to("2026-12-14");
    t.save({ name: "Session 3" });
    t.save({ name: "Next", date: "2026-12-20" });
    const seen = (role: "dm" | "player") =>
      plays(t.sources, reader(t, role, "2026-12-14")).map((s) => [
        s.name,
        s.stretches.map((b) => [b.fromN, b.toN]),
      ]);
    const past = [
      ["Session 1", [[1, 1]]],
      ["Session 2", [[2, 2]]],
      ["Session 3", []],
    ];
    expect(seen("player")).toEqual(past);
    expect(seen("dm")).toEqual([...past, ["Next", []]]);
  });

  test("FR-SESS-06 the newest session with play is never one whose only play is a moved fight the player sees nothing of", () => {
    const t = sessionsSetup("2026-12-01");
    t.roll(t.p1Actor);
    t.save({ name: "Played" });
    t.to("2026-12-08");
    const talk = t.save({ name: "Talk only" });
    const at = t.clock.iso();
    t.s.db
      .insert(encounter)
      .values({
        id: "f",
        campaignId: t.campaignId,
        seq: 1,
        name: "A DM's test",
        status: "ended",
        createdAt: at,
        updatedAt: at,
      })
      .run();
    t.relink({ fight: "f", sessionId: talk });
    const newest = (role: "dm" | "player") => {
      const viewer = { role, features: t.sources.features(t.campaignId) };
      const r = { db: t.s.db, viewer, campaignId: t.campaignId };
      return new SessionsRead(t.sources, r, "2026-12-08").newest()?.name;
    };
    expect([newest("dm"), newest("player")]).toEqual(["Talk only", "Played"]);
  });
});
