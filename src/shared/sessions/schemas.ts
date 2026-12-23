// Sessions (SESS §8, §9, ADR-0084): records `session` and `session-dm-note`, the DM's intents and the
// refusal texts. Rules: `rules.ts`, names: `names.ts`.
import { NOTE_BODY_MAX_BYTES, NoteTitle } from "@shared/linked-notes/schemas";
import { Day } from "@shared/session-timeline/days";
import { z } from "zod";

export const SESSION_TYPE = "session";
export const SESSION_DM_NOTE_TYPE = "session-dm-note";

export const SESSIONS_INTENTS = {
  save: "sessions.save",
  saveDmNote: "sessions.saveDmNote",
  relink: "sessions.relink",
  setRecap: "sessions.setRecap",
  days: "sessions.days",
  merge: "sessions.merge",
  delete: "sessions.delete",
} as const;

export const SESSION_NOT_FOUND = "Session not found";
/** FR-SESS-02 (the spec gives no wording; as a note title's clash). */
export const SESSION_NAME_CLASH = "A session with that name exists";
/** FR-SESS-18. */
export const DM_NOTE_CHANGED = "This note was changed somewhere else";
export const DM_NOTE_TOO_BIG = "The DM note is full";
/** FR-SESS-01: "Session 38 is already on 6 Dec". */
export const dateTaken = (name: string, day: string) => `${name} is already on ${day}`;
/** §9: to the DM only; a player gets `SESSION_NOT_FOUND`. */
export const notPlayedYet = (name: string) => `${name} hasn't been played yet`;
/** Refusals the spec gives no wording for (FR-SESS-11, -13, -17). */
export const MERGE_INTO_ITSELF = "Pick another session";
export const RECAPS_TOO_BIG = "The two recaps together are too long (32 KiB)";
export const DM_NOTES_TOO_BIG = "The two DM notes together are too long (32 KiB)";
export const RECAP_TOO_BIG = "The note is too full to keep its title as a heading";
export const hasRecap = (name: string) => `${name} already has a recap`;
export const NOT_A_SESSION_NOTE = "Only a Session note can be a recap";
export const NOTE_IS_OTHERS_RECAP = "That note is another session's recap";
export const HIDDEN_LOOT = "Players can't see this loot";
export const FIGHT_NOT_STARTED = "That fight hasn't started";
export const NO_PLAY_THAT_DAY = "Nothing was rolled that day";

const Id = z.string().min(1).max(64);

const SessionDaySchema = z.strictObject({ day: Day, startsAt: z.string().nullable() });
const PlayRangeSchema = z.strictObject({ fromN: z.int(), toN: z.int().nullable() });

const viewFields = {
  id: z.string(),
  name: z.string(),
  date: Day,
  recapNoteId: z.string().nullable(),
  /** Its date first, then its linked days. `startsAt`: when the day begins on the server. */
  days: z.array(SessionDaySchema),
  /** Times of loot players can see that the DM moved here: items awarded with it take this label. */
  movedLoot: z.array(z.string()),
  /** Its stretches, clipped to the lines this viewer sees. */
  play: z.array(PlayRangeSchema),
};

/** `session` as players get it. */
export const PlayerSessionView = z.strictObject(viewFields);
export type PlayerSessionView = z.infer<typeof PlayerSessionView>;

/** `session` as the DM gets it: `upcoming` only when true (FR-SESS-08). */
export const SessionView = z.strictObject({ ...viewFields, upcoming: z.literal(true).optional() });
export type SessionView = z.infer<typeof SessionView>;

/** The server's copy: both views, worked out together. Never on a wire. */
export const SessionRecord = z.strictObject({
  id: z.string(),
  campaignId: z.string(),
  upcoming: z.boolean(),
  dm: SessionView,
  player: PlayerSessionView,
});
export type SessionRecord = z.infer<typeof SessionRecord>;

/** `session-dm-note` (id = the session's), DM only. */
export const SessionDmNoteView = z.strictObject({
  id: z.string(),
  text: z.string(),
  version: z.int(),
});
export type SessionDmNoteView = z.infer<typeof SessionDmNoteView>;
export const SessionDmNoteRecord = SessionDmNoteView.extend({ campaignId: z.string() });
export type SessionDmNoteRecord = z.infer<typeof SessionDmNoteRecord>;

/** `sessions.save` (FR-SESS-09, -10): no `id` = new, with the suggested name and today. */
export const SaveSessionIntent = z.strictObject({
  id: Id.optional(),
  name: NoteTitle.optional(),
  date: Day.optional(),
});
export type SaveSessionInput = z.input<typeof SaveSessionIntent>;
export interface SaveSessionResult {
  sessionId: string;
}

/** `sessions.saveDmNote` (FR-SESS-18): `version` = the one the text was typed on. */
export const SaveDmNoteIntent = z.strictObject({
  id: Id,
  version: z.int().min(0),
  text: z.string().refine((t) => new TextEncoder().encode(t).length <= NOTE_BODY_MAX_BYTES, {
    message: DM_NOTE_TOO_BIG,
  }),
});
export type SaveDmNoteInput = z.input<typeof SaveDmNoteIntent>;
export interface SaveDmNoteResult {
  version: number;
}

const Target = Id.nullable();

/**
 * `sessions.relink` (FR-SESS-13): moves one loot entry, fight or day to a session; null = by date
 * again (a day: no link, left set aside). Exactly one of `loot` / `fight` / `day`.
 */
export const RelinkSessionIntent = z.union([
  z.strictObject({ loot: Id, sessionId: Target }),
  z.strictObject({ fight: Id, sessionId: Target }),
  z.strictObject({ day: Day, sessionId: Target }),
]);
export type RelinkSessionInput = z.input<typeof RelinkSessionIntent>;

/** `sessions.setRecap` (FR-SESS-17): a Session note becomes the recap; null = Take off session. */
export const SetSessionRecapIntent = z.strictObject({ id: Id, noteId: Id.nullable() });
export type SetSessionRecapInput = z.input<typeof SetSessionRecapIntent>;

/** `sessions.merge` (FR-SESS-11): `id` goes into `intoId` and is gone. */
export const MergeSessionIntent = z.strictObject({ id: Id, intoId: Id });
export type MergeSessionInput = z.input<typeof MergeSessionIntent>;

/** `sessions.delete` (FR-SESS-12). */
export const DeleteSessionIntent = z.strictObject({ id: Id });
export type DeleteSessionInput = z.input<typeof DeleteSessionIntent>;

/** `sessions.days`: the days with play that are in no session, newest first. */
export const SessionDaysIntent = z.strictObject({});
/** `players` = how many players have a public line that day; 0 = the DM only. */
export const LooseDay = z.strictObject({ day: Day, lines: z.int(), players: z.int() });
export type LooseDay = z.infer<typeof LooseDay>;
export const SessionDaysResult = z.strictObject({
  days: z.array(LooseDay),
  /** The first-start upgrade of this campaign failed; it is tried again at the next start (FR-SESS-19). */
  upgradeFailed: z.literal(true).optional(),
});
export type SessionDaysResult = z.infer<typeof SessionDaysResult>;
