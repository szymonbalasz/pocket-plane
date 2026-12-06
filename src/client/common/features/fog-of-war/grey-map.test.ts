import { describe, expect, test } from "bun:test";
import { greyCopy, greySize } from "./grey-map";

describe("FR-FOG-21 grey map copy size (big maps)", () => {
  test("FR-FOG-21 the copy keeps the source size up to the cap, then scales down with its aspect", () => {
    expect(greySize(1400, 980)).toEqual({ w: 1400, h: 980 });
    expect(greySize(1400, 980, 4096)).toEqual({ w: 1400, h: 980 });
    expect(greySize(8192, 8192, 4096)).toEqual({ w: 4096, h: 4096 });
    expect(greySize(8192, 5734, 4096)).toEqual({ w: 4096, h: 2867 });
    // Same aspect as the map rectangle it is stretched over: the ring lines up.
    const s = greySize(8192, 5734, 4096);
    expect(Math.abs(s.w / s.h - 8192 / 5734)).toBeLessThan(0.001);
  });

  test("FR-FOG-21 no DOM (tests, SSR): no copy, the ring keeps the plain tint", () => {
    expect(greyCopy({ width: 10, height: 10 } as ImageBitmap, 4096)).toBeNull();
  });
});
