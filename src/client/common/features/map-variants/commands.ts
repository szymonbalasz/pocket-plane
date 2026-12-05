// FR-MVAR-10: palette commands "Show map: ‹name›" for the DM's viewed scene. The registry is
// static (ADR-0067), so there is one command per variant slot (≤ 8, FR-MVAR-01); a slot's title
// reads the viewed scene when the palette lists it, and the slot hides without that variant or
// under 2 variants. Each sends `map.showVariant`, as the top-bar Map select does.
import { MAP_INTENTS, MAP_VARIANTS_MAX } from "@shared/scenes-map/schemas";
import { NOT_CONNECTED } from "../play-shell/palette/launch";
import type { PaletteCommand } from "../play-shell/palette/types";
import { switchable, useViewedSceneBridge } from "./logic";

const viewed = () => useViewedSceneBridge.getState().scene;
const variantAt = (i: number) => {
  const s = viewed();
  return switchable(s) ? (s.mapVariants[i] ?? null) : null;
};

function showMapCommand(i: number): PaletteCommand {
  return {
    id: `mvar.show.${i}`,
    get title() {
      return `Show map: ${variantAt(i)?.name ?? ""}`;
    },
    keywords: ["map", "variant", "show"],
    group: "Commands",
    clients: ["dm"],
    when: (ctx) => {
      const v = variantAt(i);
      if (!v) return false;
      if (viewed()?.shownVariantId === v.id) return "Shown now";
      return ctx.live || NOT_CONNECTED;
    },
    run: async (ctx) => {
      const s = viewed();
      const v = variantAt(i);
      if (!s || !v) return;
      await ctx.send(MAP_INTENTS.showVariant, { sceneId: s.id, variantId: v.id });
    },
  };
}

export const MVAR_COMMANDS: readonly PaletteCommand[] = Array.from(
  { length: MAP_VARIANTS_MAX },
  (_, i) => showMapCommand(i),
);
