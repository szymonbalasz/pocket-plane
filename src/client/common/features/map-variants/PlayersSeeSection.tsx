// FR-MVAR-29 (as built, integrator ruling): the four player switches live in a "Players see"
// section of the Map tool popover (DM tool rail), not in the top bar (no room at 1280). The
// section is for the viewed scene (the map-variants bridge): the label ("Players see: all" /
// "Players see: 2 / 4") and four Switches (Fog, Tokens, Props, Structure); each change sends one
// `map.setPlayerSwitches`, disabled while not live. `usePlayersSeeOff` drives the rail button's
// tint while any switch is off. Nothing on the player client; nothing while an overview is viewed.
import {
  MAP_INTENTS,
  PLAYER_SWITCHES,
  type PlayerSwitch,
  type SceneRecord,
} from "@shared/scenes-map/schemas";
import { Switch } from "../../components/ui/menus";
import { Label } from "../../components/ui/primitives";
import { toastReject, useLive, useMapIntent } from "../scenes-map/intents";
import { useViewedSceneBridge } from "./logic";
import { anyOff, playersSeeLabel, SWITCH_LABELS, switchInput, switchOn } from "./player-switches";

type SetSwitch = (sceneId: string, k: PlayerSwitch, on: boolean) => void;

/** True while the viewed scene has a player switch off (the Map rail button's tint / badge). */
export function usePlayersSeeOff(): boolean {
  return useViewedSceneBridge((s) => (s.scene ? anyOff(s.scene) : false));
}

/** The section, wired to the viewed scene, the connection and the intent sender. */
export function PlayersSeeSection() {
  const scene = useViewedSceneBridge((s) => s.scene);
  const live = useLive();
  const send = useMapIntent();
  if (!scene) return null;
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
    <section
      data-testid="mvar-switches"
      data-label={label}
      data-off={anyOff(scene) ? "true" : "false"}
      aria-label={label}
      className="flex flex-col gap-2"
    >
      <p className="text-sm font-medium">{label}</p>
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
    </section>
  );
}
