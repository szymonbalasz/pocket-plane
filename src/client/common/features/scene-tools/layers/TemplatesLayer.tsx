// `scn-templates` canvas layer (order 35, FR-SCN-02, -21, -23): above fog, below tokens. Kept
// templates of the shown scene (`aoe-template` records), others' ephemeral templates
// (`scn.template` signals, dropped on `end`, a snapshot, leaving live or 3 s of silence; only
// the shown scene's), this connection's own ephemeral and a kept template being moved or re-aimed
// (FR-SCN-45, local preview until the commit). Each: the affected squares (> 50 % covered,
// FR-SCN-41; cut to the map) tinted in its person's player colour (kept: the placer, null = the
// DM; ephemeral: the sender; own: the own; FR-SCN-47), the shape's true outline (off-grid allowed)
// over a dark casing (FR-MAP-72). Its label pill at the origin is worked out here and drawn above
// the tokens by `scn-template-labels` (FR-SCN-59): " · by ‹name›" while hovered (its area or its
// pill, FR-SCN-52) or selected.
// With the AoE tool: an origin handle on every template this client may edit, and an end handle
// on the selected one. DM: hidden / DM-only ones in `visibility.hidden` styling (OQ-SCN-41 A);
// the "DM-only items" switch (`dm-only`) drops hidden ones. No pointer events: the AoE tool works
// on the stage; the hover is read from the stage's pointer. Konva: name `scn-template`, id =
// record ID or `eph-<key>`, attrs `shape`, `cells` ("c,r c,r …"), `origin` ("x,y"), `angle`,
// `ephemeral`, `color` (the drawn hex), `by` (player id | `dm`); `map-casing` (id = template id)
// under the outline; handles `scn-template-handle-origin` / `-end` (id = template id). While placing or moving an origin (#375), the cells it snaps to (a cell, or a big
// token's footprint) are outlined in this client's colour over the casing: `scn-aoe-origin-cell`
// (attrs `col`, `row`, `n`); the layer feeds the shown tokens' footprints to the tool's snap.
// Mounts the right-click menu island (FR-SCN-48; the press routing is MapCanvas', FR-MAP-71).
// Template looks (FR-SCN-64, -67–71, #466): a template with a look fills its squares in the tint at
// its cell opacity and draws a thin outline (the cased one while hovered or selected); the look
// (`scn-template-look`, attrs `look`, `level`) draws clipped to the outline at the FX engine's
// level and clock, and the layer tells the engine which looks animate (frame loop, budget). The
// `scn-template` Group gains attrs `look`, `tint`, `cellOpacity`.
import { templateCells } from "@shared/scene-tools/geometry";
import {
  AOE_TEMPLATE_TYPE,
  type DiagonalRule,
  SCN_SIGNALS,
  TemplateClearData,
  type TemplateRecordView,
  TemplateSignalData,
} from "@shared/scene-tools/schemas";
import type { Grid } from "@shared/scenes-map/geometry";
import type Konva from "konva";
import {
  type RefObject,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Circle, Group, Line, Rect, Shape } from "react-konva";
import { useStore } from "zustand";
import { SyncContext, useSignal, useSync } from "../../../sync/store";
import { canvasBlind } from "../../fog-of-war/blind";
import { useCanvas } from "../../scenes-map/canvas-context";
import {
  byAttr,
  CASING_NAME,
  casingOf,
  casingWidth,
  type MarkPerson,
  markColor,
  personName,
  placerOf,
  selfOf,
} from "../../scenes-map/mark-colors";
import { useLayerToggles } from "../../scenes-map/tool-store";
import { type FxEngine, fxEngine, type TemplateLookEntry } from "../../spell-fx/engine";
import type { FxLevel } from "../../spell-fx/prefs";
import { snapTokens } from "../aoe-snap";
import { type AoeGesture, endHeld, templateCleared, useAoe } from "../aoe-store";
import { diagonalRuleIn } from "../diagonal-rule";
import { useTemplateMenuIsland } from "../TemplateMenu";
import {
  drawTemplateLook,
  lookCentre,
  lookCount,
  lookDef,
  outlineBox,
  templateStyleOf,
} from "../template-looks";
import {
  canEditTemplate,
  cellsAttr,
  createEphemeralStore,
  ephemeralsOn,
  type GridPoint,
  keptView,
  mapPx,
  type PillRect,
  pickableTemplates,
  pruneEphemerals,
  receiveTemplate,
  resetEphemerals,
  type TemplateView,
  templateCaptionBy,
  templateColor,
  templateHandles,
  templateMeasures,
  templateOutline,
  templateUnder,
} from "../templates";
import { removeTemplatePill, setTemplatePill } from "./TemplateLabelsLayer";

