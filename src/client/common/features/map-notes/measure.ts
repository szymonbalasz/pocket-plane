// The drawn width of a pin's title (FR-MAPN-17), in screen px, for the pill and the right-click hit
// (FR-MAPN-20): the browser's text metrics in the pin's font; an estimate where there is no canvas
// (`bun test`). Cached per title.
import { PIN_FONT_FAMILY, PIN_FONT_PX } from "./logic";

let ctx: CanvasRenderingContext2D | null | undefined;
const widths = new Map<string, number>();

export function measureTitle(text: string): number {
  const kept = widths.get(text);
  if (kept !== undefined) return kept;
  if (ctx === undefined) {
    ctx =
      typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");
  }
  let w: number;
  if (ctx) {
    ctx.font = `${PIN_FONT_PX}px ${PIN_FONT_FAMILY}`;
    w = ctx.measureText(text).width;
  } else {
    w = [...text].length * PIN_FONT_PX * 0.56;
  }
  if (widths.size > 2000) widths.clear();
  widths.set(text, w);
  return w;
}
