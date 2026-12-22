import type { UpdateKind } from "@shared/product-updates/schemas";
import { Badge } from "../../components/ui/primitives";

/** "New" or "Changed" (FR-UPD-12), in the tab and the players' window alike. */
export const KindBadge = ({ kind }: { kind: UpdateKind }) => (
  <Badge variant={kind === "new" ? "default" : "secondary"}>
    {kind === "new" ? "New" : "Changed"}
  </Badge>
);
