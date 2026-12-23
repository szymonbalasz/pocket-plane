import { defineFixture, step } from "@server/features/fixtures-adapters/fixture-types";
import { createNote, seedNoteBody } from "@server/features/linked-notes/commands";
import { seedOldShape } from "@server/features/sessions/upgrade";
import { NOTE_TYPE } from "@shared/linked-notes/schemas";
import { recapTitle } from "@shared/session-timeline/days";
import { TLINE, TLINE_AGO } from "./tline";

const KEY = "tline-old-shape";

/**
 * SESS §13, 1 day ago: a campaign from before stored sessions. The newest session's recap has the old
 * default title ("Session 31 Dec 2025"), another note links to it, and the campaign isn't marked done, so
 * the next server start makes its sessions.
 */
export default defineFixture({
  key: KEY,
  kind: "setup",
  requires: ["tline-last-close", "tline-first-job", "tline-ledger-old"],
  ownerSpec: "sessions",
  agoMinutes: TLINE_AGO.last.open,
  steps: [
    step(createNote, (r) => ({ title: recapTitle(r.day()), category: "session" as const }), {
      as: "player-1",
    }),
    step(seedNoteBody, (r) => ({ noteId: r.id(KEY, NOTE_TYPE), body: TLINE.oldRecap }), {
      as: "player-1",
    }),
    step(createNote, { title: TLINE.oldLinks, category: "other" }),
    step(seedNoteBody, (r) => ({
      noteId: r.id(KEY, NOTE_TYPE, 1),
      body: `See [[${recapTitle(r.day())}]].`,
    })),
    step(seedOldShape, (r) => ({ noteId: r.id(KEY, NOTE_TYPE), playedOn: r.day() })),
  ],
});