/** FR-SCN-70: the level template looks draw at (the FX engine's: Map effects, Effects switch). */
const useLookLevel = (engine: FxEngine): FxLevel =>
  useSyncExternalStore(
    engine.subscribe,
    engine.getLevel.bind(engine),
    engine.getLevel.bind(engine),
  );

/** The engine owner key of this layer's looks (FR-SCN-71). */
const LOOKS_OWNER = "scn-templates";

interface Drawn {
  id: string;
  template: TemplateView;
  /** Whose template (FR-SCN-47): colour, `by` attr and "by ‹name›". */
  who: MarkPerson;
  /** Hidden for players (kept `hidden`, or a DM-only ephemeral): DM styling. */
  hidden: boolean;
  ephemeral: boolean;
  selected?: boolean;
  /** Draw the origin handle (this client may drag it with the AoE tool). */
  handle?: boolean;
  /** Draw the end handle too (the selected kept template, FR-SCN-45). */
  endHandle?: boolean;
  /** Record id of a kept template (handle node ids). */
  recordId?: string;
}

function Handle({
  name,
  id,
  at,
  stroke,
}: {
  name: string;
  id: string;
  at: GridPoint;
  stroke: string;
}) {
  const { cam, colors } = useCanvas();
  return (
    <Circle
      name={name}
      id={id}
      x={at.x}
      y={at.y}
      radius={6 / cam.scale}
      fill={colors.background}
      stroke={stroke}
      strokeWidth={2 / cam.scale}
    />
  );
}

/** #375: the cells the origin snaps to while placing (a cell, or a big token's footprint). */
function OriginCell() {
  const { grid, cam, store, client, myPlayerId } = useCanvas();
  const cell = useAoe((s) => s.originCell);
  if (!cell) return null;
  const { gridCellSize: cs, gridOffsetX: gx, gridOffsetY: gy } = grid;
  const rect = {
    x: gx + cell.col * cs,
    y: gy + cell.row * cs,
    width: cell.n * cs,
    height: cell.n * cs,
  };
  const swPx = 2;
  const stroke = markColor(store, selfOf(client, myPlayerId));
  return (
    <Group name="scn-aoe-origin-cell" col={cell.col} row={cell.row} n={cell.n} listening={false}>
      <Rect {...rect} stroke={casingOf(stroke)} strokeWidth={casingWidth(swPx, cam.scale)} />
      <Rect {...rect} stroke={stroke} strokeWidth={swPx / cam.scale} />
    </Group>
  );
}

