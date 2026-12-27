// The stage's own pointer handlers (FR-MAP-71, FR-SCN-06): a press goes to a menu, the active tool or
// the base tools (select, ruler, ping, laser); moves feed what is in progress. Made anew on every
// render, so they read that render's tool, scene and signals. No hooks here.
import { pxToCell } from "@shared/scenes-map/geometry";
import { MAP_SIGNALS, type TokenView } from "@shared/scenes-map/schemas";
import type Konva from "konva";
import type { RefObject } from "react";
import { type Camera, type CameraEvent, wheelZooms, zoomAt } from "./camera";
import type { CanvasContextValue } from "./canvas-context";
import { canvasLayers } from "./canvas-layers";
import type { CanvasNow, Presses } from "./canvas-now";
import { labelHitAt, labelRowItems } from "./label-hit";
import { LaserSender } from "./laser";
import { type LayerMenuContext, layerMenuAt, type MenuPoint } from "./layers";
import { LONG_PRESS_SLOP, type LongPress } from "./long-press";
import type { MarkPerson } from "./mark-colors";
import type { MiddlePan } from "./middle-pan";
import { addPing, addTrailPoints, SELF_KEY } from "./pointers";
import { deferredMove, rightPress } from "./right-press";
import { useLayerToggles } from "./tool-store";
import { pressGoesToTool, type ToolPointer } from "./tools";

const tokenNodeOf = (n: Konva.Node | null) => n?.findAncestor(".map-token", true) ?? null;

export interface StageHandlerInput {
  /** This render's canvas: client, scene, tool, pointer store, token handlers. */
  ctx: CanvasContextValue;
  /** The scene's tokens as held (not the shown cells). */
  tokens: readonly TokenView[];
  self: MarkPerson;
  /** Ping, pull and laser on, and live. */
  signalsLive: boolean;
  sendSignal(name: string, data: unknown): boolean;
  setCam(next: (c: Camera) => Camera): void;
  onCamera(e: CameraEvent): void;
  pan: MiddlePan;
  /** The pending reveal refit (FR-MAP-82). */
  reveal: { gesture(): void };
  longPress: LongPress;
  endPress(): void;
  toolPointerRef: RefObject<(evt: MouseEvent) => ToolPointer | null>;
  onTokenMenu?(t: TokenView, at: { x: number; y: number }): void;
  hasTokenMenu?(t: TokenView): boolean;
  onBoxSelect?(tokenIds: string[]): void;
}

