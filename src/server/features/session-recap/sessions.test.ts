// Stored sessions as stats and recap read them, in-process (SESS §13): a fight over two sessions, one
// moved by hand, notifications whose session went, and refusals. Raw player frames:
// `sessions-leak.sync.test.ts`.
import { describe, expect, test } from "bun:test";
import {
  type DmRecap,
  RECAP_QUERY_INTENT,
  RECAP_SHARE_INTENT,
  SessionRecapPayload,
} from "@shared/session-recap/schemas";
import { SESSION_NOT_FOUND, SESSIONS_INTENTS } from "@shared/sessions/schemas";
import {
  CampaignResult,
  STATS_QUERY_INTENT,
  STATS_SHOW_AWARDS_INTENT,
} from "@shared/stats/schemas";
import { DAY_IN_NO_SESSION } from "@shared/stats/session-ref";
import { eq } from "drizzle-orm";
import { gameLogEntry, notification } from "../../db/schema";
import type { Actor } from "../../events/types";
import { awardOf } from "../stats/testing";
import { type RecapSetup, recapSetup } from "./testing";

const DAY = 24 * 3_600_000;

/** Session 1: Thorn 5, and a nat 20 of Mira's in the fight. Session 2, same fight: Mira 3. */
function overTwo() {
  const t = recapSetup();
  t.hp("Goblin", "damage", 5, { from: "Thorn" });
  t.roll("Mira", 20, { actor: t.p1 });
  const first = t.sessionId;
  const second = t.nextDay();
  t.hp("Goblin 2", "damage", 3, { from: "Mira" });
  const relink = (sessionId: string | null) =>
    t.run(SESSIONS_INTENTS.relink, { fight: t.enc.id, sessionId });
  return { ...t, first, second, relink };
}
const winners = (t: RecapSetup, id: string, key: string, actor: Actor = t.h.dm) => {
  const a = awardOf(t.session(actor, id).session?.awards ?? [], key);
  return a?.value === undefined || a.value === null
    ? null
    : [a.value, ...(a.winners ?? []).map((w) => w.name)];
};
const nat20s = (t: RecapSetup, id: string, actor: Actor = t.h.dm) =>
  t.luck(actor, { sessionId: id }).rows.reduce((n, r) => n + r.nat20, 0);
const roles = (t: RecapSetup): Actor[] => [t.h.dm, t.p1];

/** Awards won on the Campaign tab against the winners on every session's cards. */
function expectAwardsAgree(t: RecapSetup, ids: string[]) {
  for (const actor of roles(t)) {
    t.clock.advance(1000);
    const c = CampaignResult.parse(t.query({ scope: "campaign" }, actor)).campaign;
    if ("pending" in c) throw new Error("pending");
    const won = c.awards.map((a) => [a.name, a.total]);
    const cards = new Map<string, number>();
    for (const id of ids)
      for (const a of t.session(actor, id).session?.awards ?? [])
        for (const w of a.winners ?? []) cards.set(w.name, (cards.get(w.name) ?? 0) + 1);
    expect(Object.fromEntries(won)).toEqual(Object.fromEntries(cards));
  }
}

describe("FR-SESS-06 a fight over two sessions", () => {
  test("FR-SESS-06 each session counts its own part; the second lists the fight as continued; the campaign has it once", () => {
    const t = overTwo();
    for (const actor of roles(t)) {
      expect(winners(t, t.first, "biggest-hit", actor)).toEqual([5, "Thorn"]);
      expect(winners(t, t.second, "biggest-hit", actor)).toEqual([3, "Mira"]);
      const [one, two] = [t.first, t.second].map((id) => t.recap(actor, id));
      expect(one?.fights.map((f) => [f.key, f.continued])).toEqual([[t.enc.id, undefined]]);
      expect(two?.fights.map((f) => [f.key, f.continued])).toEqual([[t.enc.id, true]]);
      // FR-SESS-20: players read where it began, in both.
      if (actor !== t.h.dm)
        expect([one?.fights[0]?.label, two?.fights[0]?.label]).toEqual([
          "Fight 1 · Session 1",
          "Fight 1 · Session 1",
        ]);
    }
    expect([nat20s(t, t.first), nat20s(t, t.second)]).toEqual([1, 0]);
    t.clock.advance(1000);
    const c = CampaignResult.parse(t.query({ scope: "campaign" })).campaign;
    expect(c).toMatchObject({ sessions: 2, fights: 1 });
    expectAwardsAgree(t, [t.first, t.second]);
  });
});

