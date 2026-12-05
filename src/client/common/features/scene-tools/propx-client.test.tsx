// Prop tools client (PROPX §13 unit, client): the Props list (rows, order, eyes, over mark, empty
// text, selection), the Props tool's press rules (Me-off not hit, press on the selected prop wins,
// covering props stay put), undo of the new fields, the menu items, and the two props layers
// (over-token props in `scn-props-over`, Me-off drawing, covering frame). react-konva nodes render
// to markup under bun, so the layers are static renders over a fake store.
import { afterEach, describe, expect, test } from "bun:test";
import { emptyStore } from "@shared/protocol/store";
import {
  SCN_INTENTS as S,
  SCENE_PROP_TYPE,
  type ScenePropRecord,
} from "@shared/scene-tools/schemas";
import type { SceneView } from "@shared/scenes-map/schemas";
import { SyncContext, type SyncState } from "@ui/sync/store";
import { renderToStaticMarkup } from "react-dom/server";
import { createStore } from "zustand";
import { stubImageForFile } from "../assets-pipeline/picker-test-kit";
import { CanvasContext, type CanvasContextValue } from "../scenes-map/canvas-context";
import { canvasLayers } from "../scenes-map/canvas-layers";
import type { CanvasColors } from "../scenes-map/theme";
import { useLayerToggles } from "../scenes-map/tool-store";
import type { ToolPointer } from "../scenes-map/tools";
import { ScnPropsLayer, ScnPropsOverLayer } from "./layers/PropsLayer";
import { PropsList } from "./PropsTool";
import { meShows } from "./prop-draw";
import {
  PROPS_TOOL_ID,
  propMenuItems,
  propPointer,
  publishProps,
  remove,
  selectProp,
  setCovering,
  setHidden,
  updatePropFields,
  usePropTool,
} from "./prop-tool";
import { propUndo, undoLast } from "./prop-undo";
import { scnUndo } from "./undo-store";

const GRID = { gridCellSize: 70, gridOffsetX: 0, gridOffsetY: 0 };
const SCENE = {
  id: "s1",
  ...GRID,
  mapWidth: 1400,
  mapHeight: 980,
} as unknown as SceneView;

const prop = (id: string, f: Partial<ScenePropRecord> = {}): ScenePropRecord => ({
  id,
  campaignId: "c",
  sceneId: "s1",
  seq: 1,
  assetId: `a-${id}`,
  col: 5,
  row: 3,
  w: 1,
  h: 1,
  rotation: 0,
  z: 0,
  hidden: false,
  locked: false,
  ...f,
});

const canopy = prop("canopy", {
  col: 0,
  row: 0,
  w: 20,
  h: 14,
  seq: 3,
  coversMap: true,
  overhead: true,
});
const chest = prop("chest", { col: 4, row: 4, seq: 2 });
const barrel = prop("barrel", { col: 8, row: 8, seq: 1 });

function fakeSend() {
  const calls: { name: string; input: Record<string, unknown> }[] = [];
  const send = async (name: string, input: unknown) => {
    calls.push({ name, input: input as Record<string, unknown> });
    if (name === S.placeProp) return { propId: "new-1" };
    return undefined;
  };
  return { send, calls };
}

function pointer(cell: { col: number; row: number }, send: ToolPointer["intent"]): ToolPointer {
  const x = (cell.col + 0.5) * 70;
  const y = (cell.row + 0.5) * 70;
  return {
    x,
    y,
    cell,
    vertex: { x: Math.round(x / 70), y: Math.round(y / 70) },
    screen: { x, y },
    button: 0,
    ctrl: false,
    shift: false,
    alt: false,
    clicks: 1,
    client: "dm",
    scene: SCENE,
    grid: GRID,
    intent: send,
    signal: () => {},
  };
}

stubImageForFile();

const flush = () => new Promise((r) => setTimeout(r, 0));

afterEach(() => {
  scnUndo.setState({ stacks: {}, busy: false });
  publishProps(null, []);
  usePropTool.setState({ imageId: null, picking: null });
});

