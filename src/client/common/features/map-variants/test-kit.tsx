// Test support for map variants on the client (not a test file): a DM scene record with variants
// and a fake sync store for static renders of components reading it (AssetImg).
import { lazyAfterSnapshot } from "@shared/protocol/lazy";
import { emptyStore } from "@shared/protocol/store";
import type { SceneRecord } from "@shared/scenes-map/schemas";
import type { ReactNode } from "react";
import { createStore } from "zustand";
import { SyncContext, type SyncState } from "../../sync/store";

export const sceneWith = (
  variants: { id: string; name: string; assetId: string }[],
  shown: string | null = variants[0]?.id ?? null,
): SceneRecord => ({
  id: "s1",
  campaignId: "c1",
  folderId: null,
  position: 0,
  seq: 1,
  name: "Harbour",
  mapAssetId: variants.find((v) => v.id === shown)?.assetId ?? "a-day",
  mapWidth: 1400,
  mapHeight: 980,
  gridCellSize: 70,
  gridOffsetX: 0,
  gridOffsetY: 0,
  gridVisible: true,
  gridColor: "#000000",
  gridOpacity: 0.5,
  mapLocked: false,
  active: true,
  mapVariants: variants,
  shownVariantId: shown,
  playersFog: true,
  playersTokens: true,
  playersProps: true,
  playersStructure: true,
  createdAt: "t",
  updatedAt: "t",
});

/** `node` inside a fake DM sync store (live or not). */
export function withSync(node: ReactNode, live = true): ReactNode {
  const sync = createStore<SyncState>()(
    () =>
      ({
        state: live ? "live" : "offline",
        store: { ...emptyStore(), you: { campaignId: "c1", role: "dm", playerId: null } },
        notLiveSince: null,
        everLive: true,
        viewAs: { loading: null },
        lazy: lazyAfterSnapshot(0),
        connection: { sendIntent: () => Promise.resolve({}) },
      }) as unknown as SyncState,
  );
  return <SyncContext.Provider value={sync}>{node}</SyncContext.Provider>;
}
