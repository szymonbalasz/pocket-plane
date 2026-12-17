// Map notes' shell overlay entry (MAPN §7): mounted for the page's life, both clients; renders the
// form, card, peek, menu and lightbox (`MapNotesPanels`, a lazy chunk) only while one is open, so
// the play page doesn't load them before a note is touched.
import { Suspense, useState } from "react";
import { lazyChunk, loadChunk } from "../../lib/lazy-chunk";
import type { TrapParts } from "./MapNotesPanels";
import { useMapNotesUi } from "./store";

const Panels = lazyChunk(
  () => import("./MapNotesPanels").then((m) => ({ default: m.MapNotesPanels })),
  "notice",
);

// Traps (FR-TRAP-13–15): the DM's note trap parts, their own lazy chunk.
const TRAP_PARTS: TrapParts = {
  Fold: lazyChunk(
    () => import("../traps/NoteTrap").then((m) => ({ default: m.TrapFold })),
    "notice",
  ),
  CardRow: lazyChunk(
    () => import("../traps/NoteTrap").then((m) => ({ default: m.TrapCardRow })),
    "notice",
  ),
  load: () => loadChunk(() => import("../traps/NoteTrap"), { notice: true }),
};

export function MapNotesOverlay() {
  const open = useMapNotesUi(
    (s) =>
      s.form !== null ||
      s.card !== null ||
      s.peek !== null ||
      s.menu !== null ||
      s.lightbox !== null,
  );
  // Once loaded, stay mounted: the menu's close animation and focus return still run.
  const [seen, setSeen] = useState(false);
  if (open && !seen) setSeen(true);
  if (!seen && !open) return null;
  return (
    <Suspense fallback={null}>
      <Panels trap={TRAP_PARTS} />
    </Suspense>
  );
}
