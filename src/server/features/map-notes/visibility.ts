// Player visibility of map notes (FR-MAPN-11, -13). Reads record + viewer only. The scene gate runs
// before this: a player only reaches it for the shown battle scene or overview. A hidden note,
// its text and its image IDs never reach a player; Show = `upsert`, Hide = `delete`.
import type { MapNoteRecord } from "@shared/map-notes/schemas";
import type { Visibility } from "../../ws/records";

export const noteVisibility = (r: MapNoteRecord): Visibility => (r.hidden ? "hidden" : "full");
