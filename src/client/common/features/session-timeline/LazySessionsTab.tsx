// The Sessions tab as Party Manager's registry mounts it: its own lazy chunk, so neither client's
// first load carries it or the Notes parts it uses (NOTES §12).
import { Suspense } from "react";
import { Skeleton } from "../../components/ui/primitives";
import { lazyChunk } from "../../lib/lazy-chunk";

const Tab = lazyChunk(() => import("./SessionsTab"), "inline");

export const SessionsTab = () => (
  <Suspense fallback={<Skeleton className="m-1 h-9" />}>
    <Tab />
  </Suspense>
);