describe("FR-SESS-13 a fight moved by hand", () => {
  test("FR-SESS-13 all of it counts where it was moved, its rolls too, and nothing where its lines are; by date again puts it back", () => {
    const t = overTwo();
    const before = () =>
      roles(t).map((a) => [t.first, t.second].map((id) => [t.session(a, id), t.recap(a, id)]));
    const asPlayed = before();

    t.relink(t.second);
    for (const actor of roles(t)) {
      expect(winners(t, t.first, "biggest-hit", actor)).toBeNull();
      expect(winners(t, t.second, "biggest-hit", actor)).toEqual([5, "Thorn"]);
      expect(t.recap(actor, t.first)?.fights).toEqual([]);
      const [f] = t.recap(actor, t.second)?.fights ?? [];
      expect([f?.key, f?.continued]).toEqual([t.enc.id, undefined]);
      expect([nat20s(t, t.first, actor), nat20s(t, t.second, actor)]).toEqual([0, 1]);
    }
    expect(t.recap(t.p1, t.second)?.fights[0]?.label).toBe("Fight 1 · Session 2");
    expectAwardsAgree(t, [t.first, t.second]);

    // Session 1 keeps its lines, so it was played, only without the fight.
    expect(t.session(t.h.dm, t.first).session?.played).toBe(true);
    t.relink(null);
    expect(before()).toEqual(asPlayed);
    expectAwardsAgree(t, [t.first, t.second]);
  });

  test("FR-SESS-13 a session without a line has play once a fight is moved there, for players only if they saw some of it", () => {
    const t = overTwo();
    const { sessionId: empty } = t.run<{ sessionId: string }>(SESSIONS_INTENTS.save, {
      name: "At the inn",
      date: "2025-12-20",
    });
    const played = (actor: Actor) => t.session(actor, empty).session?.played;
    expect(roles(t).map(played)).toEqual([false, false]);
    t.relink(empty);
    expect(roles(t).map(played)).toEqual([true, true]);
    // A fight of hidden facts only: the DM's play, not the players'.
    const lines = t.s.db.select().from(gameLogEntry).all();
    for (const e of lines)
      if (e.encounterId === t.enc.id)
        t.s.db.update(gameLogEntry).set({ public: false }).where(eq(gameLogEntry.id, e.id)).run();
    t.memory().gate.bump(t.h.campaignId);
    expect(roles(t).map(played)).toEqual([true, false]);
  });

  test("FR-SESS-20 a rename shows in every label at once", () => {
    const t = overTwo();
    const label = () => t.recap(t.p1, t.first)?.label;
    expect(label()).toMatch(/^Session 1 · /);
    t.run(SESSIONS_INTENTS.save, { id: t.first, name: "The mill" });
    expect(label()).toMatch(/^The mill · /);
    expect(t.recap(t.p1, t.second)?.fights[0]?.label).toBe("Fight 1 · The mill");
    expect(t.fight(t.p1).fight?.label).toBe("Fight 1 · The mill");
  });
});

