// The pins (FR-MAPN-17–20), shared by the battle map's `mapn-notes` layer and the overview canvas.
// Each pin is a Konva Group named `mapn-pin` (id = note id; attrs `hidden`, `icon`, `by`, `color`):
// a 28 px icon in the author's colour, its tip at the note's point, the same size at any zoom; the
// title beside it (cut at 24); a picture badge; hidden styling for the DM. Hover 300 ms → peek;
// click / tap → card; Select tool drag → `mapn.move` (who may edit); long-press on touch → menu.
// A left press is the pin's only with Select or Note on, so other tools still draw over a pin.
import { contrastRatio } from "@shared/campaign-management/colors";
import { MAPN_INTENTS, type MapNoteRecord } from "@shared/map-notes/schemas";
import type Konva from "konva";
import { useEffect, useMemo, useRef } from "react";
import { Group, Path, Rect, Text } from "react-konva";
import { toast } from "sonner";
import { ROLE_ACCENT_FALLBACK, useColorOf } from "../campaign-management/colors";
import { useMapIntent } from "../scenes-map/intents";
import { LongPress } from "../scenes-map/long-press";
import { byAttr, casingOf } from "../scenes-map/mark-colors";
import { isClick } from "../scenes-map/selection-logic";
import type { CanvasColors } from "../scenes-map/theme";
import { HIDDEN_GLYPH, ICON_GLYPHS, ICON_GRID, IMAGE_GLYPH, PIN_BODY, TRAP_GLYPH } from "./icons";
import {
  canEdit,
  cutTitle,
  HEAD_Y,
  type NoteSpace,
  type NotesClient,
  PILL_H,
  PILL_PAD,
  PIN_FONT_FAMILY,
  PIN_FONT_PX,
  PIN_SCALE,
  pinParts,
} from "./logic";
import { measureTitle } from "./measure";
import { toastNoteReject } from "./send";
import {
  hidePeek,
  hidePeekSoon,
  openCard,
  openMenu,
  sceneShown,
  showPeek,
  useMapNotesUi,
} from "./store";

/** FR-MAPN-15, -19: a pin's hover shows the peek after this long. */
export const PEEK_DELAY_MS = 300;
/** FR-MAPN-17: hidden styling, as hidden overview items (`HIDDEN_OPACITY`). */
const HIDDEN_OPACITY = 0.45;

export interface NotePinsProps {
  client: NotesClient;
  sceneId: string;
  notes: readonly MapNoteRecord[];
  space: NoteSpace;
  /** Screen px per map px. */
  scale: number;
  colors: CanvasColors;
  live: boolean;
  myPlayerId: string | null;
  /** A left press / click is the pin's (Select or Note tool on). */
  takesLeft: boolean;
  /** FR-MAPN-06: the Select tool is on (pins its client may edit drag). */
  selectTool: boolean;
  /**
   * The pin opens its own right-click menu (overview); false: the canvas's layer menu does
   * (battle map, FR-MAPN-20 `first`).
   */
  ownRightClick: boolean;
}

const glyphOn = (color: string) =>
  contrastRatio(color, "#ffffff") >= contrastRatio(color, "#000000") ? "#ffffff" : "#000000";

