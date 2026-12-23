import { rollCommand } from "@server/features/dice-roll-log/commands";
import { type Refs, type SetupStep, step } from "@server/features/fixtures-adapters/fixture-types";
import {
  type SaveDmNoteInput,
  type SaveSessionInput,
  SESSIONS_INTENTS,
} from "@shared/sessions/schemas";

const DAY = 24 * 60;

/** SESS §13 `sessions-managed`: when each part ran, minutes before the load (`agoMinutes`). */
export const SESS_AGO = { one: 14 * DAY, two: 7 * DAY, prep: 3 * DAY, three: 2 * DAY } as const;

/** Names and texts tests and walkthroughs look for. */
export const SESS = {
  one: "Session 1",
  oneRecap: "We found the smugglers' cellar. The fight isn't over.",
  two: "Session 2",
  twoRecap: "The cellar is ours.",
  three: "Session 3",
  strongbox: "Smugglers' strongbox",
  potion: "Potion of healing",
  /** The encounter's name: the DM's only. */
  fight: "SESS-SECRET-CELLAR",
  /** The label of the DM's midweek rolls: DM only. */
  prep: "SESS-SECRET-PREP",
  /** The upcoming session and its DM note: DM only. */
  next: "SESS-SECRET-NEXT",
  /** Far ahead, so it is upcoming whenever a load's fixed or real clock says "today" is. */
  nextDate: "2099-01-10",
  note: "SESS-SECRET-NOTE",
} as const;

export const saveSession = (
  input: SaveSessionInput | ((r: Refs) => SaveSessionInput),
): SetupStep => ({
  command: SESSIONS_INTENTS.save,
  input,
});
export const saveDmNote = (input: (r: Refs) => SaveDmNoteInput): SetupStep => ({
  command: SESSIONS_INTENTS.saveDmNote,
  input,
});

/** A hidden roll of the DM's. */
export const hiddenRoll = (label: string) =>
  step(rollCommand, {
    expression: "1d20",
    category: "other",
    label,
    manual: { diceTotal: 13 },
    public: false,
  });
