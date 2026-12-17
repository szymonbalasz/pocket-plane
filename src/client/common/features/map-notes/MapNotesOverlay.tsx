// Map notes' shell overlay entry (MAPN §7): mounted for the page's life, both clients; renders the
// form, card, peek, menu and lightbox (`MapNotesPanels`, a lazy chunk) only while one is open, so
// the play page doesn't load them before a note is touched.
import { Suspense, useState } from "react";
import { lazyChunk } from "../../lib/lazy-chunk";
import { useMapNotesUi } from "./store";

const Panels = lazyChunk(
  () => import("./MapNotesPanels").then((m) => ({ default: m.MapNotesPanels })),
  "notice",
);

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
      <Panels />
    </Suspense>
  );
}
