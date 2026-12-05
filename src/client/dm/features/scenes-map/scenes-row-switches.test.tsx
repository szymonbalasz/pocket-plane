// FR-MVAR-29: the Scenes window marks a scene with any player switch off with a small eye-off
// icon (named by its "Players see" label); a scene with all four on has none.
import { describe, expect, test } from "bun:test";
import { emptyStore } from "@shared/protocol/store";
import { SCENE_TYPE, type SceneRecord } from "@shared/scenes-map/schemas";
import { TooltipProvider } from "@ui/components/ui/overlays";
import { SyncContext, type SyncState } from "@ui/sync/store";
import { renderToStaticMarkup } from "react-dom/server";
import { createStore } from "zustand";
import { ScenesBody } from "./scenes-window";

const on = { playersFog: true, playersTokens: true, playersProps: true, playersStructure: true };
const scene = (id: string, name: string, seq: number, s: Partial<SceneRecord> = {}) =>
  ({ id, name, seq, active: false, folderId: null, ...on, ...s }) as SceneRecord;

function render(records: Record<string, SceneRecord>) {
  const store = createStore<SyncState>()(
    () =>
      ({
        state: "live",
        everLive: true,
        store: {
          ...emptyStore(),
          you: { campaignId: "c1", role: "dm", playerId: null },
          records: { [SCENE_TYPE]: records },
        },
        lazy: {},
        connection: { load: () => null, retryLoad: () => null },
      }) as unknown as SyncState,
  );
  return renderToStaticMarkup(
    <SyncContext.Provider value={store}>
      <TooltipProvider delayDuration={0} skipDelayDuration={0}>
        <ScenesBody />
      </TooltipProvider>
    </SyncContext.Provider>,
  );
}

const row = (html: string, id: string) =>
  html.match(new RegExp(`<li data-testid="map-scene-row" data-record-id="${id}".*?</li>`))?.[0] ??
  "";

describe("FR-MVAR-29 Scenes window eye-off icon", () => {
  test("FR-MVAR-29 a scene with a switch off shows the icon, named by its label; all on: none", () => {
    const html = render({
      town: scene("town", "Town", 1),
      roof: scene("roof", "Rooftops", 2, { playersTokens: false, playersFog: false }),
    });
    expect(row(html, "town")).not.toContain("mvar-scene-off-icon");
    const r = row(html, "roof");
    expect(r).toContain('data-testid="mvar-scene-off-icon"');
    expect(r).toContain('aria-label="Players see: 2 / 4"');
  });
});
