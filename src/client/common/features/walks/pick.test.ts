import { beforeEach, describe, expect, test } from "bun:test";
import { WALK_INTENTS } from "@shared/walks/schemas";
import { beginPick, dropPick, goPick, groupLabel, pressPick, undoStop, useWalkPick } from "./pick";
import { loadSpeed } from "./speed";

const sent: { name: string; input: unknown }[] = [];
const send = async (name: string, input: unknown) => void sent.push({ name, input });

beforeEach(() => {
  sent.length = 0;
  beginPick({ kind: "overview", sceneId: "o", memberIds: ["a", "b"], label: "A and B" });
});

describe("walk pick", () => {
  test("FR-WALK-01 a click sets off at once", () => {
    expect(pressPick({ x: 5, y: 6 }, false, send)).toBe(true);
    expect(sent).toEqual([
      {
        name: WALK_INTENTS.start,
        input: {
          kind: "overview",
          sceneId: "o",
          memberIds: ["a", "b"],
          path: [{ x: 5, y: 6 }],
          speed: 1,
        },
      },
    ]);
    expect(useWalkPick.getState().sceneId).toBeNull();
  });

  test("FR-WALK-02 Ctrl- or Shift-clicks add stops; a click or Go walks them all", () => {
    pressPick({ x: 1, y: 1 }, true, send);
    pressPick({ x: 2, y: 2 }, true, send);
    pressPick({ x: 2, y: 2 }, true, send);
    pressPick(null, false, send);
    expect(sent).toHaveLength(0);
    expect(useWalkPick.getState().stops).toHaveLength(2);
    undoStop();
    pressPick({ x: 3, y: 3 }, false, send);
    expect(sent[0]?.input).toMatchObject({
      path: [
        { x: 1, y: 1 },
        { x: 3, y: 3 },
      ],
    });
  });

  test("FR-WALK-02 Go needs a stop; a dropped pick sends nothing", () => {
    expect(goPick(send)).toBe(false);
    pressPick({ x: 1, y: 1 }, true, send);
    expect(goPick(send)).toBe(true);
    expect(sent).toHaveLength(1);
    dropPick();
    expect(goPick(send)).toBe(false);
  });

  test("names for the panel; the remembered speed ignores nonsense", () => {
    expect([["Mira"], ["Mira", "Thorn"], ["Mira", "Thorn", "Wolf"], [""]].map(groupLabel)).toEqual([
      "Mira",
      "Mira and Thorn",
      "Mira +2",
      "Someone",
    ]);
    const stored = (v: string | null) => loadSpeed({ getItem: () => v, setItem: () => {} });
    expect([stored(null), stored("2"), stored("99"), stored("x")]).toEqual([1, 2, 1, 1]);
  });
});
