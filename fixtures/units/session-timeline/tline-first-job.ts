import { defineFixture, step } from "@server/features/fixtures-adapters/fixture-types";
import { createNote } from "@server/features/linked-notes/commands";
import { TLINE } from "./tline";

/** TLINE §13, now: a Session note without a date (the tab's No date row), by player-2. */
export default defineFixture({
  key: "tline-first-job",
  kind: "setup",
  requires: ["player-2"],
  ownerSpec: "session-timeline",
  steps: [step(createNote, { title: TLINE.firstJob, category: "session" }, { as: "player-2" })],
});
