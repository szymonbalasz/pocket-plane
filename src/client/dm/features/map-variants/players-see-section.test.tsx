// FR-MVAR-29 as built (integrator ruling): the four player switches are the Map tool's "Players
// see" section (registry entry `players-see`), below the variants; the Map rail button is marked
// (dot, label in its Tooltip) while any switch is off. Static renders of the popover body.
import { describe, expect, test } from "bun:test";
import { TooltipProvider } from "@ui/components/ui/overlays";
import { stubImageForFile } from "@ui/features/assets-pipeline/picker-test-kit";
import { sceneWith, withSync } from "@ui/features/map-variants/test-kit";
import { renderToStaticMarkup } from "react-dom/server";
import { MapToolBody } from "./MapTool";
import { MAP_TOOL_SECTIONS, railMarks } from "./map-tool-sections";

stubImageForFile();

const DAY = { id: "v1", name: "Day", assetId: "a-day" };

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
          sections={MAP_TOOL_SECTIONS}
        />
      </TooltipProvider>,
      live,
    ),
  );

describe("FR-MVAR-29 Players see in the Map tool (DM)", () => {
  test("FR-MVAR-29 the section sits below the variants with the label and four Switches; disabled while not live", () => {
    const html = body({ ...sceneWith([DAY]), playersProps: false });
    expect(html).toMatch(
      /<section[^>]*data-testid="mvar-section"[^>]*data-record-id="players-see"/,
    );
    expect(html.indexOf("mvar-add")).toBeLessThan(html.indexOf("mvar-switches"));
    expect(html).toContain('data-label="Players see: 3 / 4"');
    const switches = [...html.matchAll(/<button[^>]*data-testid="mvar-switch"[^>]*>/g)].map(
      (m) => m[0],
    );
    expect(switches.map((t) => t.match(/data-value="(\w+)"/)?.[1])).toEqual([
      "fog",
      "tokens",
      "props",
      "structure",
    ]);
    expect(switches[2]).toContain('data-state="unchecked"');
    expect(switches.every((t) => !t.includes(' disabled=""'))).toBe(true);
    const offline = body(sceneWith([DAY]), false);
    expect(offline.match(/<button[^>]*data-testid="mvar-switch"[^>]*>/)?.[0]).toContain(
      ' disabled=""',
    );
  });

  test("FR-MVAR-29 rail mark: 'Players see: n / 4' while a switch is off; none when all on", () => {
    expect(railMarks(sceneWith([DAY]))).toEqual([]);
    expect(railMarks({ ...sceneWith([]), playersFog: false, playersTokens: false })).toEqual([
      "Players see: 2 / 4",
    ]);
  });
});