function PinNode({
  n,
  p,
  timer,
  longPress,
  color,
}: {
  n: MapNoteRecord;
  p: NotePinsProps;
  /** FR-MAPN-04: the author's colour (`player.color`, or the DM's). */
  color: string;
  timer: React.RefObject<{ id: string; h: ReturnType<typeof setTimeout> } | null>;
  longPress: LongPress;
}) {
  const send = useMapIntent();
  const right = useRef<{ x: number; y: number } | null>(null);
  const person =
    n.authorPlayerId === null
      ? { role: "dm" as const }
      : { role: "player" as const, playerId: n.authorPlayerId };
  const casing = casingOf(color);
  const glyph = glyphOn(color);
  const tip = p.space.toPx(n.x, n.y);
  const title = cutTitle(n.title);
  const titleW = measureTitle(title);
  const { icon, pill } = pinParts(titleW);
  const editable = canEdit(n, p.client, p.myPlayerId);
  const draggable = p.selectTool && p.live && editable;
  const hiddenLook = p.client === "dm" && n.hidden;
  const k = 1 / p.scale;
  const glyphPx = 12;
  const g = glyphPx / ICON_GRID;

  const cancelPeek = () => {
    if (timer.current) clearTimeout(timer.current.h);
    timer.current = null;
    hidePeek(n.id);
  };
  const setCursor = (e: Konva.KonvaEventObject<Event>, c: string) => {
    const el = e.target.getStage()?.container();
    if (el) el.style.cursor = c;
  };

  return (
    <Group
      name="mapn-pin"
      id={n.id}
      hidden={n.hidden}
      icon={n.icon}
      trap={p.client === "dm" && n.trap ? "true" : undefined}
      by={byAttr(person)}
      color={color}
      x={tip.x}
      y={tip.y}
      scaleX={k}
      scaleY={k}
      draggable={draggable}
      onMouseEnter={(e) => {
        if (p.takesLeft) setCursor(e, draggable ? "grab" : "pointer");
        if (timer.current) clearTimeout(timer.current.h);
        const at = { x: e.evt.clientX, y: e.evt.clientY };
        timer.current = {
          id: n.id,
          h: setTimeout(() => {
            timer.current = null;
            const ui = useMapNotesUi.getState();
            if (ui.card?.noteId === n.id || ui.menu) return;
            showPeek(n.id, at);
          }, PEEK_DELAY_MS),
        };
      }}
      onMouseLeave={(e) => {
        setCursor(e, "");
        // A pending show is dropped; an open peek waits a moment for the pointer to reach it.
        if (timer.current) clearTimeout(timer.current.h);
        timer.current = null;
        hidePeekSoon(n.id);
      }}
      onMouseDown={(e) => {
        if (e.evt.button === 0 && p.takesLeft) e.cancelBubble = true;
        // Overview: the pin's own menu (no layer menus there), ahead of the tool's.
        if (e.evt.button === 2 && p.ownRightClick) {
          e.cancelBubble = true;
          right.current = { x: e.evt.clientX, y: e.evt.clientY };
        }
      }}
      onMouseUp={(e) => {
        const r = right.current;
        right.current = null;
        if (e.evt.button !== 2 || !r || !p.live) return;
        if (isClick(e.evt.clientX - r.x, e.evt.clientY - r.y)) {
          cancelPeek();
          openMenu(n.id, { x: e.evt.clientX, y: e.evt.clientY });
        }
      }}
      onClick={(e) => {
        if (e.evt.button !== 0 || !p.takesLeft) return;
        cancelPeek();
        openCard(n.id, p.sceneId, { x: e.evt.clientX, y: e.evt.clientY });
      }}
      onTap={(e) => {
        // The release of a long-press: its menu is open (`fired` may already be cleared, as
        // Konva's tap comes after pointerup).
        if (longPress.fired || useMapNotesUi.getState().menu?.noteId === n.id) return;
        const t = (e.evt as TouchEvent).changedTouches?.[0];
        const at = t ? { x: t.clientX, y: t.clientY } : { x: 0, y: 0 };
        openCard(n.id, p.sceneId, at);
      }}
      onPointerDown={(e) => {
        if (e.evt.pointerType !== "touch" || !p.live) return;
        longPress.start(n.id, e.evt.clientX, e.evt.clientY);
      }}
      onPointerMove={(e) => {
        if (e.evt.pointerType === "touch") longPress.move(e.evt.clientX, e.evt.clientY);
      }}
      onPointerUp={(e) => {
        if (e.evt.pointerType === "touch") queueMicrotask(() => longPress.end());
      }}
      onDragStart={(e) => {
        cancelPeek();
        longPress.cancel();
        setCursor(e, "grabbing");
      }}
      onDragEnd={(e) => {
        setCursor(e, "");
        const node = e.target as Konva.Node;
        const back = () => {
          node.position(tip);
          node.getLayer()?.batchDraw();
        };
        const to = p.space.fromPx(node.x(), node.y());
        if (!to || !p.live) return back();
        if (to.x === n.x && to.y === n.y) return back();
        node.position(p.space.toPx(to.x, to.y));
        send(MAPN_INTENTS.move, { noteId: n.id, x: to.x, y: to.y }).catch((err: unknown) => {
          back();
          toastNoteReject(err);
        });
      }}
    >
      {/* The hit area: the whole icon box (FR-MAPN-20 measures the same box). */}
      <Rect x={icon.x} y={icon.y} width={icon.w} height={icon.h} fill="transparent" />
      <Group opacity={hiddenLook ? HIDDEN_OPACITY : 1} listening={false}>
        <Path
          name="mapn-pin-body"
          data={PIN_BODY}
          x={-12 * PIN_SCALE}
          y={-22 * PIN_SCALE}
          scaleX={PIN_SCALE}
          scaleY={PIN_SCALE}
          fill={color}
          stroke={casing}
          strokeWidth={1.5 / PIN_SCALE}
          dash={hiddenLook ? [3 / PIN_SCALE, 2 / PIN_SCALE] : undefined}
        />
        <Path
          name="mapn-pin-glyph"
          data={ICON_GLYPHS[n.icon]}
          x={-glyphPx / 2}
          y={HEAD_Y - glyphPx / 2}
          scaleX={g}
          scaleY={g}
          stroke={glyph}
          strokeWidth={2.5}
          lineCap="round"
          lineJoin="round"
          fill={n.icon === "pin" ? glyph : undefined}
        />
      </Group>
      {n.imageAssetIds.length > 0 && (
        <Group name="mapn-pin-badge" x={icon.x + icon.w - 6} y={icon.y - 2} listening={false}>
          <Rect
            width={14}
            height={14}
            cornerRadius={4}
            fill={p.colors.background}
            stroke={p.colors.border}
            strokeWidth={1}
          />
          <Path
            data={IMAGE_GLYPH}
            x={2.5}
            y={2.5}
            scaleX={9 / ICON_GRID}
            scaleY={9 / ICON_GRID}
            stroke={p.colors.foreground}
            strokeWidth={2.4}
            lineCap="round"
            lineJoin="round"
          />
        </Group>
      )}
      {hiddenLook && (
        <Group name="mapn-pin-hidden" x={icon.x - 8} y={icon.y - 2} listening={false}>
          <Rect
            width={14}
            height={14}
            cornerRadius={7}
            fill={p.colors.background}
            stroke={p.colors.hidden}
            strokeWidth={1}
          />
          <Path
            data={HIDDEN_GLYPH}
            x={2.5}
            y={2.5}
            scaleX={9 / ICON_GRID}
            scaleY={9 / ICON_GRID}
            stroke={p.colors.hidden}
            strokeWidth={2.4}
            lineCap="round"
            lineJoin="round"
          />
        </Group>
      )}
      {/* FR-TRAP-14: the DM's trap badge, bottom left (players' records carry no `trap`). */}
      {p.client === "dm" && n.trap && (
        <Group
          name="trap-pin-badge"
          id={`trap-${n.id}`}
          x={icon.x - 8}
          y={icon.y + icon.h - 14}
          listening={false}
        >
          <Rect
            width={14}
            height={14}
            cornerRadius={4}
            fill={p.colors.background}
            stroke={p.colors.border}
            strokeWidth={1}
          />
          <Path
            data={TRAP_GLYPH}
            x={2.5}
            y={2.5}
            scaleX={9 / ICON_GRID}
            scaleY={9 / ICON_GRID}
            stroke={p.colors.foreground}
            strokeWidth={2.4}
            lineCap="round"
            lineJoin="round"
          />
        </Group>
      )}
      <Group name="mapn-pin-title" text={n.title} opacity={hiddenLook ? 0.8 : 1}>
        <Rect
          x={pill.x}
          y={pill.y}
          width={pill.w}
          height={pill.h}
          cornerRadius={PILL_H / 2}
          fill={p.colors.background}
          opacity={0.88}
          stroke={hiddenLook ? p.colors.hidden : p.colors.border}
          strokeWidth={1}
          dash={hiddenLook ? [3, 2] : undefined}
        />
        <Text
          x={pill.x + PILL_PAD}
          y={pill.y + (PILL_H - PIN_FONT_PX) / 2 + 0.5}
          text={title}
          fontSize={PIN_FONT_PX}
          fontFamily={PIN_FONT_FAMILY}
          fill={p.colors.foreground}
          listening={false}
        />
      </Group>
    </Group>
  );
}

