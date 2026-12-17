// Player visibility of map notes (FR-MAPN-11, -13). Reads record + viewer only. The scene gate runs
// before this: a player only reaches it for the shown battle scene or overview. A hidden note,
// its text and its image IDs never reach a player; Show = `upsert`, Hide = `delete`.
// *(Traps)* FR-TRAP-14: a shown note reaches a player redacted, with no `trap` key at all.
import type { MapNoteRecord } from "@shared/map-notes/schemas";
import type { Visibility } from "../../ws/records";

export const noteVisibility = (r: MapNoteRecord): Visibility => (r.hidden ? "hidden" : "redacted");

/** FR-TRAP-14: the player's record: every field but `trap`. */
export function redactNote(r: MapNoteRecord): Omit<MapNoteRecord, "trap"> {
  const { trap: _trap, ...rest } = r;
  return rest;
}