describe("FR-PROPX-13 / -22 Props tool presses", () => {
  test("FR-PROPX-13 a Me-off prop is not hit; selected from the list it can still be dragged", async () => {
    const { send, calls } = fakeSend();
    const meOff = prop("m", { col: 2, row: 2, dmHidden: true });
    publishProps("s1", [meOff, chest], [chest]);
    const ptr = propPointer(() => {});
    ptr.down(pointer({ col: 2, row: 2 }, send));
    expect(usePropTool.getState().selectedId).toBeNull();
    selectProp("m");
    ptr.down(pointer({ col: 2, row: 2 }, send));
    expect(usePropTool.getState().gesture).toMatchObject({ kind: "move", propId: "m" });
    ptr.move(pointer({ col: 4, row: 2 }, send));
    ptr.up(pointer({ col: 4, row: 2 }, send));
    await flush();
    expect(calls).toEqual([{ name: S.updateProp, input: { propId: "m", col: 4 } }]);
  });

  test("FR-PROPX-22 press inside the selected chest under a rug drags the chest", async () => {
    const { send, calls } = fakeSend();
    // A big rug (not covering) drawn over the chest.
    const rug = prop("rug", { col: 2, row: 2, w: 6, h: 6, seq: 4 });
    const all = [barrel, chest, rug];
    publishProps("s1", all, all);
    const ptr = propPointer(() => {});
    // Without a selection the topmost hit (the rug) is picked.
    ptr.down(pointer({ col: 4, row: 4 }, send));
    expect(usePropTool.getState()).toMatchObject({ selectedId: "rug" });
    ptr.up(pointer({ col: 4, row: 4 }, send));
    // Picked from the list, the chest wins inside its footprint.
    selectProp("chest");
    ptr.down(pointer({ col: 4, row: 4 }, send));
    expect(usePropTool.getState().gesture).toMatchObject({ kind: "move", propId: "chest" });
    ptr.move(pointer({ col: 9, row: 4 }, send));
    ptr.up(pointer({ col: 9, row: 4 }, send));
    await flush();
    expect(calls).toEqual([{ name: S.updateProp, input: { propId: "chest", col: 9 } }]);
    // Outside the chest: the topmost hit again.
    ptr.down(pointer({ col: 3, row: 3 }, send));
    expect(usePropTool.getState().selectedId).toBe("rug");
  });

  test("FR-PROPX-03 a covering prop: no handles, no drag; a press passes through it", async () => {
    const { send, calls } = fakeSend();
    publishProps("s1", [chest, canopy], [chest, canopy]);
    selectProp("canopy");
    const ptr = propPointer(() => {});
    // Its corner (0, 0) is not a handle; the press doesn't select or drag it.
    ptr.down({ ...pointer({ col: 0, row: 0 }, send), x: 1, y: 1 });
    expect(usePropTool.getState()).toMatchObject({ selectedId: null, gesture: null });
    // The chest under it is picked directly.
    ptr.down(pointer({ col: 4, row: 4 }, send));
    expect(usePropTool.getState().gesture).toMatchObject({ kind: "move", propId: "chest" });
    ptr.cancel("escape");
    ptr.cancel("escape");
    // With an image chosen, a press on a cell under the canopy places it (walkthrough: a second
    // canopy while the first is Me on).
    usePropTool.setState({ imageId: "img-canopy" });
    ptr.down(pointer({ col: 10, row: 10 }, send));
    await flush();
    expect(calls).toEqual([
      { name: S.placeProp, input: { sceneId: "s1", assetId: "img-canopy", col: 10, row: 10 } },
    ]);
  });
});

describe("FR-PROPX-11 View as", () => {
  test("FR-PROPX-11 / OQ-PROPX-05 View as draws a Me-off prop the player would receive, not a hidden or fogged one", () => {
    const meOff = prop("m", { dmHidden: true });
    expect(meShows(meOff, false)).toBe(false);
    expect(meShows(meOff, true)).toBe(true);
    expect(meShows({ ...meOff, hidden: true }, true)).toBe(false);
    expect(meShows({ ...meOff, fogged: true }, true)).toBe(false);
    expect(meShows(chest, false)).toBe(true);
  });
});

