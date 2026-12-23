// FR-NOTES-11 (slice N6, ADR-0078 "Rename rewrite"): a rename rewrites `[[Old]]` → `[[New]]` and
// `[[Old|label]]` → `[[New|label]]` in every note of the campaign linking to the old folded title,
// binned notes included, inside the rename's own transaction, one server-authored change per note.
import { parseLinks } from "@shared/linked-notes/links";
import { and, eq } from "drizzle-orm";
import type { CommandEnv } from "../../commands/commands";
import { note, noteLink } from "../../db/schema";
import { loadText } from "./collab";
import { getNoteRow } from "./rows";
import { editByServer } from "./server-edit";

/** A link's new text: the new title, its label kept. */
export const renamedLink = (title: string, label: string | null) =>
  label === null ? `[[${title}]]` : `[[${title}|${label}]]`;

/**
 * Rewrites every link to `oldFold` in campaign `cid` to `newTitle`. Returns the rewritten notes'
 * IDs. Runs inside the caller's transaction (the rename): all of it commits, or none.
 */
export function rewriteLinks(
  env: CommandEnv,
  cid: string,
  oldFold: string,
  newTitle: string,
): string[] {
  const linking = env.tx
    .selectDistinct({ id: note.id })
    .from(noteLink)
    .innerJoin(note, eq(note.id, noteLink.noteId))
    .where(and(eq(noteLink.targetFold, oldFold), eq(note.campaignId, cid)))
    .all();
  const done: string[] = [];
  for (const { id } of linking) {
    const row = getNoteRow(env.tx, cid, id);
    if (!row) continue;
    const links = parseLinks(loadText(env.tx, row).toString()).filter((l) => l.fold === oldFold);
    if (links.length === 0) continue;
    editByServer(
      env,
      row,
      links.map((l) => ({ from: l.from, to: l.to, insert: renamedLink(newTitle, l.label) })),
    );
    done.push(id);
  }
  return done;
}
