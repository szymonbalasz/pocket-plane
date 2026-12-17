import { setConcentration } from "@server/features/combat-extras/effect-commands";
import { applyPreset, putPreset } from "@server/features/effect-modifiers/commands";
import { defineFixture, step } from "@server/features/fixtures-adapters/fixture-types";
import { EFFECT_PRESET_TYPE } from "@shared/effect-modifiers/schemas";
import { ENTITY_TYPE } from "@shared/entities/schemas";

/**
 * TRAP §13 `traps-mira`: campaign preset "Fire Ward" (`defense` resistance fire, as MOD's
 * `mod-fire-ward`) applied to Mira, so a fire outcome presets Defense "Half (Fire Ward)"; Mira
 * concentrating on "Bless" (as player-1), so damage asks for a concentration save.
 */
export default defineFixture({
  key: "traps-mira",
  kind: "setup",
  requires: ["char-mira", "player-1"],
  ownerSpec: "traps",
  steps: [
    step(putPreset, {
      preset: {
        characterId: null,
        name: "Fire Ward",
        modifiers: [{ kind: "defense", types: ["fire"], level: "resistance" }],
        durationRounds: null,
        concentration: false,
        note: "",
      },
    }),
    step(applyPreset, (r) => ({
      targets: [{ characterId: r.id("char-mira", ENTITY_TYPE) }],
      preset: { presetId: r.id("traps-mira", EFFECT_PRESET_TYPE) },
    })),
    step(
      setConcentration,
      (r) => ({ target: { characterId: r.id("char-mira", ENTITY_TYPE) }, label: "Bless" }),
      { as: "player-1" },
    ),
  ],
});
