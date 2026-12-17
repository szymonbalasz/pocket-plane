// Traps, DM client logic (TRAP §13 unit): the Outcome fold's form (FR-TRAP-02), the note's trap
// form and card row (FR-TRAP-13, -14), Spring trap's prefill (FR-TRAP-15), the Apply panel's
// presets, amounts and input (FR-TRAP-05–08) and its damage roll.
import { describe, expect, test } from "bun:test";
import type { RollRequestRecord } from "@shared/dice-extras/requests";
import { DiceRollIntent } from "@shared/dice-roll-log/schemas";
import { RequestOutcome } from "@shared/traps/outcome";
import type { Trap } from "@shared/traps/trap";
import { type ComposerForm, composerInput } from "../dice-extras/request-logic";
import {
  applyInput,
  applyRows,
  canApply,
  damageLabel,
  damageRollIntent,
  damageTotalOf,
  EMPTY_OUTCOME,
  EMPTY_TRAP_FORM,
  entryTotal,
  outcomeFormOf,
  outcomeOfForm,
  resultText,
  rowAmount,
  sameTrap,
  springPrefill,
  trapFormOf,
  trapOfForm,
  trapRowText,
} from "./logic";

const PLATE: Trap = {
  roll: { kind: "save", key: "dex", expression: null },
  dc: 15,
  dcShown: true,
  mode: "normal",
  results: "public",
  outcome: {
    damage: { expression: "2d10", type: "piercing" },
    onSuccess: "half",
    condition: { key: "prone" },
  },
};

const target = (characterId: string, name: string, o: object = {}) => ({
  characterId,
  playerId: `p-${characterId}`,
  name,
  notificationId: `n-${characterId}`,
  state: "open" as const,
  entryId: null,
  total: null,
  natural: null,
  success: null,
  at: null,
  ...o,
});

const closed = (o: Partial<RollRequestRecord> = {}): RollRequestRecord => ({
  id: "r1",
  campaignId: "c1",
  seq: 1,
  roll: PLATE.roll,
  label: "Pressure plate",
  dc: 15,
  dcShown: true,
  mode: "normal",
  results: "public",
  state: "closed",
  targets: [
    target("mira", "Mira", { state: "rolled", entryId: "e1", total: 17, success: true }),
    target("brakka", "Brakka", { state: "declined" }),
    target("thorn", "Thorn", { state: "rolled", entryId: "e2", total: 9, success: false }),
    target("ghost", "Ghost", { state: "missed" }),
  ],
  createdAt: "2026-12-17T19:00:00.000Z",
  closedAt: "2026-12-17T19:01:00.000Z",
  outcome: PLATE.outcome,
  applied: null,
  ...o,
});

/** Mira's Fire Ward (resistance fire), as the `traps` bundle. */
const fireWard = {
  id: "fx1",
  label: "Fire Ward",
  targetCharacterId: "mira",
  targetCombatantId: null,
  modifiers: [{ kind: "defense", types: ["fire"], level: "resistance" }],
  endedAt: null,
} as never;

const FORM: ComposerForm = {
  choice: "save:dex",
  expression: "",
  targets: ["mira"],
  dc: "15",
  dcShown: true,
  mode: "normal",
  results: "public",
  label: "",
};

