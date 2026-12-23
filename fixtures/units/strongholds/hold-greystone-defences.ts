import { defineFixture, step } from "@server/features/fixtures-adapters/fixture-types";
import {
  saveDefenceByName,
  saveStaffDetailByName,
} from "@server/features/strongholds/fixture-commands";
import { DefenceInput } from "@shared/strongholds/defences";
import { StaffDetailInput } from "@shared/strongholds/details";
import { STRONGHOLD_TYPE } from "@shared/strongholds/schemas";
import { GREYSTONE } from "./hold-greystone";

/** Leak markers (FR-HREP-50): a DM-only defence, and what the DM-only vault does for a shown one. */
export const HOLD_SECRET_PIT = "HOLD-SECRET-PIT";
export const HOLD_SECRET_BOLTS = "HOLD-SECRET-BOLTS";

const defence = DefenceInput.parse;

/**
 * HREP §13 `hold-greystone-defences` (slice 2b): four wall bows, better once the Great Forge is
 * built; an iron gate the DM-only vault improves; a DM-only pit. Brenna can fight.
 */
export default defineFixture({
  key: "hold-greystone-defences",
  kind: "setup",
  requires: ["hold-greystone-upgrade"],
  ownerSpec: "stronghold-reports",
  steps: [
    step(saveDefenceByName, (r) => ({
      strongholdId: r.id("hold-greystone", STRONGHOLD_TYPE),
      defence: defence({
        name: "Wall bow",
        count: 4,
        stats: "+5 to hit, 80/320 ft, 2d10 piercing",
        notes: "On the north wall",
      }),
      betterWith: { room: "Great Forge", stats: "+7 to hit, 80/320 ft, 3d10 piercing" },
    })),
    step(saveDefenceByName, (r) => ({
      strongholdId: r.id("hold-greystone", STRONGHOLD_TYPE),
      defence: defence({ name: "Iron gate", stats: "AC 19, 60 hit points" }),
      betterWith: { room: GREYSTONE.vault, stats: `${HOLD_SECRET_BOLTS}, 90 hit points` },
    })),
    step(saveDefenceByName, (r) => ({
      strongholdId: r.id("hold-greystone", STRONGHOLD_TYPE),
      defence: defence({ name: HOLD_SECRET_PIT, stats: "4d6 falling", dmOnly: true }),
    })),
    step(saveStaffDetailByName, (r) => ({
      strongholdId: r.id("hold-greystone", STRONGHOLD_TYPE),
      member: "Brenna",
      detail: StaffDetailInput.parse({
        about: "Learned her trade at sea. Hates waste.",
        fights: true,
      }),
    })),
  ],
});