export function stageHandlers(input: StageHandlerInput, now: CanvasNow, presses: Presses) {
  const { ctx, tokens, self, signalsLive, sendSignal, setCam, onCamera, pan, reveal } = input;
  const { longPress, endPress, toolPointerRef, onBoxSelect } = input;
  const { client, scene, tool, pointers } = ctx;
  const { stageRef, liveRef, toolDefRef, drawingRef, spaceRef, gridRef, tokensRef } = now;
  const { toolPress, ruling, press, boxing, laser, rightRef, skipTokenMenu, pressNode } = presses;
  const mapPoint = () => stageRef.current?.getRelativePointerPosition() ?? null;

  /** FR-MAP-89 (1): the token whose label row (not its node) is under the pointer, if any. */
  const labelTokenAt = (): TokenView | null => {
    const stage = stageRef.current;
    const p = stage?.getPointerPosition();
    const id = stage && p ? labelHitAt(labelRowItems(stage), p) : null;
    return (id && tokensRef.current.find((t) => t.id === id)) || null;
  };

  /** FR-MAP-18 / FR-NOTES-29: whether a right press on this token is the token menu's. */
  const tokenHasMenu = (id: string): boolean => {
    if (client === "dm") return true;
    const t = input.onTokenMenu && tokensRef.current.find((x) => x.id === id);
    return t ? (input.hasTokenMenu?.(t) ?? false) : false;
  };

  const onMouseDown = (e: Konva.KonvaEventObject<MouseEvent>) => {
    const p = mapPoint();
    if (!p) return;
    const tokenNode = tokenNodeOf(e.target);
    const onToken = tokenNode !== null;
    if (e.evt.button === 2) {
      // FR-MAP-71: doors' and props' menus never get here (`cancelBubble`).
      rightRef.current = null;
      const isLive = liveRef.current;
      // A drawing tool may take the right press for its own menu (FR-FOG-42).
      const menuTool = !onToken && drawingRef.current && isLive ? toolDefRef.current : null;
      const tp = menuTool?.pointer?.menu ? toolPointerRef.current(e.evt) : null;
      const toolMenu = tp !== null && menuTool?.pointer?.menu?.(tp) === true;
      const menuCtx: LayerMenuContext = { ...ctx, off: useLayerToggles.getState().off };
      const found = isLive && !toolMenu ? layerMenuAt(canvasLayers, p, menuCtx) : null;
      // The token menu goes first, unless the layer's menu asks to go ahead (FR-SCN-58); a
      // player's only on a token with a menu (FR-NOTES-29).
      const menuToken = tokenNode !== null && tokenHasMenu(tokenNode.id());
      const ahead = menuToken && found?.contextMenu?.first?.(menuCtx) === true;
      const hit = menuToken && !ahead ? null : found;
      skipTokenMenu.current = ahead;
      const action = rightPress({
        client,
        live: isLive,
        signalsLive,
        nodeMenu: false,
        onToken: onToken && !ahead,
        toolMenu,
        layerHit: hit !== null,
      });
      if (action.kind === "deferred" && hit?.contextMenu) {
        const screen = { x: e.evt.clientX, y: e.evt.clientY };
        rightRef.current = { screen, p, laser: action.laser, menu: hit.contextMenu, ctx: menuCtx };
      } else if (action.kind === "laser") {
        startLaser([p]);
      }
      return;
    }
    if (e.evt.button !== 0) return;
    const def = toolDefRef.current;
    // FR-MAP-89 (1): a left press on a token's label row is one on the token (no empty click).
    const onTokenRow = onToken || labelTokenAt() !== null;
    if (drawingRef.current) {
      // FR-SCN-06: a drawing tool takes the left press (Space held: the stage pans instead).
      if (!pressGoesToTool(def, { button: 0, space: spaceRef.current, live: liveRef.current })) {
        return;
      }
      toolPress.current = true;
      const tp = toolPointerRef.current(e.evt);
      if (tp) def?.pointer?.down?.(tp);
      return;
    }
    if (spaceRef.current && tool !== "select") return;
    if (tool === "ruler") {
      const cell = pxToCell(gridRef.current, p.x, p.y);
      ruling.current = true;
      pointers.setState({ ruler: { from: cell, to: cell } });
    } else if (tool === "ping") {
      if (!signalsLive) return;
      const data = { sceneId: scene.id, x: p.x, y: p.y };
      const pull = client === "dm" && e.evt.shiftKey;
      sendSignal(pull ? MAP_SIGNALS.pull : MAP_SIGNALS.ping, data);
      addPing(pointers, p.x, p.y, self, performance.now(), true);
    } else {
      press.current = { x: e.evt.clientX, y: e.evt.clientY, onToken: onTokenRow };
      const held = e.evt.ctrlKey || e.evt.metaKey || e.evt.shiftKey;
      if (!onTokenRow && onBoxSelect && held) {
        // Box select instead of pan (FR-MAP-12 / -32); ⌘ as Ctrl, as a token click has it.
        boxing.current = true;
        stageRef.current?.draggable(false);
        pointers.setState({ box: { x0: p.x, y0: p.y, x1: p.x, y1: p.y } });
      }
    }
  };

  /** FR-MAP-24: this client's laser from `points` (a deferred one from its press point). */
  const startLaser = (points: readonly MenuPoint[]) => {
    const sender = new LaserSender(scene.id, (d) => sendSignal(MAP_SIGNALS.laser, d));
    laser.current = sender;
    for (const q of points) sender.push(q.x, q.y);
    const trail = points.map((q): [number, number] => [q.x, q.y]);
    addTrailPoints(pointers, SELF_KEY, self, trail, false, performance.now());
  };

  const onMouseMove = (e: Konva.KonvaEventObject<MouseEvent>) => {
    // A middle pan keeps the map point under the pointer: nothing for the tools (FR-MAP-12).
    if (pan.active) return;
    // FR-MAP-71 (4): a deferred right press dragged ≥ 4 px is the laser (or nothing on a token).
    const right = rightRef.current;
    if (right) {
      const dx = e.evt.clientX - right.screen.x;
      const dy = e.evt.clientY - right.screen.y;
      const step = deferredMove(right.laser && signalsLive, dx, dy);
      if (step !== "menu") rightRef.current = null;
      // Its first point is the press point; this move's point follows below.
      if (step === "laser") startLaser([right.p]);
    }
    if (drawingRef.current && liveRef.current && !spaceRef.current) {
      const tp = toolPointerRef.current(e.evt);
      if (tp) toolDefRef.current?.pointer?.move?.(tp);
    }
    if (!ruling.current && !laser.current) return;
    const p = mapPoint();
    if (!p) return;
    if (ruling.current) {
      const to = pxToCell(gridRef.current, p.x, p.y);
      const r = pointers.getState().ruler;
      if (r && (r.to.col !== to.col || r.to.row !== to.row))
        pointers.setState({ ruler: { ...r, to } });
    }
    if (laser.current) {
      laser.current.push(p.x, p.y);
      addTrailPoints(pointers, SELF_KEY, self, [[p.x, p.y]], false, performance.now());
    }
  };

  /** FR-NOTES-29: a touch press on a token with a menu, Select tool, live: time the hold. */
  const onPointerDown = (e: Konva.KonvaEventObject<PointerEvent>) => {
    if (e.evt.pointerType !== "touch") return;
    // A second finger (pinch) ends any long-press.
    const second = longPress.waiting;
    endPress();
    if (second) return;
    const node = tokenNodeOf(e.target);
    if (!node || !liveRef.current || !input.onTokenMenu || tool !== "select") return;
    if (drawingRef.current || !tokenHasMenu(node.id())) return;
    pressNode.current = node;
    // A drag waits past the slop, so a still finger's wobble doesn't start one.
    node.dragDistance(LONG_PRESS_SLOP);
    longPress.start(node.id(), e.evt.clientX, e.evt.clientY);
  };

  const onContextMenu = (e: Konva.KonvaEventObject<PointerEvent>) => {
    e.evt.preventDefault();
    // FR-SCN-58: this right press went to a layer's menu ahead of the token's.
    const skip = skipTokenMenu.current;
    skipTokenMenu.current = false;
    if (skip) return;
    // macOS: a Ctrl-click is a left press for the tool (a walk's stop, FR-WALK-02), then this event.
    if (drawingRef.current && e.evt.ctrlKey && e.evt.button === 0) return;
    const node = tokenNodeOf(e.target);
    if (!node || !input.onTokenMenu || !liveRef.current || !tokenHasMenu(node.id())) return;
    const t = tokens.find((x) => x.id === node.id());
    if (t) input.onTokenMenu(t, { x: e.evt.clientX, y: e.evt.clientY });
  };

  const onWheel = (e: Konva.KonvaEventObject<WheelEvent>) => {
    // Sideways too: it would otherwise be the browser's back / forward swipe.
    e.evt.preventDefault();
    if (!wheelZooms(e.evt)) return;
    const p = stageRef.current?.getPointerPosition();
    if (!p) return;
    setCam((c) => zoomAt(c, p, e.evt.deltaY));
    // FR-MAP-82: a zoom gesture cancels a pending reveal refit.
    reveal.gesture();
    onCamera("zoom");
  };

  const onDblClick = (e: Konva.KonvaEventObject<MouseEvent>) => {
    // FR-MAP-89 (1): a double-click on a label row is one on its token (FR-MAP-77).
    if (tokenNodeOf(e.target) !== null) return;
    const t = labelTokenAt();
    if (t) ctx.token.dblClick(t);
  };

  return { onWheel, onDblClick, onMouseDown, onMouseMove, onContextMenu, onPointerDown };
}