function TemplateNode({ d, hovered }: { d: Drawn; hovered: boolean }) {
  const { scene, grid, cam, colors, store } = useCanvas();
  const t = d.template;
  const { shape, x, y, size, width, angle, footprint } = t;
  const { gridCellSize: cs, gridOffsetX: gx, gridOffsetY: gy } = grid;
  const { mapWidth, mapHeight } = scene;
  // #377: a snapped sphere's squares follow the campaign's diagonal rule (FR-SCN-30).
  const rule = diagonalRuleIn(store.records);
  // FR-SCN-21: memoised per template / grid / rule change.
  const cells = useMemo(
    () =>
      templateCells(
        { shape, x, y, size, width, angle, footprint },
        { gridCellSize: cs, gridOffsetX: gx, gridOffsetY: gy, mapWidth, mapHeight },
        { cut: true, rule },
      ),
    [shape, x, y, size, width, angle, footprint, cs, gx, gy, mapWidth, mapHeight, rule],
  );
  const outline = useMemo(
    () =>
      templateOutline(
        { shape, x, y, size, width, angle, footprint },
        { gridCellSize: cs, gridOffsetX: gx, gridOffsetY: gy },
        rule,
      ),
    [shape, x, y, size, width, angle, footprint, cs, gx, gy, rule],
  );
  const handles = useMemo(() => {
    const h = templateHandles({ shape, x, y, size, width, angle, footprint });
    const g = { gridCellSize: cs, gridOffsetX: gx, gridOffsetY: gy };
    return { origin: mapPx(g, h.origin), end: mapPx(g, h.end) };
  }, [shape, x, y, size, width, angle, footprint, cs, gx, gy]);
  // FR-SCN-47: resolved per draw, so a `player` / `campaign` upsert recolours (OQ-CAMP-21).
  const stroke = templateColor(store, d.who, d.hidden, colors.hidden);
  // FR-SCN-64, -67 (#466): the look, its drawn tint and the cells' opacity.
  const look = lookDef(t.look);
  const { tint, cellFill, cellAlpha, quiet } = templateStyleOf(t, stroke, {
    hidden: d.hidden,
    hovered,
    selected: d.selected === true,
  });
  const level = useLookLevel(fxEngine());
  const ox = gx + x * cs;
  const oy = gy + y * cs;
  const swPx = d.selected ? 3 : quiet ? 1 : 1.5;
  const sw = swPx / cam.scale;
  const dash = d.hidden || d.ephemeral ? [6 / cam.scale, 4 / cam.scale] : undefined;
  // FR-MAP-72: the coloured outline over an opaque casing (hidden: grey styling, no casing).
  const casing = { name: CASING_NAME, id: d.id, stroke: casingOf(stroke), dash };
  const casingSw = casingWidth(swPx, cam.scale);
  // FR-SCN-59: the pill is drawn above the tokens, by `scn-template-labels`.
  const byName = hovered || d.selected === true ? personName(store, d.who) : null;
  const caption = templateCaptionBy(t.label, cells.length, byName);
  const measures = templateMeasures(t);
  useLayoutEffect(() => {
    setTemplatePill(d.id, {
      x: ox,
      y: oy,
      caption,
      measures,
      color: stroke,
      hidden: d.hidden,
      hovered,
    });
  }, [d.id, ox, oy, caption, measures, stroke, d.hidden, hovered]);
  useLayoutEffect(() => () => removeTemplatePill(d.id), [d.id]);
  return (
    <Group
      name="scn-template"
      id={d.id}
      shape={t.shape}
      cells={cellsAttr(cells)}
      origin={`${x},${y}`}
      angle={angle}
      ephemeral={d.ephemeral}
      hidden={d.hidden}
      color={stroke}
      by={byAttr(d.who)}
      look={look?.key ?? "none"}
      tint={tint ?? ""}
      cellOpacity={Math.round(cellAlpha * 100)}
      listening={false}
      opacity={d.hidden ? 0.6 : 1}
    >
      <Shape
        fill={cellFill}
        opacity={cellAlpha}
        sceneFunc={(ctx, shape) => {
          ctx.beginPath();
          for (const [c, r] of cells) {
            ctx.rect(gx + c * cs, gy + r * cs, cs, cs);
          }
          ctx.fillShape(shape);
        }}
      />
      {look && level !== "off" && (
        <Shape
          name="scn-template-look"
          id={d.id}
          look={look.key}
          level={level}
          listening={false}
          perfectDrawEnabled={false}
          sceneFunc={(kctx) => {
            const engine = fxEngine();
            const lv = engine.getLevel();
            if (lv === "off") return;
            drawTemplateLook(kctx._context as unknown as CanvasRenderingContext2D, {
              def: look,
              outline,
              map: { x: 0, y: 0, w: mapWidth, h: mapHeight },
              origin: lookCentre(t.shape, outline, { x: ox, y: oy }),
              cell: cs,
              cells: cells.length,
              tint: tint ?? stroke,
              seed: d.recordId ?? d.id,
              level: lv,
              t: engine.clockNow(),
              share: engine.templateLookShare(),
            });
          }}
        />
      )}
      {!d.hidden &&
        !quiet &&
        (outline.kind === "circle" ? (
          <Circle
            {...casing}
            x={outline.x}
            y={outline.y}
            radius={outline.r}
            strokeWidth={casingSw}
          />
        ) : (
          <Line {...casing} points={outline.points} closed strokeWidth={casingSw} />
        ))}
      {outline.kind === "circle" ? (
        <Circle
          x={outline.x}
          y={outline.y}
          radius={outline.r}
          stroke={stroke}
          strokeWidth={sw}
          dash={dash}
        />
      ) : (
        <Line points={outline.points} closed stroke={stroke} strokeWidth={sw} dash={dash} />
      )}
      {d.handle && (
        <Handle
          name="scn-template-handle-origin"
          id={d.recordId ?? d.id}
          at={handles.origin}
          stroke={stroke}
        />
      )}
      {d.endHandle && (
        <Handle
          name="scn-template-handle-end"
          id={d.recordId ?? d.id}
          at={handles.end}
          stroke={stroke}
        />
      )}
    </Group>
  );
}

/** FR-SCN-45: a kept template as drawn, with its origin / end handle drag previewed locally. */
function previewOf(r: TemplateRecordView, g: AoeGesture | null): TemplateView {
  if (g?.kind === "move" && g.id === r.id && g.at) return { ...keptView(r), ...g.at };
  if (g?.kind === "end" && g.id === r.id) return { ...g.template, label: r.label };
  return keptView(r);
}

