import { defineFixture, step } from "@server/features/fixtures-adapters/fixture-types";
import {
  saveFacilityDetailByName,
  saveStaffDetailByName,
} from "@server/features/strongholds/fixture-commands";
import { FacilityDetailInput, StaffDetailInput } from "@shared/strongholds/details";
import { STRONGHOLD_TYPE } from "@shared/strongholds/schemas";
import { IMG } from "../scenes-map/town";
import { GREYSTONE } from "./hold-greystone";

/** Leak markers (FR-HREP-35): in the details of the DM-only vault and spy. */
export const HOLD_SECRET_RULES = "HOLD-SECRET-RULES";
export const HOLD_SECRET_ABOUT = "HOLD-SECRET-ABOUT";

const room = FacilityDetailInput.parse;

/**
 * HREP §13 `hold-greystone-details`: Forge Hall earns 2d6 × 20; Steam Rooms give every room +10 %;
 * Herb Beds have every text and a picture; the planned Map Room's bonus is for the DM-only vault;
 * the vault's own +50 % and texts are secret. Brenna and the spy have an `about`.
 */
export default defineFixture({
  key: "hold-greystone-details",
  kind: "setup",
  requires: ["hold-greystone", "images"],
  ownerSpec: "stronghold-reports",
  steps: [
    step(saveFacilityDetailByName, (r) => ({
      strongholdId: r.id("hold-greystone", STRONGHOLD_TYPE),
      room: "Forge Hall",
      detail: room({ rules: "One smith can mend any mundane tool here.", incomeTimes: 20 }),
    })),
    step(saveFacilityDetailByName, (r) => ({
      strongholdId: r.id("hold-greystone", STRONGHOLD_TYPE),
      room: "Steam Rooms",
      detail: room({
        description: "Warm mist, cedar benches and three tiled pools.",
        bonus: { percent: 10, facilityId: null },
      }),
    })),
    step(saveFacilityDetailByName, (r) => ({
      strongholdId: r.id("hold-greystone", STRONGHOLD_TYPE),
      room: "Herb Beds",
      detail: room({
        description: "Raised beds under a glass roof.",
        rules: "Harvest\nOnce a month the gardener brings a basket of fresh herbs.",
        requirements: "South wall, a working well",
        staffing: "One gardener",
        imageAssetId: r.id("images", "asset", IMG.battlemap),
      }),
    })),
    step(saveFacilityDetailByName, (r) => ({
      strongholdId: r.id("hold-greystone", STRONGHOLD_TYPE),
      room: "Map Room",
      bonusFor: GREYSTONE.vault,
      detail: room({
        description: "Charts of the valley on every wall.",
        bonus: { percent: 40, facilityId: null },
      }),
    })),
    step(saveFacilityDetailByName, (r) => ({
      strongholdId: r.id("hold-greystone", STRONGHOLD_TYPE),
      room: GREYSTONE.vault,
      detail: room({
        rules: `${HOLD_SECRET_RULES} The third key opens it.`,
        imageAssetId: r.id("images", "asset", IMG.wolf),
        bonus: { percent: 50, facilityId: null },
      }),
    })),
    step(saveStaffDetailByName, (r) => ({
      strongholdId: r.id("hold-greystone", STRONGHOLD_TYPE),
      member: "Brenna",
      detail: StaffDetailInput.parse({ about: "Learned her trade at sea. Hates waste." }),
    })),
    step(saveStaffDetailByName, (r) => ({
      strongholdId: r.id("hold-greystone", STRONGHOLD_TYPE),
      member: GREYSTONE.spy,
      detail: StaffDetailInput.parse({ about: `${HOLD_SECRET_ABOUT} Reports to the tower.` }),
    })),
  ],
});
