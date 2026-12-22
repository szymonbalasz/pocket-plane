import { defineFixture, step } from "@server/features/fixtures-adapters/fixture-types";
import { addItem } from "@server/features/party-board/commands";
import { createStronghold } from "@server/features/strongholds/commands";
import { STRONGHOLD_TYPE } from "@shared/strongholds/schemas";
import { publicRoll, TLINE, TLINE_AGO } from "./tline";

const KEY = "tline-first-open";

/**
 * TLINE §13, 14 days ago: the first session opens. "Potion of healing" ×2 to the party; "Crown"
 * into the Stores of a DM-only stronghold (players see neither the stronghold nor the item).
 */
export default defineFixture({
  key: KEY,
  kind: "setup",
  requires: ["char-mira", "char-thorn", "player-2"],
  ownerSpec: "session-timeline",
  agoMinutes: TLINE_AGO.first.open,
  steps: [
    publicRoll("Perception", "player-1", 12),
    step(addItem, { name: TLINE.potion, qty: 2, notes: "" }),
    step(createStronghold, { name: TLINE.vault }),
    step(addItem, (r) => ({
      name: TLINE.crown,
      qty: 1,
      notes: "",
      holder: { kind: "stores" as const, strongholdId: r.id(KEY, STRONGHOLD_TYPE) },
    })),
  ],
});
