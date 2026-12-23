// FR-SESS-07: play makes its own session, when and only when two players have a public line in a stretch
// whose day is free. In-process, with detection on as a running server has it.
import { describe, expect, test } from "bun:test";
import { gameLogEntry } from "../../db/schema";
import { DETECT_SESSION } from "./detect";
import { HOUR, sessionsSetup } from "./testing";

function live(day = "2026-12-06") {
  const t = sessionsSetup(day);
  t.rt.start(t.campaignId);
  const both = () => {
    t.roll(t.p1Actor);
    t.roll(t.p2Actor);
  };
  return { ...t, both };
}

describe("FR-SESS-07 detection", () => {
  test("a second player's public line makes a session with the suggested name; more lines make no more", () => {
    const t = live();
    t.save({ name: "Session 38", date: "2026-11-29" });
    t.roll(t.dm, { public: true });
    t.roll(t.p1Actor);
    t.roll(t.p1Actor);
    expect(t.names()).toEqual(["Session 38"]);
    expect(t.sent(t.p1V, () => t.roll(t.p2Actor))).toMatchObject([
      { op: "upsert", data: { name: "Session 39", date: "2026-12-06" } },
    ]);
    expect(t.view(t.list()[1]?.id as string, t.p1V).play).toEqual([{ fromN: 1, toN: null }]);
    t.both();
    expect(t.names()).toEqual(["Session 38", "Session 39"]);
  });

  test("one player alone, the DM alone, or two players on two evenings make none", () => {
    const t = live();
    t.roll(t.p1Actor);
    t.roll(t.dm, { public: true });
    t.to("2026-12-07");
    t.roll(t.p2Actor);
    t.to("2026-12-09");
    t.roll(t.dm);
    expect(t.list()).toEqual([]);
  });

  test("play past midnight belongs to the day it began", () => {
    const t = live();
    t.clock.advance(11 * HOUR);
    t.roll(t.p1Actor);
    t.clock.advance(3 * HOUR);
    t.roll(t.p2Actor);
    expect(t.list().map((s) => s.date)).toEqual(["2026-12-06"]);
  });

  test("the earliest upcoming session takes the day, and players see it from then on", () => {
    const t = live();
    const later = t.save({ name: "Later", date: "2027-02-01" });
    const next = t.save({ name: "Next", date: "2027-01-10" });
    expect(t.names(t.p1V)).toEqual([]);
    expect(t.sent(t.p1V, t.both)).toMatchObject([
      { op: "upsert", id: next, data: { name: "Next", date: "2026-12-06" } },
    ]);
    expect(t.view(next).upcoming).toBeUndefined();
    expect(t.view(later).upcoming).toBe(true);
    expect(t.days()).toEqual([]);
  });

  test("a set-aside day, a linked day and a day with a session are left alone; a deleted plan too", () => {
    const t = live();
    t.both();
    const id = t.list()[0]?.id as string;
    t.remove(id);
    t.both();
    expect(t.list()).toEqual([]);

    t.to("2026-12-13");
    const mine = t.save({ name: "Mine" });
    t.both();
    expect(t.names()).toEqual(["Mine"]);
    t.save({ id: mine, date: "2026-12-12" });
    t.both();
    expect(t.names()).toEqual(["Mine"]);

    t.to("2026-12-20");
    t.remove(t.save({ name: "Plan" }));
    t.both();
    expect(t.names()).toEqual(["Mine", "20 Dec 2026"]);
  });

  test("a failed detection keeps the roll; one a crash lost is made at the next start", () => {
    const t = sessionsSetup("2026-12-06");
    // Not started: as if the server died between the roll and its detection.
    t.roll(t.p1Actor);
    t.roll(t.p2Actor);
    expect(t.list()).toEqual([]);
    t.rt.start(t.campaignId);
    expect(t.list()).toHaveLength(1);

    t.to("2026-12-13");
    // The detection breaks, once.
    const run = t.s.commands.run.bind(t.s.commands);
    t.s.commands.run = ((name: string, ...rest: [unknown, never]) => {
      if (name === DETECT_SESSION) throw new Error("no");
      return run(name, ...rest);
    }) as typeof t.s.commands.run;
    const before = t.s.db.select().from(gameLogEntry).all().length;
    t.roll(t.p1Actor);
    t.roll(t.p2Actor);
    expect(t.s.db.select().from(gameLogEntry).all()).toHaveLength(before + 2);
    expect(t.list()).toHaveLength(1);
    t.s.commands.run = run;
    t.roll(t.p2Actor);
    expect(t.list()).toHaveLength(2);
  });

  test("no one at the table may call it", () => {
    const t = live();
    for (const actor of [t.dm, t.p1Actor]) expect(() => t.run(DETECT_SESSION, {}, actor)).toThrow();
  });
});