describe("FR-PROPX-21 / -23 list actions", () => {
  test("FR-PROPX-21 selecting a row selects the prop (menu closed, no gesture)", () => {
    publishProps("s1", [chest, canopy]);
    usePropTool.setState({ menu: { propId: "canopy", at: { x: 0, y: 0 } } });
    selectProp("chest");
    expect(usePropTool.getState()).toMatchObject({
      selectedId: "chest",
      menu: null,
      gesture: null,
    });
  });

  test("FR-PROPX-23 eyes and Delete send their intents and undo restores the previous state", async () => {
    const { send, calls } = fakeSend();
    await setHidden(send, chest, true);
    await updatePropFields(send, chest, { dmHidden: true });
    await remove(send, prop("gone", { dmHidden: true, overhead: true, coversMap: true }));
    expect(calls.map((c) => c.input)).toEqual([
      { propId: "chest", hidden: true },
      { propId: "chest", dmHidden: true },
      { propId: "gone" },
    ]);
    calls.length = 0;
    await undoLast(send, "s1");
    expect(calls.at(-1)).toMatchObject({
      name: S.updateProp,
      input: { dmHidden: true, overhead: true, coversMap: true, rotation: 0, z: 0, locked: false },
    });
    await undoLast(send, "s1");
    // The Me flag came back as false, not undefined (flags travel only when true).
    expect(calls.at(-1)).toEqual({
      name: S.updateProp,
      input: { propId: "chest", dmHidden: false },
    });
    await undoLast(send, "s1");
    expect(calls.at(-1)).toEqual({
      name: S.setPropHidden,
      input: { propId: "chest", hidden: false },
    });
  });

  test("FR-PROPX-02 undo of Fit to map restores the old box; undo of Stop covering fits again", async () => {
    const { send, calls } = fakeSend();
    await setCovering(send, chest, true);
    await setCovering(send, canopy, false);
    await setCovering(send, canopy, true); // already covering: nothing sent
    expect(calls.map((c) => c.input)).toEqual([
      { propId: "chest", coversMap: true },
      { propId: "canopy", coversMap: false },
    ]);
    await undoLast(send, "s1");
    expect(calls.at(-1)?.input).toEqual({ propId: "canopy", coversMap: true });
    await undoLast(send, "s1");
    expect(calls.at(-1)?.input).toEqual({
      propId: "chest",
      coversMap: false,
      col: 4,
      row: 4,
      w: 1,
      h: 1,
    });
    expect(propUndo.update("p", { overhead: false }).steps[0]?.input).toEqual({
      propId: "p",
      overhead: false,
    });
  });
});

describe("FR-PROPX-40 menu items", () => {
  test("FR-PROPX-40 order and labels; Rotate disabled on a covering prop", () => {
    const items = propMenuItems(chest, [chest, canopy]);
    expect(items.map((i) => i.label)).toEqual([
      "Rotate 90°",
      "Hide from players",
      "Hide from me",
      "Draw over tokens",
      "Fit to map",
      "Lock",
      "To front",
      "To back",
      "Duplicate",
      "Image…",
      "Delete",
    ]);
    expect(items[0]).not.toHaveProperty("disabled");
    const flipped = propMenuItems({ ...canopy, hidden: true, dmHidden: true, locked: true }, [
      chest,
      canopy,
    ]);
    expect(flipped.slice(0, 6).map((i) => i.label)).toEqual([
      "Rotate 90°",
      "Show to players",
      "Show to me",
      "Draw under tokens",
      "Stop covering map",
      "Unlock",
    ]);
    expect(flipped[0]).toMatchObject({ disabled: true, tip: "Covers the map" });
  });
});

// ---------- static renders ----------

const colors = new Proxy({}, { get: (_t, k) => `c-${String(k)}` }) as unknown as CanvasColors;

