// biome-ignore-all lint/suspicious/noThenProperty: `then` is a trigger rule's effect field (MOD §8.4).
// area-spells slice 1: the save step at Apply (FR-AREA-18–20). Amounts, the refusals, what each
// surface says and to whom. The raw-frame leak scan is in `area-spells.sync.test.ts`.
import { describe, expect, test } from "bun:test";
import { resolutionText, steppedDamage, stepSuffix } from "@shared/combat-tracker/rules";
import { rtSetup } from "../effect-modifiers/trigger-testing";
import { applyHooksOf } from "./apply-hooks";
import { areaSetup, CLOAKED } from "./area-testing";
import { rollDamageCommand } from "./damage";
import { applyCard } from "./hp";

describe("FR-AREA-18 the save step, then the defense", () => {
  test("FR-AREA-18 each save × each defense, rounded down at each step, odd totals", () => {
    const at = (total: number) =>
      (["full", "half", "none"] as const).map((s) =>
        (["normal", "half", "none", "double"] as const).map((m) =>
          steppedDamage(true, total, s, m),
        ),
      );
    expect(at(28)).toEqual([
      [28, 14, 0, 56],
      [14, 7, 0, 28],
      [0, 0, 0, 0],
    ]);
    // 27 → 13 → 6; Double after Half loses the odd point.
    expect(at(27)).toEqual([
      [27, 13, 0, 54],
      [13, 6, 0, 26],
      [0, 0, 0, 0],
    ]);
    expect(at(1)[1]).toEqual([0, 0, 0, 0]);
    expect(steppedDamage(false, 28, "half", "normal")).toBe(0);
    expect(steppedDamage(true, 27, undefined, "half")).toBe(13);
  });

  test("FR-AREA-20 the words: one step, both steps, nothing after None", () => {
    expect(stepSuffix("half")).toBe(" (half)");
    expect(stepSuffix("normal", "half")).toBe(" (half on a save)");
    expect(stepSuffix("half", "half")).toBe(" (half on a save, then half)");
    expect(stepSuffix("double", "half")).toBe(" (half on a save, then double)");
    expect(stepSuffix("half", "none")).toBe(" (none on a save)");
  });
});

