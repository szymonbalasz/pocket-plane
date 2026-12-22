// The note dialogs: New note / Rename and Delete. Apart from the pane, so a list that only renames
// loads no editor (FR-TLINE-08).
import {
  NOTE_CATEGORIES,
  NOTE_CATEGORY_LABEL,
  type NoteCategory,
  type NoteRecord,
} from "@shared/linked-notes/schemas";
import { isNoteTitle, NOTE_TITLE_MAX } from "@shared/linked-notes/titles";
import { useEffect, useState } from "react";
import { Button } from "../../components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "../../components/ui/controls";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "../../components/ui/overlays";
import { Input } from "../../components/ui/primitives";
import { useIntent, useLive } from "./intent";
import { notesUi } from "./ui";

/**
 * New note / Rename: a title (FR-NOTES-02), refused inline on a clash or a cap. New also asks for
 * one of the eight categories, none picked first (FR-NOTES-25).
 */
export function TitleDialog({
  open,
  onOpenChange,
  note,
}: {
  open: boolean;
  onOpenChange(o: boolean): void;
  /** Rename this note; absent → New note. */
  note?: NoteRecord;
}) {
  const live = useLive();
  const intent = useIntent();
  const [title, setTitle] = useState(note?.title ?? "");
  const [category, setCategory] = useState<NoteCategory | null>(null);
  /** r1: Enter in the title with no category picked says so. */
  const [askCategory, setAskCategory] = useState(false);
  useEffect(() => {
    if (open) {
      setTitle(note?.title ?? "");
      setCategory(null);
      setAskCategory(false);
      intent.setError(null);
    }
  }, [open, note?.title, intent.setError]);
  const clean = title.trim();
  const valid = isNoteTitle(clean) && (note !== undefined || category !== null);
  const save = async () => {
    if (note) {
      if (await intent.send("notes.rename", { noteId: note.id, title: clean })) onOpenChange(false);
      return;
    }
    const r = await intent.send<{ noteId: string }>("notes.create", { title: clean, category });
    if (r) {
      notesUi.getState().select(r.result.noteId);
      onOpenChange(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-w-sm"
        data-testid={note ? "notes-rename-dialog" : "notes-new-dialog"}
      >
        <DialogTitle>{note ? "Rename note" : "New note"}</DialogTitle>
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (valid) void save();
          }}
        >
          <Input
            data-testid={note ? "notes-title-input" : "notes-new-title"}
            aria-label="Title"
            placeholder="Title"
            autoFocus
            value={title}
            maxLength={NOTE_TITLE_MAX + 20}
            onChange={(e) => {
              setTitle(e.target.value);
              intent.setError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !note && category === null) {
                e.preventDefault();
                setAskCategory(true);
              }
            }}
          />
          {clean !== "" && !isNoteTitle(clean) && (
            <p className="text-xs text-muted-foreground">
              1–{NOTE_TITLE_MAX} characters, no [[, ]], | or line break
            </p>
          )}
          {/* r1: the kit's segmented control (its on / off looks in every theme): one Tab stop,
              the arrows move between the eight; none picked first. */}
          {!note && (
            <ToggleGroup
              type="single"
              aria-label="Category"
              className="grid w-full grid-cols-4"
              data-testid="notes-new-categories"
              value={category ?? ""}
              onValueChange={(v) => {
                if (v === "") return; // the picked one stays picked
                setCategory(v as NoteCategory);
                setAskCategory(false);
                intent.setError(null);
              }}
            >
              {NOTE_CATEGORIES.map((c) => (
                <ToggleGroupItem
                  key={c}
                  value={c}
                  className="rounded-none px-1"
                  data-testid="notes-category-pick"
                  data-category={c}
                >
                  {NOTE_CATEGORY_LABEL[c]}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          )}
          {!note && askCategory && category === null && (
            <p role="alert" className="text-xs text-destructive" data-testid="notes-category-hint">
              Pick a category
            </p>
          )}
          {intent.error && (
            <p role="alert" className="text-xs text-destructive" data-testid="notes-title-error">
              {intent.error}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              data-testid="notes-title-save"
              disabled={!live || intent.busy || !valid || clean === note?.title}
            >
              {note ? "Rename" : "Create"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** FR-NOTES-04: Delete asks first; the note goes to the Recycle bin. */
export function DeleteDialog({
  note,
  open,
  onOpenChange,
}: {
  note: NoteRecord;
  open: boolean;
  onOpenChange(o: boolean): void;
}) {
  const live = useLive();
  const intent = useIntent();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent role="alertdialog" className="max-w-sm" data-testid="notes-delete-dialog">
        <DialogTitle>Delete note</DialogTitle>
        <DialogDescription>
          “{note.title}” moves to the Recycle bin. Anyone can restore it from there.
        </DialogDescription>
        {intent.error && (
          <p role="alert" className="text-xs text-destructive" data-testid="notes-delete-error">
            {intent.error}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            data-testid="notes-delete-confirm"
            disabled={!live || intent.busy}
            onClick={async () => {
              if (await intent.send("notes.delete", { noteId: note.id })) {
                onOpenChange(false);
                if (notesUi.getState().selected === note.id) notesUi.getState().select(null);
              }
            }}
          >
            Delete
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