function syncWith(props: ScenePropRecord[]) {
  const store = emptyStore();
  store.records[SCENE_PROP_TYPE] = Object.fromEntries(props.map((p) => [p.id, p]));
  store.records.asset = Object.fromEntries(
    props.map((p) => [p.assetId, { id: p.assetId, name: `Name ${p.id}` }]),
  );
  return createStore<SyncState>()(
    () => ({ state: "live", store, connection: {} }) as unknown as SyncState,
  );
}

// A static render reads a zustand store's initial state: patch it, restore after.
const toolInitial = usePropTool.getInitialState();
const toolSaved = { ...toolInitial };
afterEach(() => {
  Object.assign(toolInitial, toolSaved);
});

function renderLayer(
  Layer: () => unknown,
  props: ScenePropRecord[],
  canvas: Partial<CanvasContextValue> = {},
) {
  const value = {
    client: "dm",
    scene: SCENE,
    grid: GRID,
    cam: { x: 0, y: 0, scale: 1 },
    colors,
    activeTool: { id: PROPS_TOOL_ID },
    live: true,
    ...canvas,
  } as unknown as CanvasContextValue;
  const L = Layer as () => React.ReactElement;
  return renderToStaticMarkup(
    <SyncContext.Provider value={syncWith(props)}>
      <CanvasContext.Provider value={value}>
        <L />
      </CanvasContext.Provider>
    </SyncContext.Provider>,
  );
}

const ids = (html: string) => [...html.matchAll(/name="scn-prop" id="([^"]+)"/g)].map((m) => m[1]);

describe("FR-PROPX-31 / -13 / -02 props layers", () => {
  test("FR-PROPX-31 over-token props draw in scn-props-over, the rest in scn-props", () => {
    const all = [barrel, chest, canopy];
    expect(ids(renderLayer(ScnPropsLayer, all))).toEqual(["barrel", "chest"]);
    const over = renderLayer(ScnPropsOverLayer, all);
    expect(over).toContain('name="scn-props-over"');
    expect(ids(over)).toEqual(["canopy"]);
    // Boolean Konva attrs (`overhead`, `covers`, `dmHidden`) don't survive a static render; the
    // e2e reads them from the stage. The covering frame does: the map rectangle.
    expect(over).toContain('x="0" y="0" width="1400" height="980" fill="transparent"');
    // Players draw the same split.
    expect(ids(renderLayer(ScnPropsOverLayer, all, { client: "player" }))).toEqual(["canopy"]);
  });

  test("FR-PROPX-31 layer order 44: above tokens (40) and vfx-over (43), below labels (45), in objects", () => {
    const at = (id: string) => canvasLayers.find((l) => l.id === id);
    expect(at("scn-props-over")).toMatchObject({ order: 44, layer: "objects" });
    const order = canvasLayers.map((l) => l.id);
    const i = order.indexOf("scn-props-over");
    expect(order.indexOf("tokens")).toBeLessThan(i);
    expect(order.indexOf("vfx-over")).toBeLessThan(i);
    expect(order.indexOf("labels")).toBeGreaterThan(i);
  });

  test("FR-PROPX-13 a Me-off prop isn't drawn on the DM canvas; selected: outline + handles, no image", () => {
    const meOff = prop("m", { col: 2, row: 2, dmHidden: true });
    expect(ids(renderLayer(ScnPropsLayer, [meOff, chest]))).toEqual(["chest"]);
    Object.assign(toolInitial, { selectedId: "m" });
    const html = renderLayer(ScnPropsLayer, [meOff, chest]);
    expect(ids(html)).toEqual(["m", "chest"]);
    const node = html.slice(html.indexOf('id="m"'), html.indexOf('id="chest"'));
    expect(node).toContain('name="scn-prop-selection"');
    expect(node).toContain('name="scn-prop-handle"');
    expect(node).toContain('stroke="c-hidden"');
    expect(node).not.toContain("scn-prop-error");
    expect(node).not.toMatch(/<image|fill="c-muted"/);
  });

  test("FR-PROPX-33 the Props switch off: neither layer draws; the list still gets every prop, hits none", () => {
    const toggles = useLayerToggles.getInitialState();
    const saved = toggles.off;
    Object.assign(toggles, { off: { props: true } });
    try {
      const html = renderLayer(ScnPropsOverLayer, [barrel, chest, canopy]);
      expect(ids(html)).toEqual([]);
      expect(ids(renderLayer(ScnPropsOverLayer, [canopy], { client: "player" }))).toEqual([
        "canopy",
      ]);
    } finally {
      Object.assign(toggles, { off: saved });
    }
    // What the over layer publishes (an effect, so not in a static render): every prop, no hits.
    publishProps("s1", [barrel, chest, canopy], []);
    expect(usePropTool.getState().props).toHaveLength(3);
    const { send } = fakeSend();
    propPointer(() => {}).down(pointer({ col: 4, row: 4 }, send));
    expect(usePropTool.getState().selectedId).toBeNull();
  });

  test("FR-PROPX-02 a covering prop draws at the map rectangle; selected: no handles", () => {
    Object.assign(toolInitial, { selectedId: "canopy" });
    const html = renderLayer(ScnPropsOverLayer, [{ ...canopy, col: -1, row: -1, w: 23, h: 16 }]);
    expect(html).toContain('name="scn-prop-selection"');
    expect(html).not.toContain('name="scn-prop-handle"');
    // The outline is the map rectangle (1400 × 980), not the 23 × 16 cell footprint.
    expect(html).toMatch(/name="scn-prop-selection"[\s\S]*?width="1400" height="980"/);
  });
});