/**
 * FR-SCN-52: the template under the pointer (its area + 6 px or its label pill), read from the
 * stage's pointer (the layer takes no pointer events, so tools and press routing are unchanged).
 * No hover while a button is held (dragging). The pills are read as drawn, so the hovered one is
 * tested grown: no flicker when it widens.
 */
function useTemplateHover(
  groupRef: RefObject<Konva.Group | null>,
  drawn: readonly Drawn[],
  scale: number,
  grid: Grid,
  rule: DiagonalRule,
): string | null {
  const [hovered, setHovered] = useState<string | null>(null);
  const latest = useRef({ drawn, scale, grid, rule });
  latest.current = { drawn, scale, grid, rule };
  useEffect(() => {
    const group = groupRef.current;
    const stage = group?.getStage();
    if (!group || !stage) return;
    const onMove = (e: Konva.KonvaEventObject<MouseEvent>) => {
      const p = stage.getPointerPosition();
      if (!p || (e.evt?.buttons ?? 0) !== 0) return setHovered(null);
      const at = group.getAbsoluteTransform().copy().invert().point(p);
      const pills: Record<string, PillRect> = {};
      for (const n of stage.find(".scn-template-label")) {
        pills[n.id()] = n.getClientRect({ relativeTo: stage });
      }
      const { drawn: d, scale: s, grid: g, rule: r } = latest.current;
      setHovered(templateUnder(at, d, s, g, pills, r));
    };
    const onLeave = () => setHovered(null);
    stage.on("mousemove.scnTemplateHover", onMove);
    stage.on("mouseleave.scnTemplateHover", onLeave);
    return () => {
      stage.off("mousemove.scnTemplateHover", onMove);
      stage.off("mouseleave.scnTemplateHover", onLeave);
    };
  }, [groupRef]);
  return hovered;
}

/**
 * FR-SCN-70, -71: tells the FX engine which drawn templates carry a look (animated or not, their
 * particles at the current level, a box for the on-screen test), so the frame loop runs while one
 * animates on screen and the budget is shared.
 */
function useLookEntries(drawn: readonly Drawn[], grid: Grid, rule: DiagonalRule): void {
  const engine = fxEngine();
  const level = useLookLevel(engine);
  const sig = drawn
    .map((d) => {
      const t = d.template;
      return `${d.id}|${t.look ?? ""}|${t.shape}|${t.x}|${t.y}|${t.size}|${t.width}|${t.angle}|${t.footprint}`;
    })
    .join(";");
  const latest = useRef({ drawn, grid, rule });
  latest.current = { drawn, grid, rule };
  // biome-ignore lint/correctness/useExhaustiveDependencies: `sig` stands for the drawn looks.
  useEffect(() => {
    const { drawn: list, grid: g, rule: r } = latest.current;
    const entries: TemplateLookEntry[] = [];
    if (level !== "off") {
      for (const d of list) {
        const def = lookDef(d.template.look);
        if (!def) continue;
        const o = templateOutline(d.template, g, r);
        const b = outlineBox(o);
        const n = templateCells(
          d.template,
          { ...g, mapWidth: 1e9, mapHeight: 1e9 },
          { cut: false, rule: r },
        ).length;
        entries.push({
          id: d.id,
          box: { x: b.x, y: b.y, size: Math.max(b.w, b.h) },
          animated: def.animated,
          particles: lookCount(def, n, level),
        });
      }
    }
    engine.setTemplateLooks(LOOKS_OWNER, entries);
  }, [engine, sig, level]);
  useEffect(() => () => engine.setTemplateLooks(LOOKS_OWNER, []), [engine]);
}

