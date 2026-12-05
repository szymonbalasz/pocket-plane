// FR-MVAR-29 (as built, integrator ruling): the four player switches live in a "Players see"
// section of the Map tool popover (DM tool rail; `MAP_TOOL_SECTIONS` entry `players-see`), not in
// the top bar (no room at 1280). For the viewed scene the Map tool passes: the label ("Players
// see: all" / "Players see: 2 / 4") and four Switches (Fog, Tokens, Props, Structure); each change
// sends one `map.setPlayerSwitches`, disabled while not live. `playersSeeMark` marks the Map rail
// button (dot + Tooltip) while any switch is off. Nothing on the player client.
import {
  MAP_INTENTS,
  PLAYER_SWITCHES,
  type PlayerSwitch,
  type SceneRecord,
} from "@shared/scenes-map/schemas";
import { Switch } from "../../components/ui/menus";
import { Label } from "../../components/ui/primitives";
import { toastReject, useMapIntent } from "../scenes-map/intents";
import { anyOff, playersSeeLabel, SWITCH_LABELS, switchInput, switchOn } from "./player-switches";

type SetSwitch = (sceneId: string, k: PlayerSwitch, on: boolean) => void;

/** The Map rail button's mark: the label while any switch is off, else none. */
export const playersSeeMark = (scene: SceneRecord): string | null =>
  anyOff(scene) ? playersSeeLabel(scene) : null;

/** The section (the Map tool gives the viewed scene and the connection state). */
export function PlayersSeeSection({ scene, live }: { scene: SceneRecord; live: boolean }) {
  const send = useMapIntent();
  return (
    <PlayersSeeSwitches
      scene={scene}
      live={live}
      onSet={(sceneId, k, on) =>
        send(MAP_INTENTS.setPlayerSwitches, switchInput(sceneId, k, on)).catch(toastReject)
      }
    />
  );
}

/** The section's body (static-render tests): label + Switches (`data-state` checked / unchecked). */
export function PlayersSeeSwitches({
  scene,
  live,
  onSet,
}: {
  scene: SceneRecord;
  live: boolean;
  onSet: SetSwitch;
}) {
  const label = playersSeeLabel(scene);
  return (
    <fieldset
      data-testid="mvar-switches"
      data-label={label}
      data-off={anyOff(scene) ? "true" : "false"}
      className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0"
    >
      <legend className="mb-2 p-0 text-sm font-medium">{label}</legend>
      {PLAYER_SWITCHES.map((k) => {
        const id = `mvar-switch-${k}`;
        return (
          <div key={k} className="flex items-center justify-between gap-2">
            <Label htmlFor={id} className="text-xs">
              {SWITCH_LABELS[k]}
            </Label>
            <Switch
              id={id}
              data-testid="mvar-switch"
              data-value={k}
              checked={switchOn(scene, k)}
              disabled={!live}
              onCheckedChange={(v) => onSet(scene.id, k, v)}
            />
          </div>
        );
      })}
      <p className="text-xs text-muted-foreground">
        Off hides that category from every player. Your view never changes.
      </p>
    </fieldset>
  );
}
