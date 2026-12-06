// `scn-props` canvas layer (order 20, FR-SCN-02, -18): a Konva Group in the shared `scn-objects`
// layer, below structure; `scn-props-over` (order 44, FR-PROPX-31, ADR-0083): over-token props, in
// the tokens' `objects` Konva layer. Each prop draws its `display` image cover-fitted to the
// footprint and rotated about its centre (a covering prop: the map rectangle, FR-PROPX-02), ordered
// by `z`, then `seq`. DM: hidden props in `visibility.hidden` styling (DM-only items off → not
// drawn), Me-off props not drawn or hit (FR-PROPX-13; selected: outline + handles only), the
// selected prop's outline and corner handles, the move / resize preview. Props take pointer events
// only while the DM's Props tool is active (right click → the prop menu); otherwise a drag on one
// pans or reaches the token below (FR-SCN-18, FR-PROPX-32). The Layers "Props" switch covers both
// layers (FR-PROPX-33). Players: visible props only. A big image draws from the level the zoom
// needs (`useImageLevel`), its crop scaled to that level.

import { PROP_HANDLES } from "@shared/scene-tools/props";
import { SCENE_PROP_TYPE, type ScenePropRecord } from "@shared/scene-tools/schemas";
import { useEffect, useMemo } from "react";
import { Group, Image, Line, Rect } from "react-konva";
import { useSync } from "../../../sync/store";
import { scaleCrop } from "../../assets-pipeline/image-levels";
import { retryAssetImage, useAssetImage } from "../../assets-pipeline/useAssetImage";
import { useImageLevel } from "../../assets-pipeline/useImageLevel";
import { useViewAs, useViewAsDimmed } from "../../fog-of-war/view-as";
import { useCanvas } from "../../scenes-map/canvas-context";
import { useLayerToggles } from "../../scenes-map/tool-store";
import { coverCrop, coverFrame, meShows, propFrame, propsToDraw } from "../prop-draw";
import {
  openPropMenu,
  PROPS_TOOL_ID,
  propStaysPut,
  publishProps,
  shownBox,
  usePropTool,
} from "../prop-tool";

/** FR-SCN-05: the "DM-only items" switch (build/scene-tools-settings writes it). */
const DM_ONLY_KEY = "dm-only";
/** FR-SCN-05 / FR-PROPX-33: the Layers "Props" switch (the `scn-props` entry's toggle key). */
const PROPS_KEY = "props";

function PropNode({
  p,
  interactive,
  dimmed,
  meOff,
}: {
  p: ScenePropRecord;
  interactive: boolean;
  /** FR-MVAR-28: View as with Props off (players get no prop). */
  dimmed: boolean;
  /** FR-PROPX-13: Me off on the DM canvas: no image, no hit; selected → outline + handles. */
  meOff: boolean;
}) {
  const { grid, colors, cam, client, scene } = useCanvas();
  const img = useAssetImage(p.assetId, "display");
  useEffect(() => {
    retryAssetImage(p.assetId, "display");
  }, [p]);
  const gesture = usePropTool((s) => (s.gesture?.propId === p.id ? s.gesture : null));
  const selected = usePropTool((s) => s.selectedId === p.id) && interactive;
  const covers = p.coversMap === true;
  const f = covers ? coverFrame(scene) : propFrame(shownBox(p, gesture), p.rotation, grid);
  const full = img.image;
  // The crop in image px; a big image then draws from the level the zoom needs, crop scaled to it.
  const fullCrop = full
    ? coverCrop(full.naturalWidth || f.drawW, full.naturalHeight || f.drawH, f.drawW, f.drawH)
    : null;
  const level = useImageLevel(
    img.url,
    meOff ? null : full,
    fullCrop && fullCrop.width > 0 ? (f.drawW * cam.scale) / fullCrop.width : 1,
  );
  const image = level?.source ?? null;
  const crop = level && fullCrop ? scaleCrop(fullCrop, level.full, level.size) : null;
  const px = 1 / cam.scale;
  const handle = 8 * px;
  if (meOff && !selected) return null;
  const outline = meOff ? colors.hidden : colors.primary;

  return (
    <Group
      name="scn-prop"
      id={p.id}
      hidden={p.hidden}
      dimmed={dimmed || undefined}
      locked={client === "dm" ? p.locked : undefined}
      selected={selected || undefined}
      overhead={p.overhead === true || undefined}
      covers={covers || undefined}
      dmHidden={meOff || undefined}
      listening={interactive && !meOff}
      onMouseDown={(e) => {
        // Right press opens the menu, never the laser (the stage's handler).
        if (e.evt.button === 2) e.cancelBubble = true;
      }}
      onContextMenu={(e) => {
        e.evt.preventDefault();
        e.cancelBubble = true;
        openPropMenu(p.id, { x: e.evt.clientX, y: e.evt.clientY });
      }}
    >
      {!meOff && (
        <>
          <Group
            x={f.cx}
            y={f.cy}
            rotation={f.rotation}
            opacity={(p.hidden ? 0.45 : 1) * (dimmed ? 0.5 : 1)}
          >
            {image && crop ? (
              <Image
                image={image}
                level={level?.level}
                crop={crop}
                x={-f.drawW / 2}
                y={-f.drawH / 2}
                width={f.drawW}
                height={f.drawH}
              />
            ) : (
              // Loading, or the broken-image placeholder (assets-pipeline §7).
              <Group
                x={-f.drawW / 2}
                y={-f.drawH / 2}
                name={img.state === "error" ? "scn-prop-error" : undefined}
              >
                <Rect
                  width={f.drawW}
                  height={f.drawH}
                  fill={colors.muted}
                  stroke={colors.border}
                  strokeWidth={px}
                />
                {img.state === "error" && (
                  <Line
                    points={[0, 0, f.drawW, f.drawH, f.drawW, 0, 0, f.drawH]}
                    stroke={colors.mutedForeground}
                    strokeWidth={1.5 * px}
                  />
                )}
              </Group>
            )}
          </Group>
          {/* Hit area: the whole footprint, whatever the art's alpha. */}
          <Rect x={f.x} y={f.y} width={f.width} height={f.height} fill="transparent" />
        </>
      )}
      {p.hidden && !meOff && (
        // Eye-off mark and outline in `visibility.hidden` (only the DM receives hidden props).
        <Group listening={false} name="scn-prop-hidden">
          <Rect
            x={f.x}
            y={f.y}
            width={f.width}
            height={f.height}
            stroke={colors.hidden}
            strokeWidth={1.5 * px}
            dash={[4 * px, 3 * px]}
          />
          <Group x={f.x + f.width - 9 * px} y={f.y + 9 * px}>
            <Rect
              x={-8 * px}
              y={-8 * px}
              width={16 * px}
              height={16 * px}
              cornerRadius={8 * px}
              fill={colors.background}
              stroke={colors.hidden}
              strokeWidth={px}
            />
            <Line
              points={[-5 * px, 5 * px, 5 * px, -5 * px]}
              stroke={colors.hidden}
              strokeWidth={1.5 * px}
            />
          </Group>
        </Group>
      )}
      {selected && (
        <Group listening={false} name="scn-prop-selection">
          <Rect
            x={f.x}
            y={f.y}
            width={f.width}
            height={f.height}
            stroke={outline}
            strokeWidth={2 * px}
            dash={p.locked || meOff ? [6 * px, 4 * px] : undefined}
          />
          {!propStaysPut(p) &&
            PROP_HANDLES.map((h) => (
              <Rect
                key={h}
                name="scn-prop-handle"
                handle={h}
                x={(h.endsWith("w") ? f.x : f.x + f.width) - handle / 2}
                y={(h.startsWith("n") ? f.y : f.y + f.height) - handle / 2}
                width={handle}
                height={handle}
                fill={colors.background}
                stroke={outline}
                strokeWidth={1.5 * px}
              />
            ))}
        </Group>
      )}
    </Group>
  );
}

