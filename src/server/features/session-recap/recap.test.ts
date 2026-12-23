// Session recap in-process (RECAP §13): the read path per role (FR-RECAP-01–09), the sections
// (FR-RECAP-12–16), the rate limit and memo (FR-RECAP-05, -29), the share (FR-RECAP-20–23), over
// stats' started ambush (Mira = Player 1, Thorn = Player 2; Goblin, Goblin 2 visible; Wolf, Elite
// hidden).
import { describe, expect, test } from "bun:test";
import { GEMS_FEATURE } from "@shared/campaign-management/features";
import { CBT_INTENTS, type EncounterRecord } from "@shared/combat-tracker/schemas";
import { GEM_ADJUST_INTENT } from "@shared/gems/schemas";
import {
  type DmRecap,
  type PlayerRecap,
  RECAP_FIGHTS_MAX,
  RECAP_LOOT_MAX,
  RECAP_NOTE_MAX,
  RECAP_QUERY_INTENT,
  RECAP_ROLLS_MAX,
  RecapShareInput,
  SESSION_RECAP_KIND,
  SessionRecapPayload,
} from "@shared/session-recap/schemas";
import { dayOf } from "@shared/session-timeline/days";
import { SESSIONS_INTENTS } from "@shared/sessions/schemas";
import { and, eq } from "drizzle-orm";
import { eventLog, gameLogEntry, notification, roll } from "../../db/schema";
import { SET_FEATURE_INTENT } from "../campaign-management/features";
import { createEncounter } from "../combat-tracker/encounters";
import { applyHp } from "../combat-tracker/hp";
import { startCommand } from "../combat-tracker/lifecycle";
import { notificationKindOf } from "../notifications/helpers";
import { notificationKinds } from "../notifications/kinds";
import { addItem } from "../party-board/commands";
import { recapSetup } from "./testing";

const HOUR = 60 * 60 * 1000;
type T = ReturnType<typeof recapSetup>;

const shares = (t: T) =>
  t.s.db.select().from(notification).where(eq(notification.kind, SESSION_RECAP_KIND)).all();

/** Ends fight `prev`, starts a fresh one (Mira, Thorn vs 1 Goblin), Thorn hits the Goblin for 1. */
function nextFight(t: T, prev: string, name: string): string {
  t.run(CBT_INTENTS.end, { encounterId: prev });
  const enc = t.run<EncounterRecord>(createEncounter.name, {
    name,
    partyCharacterIds: null,
    entries: [{ definitionId: t.h.goblinId, quantity: 1 }],
  });
  t.run(startCommand.name, { encounterId: enc.id, sceneId: t.sceneId });
  const cs = t.combatants(enc.id);
  t.run(applyHp.name, {
    combatantId: cs.find((c) => c.kind === "monster")?.id,
    kind: "damage",
    amount: 1,
    public: true,
    sourceId: cs.find((c) => c.entityId === t.thornId)?.id,
  });
  return enc.id;
}

describe("FR-RECAP-01 read path", () => {
  test("FR-RECAP-01 read-only: no row, event, log row or seq", () => {
    const t = recapSetup();
    t.hp("Goblin", "damage", 3, { from: "Thorn" });
    const count = () => ({
      log: t.s.db.select().from(eventLog).all().length,
      entries: t.s.db.select().from(gameLogEntry).all().length,
      notes: t.s.db.select().from(notification).all().length,
      events: t.events.length,
    });
    const before = count();
    t.recap();
    t.recap(t.p1);
    expect(count()).toEqual(before);
  });

  test("FR-RECAP-02 a session by its ID; no ID = the newest with play the viewer sees; an unknown one → not_found", () => {
    const t = recapSetup();
    t.hp("Goblin", "damage", 3, { from: "Thorn" });
    const first = t.recap() as DmRecap;
    expect(first.sessionId).toBe(t.sessionId);
    expect(t.recap(t.p1, t.sessionId)?.sessionId).toBe(t.sessionId);
    // A second session with only a hidden line.
    const second = t.nextDay();
    t.roll("Thorn", 12, { public: false });
    expect(t.recap()).toMatchObject({ sessionId: second, played: true });
    // Players know the session, not that anything was rolled.
    expect(t.recap<PlayerRecap>(t.p1, second)).toMatchObject({ played: false, span: null });
    expect(t.err(() => t.recap(t.p1, "nope")).code).toBe("not_found");
    expect(t.err(() => t.recap(t.h.dm, "nope")).code).toBe("not_found");
    // Players' newest with play is the first sitting.
    expect(t.recap<PlayerRecap>(t.p1)?.sessionId).toBe(first.sessionId);
  });

  test("FR-RECAP-17 empty states: players with no play yet → null; the DM's session with nothing counted", () => {
    const t = recapSetup();
    // Start rolled initiative on DM-only lines: the DM lists a session, players none yet.
    expect(t.recap(t.p1)).toBeNull();
    const r = t.recap() as DmRecap;
    expect([r.fights, r.party, r.loot.rows, r.rolls.rows]).toEqual([[], [], [], []]);
    expect(r.awards.every((a) => a.value === null)).toBe(true);
  });
});

