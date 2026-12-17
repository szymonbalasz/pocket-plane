// FR-MAPN-04: the six note icons, as SVG path data on lucide's 24 × 24 stroke grid (lucide, ISC
// licence; circles written as arcs), so Konva draws each as one `Path` and the form shows the same
// glyph. The pin body is lucide's map-pin outline, filled in the author's colour. DOM-free.
import type { MapNoteIcon } from "@shared/map-notes/schemas";

export const ICON_GRID = 24;

/** The pin body (lucide `map-pin` without its dot): head centre (12, 10), tip (12, ~22). */
export const PIN_BODY =
  "M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0";

/** Each icon's glyph, drawn inside the pin's head (and in the form's picker). */
export const ICON_GLYPHS: Readonly<Record<MapNoteIcon, string>> = {
  // a dot (lucide `circle`, small)
  pin: "M16 12a4 4 0 1 1-8 0a4 4 0 1 1 8 0",
  star: "M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z",
  danger:
    "m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3 M12 9v4 M12 17h.01",
  question:
    "M22 12a10 10 0 1 1-20 0a10 10 0 1 1 20 0 M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3 M12 17h.01",
  flag: "M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z M4 22v-7",
  eye: "M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0 M15 12a3 3 0 1 1-6 0a3 3 0 1 1 6 0",
};

/** The picture badge (lucide `image`). */
export const IMAGE_GLYPH =
  "M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z M11 9a2 2 0 1 1-4 0a2 2 0 1 1 4 0 M21 15l-3.086-3.086a2 2 0 0 0-2.828 0L6 21";

/** The hidden mark (lucide `eye-off`). */
export const HIDDEN_GLYPH =
  "M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49 M14.084 14.158a3 3 0 0 1-4.242-4.242 M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143 M2 2l20 20";

/** FR-MAPN-04: the picker's words, in its order. */
export const ICON_LABELS: readonly (readonly [MapNoteIcon, string])[] = [
  ["pin", "Pin"],
  ["star", "Star"],
  ["danger", "Danger"],
  ["question", "Question"],
  ["flag", "Flag"],
  ["eye", "Eye"],
];

/** *(Traps)* FR-TRAP-14: the DM's trap badge (lucide `zap`). */
export const TRAP_GLYPH =
  "M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z";
