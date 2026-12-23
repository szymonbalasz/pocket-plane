// FR-SESS-19: the first-start upgrade, in-process; then the `sessions-old-shape` bundle under a real
// server start.
import { describe, expect, test } from "bun:test";
import { loadBundle } from "@fixtures/index";
import { TLINE } from "@fixtures/units/session-timeline/tline";
import { dayWithYear } from "@shared/session-timeline/days";
import { SESSIONS_INTENTS } from "@shared/sessions/schemas";
import { eq } from "drizzle-orm";
import { closeDb } from "../../db/client";
import { campaign, note, noteChange, session, sessionDay } from "../../db/schema";
import { startTestServer } from "../../testing/harness";
import { loadText } from "../linked-notes/collab";
import { NOTES_INTENTS } from "../linked-notes/commands";
import { sessionsSetup } from "./testing";
import { upgradeCampaigns } from "./upgrade";

function old() {
  const t = sessionsSetup("2026-12-06");
  const unmake = () =>
    t.s.db
      .update(campaign)
      .set({ sessionsMadeAt: null })
      .where(eq(campaign.id, t.campaignId))
      .run();
  unmake();
  const dated = (title: string, playedOn: string, body = "") => {
    const id = t.sessionNote(title, body);
    t.s.db.update(note).set({ playedOn }).where(eq(note.id, id)).run();
    return id;
  };
  const played = (day: string, ...who: (typeof t.p1Actor)[]) => {
    t.to(day);
    for (const a of who) t.roll(a);
  };
  const all = () => t.s.db.select().from(session).all();
  const upgrade = () => upgradeCampaigns(t.s);
  const made = () =>
    t.s.db.select().from(campaign).where(eq(campaign.id, t.campaignId)).get()?.sessionsMadeAt;
  return { ...t, unmake, dated, played, all, upgrade, made };
}
const brief = (t: ReturnType<typeof old>) =>
  t
    .list()
    .sort((a, b) => (a.date < b.date ? -1 : 1))
    .map((s) => [s.date, s.name, s.recapNoteId]);