describe("SESS §9 notifications whose session changed", () => {
  /** The awards card and the recap a notification opens, or the refusal. */
  const opened = (t: RecapSetup, notice: Record<string, unknown>, actor: Actor = t.p1) => {
    const ask = (f: () => unknown) => {
      t.clock.advance(1000);
      try {
        return f();
      } catch (e) {
        return (e as Error).message;
      }
    };
    return [
      ask(
        () =>
          t.run<{ session: { sessionId: string } }>(
            STATS_QUERY_INTENT,
            { scope: "session", notice },
            actor,
          ).session.sessionId,
      ),
      ask(
        () =>
          t.run<{ recap: DmRecap }>(RECAP_QUERY_INTENT, { notice }, actor).recap
            .sessionId as string,
      ),
    ];
  };

  test("FR-SESS-11 FR-SESS-12 a merged session's share opens the one with its day and is that one's share; a deleted one's day is in no session", () => {
    const t = overTwo();
    const { notificationId } = t.share({ sessionId: t.first, note: "Good one", omit: ["rolls"] });
    const row = t.s.db.select().from(notification).where(eq(notification.id, notificationId)).get();
    const notice = SessionRecapPayload.pick({ sessionId: true, day: true })
      .strip()
      .parse(row?.payload);
    expect(opened(t, notice)).toEqual([t.first, t.first]);
    expect(t.recap(t.p1, t.second)?.shared).toBeNull();

    t.run(SESSIONS_INTENTS.merge, { id: t.first, intoId: t.second });
    expect(opened(t, notice)).toEqual([t.second, t.second]);
    expect(t.recap(t.p1, t.second)).toMatchObject({
      shared: { note: "Good one", omit: ["rolls"] },
    });
    expect(t.recap(t.p1, t.second)?.rolls).toBeUndefined();
    // One session now: the whole fight, not continued.
    expect(winners(t, t.second, "biggest-hit")).toEqual([5, "Thorn"]);
    expect(t.recap(t.h.dm, t.second)?.fights[0]?.continued).toBeUndefined();

    t.run(SESSIONS_INTENTS.delete, { id: t.second });
    for (const actor of roles(t))
      expect(opened(t, notice, actor)).toEqual([DAY_IN_NO_SESSION, DAY_IN_NO_SESSION]);
    // A session made on that day again is what it opens.
    const { sessionId: again } = t.run<{ sessionId: string }>(SESSIONS_INTENTS.save, {
      name: "Once more",
      date: notice.day,
    });
    expect(opened(t, notice)).toEqual([again, again]);
  });

  test("SESS §9 an old notification's first line gives the day; a line in no session is said so", () => {
    const t = overTwo();
    const n = t.s.db.select().from(gameLogEntry).orderBy(gameLogEntry.n).limit(1).get()?.n;
    expect(opened(t, { fromN: n })).toEqual([t.first, t.first]);
    t.run(SESSIONS_INTENTS.delete, { id: t.first });
    expect(opened(t, { fromN: n })).toEqual([DAY_IN_NO_SESSION, DAY_IN_NO_SESSION]);
    expect(opened(t, { fromN: 999_999 })).toEqual([DAY_IN_NO_SESSION, DAY_IN_NO_SESSION]);
  });
});

describe("SESS §9 upcoming sessions", () => {
  test("SESS §9 share and awards of an upcoming session: the DM is told it hasn't been played yet; a player gets an unknown session's answer; it is no default", () => {
    const t = overTwo();
    const { sessionId: next } = t.run<{ sessionId: string }>(SESSIONS_INTENTS.save, {
      name: "Session 39",
      date: new Date(t.clock.now() + 9 * DAY).toISOString().slice(0, 10),
    });
    const refusal = (name: string, input: unknown, actor: Actor) => {
      t.clock.advance(1000);
      const { code, message } = t.err(() => t.run(name, input, actor));
      return [code, message];
    };
    for (const name of [RECAP_SHARE_INTENT, STATS_SHOW_AWARDS_INTENT]) {
      expect(refusal(name, { sessionId: next }, t.h.dm)).toEqual([
        "invalid",
        "Session 39 hasn't been played yet",
      ]);
      expect(refusal(name, { sessionId: next }, t.p1)).toEqual(
        refusal(name, { sessionId: "nope" }, t.p1),
      );
    }
    const reads: [string, Record<string, unknown>][] = [
      [STATS_QUERY_INTENT, { scope: "session" }],
      [STATS_QUERY_INTENT, { scope: "luck" }],
      [RECAP_QUERY_INTENT, {}],
    ];
    for (const [name, input] of reads)
      expect(refusal(name, { ...input, sessionId: next }, t.p1)).toEqual([
        "not_found",
        SESSION_NOT_FOUND,
      ]);
    for (const actor of roles(t)) expect(t.recap(actor)?.sessionId).toBe(t.second);
    expect(t.recap(t.h.dm, next)).toMatchObject({ played: false, fights: [] });
  });
});
