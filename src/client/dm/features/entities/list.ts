// Creatures list model (FR-ENT-18, ENT §7): pure, from synced records. Rows that fail their
// schema are omitted (FR-ENT-01); the server already drops them, this guards the client too.
// Sprint 6 (FR-ENT-39): pets list with the customs, badged "Pet of ‹PC›" (the lookups too).
// FR-ENT-45: the window's tabs filter by creature tag (Player takes characters and pets).

import type { PlayerRecord } from "@shared/campaign-management/schemas";
import {
  type CreatureType,
  creatureTypeOf,
  type DefinitionRecord,
  definitionOrder,
  type EntityKind,
  EntityRecord,
  ImportedEntityRecord,
  xpForCr,
} from "@shared/entities/schemas";
import {
  type BuiltInCreatureTag,
  CREATURE_TAGS,
  creatureTagsOf,
  hasTag,
} from "@shared/entities/tags";
import { nameTier, queryWords } from "@shared/search/match";
import { badgeLabel } from "@ui/features/compendium/logic";

/** `creatureRows`' kind filter (the encounter, summon and pet pickers). */
export type CreatureKindFilter = "all" | EntityKind;

/** FR-ENT-45: the Creatures window's tabs: All, then one per built-in tag. */
export type CreatureTab = "all" | "player" | "named-npc" | "generic-npc" | "monster";
export const CREATURE_TABS: readonly CreatureTab[] = [
  "all",
  "player",
  "named-npc",
  "generic-npc",
  "monster",
];
export const TAB_TAG: Readonly<Record<Exclude<CreatureTab, "all">, BuiltInCreatureTag>> = {
  player: CREATURE_TAGS[0],
  "named-npc": CREATURE_TAGS[1],
  "generic-npc": CREATURE_TAGS[2],
  monster: CREATURE_TAGS[3],
};

/** FR-ENT-45: rows of one tab, order kept. */
export function rowsInTab(rows: readonly CreatureRow[], tab: CreatureTab): CreatureRow[] {
  if (tab === "all") return [...rows];
  const tag = TAB_TAG[tab];
  return rows.filter((r) => hasTag(r.tags, tag));
}

/** FR-ENT-45: imported monsters (always `Monster`) can show in this tab. */
export const tabShowsImported = (tab: CreatureTab) => tab === "all" || tab === "monster";

export interface CreatureRow {
  id: string;
  kind: EntityKind;
  name: string;
  portraitAssetId: string | null;
  /** FR-KIT-84: a monster's creature type (its medallion colour); null for characters / untyped. */
  creatureType: CreatureType | null;
  /** Imported (global) definitions are read-only (FR-ENT-05). */
  readOnly: boolean;
  /** Source badge: `SRD` (imported), `Custom` (monster), owner name (character). */
  badge: string;
  cr: string | null;
  xp: number | null;
  /** Derived customs: base name, `(unknown)` if it can't be resolved; null if not derived. */
  derivedFrom: string | null;
  /** FR-ENT-39 (sprint 6): a pet's owner PC and that PC's player; null if not a pet. */
  pet: PetOwner | null;
  /** FR-ENT-45 (derived, `creatureTagsOf`): the tags the tabs and search use. */
  tags: readonly string[];
  /** FR-ENT-45: a custom creature's stored tags, shown on the row; [] otherwise. */
  ownTags: readonly string[];
  definition: DefinitionRecord;
}

export interface PetOwner {
  characterId: string;
  /** The owner PC's name, `(unknown)` if it isn't in the store. */
  characterName: string;
  playerName: string;
}

/** FR-ENT-39: a pet row's Badge text. */
export const petBadge = (characterName: string) => `Pet of ${characterName}`;

export function creatureRows(
  entities: readonly unknown[],
  imported: readonly unknown[],
  players: readonly PlayerRecord[],
  kind: CreatureKindFilter = "all",
): CreatureRow[] {
  const defs: DefinitionRecord[] = [];
  for (const r of entities) {
    const p = EntityRecord.safeParse(r);
    if (p.success) defs.push(p.data);
  }
  for (const r of imported) {
    const p = ImportedEntityRecord.safeParse(r);
    if (p.success) defs.push(p.data);
  }
  const names = new Map(defs.map((d) => [d.id, d.name]));
  const playerName = new Map(players.map((p) => [p.id, p.name]));
  const petOf = (d: DefinitionRecord): PetOwner | null => {
    if (d.campaignId === null || d.kind !== "monster" || d.companionOf === null) return null;
    return {
      characterId: d.companionOf,
      characterName: names.get(d.companionOf) ?? "(unknown)",
      playerName: playerName.get(d.ownerPlayerId ?? "") ?? "Unknown player",
    };
  };
  return defs
    .filter((d) => kind === "all" || d.kind === kind)
    .sort(definitionOrder)
    .map((d) => {
      const readOnly = d.campaignId === null;
      const cr = d.kind === "monster" ? d.statBlock.cr : null;
      const pet = petOf(d);
      return {
        id: d.id,
        kind: d.kind,
        name: d.name,
        portraitAssetId: d.portraitAssetId,
        creatureType: d.kind === "monster" ? creatureTypeOf(d) : null,
        readOnly,
        badge: readOnly
          ? badgeLabel(d.source ?? "")
          : d.kind === "character"
            ? (playerName.get(d.ownerPlayerId) ?? "Unknown player")
            : pet
              ? petBadge(pet.characterName)
              : "Custom",
        cr,
        xp: cr === null ? null : xpForCr(cr),
        derivedFrom: d.derivedFromId === null ? null : (names.get(d.derivedFromId) ?? "(unknown)"),
        pet,
        tags: creatureTagsOf(d),
        ownTags: d.campaignId !== null && d.kind === "monster" ? d.tags : [],
        definition: d,
      };
    });
}

/** FR-ENT-45: a tag match ranks after every name match. */
const TAG_TIER_OFFSET = 4;

/**
 * FR-ENT-18 search (S4, FR-CMP-37): the rows whose name matches every typed word per the shared
 * `nameTier` (0–3), by tier, then in `rows`' FR-ENT-18 order. Empty query → all rows.
 * FR-ENT-45: a row whose name doesn't match but one of its tags does follows them ("cult").
 */
export function matchCreatureRows(rows: readonly CreatureRow[], q: string): CreatureRow[] {
  const words = queryWords(q);
  if (words.length === 0) return [...rows];
  const tierOf = (r: CreatureRow) => {
    const name = nameTier(r.name, words);
    if (name !== null) return name;
    const tags = r.tags.flatMap((t) => nameTier(t, words) ?? []);
    return tags.length > 0 ? TAG_TIER_OFFSET + Math.min(...tags) : null;
  };
  return rows
    .map((r, i) => ({ r, i, tier: tierOf(r) }))
    .filter(
      (x): x is { r: CreatureRow; i: number; tier: NonNullable<typeof x.tier> } => x.tier !== null,
    )
    .sort((a, b) => a.tier - b.tier || a.i - b.i)
    .map((x) => x.r);
}
