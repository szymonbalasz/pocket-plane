// combat-tracker (CBT): encounters (REST), combat intents, record types `encounter`,
// `encounter-folder` (FR-CBT-183), `encounter-entry`, `combatant`, `hp-change`, `hit-ruling` (sprint 5),
// `card-saves` (FR-AREA-13); token-changed and definition-changed hooks
// (registered in scenes-map's / entities' append-only registries); the combat rule hook list
// (FR-CBTX-01, ADR-0035) that start / turns / end run; the apply hook list (FR-MOD-38,
// ADR-0043) that apply / undo run.
import type { CommandDef } from "../../commands/commands";
import type { Feature } from "../../services";
import { spellTextsOf } from "../compendium/spell-texts";
import { rollAbility } from "./abilities";
import { ApplyHooks, applyHooks, bindApplyHooks } from "./apply-hooks";
import { attackCommand } from "./attack";
import { clearDamageCommand } from "./clear-damage";
import { setCompanionCommand } from "./companions";
import { rollDamageCommandWith } from "./damage";
import { dismissCommand } from "./dismiss";
import {
  createEncounterFolder,
  deleteEncounterFolder,
  duplicateEncounter,
  moveEncounterListEntry,
  renameEncounterFolder,
  setEncounterScene,
} from "./encounter-list";
import { createEncounter, deleteEncounter, updateEncounter } from "./encounters";
import { applyHitCommand } from "./hit";
import { applyCardWith, applyHp, undoCommandWith } from "./hp";
import { rollInitiative, setInitiative, setRemoved } from "./initiative";
import { endCommandWith, startCommandWith } from "./lifecycle";
import { undoMoveCommand } from "./move-undo";
import { combatRecordTypes } from "./records";
import { bindCombatRuleHooks, CombatRuleHooks, combatRuleHooks } from "./rule-hooks";
import { rollSaves } from "./saves";
import { setSideCommand } from "./sides";
import { summonCommandWith } from "./summon";
import { turnCommand } from "./turns";
import { useRollCommand } from "./use-roll";

export const combatTracker: Feature = {
  name: "combat-tracker",
  register(r) {
    const hooks = new CombatRuleHooks(combatRuleHooks);
    bindCombatRuleHooks(r.services, hooks);
    // FR-MOD-38, -41 (ADR-0043): the apply hook list `cbt.applyCard` / `cbt.undo` run.
    const apply = new ApplyHooks(applyHooks);
    bindApplyHooks(r.services, apply);
    r.command(createEncounter);
    r.command(updateEncounter);
    r.command(deleteEncounter);
    // FR-CBT-183–187: the Encounters list's folders, order, duplicate and scene link.
    r.command(createEncounterFolder);
    r.command(renameEncounterFolder);
    r.command(deleteEncounterFolder);
    r.command(moveEncounterListEntry);
    r.command(duplicateEncounter);
    r.command(setEncounterScene);
    const intents: CommandDef[] = [
      startCommandWith(hooks),
      endCommandWith(hooks),
      rollInitiative,
      setInitiative,
      turnCommand("next", hooks),
      turnCommand("prev", hooks),
      setRemoved,
      attackCommand,
      // FR-AREA-07: a save card reads the spell's texts, as its roller may.
      rollDamageCommandWith(spellTextsOf(r.services.db)),
      applyCardWith(apply),
      applyHp,
      undoCommandWith(apply),
      rollAbility,
      // FR-AREA-10: every monster's save against a save card, one press.
      rollSaves,
      applyHitCommand,
      setSideCommand,
      setCompanionCommand,
      summonCommandWith(hooks),
      dismissCommand,
      // Sprint 15 (FR-CBT-173, #385): a logged roll used as an attack / damage card.
      useRollCommand,
      clearDamageCommand,
      // FR-CBT-180 (#457): the DM takes a counted move back.
      undoMoveCommand,
    ] as unknown as CommandDef[];
    for (const c of intents) r.command(c, { intent: true });
    for (const t of combatRecordTypes) r.recordType(t);
  },
};
