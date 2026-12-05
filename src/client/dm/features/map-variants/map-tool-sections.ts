// Map tool sections (FR-MVAR-09, integrator ruling on FR-MVAR-10). APPEND-ONLY (AGENTS §9.9): a
// feature adds one entry to `MAP_TOOL_SECTIONS`; nothing else changes here. Each section renders
// in the Map tool's popover below the variants, in `order`, for the viewed scene. `railMark`
// marks the rail button (the Layers button's dot) while any section returns a label; the labels
// join the button's Tooltip. First user: player switches ("Players see").
import type { SceneRecord } from "@shared/scenes-map/schemas";
import { PlayersSeeSection, playersSeeMark } from "@ui/features/map-variants/PlayersSeeSection";
import type { ComponentType } from "react";

export interface MapToolSectionProps {
  scene: SceneRecord;
  live: boolean;
}

export interface MapToolSection {
  /** Kebab-case; the section's wrapper is `mvar-section` with `data-record-id` = this. */
  id: string;
  /** Ascending, top to bottom, below the variants. */
  order: number;
  Section: ComponentType<MapToolSectionProps>;
  /** Non-null = mark the rail button; the label joins its Tooltip, e.g. "Players don't see fog". */
  railMark?(scene: SceneRecord): string | null;
}

/** The sections (append yours). */
export const MAP_TOOL_SECTIONS: readonly MapToolSection[] = [
  // Player switches (FR-MVAR-29 as built): "Players see", four Switches; dot while one is off.
  { id: "players-see", order: 10, Section: PlayersSeeSection, railMark: playersSeeMark },
];

/** Sections top to bottom. */
export const mapToolSections = (list: readonly MapToolSection[] = MAP_TOOL_SECTIONS) =>
  [...list].sort((a, b) => a.order - b.order);

/** The rail button's mark labels for `scene` (empty = no mark). */
export const railMarks = (
  scene: SceneRecord,
  list: readonly MapToolSection[] = MAP_TOOL_SECTIONS,
): string[] =>
  mapToolSections(list).flatMap((s) => {
    const m = s.railMark?.(scene);
    return m ? [m] : [];
  });