export function ScnTemplatesLayer() {
  const { client, scene, store, myPlayerId, live, activeTool, cam, grid, tokens } = useCanvas();
  const groupRef = useRef<Konva.Group>(null);
  const dmOnlyOff = useLayerToggles((s) => s.off["dm-only"] === true);
  const own = useAoe((s) => s.own);
  const gesture = useAoe((s) => s.gesture);
  const selectedId = useAoe((s) => s.selectedId);
  const toolOn = activeTool?.id === "aoe";

  // ---- kept templates of the shown scene ----
  const byId = store.records[AOE_TEMPLATE_TYPE] as Record<string, TemplateRecordView> | undefined;
  const kept = useMemo(
    () => Object.values(byId ?? {}).filter((r) => r.sceneId === scene.id),
    [byId, scene.id],
  );
  // The AoE tool edits only what this client may (FR-SCN-26) and sees: with DM-only items off,
  // hidden ones are not drawn, so not hit (FR-SCN-05).
  useEffect(() => {
    useAoe.setState({
      sceneId: scene.id,
      editable: pickableTemplates(kept, client, myPlayerId, dmOnlyOff),
    });
  }, [kept, scene.id, client, myPlayerId, dmOnlyOff]);
  useEffect(
    () => () => useAoe.setState({ editable: [], others: [], sceneId: null, tokens: [] }),
    [],
  );
  // #375: a sphere / cylinder over a big token snaps to its centre (the shown tokens only).
  useEffect(() => useAoe.setState({ tokens: snapTokens(tokens) }), [tokens]);
  useTemplateMenuIsland(useContext(SyncContext));

  // ---- others' ephemerals (FR-SCN-23) ----
  const [eph] = useState(createEphemeralStore);
  useSignal(SCN_SIGNALS.template, (s) => {
    const d = TemplateSignalData.safeParse(s.data);
    if (d.success) receiveTemplate(eph, s.from, d.data, performance.now());
  });
  // FR-SCN-58: the DM cleared an ephemeral; if it is this connection's, it ends it for everyone.
  useSignal(SCN_SIGNALS.templateClear, (s) => {
    const d = TemplateClearData.safeParse(s.data);
    if (d.success) templateCleared(d.data.key);
  });
  // A snapshot (a new scene window) or leaving live drops them all.
  const sceneWindow = useSync((s) => s.scenes);
  // biome-ignore lint/correctness/useExhaustiveDependencies: every snapshot replaces `scenes`.
  useEffect(() => resetEphemerals(eph), [eph, sceneWindow]);
  useEffect(() => {
    if (!live) resetEphemerals(eph);
  }, [eph, live]);
  const ephById = useStore(eph, (s) => s.byId);
  const anyEph = Object.keys(ephById).length > 0;
  useEffect(() => {
    if (!anyEph) return;
    const h = setInterval(() => pruneEphemerals(eph, performance.now()), 500);
    return () => clearInterval(h);
  }, [eph, anyEph]);
  // FR-FOG-36: a blind player draws none of the others' previews (they still arrive).
  const blind = canvasBlind(client, store, scene.id, myPlayerId);
  const others = useMemo(
    () =>
      blind
        ? []
        : ephemeralsOn({ byId: ephById }, scene.id).filter((e) => !(e.dmOnly && dmOnlyOff)),
    [blind, ephById, scene.id, dmOnlyOff],
  );
  // FR-SCN-58: the right press reads what is drawn.
  useEffect(() => useAoe.setState({ others }), [others]);

  const drawn: Drawn[] = [];
  for (const r of kept) {
    if (r.hidden && dmOnlyOff) continue;
    const editable = toolOn && canEditTemplate(r, client, myPlayerId);
    drawn.push({
      id: r.id,
      recordId: r.id,
      template: previewOf(r, gesture),
      who: placerOf(r),
      hidden: r.hidden,
      ephemeral: false,
      selected: r.id === selectedId,
      handle: editable,
      endHandle: editable && r.id === selectedId,
    });
  }
  for (const e of others) {
    drawn.push({
      id: `eph-${e.id}`,
      template: e.template,
      who: e.from,
      hidden: e.dmOnly,
      ephemeral: true,
    });
  }
  // FR-AREA-24: held past its tool, the own one still ends with the scene, the map or the connection.
  // biome-ignore lint/correctness/useExhaustiveDependencies: ends when the shown scene changes.
  useEffect(() => () => endHeld("scene"), [scene.id]);
  useEffect(() => {
    if (!live) endHeld("live");
  }, [live]);
  const dmOnly = useAoe((s) => s.dmOnly);
  if (own && own.sceneId === scene.id) {
    drawn.push({
      id: "eph-own",
      template: own.template,
      who: selfOf(client, myPlayerId),
      hidden: client === "dm" && dmOnly,
      ephemeral: true,
      handle: toolOn,
    });
  }
  const hovered = useTemplateHover(groupRef, drawn, cam.scale, grid, diagonalRuleIn(store.records));
  useLookEntries(drawn, grid, diagonalRuleIn(store.records));
  return (
    <Group ref={groupRef} name="scn-templates" listening={false}>
      {drawn.map((d) => (
        <TemplateNode key={d.id} d={d} hovered={hovered === d.id} />
      ))}
      {toolOn && <OriginCell />}
    </Group>
  );
}
