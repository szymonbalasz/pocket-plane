// Map notes' refusals as Toasts (MAPN §11): a note removed (or hidden) meanwhile is `not_found`,
// shown as "That map note was removed"; everything else as every map intent (`toastReject`).
import { toast } from "sonner";
import { IntentRejected } from "../../sync/connection";
import { toastReject } from "../scenes-map/intents";

export const NOTE_REMOVED = "That map note was removed";

export function toastNoteReject(err: unknown): void {
  if (err instanceof IntentRejected && err.code === "not_found") {
    toast.error(NOTE_REMOVED);
    return;
  }
  toastReject(err);
}
