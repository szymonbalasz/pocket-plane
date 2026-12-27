import { describe, expect, test } from "bun:test";
import { createPreviewStore } from "../scenes-map/drag-preview";
import { LIFT, poseOf, TILT_DEG, WalkGlides } from "./glide";

function setup(opts: { waddles?: boolean } = {}) {
  let now = 0;
  let next: (() => void) | null = null;
  const held = new Set<string>();
  const store = createPreviewStore();
  const glides = new WalkGlides(store, {
    now: () => now,
    frame: (fn) => {
      next = fn;
      return 1;
    },
    cancelFrame: () => {
      next = null;
    },
    waddles: () => opts.waddles ?? true,
    held: (id) => held.has(id),
  });
  const run = (ms: number) => {
    for (const end = now + ms; now < end; ) {
      now += 16;
      const fn = next;
      next = null;
      fn?.();
    }
  };
  const leg = (dx: number, ms = 400) => glides.expect({ sceneId: "s", ids: ["a"], dx, dy: 0, ms });
  return {
    store,
    glides,
    run,
    leg,
    held,
    at: () => store.getState().previews.a,
    idle: () => !next,
  };
}

describe("WalkGlides", () => {
  test("FR-WALK-14 glides from the old place to the new one, no jump back or ahead", () => {
    const t = setup();
    t.leg(40);
    t.glides.landed("a", { x: 140, y: 0 }, 64, 1);
    t.glides.flush();
    expect(t.at()).toMatchObject({ x: 100, y: 0 });
    let x = 100;
    for (let i = 0; i < 3; i++) {
      for (let n = 0; n < 25; n++) {
        t.run(16);
        const to = t.at()?.x as number;
        expect(to).toBeGreaterThanOrEqual(x);
        expect(to - x).toBeLessThan(4);
        x = to;
      }
      t.leg(40);
      t.glides.landed("a", { x: 180 + 40 * i, y: 0 }, 64, 1);
      t.glides.flush();
    }
    t.run(1000);
    expect(t.at()).toBeUndefined();
    expect(t.idle()).toBe(true);
  });

  test("FR-WALK-15 waddles while it walks and stands straight after; not with Still or Off", () => {
    const t = setup();
    t.leg(40, 2000);
    t.glides.landed("a", { x: 40, y: 0 }, 20, 1);
    t.glides.flush();
    let most = 0;
    for (let n = 0; n < 100; n++) {
      t.run(16);
      most = Math.max(most, Math.abs(t.at()?.pose?.tilt ?? 0));
    }
    expect(most).toBeGreaterThan(TILT_DEG * 0.8);
    expect(most).toBeLessThanOrEqual(TILT_DEG);
    const still = setup({ waddles: false });
    still.leg(40);
    still.glides.landed("a", { x: 40, y: 0 }, 20, 1);
    still.glides.flush();
    still.run(100);
    expect(still.at()?.pose).toEqual({ tilt: 0, lift: 0 });
    expect(still.at()?.x).toBeGreaterThan(0);
    expect(poseOf(Math.PI / 2, 1)).toEqual({ tilt: TILT_DEG, lift: LIFT });
  });

  test("a move without a leg snaps; another change of the record doesn't end a glide", () => {
    const t = setup();
    t.glides.landed("a", { x: 40, y: 0 }, 64, 1);
    t.glides.flush();
    expect(t.at()).toBeUndefined();
    t.leg(40);
    t.glides.landed("a", { x: 80, y: 0 }, 64, 1);
    t.glides.flush();
    t.run(100);
    t.glides.landed("a", { x: 80, y: 0 }, 64, 1);
    t.glides.flush();
    expect(t.at()).toBeDefined();
    t.glides.landed("a", { x: 500, y: 0 }, 64, 1);
    t.glides.flush();
    expect(t.at()).toBeUndefined();
  });

  test("FR-WALK-14 a group sets off together: nobody shows at the leg's end first", () => {
    const t = setup();
    t.glides.expect({ sceneId: "s", ids: ["a", "b"], dx: 40, dy: 0, ms: 400 });
    t.glides.landed("a", { x: 40, y: 0 }, 64, 1);
    t.glides.landed("b", { x: 240, y: 0 }, 64, 1);
    t.glides.flush();
    expect(t.store.getState().previews).toMatchObject({ a: { x: 0 }, b: { x: 200 } });
    t.run(200);
    const { a, b } = t.store.getState().previews;
    expect((b?.x ?? 0) - (a?.x ?? 0)).toBeCloseTo(200, 6);
  });

  test("FR-WALK-12 this client's own drag ends the glide", () => {
    const t = setup();
    t.leg(40);
    t.glides.landed("a", { x: 40, y: 0 }, 64, 1);
    t.glides.flush();
    t.held.add("a");
    t.run(32);
    expect(t.at()).toBeUndefined();
  });
});
