// The tokens as the canvas draws them: the records under this client's optimistic moves (FR-MAP-15),
// what a blind player's layers may read (FR-FOG-36), and when others' drag previews are dropped
// (FR-MAP-40).

import { tokenDrawOrder } from "@shared/scenes-map/geometry";
import type { SceneView, TokenView } from "@shared/scenes-map/schemas";
import { useEffect, useMemo, useRef, useState } from "react";
import { useEventFrame, useSync } from "../../sync/store";
import { blindStore, isBlind } from "../fog-of-war/blind";
import type { ShownTokens } from "./canvas-now";
import { subscribeOverlays } from "./decorations";
import { clearPreviews, type PreviewStore, prunePreviews, tokenIdsOf } from "./drag-preview";
import type { DragProbe } from "./drag-probe";
import {
  clearOverlay,
  emptyOverlay,
  isSnapshotStore,
  type MoveOverlay,
  shownCell,
} from "./overlay";
import { tokenOverlays } from "./token-overlays";

export function useShownTokens(
  held: {
    client: "dm" | "player";
    scene: SceneView;
    tokens: readonly TokenView[];
    myPlayerId: string | null;
  },
  previews: PreviewStore,
  probe: DragProbe,
): ShownTokens {
  const { client, scene, tokens, myPlayerId } = held;
  // ---- optimistic move overlay (FR-MAP-15): any snapshot drops it ----
  const [overlay, setOverlay] = useState<MoveOverlay>(emptyOverlay);
  const overlayRef = useRef(overlay);
  overlayRef.current = overlay;
  const store = useSync((s) => s.store);
  const storeRef = useRef(store);
  storeRef.current = store;
  const prevStore = useRef(store);
  useEffect(() => {
    if (isSnapshotStore(prevStore.current, store)) {
      setOverlay(clearOverlay());
      clearPreviews(previews);
      probe.snapshot();
    }
    prevStore.current = store;
  }, [store, previews, probe]);
  // FR-FOG-36: a blind player draws no other placer's templates, pings or laser (fog-of-war).
  const blind = client === "player" && isBlind(store, scene.id, myPlayerId);
  const blindRef = useRef(blind);
  blindRef.current = blind;
  const layerStore = useMemo(
    () => (blind ? blindStore(store, myPlayerId) : store),
    [blind, store, myPlayerId],
  );

  // ---- drag previews (FR-MAP-40): dropped on a `token` change, a scene switch or 3 s silence ----
  useEventFrame((f) => {
    clearPreviews(previews, tokenIdsOf(f.changes));
  });
  // biome-ignore lint/correctness/useExhaustiveDependencies: a scene switch drops every preview.
  useEffect(() => {
    clearPreviews(previews);
    probe.clear();
  }, [scene.id, previews, probe]);
  useEffect(() => {
    const id = setInterval(() => prunePreviews(previews, performance.now()), 250);
    return () => clearInterval(id);
  }, [previews]);

  // ---- FR-MAP-49: an overlay's client-only state (e.g. a cue timer) re-runs decorations ----
  const [, setOverlayRev] = useState(0);
  useEffect(() => subscribeOverlays(tokenOverlays, () => setOverlayRev((n) => n + 1)), []);

  const shown = useMemo(
    () => tokens.map((t) => shownCell(overlay, t)).sort(tokenDrawOrder),
    [tokens, overlay],
  );

  return { overlayRef, setOverlay, storeRef, blind, blindRef, layerStore, shown };
}
