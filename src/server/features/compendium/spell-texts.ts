// FR-AREA-07: the texts of every spell entry of an exact name that a roller may read, for
// `cbt.rollDamage`'s "on a success" stamp. Matched as FR-CMP-77: folded name over the search
// index (FR-CMP-34), visible to this viewer (FR-CMP-14), replaced entries left out (FR-CMPX-14).
import type { BodyOf } from "@shared/compendium/schemas";
import { fold } from "@shared/search/match";
import { inArray } from "drizzle-orm";
import type { Db } from "../../db/client";
import { compendiumEntry } from "../../db/schema";
import { searchIndex } from "./search-index";
import { type EntryViewer, entryVisibleTo } from "./visibility";

/** The spell texts of `name` that `v` may read; none → []. */
export type SpellTexts = (v: EntryViewer, name: string) => string[];

export const spellTextsOf =
  (db: Db): SpellTexts =>
  (v, name) => {
    const wanted = fold(name);
    if (wanted === "") return [];
    const ids = searchIndex(db)
      .rows.filter(
        (r) =>
          r.kind === "spell" &&
          r.folded.folded === wanted &&
          !r.hidden &&
          !r.entryless &&
          entryVisibleTo(r, v),
      )
      .map((r) => r.id);
    if (ids.length === 0) return [];
    return db
      .select({ body: compendiumEntry.body })
      .from(compendiumEntry)
      .where(inArray(compendiumEntry.id, ids))
      .all()
      .map((e) => (e.body as BodyOf<"spell">).text);
  };
