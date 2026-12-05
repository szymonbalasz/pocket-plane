// Player switches (map-variants §6.2, ADR-0082): the DM intent `map.setPlayerSwitches`. No record
// type of its own: the switches ride the DM scene record, the copies ride each record server-side
// (`switches.ts`), and the visibility line sits in scenes-map's `visibility-hooks.ts`.
import type { Feature } from "../../services";
import { setPlayerSwitches } from "./switches-command";

export const playerSwitches: Feature = {
  name: "player-switches",
  register(r) {
    r.command(setPlayerSwitches, { intent: true });
  },
};
