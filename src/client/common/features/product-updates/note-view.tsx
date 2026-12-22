// View of kind `product-updates` (FR-UPD-18), both clients: the text and an Open button (client
// only, not an action) that shows them in the What's new window: how a player who was away reads it.
import type { NotificationRecord } from "@shared/notifications/schemas";
import { PRODUCT_UPDATES_KIND } from "@shared/product-updates/schemas";
import { MegaphoneIcon } from "lucide-react";
import { Button } from "../../components/ui/button";
import { defineNotificationView } from "../notifications/views";
import { useOpenUpdates } from "./open";
import { shownOf } from "./runtime";

function ProductUpdates({ notification: n }: { notification: NotificationRecord }) {
  const open = useOpenUpdates();
  const shown = shownOf(n);
  return (
    <span className="flex flex-col items-start gap-1">
      <span>{n.text}</span>
      {shown ? (
        <Button
          size="sm"
          variant="ghost"
          className="h-6 px-1.5"
          data-testid="note-product-updates-open"
          onClick={() => open(shown)}
        >
          Open
        </Button>
      ) : null}
    </span>
  );
}

export const productUpdatesView = defineNotificationView({
  kind: PRODUCT_UPDATES_KIND,
  icon: MegaphoneIcon,
  render: ProductUpdates,
});