describe("FR-AREA-19 cbt.applyCard with a save step", () => {
  test("FR-AREA-19 amounts, saveStep per row, HP; absent = full", () => {
    const t = areaSetup();
    const cardId = t.cast(t.fireball, 29);
    t.apply(cardId, [
      t.to("Goblin", "half", "half"),
      t.to(CLOAKED, "none"),
      t.to("Thorn", "half"),
      t.to("Wolf"),
    ]);
    const rows = t.hpRows().slice(-4);
    expect(rows.map((r) => [r.targetName, r.saveStep, r.multiplier, r.raw])).toEqual([
      ["Goblin", "half", "half", 7],
      [CLOAKED, "none", "normal", 0],
      ["Thorn", "half", "normal", 14],
      ["Wolf", "full", "normal", 29],
    ]);
    // `damageTotal` stays the card's; the events carry the step too.
    expect(rows.every((r) => r.damageTotal === 29)).toBe(true);
    const applied = t.events.filter((e) => e.event.type === "AttackApplied").slice(-4);
    expect(applied.map((e) => (e.event.payload as { saveStep?: string }).saveStep)).toEqual([
      "half",
      "none",
      "half",
      "full",
    ]);
  });

  test("FR-AREA-18 the tray's extra damage part takes the save step, then its own defense", () => {
    const t = areaSetup();
    const cardId = t.cast(t.fireball, 15, t.p1, {
      parts: [{ expression: "4d6" }, { expression: "2d6", type: "cold" }],
      manualExtra: [{ diceTotal: 9 }],
    });
    t.roll(cardId, ["Goblin"]);
    t.apply(cardId, [{ ...t.to("Goblin", "half"), extraMultipliers: ["half"] }]);
    const row = t.hpRows().at(-1);
    // 15 → 7 fire; 9 → 4 → 2 cold.
    expect(row).toMatchObject({ raw: 9, damageParts: [{ type: "cold", raw: 2, total: 9 }] });
    expect(t.lines(1, false)[0]).toContain(
      "7 fire (half on a save) + 2 cold (half on a save, then half) damage",
    );
  });

  test("FR-AREA-19 a save step on a card without a save → invalid, nothing written; old callers get no step", () => {
    const t = areaSetup();
    const r = t.toHit("Mira", 14);
    const { cardId } = t.damage("Mira", 4);
    expect(cardId).toBe(r.cardId);
    const toHitTotal = t.card(cardId).p.toHit?.total;
    const before = [t.hpRows().length, t.entries().length];
    const e = t.err(() => t.apply(cardId, [t.to("Goblin", "half")], { toHitTotal }));
    expect([e.code, e.message]).toEqual(["invalid", "This card has no save"]);
    expect([t.hpRows().length, t.entries().length]).toEqual(before);
    t.apply(cardId, [t.to("Goblin", undefined, "half")], { toHitTotal });
    const row = t.hpRows().at(-1);
    expect(row).toMatchObject({ raw: 3, multiplier: "half" });
    expect(row?.saveStep ?? null).toBeNull();
    const event = t.events.filter((x) => x.event.type === "AttackApplied").at(-1);
    expect(event?.event.payload).not.toHaveProperty("saveStep");
    const line = t.entries().at(-1);
    expect(line?.payload).not.toHaveProperty("save");
    expect(line?.dmPayload).not.toHaveProperty("save");
  });

  test("FR-AREA-19 apply hooks get the save step and the amount after it", () => {
    const t = areaSetup();
    const seen: unknown[] = [];
    applyHooksOf(t.s).register({
      id: "test.saw",
      beforeTarget(_env, a) {
        seen.push([a.input.save, a.weaponRaw]);
        return { extraRaw: 0, parts: [], dm: {}, changes: [] };
      },
    });
    const cardId = t.cast(t.fireball, 21);
    t.apply(cardId, [t.to("Goblin", "half", "half"), t.to("Wolf", "none")]);
    expect(seen).toEqual([
      ["half", 5],
      ["none", 0],
    ]);
  });

  test("FR-AREA-18 a rule-trigger part takes the save step, then its own defense", () => {
    const t = rtSetup();
    t.run("char.edit", {
      creatureId: t.brakkaId,
      set: { spellcasting: { ability: "wis", slots: {} } },
    });
    const spellId = t.run<{ rowId: string }>("char.putRow", {
      creatureId: t.brakkaId,
      list: "spells",
      row: { name: "Burst", level: 0, roll: "save", saveAbility: "dex", damage: "2d6" },
    }).rowId;
    const ember = t.trig({
      characterId: t.brakkaId,
      name: "Ember",
      rule: {
        on: "hit",
        when: [{ if: "via", via: "spell" }],
        every: "turn",
        then: { do: "damage", formula: "2d6 + 5", type: "fire" },
      },
    });
    const cardId = t.run<{ cardId: string }>(rollDamageCommand.name, {
      attackerId: t.id("Brakka"),
      spellId,
      manual: { diceTotal: 9 },
    }).cardId;
    const p = t.card(cardId);
    expect(p.saveDc).toMatchObject({ ability: "dex" });
    const part = p.damage?.triggers?.find((x) => x.triggerId === ember);
    const rolled = part?.value as number;
    t.run(applyCard.name, {
      cardId,
      damageTotal: 9,
      damageRollId: p.damage?.rollId,
      partRollIds: { toHit: null, extra: [] },
      targets: [
        {
          targetId: t.id("Goblin"),
          hit: true,
          multiplier: "normal",
          save: "half",
          triggers: [{ triggerId: ember, multiplier: "half" }],
        },
      ],
    });
    const landed = Math.floor(Math.floor(rolled / 2) / 2);
    expect(t.hpRows().at(-1)).toMatchObject({
      raw: 4 + landed,
      saveStep: "half",
      triggerParts: [{ value: landed, multiplier: "half" }],
    });
  });

  test("FR-CBT-35 undo gives the HP back after a save step", () => {
    const t = areaSetup();
    const hp = () => t.combatant("Wolf").hpCurrent;
    const before = hp();
    const cardId = t.cast(t.fireball, 8);
    t.apply(cardId, [t.to("Wolf", "half")]);
    expect(hp()).toBe((before ?? 0) - 4);
    t.undo();
    expect(hp()).toBe(before);
    expect(t.card(cardId).state).toBe("pending");
  });
});

