// TRAP §13 unit: the amount (FR-TRAP-07), the outcome and trap schemas (FR-TRAP-01, -12), the
// presets (FR-TRAP-06), the apply intent (FR-TRAP-08) and the log line (FR-TRAP-09).
import { describe, expect, test } from "bun:test";
import { RequestInput } from "../dice-extras/requests";
import { lineText } from "../dice-roll-log/kind-types";
import { formatEntry } from "../dice-roll-log/line";
import {
  ApplyOutcomeInput,
  OUTCOME_NEEDS_DC,
  outcomeAmount,
  outcomePreset,
  outcomeResult,
  outcomeText,
  RequestOutcome,
} from "./outcome";
import { LOG_KIND_OUTCOME, type OutcomeLinePayload } from "./outcome-kind";
import { PlaceTrapNoteInput, Trap, UpdateTrapNoteInput } from "./trap";

const PLATE = {
  damage: { expression: "2d10", type: "piercing" },
  onSuccess: "half",
  condition: { key: "prone" },
} as const;

const SAVE = { kind: "save", key: "dex", expression: null } as const;
const request = (o: Record<string, unknown> = {}) => ({
  roll: SAVE,
  characterIds: ["a"],
  dc: 15,
  dcShown: true,
  mode: "normal",
  results: "public",
  ...o,
});

describe("FR-TRAP-07 amount", () => {
  test("FR-TRAP-07 amount: fail / half / none × each defense", () => {
    const rows: [string, string, number][] = [
      ["full", "normal", 14],
      ["full", "half", 7],
      ["full", "none", 0],
      ["full", "double", 28],
      ["half", "normal", 7],
      ["half", "half", 3],
      ["half", "none", 0],
      ["half", "double", 14],
      ["none", "normal", 0],
      ["none", "half", 0],
      ["none", "double", 0],
    ];
    for (const [save, defense, want] of rows) {
      expect([save, defense, outcomeAmount(14, save as never, defense as never)]).toEqual([
        save,
        defense,
        want,
      ]);
    }
  });

  test("FR-TRAP-07 amount: Half rounds down at each step; Double after Half", () => {
    // 15 → 7 → 3; 7 → 3 → 1 (one rounding of 7 / 4 would give 1 too, 3 / 4 → 0).
    expect(outcomeAmount(15, "half", "half")).toBe(3);
    expect(outcomeAmount(7, "half", "half")).toBe(1);
    expect(outcomeAmount(3, "half", "half")).toBe(0);
    // Double after Half: 15 → 7 → 14 (not 15).
    expect(outcomeAmount(15, "half", "double")).toBe(14);
    expect(outcomeAmount(1, "half", "double")).toBe(0);
    expect(outcomeAmount(0, "full", "double")).toBe(0);
    expect(outcomeAmount(-3, "full", "normal")).toBe(0);
  });
});

