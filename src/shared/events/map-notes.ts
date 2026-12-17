// Domain events of map notes (MAPN §9, protocol §213). All logged; none undoable. Players get the
// record changes through the scene gate and FR-MAPN-11's visibility; the payload names IDs only.
import { z } from "zod";
import { defineEvent } from "./types";

const logged = <P extends z.ZodType>(type: string, payload: P) =>
  defineEvent({ type, payload, logged: true, undoable: false });

const notePayload = z.object({ sceneId: z.string(), noteId: z.string() }).strict();

export const MapNotePlaced = logged("MapNotePlaced", notePayload);
export const MapNoteUpdated = logged("MapNoteUpdated", notePayload);
export const MapNoteMoved = logged("MapNoteMoved", notePayload);
export const MapNoteVisibilitySet = logged("MapNoteVisibilitySet", notePayload);
export const MapNoteDeleted = logged("MapNoteDeleted", notePayload);
