// FR-AREA-08: what a success on a spell's save does, read from the entry's rendered text (SRD and
// 5etools alike). Pure. "half as much" / "half damage" → half; "succeed on a … saving throw or
// take ‹dice›" or "On a failed save, … takes ‹dice› … damage" → none; anything else: unknown.
import type { OnSuccess } from "@shared/traps/outcome";

const HALF = /\bhalf (?:as much|damage)\b/i;
const DICE = String.raw`\d*d\d+`;
const SAVE_OR_TAKE = new RegExp(
  String.raw`\bsucceed on an? [^.]*?saving throw or take ${DICE}`,
  "i",
);
const TAKES_ON_A_FAIL = new RegExp(
  String.raw`\bon a failed save, [^.]*?\btakes? ${DICE}[^.]*? damage`,
  "i",
);

/** One text's answer; null = it doesn't say. */
export function onSuccessOfText(text: string): OnSuccess | null {
  // Emphasis marks and line breaks inside a sentence don't count.
  const t = text.replace(/[*_]/g, "").replace(/\s+/g, " ");
  if (HALF.test(t)) return "half";
  return SAVE_OR_TAKE.test(t) || TAKES_ON_A_FAIL.test(t) ? "none" : null;
}

/** FR-AREA-07, -08: every entry of that name says "none" → none; unknown, several that disagree or no entry → half. */
export const onSuccessOfTexts = (texts: readonly string[]): OnSuccess =>
  texts.length > 0 && texts.every((t) => onSuccessOfText(t) === "none") ? "none" : "half";
