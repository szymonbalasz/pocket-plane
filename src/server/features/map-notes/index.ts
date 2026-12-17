import type { CommandDef } from "../../commands/commands";
import type { Feature } from "../../services";
import { deleteNote, moveNote, placeNote, setNoteHidden, updateNote } from "./commands";
import { mapNoteRecordType } from "./records";

/** Map notes core (MAPN, protocol §213): five intents and the `map-note` record type. */
export const mapNotes: Feature = {
  name: "map-notes",
  register(r) {
    const intents: CommandDef[] = [
      placeNote,
      updateNote,
      moveNote,
      setNoteHidden,
      deleteNote,
    ] as unknown as CommandDef[];
    for (const c of intents) r.command(c, { intent: true });
    r.recordType(mapNoteRecordType);
  },
};
