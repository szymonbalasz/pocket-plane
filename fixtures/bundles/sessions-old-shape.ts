import { defineBundle } from "@server/features/fixtures-adapters/fixture-types";

/**
 * SESS §13 `sessions-old-shape`: the play and notes of `sessions` as a campaign from before stored
 * sessions holds them (dated notes, no session), for the first-start upgrade (FR-SESS-19).
 */
export default defineBundle({
  name: "sessions-old-shape",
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
    "tline-ledger-old",
    "tline-prep",
    "tline-last-open",
    "tline-last-close",
    "tline-first-job",
    "tline-old-shape",
  ],
});
