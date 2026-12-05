// FR-MVAR-29: palette commands "Players: show / hide ‹category›" for the DM's viewed scene, one per
// switch (the registry is static, ADR-0067: a command's title reads the viewed scene when the
// palette lists it). Each sends `map.setPlayerSwitches`, as the top-bar Switches do.
import { MAP_INTENTS, PLAYER_SWITCHES, type PlayerSwitch } from "@shared/scenes-map/schemas";
import { NOT_CONNECTED } from "../play-shell/palette/launch";
import type { PaletteCommand } from "../play-shell/palette/types";
import { useViewedSceneBridge } from "./logic";
import { SWITCH_LABELS, switchInput, switchOn } from "./player-switches";

const viewed = () => useViewedSceneBridge.getState().scene;

function switchCommand(k: PlayerSwitch): PaletteCommand {
  const name = SWITCH_LABELS[k].toLowerCase();
  return {
    id: `mvar.players.${k}`,
    get title() {
      const s = viewed();
      return `Players: ${s && !switchOn(s, k) ? "show" : "hide"} ${name}`;
    },
    keywords: ["players", "see", "switch", "show", "hide", name],
    group: "Commands",
    clients: ["dm"],
    when: (ctx) => (viewed() ? ctx.live || NOT_CONNECTED : false),
    run: async (ctx) => {
      const s = viewed();
      if (!s) return;
      await ctx.send(MAP_INTENTS.setPlayerSwitches, switchInput(s.id, k, !switchOn(s, k)));
    },
  };
}

export const PLAYER_SWITCH_COMMANDS: readonly PaletteCommand[] = PLAYER_SWITCHES.map(switchCommand);