describe("FR-RECAP-03 filter, then aggregate", () => {
  test("FR-RECAP-03 same recap for player-1 and player-2", () => {
    const t = recapSetup();
    t.hp("Goblin", "damage", 5, { from: "Thorn" });
    t.hp("Wolf", "damage", 6, { from: "Mira", public: false });
    t.roll("Mira", 20, { actor: t.p1 });
    t.roll("Thorn", 20, { public: false });
    expect(t.recap(t.p1)).toEqual(t.recap(t.p2));
  });

  test("FR-RECAP-03 undone and superseded excluded", () => {
    const t = recapSetup();
    t.hp("Goblin", "damage", 3, { from: "Thorn" });
    t.undo(t.hp("Goblin", "damage", 4, { from: "Thorn" }));
    const old = t.roll("Thorn", 1, { actor: t.p2 });
    const reroll = t.roll("Thorn", 20, { actor: t.p2 });
    t.s.db
      .update(gameLogEntry)
      .set({ supersededBy: reroll.entryId })
      .where(eq(gameLogEntry.id, old.entryId))
      .run();
    t.gate().bump(t.h.campaignId);
    for (const actor of [t.h.dm, t.p1]) {
      const r = t.recap(actor) as DmRecap;
      const thorn = r.party.find((p) => p.name === "Thorn");
      expect(thorn).toMatchObject({ dealt: 3, nat1: 0, nat20: 1 });
      expect(r.rolls.rows.map((x) => x.natural)).toEqual([20]);
    }
  });

  test("FR-RECAP-03 gems-tagged lines skipped while off", () => {
    const t = recapSetup();
    t.hp("Goblin", "damage", 5, { from: "Thorn" });
    t.run(SET_FEATURE_INTENT, { feature: GEMS_FEATURE, on: true });
    const second = t.nextDay();
    t.run(GEM_ADJUST_INTENT, { characterId: t.thornId, gem: "inspiration", delta: 1 });
    expect(t.recap()).toMatchObject({ sessionId: second, played: true });
    t.run(SET_FEATURE_INTENT, { feature: GEMS_FEATURE, on: false });
    // Off: the gem line is skipped for every viewer, the DM too: its session has no play.
    expect(t.recap()?.sessionId).toBe(t.sessionId);
    expect(t.recap(t.h.dm, second)?.played).toBe(false);
  });

  test("FR-RECAP-07 three sittings (injected clock) → three recaps", () => {
    const t = recapSetup();
    const ids: string[] = [];
    for (const dmg of [2, 3, 4]) {
      ids.push(t.keepSession());
      t.hp("Goblin 2", "damage", dmg, { from: "Mira" });
      expect(t.recap()?.sessionId).toBe(ids.at(-1) as string);
      t.clock.advance(24 * HOUR);
    }
    expect(ids.map((id) => (t.recap(t.h.dm, id) as DmRecap).party[0]?.dealt)).toEqual([2, 3, 4]);
  });
});

describe("FR-RECAP-08 per role", () => {
  test("FR-RECAP-08 FR-RECAP-09 players: neutral labels, no hidden monster or roll; the DM: names, marks, standing, DM dice", () => {
    const t = recapSetup();
    t.hp("Wolf", "damage", 999, { from: "Thorn", public: false });
    t.hp("Goblin", "damage", 30, { from: "Mira" });
    t.roll("Thorn", 20, { public: false });
    const dm = t.recap() as DmRecap;
    const fight = dm.fights[0];
    expect(fight?.label).toBe("Ambush at the Ford");
    expect(fight?.kills.events.map((e) => [e.to, e.hidden])).toEqual([
      ["Wolf", true],
      ["Goblin", false],
    ]);
    expect(fight?.kills.events[1]?.overkill).toBeGreaterThan(0);
    expect(fight?.standing.map((s) => s.name)).toEqual(["Goblin 2", "Elite Goblin Warrior"]);
    expect(dm.rolls.rows).toEqual([expect.objectContaining({ name: "Thorn", hidden: true })]);
    const p = t.recap<PlayerRecap>(t.p1) as PlayerRecap;
    const text = JSON.stringify(p);
    for (const leak of [
      "Wolf",
      "Elite",
      "Ambush at the Ford",
      '"hidden"',
      '"standing"',
      '"overkill"',
    ]) {
      expect(text).not.toContain(leak);
    }
    expect(p.fights[0]?.label).toBe("Fight 1 · Session 1");
    expect(p.rolls?.rows).toEqual([]);
  });
});

