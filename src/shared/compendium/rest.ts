// compendium REST read shapes (CMP §9, FR-CMP-10–12): search query + filters, result summaries,
// the entry response. zod is the source of truth; query values arrive as strings.
import { Cr, MonsterStatBlock } from "@shared/entities/schemas";
import { fold } from "@shared/search/match";
import { z } from "zod";
import {
  CompendiumEntry,
  CompendiumKind,
  CompendiumSource,
  EntryName,
  HOMEBREW_ORIGINS,
  HomebrewOrigin,
  ItemCategory,
  LINE_MAX,
  NAME_MAX,
  OptionType,
  RULE_CHAPTER_MAX,
  RULE_SECTION_MAX,
  SpellSchool,
  SrdClass,
} from "./schemas";

/** FR-CMP-10: query text cap and page size. */
export const SEARCH_Q_MAX = 100;
export const SEARCH_PAGE = 50;
export const CURSOR_MAX = 512;
/** `sourceLabel` of a homebrew entry (FR-CMP-19). */
export const HOMEBREW_LABEL = "Homebrew";

/** FR-CMP-11: filter keys per kind; any other key (or a filter without `kind`) → `invalid`. */
export const FILTER_KEYS = {
  monster: ["crMin", "crMax", "type"],
  spell: ["level", "school", "className"],
  item: ["category", "rarity"],
  condition: [],
  feature: ["className", "subclass"],
  // Sprint 9 (FR-CMP-62, amends FR-CMP-11).
  rule: ["chapter", "section"],
  // Compendium-expansion X5 (FR-CMPX-34).
  feat: [],
  race: [],
  background: [],
  option: ["optionType"],
} as const satisfies Record<CompendiumKind, readonly string[]>;
export const ALL_FILTER_KEYS = [
  "crMin",
  "crMax",
  "type",
  "level",
  "school",
  "className",
  "category",
  "rarity",
  "subclass",
  "chapter",
  "section",
  "optionType",
] as const;
export type FilterKey = (typeof ALL_FILTER_KEYS)[number];
/**
 * FR-CMP-85: the `source` filter, on every kind and on none (the All tab): the DM's own homebrew
 * only, one homebrew origin's entries only (FR-CMP-86, e.g. `griffons-saddlebag`), or imported
 * only (every source but homebrew, entry-less definitions included).
 */
export const SOURCE_FILTERS = ["homebrew", ...HOMEBREW_ORIGINS, "imported"] as const;
export const SourceFilter = z.enum(SOURCE_FILTERS);
export type SourceFilter = z.infer<typeof SourceFilter>;

/**
 * `GET /api/compendium/search` query (FR-CMP-10 / -11 / -35). Strict: an unknown key → `invalid`.
 * `sameAs` lists one duplicate group's members and takes `q` only (anything else → `invalid`).
 */
export const SearchQuery = z
  .strictObject({
    q: z.string().max(SEARCH_Q_MAX).optional(),
    kind: CompendiumKind.optional(),
    cursor: z.string().min(1).max(CURSOR_MAX).optional(),
    sameAs: z.string().min(1).max(64).optional(),
    /** FR-CMPX-14: also lists this definition's entry when it is hidden (token → entry, FR-CMP-22). */
    definitionId: z.string().min(1).max(64).optional(),
    crMin: Cr.optional(),
    crMax: Cr.optional(),
    type: z.string().min(1).max(40).optional(),
    level: z
      .string()
      .regex(/^[0-9]$/, "Expected a spell level 0–9")
      .transform(Number)
      .optional(),
    school: SpellSchool.optional(),
    className: SrdClass.optional(),
    category: ItemCategory.optional(),
    rarity: z.string().min(1).max(100).optional(),
    subclass: z.string().min(1).max(NAME_MAX).optional(),
    chapter: z.string().min(1).max(RULE_CHAPTER_MAX).optional(),
    section: z.string().min(1).max(RULE_SECTION_MAX).optional(),
    optionType: OptionType.optional(),
    source: SourceFilter.optional(),
  })
  .superRefine((q, c) => {
    if (q.sameAs !== undefined) {
      for (const k of Object.keys(q)) {
        if (k === "sameAs" || k === "q" || q[k as keyof typeof q] === undefined) continue;
        c.addIssue({ code: "custom", path: [k], message: "sameAs takes only q" });
      }
      return;
    }
    if (q.definitionId !== undefined && q.kind !== "monster") {
      c.addIssue({ code: "custom", path: ["definitionId"], message: "Monsters only" });
    }
    const allowed: readonly string[] = q.kind === undefined ? [] : FILTER_KEYS[q.kind];
    for (const k of ALL_FILTER_KEYS) {
      if (q[k] === undefined || allowed.includes(k)) continue;
      c.addIssue({
        code: "custom",
        path: [k],
        message: q.kind === undefined ? "Filters need a kind" : `Not a ${q.kind} filter`,
      });
    }
  });
export type SearchQuery = z.infer<typeof SearchQuery>;