describe("FR-TRAP-01 outcome schema", () => {
  test("FR-TRAP-01 outcome: one of damage / condition; dice only ≤ 20 characters; exhaustion level", () => {
    expect(RequestOutcome.safeParse(PLATE).success).toBe(true);
    expect(RequestOutcome.safeParse({ ...PLATE, condition: null }).success).toBe(true);
    expect(RequestOutcome.safeParse({ ...PLATE, damage: null }).success).toBe(true);
    expect(RequestOutcome.safeParse({ ...PLATE, damage: null, condition: null }).success).toBe(
      false,
    );
    const dmg = (expression: string, type: string | null = "fire") =>
      RequestOutcome.safeParse({ ...PLATE, damage: { expression, type } }).success;
    expect(dmg("3d6")).toBe(true);
    expect(dmg("2d10+3", null)).toBe(true);
    expect(dmg("5")).toBe(false); // no die
    expect(dmg("2d10+1d6+1d4+1d8+12")).toBe(true); // 19 characters
    expect(dmg("2d10+1d6+1d4+1d8+123")).toBe(true); // 20 characters
    expect(dmg("2d10+1d6+1d4+1d8+1d12")).toBe(false); // 21 characters
    expect(dmg("2x10")).toBe(false);
    expect(dmg("3d6", "lava")).toBe(false);
    const cond = (c: unknown) =>
      RequestOutcome.safeParse({ ...PLATE, damage: null, condition: c }).success;
    expect(cond({ key: "exhaustion", level: 2 })).toBe(true);
    expect(cond({ key: "exhaustion" })).toBe(false);
    expect(cond({ key: "prone", level: 1 })).toBe(false);
    expect(cond({ key: "exhaustion", level: 7 })).toBe(false);
    expect(RequestOutcome.safeParse({ ...PLATE, onSuccess: "full" }).success).toBe(false);
    expect(RequestOutcome.safeParse({ ...PLATE, extra: 1 }).success).toBe(false);
  });

  test("FR-TRAP-01 dicex.request: an outcome needs a DC; any roll kind", () => {
    expect(RequestInput.safeParse(request({ outcome: PLATE })).success).toBe(true);
    const noDc = RequestInput.safeParse(request({ outcome: PLATE, dc: null }));
    expect(noDc.success).toBe(false);
    expect(noDc.error?.issues.map((i) => [i.path.join("."), i.message])).toEqual([
      ["dc", OUTCOME_NEEDS_DC],
    ]);
    expect(RequestInput.safeParse(request({ outcome: PLATE, dc: undefined })).success).toBe(false);
    expect(RequestInput.safeParse(request({ dc: null })).success).toBe(true);
    const custom = { kind: "custom", key: null, expression: "1d20" };
    expect(RequestInput.safeParse(request({ roll: custom, outcome: PLATE })).success).toBe(true);
    const skill = { kind: "skill", key: "perception", expression: null };
    expect(RequestInput.safeParse(request({ roll: skill, outcome: PLATE })).success).toBe(true);
  });

  test("FR-TRAP-14 card row text", () => {
    expect(outcomeText(PLATE)).toBe("2d10 piercing, half · prone");
    expect(outcomeText({ ...PLATE, onSuccess: "none", condition: null })).toBe("2d10 piercing");
    expect(
      outcomeText({ damage: null, onSuccess: "half", condition: { key: "exhaustion", level: 2 } }),
    ).toBe("exhaustion 2");
  });
});

describe("FR-TRAP-06 presets", () => {
  const t = (state: "rolled" | "declined" | "missed", success: boolean | null = null) =>
    outcomeResult({ state, success });
  test("FR-TRAP-06 presets: fail, declined, missed → Full + condition; success → onSuccess", () => {
    expect(outcomePreset(PLATE, t("rolled", false))).toEqual({ save: "full", condition: true });
    expect(outcomePreset(PLATE, t("declined"))).toEqual({ save: "full", condition: true });
    expect(outcomePreset(PLATE, t("missed"))).toEqual({ save: "full", condition: true });
    expect(outcomePreset(PLATE, t("rolled", true))).toEqual({ save: "half", condition: false });
    const none = { ...PLATE, onSuccess: "none" as const, condition: null };
    expect(outcomePreset(none, t("rolled", true))).toEqual({ save: "none", condition: false });
    expect(outcomePreset(none, t("rolled", false))).toEqual({ save: "full", condition: false });
    expect(t("rolled", null)).toBe("failed");
  });
});

describe("FR-TRAP-08 apply intent", () => {
  const row = { characterId: "a", save: "half", defense: "double", condition: true };
  test("FR-TRAP-08 dicex.applyOutcome: strict rows, unique, total 0–9999", () => {
    expect(ApplyOutcomeInput.safeParse({ requestId: "r", rows: [row] }).success).toBe(true);
    expect(
      ApplyOutcomeInput.safeParse({ requestId: "r", damageTotal: 14, rows: [row] }).success,
    ).toBe(true);
    expect(ApplyOutcomeInput.safeParse({ requestId: "r", rows: [] }).success).toBe(false);
    expect(ApplyOutcomeInput.safeParse({ requestId: "r", rows: [row, row] }).success).toBe(false);
    expect(
      ApplyOutcomeInput.safeParse({ requestId: "r", damageTotal: -1, rows: [row] }).success,
    ).toBe(false);
    expect(
      ApplyOutcomeInput.safeParse({ requestId: "r", damageTotal: 1.5, rows: [row] }).success,
    ).toBe(false);
    expect(
      ApplyOutcomeInput.safeParse({ requestId: "r", rows: [{ ...row, save: "double" }] }).success,
    ).toBe(false);
    expect(ApplyOutcomeInput.safeParse({ requestId: "r", rows: [row], x: 1 }).success).toBe(false);
  });
});

