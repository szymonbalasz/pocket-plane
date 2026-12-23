import { rollCommand } from "@server/features/dice-roll-log/commands";
import { type Refs, step } from "@server/features/fixtures-adapters/fixture-types";

const HOUR = 60;
const DAY = 24 * HOUR;

/** TLINE §13 `sessions`: when each part ran, minutes before the load (`agoMinutes`). */
export const TLINE_AGO = {
  first: { open: 14 * DAY + 3 * HOUR, close: 14 * DAY },
  ledger: { open: 7 * DAY + 3 * HOUR, close: 7 * DAY },
  prep: 3 * DAY,
  last: { open: DAY + 3 * HOUR, close: DAY },
} as const;

/** Titles, names and texts tests and walkthroughs look for. */
export const TLINE = {
  ledger: "The burnt ledger",
  ledgerBody: "We broke into the Duke's office and found the ledger. Thorn kept watch.",
  firstJob: "The first job",
  /** The stored sessions 14 and 1 days ago; the one 7 days ago is named as its recap, `ledger`. */
  firstSession: "Session 1",
  lastSession: "Session 3",
  /** `sessions-old-shape`: the newest recap's text, and the note that links to its old title. */
  oldRecap: "We rode home in the rain.",
  oldLinks: "Loose ends",
  potion: "Potion of healing",
  strongbox: "Duke's strongbox",
  /** The encounter's name: the DM's only, players read "Fight 1". */
  fight: "TLINE-SECRET-CELLAR",
  /** The prep night's roll label: DM only. */
  prep: "TLINE-SECRET-PREP",
  /** The hidden stronghold and the item stashed there 14 days ago: DM only. */
  vault: "TLINE-SECRET-VAULT",
  crown: "Crown",
} as const;

/** A public check with physical dice: the first or last line of a session. */
export const publicRoll = (label: string, as: "player-1" | "player-2", diceTotal: number) =>
  step(
    rollCommand,
    (r: Refs) => ({
      expression: "1d20+2",
      category: "skill-check" as const,
      label,
      actor: { entityId: r.id(as === "player-1" ? "char-mira" : "char-thorn", "entity") },
      manual: { diceTotal },
    }),
    { as },
  );
