// Traps (FR-TRAP-12–16): a DM map note's **trap**, a stored roll request: the FR-DICEX-74 fields
// minus targets and label, with a DC and an outcome (both required). Spring trap fills the
// composer from it (FR-TRAP-15). The map-note intents with `trap` live here, not in
// `@shared/map-notes/schemas`, so the clients' initial chunk never loads the request schemas
// (DICEX §12 initial budget); the record's `trap` there is typed only.
import { z } from "zod";
import { Dc, RequestResults, RequestRoll } from "../dice-extras/requests";
import { RollMode } from "../events/dice-roll-log";
import { PlaceMapNoteInput, UpdateMapNoteInput } from "../map-notes/schemas";
import { RequestOutcome } from "./outcome";

export const Trap = z.strictObject({
  roll: RequestRoll,
  dc: Dc,
  dcShown: z.boolean(),
  mode: RollMode,
  results: RequestResults,
  outcome: RequestOutcome,
});
export type Trap = z.infer<typeof Trap>;

/** `mapn.place` + `trap?` (FR-TRAP-12, -13): DM only (a player sending it, even null → `forbidden`). */
export const PlaceTrapNoteInput = PlaceMapNoteInput.extend({ trap: Trap.nullable().optional() });
export type PlaceTrapNoteInput = z.input<typeof PlaceTrapNoteInput>;

/** `mapn.update` + `trap?` (FR-TRAP-12, -13): DM notes only, DM only (else `forbidden`); null clears. */
export const UpdateTrapNoteInput = UpdateMapNoteInput.extend({ trap: Trap.nullable().optional() });
export type UpdateTrapNoteInput = z.input<typeof UpdateTrapNoteInput>;
