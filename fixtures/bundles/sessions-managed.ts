import { defineBundle } from "@server/features/fixtures-adapters/fixture-types";

/**
 * SESS §13 `sessions-managed`: two played sessions sharing one fight, a day of the DM's rolls in no
 * session, a session without a line, and an upcoming one with a DM note.
 */
export default defineBundle({
  name: "sessions-managed",
  includes: ["base"],
  fixtures: [
    "player-2",
    "char-mira",
    "char-thorn",
    "town",
    "sess-one",
    "sess-two",
    "sess-prep",
    "sess-three",
    "sess-next",
  ],
});