/** The shown scene's props: every one (the list), those drawn, those a press hits (DM). */
function useSceneProps() {
  const { scene, client } = useCanvas();
  const byId = useSync((s) => s.store.records[SCENE_PROP_TYPE]);
  const dm = client === "dm";
  const dmOnlyOff = useLayerToggles((s) => s.off[DM_ONLY_KEY] === true) && dm;
  const propsOff = useLayerToggles((s) => s.off[PROPS_KEY] === true) && dm;
  // OQ-PROPX-05: View as draws what the player would see, whatever Me says.
  const viewAs = useViewAs((s) => s.loaded?.sceneId === scene.id) && dm;
  return useMemo(() => {
    const all = propsToDraw(
      (Object.values(byId ?? {}) as ScenePropRecord[]).filter((p) => p.sceneId === scene.id),
      false,
    );
    const drawn = propsOff ? [] : propsToDraw(all, dmOnlyOff);
    const hits = dm ? drawn.filter((p) => meShows(p, viewAs)) : drawn;
    return { all, drawn, hits, viewAs };
  }, [byId, scene.id, dm, dmOnlyOff, propsOff, viewAs]);
}

function PropsGroup({ name, overhead }: { name: string; overhead: boolean }) {
  const { scene, client, activeTool, live } = useCanvas();
  const { drawn, viewAs } = useSceneProps();
  const interactive = client === "dm" && live && activeTool?.id === PROPS_TOOL_ID;
  const dimmed = useViewAsDimmed(scene.id, "props");
  return (
    <Group name={name}>
      {drawn
        .filter((p) => (p.overhead === true) === overhead)
        .map((p) => (
          <PropNode
            key={p.id}
            p={p}
            interactive={interactive}
            dimmed={dimmed}
            meOff={client === "dm" && !meShows(p, viewAs)}
          />
        ))}
    </Group>
  );
}

/** `scn-props` (order 20): props under tokens. Unmounted by the Layers "Props" switch. */
export function ScnPropsLayer() {
  return <PropsGroup name="scn-props" overhead={false} />;
}

/**
 * `scn-props-over` (order 44, FR-PROPX-31): over-token props. Always mounted (the registry allows
 * one toggle per key), so it reads the "Props" switch itself (FR-PROPX-33) and is the one place
 * that publishes the scene's props to the Props tool, whatever the switches say (FR-PROPX-20).
 */
export function ScnPropsOverLayer() {
  const { scene, client } = useCanvas();
  const { all, hits } = useSceneProps();
  useEffect(() => {
    if (client === "dm") publishProps(scene.id, all, hits);
  }, [client, scene.id, all, hits]);
  useEffect(() => () => publishProps(null, []), []);
  return <PropsGroup name="scn-props-over" overhead={true} />;
}
