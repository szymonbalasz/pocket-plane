// TRAP §13 integration (in process, bundle `traps`): `dicex.applyOutcome` (FR-TRAP-04–11) through
// combat-extras' `hpRules` and `addEffects`: HP, temp HP, 0 HP and death saves, concentration
// cards, conditions (skipped if present; an incapacitating one before the damage), the stamp,
// refusals, the lines' audiences (FR-TRAP-09), the damage roll's reveal, a deleted PC, crashes.
import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { loadBundle } from "@fixtures/index";
import { TRAPS } from "@fixtures/units/traps/traps-notes";
import { CBTX_INTENTS } from "@shared/combat-extras/intents";
import { CONCENTRATION_CARD_KIND } from "@shared/combat-extras/schemas";
import { DICEX_REQUEST_INTENTS as I, type RollRequestRecord } from "@shared/dice-extras/requests";
import { lineText } from "@shared/dice-roll-log/kind-types";
import { formatEntry } from "@shared/dice-roll-log/line";
import type { GameLogEntryRecord } from "@shared/dice-roll-log/schemas";
import { dayOf } from "@shared/session-timeline/days";
import { SESSIONS_INTENTS, type SessionView } from "@shared/sessions/schemas";
import type { ApplyOutcomeResult, RequestOutcome } from "@shared/traps/outcome";
import { LOG_KIND_OUTCOME } from "@shared/traps/outcome-kind";
import { and, asc, eq, isNull } from "drizzle-orm";
import { armCrashHook } from "../../commands/crash";
import { CommandError } from "../../commands/errors";
import { closeDb, openMemoryDb } from "../../db/client";
import { stateDigest } from "../../db/digest";
import {
  campaign,
  effect,
  entity,
  gameLogEntry,
  hpChange,
  notification,
  player,
  rollRequest,
} from "../../db/schema";
import type { Actor, DispatchedEvent } from "../../events/types";
import { silentLogger } from "../../log";
import { createServices } from "../../services";
import { createTestServices } from "../../testing/services";
import { statsMemory } from "../stats";
import { SessionCache } from "../stats/cache";
import {
  ALREADY_APPLIED,
  NEEDS_DAMAGE_TOTAL,
  NO_DAMAGE,
  NO_OUTCOME,
  NOT_A_DM_ROLL,
  NOT_CLOSED,
} from "./apply-outcome";
import { toRequestRecord } from "./table-rows";

class Killed extends Error {}
const kill = () => {
  throw new Killed();
};

const loaded = await loadBundle("traps", { testMode: true });
afterAll(() => {
  try {
    loaded.cleanup();
  } catch {
    // Windows may hold the temp dir a moment longer; the OS cleans it up.
  }
});

// Each test boots on a fresh in-memory copy of the bundle as loaded.
const bundleBytes = (() => {
  const db = loaded.openDb();
  db.$client.run("PRAGMA wal_checkpoint(TRUNCATE)");
  const bytes = db.$client.serialize();
  closeDb(db);
  bytes[18] = 1;
  bytes[19] = 1;
  return bytes;
})();

async function boot() {
  const db = openMemoryDb(bundleBytes);
  const s = createServices({ config: createTestServices().config, db, log: silentLogger });
  for (const h of s.startHooks) await h.fn(s);
  const events: DispatchedEvent[] = [];
  s.bus.subscribe("test-capture", (e) => events.push(e));
  return { s, db, events };
}

let b: Awaited<ReturnType<typeof boot>>;
beforeEach(async () => {
  armCrashHook(null);
  if (b) closeDb(b.db);
  b = await boot();
});

const cid = () => b.db.select().from(campaign).where(eq(campaign.active, true)).get()?.id ?? "";
const dm = (): Actor => ({ role: "dm", playerId: null, campaignId: cid() });
const playerId = (name: string) =>
  b.db.select().from(player).where(eq(player.name, name)).get()?.id as string;
const asPlayer = (name: string): Actor => ({
  role: "player",
  playerId: playerId(name),
  campaignId: cid(),
});
const pc = (name: string) =>
  b.db.select().from(entity).where(eq(entity.name, name)).get() as typeof entity.$inferSelect;