describe("FR-TRAP-12 trap schema", () => {
  const trap = { roll: SAVE, dc: 15, dcShown: true, mode: "normal", results: "public" };
  test("FR-TRAP-12 trap: DC and outcome required; no targets or label", () => {
    expect(Trap.safeParse({ ...trap, outcome: PLATE }).success).toBe(true);
    expect(Trap.safeParse(trap).success).toBe(false);
    expect(Trap.safeParse({ ...trap, outcome: PLATE, dc: null }).success).toBe(false);
    expect(Trap.safeParse({ ...trap, outcome: PLATE, label: "x" }).success).toBe(false);
    expect(Trap.safeParse({ ...trap, outcome: PLATE, characterIds: ["a"] }).success).toBe(false);
    const place = { sceneId: "s", x: 1, y: 1, title: "Pressure plate" };
    expect(
      PlaceTrapNoteInput.safeParse({ ...place, trap: { ...trap, outcome: PLATE } }).success,
    ).toBe(true);
    expect(PlaceTrapNoteInput.safeParse({ ...place, trap: null }).success).toBe(true);
    expect(PlaceTrapNoteInput.safeParse({ ...place, nope: 1 }).success).toBe(false);
    expect(UpdateTrapNoteInput.safeParse({ noteId: "n", trap: null }).success).toBe(true);
    expect(UpdateTrapNoteInput.safeParse({ noteId: "n", trap: trap }).success).toBe(false);
  });
});

describe("FR-TRAP-09 log line", () => {
  const p = (o: Partial<OutcomeLinePayload> = {}): OutcomeLinePayload => ({
    requestId: "r",
    characterId: "c",
    label: "Pressure plate",
    result: "saved",
    amount: 7,
    damageType: "piercing",
    save: "half",
    saveChanged: false,
    defense: "normal",
    defenseLabel: null,
    condition: null,
    ...o,
  });
  const line = (payload: OutcomeLinePayload, dmPayload?: unknown) =>
    lineText(
      formatEntry({ kind: LOG_KIND_OUTCOME, actorName: "Mira", payload, dmPayload }).segments,
    );
  test("FR-TRAP-09 line text: result, changed save, defense with its label, condition", () => {
    expect(line(p())).toBe("Pressure plate: Mira takes 7 piercing (saved)");
    expect(
      line(
        p({ amount: 3, defense: "half", defenseLabel: "Fire Ward", condition: { key: "prone" } }),
      ),
    ).toBe("Pressure plate: Mira takes 3 piercing (saved, Half (Fire Ward)) · prone");
    expect(line(p({ result: "failed", save: "full", defense: "double" }))).toBe(
      "Pressure plate: Mira takes 7 piercing (failed, Double)",
    );
    expect(line(p({ amount: 0, save: "none", saveChanged: true }))).toBe(
      "Pressure plate: Mira takes 0 piercing (saved, no damage)",
    );
    expect(line(p({ result: "missed", damageType: null }))).toBe(
      "Pressure plate: Mira takes 7 (no roll)",
    );
    expect(
      line(p({ amount: null, result: "declined", condition: { key: "exhaustion", level: 1 } })),
    ).toBe("Pressure plate: Mira (declined) · exhaustion 1");
    // A secret effect's label: the DM's line only.
    expect(line(p({ defense: "half" }), { defenseLabel: "Hidden Ward" })).toBe(
      "Pressure plate: Mira takes 7 piercing (saved, Half (Hidden Ward))",
    );
    expect(line(p({ defense: "half" }))).toBe(
      "Pressure plate: Mira takes 7 piercing (saved, Half)",
    );
  });
});