/** Every drawn note's pin; publishes the shown scene (MAPN §11 scene switch). */
export function NotePins(p: NotePinsProps) {
  // Re-colours on a `player` / `campaign` change only (not on every record change).
  const colorOf = useColorOf();
  const timer = useRef<{ id: string; h: ReturnType<typeof setTimeout> } | null>(null);
  const longPress = useMemo(
    () =>
      new LongPress((at) => {
        if (timer.current) clearTimeout(timer.current.h);
        openMenu(at.tokenId, { x: at.x, y: at.y });
      }),
    [],
  );
  useEffect(() => {
    if (sceneShown(p.sceneId).dropped) toast("Map note not placed: the map changed");
  }, [p.sceneId]);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current.h);
      longPress.cancel();
      hidePeek();
    },
    [longPress],
  );
  useEffect(() => {
    if (!p.live) longPress.cancel();
  }, [p.live, longPress]);
  return (
    <Group name="mapn-pins">
      {p.notes.map((n) => (
        <PinNode
          key={n.id}
          n={n}
          p={p}
          timer={timer}
          longPress={longPress}
          color={
            colorOf(
              n.authorPlayerId === null
                ? { role: "dm" }
                : { role: "player", playerId: n.authorPlayerId },
            ) ?? ROLE_ACCENT_FALLBACK[n.authorPlayerId === null ? "dm" : "player"]
          }
        />
      ))}
    </Group>
  );
}
