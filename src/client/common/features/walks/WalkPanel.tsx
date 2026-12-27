// The pick's bar beside the rail (FR-WALK-01–03) and the speed slider it shares with the walk bar.
import { WALK_SPEED } from "@shared/walks/schemas";
import { useEffect, useState } from "react";
import { Button } from "../../components/ui/button";
import { Slider } from "../../components/ui/menus";
import { useBaseKeyDown } from "../play-shell/hooks";
import { useMapIntent } from "../scenes-map/intents";
import { goPick, undoStop, useWalkPick } from "./pick";
import { speedLabel, useWalkSpeed } from "./speed";

export function SpeedSlider({
  value,
  onCommit,
  testId,
  named = true,
}: {
  value: number;
  onCommit(speed: number): void;
  testId: string;
  /** False in the tight walk bar: the slider's own name and "1×" say it. */
  named?: boolean;
}) {
  const [at, setAt] = useState(value);
  useEffect(() => setAt(value), [value]);
  return (
    <div className="flex items-center gap-2 text-xs" data-testid={testId} data-speed={value}>
      {named && <span className="text-muted-foreground">Speed</span>}
      <Slider
        className={named ? "w-20" : "w-16"}
        aria-label="Walking speed"
        min={WALK_SPEED.min}
        max={WALK_SPEED.max}
        step={WALK_SPEED.step}
        value={[at]}
        onValueChange={([v]) => v !== undefined && setAt(v)}
        onValueCommit={([v]) => v !== undefined && onCommit(v)}
      />
      <span className="w-9 tabular-nums">{speedLabel(at)}</span>
    </div>
  );
}

/** `done` leaves the tool, with or without a walk. */
export function WalkPanel({ done }: { done(): void }) {
  const { sceneId, label, stops } = useWalkPick();
  const { speed, set } = useWalkSpeed();
  const send = useMapIntent();
  const go = () => {
    if (goPick(send)) done();
  };
  useBaseKeyDown((e) => {
    if (e.key === "Enter") go();
    else if (e.key === "Backspace") undoStop();
  });
  if (sceneId === null) return null;
  return (
    <div data-testid="walk-pick-panel" className="flex items-center gap-3 px-2 text-sm">
      <span className="flex min-w-0 flex-col">
        <span className="max-w-48 truncate">Walk {label}: click where to</span>
        <span className="text-muted-foreground text-xs">Ctrl or Shift: a stop on the way</span>
      </span>
      <SpeedSlider testId="walk-pick-speed" value={speed} onCommit={set} />
      <Button size="sm" data-testid="walk-pick-go" disabled={stops.length === 0} onClick={go}>
        Go
      </Button>
      <Button size="sm" variant="ghost" data-testid="walk-pick-cancel" onClick={done}>
        Cancel
      </Button>
    </div>
  );
}
