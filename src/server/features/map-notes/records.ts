// Record type `map-note` (MAPN §9, protocol §213): `scope: "scene"`, `sceneOf` = the note's battle
// scene or overview (the resolver treats a shown overview as the active scene, protocol §190).
// Windowed for the DM as `overview-item`: the snapshot holds the shown thing's notes, others load
// with `sync.loadScene`.
import { MAP_NOTE_TYPE, MapNoteRecord } from "@shared/map-notes/schemas";
import { DM_WINDOW_ACTIVE_SCENE } from "@shared/protocol/scene-window";
import { defineRecordType } from "../../ws/records";
import { campaignNotes } from "./rows";
import { noteVisibility, redactNote } from "./visibility";

export const mapNoteRecordType = defineRecordType<MapNoteRecord>({
  type: MAP_NOTE_TYPE,
  scope: "scene",
  schema: MapNoteRecord,
  idOf: (r) => r.id,
  campaignOf: (r) => r.campaignId,
  sceneOf: (r) => r.sceneId,
  visibility: noteVisibility,
  redact: redactNote,
  dmWindow: DM_WINDOW_ACTIVE_SCENE,
  // ≤ 4,000 per campaign (FR-MAPN-08: 2,000 DM + 2,000 player).
  snapshot: ({ db }, v, scope) => campaignNotes(db, v.campaignId, scope),
});
