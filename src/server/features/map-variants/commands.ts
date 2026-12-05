// Map variants (MVAR §6.1, §9): DM intents `map.putVariants` and `map.showVariant`. Variants live on
// the scene row (`map_variants`, `shown_variant_id`); the shown map stays `mapAssetId` / `mapWidth` /
// `mapHeight`, so every client draws what it drew before (FR-MVAR-02). Both write through
// scenes-map's `updateScene`: one transaction, `SceneUpdated`, `mapChanged` hooks only when the map
// rectangle moved (FR-MVAR-05). Players never get the list (FR-MVAR-06: DM-only scene fields).
import {
  MAP_INTENTS,
  MAP_VARIANTS_MAX,
  type MapVariant,
  PutVariantsInput,
  type SceneRecord,
  ShowVariantInput,
} from "@shared/scenes-map/schemas";
import { type CommandEnv, defineCommand } from "../../commands/commands";
import { conflict, invalid } from "../../commands/errors";
import type { scene } from "../../db/schema";
import { requireAsset } from "../assets-pipeline/commands";
import { updateScene } from "../scenes-map/commands";
import { campaignOf, getScene } from "../scenes-map/rows";

/** The name the current map gets when it joins the list (FR-MVAR-03). */
export const FIRST_VARIANT_NAME = "Map";

/** `base`, else `base 2`, `base 3`… not among `taken` (case-insensitive). */
export function uniqueVariantName(base: string, taken: readonly string[]): string {
  const used = new Set(taken.map((n) => n.toLowerCase()));
  if (!used.has(base.toLowerCase())) return base;
  for (let i = 2; ; i++) {
    const n = `${base} ${i}`;
    if (!used.has(n.toLowerCase())) return n;
  }
}

/** The shown-map columns for one variant's image: its `display` size (FR-MVAR-04, FR-MAP-09). */
function shownMap(env: CommandEnv, assetId: string): Partial<typeof scene.$inferInsert> {
  const map = requireAsset(env, assetId);
  return { mapAssetId: map.id, mapWidth: map.displayWidth, mapHeight: map.displayHeight };
}

const sameList = (a: readonly MapVariant[], b: readonly MapVariant[]) =>
  a.length === b.length &&
  a.every((v, i) => v.id === b[i]?.id && v.name === b[i]?.name && v.assetId === b[i]?.assetId);

/**
 * FR-MVAR-01, -03 `map.putVariants {sceneId, variants}` (DM): whole replace. A sent `id` keeps the
 * variant (not one of this scene's → `invalid`); without → `ctx.ids`. First save: the current map
 * joins as "Map" (made unique) unless the list already holds it. Removing the shown variant →
 * `conflict`; emptying the list → no shown variant, the map stays. The shown variant's image
 * changed → the shown map follows (as `map.showVariant`). Same list → success, no event. Not
 * guarded by the map lock: the shown map only changes with the shown variant's own image.
 */
export const putVariants = defineCommand({
  name: MAP_INTENTS.putVariants,
  input: PutVariantsInput,
  execute({ sceneId, variants }, env): void {
    const before: SceneRecord = getScene(env.tx, campaignOf(env.actor), sceneId);
    const known = new Set(before.mapVariants.map((v) => v.id));
    for (const v of variants) {
      if (v.id !== undefined && !known.has(v.id)) throw invalid("Unknown map variant");
      requireAsset(env, v.assetId);
    }
    let list: MapVariant[] = variants.map((v) => ({
      id: v.id ?? env.ctx.ids.next(),
      name: v.name,
      assetId: v.assetId,
    }));
    let shownVariantId = before.shownVariantId;
    if (list.length === 0) {
      shownVariantId = null;
    } else if (shownVariantId === null) {
      // First save (FR-MVAR-03): the current map is, or becomes, the shown variant.
      const holder = list.find((v) => v.assetId === before.mapAssetId);
      if (holder) {
        shownVariantId = holder.id;
      } else {
        const first: MapVariant = {
          id: env.ctx.ids.next(),
          name: uniqueVariantName(
            FIRST_VARIANT_NAME,
            list.map((v) => v.name),
          ),
          assetId: before.mapAssetId,
        };
        list = [first, ...list];
        shownVariantId = first.id;
      }
    } else if (!list.some((v) => v.id === shownVariantId)) {
      throw conflict("Show another variant first");
    }
    if (list.length > MAP_VARIANTS_MAX) {
      throw invalid(`A scene holds at most ${MAP_VARIANTS_MAX} map variants`);
    }
    if (sameList(before.mapVariants, list) && shownVariantId === before.shownVariantId) return;
    const shown = list.find((v) => v.id === shownVariantId);
    updateScene(env, before, {
      mapVariants: list,
      shownVariantId,
      ...(shown && shown.assetId !== before.mapAssetId ? shownMap(env, shown.assetId) : {}),
    });
  },
});

/**
 * FR-MVAR-05 `map.showVariant {sceneId, variantId}` (DM): writes the shown map exactly as
 * `map.setSceneMap` does (tokens keep their cells). Same variant → success, no event. Allowed on
 * a locked scene (OQ-MVAR-01). A variant id not in this scene's list → `invalid`.
 */
export const showVariant = defineCommand({
  name: MAP_INTENTS.showVariant,
  input: ShowVariantInput,
  execute({ sceneId, variantId }, env): void {
    const before = getScene(env.tx, campaignOf(env.actor), sceneId);
    const v = before.mapVariants.find((x) => x.id === variantId);
    if (!v) throw invalid("Unknown map variant");
    if (before.shownVariantId === variantId) return;
    updateScene(env, before, { shownVariantId: variantId, ...shownMap(env, v.assetId) });
  },
});
