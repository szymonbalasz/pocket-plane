// A Konva image drawn at the size the screen needs (big maps and props): zoomed out, the halved
// copy the zoom needs (`useImageLevel`); zoomed in past them, full resolution from the 2048 px
// tiles under the visible part of the box only (`useImageTiles`), re-planned as the stage pans or
// zooms (Konva moves the stage without a React render mid-pan). Where a tile isn't cut yet, that
// tile's region of a small copy draws instead (never under a drawn tile: alpha art stays right).
// A slot (`holdKey`: the scene's map, one prop) whose new big image is loading or has no copy made
// yet (a map variant just switched to) keeps the previous image's copy on screen until it has
// one, so the browser never decodes 8192 px on the main thread; with nothing held (first load),
// `fallback` until the first copy is made.
// Small images draw as one plain Image, named `name` (e2e reads it).
import type Konva from "konva";
import { type ReactNode, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Group, Image } from "react-konva";
import { type Crop, LEVEL_THRESHOLD, scaleCrop, type TileDraw, tilePlan } from "./image-levels";
import { useImageLevel, useImageTiles } from "./useImageLevel";

export interface LeveledImageProps {
  url: string | null;
  /** Null while loading or failed. */
  image: HTMLImageElement | null;
  /** The image is loading: draw the slot's held copy meanwhile, if any. */
  loading?: boolean;
  /** Stable per drawn slot (survives remounts): `map:<sceneId>`, `prop:<propId>`. */
  holdKey: string;
  /** Drawn when there is nothing to draw (loading with nothing held, error). */
  fallback?: ReactNode;
  /** Screen css px per image px of the drawn box (box px × camera scale ÷ crop px). */
  need: number;
  x?: number;
  y?: number;
  width: number;
  height: number;
  /** The image region drawn, in image px (default: the whole image). */
  crop?: Crop;
  /** Node name of the plain image (tiles: `<name>-tile`, stand-ins: `<name>-under`). */
  name?: string;
}

/** The stage's viewport in `node`'s local coordinates (a bounding box when rotated), or null. */
function visibleBox(node: Konva.Node | null): Crop | null {
  const st = node?.getStage();
  if (!node || !st) return null;
  const inv = node.getAbsoluteTransform().copy().invert();
  const pts = [
    { x: 0, y: 0 },
    { x: st.width(), y: 0 },
    { x: 0, y: st.height() },
    { x: st.width(), y: st.height() },
  ].map((p) => inv.point(p));
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

/** A drawable's width (0 once a bitmap is closed or a canvas released). */
const widthOf = (src: CanvasImageSource) => ("width" in src ? Number(src.width) || 0 : 0);

/** Above this many visible tiles no ring around the view is cut (GPU / memory budget). */
const MARGIN_MAX_VISIBLE = 4;

interface Held {
  image: HTMLImageElement;
  source: CanvasImageSource;
  crop: Crop;
}
/** The last copy each slot drew (copies are closed by their own image's release: width 0). */
const holds = new Map<string, Held>();

const keysOf = (plan: readonly TileDraw[]) => plan.map((p) => p.tile.key).join(";");

export function LeveledImage({
  url,
  image,
  loading = false,
  holdKey,
  fallback = null,
  need,
  x = 0,
  y = 0,
  width,
  height,
  crop,
  name,
}: LeveledImageProps) {
  const lvl = useImageLevel(url, image, need);
  const ref = useRef<Konva.Group>(null);
  const full = lvl?.full ?? {
    w: image?.naturalWidth || image?.width || 0,
    h: image?.naturalHeight || image?.height || 0,
  };
  const box = crop ?? { x: 0, y: 0, width: full.w, height: full.h };
  // The slot's last copy, held while its new big image loads or has no copy yet.
  const prev = holds.get(holdKey);
  const usable = prev && prev.image !== image && widthOf(prev.source) > 0 ? prev : null;
  const big = Math.max(full.w, full.h) > LEVEL_THRESHOLD;
  const held = image
    ? lvl && big && lvl.source === image
      ? usable
      : null
    : loading
      ? usable
      : null;
  if (image && lvl && lvl.source !== image) {
    holds.set(holdKey, { image, source: lvl.source, crop: scaleCrop(box, lvl.full, lvl.size) });
  }
  const tiled = lvl?.tiled === true;
  const planFor = (margin: number) =>
    tiled && ref.current ? tilePlan(full, box, width, height, visibleBox(ref.current), margin) : [];
  const plan = planFor(0);
  // A ring of tiles around the view, cut ahead of a pan, only while few are visible (budget).
  const margin = plan.length <= MARGIN_MAX_VISIBLE ? planFor(1) : [];
  const inPlan = new Set(plan.map((p) => p.tile.key));
  const want = [
    ...plan.map((p) => p.tile),
    ...margin.map((p) => p.tile).filter((t) => !inPlan.has(t.key)),
  ];
  // The planned keys are protected from closing while this draws them (ready or not).
  const tiles = useImageTiles(
    url,
    image,
    want,
    plan.map((p) => p.tile.key),
  );
  const drawn = plan.filter((p) => (tiles.get(p.tile.key)?.width ?? 0) > 0);

  // Re-plan when the visible tiles change: after each commit and as the stage moves.
  const [, setShown] = useState("");
  const replan = useRef(() => {});
  replan.current = () => setShown(keysOf(planFor(0)));
  useLayoutEffect(() => replan.current());
  const ns = `.lvl${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  useEffect(() => {
    const st = ref.current?.getStage();
    if (!tiled || !st) return;
    const on = () => replan.current();
    st.on(
      ["xChange", "yChange", "scaleXChange", "scaleYChange", "widthChange", "heightChange"]
        .map((e) => e + ns)
        .join(" "),
      on,
    );
    return () => {
      st.off(ns);
    };
  }, [tiled, ns]);

  if (held) {
    return (
      <Group ref={ref} x={x} y={y} leveledLevel={-1}>
        <Image image={held.source} crop={held.crop} width={width} height={height} name={name} />
      </Group>
    );
  }
  // No copy yet and nothing held: the placeholder, not a main-thread decode of the image.
  if (!lvl || lvl.pending) return <>{fallback}</>;
  if (!tiled) {
    return (
      <Group ref={ref} x={x} y={y} leveledLevel={lvl.level}>
        <Image
          image={lvl.source}
          crop={scaleCrop(box, lvl.full, lvl.size)}
          width={width}
          height={height}
          name={name}
        />
      </Group>
    );
  }
  return (
    <Group ref={ref} x={x} y={y} leveledLevel={0} leveledTiles={drawn.length}>
      {plan.map((p) => {
        const t = tiles.get(p.tile.key);
        if (t && t.width > 0) {
          return (
            <Image
              key={p.tile.key}
              image={t}
              crop={p.src}
              x={p.dst.x}
              y={p.dst.y}
              width={p.dst.width}
              height={p.dst.height}
              name={name ? `${name}-tile` : undefined}
              tile={p.tile.key}
            />
          );
        }
        // Not cut yet: this tile's region of the underlay copy.
        const part = {
          x: p.tile.bx + p.src.x,
          y: p.tile.by + p.src.y,
          width: p.src.width,
          height: p.src.height,
        };
        return (
          <Image
            key={p.tile.key}
            image={lvl.source}
            crop={scaleCrop(part, lvl.full, lvl.size)}
            x={p.dst.x}
            y={p.dst.y}
            width={p.dst.width}
            height={p.dst.height}
            name={name ? `${name}-under` : undefined}
            tile={p.tile.key}
          />
        );
      })}
    </Group>
  );
}
