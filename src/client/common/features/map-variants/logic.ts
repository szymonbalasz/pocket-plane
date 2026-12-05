// Map variants on the DM client (MVAR §6.1, §7): the viewed scene's bridge (the DM map sets it; the
// top bar and the palette, which live in common code, read it), and the pure rules the Map tool,
// the top-bar Map select and the palette commands share. Every change is one intent; the server
// decides (FR-MVAR-03, -05).
import {
  MAP_VARIANT_NAME_MAX,
  MAP_VARIANTS_MAX,
  type MapVariant,
  type SceneRecord,
} from "@shared/scenes-map/schemas";
import { create } from "zustand";

/**
 * The scene the DM views (null: none, or an overview). The DM map keeps it in step
 * (`setViewedScene`); common code can't import the DM client's view state.
 */
export const useViewedSceneBridge = create<{ scene: SceneRecord | null }>(() => ({
  scene: null,
}));

export function setViewedScene(scene: SceneRecord | null): void {
  if (useViewedSceneBridge.getState().scene !== scene) useViewedSceneBridge.setState({ scene });
}

/** The variant input as `map.putVariants` takes it (ids kept). */
export type VariantInput = { id?: string; name: string; assetId: string };

export const inputsOf = (list: readonly MapVariant[]): VariantInput[] =>
  list.map((v) => ({ id: v.id, name: v.name, assetId: v.assetId }));

/** Code-point cut (names are counted by code point, as the server does). */
const cut = (s: string, max: number) => [...s].slice(0, max).join("");

/** `base`, else `base 2`, `base 3`… not among `taken` (case-insensitive), within 24 chars. */
export function uniqueName(base: string, taken: readonly string[]): string {
  const used = new Set(taken.map((n) => n.toLowerCase()));
  const first = cut(base.trim(), MAP_VARIANT_NAME_MAX) || "Map";
  if (!used.has(first.toLowerCase())) return first;
  for (let i = 2; ; i++) {
    const tail = ` ${i}`;
    const n = `${cut(first, MAP_VARIANT_NAME_MAX - tail.length).trimEnd()}${tail}`;
    if (!used.has(n.toLowerCase())) return n;
  }
}

/** FR-MVAR-09: a new variant's name = the image's name, cut to 24, made unique. */
export const addedName = (imageName: string | undefined, list: readonly MapVariant[]) =>
  uniqueName(
    imageName ?? "Map",
    list.map((v) => v.name),
  );

/** The list with `from` moved to `to` (drag to reorder). */
export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  const out = [...list];
  if (from === to || from < 0 || from >= out.length || to < 0 || to >= out.length) return out;
  const [x] = out.splice(from, 1);
  out.splice(to, 0, x as T);
  return out;
}

/** A rename's new list, or null (empty, unchanged or taken: nothing to send). */
export function renamed(
  list: readonly MapVariant[],
  id: string,
  name: string,
): VariantInput[] | null {
  const n = cut(name.trim(), MAP_VARIANT_NAME_MAX);
  const v = list.find((x) => x.id === id);
  if (!v || !n || n === v.name) return null;
  if (list.some((x) => x.id !== id && x.name.toLowerCase() === n.toLowerCase())) return null;
  return inputsOf(list).map((x) => (x.id === id ? { ...x, name: n } : x));
}

export const canAdd = (list: readonly MapVariant[]) =>
  // The first add also brings the current map in (FR-MVAR-03): two slots.
  list.length === 0 ? MAP_VARIANTS_MAX >= 2 : list.length < MAP_VARIANTS_MAX;

export interface Size {
  w: number;
  h: number;
}

/**
 * FR-MVAR-04: the Toast when the added image's display size differs from the shown map's by more
 * than 1 px on either side; null otherwise.
 */
export function sizeWarning(shownName: string, shown: Size, added: Size): string | null {
  if (Math.abs(shown.w - added.w) <= 1 && Math.abs(shown.h - added.h) <= 1) return null;
  return `${shownName} shows at ${shown.w} × ${shown.h}; this map at ${added.w} × ${added.h}. The grid won't line up.`;
}

/** The shown variant's name ("Map" while there is none: the first add names it so). */
export const shownName = (s: Pick<SceneRecord, "mapVariants" | "shownVariantId">) =>
  s.mapVariants.find((v) => v.id === s.shownVariantId)?.name ?? "Map";

/** FR-MVAR-10: the top-bar Map select and the palette commands need ≥ 2 variants. */
export const switchable = (s: SceneRecord | null): s is SceneRecord =>
  s !== null && s.mapVariants.length >= 2;

/**
 * FR-MVAR-04 / -09 Add variant: the list to send (the image appended, named after it) and the size
 * Toast, if any (the picked image's display size against the shown map's).
 */
export function addPlan(
  scene: SceneRecord,
  assetId: string,
  image: { name: string; displayWidth: number; displayHeight: number } | undefined,
): { variants: VariantInput[]; warning: string | null } {
  return {
    variants: [
      ...inputsOf(scene.mapVariants),
      { name: addedName(image?.name, scene.mapVariants), assetId },
    ],
    warning: image
      ? sizeWarning(
          shownName(scene),
          { w: scene.mapWidth, h: scene.mapHeight },
          { w: image.displayWidth, h: image.displayHeight },
        )
      : null,
  };
}
