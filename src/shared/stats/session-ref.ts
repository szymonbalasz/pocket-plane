// How a session is asked for and named by stats and recap (SESS FR-SESS-20, §9): the inputs' two ways
// to name one, a notification's reference to its session, and the label "Session 38 · 6 Dec".
import { Day, dayText, dayWithYear } from "@shared/session-timeline/days";
import { z } from "zod";

const Id = z.string().min(1).max(64);

/** §9: Open on a notification whose session, and whose day, belong to no session any more. */
export const DAY_IN_NO_SESSION = "That day is in no session";
/** A label: a name of 100 characters (two UTF-16 units each) and its date. */
export const SESSION_LABEL_MAX = 220;

/**
 * What a share or awards notification says of its session. New ones hold `sessionId` and `day`; an old
 * one only `fromN`, the log line its evening began with. The server resolves it, in that order.
 */
export const SessionNotice = z.strictObject({
  sessionId: Id.optional(),
  day: Day.optional(),
  fromN: z.int().min(1).optional(),
});
export type SessionNotice = z.infer<typeof SessionNotice>;

/** One session of a query: by its ID, or as a notification names it; neither = the newest with play. */
export const sessionRefFields = { sessionId: Id.optional(), notice: SessionNotice.optional() };
export interface SessionRef {
  sessionId?: string | undefined;
  notice?: SessionNotice | undefined;
}

/** The input fields of a reference (null = the default session). */
export const refInput = (ref: SessionRef | null): SessionRef => ref ?? {};

/** The reference in a notification's payload, whichever shape it was stored in. */
export const noticeOf = (p: SessionNotice): SessionNotice =>
  p.sessionId !== undefined || p.day !== undefined
    ? { sessionId: p.sessionId, day: p.day }
    : { fromN: p.fromN };

/** FR-SESS-20: "Session 38 · 6 Dec"; a name that is its own date stays alone. */
export const sessionLabel = (s: { name: string; date: string }, thisYear: number): string =>
  s.name.startsWith(dayWithYear(s.date)) ? s.name : `${s.name} · ${dayText(s.date, thisYear)}`;
