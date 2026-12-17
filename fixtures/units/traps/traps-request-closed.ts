import { answerRequest, declineRequest, request } from "@server/features/dice-extras/requests";
import { defineFixture, step } from "@server/features/fixtures-adapters/fixture-types";
import { type RequestInput, ROLL_REQUEST_TYPE } from "@shared/dice-extras/requests";
import { ENTITY_TYPE } from "@shared/entities/schemas";
import { TRAPS } from "./traps-notes";

/**
 * TRAP §13 `traps-request-closed` (S2's Apply e2e, walkthrough step 4): the Pressure plate sprung
 * on Mira and Brakka (DEX save DC 15 shown, results public, its outcome); Mira rolled 17 (physical
 * 15 + DEX 2: saved, preset Half), Brakka declined (preset Full + prone): closed, not applied.
 */
export default defineFixture({
  key: "traps-request-closed",
  kind: "setup",
  requires: ["traps-notes", "player-1", "player-2"],
  ownerSpec: "traps",
  steps: [
    step(
      request,
      (r): RequestInput => ({
        ...TRAPS.plate.trap,
        label: TRAPS.plate.title,
        characterIds: [r.id("char-mira", ENTITY_TYPE), r.id("traps-brakka", ENTITY_TYPE)],
      }),
    ),
    step(
      answerRequest,
      (r) => ({
        requestId: r.id("traps-request-closed", ROLL_REQUEST_TYPE),
        characterId: r.id("char-mira", ENTITY_TYPE),
        mode: "normal" as const,
        manual: { diceTotal: 15 },
      }),
      { as: "player-1" },
    ),
    step(
      declineRequest,
      (r) => ({
        requestId: r.id("traps-request-closed", ROLL_REQUEST_TYPE),
        characterId: r.id("traps-brakka", ENTITY_TYPE),
      }),
      { as: "player-2" },
    ),
  ],
});
