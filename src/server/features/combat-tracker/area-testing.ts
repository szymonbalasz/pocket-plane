// Area-spells test support (FR-AREA): the started ambush on the shown battle scene with Mira's
// save spells, saving throws shown to players, and "Goblin 2" renamed "Cloaked figure" (the roll
// guard keeps it from players). Hidden: Wolf, Elite Goblin Warrior.
import { CHARX_INTENTS } from "@shared/character-sheet/sheet";
import {
  type ApplyTargetInput,
  CBT_INTENTS,
  type DamageCardTargetsResolution,
  type HpChangesResult,
  partRollIdsOf,
  type RollDamageResult,
  type RollSavesResult,
} from "@shared/combat-tracker/schemas";
import { lineText } from "@shared/dice-roll-log/kind-types";
import { formatEntry } from "@shared/dice-roll-log/line";
import { MAP_INTENTS } from "@shared/scenes-map/schemas";
import type { Actor } from "../../events/types";
import { SET_ENTRY_HIDDEN } from "../dice-roll-log/hidden";
import { SET_CATEGORY_PUBLIC } from "../dice-roll-log/settings";
import { rollDamageCommand } from "./damage";
import { applyCard } from "./hp";
import { s5Setup } from "./s5-testing";

/** The renamed goblin's name on the map. */
export const CLOAKED = "Cloaked figure";

export function areaSetup() {
  const t = s5Setup();
  const spell = (row: object) =>
    t.run<{ rowId: string }>(CHARX_INTENTS.putRow, {
      creatureId: t.miraId,
      list: "spells",
      row,
    }).rowId;
  // WIS 12 (+1) + proficiency 2 → DC 11.
  t.run(CHARX_INTENTS.edit, {
    creatureId: t.miraId,
    set: { spellcasting: { ability: "wis", slots: { "3": 3 } } },
  });
  const save = { roll: "save", saveAbility: "dex" } as const;
  const fireball = spell({
    name: "Fireball",
    level: 3,
    ...save,
    damage: "8d6",
    damageType: "fire",
  });
  const flame = spell({
    name: "Sacred Flame",
    level: 0,
    ...save,
    damage: "1d8",
    damageType: "radiant",
  });
  t.run(MAP_INTENTS.updateToken, { tokenId: t.tokens.goblin2, name: CLOAKED });
  const savesShown = (on: boolean) =>
    t.run(SET_CATEGORY_PUBLIC, { category: "saving-throw", public: on });
  savesShown(true);
  /** Mira's damage roll of a spell row with physical dice → its damage-only card. */
  const cast = (spellId: string, diceTotal: number, actor: Actor = t.p1, extra: object = {}) =>
    t.run<RollDamageResult>(
      rollDamageCommand.name,
      { attackerId: t.id("Mira"), spellId, manual: { diceTotal }, ...extra },
      actor,
    ).cardId;
  /** Roll saves on a card (monsters by name); its line's entry id. */
  const roll = (cardId: string, names: string[] = ["Goblin", CLOAKED, "Wolf"], replaces?: string) =>
    t.run<RollSavesResult>(CBT_INTENTS.rollSaves, {
      cardId,
      targets: names.map((n) => ({
        targetId: t.id(n),
        mode: "normal",
        ...(replaces ? { replaces } : {}),
      })),
    }).entryId as string;
  /** The DM hides a log line from players, or shows it. */
  const setHidden = (entryId: string, hidden: boolean) =>
    t.run(SET_ENTRY_HIDDEN, { entryId, hidden });
  const applyInput = (cardId: string, targets: ApplyTargetInput[], extra: object = {}) => {
    const { p } = t.card(cardId);
    return {
      cardId,
      damageTotal: p.damage?.total,
      damageRollId: p.damage?.rollId ?? null,
      partRollIds: partRollIdsOf(p),
      targets,
      ...extra,
    };
  };
  const apply = (cardId: string, targets: ApplyTargetInput[], extra: object = {}) =>
    t.run<HpChangesResult>(applyCard.name, applyInput(cardId, targets, extra));
  /** One target of an apply: every row of a save card is a Hit (FR-AREA-16). */
  const to = (
    name: string,
    save?: "full" | "half" | "none",
    multiplier: ApplyTargetInput["multiplier"] = "normal",
  ): ApplyTargetInput => ({
    targetId: t.id(name),
    hit: true,
    multiplier,
    ...(save ? { save } : {}),
  });
  const outcomes = (cardId: string) =>
    (t.card(cardId).resolution as DamageCardTargetsResolution).targets;
  /** The last `n` log lines as the DM or a player reads them. */
  const lines = (n: number, dm: boolean) =>
    t
      .entries()
      .slice(-n)
      .map((e) => lineText(formatEntry(dm ? e : { ...e, dmPayload: undefined }).segments));
  return {
    ...t,
    spell,
    fireball,
    flame,
    savesShown,
    cast,
    roll,
    setHidden,
    applyInput,
    apply,
    to,
    outcomes,
    lines,
  };
}
export type AreaSetup = ReturnType<typeof areaSetup>;