const run = <R = unknown>(name: string, input: unknown, actor: Actor = dm()) =>
  b.s.commands.run(name, input, { actor }) as R;
function err(f: () => unknown): { code: string; message: string } {
  try {
    f();
  } catch (e) {
    if (e instanceof CommandError) return { code: e.code, message: e.message };
    throw e;
  }
  throw new Error("expected a CommandError");
}
const req = (id: string) =>
  toRequestRecord(
    b.db.select().from(rollRequest).where(eq(rollRequest.id, id)).get() as never,
  ) as RollRequestRecord;
const lines = () =>
  b.db
    .select()
    .from(gameLogEntry)
    .where(eq(gameLogEntry.kind, LOG_KIND_OUTCOME))
    .orderBy(asc(gameLogEntry.n))
    .all() as GameLogEntryRecord[];
const text = (e: GameLogEntryRecord, dmView = true) =>
  lineText(
    formatEntry({
      kind: e.kind,
      actorName: e.actorName,
      payload: e.payload,
      dmPayload: dmView ? e.dmPayload : null,
    }).segments,
  );
const activeFx = (name: string) =>
  b.db
    .select()
    .from(effect)
    .where(and(eq(effect.targetCharacterId, pc(name).id), isNull(effect.endedAt)))
    .all();
const cards = () =>
  b.db.select().from(notification).where(eq(notification.kind, CONCENTRATION_CARD_KIND)).all();

const PLATE = TRAPS.plate.trap.outcome as RequestOutcome;
const JET = TRAPS.jet.trap.outcome as RequestOutcome;

/** Sends the Pressure plate's request (DEX save DC 15) to `names` with `outcome`. */
const send = (
  outcome: RequestOutcome | null,
  names: string[] = ["Mira", "Brakka"],
  o: Record<string, unknown> = {},
) =>
  run<{ requestId: string }>(I.request, {
    roll: { kind: "save", key: "dex", expression: null },
    characterIds: names.map((n) => pc(n).id),
    dc: 15,
    dcShown: true,
    mode: "normal",
    results: "public",
    label: "Pressure plate",
    ...(outcome ? { outcome } : {}),
    ...o,
  }).requestId;
/** Mira (DEX +2) answers as player-1 with a physical d20. */
const miraRolls = (requestId: string, d20: number) =>
  run(
    I.answerRequest,
    { requestId, characterId: pc("Mira").id, mode: "normal", manual: { diceTotal: d20 } },
    asPlayer("Player 1"),
  );
const brakkaDeclines = (requestId: string) =>
  run(I.declineRequest, { requestId, characterId: pc("Brakka").id }, asPlayer("Player 2"));
const row = (name: string, save: string, defense: string, condition = false) => ({
  characterId: pc(name).id,
  save,
  defense,
  condition,
});
const apply = (input: Record<string, unknown>, actor: Actor = dm()) =>
  run<ApplyOutcomeResult>(I.applyOutcome, input, actor);

/** The walkthrough's request: Mira saves (17), Brakka declines; closed. */
function plateClosed(outcome: RequestOutcome = PLATE, o: Record<string, unknown> = {}) {
  const id = send(outcome, ["Mira", "Brakka"], o);
  miraRolls(id, 15);
  brakkaDeclines(id);
  return id;
}

