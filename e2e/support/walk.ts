// What a walk looks like on a page (FR-WALK-14, -15): where a miniature or token is drawn, how its art
// tips, and the paths on screen.
import type { Page } from "@playwright/test";

export interface Drawn {
  x: number;
  y: number;
  tilt: number;
}

/** The `name` node with this record id, in its layer's px, with the tilt of its art. */
export function drawn(page: Page, name: string, id: string): Promise<Drawn | null> {
  return page.evaluate(
    ([name, id]) => {
      type KNode = {
        id(): string;
        x(): number;
        y(): number;
        rotation(): number;
        findOne(s: string): KNode | undefined;
      };
      type KStage = { find(s: string): KNode[] };
      const K = (window as unknown as { Konva: { stages: KStage[] } }).Konva;
      for (const stage of K.stages) {
        const n = stage.find(`.${name}`).find((x) => x.id() === id);
        if (n) return { x: n.x(), y: n.y(), tilt: n.findOne(".walk-pose")?.rotation() ?? 0 };
      }
      return null;
    },
    [name, id] as const,
  );
}

/** Samples `drawn` every frame for `ms`, in the page. */
export function watch(page: Page, name: string, id: string, ms: number): Promise<Drawn[]> {
  return page.evaluate(
    ([name, id, ms]) =>
      new Promise<Drawn[]>((done) => {
        type KNode = {
          id(): string;
          x(): number;
          y(): number;
          rotation(): number;
          findOne(s: string): KNode | undefined;
        };
        type KStage = { find(s: string): KNode[] };
        const K = (window as unknown as { Konva: { stages: KStage[] } }).Konva;
        const out: Drawn[] = [];
        const end = performance.now() + ms;
        const step = () => {
          const n = K.stages.flatMap((s) => s.find(`.${name}`)).find((x) => x.id() === id);
          if (n) out.push({ x: n.x(), y: n.y(), tilt: n.findOne(".walk-pose")?.rotation() ?? 0 });
          if (performance.now() < end) requestAnimationFrame(step);
          else done(out);
        };
        step();
      }),
    [name, id, ms] as const,
  );
}
