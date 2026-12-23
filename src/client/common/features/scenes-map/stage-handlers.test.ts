// FR-MAP-12, -32: which left presses on empty canvas start the DM's box select instead of a pan;
// which wheel events zoom.
import { describe, expect, test } from "bun:test";
import type Konva from "konva";
import type { Camera } from "./camera";
import type { CanvasNow, Presses } from "./canvas-now";
import { createPointerStore } from "./pointers";
import { type StageHandlerInput, stageHandlers } from "./stage-handlers";

type Keys = Partial<Pick<MouseEvent, "ctrlKey" | "metaKey" | "shiftKey" | "altKey">>;

/** A left press on empty canvas at (30, 40) with these keys held. */
function press(keys: Keys, onBoxSelect: StageHandlerInput["onBoxSelect"]) {
  const pointers = createPointerStore();
  const pans: boolean[] = [];
  const stage = {
    getRelativePointerPosition: () => ({ x: 30, y: 40 }),
    getPointerPosition: () => null,
    draggable: (on: boolean) => pans.push(on),
  };
  const boxing = { current: false };
  const input = { ctx: { client: "dm", tool: "select", pointers }, tokens: [], onBoxSelect };
  const now = {
    stageRef: { current: stage },
    toolDefRef: { current: null },
    drawingRef: { current: false },
    spaceRef: { current: false },
    tokensRef: { current: [] },
  };
  stageHandlers(
    input as unknown as StageHandlerInput,
    now as unknown as CanvasNow,
    { boxing, press: { current: null } } as unknown as Presses,
  ).onMouseDown({
    target: { findAncestor: () => null },
    evt: { button: 0, clientX: 30, clientY: 40, ...keys },
  } as unknown as Konva.KonvaEventObject<MouseEvent>);
  return { boxing: boxing.current, box: pointers.getState().box, pans };
}

describe("FR-MAP-32 box select", () => {
  for (const key of ["ctrlKey", "metaKey", "shiftKey"] as const) {
    test(`FR-MAP-32 ${key} held: a box from the press point, the stage doesn't pan`, () => {
      expect(press({ [key]: true }, () => {})).toEqual({
        boxing: true,
        box: { x0: 30, y0: 40, x1: 30, y1: 40 },
        pans: [false],
      });
    });
  }

  test("FR-MAP-12 no key, or Alt alone: no box, the stage pans", () => {
    for (const keys of [{}, { altKey: true }]) {
      expect(press(keys, () => {})).toEqual({ boxing: false, box: null, pans: [] });
    }
  });

  test("FR-MAP-32 a client without box select (a player) pans with any key", () => {
    expect(press({ metaKey: true, ctrlKey: true, shiftKey: true }, undefined).boxing).toBe(false);
  });
});

/** A wheel event with the pointer at (100, 100), from a camera at 100 %. */
function wheel(deltaX: number, deltaY: number) {
  let cam: Camera = { x: 0, y: 0, scale: 1 };
  let prevented = false;
  const gestures: string[] = [];
  const input = {
    ctx: { client: "dm", tool: "select" },
    tokens: [],
    setCam: (next: (c: Camera) => Camera) => {
      cam = next(cam);
    },
    onCamera: (e: string) => gestures.push(e),
    reveal: { gesture: () => gestures.push("reveal") },
  };
  const now = { stageRef: { current: { getPointerPosition: () => ({ x: 100, y: 100 }) } } };
  stageHandlers(
    input as unknown as StageHandlerInput,
    now as unknown as CanvasNow,
    {} as unknown as Presses,
  ).onWheel({
    evt: {
      deltaX,
      deltaY,
      preventDefault: () => {
        prevented = true;
      },
    },
  } as unknown as Konva.KonvaEventObject<WheelEvent>);
  return { scale: cam.scale, prevented, gestures };
}

describe("FR-MAP-12 wheel zoom", () => {
  test("FR-MAP-12 wheel up zooms in, wheel down zooms out", () => {
    expect(wheel(0, -100).scale).toBeGreaterThan(1);
    expect(wheel(0, 100).scale).toBeLessThan(1);
    expect(wheel(0, 100).gestures).toEqual(["reveal", "zoom"]);
  });

  test("FR-MAP-12 a side scroll leaves the camera alone, and the browser doesn't get it", () => {
    for (const deltaX of [-100, 100]) {
      expect(wheel(deltaX, 0)).toEqual({ scale: 1, prevented: true, gestures: [] });
    }
  });
});