describe("FR-TRAP-08 apply (bundle traps)", () => {
  test("FR-TRAP-08 apply: HP, temp HP, concentration card, condition, stamp, lines; no combat rows", () => {
    const id = plateClosed();
    expect(req(id).state).toBe("closed");
    const before = b.events.length;
    const r = apply({
      requestId: id,
      damageTotal: 14,
      rows: [row("Mira", "half", "normal"), row("Brakka", "full", "normal", true)],
    });
    // Mira: 14 → half 7; HP 12 → 5; Bless asks for a concentration save (DC 10) as player-1.
    expect(pc("Mira").hpCurrent).toBe(5);
    const card = cards();
    expect(card.map((c) => [c.audience, c.audiencePlayerId, c.state])).toEqual([
      ["player", playerId("Player 1"), "pending"],
    ]);
    // Brakka: 14 full; temp HP 5 absorbs, then 9; prone.
    expect([pc("Brakka").tempHp, pc("Brakka").hpCurrent]).toEqual([0, 46]);
    expect(activeFx("Brakka").map((e) => [e.kind, e.condition, e.durationRounds])).toEqual([
      ["condition", "prone", null],
    ]);
    // The stamp.
    expect(r.applied).toEqual(req(id).applied as never);
    expect(req(id).applied).toMatchObject({
      damageTotal: 14,
      damageEntryId: null,
      rows: [
        {
          characterId: pc("Mira").id,
          save: "half",
          defense: "normal",
          condition: false,
          amount: 7,
        },
        {
          characterId: pc("Brakka").id,
          save: "full",
          defense: "normal",
          condition: true,
          amount: 14,
        },
      ],
    });
    // Events: the condition, then the outcome; then the card's.
    const names = b.events.slice(before).map((e) => e.event.type);
    expect(names.slice(0, 2)).toEqual(["EffectsAdded", "RequestOutcomeApplied"]);
    expect(names).toContain("NotificationCreated");
    // Lines: one per target, public (results public).
    expect(lines().map((e) => [text(e), e.public, e.audiencePlayerId])).toEqual([
      ["Pressure plate: Mira takes 7 piercing (saved)", true, null],
      ["Pressure plate: Brakka takes 14 piercing (declined) · prone", true, null],
    ]);
    // FR-TRAP-11: no combat card, no hp_change row.
    expect(b.db.select().from(hpChange).all()).toEqual([]);
  });

  test("FR-TRAP-08 0 HP: concentration ends, no card; damage at 0 HP is a death-save failure", () => {
    const a = send(PLATE, ["Mira"]);
    miraRolls(a, 1);
    apply({ requestId: a, damageTotal: 20, rows: [row("Mira", "full", "normal")] });
    expect(pc("Mira").hpCurrent).toBe(0);
    expect(cards()).toEqual([]);
    const bless = b.db.select().from(effect).where(eq(effect.label, "Bless")).get();
    expect([bless?.endedReason, bless?.endedAt !== null]).toEqual(["down", true]);
    expect(pc("Mira").deathFailures).toBe(0);
    const c = send(PLATE, ["Mira"]);
    miraRolls(c, 1);
    apply({ requestId: c, damageTotal: 3, rows: [row("Mira", "full", "normal")] });
    expect([pc("Mira").hpCurrent, pc("Mira").deathFailures]).toEqual([0, 1]);
  });

  test("FR-TRAP-08 condition: one already there is skipped; an incapacitating one ends concentration before the damage (no card)", () => {
    run(CBTX_INTENTS.addEffect, {
      targets: [{ characterId: pc("Brakka").id }],
      kind: "condition",
      condition: "prone",
    });
    const id = plateClosed();
    apply({
      requestId: id,
      damageTotal: 4,
      rows: [row("Mira", "half", "normal"), row("Brakka", "full", "normal", true)],
    });
    expect(activeFx("Brakka").filter((e) => e.condition === "prone").length).toBe(1);
    // Stunned on Mira with damage: the condition ends Bless first, so no concentration card.
    const stun = { ...PLATE, condition: { key: "stunned" } } as RequestOutcome;
    const s = send(stun, ["Mira"]);
    miraRolls(s, 1);
    apply({ requestId: s, damageTotal: 2, rows: [row("Mira", "full", "normal", true)] });
    const bless = b.db.select().from(effect).where(eq(effect.label, "Bless")).get();
    expect(bless?.endedReason).toBe("incapacitated");
    // Only the first apply's card (Mira took 2 from the plate while concentrating).
    expect(cards().length).toBe(1);
    expect(activeFx("Mira").map((e) => e.condition)).toContain("stunned");
  });

  test("FR-TRAP-08 condition: exhaustion never goes down; a skipped condition isn't on the line", () => {
    run(CBTX_INTENTS.addEffect, {
      targets: [{ characterId: pc("Brakka").id }],
      kind: "condition",
      condition: "exhaustion",
      level: 3,
    });
    const tired = { ...PLATE, condition: { key: "exhaustion", level: 1 } } as RequestOutcome;
    const a = plateClosed(tired);
    apply({
      requestId: a,
      damageTotal: 4,
      rows: [row("Mira", "half", "normal", true), row("Brakka", "full", "normal", true)],
    });
    const level = (name: string) =>
      activeFx(name).find((e) => e.condition === "exhaustion")?.level ?? null;
    expect(level("Brakka")).toBe(3);
    expect(level("Mira")).toBe(1);
    const byPc = (name: string) =>
      lines().filter((l) => (l.payload as { characterId: string }).characterId === pc(name).id);
    expect(text(byPc("Brakka")[0] as GameLogEntryRecord)).not.toContain("exhaustion");
    expect(text(byPc("Mira")[0] as GameLogEntryRecord)).toContain("exhaustion");
    // A higher level raises it.
    const worse = { ...PLATE, condition: { key: "exhaustion", level: 4 } } as RequestOutcome;
    const c = plateClosed(worse);
    apply({
      requestId: c,
      damageTotal: 1,
      rows: [row("Mira", "half", "normal"), row("Brakka", "full", "normal", true)],
    });
    expect(level("Brakka")).toBe(4);
  });

  test("FR-TRAP-08 a damage total and a roll entry together are refused", () => {
    const id = plateClosed();
    const e = err(() =>
      apply({
        requestId: id,
        damageTotal: 5,
        damageEntryId: "any",
        rows: [row("Mira", "half", "normal"), row("Brakka", "full", "normal", true)],
      }),
    );
    expect(e.code).toBe("invalid");
    expect(req(id).applied).toBeNull();
  });

  test("FR-TRAP-08 refusals: not closed, no outcome, already applied, rows, damage total, role", () => {
    const open = send(PLATE);
    const rows = [row("Mira", "full", "normal"), row("Brakka", "full", "normal")];
    expect(err(() => apply({ requestId: open, damageTotal: 5, rows }))).toEqual({
      code: "conflict",
      message: NOT_CLOSED,
    });
    run(I.closeRequest, { requestId: open });
    // FR-TRAP-08: every existing target needs a row; a row must be a target.
    expect(err(() => apply({ requestId: open, damageTotal: 5, rows: [rows[0]] })).code).toBe(
      "invalid",
    );
    expect(
      err(() =>
        apply({
          requestId: open,
          damageTotal: 5,
          rows: [...rows, { ...row("Mira", "full", "normal"), characterId: "nope" }],
        }),
      ).code,
    ).toBe("invalid");
    // Damage needs a total or a roll; a condition-only outcome takes none.
    expect(err(() => apply({ requestId: open, rows }))).toEqual({
      code: "invalid",
      message: NEEDS_DAMAGE_TOTAL,
    });
    // A player can't apply.
    expect(
      err(() => apply({ requestId: open, damageTotal: 5, rows }, asPlayer("Player 1"))).code,
    ).toBe("forbidden");
    expect(err(() => apply({ requestId: "nope", damageTotal: 5, rows })).code).toBe("not_found");
    apply({ requestId: open, damageTotal: 5, rows });
    expect(err(() => apply({ requestId: open, damageTotal: 5, rows }))).toEqual({
      code: "conflict",
      message: ALREADY_APPLIED,
    });
    // No outcome.
    const plain = send(null);
    run(I.closeRequest, { requestId: plain });
    expect(err(() => apply({ requestId: plain, damageTotal: 5, rows }))).toEqual({
      code: "conflict",
      message: NO_OUTCOME,
    });
    // Condition only: no damage total; a ticked condition the outcome lacks → invalid.
    const condOnly = send({ damage: null, onSuccess: "half", condition: { key: "poisoned" } });
    run(I.closeRequest, { requestId: condOnly });
    expect(err(() => apply({ requestId: condOnly, damageTotal: 3, rows }))).toEqual({
      code: "invalid",
      message: NO_DAMAGE,
    });
    const jet = send(JET);
    run(I.closeRequest, { requestId: jet });
    expect(
      err(() =>
        apply({
          requestId: jet,
          damageTotal: 3,
          rows: [rows[0], row("Brakka", "full", "normal", true)],
        }),
      ).code,
    ).toBe("invalid");
    // The condition-only outcome applies with no HP change.
    const hp = pc("Mira").hpCurrent;
    apply({
      requestId: condOnly,
      rows: [row("Mira", "full", "normal", true), row("Brakka", "full", "normal", false)],
    });
    expect(pc("Mira").hpCurrent).toBe(hp);
    expect(activeFx("Mira").map((e) => e.condition)).toContain("poisoned");
    expect(text(lines().at(-2) as GameLogEntryRecord)).toBe(
      "Pressure plate: Mira (no roll) · poisoned",
    );
  });

  test("FR-TRAP-09 lines: hidden results → DM + that PC's player; the damage roll stays DM only", () => {
    const id = plateClosed(PLATE, { results: "hidden" });
    const roll = run<{ entryId: string }>("dice.roll", {
      expression: "2d10",
      label: "Pressure plate damage",
      purpose: "damage",
      public: false,
      manual: { diceTotal: 14 },
    });
    apply({
      requestId: id,
      damageEntryId: roll.entryId,
      rows: [row("Mira", "half", "normal"), row("Brakka", "full", "normal", true)],
    });
    expect(req(id).applied).toMatchObject({ damageTotal: 14, damageEntryId: roll.entryId });
    expect(lines().map((e) => [e.actorName, e.public, e.audiencePlayerId])).toEqual([
      ["Mira", false, playerId("Player 1")],
      ["Brakka", false, playerId("Player 2")],
    ]);
    const entry = b.db.select().from(gameLogEntry).where(eq(gameLogEntry.id, roll.entryId)).get();
    expect([entry?.public, entry?.audiencePlayerId]).toEqual([false, null]);
  });

  test("FR-TRAP-09 lines: public results reveal the DM's damage roll; a player's roll is refused", () => {
    const id = plateClosed();
    const mine = run<{ entryId: string }>(
      "dice.roll",
      { expression: "2d10", manual: { diceTotal: 9 } },
      asPlayer("Player 1"),
    );
    const rows = [row("Mira", "half", "normal"), row("Brakka", "full", "normal", true)];
    expect(err(() => apply({ requestId: id, damageEntryId: mine.entryId, rows }))).toEqual({
      code: "invalid",
      message: NOT_A_DM_ROLL,
    });
    const roll = run<{ entryId: string }>("dice.roll", {
      expression: "2d10",
      label: "Pressure plate damage",
      purpose: "damage",
      public: false,
      manual: { diceTotal: 14 },
    });
    // A typed total and the roll together are refused (review); the roll alone gives its total.
    expect(
      err(() => apply({ requestId: id, damageEntryId: roll.entryId, damageTotal: 10, rows })).code,
    ).toBe("invalid");
    apply({ requestId: id, damageEntryId: roll.entryId, rows });
    expect(req(id).applied?.rows.map((r) => r.amount)).toEqual([7, 14]);
    const entry = b.db.select().from(gameLogEntry).where(eq(gameLogEntry.id, roll.entryId)).get();
    expect([entry?.public, entry?.audiencePlayerId]).toEqual([true, null]);
    const event = b.events.find((e) => e.event.type === "RequestOutcomeApplied");
    expect(event?.event.changes.some((c) => c.id === roll.entryId)).toBe(true);
  });

  test("FR-SESS-04 a damage roll revealed by applying begins the players' play, as a fresh read of the log has it", () => {
    const roll = run<{ entryId: string }>("dice.roll", {
      expression: "2d10",
      public: false,
      manual: { diceTotal: 14 },
    });
    const line = b.db.select().from(gameLogEntry).where(eq(gameLogEntry.id, roll.entryId)).get();
    const { n, at } = line as typeof gameLogEntry.$inferSelect;
    const { sessionId } = run<{ sessionId: string }>(SESSIONS_INTENTS.save, { date: dayOf(at) });
    const id = plateClosed();
    const viewer = {
      role: "player" as const,
      playerId: playerId("Player 1"),
      campaignId: cid(),
      connId: "c1",
    };
    const from = b.events.length;
    /** The start of the session's play as players were last told. */
    const told = () =>
      b.events
        .slice(from)
        .flatMap((e) => b.s.records.filterChanges(e.event.changes, viewer).changes)
        .flatMap((c) => (c.op === "upsert" && c.id === sessionId ? [c.data as SessionView] : []))
        .at(-1)?.play;
    apply({
      requestId: id,
      damageEntryId: roll.entryId,
      rows: [row("Mira", "half", "normal"), row("Brakka", "full", "normal")],
    });
    const read = (c: SessionCache) => [c.sessions(b.db, cid()), [...c.players(b.db, cid())]];
    expect(read(statsMemory(b.s).cache)).toEqual(read(new SessionCache()));
    expect(told()).toEqual([{ fromN: n, toN: null }]);
  });

  test("FR-TRAP-09 defense label: Half (Fire Ward) on the line; a secret effect's label for the DM only", () => {
    const fire = send(JET, ["Mira"], { label: "Fire jet" });
    miraRolls(fire, 1);
    apply({ requestId: fire, damageTotal: 14, rows: [row("Mira", "full", "half")] });
    expect(text(lines()[0] as GameLogEntryRecord)).toBe(
      "Fire jet: Mira takes 7 fire (failed, Half (Fire Ward))",
    );
    const ward = activeFx("Mira").find((e) => e.label === "Fire Ward");
    run(CBTX_INTENTS.updateEffect, { effectId: ward?.id, secret: true });
    const again = send(JET, ["Mira"]);
    miraRolls(again, 1);
    apply({ requestId: again, damageTotal: 2, rows: [row("Mira", "full", "half")] });
    const last = lines().at(-1) as GameLogEntryRecord;
    expect((last.payload as { defenseLabel: string | null }).defenseLabel).toBeNull();
    expect(last.dmPayload).toEqual({ defenseLabel: "Fire Ward" });
    expect(text(last, false)).toBe("Pressure plate: Mira takes 1 fire (failed, Half)");
    expect(text(last)).toBe("Pressure plate: Mira takes 1 fire (failed, Half (Fire Ward))");
  });

  test("FR-TRAP-08 a PC deleted meanwhile: its row is skipped; no row for it is fine", () => {
    const id = plateClosed();
    b.db.$client.run("PRAGMA foreign_keys = OFF");
    b.db
      .delete(entity)
      .where(eq(entity.id, pc("Brakka").id))
      .run();
    b.db.$client.run("PRAGMA foreign_keys = ON");
    const mira = row("Mira", "half", "normal");
    expect(err(() => apply({ requestId: id, damageTotal: 6, rows: [] })).code).toBe("invalid");
    apply({ requestId: id, damageTotal: 6, rows: [mira] });
    expect(req(id).applied?.rows.map((r) => r.amount)).toEqual([3]);
    expect(lines().map((e) => e.actorName)).toEqual(["Mira"]);
  });

  test("FR-TRAP-08 crash before commit → nothing; after commit → all of it", () => {
    const id = plateClosed();
    const input = {
      requestId: id,
      damageTotal: 14,
      rows: [row("Mira", "half", "normal"), row("Brakka", "full", "normal", true)],
    };
    const before = stateDigest(b.db.$client).sha256;
    armCrashHook({ point: "before-commit", target: I.applyOutcome }, kill);
    expect(() => apply(input)).toThrow();
    armCrashHook(null);
    expect(stateDigest(b.db.$client).sha256).toBe(before);
    expect([req(id).applied, pc("Mira").hpCurrent, lines().length, cards().length]).toEqual([
      null,
      12,
      0,
      0,
    ]);
    armCrashHook({ point: "after-commit", target: I.applyOutcome }, kill);
    expect(() => apply(input)).toThrow(Killed);
    armCrashHook(null);
    expect([req(id).applied?.rows.length, pc("Mira").hpCurrent, lines().length]).toEqual([2, 5, 2]);
    expect(activeFx("Brakka").map((e) => e.condition)).toEqual(["prone"]);
  });
});
