// The Encounters list's view (FR-CBT-183–190), pure part (bun test): the tree the window draws
// under its filters, search, folder paths and the token menu's planned encounters by folder.
// Order and nesting are the Scenes list's (`@shared/scenes-map/list-tree`) with `encounterRank`.
import {
  type EncounterFolderRecord,
  encounterRank,
  encounterTail,
} from "@shared/combat-tracker/encounter-list";
import type { EncounterEntryRecord, EncounterRecord } from "@shared/combat-tracker/schemas";
import { type SceneTreeNode, sceneOrder, sceneTree } from "@shared/scenes-map/list-tree";
import { foldName, queryWords, searchTier, textWordsOf } from "@shared/search/match";

/** One encounter as a tree item. */
export interface ListEncounter {
  kind: "encounter";
  id: string;
  name: string;
  seq: number;
  position: number;
  folderId: string | null;
  rank: number;
  tail: number;
  encounter: EncounterRecord;
}

export type EncounterNode = SceneTreeNode<EncounterFolderRecord, ListEncounter>;

export const toListItem = (e: EncounterRecord): ListEncounter => ({
  kind: "encounter",
  id: e.id,
  name: e.name,
  seq: e.seq,
  // FR-CBT-184: an ended one trails its level unnumbered (as the server reads it).
  position: e.status === "ended" ? 0 : (e.position ?? 0),
  folderId: e.folderId ?? null,
  rank: encounterRank(e),
  tail: encounterTail(e),
  encounter: e,
});

/** The window's filters (FR-CBT-185, -188); browser-local. */
export interface ListFilters {
  /** FR-CBT-185: ended encounters listed too. */
  showEnded: boolean;
  /** FR-CBT-188: only encounters linked to this scene (null = no filter). */
  sceneId: string | null;
}

/** An encounter the list shows under `filters`; the started one is pinned above the tree. */
export function listed(e: EncounterRecord, filters: ListFilters): boolean {
  if (e.status === "ended" && !filters.showEnded) return false;
  if (filters.sceneId !== null && e.sceneId !== filters.sceneId) return false;
  return true;
}

/** Drops folders with nothing listed in them (or below them). */
function prune(nodes: readonly EncounterNode[]): EncounterNode[] {
  return nodes.flatMap((n): EncounterNode[] => {
    if (n.item) return [n];
    const children = prune(n.children);
    return children.length > 0 ? [{ folder: n.folder, children }] : [];
  });
}

/**
 * FR-CBT-183–185, -188: the list's tree (no started encounter: it is pinned above), the ended ones
 * the toggle hides, and whether a filter narrows it. A scene filter leaves out folders it empties;
 * otherwise every folder shows, empty or not, so there is always somewhere to drop.
 */
export function encounterTree(
  folders: readonly EncounterFolderRecord[],
  encounters: readonly EncounterRecord[],
  filters: ListFilters,
): { tree: EncounterNode[]; pinned: EncounterRecord | null; hiddenEnded: number } {
  const pinned = encounters.find((e) => e.status === "started") ?? null;
  const items = encounters.filter((e) => e.status !== "started" && listed(e, filters));
  const hiddenEnded = filters.showEnded
    ? 0
    : encounters.filter((e) => e.status === "ended" && listed(e, { ...filters, showEnded: true }))
        .length;
  const tree = sceneTree(folders, items.map(toListItem));
  return { tree: filters.sceneId !== null ? prune(tree) : tree, pinned, hiddenEnded };
}

/** "Act 1 › Phandalin" for a folder id; "" for the root. */
export function folderPath(folders: readonly EncounterFolderRecord[], id: string | null): string {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const names: string[] = [];
  let at = id ? byId.get(id) : undefined;
  while (at && names.length <= folders.length) {
    names.unshift(at.name);
    at = at.parentId ? byId.get(at.parentId) : undefined;
  }
  return names.join(" › ");
}

/**
 * FR-CBT-189 search: encounters (the started one too) whose name, or a creature in them, holds
 * every typed word, under the filters; name matches first (the shared matcher's tiers), then list
 * order. `creatureNames(e)`: the names of its entries' creatures. Empty query → [].
 */
export function searchEncounters(
  folders: readonly EncounterFolderRecord[],
  encounters: readonly EncounterRecord[],
  q: string,
  filters: ListFilters,
  creatureNames: (e: EncounterRecord) => readonly string[],
): EncounterRecord[] {
  const words = queryWords(q);
  if (words.length === 0) return [];
  const order = new Map(
    sceneOrder(folders, encounters.map(toListItem)).map((item, i) => [item.id, i]),
  );
  return encounters
    .filter((e) => e.status === "started" || listed(e, filters))
    .flatMap((e) => {
      const tier = searchTier(foldName(e.name), textWordsOf(creatureNames(e).join(" ")), words);
      return tier === null ? [] : [{ e, tier }];
    })
    .sort((a, b) => a.tier - b.tier || (order.get(a.e.id) ?? 0) - (order.get(b.e.id) ?? 0))
    .map((x) => x.e);
}

/** FR-CBT-189: the creature names of an encounter's entries (each once), for search and rows. */
export function creatureNamesOf(
  e: EncounterRecord,
  entries: readonly EncounterEntryRecord[],
  nameOf: (definitionId: string) => string | undefined,
): string[] {
  const names = entries
    .filter((x) => x.encounterId === e.id)
    .flatMap((x) => nameOf(x.definitionId) ?? []);
  return [...new Set(names)];
}

/** FR-CBT-190: the row's creature count (every entry, friendly ones too). */
export function creatureCount(
  e: EncounterRecord,
  entries: readonly EncounterEntryRecord[],
): number {
  return entries.filter((x) => x.encounterId === e.id).reduce((n, x) => n + x.quantity, 0);
}

/** A group of the token menu's "Add to encounter ▸" (FR-CBT-191): its folder path, "" = root. */
export interface PlannedGroup {
  path: string;
  encounters: EncounterRecord[];
}

/**
 * FR-CBT-191: the planned encounters for "Add to encounter ▸": the one open in the editor first
 * (its own group, path null), then by folder in list order, the root's first.
 */
export function plannedGroups(
  folders: readonly EncounterFolderRecord[],
  encounters: readonly EncounterRecord[],
  openId: string | null,
): { open: EncounterRecord | null; groups: PlannedGroup[] } {
  const planned = encounters.filter((e) => e.status === "planned");
  const open = planned.find((e) => e.id === openId) ?? null;
  const groups = new Map<string | null, EncounterRecord[]>();
  for (const item of sceneOrder(folders, planned.filter((e) => e !== open).map(toListItem))) {
    const at = folders.some((f) => f.id === item.folderId) ? item.folderId : null;
    groups.set(at, [...(groups.get(at) ?? []), item.encounter]);
  }
  const root = groups.get(null);
  return {
    open,
    groups: [
      ...(root ? [{ path: "", encounters: root }] : []),
      ...[...groups].flatMap(([id, list]) =>
        id === null ? [] : [{ path: folderPath(folders, id), encounters: list }],
      ),
    ],
  };
}
