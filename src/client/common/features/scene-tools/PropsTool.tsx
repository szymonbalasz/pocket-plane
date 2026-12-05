// Props tool (DM, FR-SCN-06, -15–17; SCN §7; PROPX §6.3, §6.5): rail entry, panel ("Choose
// image…", Undo, the Props list) and the prop menu (right-click a prop or ⋯ on its row: Rotate 90°,
// Hide from / Show to players, Hide from / Show to me, Draw over / under tokens, Fit to map / Stop
// covering map, Lock / Unlock, To front / To back, Duplicate, Image…, Delete). Ctrl+Z undoes while
// the tool is active. The asset picker itself is DM code: the DM host opens it when `picking` is set
// (`@dm/features/scene-tools/props-host`).
import type { AssetRecord } from "@shared/assets-pipeline/schemas";
import { propDrawOrder } from "@shared/scene-tools/props";
import type { ScenePropRecord } from "@shared/scene-tools/schemas";
import {
  ArrowDownToLineIcon,
  ArrowUpToLineIcon,
  BoxIcon,
  CopyIcon,
  EyeIcon,
  EyeOffIcon,
  ImageIcon,
  LayersIcon,
  LockIcon,
  Maximize2Icon,
  Minimize2Icon,
  MoreHorizontalIcon,
  RotateCwIcon,
  Trash2Icon,
  Undo2Icon,
  UnlockIcon,
  XIcon,
} from "lucide-react";
import { Fragment, type ReactNode, useEffect, useMemo, useRef } from "react";
import { Button } from "../../components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../../components/ui/menus";
import { ScrollArea } from "../../components/ui/scroll-area";
import { Tip } from "../../components/ui/tip";
import { cn } from "../../lib/utils";
import { useSync } from "../../sync/store";
import { AssetImg } from "../assets-pipeline/AssetImg";
import { toastReject, useLive, useMapIntent } from "../scenes-map/intents";
import type { CanvasToolDef } from "../scenes-map/tools";
import { typingTarget } from "../scenes-map/tools";
import {
  duplicate,
  openPropMenu,
  PROPS_TOOL_ID,
  type PropMenuItem,
  propMenuItems,
  propPointer,
  remove,
  rotateChange,
  selectProp,
  setCovering,
  setHidden,
  updatePropFields,
  usePropTool,
  zChange,
} from "./prop-tool";
import { type Send, undoLast } from "./prop-undo";
import { useUndoDepth } from "./undo-store";

/** Undo for the shown scene; a rejected inverse drops its entry and shows a Toast (FR-SCN-15). */
function useUndo(send: Send) {
  const sceneId = usePropTool((s) => s.sceneId);
  const depth = useUndoDepth(sceneId); // one stack with structure edits (FR-SCN-15)
  const run = () => {
    if (sceneId) undoLast(send, sceneId).catch(toastReject);
  };
  return { depth, run };
}

const MENU_ICONS: Record<PropMenuItem, (p: ScenePropRecord) => ReactNode> = {
  rotate: () => <RotateCwIcon />,
  hide: (p) => (p.hidden ? <EyeIcon /> : <EyeOffIcon />),
  me: (p) => (p.dmHidden ? <EyeIcon /> : <EyeOffIcon />),
  over: () => <LayersIcon />,
  fit: (p) => (p.coversMap ? <Minimize2Icon /> : <Maximize2Icon />),
  lock: (p) => (p.locked ? <UnlockIcon /> : <LockIcon />),
  front: () => <ArrowUpToLineIcon />,
  back: () => <ArrowDownToLineIcon />,
  duplicate: () => <CopyIcon />,
  image: () => <ImageIcon />,
  delete: () => <Trash2Icon />,
};