describe("FR-RECAP-12–16 sections", () => {
  test("FR-RECAP-12 fight lines per role: oldest first, running, ≤ 12 then more", () => {
    const t = recapSetup();
    t.hp("Goblin", "damage", 2, { from: "Thorn" });
    let prev = t.enc.id;
    for (let i = 1; i <= RECAP_FIGHTS_MAX; i++) prev = nextFight(t, prev, `Fight ${i + 1}`);
    // 13 fights with a fact: 12 listed, oldest first, then "+1 more".
    for (const actor of [t.h.dm, t.p1]) {
      const r = t.recap(actor) as DmRecap;
      expect(r.fights).toHaveLength(RECAP_FIGHTS_MAX);
      expect(r.fightsMore).toBe(1);
      expect(r.fights[0]?.status).toBe("ended");
      expect(r.fights[0]?.duration).not.toBeNull();
    }
    expect((t.recap() as DmRecap).fights[0]?.label).toBe("Ambush at the Ford");
  });

  test("FR-RECAP-13 party rows: companion roll-up, by Dealt", () => {
    const t = recapSetup();
    t.run(CBT_INTENTS.setCompanion, {
      combatantId: t.id("Goblin 2"),
      owner: { characterId: t.miraId },
    });
    t.hp("Goblin", "damage", 7, { from: "Goblin 2" });
    t.hp("Goblin 2", "damage", 2, { from: "Thorn" });
    t.roll("Thorn", 20, { actor: t.p2 });
    for (const actor of [t.h.dm, t.p1]) {
      const r = t.recap(actor) as DmRecap;
      expect(r.party.map((p) => [p.name, p.dealt, p.kills])).toEqual([
        ["Mira", 7, 1],
        ["Thorn", 2, 0],
      ]);
      expect(r.party[1]).toMatchObject({ nat20: 1, avg: 20 });
    }
  });

  test("FR-RECAP-14 FR-SESS-05 loot range: between sessions → earlier; moves out; totals complete past 60", () => {
    const t = recapSetup();
    t.hp("Goblin", "damage", 1, { from: "Thorn" });
    t.loot({ text: "Chest", gp: 10 });
    t.clock.advance(3 * HOUR);
    // After the session, the same day.
    t.loot({ text: "Gap coins", sp: 5 });
    t.move({ from: { kind: "party" }, to: { kind: "character", characterId: t.miraId }, gp: 4 });
    t.move({ from: { kind: "world" }, to: { kind: "character", characterId: t.thornId }, gp: 2 });
    t.run(addItem.name, { name: "Map", qty: 1, notes: "" });
    t.nextDay();
    t.hp("Goblin 2", "damage", 1, { from: "Thorn" });
    for (let i = 0; i < RECAP_LOOT_MAX + 1; i++) t.loot({ text: `Coin ${i}`, cp: 1 });
    const first = t.recap(t.h.dm, t.sessionId) as DmRecap;
    expect(first.loot.rows.map((r) => r.text)).toEqual(["Chest", "Gap coins", "", "Map"]);
    expect(first.loot.rows[2]).toMatchObject({
      holder: { kind: "character", name: "Thorn" },
      coins: { gp: 2 },
    });
    expect(first.loot.totals).toEqual({
      coins: { cp: 0, sp: 5, ep: 0, gp: 12, pp: 0 },
      items: [{ name: "Map", qty: 1 }],
    });
    const second = t.recap() as DmRecap;
    expect(second.loot.rows).toHaveLength(RECAP_LOOT_MAX);
    expect(second.loot.more).toBe(1);
    expect(second.loot.totals.coins.cp).toBe(RECAP_LOOT_MAX + 1);
    expect(t.recap<PlayerRecap>(t.p1)?.loot).toEqual(second.loot);
  });

  test("FR-SESS-05 FR-SESS-23 a session's loot: from its date to the next session's; one without play has its loot and nothing else", () => {
    const t = recapSetup();
    t.hp("Goblin", "damage", 1, { from: "Thorn" });
    t.clock.advance(48 * HOUR);
    t.loot({ text: "Midweek", gp: 1 });
    const second = t.nextDay();
    t.loot({ text: "Sitting down", gp: 2 });
    const texts = (r: DmRecap | PlayerRecap | null) => r?.loot?.rows.map((x) => x.text);
    for (const actor of [t.h.dm, t.p1]) {
      expect(texts(t.recap(actor, t.sessionId))).toEqual(["Midweek"]);
      const r = t.recap(actor, second) as DmRecap;
      expect(texts(r)).toEqual(["Sitting down"]);
      expect(r).toMatchObject({ played: false, span: null, fights: [], party: [] });
      expect(r.awards.every((a) => a.value === null)).toBe(true);
    }
  });

  test("FR-SESS-13 loot moved by hand is in the recap it was moved to, whenever it was given", () => {
    const t = recapSetup();
    t.hp("Goblin", "damage", 1, { from: "Thorn" });
    const { entryId } = t.loot({ text: "Purse", gp: 3 });
    const second = t.nextDay();
    t.hp("Goblin 2", "damage", 1, { from: "Thorn" });
    const texts = (id: string, actor = t.h.dm) => t.recap(actor, id)?.loot?.rows.map((x) => x.text);
    expect([texts(t.sessionId), texts(second)]).toEqual([["Purse"], []]);
    t.run(SESSIONS_INTENTS.relink, { loot: entryId, sessionId: second });
    for (const actor of [t.h.dm, t.p1])
      expect([texts(t.sessionId, actor), texts(second, actor)]).toEqual([[], ["Purse"]]);
    t.run(SESSIONS_INTENTS.relink, { loot: entryId, sessionId: null });
    expect([texts(t.sessionId), texts(second)]).toEqual([["Purse"], []]);
  });

  test("FR-RECAP-14 stores rows never in a recap (a hidden Stores with coins and an item)", () => {
    const t = recapSetup();
    t.hp("Goblin", "damage", 1, { from: "Thorn" });
    const { strongholdId } = t.run<{ strongholdId: string }>("hold.create", {
      name: "HIDDEN-KEEP",
    });
    const stores = { kind: "stores", strongholdId };
    t.move({ from: { kind: "world" }, to: stores, gp: 77, text: "STORES-SECRET-COIN" });
    t.run(addItem.name, {
      name: "STORES-SECRET-ITEM",
      qty: 1,
      notes: "",
      holder: stores,
    });
    t.loot({ text: "Public chest", gp: 1 });
    for (const actor of [t.h.dm, t.p1, t.p2]) {
      const r = t.recap(actor) as DmRecap;
      const text = JSON.stringify(r);
      expect(text).not.toContain("STORES-SECRET");
      expect(text).not.toContain("HIDDEN-KEEP");
      expect(r.loot.rows.map((x) => x.text)).toEqual(["Public chest"]);
      expect(r.loot.totals.coins.gp).toBe(1);
    }
  });

  test("FR-RECAP-15 nat lines: initiative out, ≤ 12 then more, players public only", () => {
    const t = recapSetup();
    t.roll("Mira", 20, { actor: t.p1, category: "initiative" });
    t.roll("Mira", 1, { actor: t.p1 });
    for (let i = 0; i < RECAP_ROLLS_MAX; i++) t.roll("Thorn", 20, { actor: t.p2 });
    t.roll("Thorn", 20, { public: false });
    const dm = t.recap() as DmRecap;
    expect(dm.rolls.rows).toHaveLength(RECAP_ROLLS_MAX);
    expect(dm.rolls.rows[0]).toMatchObject({ name: "Mira", natural: 1, hidden: false });
    expect(dm.rolls.more).toBe(2);
    const p = t.recap<PlayerRecap>(t.p1) as PlayerRecap;
    expect(p.rolls?.more).toBe(1);
    expect(p.rolls?.rows.every((r) => !("hidden" in r))).toBe(true);
    // Each row names its listing entry.
    const ids = new Set(
      t.s.db
        .select()
        .from(gameLogEntry)
        .all()
        .map((e) => e.id),
    );
    expect(dm.rolls.rows.every((r) => ids.has(r.id))).toBe(true);
  });

  test("FR-RECAP-16 awards: the session's nine, as Stats' Session tab", () => {
    const t = recapSetup();
    t.hp("Goblin", "damage", 9, { from: "Thorn" });
    for (const actor of [t.h.dm, t.p1]) {
      const r = t.recap(actor) as DmRecap;
      expect(r.awards).toEqual(t.session(actor).session?.awards ?? []);
    }
  });
});

