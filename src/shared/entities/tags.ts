// Creature tags (FR-ENT-45): DM-only labels on a campaign's custom creatures, plus the tag every
// character and imported monster carries implicitly. Same tag rules as image tags (FR-ASSET-39):
// one normaliser, fold-equal = one tag.

import { dedupeTags, ImageTag, tagKey } from "@shared/assets-pipeline/tags";
import { z } from "zod";

/** FR-ENT-45: built-in tags, in chip order. Never renamed. */
export const CREATURE_TAGS = ["Player", "Named NPC", "Generic NPC", "Monster"] as const;
export type BuiltInCreatureTag = (typeof CREATURE_TAGS)[number];

/** FR-ENT-45: tags per custom creature. */
export const CREATURE_TAGS_MAX = 8;

/** A character's implicit tag (never stored). */
export const PLAYER_TAG: BuiltInCreatureTag = "Player";
/** An imported (SRD / book) monster's implicit tag (never stored). */
export const MONSTER_TAG: BuiltInCreatureTag = "Monster";

const BUILT_IN_KEYS: ReadonlySet<string> = new Set(CREATURE_TAGS.map(tagKey));
export const isBuiltInCreatureTag = (tag: string): boolean => BUILT_IN_KEYS.has(tagKey(tag));

/** One tag: FR-ASSET-39's rules (trimmed, 1–24 chars, needs a letter or digit). */
export const CreatureTag = ImageTag;

/**
 * FR-ENT-45: a custom creature's tags, as given, fold-equal duplicates dropped, 0–8. A built-in
 * typed in another case is stored with the built-in's spelling ("named npc" → "Named NPC").
 */
export const CreatureTags = z
  .array(CreatureTag)
  .max(CREATURE_TAGS_MAX * 8)
  .transform((tags) =>
    dedupeTags(tags.map((t) => CREATURE_TAGS.find((b) => tagKey(b) === tagKey(t)) ?? t)),
  )
  .refine((t) => t.length <= CREATURE_TAGS_MAX, {
    message: `At most ${CREATURE_TAGS_MAX} tags per creature`,
  });

/** `PUT /api/entities/:id/tags` (FR-ENT-45, DM): whole replace of a custom creature's tags. */
export const SetEntityTagsBody = z.strictObject({ tags: CreatureTags });
export type SetEntityTagsBody = z.input<typeof SetEntityTagsBody>;

/**
 * FR-ENT-45 (derived): the tags a definition shows and filters by. Character → `Player`;
 * imported monster → `Monster`; a pet → `Player` plus its stored tags; another custom creature →
 * its stored tags, or `Monster` while it has none.
 */
export function creatureTagsOf(def: {
  kind: string;
  campaignId: string | null;
  tags?: readonly string[];
  companionOf?: string | null;
}): readonly string[] {
  if (def.kind === "character") return [PLAYER_TAG];
  if (def.campaignId === null) return [MONSTER_TAG];
  const stored = def.tags ?? [];
  if ((def.companionOf ?? null) !== null) {
    return hasTag(stored, PLAYER_TAG) ? stored : [PLAYER_TAG, ...stored];
  }
  return stored.length > 0 ? stored : [MONSTER_TAG];
}

/** True when `tags` holds `tag` (fold-equal). */
export const hasTag = (tags: readonly string[], tag: string): boolean => {
  const k = tagKey(tag);
  return tags.some((t) => tagKey(t) === k);
};