describe("Traps client logic", () => {
  test("FR-TRAP-02 Outcome fold: empty = no outcome; damage, half / none, condition, exhaustion level; dice only", () => {
    expect(outcomeOfForm(EMPTY_OUTCOME)).toEqual({ outcome: null });
    expect(
      outcomeOfForm({
        ...EMPTY_OUTCOME,
        expression: " 2d10 ",
        type: "piercing",
        condition: "prone",
      }),
    ).toEqual({ outcome: PLATE.outcome });
    // Condition only: no damage, On a success stays Half (unused).
    expect(outcomeOfForm({ ...EMPTY_OUTCOME, condition: "poisoned", onSuccess: "none" })).toEqual({
      outcome: { damage: null, onSuccess: "half", condition: { key: "poisoned" } },
    });
    expect(outcomeOfForm({ ...EMPTY_OUTCOME, condition: "exhaustion", level: 2 })).toMatchObject({
      outcome: { condition: { key: "exhaustion", level: 2 } },
    });
    // Untyped damage, nothing on a success.
    expect(outcomeOfForm({ ...EMPTY_OUTCOME, expression: "3d6", onSuccess: "none" })).toEqual({
      outcome: { damage: { expression: "3d6", type: null }, onSuccess: "none", condition: null },
    });
    expect(outcomeOfForm({ ...EMPTY_OUTCOME, expression: "7" })).toMatchObject({
      error: expect.stringContaining("Damage"),
    });
    expect("error" in outcomeOfForm({ ...EMPTY_OUTCOME, expression: "2d10+" })).toBe(true);
    // Round trip through the stored shape.
    expect(outcomeOfForm(outcomeFormOf(PLATE.outcome))).toEqual({ outcome: PLATE.outcome });
  });

  test("FR-TRAP-01 FR-TRAP-02 composer: the outcome rides on dicex.request and needs a DC", () => {
    const o = outcomeOfForm(outcomeFormOf(PLATE.outcome));
    const out = composerInput(FORM, o);
    expect(out).toMatchObject({ input: { dc: 15, outcome: PLATE.outcome } });
    // Without the fold: no `outcome` key at all.
    const plain = composerInput(FORM);
    expect("input" in plain && "outcome" in plain.input).toBe(false);
    expect(composerInput({ ...FORM, dc: "" }, o)).toEqual({ error: "An outcome needs a DC" });
    expect(composerInput(FORM, { error: "Damage needs at least one die" })).toEqual({
      error: "Outcome: Damage needs at least one die",
    });
  });

  test("FR-TRAP-13 FR-TRAP-14 note trap form: empty = none, half-filled = error, round trip; card row", () => {
    expect(trapOfForm(EMPTY_TRAP_FORM)).toEqual({ trap: null });
    expect(trapOfForm({ ...EMPTY_TRAP_FORM, dc: "15" })).toEqual({
      error: "Trap: add damage or a condition",
    });
    expect(
      trapOfForm({ ...EMPTY_TRAP_FORM, outcome: { ...EMPTY_OUTCOME, condition: "prone" } }),
    ).toEqual({ error: "Trap: An outcome needs a DC" });
    expect(trapOfForm({ ...trapFormOf(PLATE), dc: "50" })).toEqual({
      error: "Trap: DC a whole number 1–40",
    });
    expect(trapOfForm(trapFormOf(PLATE))).toEqual({ trap: PLATE });
    const custom: Trap = {
      ...PLATE,
      roll: { kind: "custom", key: null, expression: "1d20+3" },
    };
    expect(trapOfForm(trapFormOf(custom))).toEqual({ trap: custom });
    expect(sameTrap(PLATE, JSON.parse(JSON.stringify(PLATE)))).toBe(true);
    expect(sameTrap(PLATE, { ...PLATE, dc: 14 })).toBe(false);
    expect(sameTrap(null, undefined)).toBe(true);
    expect(trapRowText(PLATE)).toBe("Trap: DEX save DC 15 · 2d10 piercing, half · prone");
  });

  test("FR-TRAP-15 Spring trap prefill: the trap's fields, label = title, PCs with a token on the note's scene (eligible only)", () => {
    const tokens = [
      { sceneId: "hall", definitionId: "mira" },
      { sceneId: "hall", definitionId: "brakka" },
      { sceneId: "hall", definitionId: "goblin" },
      { sceneId: "other", definitionId: "thorn" },
    ];
    const p = springPrefill(PLATE, "Pressure plate", "hall", tokens, ["brakka", "mira", "thorn"]);
    expect(p).toEqual({
      choice: "save:dex",
      expression: "",
      dc: "15",
      dcShown: true,
      mode: "normal",
      results: "public",
      label: "Pressure plate",
      targets: ["brakka", "mira"],
      outcome: outcomeFormOf(PLATE.outcome),
    });
    // An overview has no tokens: nobody pre-ticked.
    expect(springPrefill(PLATE, "Gate", "overview-1", tokens, ["mira"]).targets).toEqual([]);
    // The composer sends it as the trap's request.
    const o = outcomeOfForm(p.outcome);
    expect(composerInput({ ...p, targets: p.targets }, o)).toEqual({
      input: {
        roll: PLATE.roll,
        characterIds: ["brakka", "mira"],
        dc: 15,
        dcShown: true,
        mode: "normal",
        results: "public",
        label: "Pressure plate",
        outcome: PLATE.outcome,
      },
    });
  });

  test("FR-TRAP-04 Apply shows once closed with an outcome and not applied", () => {
    expect(canApply(closed())).toBe(true);
    expect(canApply(closed({ state: "open" }))).toBe(false);
    expect(canApply(closed({ outcome: null }))).toBe(false);
    expect(
      canApply(closed({ applied: { at: "x", damageTotal: 1, damageEntryId: null, rows: [] } })),
    ).toBe(false);
  });

  test("FR-TRAP-06 presets: Full + condition on a fail, declined or missed; onSuccess on a save; Defense from the PC's effects with its hint", () => {
    const rows = applyRows(closed(), []);
    expect(rows.map((r) => [r.name, r.result, r.save, r.defense, r.condition])).toEqual([
      ["Mira", "saved", "half", "normal", false],
      ["Brakka", "declined", "full", "normal", true],
      ["Thorn", "failed", "full", "normal", true],
      ["Ghost", "missed", "full", "normal", true],
    ]);
    expect(rows.map(resultText)).toEqual(["17 ✓", "Declined", "9 ✗", "No roll"]);
    // onSuccess None; no condition → never ticked.
    const none = applyRows(
      closed({ outcome: { ...PLATE.outcome, onSuccess: "none", condition: null } }),
      [],
    );
    expect(none.map((r) => [r.save, r.condition])).toEqual([
      ["none", false],
      ["full", false],
      ["full", false],
      ["full", false],
    ]);
    // Fire: Mira's Fire Ward → Half (Fire Ward); piercing → Normal, no hint.
    const fire = closed({
      outcome: { ...PLATE.outcome, damage: { expression: "3d6", type: "fire" } },
    });
    const mira = applyRows(fire, [fireWard])[0];
    expect([mira?.defense, mira?.hint]).toEqual(["half", "Half (Fire Ward)"]);
    expect(applyRows(closed(), [fireWard])[0]?.hint).toBeNull();
  });

  test("FR-TRAP-07 amount per row: ⌊⌊total × save⌋ × defense⌋; nothing until a total", () => {
    expect(rowAmount({ save: "half", defense: "normal" }, 14)).toBe(7);
    expect(rowAmount({ save: "half", defense: "half" }, 15)).toBe(3);
    expect(rowAmount({ save: "full", defense: "double" }, 7)).toBe(14);
    expect(rowAmount({ save: "half", defense: "double" }, 7)).toBe(6);
    expect(rowAmount({ save: "none", defense: "double" }, 9)).toBe(0);
    expect(rowAmount({ save: "full", defense: "none" }, 9)).toBe(0);
    expect(rowAmount({ save: "full", defense: "normal" }, null)).toBeNull();
    expect(damageTotalOf("14")).toBe(14);
    expect(damageTotalOf(" 0 ")).toBe(0);
    for (const bad of ["", "-1", "1.5", "abc", "10000"]) expect(damageTotalOf(bad)).toBeNull();
  });

  test("FR-TRAP-08 apply input: one row per target; the roll's entry while the field holds its total, else the typed total", () => {
    const r = closed();
    const rows = applyRows(r, []);
    expect(applyInput(r, rows, "", null)).toEqual({ error: "Roll or type the damage" });
    const typed = applyInput(r, rows, "14", null);
    expect(typed).toEqual({
      input: {
        requestId: "r1",
        damageTotal: 14,
        rows: [
          { characterId: "mira", save: "half", defense: "normal", condition: false },
          { characterId: "brakka", save: "full", defense: "normal", condition: true },
          { characterId: "thorn", save: "full", defense: "normal", condition: true },
          { characterId: "ghost", save: "full", defense: "normal", condition: true },
        ],
      },
    });
    const rolled = applyInput(r, rows, "14", { entryId: "e9", total: 14 });
    expect(rolled).toMatchObject({ input: { damageEntryId: "e9" } });
    expect("input" in rolled && "damageTotal" in rolled.input).toBe(false);
    // Typed over the roll: the typed total only.
    expect(applyInput(r, rows, "12", { entryId: "e9", total: 14 })).toMatchObject({
      input: { damageTotal: 12 },
    });
    // A condition-only outcome sends no damage; an outcome without a condition never ticks it.
    const cond = closed({
      outcome: { damage: null, onSuccess: "half", condition: { key: "poisoned" } },
    });
    const c = applyInput(cond, applyRows(cond, []), "", null);
    expect(c).toMatchObject({ input: { requestId: "r1" } });
    expect("input" in c && ("damageTotal" in c.input || "damageEntryId" in c.input)).toBe(false);
    const noCond = closed({ outcome: { ...PLATE.outcome, condition: null } });
    const n = applyInput(
      noCond,
      applyRows(noCond, []).map((x) => ({ ...x, condition: true })),
      "5",
      null,
    );
    expect("input" in n && n.input.rows.every((x) => !x.condition)).toBe(true);
    expect(RequestOutcome.safeParse(PLATE.outcome).success).toBe(true);
  });

  test("FR-TRAP-05 damage roll: dice.roll purpose damage, the outcome's type, '‹label› damage', DM only", () => {
    const part = { expression: "2d10", type: "piercing" as const };
    const alt = damageRollIntent("Pressure plate", part, {});
    expect(alt).toEqual({
      purpose: "damage",
      category: "damage",
      label: "Pressure plate damage",
      mode: "normal",
      public: false,
      parts: [part],
    });
    expect(DiceRollIntent.safeParse(alt).success).toBe(true);
    // The tray's staged (edited) parts win.
    const staged = [{ expression: "2d10+2", type: "piercing" as const }];
    expect(damageRollIntent("Pressure plate", part, { parts: staged })).toMatchObject({
      parts: staged,
    });
    // Physical dice: one expression, one entry.
    const physical = damageRollIntent("Pressure plate", part, {
      manual: [{ diceTotal: 11, dice: [5, 6] }],
    });
    expect(physical).toMatchObject({ expression: "2d10", manual: { diceTotal: 11, dice: [5, 6] } });
    expect("parts" in physical).toBe(false);
    expect(DiceRollIntent.safeParse(physical).success).toBe(true);
    const long = damageLabel("x".repeat(60));
    expect(long.length).toBeLessThanOrEqual(60);
    expect(long.endsWith("… damage")).toBe(true);
    expect(entryTotal({ payload: [{ total: 9 }, { total: 5 }] })).toBe(14);
    expect(entryTotal({ payload: {} })).toBeNull();
    expect(entryTotal(undefined)).toBeNull();
    // Review S2: an undone or rerolled roll is no roll (the server would refuse it).
    expect(entryTotal({ payload: [{ total: 9 }], undone: true })).toBeNull();
    expect(entryTotal({ payload: [{ total: 9 }], supersededBy: "e2" })).toBeNull();
    expect(entryTotal({ payload: [{ total: 9 }], undone: false, supersededBy: null })).toBe(9);
  });
});
