import { defineFixture, step } from "@server/features/fixtures-adapters/fixture-types";
import {
  approvedReportByName,
  savePlanByName,
} from "@server/features/strongholds/fixture-commands";
import { ENTITY_TYPE } from "@shared/entities/schemas";
import { STRONGHOLD_TYPE } from "@shared/strongholds/schemas";

/** Leak marker (FR-HREP-36): a cost only the DM knows of until a report with it is approved. */
export const HOLD_SECRET_COST = "HOLD-SECRET-COST";
export const FIRST_REPORT_TEXT = "A quiet month. The north chimney still smokes.";

/**
 * HREP §13 `hold-greystone-reports` (slice 3): the settings (Brenna steward at 10 %, Mira rolls,
 * two extra costs) and report 1, approved: it earns what it costs, so the Stores keep their gold.
 */
export default defineFixture({
  key: "hold-greystone-reports",
  kind: "setup",
  requires: ["hold-greystone-upgrade", "char-mira"],
  ownerSpec: "stronghold-reports",
  steps: [
    step(savePlanByName, (r) => ({
      strongholdId: r.id("hold-greystone", STRONGHOLD_TYPE),
      steward: "Brenna",
      plan: {
        sharePercent: 10,
        rollerId: r.id("char-mira", ENTITY_TYPE),
        costs: [{ label: "Repairs", gp: 100 }],
      },
    })),
    // Upkeep 240 + wages 390 + repairs 100.
    step(approvedReportByName, (r) => ({
      strongholdId: r.id("hold-greystone", STRONGHOLD_TYPE),
      when: "Days 1–30",
      text: FIRST_REPORT_TEXT,
      typed: { "Forge Hall": 730 },
    })),
    step(savePlanByName, (r) => ({
      strongholdId: r.id("hold-greystone", STRONGHOLD_TYPE),
      steward: "Brenna",
      plan: {
        sharePercent: 10,
        rollerId: r.id("char-mira", ENTITY_TYPE),
        costs: [
          { label: "Repairs", gp: 100 },
          { label: HOLD_SECRET_COST, dice: "1d100+50" },
        ],
      },
    })),
  ],
});
