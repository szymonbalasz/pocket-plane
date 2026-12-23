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

/** `sessions.merge`: `sessionId` is gone, all of it is `intoId`'s. */
export const SessionMerged = defineEvent({
  type: "SessionMerged",
  payload: z.strictObject({ sessionId: Id, intoId: Id }),
  logged: true,
  undoable: false,
});

/** `sessions.delete`. */
export const SessionDeleted = defineEvent({
  type: "SessionDeleted",
  payload: z.strictObject({ sessionId: Id }),
  logged: true,
  undoable: false,
});

/** `sessions.relink`: `id` = the loot entry, the fight, or the day itself; `sessionId` null = by date. */
export const SessionRelinked = defineEvent({
  type: "SessionRelinked",
  payload: z.strictObject({
    what: z.enum(["loot", "fight", "day"]),
    id: Id,
    sessionId: Id.nullable(),
  }),
  logged: true,
  undoable: false,
});

/** The first-start upgrade made a campaign's sessions (FR-SESS-19): how many it has now. */
export const SessionsMade = defineEvent({
  type: "SessionsMade",
  payload: z.strictObject({ sessions: z.int() }),
  logged: true,
  undoable: false,
});
