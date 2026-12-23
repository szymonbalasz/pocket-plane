// A change of a note's text by the server (ADR-0078 "Rename rewrite"): a rename's links (FR-NOTES-11),
// two recaps joined, an old title kept as a heading (FR-SESS-11, -17). It takes the same path as a push:
// a `note_change` row, `note.version` + 1, folding, the link rows and a `NoteEdited` event, so open
// editors receive it in `notes.updates` like anyone's typing (not in their undo history) and the search
// cache sees it. It doesn't move the note's "who · when".
import { ChangeSet, type ChangeSpec } from "@codemirror/state";
import { NOTES_FOLD_EVERY, type NoteUpdate } from "@shared/linked-notes/collab";
import { NoteEdited } from "@shared/linked-notes/events";
import { fold } from "@shared/search/match";
import { eq } from "drizzle-orm";
import type { CommandEnv } from "../../commands/commands";
import { note, noteChange } from "../../db/schema";
import { loadText, pruneChanges } from "./collab";
import { syncLinks } from "./links";
import type { NoteRow } from "./rows";

/** The editor ID of server-authored changes (no client may bind it, N2). */
export const SERVER_EDITOR = "server";

/** Applies `spec` to the text of `row` (read in this transaction) in the caller's transaction. */
export function editByServer(env: CommandEnv, row: NoteRow, spec: ChangeSpec): void {
  const text = loadText(env.tx, row);
  const cs = ChangeSet.of(spec, text.length);
  const body = cs.apply(text).toString();
  const updates: NoteUpdate[] = [
    { clientId: SERVER_EDITOR, changes: cs.toJSON() as NoteUpdate["changes"] },
  ];
  const { id, version } = row;
  const next = version + 1;
  env.tx
    .insert(noteChange)
    .values({
      noteId: id,
      version,
      clientId: SERVER_EDITOR,
      changes: updates,
      at: env.ctx.clock.iso(),
    })
    .run();
  const folds = next - row.bodyVersion >= NOTES_FOLD_EVERY;
  env.tx
    .update(note)
    .set({ version: next, ...(folds ? { body, bodyFold: fold(body), bodyVersion: next } : {}) })
    .where(eq(note.id, id))
    .run();
  if (folds) pruneChanges(env.tx, id, next);
  const linksChanged = syncLinks(env.tx, id, body);
  env.emit({
    type: NoteEdited.type,
    campaignId: row.campaignId,
    payload: {
      noteId: id,
      from: version,
      clientId: SERVER_EDITOR,
      updates,
      ...(linksChanged ? { linksChanged: true as const } : {}),
    },
    changes: [],
  });
}
