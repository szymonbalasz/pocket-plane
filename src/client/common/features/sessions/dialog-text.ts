// What the session dialogs say will happen (FR-SESS-10 – -12, -17), pure.
import { dayText } from "@shared/session-timeline/days";
import type { SessionView } from "@shared/sessions/schemas";

type Named = Pick<SessionView, "name" | "date" | "days">;

/** FR-SESS-10: the session a date is taken from: one that holds it as a linked day. */
export const takenFrom = <S extends Named>(
  sessions: readonly S[],
  date: string,
  except?: S,
): S | null =>
  sessions.find((s) => s !== except && s.date !== date && s.days.some((d) => d.day === date)) ??
  null;

export function dateNotes(o: {
  sessions: readonly SessionView[];
  date: string;
  /** Set session: the one being changed. */
  session?: SessionView;
  thisYear: number;
}): string[] {
  const out: string[] = [];
  const from = takenFrom(o.sessions, o.date, o.session);
  if (from) out.push(`${dayText(o.date, o.thisYear)} is taken from ${from.name}.`);
  const was = o.session;
  if (was && was.date !== o.date && was.play.length > 0)
    out.push(`What players saw on ${dayText(was.date, o.thisYear)} stays with this session.`);
  return out;
}

export function mergeNotes(o: {
  session: SessionView;
  into: SessionView;
  /** Has it a recap that isn't in the Recycle bin? */
  recap: boolean;
  intoRecap: boolean;
  thisYear: number;
}): string[] {
  const { session: s, into } = o;
  const day = dayText(s.date, o.thisYear);
  const recap = !o.recap
    ? []
    : o.intoRecap
      ? [`Its recap is added under ${into.name}'s, and the note goes to the Recycle bin.`]
      : [`Its recap becomes ${into.name}'s and takes that name.`];
  return [
    `The play and loot of ${day} go to ${into.name}, with everything you moved to ${s.name}.`,
    ...recap,
    `Its DM note is added under ${into.name}'s.`,
    `New session on ${day} brings back that day's play and its loot by date, but not the texts, the name or what you moved by hand.`,
  ];
}

export function deleteNotes(o: {
  session: SessionView;
  recap: boolean;
  thisYear: number;
}): string[] {
  return [
    "No roll, fight or loot is deleted. Its loot falls to the session before, and what you moved to it goes back to By date.",
    ...(o.recap ? ["Its recap stays, under No session."] : []),
    "Its DM note is deleted.",
    `New session on ${dayText(o.session.date, o.thisYear)} brings the day back.`,
  ];
}

export const SET_RECAP_TEXT =
  "The note becomes that session's recap and takes its name; links to it follow. Its old title stays as a heading at the top of the text, unless it is only a date.";
