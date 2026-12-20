import { createEncounterFolder } from "@server/features/combat-tracker/encounter-list";
import { createEncounter } from "@server/features/combat-tracker/encounters";
import { endCommand, startCommand } from "@server/features/combat-tracker/lifecycle";
import { defineFixture, step } from "@server/features/fixtures-adapters/fixture-types";
import { ENCOUNTER_FOLDER_TYPE } from "@shared/combat-tracker/encounter-list";
import { ENCOUNTER_TYPE } from "@shared/combat-tracker/schemas";
import { ENTITY_TYPE, IMPORTED_ENTITY_TYPE } from "@shared/entities/schemas";

/** Records: encounter-folder 0 = Act 1, 1 = Phandalin (in Act 1), 2 = Act 2. */
export const ENC_LIST_FOLDERS = { act1: 0, phandalin: 1, act2: 2 } as const;
/** Records: encounter 0 = Redbrand Hideout, 1 = Cragmaw Cave, 2 = Road Ambush, 3 = Old Skirmish. */
export const ENC_LIST = { redbrand: 0, cragmaw: 1, road: 2, old: 3 } as const;

/**
 * CBT §13 `enc-list` (FR-CBT-183–191): the Encounters list organised. Folders Act 1 › Phandalin
 * and Act 2 (empty); planned "Redbrand Hideout" (Goblin × 3, for Goblin Ambush) in Phandalin,
 * "Cragmaw Cave" (Wolf × 2, Elite) in Act 1, "Road Ambush" (Goblin × 2, for Town) at the root;
 * "Old Skirmish" (Goblin, fought on Town) ended, at the root. No list arranged yet.
 */
export default defineFixture({
  key: "enc-list",
  kind: "setup",
  requires: ["town", "battlemap", "enemy-1", "enemy-2", "enemy-custom"],
  ownerSpec: "combat-tracker",
  steps: [
    step(createEncounterFolder, { name: "Act 1" }),
    step(createEncounterFolder, (r) => ({
      name: "Phandalin",
      parentId: r.id("enc-list", ENCOUNTER_FOLDER_TYPE, ENC_LIST_FOLDERS.act1),
    })),
    step(createEncounterFolder, { name: "Act 2" }),
    step(createEncounter, (r) => ({
      name: "Redbrand Hideout",
      partyCharacterIds: null,
      entries: [{ definitionId: r.id("enemy-1", IMPORTED_ENTITY_TYPE), quantity: 3 }],
      folderId: r.id("enc-list", ENCOUNTER_FOLDER_TYPE, ENC_LIST_FOLDERS.phandalin),
      sceneId: r.id("battlemap", "scene"),
    })),
    step(createEncounter, (r) => ({
      name: "Cragmaw Cave",
      partyCharacterIds: null,
      entries: [
        { definitionId: r.id("enemy-2", IMPORTED_ENTITY_TYPE), quantity: 2 },
        { definitionId: r.id("enemy-custom", ENTITY_TYPE), quantity: 1 },
      ],
      folderId: r.id("enc-list", ENCOUNTER_FOLDER_TYPE, ENC_LIST_FOLDERS.act1),
    })),
    step(createEncounter, (r) => ({
      name: "Road Ambush",
      partyCharacterIds: null,
      entries: [{ definitionId: r.id("enemy-1", IMPORTED_ENTITY_TYPE), quantity: 2 }],
      sceneId: r.id("town", "scene"),
    })),
    step(createEncounter, (r) => ({
      name: "Old Skirmish",
      partyCharacterIds: [],
      entries: [{ definitionId: r.id("enemy-1", IMPORTED_ENTITY_TYPE), quantity: 1 }],
      createTokens: false,
      addHidden: false,
    })),
    step(startCommand, (r) => ({
      encounterId: r.id("enc-list", ENCOUNTER_TYPE, ENC_LIST.old),
      sceneId: r.id("town", "scene"),
    })),
    step(endCommand, (r) => ({ encounterId: r.id("enc-list", ENCOUNTER_TYPE, ENC_LIST.old) })),
  ],
});