describe("FR-SESS-19 the upgrade", () => {
  test("dated notes become recaps, other play days of two players sessions named by date; once", () => {
    const t = old();
    t.played("2026-11-01", t.p1Actor, t.p2Actor);
    t.played("2026-11-08", t.p1Actor, t.p2Actor);
    t.played("2026-11-15", t.p1Actor);
    t.played("2026-11-20", t.dm);
    t.to("2026-12-06");
    const heist = t.dated("The heist", "2026-11-08", "We got in.");
    const talk = t.dated("The talk", "2026-11-15");
    const undated = t.sessionNote("Undated");
    expect(t.upgrade().size).toBe(0);
    const want = [
      ["2026-11-01", "1 Nov 2026", null],
      ["2026-11-08", "The heist", heist],
      ["2026-11-15", "The talk", talk],
    ];
    expect(brief(t)).toEqual(want);
    expect(t.bodyOf(heist)).toBe("We got in.");
    expect(t.noteOf(undated).title).toBe("Undated");
    expect(t.made()).not.toBeNull();
    const ids = t.all().map((s) => s.id);
    t.upgrade();
    expect(t.all().map((s) => s.id)).toEqual(ids);
  });

  test("the old default title becomes the date, its links too", () => {
    const t = old();
    const recap = t.dated("Session 8 Nov 2026", "2026-11-08", "Text.");
    const links = t.sessionNote("Links", "[[Session 8 Nov 2026|then]]");
    t.upgrade();
    expect(brief(t)).toEqual([["2026-11-08", "8 Nov 2026", recap]]);
    expect(t.noteOf(recap).title).toBe("8 Nov 2026");
    expect(t.bodyOf(links)).toBe("[[8 Nov 2026|then]]");
  });

  test("several notes on one date: the first by title; the others go to No session", () => {
    const t = old();
    t.dated("Beta", "2026-11-08");
    const alpha = t.dated("alpha", "2026-11-08");
    t.upgrade();
    expect(brief(t)).toEqual([["2026-11-08", "alpha", alpha]]);
  });

  test("both name clashes: a session's name and a note's title get (2)", () => {
    const t = old();
    // A play day's name is taken by a recap of another day.
    t.dated("1 Nov 2026", "2026-11-20");
    t.played("2026-11-01", t.p1Actor, t.p2Actor);
    // A default title whose date another live note holds.
    t.run(NOTES_INTENTS.create, { title: "8 Nov 2026", category: "other" });
    const recap = t.dated("Session 8 Nov 2026", "2026-11-08");
    t.upgrade();
    expect(brief(t).map(([date, name]) => [date, name])).toEqual([
      ["2026-11-01", "1 Nov 2026 (2)"],
      ["2026-11-08", "8 Nov 2026"],
      ["2026-11-20", "1 Nov 2026"],
    ]);
    expect(t.noteOf(recap).title).toBe("8 Nov 2026 (2)");
  });

  test("a binned dated note is left alone; a future dated one is a session players keep seeing", () => {
    const t = old();
    const binned = t.dated("Binned", "2026-11-08");
    t.run(NOTES_INTENTS.delete, { noteId: binned });
    t.dated("Ahead", "2027-03-01");
    t.upgrade();
    expect(t.names(t.p1V)).toEqual(["Ahead"]);
  });

  test("days linked or set aside are skipped; a session made by hand keeps its name and takes the note", () => {
    const t = old();
    t.played("2026-11-01", t.p1Actor, t.p2Actor);
    t.played("2026-11-08", t.p1Actor, t.p2Actor);
    t.to("2026-12-06");
    t.remove(t.save({ name: "Gone", date: "2026-11-01" }));
    const mine = t.save({ name: "Mine", date: "2026-11-08" });
    t.dated("Gone too", "2026-11-01");
    const story = t.dated("The story", "2026-11-08", "Text.");
    t.upgrade();
    expect(brief(t)).toEqual([["2026-11-08", "Mine", story]]);
    expect(t.view(mine).recapNoteId).toBe(story);
    expect(t.bodyOf(story)).toBe("## The story\n\nText.");
    expect(t.s.db.select().from(sessionDay).all()).toMatchObject([
      { day: "2026-11-01", sessionId: null },
    ]);
  });

  test("one that fails changes nothing, is reported to the DM, and works at the next start", () => {
    const t = old();
    const recap = t.dated("Session 8 Nov 2026", "2026-11-08");
    const links = t.sessionNote("Links", "[[Session 8 Nov 2026]]");
    // A note whose latest changes are missing can't be read, so its link can't be rewritten.
    t.s.db.update(note).set({ version: 9 }).where(eq(note.id, links)).run();
    expect(t.s.db.select().from(noteChange).all()).toEqual([]);
    t.rt.failed = t.upgrade();
    expect([...t.rt.failed]).toEqual([t.campaignId]);
    expect(t.all()).toEqual([]);
    expect(t.noteOf(recap).title).toBe("Session 8 Nov 2026");
    expect(t.made()).toBeNull();
    expect(t.run<object>(SESSIONS_INTENTS.days, {})).toEqual({ days: [], upgradeFailed: true });

    t.s.db.update(note).set({ version: 1 }).where(eq(note.id, links)).run();
    t.rt.failed = t.upgrade();
    expect(t.names()).toEqual(["8 Nov 2026"]);
    expect(t.run<object>(SESSIONS_INTENTS.days, {})).toEqual({ days: [] });
  });

  test("after a failed upgrade play makes no session, so the retry names it after its recap", () => {
    const t = old();
    t.dated("Session 1 Nov 2026", "2026-11-01");
    t.to("2026-11-08");
    const heist = t.dated("The heist", "2026-11-08", "After [[Session 1 Nov 2026]] we got in.");
    t.s.db.update(note).set({ version: 9 }).where(eq(note.id, heist)).run();
    t.rt.failed = t.upgrade();
    expect(t.rt.failed.size).toBe(1);
    // The server runs on: detection at its start, then on every line.
    t.roll(t.p1Actor);
    t.roll(t.p2Actor);
    t.rt.start(t.campaignId);
    t.roll(t.p1Actor);
    expect(t.all()).toEqual([]);

    t.s.db.update(note).set({ version: 1 }).where(eq(note.id, heist)).run();
    t.rt.failed = t.upgrade();
    expect(t.rt.failed.size).toBe(0);
    expect(brief(t).map(([date, name]) => [date, name])).toEqual([
      ["2026-11-01", "1 Nov 2026"],
      ["2026-11-08", "The heist"],
    ]);
    expect(t.bodyOf(heist)).toBe("After [[1 Nov 2026]] we got in.");
    // Done: play makes sessions again.
    t.to("2026-11-15");
    t.roll(t.p1Actor);
    t.roll(t.p2Actor);
    expect(t.all()).toHaveLength(3);
  });

  test("a recap whose links were rewritten a moment ago still goes to a session made by hand", () => {
    const t = old();
    t.save({ name: "The cellar", date: "2026-11-20" });
    const mine = t.save({ name: "Mine", date: "2026-11-08" });
    // Becomes "The cellar (2)", so the link in the other recap follows first.
    t.dated("The cellar", "2026-11-01");
    const heist = t.dated("The heist", "2026-11-08", "After [[The cellar]] we got in.");
    expect(t.upgrade().size).toBe(0);
    expect(t.view(mine).recapNoteId).toBe(heist);
    expect(t.bodyOf(heist)).toBe("## The heist\n\nAfter [[The cellar (2)]] we got in.");
  });

  test("a renamed recap keeps who changed it last, and when", () => {
    const t = old();
    t.to("2026-11-08");
    const recap = t.dated("Session 8 Nov 2026", "2026-11-08", "Text.");
    t.run(NOTES_INTENTS.rename, { noteId: recap, title: "Session 8 nov 2026" }, t.p1Actor);
    const was = t.noteOf(recap);
    t.to("2026-12-06");
    t.upgrade();
    expect(was.updatedBy).toEqual({ role: "player", playerId: t.p1.id });
    expect(t.noteOf(recap)).toEqual({ ...was, title: "8 Nov 2026" });
  });

  test("a default title turned into its date never takes the title of another recap", () => {
    const t = old();
    const converted = t.dated("Session 4 Nov 2026", "2026-11-04");
    const own = t.dated("4 Nov 2026", "2026-11-05");
    const links = t.sessionNote("Links", "[[4 Nov 2026]] [[Session 4 Nov 2026]]");
    t.upgrade();
    expect(brief(t)).toEqual([
      ["2026-11-04", "4 Nov 2026 (2)", converted],
      ["2026-11-05", "4 Nov 2026", own],
    ]);
    expect([t.noteOf(converted).title, t.noteOf(own).title]).toEqual([
      "4 Nov 2026 (2)",
      "4 Nov 2026",
    ]);
    expect(t.bodyOf(links)).toBe("[[4 Nov 2026]] [[4 Nov 2026 (2)]]");
  });

  test("several notes on one date: the first by title still wins when it has the default title", () => {
    const t = old();
    t.dated("The heist", "2026-11-08");
    const first = t.dated("Session 8 Nov 2026", "2026-11-08");
    t.upgrade();
    expect(brief(t)).toEqual([["2026-11-08", "8 Nov 2026", first]]);
  });

  test("a new campaign is done from the start: a session deleted there doesn't come back", () => {
    const t = sessionsSetup("2026-12-06");
    t.roll(t.p1Actor);
    t.roll(t.p2Actor);
    t.remove(t.save());
    expect(upgradeCampaigns(t.s).size).toBe(0);
    expect(t.list()).toEqual([]);
  });

  test("sessionsMadeAt is on no campaign record", () => {
    const t = sessionsSetup();
    for (const v of [t.dmV, t.p1V])
      expect(
        JSON.stringify(t.s.records.snapshot({ db: t.s.db, presence: { list: () => [] } }, v)),
      ).not.toContain("sessionsMadeAt");
  });
});