describe("FR-RECAP-05 rate limit and FR-RECAP-29 memo", () => {
  test("FR-RECAP-05 rate limit: ≤ 2 computes per actor a second; the excess is a conflict, never an out-of-date answer", () => {
    const t = recapSetup();
    const keys: string[] = [];
    for (let i = 0; i < 3; i++) {
      keys.push(t.keepSession());
      t.hp("Goblin 2", "damage", 1, { from: "Mira" });
      t.clock.advance(24 * HOUR);
    }
    t.clock.advance(1000);
    const ask = (sessionId: string | undefined) => t.run(RECAP_QUERY_INTENT, { sessionId });
    ask(keys[0]);
    ask(keys[1]);
    // A third computed answer in the same second, with no memo for it: refused.
    expect(t.err(() => ask(keys[2])).code).toBe("conflict");
    // A current memo is free, over the limit too; an out-of-date one is refused, so the client asks
    // again and never keeps old numbers for the answer.
    const computed = t.gate().computed;
    expect(ask(keys[0])).toBeTruthy();
    t.gate().bump(t.h.campaignId);
    expect(t.err(() => ask(keys[0])).code).toBe("conflict");
    expect(t.gate().computed).toBe(computed);
    // Another actor has its own budget.
    expect(t.run(RECAP_QUERY_INTENT, { sessionId: keys[2] }, t.p1)).toBeTruthy();
  });

  test("FR-RECAP-29 seven concurrent recap.query → ≤ 2 computes", () => {
    const t = recapSetup();
    t.hp("Goblin", "damage", 3, { from: "Thorn" });
    t.clock.advance(1000);
    const before = t.gate().computed;
    const actors = [t.h.dm, t.p1, t.p2, t.p1, t.p2, t.p1, t.p2];
    const answers = actors.map((a) => t.run(RECAP_QUERY_INTENT, {}, a));
    expect(t.gate().computed - before).toBeLessThanOrEqual(2);
    expect(answers[1]).toEqual(answers[2]);
  });

  test("FR-RECAP-29 an undo / a new loot row recomputes, an unrelated line does not", () => {
    const t = recapSetup();
    t.run(SET_FEATURE_INTENT, { feature: GEMS_FEATURE, on: true });
    const hit = t.hp("Goblin", "damage", 3, { from: "Thorn" });
    t.recap();
    const computed = () => t.gate().computed;
    let c = computed();
    // An unrelated line (a gem award: no roll, no fact).
    t.run(GEM_ADJUST_INTENT, { characterId: t.thornId, gem: "inspiration", delta: 1 });
    t.recap();
    expect(computed()).toBe(c);
    t.undo(hit);
    expect((t.recap() as DmRecap).party).toEqual([]);
    expect(computed()).toBe(c + 1);
    c = computed();
    t.loot({ text: "Purse", gp: 3 });
    expect((t.recap() as DmRecap).loot.rows.map((r) => r.text)).toEqual(["Purse"]);
    expect(computed()).toBe(c + 1);
  });
});

