import { defineFixture, step } from "@server/features/fixtures-adapters/fixture-types";
import {
  saveDaysDoneByName,
  saveFacilityByName,
  saveFacilityDetailByName,
  saveStaffByName,
  saveStaffDetailByName,
} from "@server/features/strongholds/fixture-commands";
import { FacilityDetailInput, StaffDetailInput } from "@shared/strongholds/details";
import { STRONGHOLD_TYPE } from "@shared/strongholds/schemas";

/**
 * HREP §13 `hold-greystone-upgrade` (slice 2): Herb Beds are at 10 of 20 days; the planned Great
 * Forge (900 gp, 15 days) replaces Forge Hall; ten porters stand in one staff row.
 */
export default defineFixture({
  key: "hold-greystone-upgrade",
  kind: "setup",
  requires: ["hold-greystone-details"],
  ownerSpec: "stronghold-reports",
  steps: [
    step(saveDaysDoneByName, (r) => ({
      strongholdId: r.id("hold-greystone", STRONGHOLD_TYPE),
      room: "Herb Beds",
      daysDone: 10,
    })),
    step(saveFacilityByName, (r) => ({
      strongholdId: r.id("hold-greystone", STRONGHOLD_TYPE),
      replaces: "Forge Hall",
      facility: {
        name: "Great Forge",
        state: "planned" as const,
        cost: 900,
        buildDays: 15,
        upkeep: 9,
        incomeDice: "3d6",
      },
    })),
    step(saveFacilityDetailByName, (r) => ({
      strongholdId: r.id("hold-greystone", STRONGHOLD_TYPE),
      room: "Great Forge",
      detail: FacilityDetailInput.parse({
        requirements: "A chimney through the north tower",
        staffing: "One master smith",
        incomeTimes: 20,
      }),
    })),
    step(saveStaffByName, (r) => ({
      strongholdId: r.id("hold-greystone", STRONGHOLD_TYPE),
      staff: { name: "Porters", role: "carry and clean", wage: 1 },
    })),
    step(saveStaffDetailByName, (r) => ({
      strongholdId: r.id("hold-greystone", STRONGHOLD_TYPE),
      member: "Porters",
      detail: StaffDetailInput.parse({ count: 10 }),
    })),
  ],
});
