import { IMPORT_RECORDED, type ImportRecordedInput } from "@server/features/compendium/import";
import { loadSrd51 } from "@server/features/compendium/sources/srd-5.1";
import { defineFixture } from "@server/features/fixtures-adapters/fixture-types";
import type { z } from "zod";

const SPELLS = new Set(["Fireball", "Sacred Flame"]);

/** The bundled SRD cut down to the two spells Mira casts, as its own source (licence included). */
function input(): z.input<typeof ImportRecordedInput> {
  const b = loadSrd51();
  const none = Object.fromEntries(Object.keys(b.responses).map((k) => [k, []]));
  const spells = (b.responses.spells as { name: string }[]).filter((s) => SPELLS.has(s.name));
  return {
    source: { ...b.source },
    version: "area-spells",
    responses: { ...none, spells } as unknown as typeof b.responses,
  };
}

/**
 * AREA §13 `area-spell-texts`: the SRD entries of "Fireball" (half on a success) and "Sacred
 * Flame" (nothing), so Mira's cards read what a success does from the text (FR-AREA-07, -08).
 * Global compendium entries; no campaign rows.
 */
export default defineFixture({
  key: "area-spell-texts",
  kind: "setup",
  requires: [],
  ownerSpec: "area-spells",
  steps: [{ command: IMPORT_RECORDED, input }],
});