describe("FR-RECAP-20–23 share", () => {
  test("FR-RECAP-20 note cleaning and 280 clip; omit keys checked", () => {
    const long = `  Cleared\u0007 the camp ${"x".repeat(400)}  `;
    const parsed = RecapShareInput.parse({ sessionId: "s", note: long, omit: ["rolls", "party"] });
    expect(parsed.note?.startsWith("Cleared the camp")).toBe(true);
    expect([...(parsed.note ?? "")].length).toBe(RECAP_NOTE_MAX);
    expect(parsed.omit).toEqual(["party", "rolls"]);
    expect(RecapShareInput.safeParse({ sessionId: "s", omit: ["header"] }).success).toBe(false);
    expect(RecapShareInput.safeParse({ sessionId: "s", note: "x".repeat(2000) }).success).toBe(
      false,
    );
  });

  test("FR-RECAP-20 share: one row + log; player forbidden; unknown session not_found", () => {
    const t = recapSetup();
    t.hp("Goblin", "damage", 3, { from: "Thorn" });
    const logBefore = t.s.db.select().from(eventLog).all().length;
    const { notificationId } = t.share({
      sessionId: t.sessionId,
      note: "Well fought",
      omit: ["loot"],
    });
    const rows = shares(t);
    expect(rows.map((r) => [r.id, r.audience, r.state, r.text])).toEqual([
      [notificationId, "all", "info", expect.stringMatching(/^Session recap: Session 1 · /)],
    ]);
    expect(t.s.db.select().from(eventLog).all().length).toBe(logBefore + 1);
    expect(t.err(() => t.share({ sessionId: t.sessionId }, t.p1)).code).toBe("forbidden");
    expect(t.err(() => t.share({ sessionId: "nope" })).code).toBe("not_found");
    expect(t.err(() => t.share({ sessionId: t.sessionId, omit: ["fights"] as never })).code).toBe(
      "invalid",
    );
  });

  test("FR-RECAP-21 FR-RECAP-23 payload player-safe: the session and its date, note, omit", () => {
    const t = recapSetup();
    t.roll("Thorn", 12, { public: false });
    t.clock.advance(60_000);
    t.hp("Goblin", "damage", 3, { from: "Thorn" });
    t.share({ sessionId: t.sessionId, note: "Hi" });
    const row = shares(t)[0];
    const payload = SessionRecapPayload.parse(row?.payload);
    const p = t.recap<PlayerRecap>(t.p1) as PlayerRecap;
    expect(payload).toEqual({
      sessionId: t.sessionId,
      day: dayOf(t.clock.iso()),
      note: "Hi",
      omit: [],
    });
    expect(row?.text).toBe(`Session recap: ${p.label}`);
  });

  test("FR-RECAP-22 omit per role; the newest share of the session wins", () => {
    const t = recapSetup();
    t.hp("Goblin", "damage", 3, { from: "Thorn" });
    t.roll("Thorn", 20, { actor: t.p2 });
    t.share({ sessionId: t.sessionId, note: "First", omit: ["rolls", "awards"] });
    let p = t.recap<PlayerRecap>(t.p1) as PlayerRecap;
    expect(p.shared).toMatchObject({ note: "First", omit: ["rolls", "awards"] });
    expect(p.rolls).toBeUndefined();
    expect(p.awards).toBeUndefined();
    expect(p.party).toBeDefined();
    const dm = t.recap() as DmRecap;
    expect(dm.rolls.rows).toHaveLength(1);
    expect(dm.shared?.omit).toEqual(["rolls", "awards"]);
    t.clock.advance(1000);
    t.share({ sessionId: t.sessionId, note: "Second" });
    p = t.recap<PlayerRecap>(t.p1) as PlayerRecap;
    expect(p.shared).toMatchObject({ note: "Second", omit: [] });
    expect(p.rolls?.rows).toHaveLength(1);
  });

  test("FR-RECAP-23 kind registered: info, audience all, payload ≤ 2 KB", () => {
    const def = notificationKindOf(SESSION_RECAP_KIND);
    expect(def?.payloadMaxBytes).toBe(2048);
    expect(notificationKinds.find((k) => k.kind === SESSION_RECAP_KIND)?.toastClass).toBe("info");
    // A max note of 4-byte characters still fits.
    const t = recapSetup();
    t.hp("Goblin", "damage", 3, { from: "Thorn" });
    t.share({
      sessionId: t.sessionId,
      note: "😀".repeat(RECAP_NOTE_MAX),
      omit: ["party", "loot", "rolls"],
    });
    const row = t.s.db
      .select()
      .from(notification)
      .where(and(eq(notification.kind, SESSION_RECAP_KIND)))
      .get();
    expect(Buffer.byteLength(JSON.stringify(row?.payload))).toBeLessThanOrEqual(2048);
  });
});

describe("BL-162 notable rolls name the roller once", () => {
  test("BL-162 a label opening with the actor's name: the row's label without it; another stays", () => {
    const t = recapSetup();
    const named = t.roll("Thorn", 20);
    const other = t.roll("Thorn", 1);
    const label = (rollId: string, text: string) =>
      t.s.db.update(roll).set({ label: text }).where(eq(roll.id, rollId)).run();
    label(named.rollId, "Thorn — Longsword attack");
    label(other.rollId, "Wolf — Bite attack");
    t.gate().bump(t.h.campaignId);
    const rows = (t.recap() as DmRecap).rolls.rows;
    expect(rows.map((r) => [r.name, r.label]).sort()).toEqual([
      ["Thorn", "Longsword attack"],
      ["Thorn", "Wolf — Bite attack"],
    ]);
  });
});
