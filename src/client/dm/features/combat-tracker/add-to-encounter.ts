// Token menu "Add to encounter ▸" (FR-CBT-182, #487), pure part (bun test): the selected tokens'
// creatures become enemy entries of a new or a planned encounter, one per token, merged per
// creature (capped at QUANTITY_MAX, as the builder's picks). Characters and pets are skipped: the
// party and pets join at Start (FR-CBT-66, -109). The encounter stores creatures, not tokens:
// Start binds the scene's free tokens of each creature in placement order (FR-CBT-64).
import { addPick, type DraftEntry } from "./encounter-draft";

export interface PickDef {
  kind: string;
  companionOf?: string | null;
}

/** The tokens' creature ids, one per token in order; `skipped` = characters, pets, unknown. */
export function picksFromTokens(
  tokens: readonly { definitionId: string }[],
  defOf: (id: string) => PickDef | undefined,
): { ids: string[]; skipped: number } {
  const ids: string[] = [];
  for (const t of tokens) {
    const d = defOf(t.definitionId);
    if (d && d.kind === "monster" && (d.companionOf ?? null) === null) ids.push(t.definitionId);
  }
  return { ids, skipped: tokens.length - ids.length };
}

/** `entries` plus one enemy pick per id; `capped` when a creature hit QUANTITY_MAX. */
export function addPicks(
  entries: readonly DraftEntry[],
  ids: readonly string[],
): { entries: DraftEntry[]; capped: boolean } {
  const out = ids.reduce<DraftEntry[]>((acc, id) => addPick(acc, id), [...entries]);
  const total = (es: readonly DraftEntry[]) => es.reduce((n, e) => n + e.quantity, 0);
  return { entries: out, capped: total(out) < total(entries) + ids.length };
}
