import { defineFixture, step } from "@server/features/fixtures-adapters/fixture-types";
import { placeNote } from "@server/features/map-notes/commands";
import type { Trap } from "@shared/traps/trap";

/** TRAP §13 (tests and the walkthrough hard-code them). */
export const TRAPS = {
  plate: {
    title: "Pressure plate",
    trap: {
      roll: { kind: "save", key: "dex", expression: null },
      dc: 15,
      dcShown: true,
      mode: "normal",
      results: "public",
      outcome: {
        damage: { expression: "2d10", type: "piercing" },
        onSuccess: "half",
        condition: { key: "prone" },
      },
    },
  },
  jet: {
    title: "Fire jet",
    trap: {
      roll: { kind: "save", key: "dex", expression: null },
      dc: 13,
      dcShown: true,
      mode: "normal",
      results: "public",
      outcome: {
        damage: { expression: "3d6", type: "fire" },
        onSuccess: "half",
        condition: null,
      },
    },
  },
} as const satisfies Record<string, { title: string; trap: Trap }>;

/**
 * TRAP §13 `traps-notes`: two hidden DM notes on Trap Hall carrying traps: "Pressure plate" (DEX
 * save DC 15, 2d10 piercing, half, prone) and "Fire jet" (DEX save DC 13, 3d6 fire, half).
 */
export default defineFixture({
  key: "traps-notes",
  kind: "setup",
  requires: ["traps-hall"],
  ownerSpec: "traps",
  steps: [
    step(placeNote, (r) => ({
      sceneId: r.id("traps-hall", "scene"),
      x: 6.5,
      y: 6.5,
      title: TRAPS.plate.title,
      text: "A loose flagstone. DC 15 Perception to spot.",
      icon: "danger" as const,
      trap: TRAPS.plate.trap,
    })),
    step(placeNote, (r) => ({
      sceneId: r.id("traps-hall", "scene"),
      x: 10.5,
      y: 4.5,
      title: TRAPS.jet.title,
      text: "Soot on the walls.",
      icon: "danger" as const,
      trap: TRAPS.jet.trap,
    })),
  ],
});
