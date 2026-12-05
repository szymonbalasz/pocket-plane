// Map variants (MVAR §6.1, ADR-0082 context). No record type of its own: variants ride the DM's
// `scene` record (FR-MVAR-06); events reuse `SceneUpdated`.
import type { Feature } from "../../services";
import { putVariants, showVariant } from "./commands";

export const mapVariants: Feature = {
  name: "map-variants",
  register(r) {
    r.command(putVariants, { intent: true });
    r.command(showVariant, { intent: true });
  },
};
