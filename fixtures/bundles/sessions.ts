import { defineBundle } from "@server/features/fixtures-adapters/fixture-types";

/**
 * TLINE §13 `sessions`: `base` + `player-2`, Mira, Thorn, the Town scene and two weeks of play:
 * sessions 14, 7 and 1 days ago (3 h each), a prep night 3 days ago, an undated Session note. *(SESS)*
 * The three are stored sessions: "Session 1", "The burnt ledger" with its recap, "Session 3".
 */
export default defineBundle({
  name: "sessions",
  includes: ["base"],
  fixtures: [
    "player-2",
    "char-mira",
    "char-thorn",
    "town",
    "tline-first-open",
    "tline-first-close",
    "tline-ledger-open",
    "tline-ledger-close",
    "tline-prep",
    "tline-last-open",
    "tline-last-close",
    "tline-first-job",
    "tline-first-session",
    "tline-ledger-session",
    "tline-last-session",
  ],
});
