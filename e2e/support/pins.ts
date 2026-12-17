// Map-note pins on a canvas (as `map-notes.e2e.ts` reads them): every drawn `mapn-pin`, one by its
// title, and a clear point on a pin's icon (panning it clear of windows first).
import { expect, type Page } from "@playwright/test";

export interface PinInfo {
  id: string;
  hidden: boolean;
  title: string;
  by: string;
  /** The tip, in page px. */
  x: number;
  y: number;
}

/** Every drawn pin (`mapn-pin`, id = note id) on the page's canvas. */
export function pins(page: Page): Promise<PinInfo[]> {
  return page.evaluate(() => {
    type KNode = {
      id(): string;
      isVisible(): boolean;
      getAttr(a: string): unknown;
      findOne(s: string): KNode | undefined;
      getAbsolutePosition(): { x: number; y: number };
    };
    type KStage = { container(): HTMLElement; find(s: string): KNode[] };
    const K = (window as unknown as { Konva?: { stages: KStage[] } }).Konva;
    const out: PinInfo[] = [];
    for (const stage of K?.stages ?? []) {
      const box = stage.container().getBoundingClientRect();
      for (const n of stage.find(".mapn-pin")) {
        if (!n.isVisible()) continue;
        const at = n.getAbsolutePosition();
        out.push({
          id: n.id(),
          hidden: n.getAttr("hidden") === true,
          title: String(n.findOne(".mapn-pin-title")?.getAttr("text") ?? ""),
          by: String(n.getAttr("by") ?? ""),
          x: box.left + at.x,
          y: box.top + at.y,
        });
      }
    }
    return out;
  });
}

export const pinNamed = async (page: Page, title: string) =>
  (await pins(page)).find((p) => p.title === title) ?? null;

/**
 * Whether the pin at `p` (its icon and a title's width to the right) is on a canvas with nothing
 * over it; otherwise the nearest clear point (24 px raster) or null.
 */
function clearOrNearest(page: Page, p: { x: number; y: number }) {
  return page.evaluate((p) => {
    const canvas = document.querySelector('[data-testid="map-canvas"], [data-testid="ovw-canvas"]');
    if (!canvas) return { clear: false, near: null };
    const r = canvas.getBoundingClientRect();
    const free = (x: number, y: number) => {
      if (x < r.left + 2 || y < r.top + 2 || x > r.right - 2 || y > r.bottom - 2) return false;
      if (x > window.innerWidth - 2 || y > window.innerHeight - 2) return false;
      const el = document.elementFromPoint(x, y);
      return el !== null && el.tagName === "CANVAS" && canvas.contains(el);
    };
    const clearAt = (x: number, y: number) =>
      [-30, 0, 60, 140].every((dx) => [-40, -12, 10].every((dy) => free(x + dx, y + dy)));
    if (clearAt(p.x, p.y)) return { clear: true, near: null };
    let near: { x: number; y: number } | null = null;
    let best = Number.POSITIVE_INFINITY;
    for (let x = r.left + 12; x < r.right; x += 24)
      for (let y = r.top + 12; y < r.bottom; y += 24) {
        const d = (x - p.x) ** 2 + (y - p.y) ** 2;
        if (d < best && clearAt(x, y)) {
          best = d;
          near = { x, y };
        }
      }
    return { clear: false, near };
  }, p);
}

/** A point on the pin's icon (12 px above its tip), panned clear of every window first. */
export async function onPin(page: Page, title: string): Promise<{ x: number; y: number }> {
  await expect.poll(async () => (await pinNamed(page, title)) !== null).toBe(true);
  for (let i = 0; i < 6; i++) {
    const p = (await pinNamed(page, title)) as PinInfo;
    const { clear, near } = await clearOrNearest(page, p);
    if (clear) return { x: p.x, y: p.y - 12 };
    if (!near) throw new Error(`onPin: no clear spot for "${title}"`);
    // A middle drag pans every canvas (FR-MAP-12, FR-OVW-11): the pin goes to the clear spot.
    const from = near;
    const to = { x: near.x + (near.x - p.x), y: near.y + (near.y - p.y) };
    const vp = page.viewportSize() ?? { width: 1280, height: 800 };
    to.x = Math.min(vp.width - 2, Math.max(2, to.x));
    to.y = Math.min(vp.height - 2, Math.max(2, to.y));
    await page.mouse.move(from.x, from.y);
    await page.mouse.down({ button: "middle" });
    for (let k = 1; k <= 4; k++)
      await page.mouse.move(from.x + ((to.x - from.x) * k) / 4, from.y + ((to.y - from.y) * k) / 4);
    await page.mouse.up({ button: "middle" });
    await expect.poll(async () => (await pinNamed(page, title))?.x).not.toBe(p.x);
  }
  throw new Error(`onPin: "${title}" still covered after 6 pans`);
}
