// Session names (FR-SESS-02): the suggestion for the next one, and a free name on a clash. Pure; the
// server names a detected session with it and the New session dialog fills its field.
import { NOTE_TITLE_MAX, titleFold, titleLength } from "@shared/linked-notes/titles";
import { dayWithYear } from "@shared/session-timeline/days";

const MONTH =
  "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
/** A number at the end of the name that belongs to a date: "12 Dec 2026", "Dec 6", "2026-12-06", "6.12". */
const ENDS_IN_DATE = new RegExp(
  `(?:\\b${MONTH}\\.?,?\\s*(?:\\d{1,2},?\\s+)?\\d+|\\d+\\s*[-./]\\s*\\d+)$`,
  "i",
);

/** The name with its last number one higher, padding kept; null = it ends in no number of its own. */
export function incremented(name: string): string | null {
  const m = /^(.*?)(\d+)$/s.exec(name);
  if (!m || ENDS_IN_DATE.test(name)) return null;
  const digits = m[2] as string;
  return `${m[1]}${(BigInt(digits) + 1n).toString().padStart(digits.length, "0")}`;
}

/** `name`, else "name (2)", "name (3)"…, cut to a title's length. Ends: `taken` holds finitely many. */
export function freeName(name: string, taken: (fold: string) => boolean): string {
  if (!taken(titleFold(name))) return name;
  for (let n = 2; ; n++) {
    const suffix = ` (${n})`;
    const room = NOTE_TITLE_MAX - titleLength(suffix);
    const base = titleLength(name) > room ? [...name].slice(0, room).join("").trimEnd() : name;
    if (!taken(titleFold(`${base}${suffix}`))) return `${base}${suffix}`;
  }
}

/**
 * FR-SESS-02: from the newest session whose name ends in a number of its own, one more until it is
 * free. None, or too long → `date` as "10 Jan 2027", then "10 Jan 2027 (2)".
 */
export function suggestedName(
  sessions: readonly { name: string; date: string }[],
  date: string,
): string {
  const folds = new Set(sessions.map((s) => titleFold(s.name)));
  const taken = (fold: string) => folds.has(fold);
  const newest = [...sessions].sort((a, b) => (a.date < b.date ? 1 : -1));
  let next: string | null = null;
  for (const s of newest) {
    next = incremented(s.name);
    if (next !== null) break;
  }
  while (next !== null && taken(titleFold(next))) next = incremented(next);
  return next !== null && titleLength(next) <= NOTE_TITLE_MAX
    ? next
    : freeName(dayWithYear(date), taken);
}

/** A title that says nothing but a day: "12 Dec 2026", "2026-12-12", the old default "Session 12 Dec 2026". */
const ONLY_DATE = new RegExp(
  `^(?:session\\s+)?(?:\\d{1,2}\\.?\\s+${MONTH}\\.?(?:,?\\s+\\d{4})?|\\d{4}-\\d{2}-\\d{2})(?:\\s+\\(\\d+\\))?$`,
  "i",
);

/** FR-SESS-17: such a title isn't worth keeping as a heading. */
export const isOnlyDate = (title: string): boolean => ONLY_DATE.test(title.trim());
