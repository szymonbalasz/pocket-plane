// Creatures window row action **Delete…** (FR-ENT-14, 2026-12-19): on custom monster rows that
// aren't pets (imported, characters and pets never). A confirm Dialog → `DELETE
// /api/entities/:id`; the row leaves the list from sync. A refusal ("… is still used: a token on
// Gate. Remove those first.") shows inline (`ent-delete-error`) and the dialog stays open.
import type { DeleteEntityResponse } from "@shared/entities/schemas";
import { ApiError, NETWORK_STATUS } from "@ui/api";
import { Button } from "@ui/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Tooltip,
} from "@ui/components/ui/overlays";
import { loadChunk } from "@ui/lib/lazy-chunk";
import { Trash2Icon } from "lucide-react";
import { useState } from "react";
import type { CreatureAction } from "./creature-actions";
import type { CreatureRow } from "./list";

/** FR-ENT-14: deletable = a custom monster (campaign row), not a pet. */
export const canDelete = (row: Pick<CreatureRow, "kind" | "readOnly" | "pet">) =>
  row.kind === "monster" && !row.readOnly && row.pet === null;

export const DELETE_LOST = "Connection lost: check the Creatures list before trying again";

async function deleteEntity(id: string) {
  const { api, dmCall } = await loadChunk(() => import("../campaign-management/session"), {
    notice: true,
  });
  return dmCall<DeleteEntityResponse>(api.api.entities[":id"].$delete({ param: { id } }));
}

export function DeleteCreatureDialog({
  open,
  onOpenChange,
  row,
}: {
  open: boolean;
  onOpenChange(open: boolean): void;
  row: Pick<CreatureRow, "id" | "name">;
}) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const change = (next: boolean) => {
    if (!next) setError(null);
    onOpenChange(next);
  };
  const confirm = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await deleteEntity(row.id);
      change(false);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.status === NETWORK_STATUS
            ? DELETE_LOST
            : err.message
          : "Something went wrong",
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogContent data-testid="ent-delete-dialog" data-record-id={row.id} className="max-w-md">
        <DialogHeader>
          <DialogTitle>Delete {row.name}?</DialogTitle>
          <DialogDescription>
            This can't be undone. Its NPC sheet, rule triggers and macros go with it. A creature
            with tokens, in an encounter or that has been in a fight can't be deleted.
          </DialogDescription>
        </DialogHeader>
        {error !== null && (
          <p data-testid="ent-delete-error" role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button
            type="button"
            variant="ghost"
            data-testid="ent-delete-cancel"
            onClick={() => change(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            data-testid="ent-delete-confirm"
            disabled={busy}
            onClick={() => void confirm()}
          >
            Delete
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DeleteAction({ row }: { row: CreatureRow }) {
  const [open, setOpen] = useState(false);
  if (!canDelete(row)) return null;
  return (
    <>
      <Tooltip content="Delete…">
        <Button
          size="icon"
          variant="ghost"
          className="size-6"
          data-testid="ent-delete"
          data-record-id={row.id}
          aria-label={`Delete ${row.name}`}
          onClick={() => setOpen(true)}
        >
          <Trash2Icon className="size-3.5" />
        </Button>
      </Tooltip>
      <DeleteCreatureDialog open={open} onOpenChange={setOpen} row={row} />
    </>
  );
}

export const deleteCreatureAction: CreatureAction = {
  placement: "row",
  id: "ent.delete",
  component: DeleteAction,
};
