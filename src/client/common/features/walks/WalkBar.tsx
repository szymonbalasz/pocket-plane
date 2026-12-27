// The DM's walk bar (FR-WALK-10, -11), a shell overlay: one row per walk on the map on screen, over the
// windows, so Pause is always at hand when something happens on the way. It stands where a tool's bar
// does (FR-MAP-60), or right under one that shows.
import { OVERVIEW_ITEM_TYPE, type OverviewItemRecord } from "@shared/overview-scenes/schemas";
import { TOKEN_TYPE, type TokenRecord } from "@shared/scenes-map/schemas";
import { WALK_INTENTS, type WalkRecord } from "@shared/walks/schemas";
import { FootprintsIcon, PauseIcon, PlayIcon, SquareIcon } from "lucide-react";
import { useLayoutEffect, useState, useSyncExternalStore } from "react";
import { Button } from "../../components/ui/button";
import { useSync } from "../../sync/store";
import { useViewport } from "../play-shell/hooks";
import { reportedKeepOuts, subscribeKeepOuts } from "../play-shell/keep-outs";
import { toastReject, useLive, useMapIntent } from "../scenes-map/intents";
import {
  TOOL_BAR_GAP,
  TOOL_BAR_KEEP_OUT,
  toolBarMaxWidth,
  toolBarSpot,
} from "../scenes-map/tool-bar-spot";
import { groupLabel } from "./pick";
import { useWalkSpeed } from "./speed";
import { useWalksShown } from "./use-walk-glides";
import { SpeedSlider } from "./WalkPanel";

function WalkRow({ walk }: { walk: WalkRecord }) {
  const send = useMapIntent();
  const live = useLive();
  const remember = useWalkSpeed((s) => s.set);
  const label = useSync((s) => {
    const names = walk.memberIds.map((id) =>
      walk.kind === "map"
        ? (s.store.records[TOKEN_TYPE]?.[id] as TokenRecord | undefined)?.name
        : (s.store.records[OVERVIEW_ITEM_TYPE]?.[id] as OverviewItemRecord | undefined)?.text,
    );
    return groupLabel(names.map((n) => n ?? ""));
  });
  const paused = walk.state === "paused";
  const act = (name: string, more: object = {}) =>
    void send(name, { walkId: walk.id, ...more }).catch(toastReject);
  return (
    <div
      data-testid="walk-row"
      data-record-id={walk.id}
      data-state={walk.state}
      className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm"
    >
      <FootprintsIcon className="size-4 shrink-0 text-muted-foreground" />
      <span className="max-w-24 truncate" data-testid="walk-row-label">
        {label}
      </span>
      <Button
        size="sm"
        disabled={!live}
        data-testid={paused ? "walk-resume" : "walk-pause"}
        onClick={() => act(paused ? WALK_INTENTS.resume : WALK_INTENTS.pause)}
      >
        {paused ? <PlayIcon className="size-4" /> : <PauseIcon className="size-4" />}{" "}
        {paused ? "Resume" : "Pause"}
      </Button>
      <Button
        size="sm"
        variant="outline"
        disabled={!live}
        data-testid="walk-stop"
        onClick={() => act(WALK_INTENTS.stop)}
      >
        <SquareIcon className="size-4" /> Stop here
      </Button>
      <SpeedSlider
        testId="walk-speed"
        named={false}
        value={walk.speed}
        onCommit={(speed) => {
          remember(speed);
          act(WALK_INTENTS.setSpeed, { speed });
        }}
      />
    </div>
  );
}

export function WalkBar() {
  const walks = useWalksShown((s) => s.walks);
  const some = walks.length > 0;
  const vp = useViewport();
  const tool = useSyncExternalStore(subscribeKeepOuts, reportedKeepOuts, reportedKeepOuts).get(
    TOOL_BAR_KEEP_OUT,
  );
  const [home, setHome] = useState<{ top: number; left: number } | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the rail moves with the viewport.
  useLayoutEffect(() => {
    const rail = some ? document.querySelector('[data-testid="map-tool-rail"]') : null;
    if (rail) setHome(toolBarSpot(rail.getBoundingClientRect()));
  }, [some, vp]);
  if (!some || !home) return null;
  return (
    <div
      data-testid="walk-bar"
      style={{
        left: home.left,
        top: tool ? tool.y + tool.h + TOOL_BAR_GAP : home.top,
        maxWidth: toolBarMaxWidth("dm", home, vp),
      }}
      className="pointer-events-auto absolute flex max-h-40 flex-col gap-2 overflow-y-auto rounded-md border bg-background/95 px-3 py-2 shadow-md"
    >
      {walks.map((w) => (
        <WalkRow key={w.id} walk={w} />
      ))}
    </div>
  );
}
