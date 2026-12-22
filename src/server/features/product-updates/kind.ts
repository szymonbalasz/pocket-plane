// Notification kind `product-updates` (FR-UPD-16, -18): audience `all`, no action (a toast and a
// history row). The payload holds updates for everyone only: `upd.show` refuses a DM-only one.
import {
  PRODUCT_UPDATES_KIND,
  ProductUpdatesPayload,
  SHOW_PAYLOAD_BYTES_MAX,
} from "@shared/product-updates/schemas";
import { defineNotificationKind } from "../notifications/kind";

export const productUpdatesKind = defineNotificationKind({
  kind: PRODUCT_UPDATES_KIND,
  ownerSpec: "product-updates",
  payload: ProductUpdatesPayload,
  payloadMaxBytes: SHOW_PAYLOAD_BYTES_MAX,
  genericResolve: false,
});
