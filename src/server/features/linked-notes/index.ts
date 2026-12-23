// linked-notes (NOTES): record type `note` (lazy, ADR-0045); the not-logged events `NoteChanged`,
// `NoteEdited`, `NotesHereChanged`; the intents create / rename / delete / restore (N1),
// setCategory (N8), setPlayedOn / writeRecap (TLINE) and open / push / close (N2, ADR-0078); the server signals `notes.updates` / `notes.here` /
// `notes.closed` and the client signal `notes.cursor`. `notes.seedBody` is a fixtures command.
import { CampaignActivated } from "@shared/events/campaign-management";
import { NoteChanged, NoteEdited, NotesHereChanged } from "@shared/linked-notes/events";
import type { Feature } from "../../services";
import { sessionsOf } from "../sessions";
import { linkRecap, recapSession, save, sessionOfNote } from "../sessions/commands";
import { NotesRuntime, notesRuntimes } from "./collab";
import { closeNote, openNote, pushNote } from "./collab-commands";
import {
  createNote,
  deleteNote,
  renameNote,
  restoreNote,
  seedNoteBody,
  setNoteCategory,
  setNotePlayedOn,
} from "./commands";
import { rebuildLinks } from "./links";
import { type RecapSessions, writeRecap } from "./recap";
import { noteType } from "./records";
import { searchCommitHook } from "./search";
import {
  editedCommitHook,
  noteBacklinksSignal,
  noteClosedSignal,
  noteCursorSignal,
  noteHereSignal,
  notesListener,
  noteUpdatesSignal,
} from "./signals";

export const linkedNotes: Feature = {
  name: "linked-notes",
  register(r) {
    const rt = new NotesRuntime(r.services);
    notesRuntimes.set(r.services, rt);
    r.event(NoteChanged);
    r.event(NoteEdited);
    r.event(NotesHereChanged);
    r.command(createNote, { intent: true });
    // FR-SESS-15, -16: what a session is, and who may write its recap or name it, is the sessions
    // feature's.
    const { sources } = sessionsOf(r.services);
    const recaps: RecapSessions = {
      session: (env, id) => recapSession(sources, env, id),
      link: (env, id, noteId) => linkRecap(sources, env, id, noteId),
      ofNote: sessionOfNote,
      rename: (env, id, name) => void save(sources, env, { id, name }),
    };
    r.command(renameNote(recaps), { intent: true });
    r.command(setNoteCategory(recaps), { intent: true });
    r.command(deleteNote, { intent: true });
    r.command(restoreNote(recaps), { intent: true });
    r.command(setNotePlayedOn, { intent: true });
    r.command(writeRecap(recaps), { intent: true });
    r.command(seedNoteBody);
    r.command(openNote(rt), { intent: true });
    r.command(pushNote(rt), { intent: true });
    r.command(closeNote(rt), { intent: true });
    r.recordType(noteType);
    r.services.signals.registerServer(noteUpdatesSignal);
    r.services.signals.registerServer(noteHereSignal);
    r.services.signals.registerServer(noteClosedSignal);
    r.services.signals.registerServer(noteBacklinksSignal);
    // N5: link rows for notes written before links existed (and any drift), at every start.
    r.onStart("linked-notes.links", (s) => {
      rebuildLinks(s.db, s.log);
    });
    r.signal(noteCursorSignal(rt));
    r.afterCommit("linked-notes.edited", editedCommitHook(rt));
    r.afterCommit("linked-notes.search", searchCommitHook(r.services));
    r.listener("linked-notes.signals", notesListener(r.services, rt));
    // A campaign switch closes every connection (4409): drop the other campaigns' sessions.
    r.listener("linked-notes.switch", ({ event }) => {
      if (event.type !== CampaignActivated.type) return;
      rt.dropOtherCampaigns(CampaignActivated.payload.parse(event.payload).campaignId);
    });
  },
};