describe("FR-AREA-20 who reads the save words", () => {
  const cast = (o: { shown?: boolean } = {}) => {
    const t = areaSetup();
    if (o.shown === false) t.savesShown(false);
    const cardId = t.cast(t.fireball, 28);
    t.roll(cardId);
    t.apply(cardId, [
      t.to("Goblin", "half"),
      t.to(CLOAKED, "half", "half"),
      t.to("Wolf", "none"),
      t.to("Thorn", "half", "half"),
    ]);
    return { t, cardId };
  };

  test("FR-AREA-20 a visible creature's step is public; a renamed or hidden one's is the DM's", () => {
    const { t, cardId } = cast();
    const lines = t.entries().slice(-4);
    expect(
      lines.map((e) => [
        (e.payload as { save?: string }).save ?? null,
        (e.dmPayload as { save?: string }).save ?? null,
      ]),
    ).toEqual([
      ["half", null],
      [null, "half"],
      [null, "none"],
      ["half", null],
    ]);
    const player = t.lines(4, false);
    expect(player[0]).toContain("14 fire damage (half on a save)");
    expect(player[1]).toContain("7 fire damage (half)");
    expect(player[1]).not.toContain("save");
    expect(player[3]).toContain("7 fire damage (half on a save, then half)");
    const dm = t.lines(4, true);
    expect(dm[1]).toContain("(half on a save, then half)");
    expect(dm[2]).toContain("0 fire damage (none on a save)");
    expect(resolutionText(t.outcomes(cardId))).toBe(
      `Hit Goblin: 14 (half on a save) · Hit ${CLOAKED}: 7 (half) · Hit: 0 · Hit Thorn: 7 (half on a save, then half)`,
    );
  });

  test("FR-AREA-20 saving throws not shown: no save word in any payload or on the card", () => {
    const { t, cardId } = cast({ shown: false });
    for (const e of t.entries().slice(-4)) expect(e.payload).not.toHaveProperty("save");
    expect(JSON.stringify(t.outcomes(cardId))).not.toContain("save");
    expect(t.lines(4, false).join("\n")).not.toContain("save");
    expect(t.lines(4, true)[0]).toContain("(half on a save)");
  });

  test("FR-AREA-20 a hidden attacker's saves are never told", () => {
    const t = areaSetup();
    const cardId = t.cast(t.fireball, 28);
    t.run("map.setTokenHidden", { tokenId: t.tokens.mira, hidden: true });
    expect(t.combatant("Mira").hidden).toBe(true);
    t.apply(cardId, [t.to("Goblin", "half")]);
    expect(t.entries().at(-1)?.payload).not.toHaveProperty("save");
    expect(t.outcomes(cardId)[0]).not.toHaveProperty("save");
  });

  /** What players read of the last apply: the lines' and the card's step per target. */
  const read = (t: ReturnType<typeof areaSetup>, cardId: string, n: number) => ({
    lines: t
      .entries()
      .slice(-n)
      .map((e) => (e.payload as { save?: string }).save ?? null),
    card: t.outcomes(cardId).map((o) => o.save ?? null),
  });
  const ruled = (t: ReturnType<typeof areaSetup>) => [
    t.to("Goblin", "half"),
    t.to("Thorn", "half"),
  ];

  test("FR-AREA-20 the DM hides the saves line: no words after it, the card neither; shown again: words again", () => {
    const t = areaSetup();
    const cardId = t.cast(t.fireball, 8);
    const line = t.roll(cardId, ["Goblin"]);
    t.setHidden(line, true);
    t.apply(cardId, ruled(t));
    expect(read(t, cardId, 2)).toEqual({ lines: [null, null], card: [null, null] });
    expect(t.lines(2, true)[0]).toContain("(half on a save)");
    const written = t.entries().slice(-2);
    t.setHidden(line, false);
    // Lines already written stay as they were.
    expect(t.entries().slice(-2)).toEqual(written);
    t.undo();
    t.apply(cardId, ruled(t));
    expect(read(t, cardId, 2)).toEqual({ lines: ["half", "half"], card: ["half", "half"] });
  });

  test("FR-AREA-20 rolled while saving throws were off, switched on before Apply: the line is still hidden, so no words", () => {
    const t = areaSetup();
    t.savesShown(false);
    const cardId = t.cast(t.fireball, 8);
    const line = t.roll(cardId, ["Goblin"]);
    t.savesShown(true);
    t.apply(cardId, ruled(t));
    expect(read(t, cardId, 2)).toEqual({ lines: [null, null], card: [null, null] });
    t.undo();
    t.setHidden(line, false);
    t.apply(cardId, ruled(t));
    expect(read(t, cardId, 2)).toEqual({ lines: ["half", "half"], card: ["half", "half"] });
  });

  test("FR-AREA-20 rolled while shown, switched off before Apply: the public line keeps its words", () => {
    const t = areaSetup();
    const cardId = t.cast(t.fireball, 8);
    t.roll(cardId, ["Goblin"]);
    t.savesShown(false);
    t.apply(cardId, ruled(t));
    expect(read(t, cardId, 2)).toEqual({ lines: ["half", "half"], card: ["half", "half"] });
  });

  test("FR-AREA-20 no saves line on this card: no words, whatever another card's line says", () => {
    const t = areaSetup();
    t.roll(t.cast(t.fireball, 8), ["Goblin"]);
    const cardId = t.cast(t.fireball, 8);
    t.apply(cardId, ruled(t));
    expect(read(t, cardId, 2)).toEqual({ lines: [null, null], card: [null, null] });
  });

  test("FR-AREA-20 two lines on a card: each creature by its own; a hand-set one needs both", () => {
    const t = areaSetup();
    const cardId = t.cast(t.fireball, 8);
    const first = t.roll(cardId, ["Goblin"]);
    // A line that lists nobody (the hidden elite's) says nothing about the card.
    t.roll(cardId, ["Elite Goblin Warrior"]);
    t.apply(cardId, ruled(t));
    expect(read(t, cardId, 2).lines).toEqual(["half", "half"]);
    t.undo();
    t.run("map.setTokenHidden", { tokenId: t.combatant("Wolf").tokenId, hidden: false });
    t.roll(cardId, ["Wolf"]);
    t.setHidden(first, true);
    t.apply(cardId, [...ruled(t), t.to("Wolf", "half")]);
    expect(read(t, cardId, 3)).toEqual({ lines: [null, null, "half"], card: [null, null, "half"] });
  });
});
