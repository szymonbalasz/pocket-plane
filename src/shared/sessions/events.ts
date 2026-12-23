// Domain events of sessions (SESS §9), registered by the feature (`r.event`). None undoable. Clients
// get only the filtered record changes, never these payloads.
import { z } from "zod";
import { defineEvent } from "../events/types";

const Id = z.string().min(1).max(64);

/** `sessions.save`, or a recap note joining its session: changes = every `session` it touched. */
export const SessionSaved = defineEvent({
  type: "SessionSaved",
  payload: z.strictObject({ sessionId: Id, created: z.boolean() }),
  logged: true,
  undoable: false,
});

/** `sessions.saveDmNote`: never the text. Changes = the `session-dm-note`. */
export const SessionDmNoteSaved = defineEvent({
  type: "SessionDmNoteSaved",
  payload: z.strictObject({ sessionId: Id, version: z.int() }),
  logged: true,
  undoable: false,
});

/**
 * Derived parts of `session` records moved on without a command of the DM's: a stretch began, a line
 * was hidden, loot was hidden with its stronghold. Not logged: nothing stored changed.
 */
export const SessionsRefreshed = defineEvent({
  type: "SessionsRefreshed",
  payload: z.strictObject({ sessionIds: z.array(Id) }),
  logged: false,
  undoable: false,
});