function PropMenu({ send, live }: { send: Send; live: boolean }) {
  const menu = usePropTool((s) => s.menu);
  const props = usePropTool((s) => s.props);
  const p = props.find((x) => x.id === menu?.propId) ?? null;
  const close = () => usePropTool.setState({ menu: null });
  const run = (fn: (p: ScenePropRecord) => Promise<unknown>) => {
    close();
    if (p) fn(p).catch(toastReject);
  };
  const act = (item: PropMenuItem) => {
    switch (item) {
      case "rotate":
        return run((x) => updatePropFields(send, x, rotateChange(x)));
      case "hide":
        return run((x) => setHidden(send, x, !x.hidden));
      case "me":
        return run((x) => updatePropFields(send, x, { dmHidden: !x.dmHidden }));
      case "over":
        return run((x) => updatePropFields(send, x, { overhead: !x.overhead }));
      case "fit":
        return run((x) => setCovering(send, x, !x.coversMap));
      case "lock":
        return run((x) => updatePropFields(send, x, { locked: !x.locked }));
      case "front":
      case "back":
        return run((x) => updatePropFields(send, x, zChange(props, x, item) ?? {}));
      case "duplicate":
        return run((x) =>
          duplicate(send, x).then((id) => usePropTool.setState({ selectedId: id })),
        );
      case "image":
        close();
        if (p) usePropTool.setState({ picking: { kind: "image", propId: p.id } });
        return;
      case "delete":
        return run((x) => remove(send, x));
    }
  };
  return (
    <DropdownMenu
      open={p !== null && live}
      onOpenChange={(o) => {
        if (!o) close();
      }}
      modal={false}
    >
      <DropdownMenuTrigger asChild>
        <span
          aria-hidden
          className="pointer-events-none fixed size-px"
          style={{ left: menu?.at.x ?? 0, top: menu?.at.y ?? 0 }}
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" data-testid="scn-prop-menu" data-record-id={p?.id}>
        {p &&
          propMenuItems(p, props).map((e) => {
            const row = (
              <DropdownMenuItem
                data-testid={`scn-prop-menu-${e.item}`}
                disabled={e.disabled}
                variant={e.item === "delete" ? "destructive" : undefined}
                onSelect={() => act(e.item)}
              >
                {MENU_ICONS[e.item](p)} {e.label}
              </DropdownMenuItem>
            );
            return (
              <Fragment key={e.item}>
                {e.separatorBefore && <DropdownMenuSeparator />}
                {e.tip ? (
                  <Tip content={e.tip} off>
                    {row}
                  </Tip>
                ) : (
                  row
                )}
              </Fragment>
            );
          })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** FR-PROPX-20: list rows, top of the draw order first; a ScrollArea past this many. */
const LIST_ROWS_MAX = 8;

function EyeButton({
  testId,
  on,
  tips,
  live,
  onClick,
}: {
  testId: string;
  on: boolean;
  tips: [string, string];
  live: boolean;
  onClick: () => void;
}) {
  const tip = on ? tips[0] : tips[1];
  return (
    <Tip content={tip} off={!live}>
      <Button
        type="button"
        size="icon"
        variant="ghost"
        className="size-7"
        aria-label={tip}
        data-testid={testId}
        data-state={on ? "on" : "off"}
        disabled={!live}
        onClick={(e) => {
          e.stopPropagation();
          onClick();
        }}
      >
        {on ? <EyeIcon className="size-3.5" /> : <EyeOffIcon className="size-3.5" />}
      </Button>
    </Tip>
  );
}

function PropRow({
  p,
  send,
  live,
  selected,
  rowRef,
}: {
  p: ScenePropRecord;
  send: Send;
  live: boolean;
  selected: boolean;
  rowRef: (el: HTMLLIElement | null) => void;
}) {
  const name = useSync(
    (s) => (s.store.records.asset?.[p.assetId] as AssetRecord | undefined)?.name ?? "Image",
  );
  const meOff = p.dmHidden === true;
  return (
    <li
      ref={rowRef}
      data-testid="propx-row"
      data-record-id={p.id}
      data-selected={selected || undefined}
      className={cn(
        "flex cursor-pointer items-center gap-1 rounded px-1 py-0.5 hover:bg-muted/60",
        selected && "bg-primary/15 hover:bg-primary/20",
      )}
      onClick={() => selectProp(p.id)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          selectProp(p.id);
        }
      }}
    >
      <div className="flex size-8 shrink-0 items-center justify-center overflow-hidden rounded border bg-muted">
        <AssetImg id={p.assetId} file="thumb" alt={name} className="size-8" />
      </div>
      <div className="min-w-0 flex-1">
        <Tip content={name}>
          <div className={cn("truncate", meOff && "text-muted-foreground")}>{name}</div>
        </Tip>
        <div className="text-xs text-muted-foreground">
          {p.w} × {p.h}
        </div>
      </div>
      {p.overhead && (
        <Tip content="Over tokens">
          <span data-testid="propx-row-over" className="inline-flex text-muted-foreground">
            <LayersIcon className="size-3.5" />
          </span>
        </Tip>
      )}
      <EyeButton
        testId="propx-row-players"
        on={!p.hidden}
        tips={["Players see it", "Hidden from players"]}
        live={live}
        onClick={() => setHidden(send, p, !p.hidden).catch(toastReject)}
      />
      <EyeButton
        testId="propx-row-me"
        on={!meOff}
        tips={["You see it", "Hidden from you"]}
        live={live}
        onClick={() => updatePropFields(send, p, { dmHidden: !meOff }).catch(toastReject)}
      />
      <Tip content="More" off={!live}>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="size-7"
          aria-label="More"
          data-testid="propx-row-more"
          disabled={!live}
          onClick={(e) => {
            e.stopPropagation();
            const r = e.currentTarget.getBoundingClientRect();
            openPropMenu(p.id, { x: r.left, y: r.bottom });
          }}
        >
          <MoreHorizontalIcon className="size-3.5" />
        </Button>
      </Tip>
      <Tip content="Delete" off={!live}>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="size-7"
          aria-label="Delete"
          data-testid="propx-row-delete"
          disabled={!live}
          onClick={(e) => {
            e.stopPropagation();
            remove(send, p).catch(toastReject);
          }}
        >
          <XIcon className="size-3.5" />
        </Button>
      </Tip>
    </li>
  );
}

/** FR-PROPX-20..24: every prop of the shown scene, top of the draw order first. */
export function PropsList({ send, live }: { send: Send; live: boolean }) {
  const props = usePropTool((s) => s.props);
  const selectedId = usePropTool((s) => s.selectedId);
  const rows = useMemo(() => [...props].sort(propDrawOrder).reverse(), [props]);
  const refs = useRef(new Map<string, HTMLLIElement>());
  // FR-PROPX-21: a canvas selection scrolls its row into view.
  useEffect(() => {
    if (selectedId) refs.current.get(selectedId)?.scrollIntoView?.({ block: "nearest" });
  }, [selectedId]);
  if (rows.length === 0) {
    return (
      <p data-testid="propx-empty" className="text-xs text-muted-foreground">
        No props on this scene yet.
      </p>
    );
  }
  const list = (
    <ul data-testid="propx-list" className="flex flex-col gap-0.5">
      {rows.map((p) => (
        <PropRow
          key={p.id}
          p={p}
          send={send}
          live={live}
          selected={p.id === selectedId}
          rowRef={(el) => {
            if (el) refs.current.set(p.id, el);
            else refs.current.delete(p.id);
          }}
        />
      ))}
    </ul>
  );
  return rows.length > LIST_ROWS_MAX ? <ScrollArea className="h-80">{list}</ScrollArea> : list;
}

function PropsPanel() {
  const send = useMapIntent();
  const live = useLive();
  const imageId = usePropTool((s) => s.imageId);
  const image = useSync((s) =>
    imageId ? (s.store.records.asset?.[imageId] as AssetRecord | undefined) : undefined,
  );
  const undo = useUndo(send);
  const undoRef = useRef(undo);
  undoRef.current = undo;
  // FR-SCN-15: Ctrl+Z while the tool is active (not while typing in a field).
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== "z" || e.shiftKey) return;
      if (typingTarget(e.target)) return;
      e.preventDefault();
      undoRef.current.run();
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);
  return (
    <div
      data-testid="scn-tool-props"
      className="flex w-72 flex-col gap-2 rounded-md border bg-background/95 p-2 text-sm shadow-sm backdrop-blur"
    >
      <div className="flex items-center gap-2">
        <div className="flex size-10 shrink-0 items-center justify-center rounded border bg-muted">
          {imageId ? (
            <AssetImg
              id={imageId}
              file="thumb"
              alt={image?.name ?? "Prop image"}
              className="size-9"
            />
          ) : (
            <ImageIcon className="size-4 text-muted-foreground" />
          )}
        </div>
        <span
          data-testid="scn-prop-image-name"
          className="min-w-0 flex-1 truncate text-muted-foreground"
        >
          {imageId ? (image?.name ?? "Image") : "No image"}
        </span>
      </div>
      <Button
        size="sm"
        variant="outline"
        data-testid="scn-prop-image"
        disabled={!live}
        onClick={() => usePropTool.setState({ picking: { kind: "place" } })}
      >
        Choose image…
      </Button>
      <p className="text-xs text-muted-foreground">
        {imageId
          ? "Click a cell to place it. Click a prop to select, drag to move, corners to resize; right-click for more."
          : "Choose an image, then click a cell. Right-click a prop for more."}
      </p>
      <Button
        size="sm"
        variant="ghost"
        data-testid="scn-undo"
        disabled={!live || undo.depth === 0}
        onClick={undo.run}
      >
        <Undo2Icon /> Undo
      </Button>
      <PropsList send={send} live={live} />
      <p className="text-xs text-muted-foreground">
        Right-click a prop on the map, or use ⋯, for more.
      </p>
      <PropMenu send={send} live={live} />
    </div>
  );
}

/** Rail entry (FR-SCN-06): DM only; a drawing tool, so tokens ignore left-press meanwhile. */
export const propsTool: CanvasToolDef = {
  id: PROPS_TOOL_ID,
  label: "Props",
  icon: BoxIcon,
  clients: ["dm"],
  order: 20,
  panel: PropsPanel,
  cursor: "default",
  pointer: propPointer(toastReject),
};
