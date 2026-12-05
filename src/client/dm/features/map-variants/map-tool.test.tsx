// FR-MVAR-09: the DM tool rail's Map tool (static renders of the popover body over a fake store;
// clicks and drag: e2e/map-variants.e2e.ts). The rules it uses: common `map-variants.test.tsx`.
import { describe, expect, test } from "bun:test";
import { sampleLibrary } from "@shared/assets-pipeline/sample-library";
import { TooltipProvider } from "@ui/components/ui/overlays";
import { AssetPickerDialog } from "@ui/features/assets-pipeline/AssetPicker";
import {
  captureTree,
  findElement,
  stubImageForFile,
} from "@ui/features/assets-pipeline/picker-test-kit";
import { sceneWith, withSync } from "@ui/features/map-variants/test-kit";
import { renderToStaticMarkup } from "react-dom/server";
import { EMPTY_TEXT, MapTool, MapToolBody } from "./MapTool";

stubImageForFile();

const DAY = { id: "v1", name: "Day", assetId: "a-day" };
const NIGHT = { id: "v2", name: "Night", assetId: "a-night" };

const body = (scene: ReturnType<typeof sceneWith>, live = true) =>
  renderToStaticMarkup(
    withSync(
      <TooltipProvider delayDuration={0} skipDelayDuration={0}>
        <MapToolBody
          scene={scene}
          live={live}
          onPut={() => {}}
          onShow={() => {}}
          onPick={() => {}}
        />
      </TooltipProvider>,
      live,
    ),
  );

const tags = (html: string, id: string) =>
  [...html.matchAll(new RegExp(`<[a-z]+[^>]*data-testid="${id}"[^>]*>`, "g"))].map((m) => m[0]);

describe("FR-MVAR-09 Map tool", () => {
  test("FR-MVAR-09 no variants: the empty line, Change map… and Add variant", () => {
    const html = body(sceneWith([]));
    expect(html).toContain(EMPTY_TEXT);
    expect(tags(html, "mvar-change-map")).toHaveLength(1);
    expect(tags(html, "mvar-change-map")[0]).not.toContain(' disabled=""');
    expect(tags(html, "mvar-add")[0]).not.toContain(' disabled=""');
    expect(tags(html, "mvar-list")).toEqual([]);
    // A locked map: Change map… off (setSceneMap refuses it), Add variant still on.
    const locked = body({ ...sceneWith([]), mapLocked: true });
    expect(tags(locked, "mvar-change-map")[0]).toContain(' disabled=""');
    expect(tags(locked, "mvar-add")[0]).not.toContain(' disabled=""');
  });

  test("FR-MVAR-09 variants: one row each with name, Show and remove; the shown one has the check and no remove", () => {
    const html = body(sceneWith([DAY, NIGHT], "v2"));
    expect(tags(html, "mvar-item").map((t) => t.match(/data-record-id="([^"]+)"/)?.[1])).toEqual([
      "v1",
      "v2",
    ]);
    expect(tags(html, "mvar-name").map((t) => t.match(/value="([^"]+)"/)?.[1])).toEqual([
      "Day",
      "Night",
    ]);
    const show = tags(html, "mvar-show");
    expect(show[0]).toContain('data-state="hidden"');
    expect(show[0]).not.toContain(' disabled=""');
    expect(show[1]).toContain('data-state="shown"');
    expect(show[1]).toContain(' disabled=""');
    const remove = tags(html, "mvar-remove");
    expect(remove[0]).not.toContain(' disabled=""');
    expect(remove[1]).toContain(' disabled=""');
    expect(html).not.toContain("mvar-change-map");
  });

  test("FR-MVAR-09 not live: every control off", () => {
    const html = body(sceneWith([DAY, NIGHT]), false);
    for (const id of ["mvar-add", "mvar-show", "mvar-remove", "mvar-name"]) {
      for (const t of tags(html, id)) expect(t).toContain(' disabled=""');
    }
  });

  test("FR-MVAR-09 Add variant and Change map… pick from the map picker (context map)", () => {
    const tree = captureTree(MapTool, { scene: sceneWith([DAY]) }, sampleLibrary());
    expect(findElement(tree, AssetPickerDialog)?.props.context).toBe("map");
  });
});
