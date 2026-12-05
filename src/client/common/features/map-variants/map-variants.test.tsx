// Map variants on the DM client (MVAR §6.1, §13 unit (client)): the shared rules and the
// palette's Show map commands (no top-bar slot). The Map tool's popover body: `src/client/dm/features/map-variants`.
import { afterEach, describe, expect, test } from "bun:test";
import { emptyStore } from "@shared/protocol/store";
import type { CommandCtx } from "../play-shell/palette/types";
import { TOP_BAR_ITEMS, topBarItemsFor } from "../play-shell/top-bar-items";
import { MVAR_COMMANDS } from "./commands";
import {
  addedName,
  addPlan,
  canAdd,
  moveItem,
  renamed,
  setViewedScene,
  sizeWarning,
  switchable,
  uniqueName,
  useViewedSceneBridge,
} from "./logic";
import { sceneWith } from "./test-kit";

const DAY = { id: "v1", name: "Day", assetId: "a-day" };
const NIGHT = { id: "v2", name: "Night", assetId: "a-night" };
const ROOFS = { id: "v3", name: "Roofs off", assetId: "a-roofs" };

afterEach(() => setViewedScene(null));

describe("FR-MVAR map variants client rules", () => {
  test("FR-MVAR-09 an added variant is named after its image, cut to 24, made unique", () => {
    expect(addedName("harbour-night", [DAY])).toBe("harbour-night");
    expect(addedName("Day", [DAY])).toBe("Day 2");
    expect(addedName("x".repeat(30), [])).toBe("x".repeat(24));
    expect(uniqueName("x".repeat(24), ["x".repeat(24)])).toBe(`${"x".repeat(22)} 2`);
    expect(addedName(undefined, [])).toBe("Map");
  });

  test("FR-MVAR-09 rename: trimmed, a taken or empty name sends nothing; reorder moves one", () => {
    expect(renamed([DAY, NIGHT], "v2", "  Dusk ")).toEqual([
      { id: "v1", name: "Day", assetId: "a-day" },
      { id: "v2", name: "Dusk", assetId: "a-night" },
    ]);
    expect(renamed([DAY, NIGHT], "v2", "day")).toBeNull();
    expect(renamed([DAY, NIGHT], "v2", "   ")).toBeNull();
    expect(renamed([DAY, NIGHT], "v2", "Night")).toBeNull();
    expect(moveItem([1, 2, 3], 0, 2)).toEqual([2, 3, 1]);
    expect(moveItem([1, 2, 3], 2, 0)).toEqual([3, 1, 2]);
    expect(moveItem([1, 2, 3], 1, 5)).toEqual([1, 2, 3]);
  });

  test("FR-MVAR-04 size Toast only past 1 px on either side, naming the shown variant", () => {
    expect(sizeWarning("Night", { w: 8192, h: 4096 }, { w: 8192, h: 4097 })).toBeNull();
    expect(sizeWarning("Night", { w: 8192, h: 4096 }, { w: 6000, h: 3000 })).toBe(
      "Night shows at 8192 × 4096; this map at 6000 × 3000. The grid won't line up.",
    );
    const s = sceneWith([DAY]);
    expect(addPlan(s, "a-big", { name: "Big", displayWidth: 2800, displayHeight: 1960 })).toEqual({
      variants: [
        { id: "v1", name: "Day", assetId: "a-day" },
        { name: "Big", assetId: "a-big" },
      ],
      warning: "Day shows at 1400 × 980; this map at 2800 × 1960. The grid won't line up.",
    });
    expect(
      addPlan(sceneWith([]), "a-n", { name: "N", displayWidth: 1400, displayHeight: 980 }).warning,
    ).toBeNull();
  });

  test("FR-MVAR-01 Add variant: up to 8 (the first add brings the current map too)", () => {
    expect(canAdd([])).toBe(true);
    const seven = Array.from({ length: 7 }, (_, i) => ({ ...DAY, id: `v${i}`, name: `V${i}` }));
    expect(canAdd(seven)).toBe(true);
    expect(canAdd([...seven, NIGHT])).toBe(false);
  });
});

describe("FR-MVAR-10 quick switch", () => {
  test("FR-MVAR-10 no top-bar slot (integrator ruling): the bar keeps Pause, View as, palette", () => {
    expect(topBarItemsFor("dm", TOP_BAR_ITEMS).map((t) => t.id)).toEqual([
      "pause",
      "view-as",
      "palette",
    ]);
  });

  test("FR-MVAR-10 palette: Show map: ‹name› per variant of the viewed scene, ≥ 2 variants; the shown one disabled", async () => {
    const sent: unknown[] = [];
    const ctx = {
      client: "dm",
      store: emptyStore(),
      live: true,
      send: async (name: string, payload: unknown) => {
        sent.push([name, payload]);
        return undefined;
      },
    } as unknown as CommandCtx;
    const rows = () =>
      MVAR_COMMANDS.map((c) => ({ title: c.title, when: c.when?.(ctx) })).filter(
        (r) => r.when !== false,
      );
    expect(rows()).toEqual([]);
    setViewedScene(sceneWith([DAY]));
    expect(rows()).toEqual([]);
    setViewedScene(sceneWith([DAY, NIGHT, ROOFS]));
    expect(switchable(useViewedSceneBridge.getState().scene)).toBe(true);
    expect(rows()).toEqual([
      { title: "Show map: Day", when: "Shown now" },
      { title: "Show map: Night", when: true },
      { title: "Show map: Roofs off", when: true },
    ]);
    expect(MVAR_COMMANDS.every((c) => c.clients.join() === "dm")).toBe(true);
    await MVAR_COMMANDS[2]?.run(ctx);
    expect(sent).toEqual([["map.showVariant", { sceneId: "s1", variantId: "v3" }]]);
    expect(MVAR_COMMANDS[1]?.when?.({ ...ctx, live: false })).toBe("Not connected");
  });
});