/** FR-CMP-35: a duplicate group row's member count (≥ 2; `sameAs` lists exactly that many). */
export const SummaryGroup = z.strictObject({ count: z.number().int().min(2) });

/**
 * One search result (FR-CMP-10). `definitionId`: monsters only (the imported definition).
 * `group`: a collapsed duplicate group (FR-CMP-35); `id` is its best member.
 */
export const EntrySummary = z.strictObject({
  id: z.string().min(1).max(64),
  kind: CompendiumKind,
  name: EntryName,
  /** Imported: the source's name (e.g. "SRD 5.1"); homebrew: "Homebrew". */
  sourceLabel: z.string().min(1).max(NAME_MAX),
  /** FR-CMPX-16: a book's abbreviation, the row's badge. */
  sourceAbbr: z.string().min(1).max(NAME_MAX).optional(),
  /** FR-CMP-86: a homebrew entry's origin; its `sourceLabel` / `sourceAbbr` are the origin's. */
  origin: HomebrewOrigin.optional(),
  line: z.string().max(LINE_MAX),
  definitionId: z.string().min(1).max(64).optional(),
  group: SummaryGroup.optional(),
});
export type EntrySummary = z.infer<typeof EntrySummary>;

export const SearchResponse = z.strictObject({
  results: z.array(EntrySummary).max(SEARCH_PAGE),
  /** Opaque; absent on the last page. */
  nextCursor: z.string().max(CURSOR_MAX).nullable(),
});
export type SearchResponse = z.infer<typeof SearchResponse>;

/** Attribution of an imported entry's source (FR-CMP-04 / -12, CC BY 4.0). */
export const SourceAttribution = CompendiumSource.pick({
  key: true,
  name: true,
  licence: true,
  attribution: true,
  url: true,
  version: true,
}).extend({
  /** FR-CMPX-16: a book's abbreviation ("MM"); entry footer "‹Book› (‹abbr›)", FR-CMPX-18. */
  abbr: z.string().min(1).max(NAME_MAX).optional(),
});
export type SourceAttribution = z.infer<typeof SourceAttribution>;

/** `GET /api/compendium/credits`: every imported source the viewer reads an entry of (FR-CMPX-18). */
export const CreditsResponse = z.strictObject({
  sources: z.array(SourceAttribution),
  /**
   * FR-CMPX-29: any book is imported, also one this viewer can't read: a monsters-only book is in
   * no player's `sources`, but its art is on their tokens.
   */
  bookArt: z.boolean(),
});
export type CreditsResponse = z.infer<typeof CreditsResponse>;

/** A monster entry's playable stat block (its imported definition, FR-CMP-03 / -12). */
export const EntryDefinition = z.strictObject({
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(NAME_MAX),
  statBlock: MonsterStatBlock,
});
export type EntryDefinition = z.infer<typeof EntryDefinition>;

/** `GET /api/compendium/entries/:id` (FR-CMP-12). `source` null = homebrew. */
export const EntryResponse = z.strictObject({
  entry: CompendiumEntry,
  source: SourceAttribution.nullable(),
  definition: EntryDefinition.optional(),
  /** FR-CMPX-15: the name of the preset this entry takes from one it replaces (no preset of its own). */
  inheritedPreset: z.string().min(1).max(NAME_MAX).optional(),
  /** FR-CMPX-28: DM only, the campaign's imported art for this monster (Derive's portrait). */
  importedArtAssetId: z.string().min(1).optional(),
});
export type EntryResponse = z.infer<typeof EntryResponse>;

// ---------- names on a sheet (FR-CMP-77) ----------

/** The kinds a sheet row's name may link to. */
export const NameLookupKind = z.enum([
  "spell",
  "item",
  "feature",
  "feat",
  "option",
  "race",
  "background",
]);
export type NameLookupKind = z.infer<typeof NameLookupKind>;

/** Every row a full sheet holds (170), plus an attack's second try as a spell (20); more go in batches. */
export const NAME_LOOKUP_MAX = 190;

/** `POST /api/compendium/names`: the exact names to look up, in one request per sheet. */
export const NameLookupBody = z.strictObject({
  names: z
    .array(z.strictObject({ kind: NameLookupKind, name: z.string().min(1).max(NAME_MAX) }))
    .max(NAME_LOOKUP_MAX),
});
export type NameLookupBody = z.infer<typeof NameLookupBody>;

/** A name the viewer can read. `entryId`: its one entry; null: several share the name. */
export const NameMatch = z.strictObject({
  kind: NameLookupKind,
  name: z.string().min(1).max(NAME_MAX),
  entryId: z.string().min(1).max(64).nullable(),
});
export type NameMatch = z.infer<typeof NameMatch>;

export const NameLookupResponse = z.strictObject({
  matches: z.array(NameMatch).max(NAME_LOOKUP_MAX),
});
export type NameLookupResponse = z.infer<typeof NameLookupResponse>;

/** Same kind + same name as search's exact tier sees it: case, accents and apostrophes aside. */
export const nameLookupKey = (kind: NameLookupKind, name: string) => `${kind}:${fold(name)}`;
