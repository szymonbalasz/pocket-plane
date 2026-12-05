// FR-MVAR-09: the DM tool rail's Map tool (static renders of the popover body over a fake store;
// clicks and drag: e2e/map-variants.e2e.ts). The rules it uses: common `map-variants.test.tsx`.
import { describe, expect, test } from "bun:test";
import { sampleLibrary } from "@shared/assets-pipeline/sample-library";
import { TooltipProvider } from "@ui/components/ui/overlays";
import { Tip } from "@ui/components/ui/tip";
import { AssetPickerDialog } from "@ui/features/assets-pipeline/AssetPicker";
import {
  captureTree,
  findElement,
  stubImageForFile,
} from "@ui/features/assets-pipeline/picker-test-kit";
import { sceneWith, withSync } from "@ui/features/map-variants/test-kit";
import { isValidElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { EMPTY_TEXT, MapTool, MapToolBody } from "./MapTool";
import { MAP_TOOL_SECTIONS, type MapToolSection, railMarks } from "./map-tool-sections";

stubImageForFile();

const DAY = { id: "v1", name: "Day", assetId: "a-day" };
const NIGHT = { id: "v2", name: "Night", assetId: "a-night" };

const body = (
  scene: ReturnType<typeof sceneWith>,
  live = true,
  sections: readonly MapToolSection[] = [],
) =>
  renderToStaticMarkup(
    withSync(
      <TooltipProvider delayDuration={0} skipDelayDuration={0}>
        <MapToolBody
          scene={scene}
          live={live}
          onPut={() => {}}
          onShow={() => {}}
          onPick={() => {}}
          sections={sections}
        />
      </TooltipProvider>,
      live,
    ),
  );

const tags = (html: string, id: string) =>
  [...html.matchAll(new RegExp(`<[a-z]+[^>]*data-testid="${id}"[^>]*>`, "g"))].map((m) => m[0]);

/** Every `Tip`'s content in an element tree, depth-first (children props only). */
function tipContents(node: ReactNode): unknown[] {
  if (Array.isArray(node)) return node.flatMap(tipContents);
  if (!isValidElement(node)) return [];
  const props = node.props as { children?: ReactNode; content?: unknown };
  const here = node.type === Tip ? [props.content] : [];
  return [...here, ...tipContents(props.children)];
}

describe("FR-MVAR-09 Map tool", () => {
  test("FR-MVAR-09 the shown variant's remove is disabled with the Tooltip 'Show another variant first'", () => {
    const scene = sceneWith([DAY, NIGHT]);
    const tree = captureTree(
      MapToolBody,
      { scene, live: true, onPut: () => {}, onShow: () => {}, onPick: () => {}, sections: [] },
      sampleLibrary(),
    );
    expect(tipContents(tree)).toEqual([
      "Shown now",
      "Show another variant first",
      "Show Night",
      "Remove Night",
    ]);
  });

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

  test("FR-MVAR-09 sections registry: below the variants in order, given the scene and live; rail marks from railMark", () => {
    // Registered: player switches (FR-MVAR-29 as built).
    expect(MAP_TOOL_SECTIONS.map((x) => x.id)).toEqual(["players-see"]);
    const sections: MapToolSection[] = [
      {
        id: "second",
        order: 20,
        Section: ({ live }) => <p>two {String(live)}</p>,
      },
      {
        id: "first",
        order: 10,
        Section: ({ scene }) => <p>one {scene.mapVariants.length}</p>,
        railMark: (sc) => (sc.mapVariants.length > 1 ? "Two maps" : null),
      },
    ];
    const html = body(sceneWith([DAY, NIGHT]), true, sections);
    expect(tags(html, "mvar-section").map((t) => t.match(/data-record-id="([^"]+)"/)?.[1])).toEqual(
      ["first", "second"],
    );
    expect(html.indexOf("mvar-add")).toBeLessThan(html.indexOf("mvar-section"));
    expect(html).toContain("<p>one 2</p>");
    expect(html).toContain("<p>two true</p>");
    expect(railMarks(sceneWith([DAY, NIGHT]), sections)).toEqual(["Two maps"]);
    expect(railMarks(sceneWith([DAY]), sections)).toEqual([]);
    expect(railMarks(sceneWith([DAY, NIGHT]))).toEqual([]);
  });

  test("FR-MVAR-09 Add variant and Change map… pick from the map picker (context map)", () => {
    const tree = captureTree(MapTool, { scene: sceneWith([DAY]) }, sampleLibrary());
    expect(findElement(tree, AssetPickerDialog)?.props.context).toBe("map");
  });
});