describe("FR-PROPX-20 / -24 Props list", () => {
  const list = (props: ScenePropRecord[], patch: Record<string, unknown> = {}, live = true) => {
    Object.assign(toolInitial, { props, ...patch });
    return renderToStaticMarkup(
      <SyncContext.Provider value={syncWith(props)}>
        <PropsList send={async () => undefined} live={live} />
      </SyncContext.Provider>,
    );
  };
  const rowIds = (html: string) =>
    [...html.matchAll(/data-testid="propx-row" data-record-id="([^"]+)"/g)].map((m) => m[1]);

  test("FR-PROPX-20 one row per prop, top of the draw order first: name, size, eyes, over mark", () => {
    const html = list([barrel, { ...chest, hidden: true, dmHidden: true }, canopy], {
      selectedId: "chest",
    });
    expect(html).toContain('data-testid="propx-list"');
    expect(rowIds(html)).toEqual(["canopy", "chest", "barrel"]);
    expect(html).toContain("Name canopy");
    expect(html).toContain("20 × 14");
    const row = (id: string) => {
      const start = html.indexOf(`data-record-id="${id}"`);
      const next = html.indexOf('data-testid="propx-row"', start + 1);
      return html.slice(start, next === -1 ? undefined : next);
    };
    expect(row("canopy")).toContain('data-testid="propx-row-over"');
    expect(row("barrel")).not.toContain('data-testid="propx-row-over"');
    expect(row("canopy")).toMatch(/propx-row-players" data-state="on"/);
    expect(row("chest")).toMatch(/propx-row-players" data-state="off"/);
    expect(row("chest")).toMatch(/propx-row-me" data-state="off"/);
    expect(row("barrel")).toMatch(/propx-row-me" data-state="on"/);
    expect(html).toMatch(/data-record-id="chest" data-selected="true"/);
    expect(row("canopy")).not.toContain("data-selected");
    for (const t of ["propx-row-more", "propx-row-delete"]) expect(row("chest")).toContain(t);
  });

  test("FR-PROPX-24 empty list text; disconnected → row controls disabled", () => {
    expect(list([])).toContain("No props on this scene yet.");
    expect(list([])).toContain('data-testid="propx-empty"');
    const off = list([chest], {}, false);
    expect(off).toMatch(/aria-label="Players see it"[^>]*disabled=""/);
  });

  test("FR-PROPX-20 a ScrollArea past 8 rows", () => {
    const many = Array.from({ length: 9 }, (_, i) => prop(`p${i}`, { seq: i }));
    expect(list(many.slice(0, 8))).not.toContain("data-radix-scroll-area-viewport");
    expect(list(many)).toContain("data-radix-scroll-area-viewport");
  });
});