test("SESS §13 `sessions-old-shape`: a server's start makes the sessions; a second start changes nothing", async () => {
  const loaded = await loadBundle("sessions-old-shape", { testMode: true });
  const db = loaded.openDb();
  const h = await startTestServer({ db, fake: false });
  try {
    const rows = () =>
      db
        .select()
        .from(session)
        .all()
        .sort((a, b) => (a.date < b.date ? -1 : 1));
    const [first, ledger, last] = rows();
    expect(rows()).toHaveLength(3);
    expect(first).toMatchObject({ name: dayWithYear(first?.date as string), recapNoteId: null });
    expect(ledger).toMatchObject({ name: TLINE.ledger });
    expect(last).toMatchObject({ name: dayWithYear(last?.date as string) });
    const notes = db.select().from(note).all();
    expect(notes.find((n) => n.id === last?.recapNoteId)?.title).toBe(last?.name as string);
    const links = notes.find((n) => n.title === TLINE.oldLinks);
    expect(loadText(db, links as never).toString()).toBe(`See [[${last?.name}]].`);
    const before = rows();
    await h.restart();
    expect(rows()).toEqual(before);
  } finally {
    await h.stop();
    closeDb(db);
    try {
      loaded.cleanup();
    } catch {
      // Windows may hold the WAL briefly; a leftover temp dir is harmless.
    }
  }
}, 60_000);
