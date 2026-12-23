import { defineFixture, type Refs } from "@server/features/fixtures-adapters/fixture-types";
import { NOTE_TYPE } from "@shared/linked-notes/schemas";
import { SESSION_TYPE, SESSIONS_INTENTS } from "@shared/sessions/schemas";
import { saveSession } from "../sessions/sess";
import { TLINE, TLINE_AGO } from "./tline";

const KEY = "tline-ledger-session";

/** SESS §13, 7 days ago: a stored session named as its recap note, "The burnt ledger". */
export default defineFixture({
  key: KEY,
  kind: "setup",
  requires: ["tline-ledger-close"],
  ownerSpec: "sessions",
  agoMinutes: TLINE_AGO.ledger.open,
  steps: [
    saveSession((r) => ({ name: TLINE.ledger, date: r.day() })),
    {
      command: SESSIONS_INTENTS.setRecap,
      input: (r: Refs) => ({
        id: r.id(KEY, SESSION_TYPE),
        noteId: r.id("tline-ledger-open", NOTE_TYPE),
      }),
    },
  ],
});
