// Incoming map signals (FR-MAP-25): pings, pulls, lasers and others' token drags, only for the scene
// this client shows. A blind player draws none of the first three (FR-FOG-36).
import { DragData, LaserData, MAP_SIGNALS, PingData } from "@shared/scenes-map/schemas";
import { useSignal } from "../../sync/store";
import { centreOn } from "./camera";
import type { CanvasNow, FitCamera, ShownTokens } from "./canvas-now";
import { type PreviewStore, receiveDrag } from "./drag-preview";
import { signalForShownScene } from "./overlay";
import { addPing, addTrailPoints, type PointerStore, senderKey } from "./pointers";

export function useMapSignals(
  shown: { client: "dm" | "player"; sceneId: string; size: { w: number; h: number } },
  { pointers, previews }: { pointers: PointerStore; previews: PreviewStore },
  { setCam, onCamera }: FitCamera,
  { blindRef }: ShownTokens,
  { tokensRef, dragRef }: CanvasNow,
) {
  const { client, sceneId, size } = shown;
  const signalsFor = (data: unknown, schema: typeof PingData) => {
    const d = schema.safeParse(data);
    return d.success && signalForShownScene(d.data, sceneId) ? d.data : null;
  };
  useSignal(MAP_SIGNALS.ping, (s) => {
    const d = signalsFor(s.data, PingData);
    if (d && !blindRef.current) addPing(pointers, d.x, d.y, s.from, performance.now());
  });
  useSignal(MAP_SIGNALS.pull, (s) => {
    const d = signalsFor(s.data, PingData);
    if (!d) return;
    if (!blindRef.current) addPing(pointers, d.x, d.y, s.from, performance.now());
    // Forced recentre, zoom unchanged; players may pan away (OQ-MAP-08).
    if (client !== "player") return;
    setCam((c) => centreOn(c, d, size));
    onCamera("pull");
  });
  useSignal(MAP_SIGNALS.laser, (s) => {
    const d = LaserData.safeParse(s.data);
    if (!d.success || !signalForShownScene(d.data, sceneId) || blindRef.current) return;
    addTrailPoints(
      pointers,
      senderKey(s.from),
      s.from,
      d.data.points,
      d.data.end ?? false,
      performance.now(),
    );
  });
  useSignal(MAP_SIGNALS.drag, (s) => {
    const d = DragData.safeParse(s.data);
    if (!d.success) return;
    receiveDrag(
      previews,
      d.data,
      {
        sceneId,
        hasToken: (id) => tokensRef.current.some((t) => t.id === id),
        draggingId: dragRef.current?.tokenId ?? null,
      },
      performance.now(),
    );
  });
}
