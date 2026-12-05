// FR-MVAR-29: the DM top bar's "Players see" button for the viewed scene, beside View as and the
// Map select. 40 px like its neighbours (the bar's items have fixed widths; a wider one pushes
// launcher buttons into the overflow at 1280): an eye icon with the short count ("all" / "2/4"),
// the full label ("Players see: 2 / 4") as its name and Tooltip; tinted `accent.primary` while a
// switch is off. It opens four Switches (Fog, Tokens, Props, Structure); each change sends one
// `map.setPlayerSwitches`. Nothing on the player client; nothing while an overview is viewed.
import {
  MAP_INTENTS,
  PLAYER_SWITCHES,
  type PlayerSwitch,
  type SceneRecord,
} from "@shared/scenes-map/schemas";
import { EyeIcon, EyeOffIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "../../components/ui/button";
import { Popover, PopoverContent, PopoverTrigger, Switch } from "../../components/ui/menus";
import { Tooltip } from "../../components/ui/overlays";
import { Label } from "../../components/ui/primitives";
import { cn } from "../../lib/utils";
import { toastReject, useLive, useMapIntent } from "../scenes-map/intents";
import { useViewedSceneBridge } from "./logic";
import {
  anyOff,
  playersSeeLabel,
  playersSeeShort,
  SWITCH_LABELS,
  switchInput,
  switchOn,
} from "./player-switches";

/** The top-bar item's width, px (FR-SHELL-112 (3): fixed). */
export const PLAYERS_SEE_TOP_W = 40;

export function PlayersSeeTopBarItem() {
  const scene = useViewedSceneBridge((s) => s.scene);
  const live = useLive();
  const send = useMapIntent();
  return (
    <PlayersSeeView
      scene={scene}
      live={live}
      onSet={(sceneId, k, on) =>
        send(MAP_INTENTS.setPlayerSwitches, switchInput(sceneId, k, on)).catch(toastReject)
      }
    />
  );
}

type SetSwitch = (sceneId: string, k: PlayerSwitch, on: boolean) => void;

/** The button and its Switches (exported for the static-render tests). */
export function PlayersSeeView({
  scene,
  live,
  onSet,
}: {
  scene: SceneRecord | null;
  live: boolean;
  onSet: SetSwitch;
}) {
  const [open, setOpen] = useState(false);
  if (!scene) return null;
  const off = anyOff(scene);
  const label = playersSeeLabel(scene);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip content={label}>
        <PopoverTrigger asChild>
          <Button
            size="icon"
            variant="ghost"
            aria-label={label}
            data-testid="mvar-switches"
            data-label={label}
            data-off={off ? "true" : "false"}
            className={cn(
              "relative h-8 w-10 flex-col gap-0 text-[10px] leading-none",
              open && "bg-accent",
              off && "text-primary",
            )}
          >
            {off ? <EyeOffIcon className="size-4" /> : <EyeIcon className="size-4" />}
            <span aria-hidden>{playersSeeShort(scene)}</span>
          </Button>
        </PopoverTrigger>
      </Tooltip>
      <PopoverContent align="end" className="flex w-56 flex-col gap-2">
        <PlayersSeeSwitches scene={scene} live={live} onSet={onSet} />
      </PopoverContent>
    </Popover>
  );
}

/** The popover's body: the label and the four Switches (`data-state` = checked / unchecked). */
export function PlayersSeeSwitches({
  scene,
  live,
  onSet,
}: {
  scene: SceneRecord;
  live: boolean;
  onSet: SetSwitch;
}) {
  return (
    <>
      <p className="text-sm font-medium">{playersSeeLabel(scene)}</p>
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
    </>
  );
}
