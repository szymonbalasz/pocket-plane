import { expect, test } from "bun:test";
import type { EncounterFolderRecord } from "@shared/combat-tracker/encounter-list";
import type { EncounterEntryRecord, EncounterRecord } from "@shared/combat-tracker/schemas";
import { DEFAULT_PREFS, listPrefsKey, readListPrefs, writeListPrefs } from "./encounter-list-prefs";
import {
  creatureCount,
  creatureNamesOf,
  encounterTree,
  folderPath,
  plannedGroups,
  searchEncounters,
} from "./encounter-list-view";

const folder = (id: string, name: string, parentId: string | null = null, position = 0) =>
  ({ id, name, parentId, position, seq: 1, campaignId: "c" }) as EncounterFolderRecord;
const enc = (
  id: string,
  seq: number,
  status: EncounterRecord["status"],
  folderId: string | null = null,
  sceneId: string | null = null,
) => ({ id, seq, status, name: id, folderId, position: 0, sceneId }) as unknown as EncounterRecord;
const entry = (encounterId: string, definitionId: string, quantity: number) =>
  ({ encounterId, definitionId, quantity }) as EncounterEntryRecord;

const folders = [
  folder("act1", "Act 1"),
  folder("town", "Phandalin", "act1"),
  folder("act2", "Act 2"),
];
const list = [
  enc("old", 1, "ended", "town"),
  enc("live", 2, "started", "act1"),
  enc("cave", 3, "planned", "act1", "scene-cave"),
  enc("road", 4, "planned"),
  enc("inn", 5, "planned", "town", "scene-inn"),
  enc("lost", 6, "ended"),
];
const names = (nodes: ReturnType<typeof encounterTree>["tree"]): unknown[] =>
  nodes.map((n) => (n.item ? n.item.id : [n.folder.name, names(n.children)]));

test("FR-CBT-183 FR-CBT-185 the tree: folders first, the started one pinned, ended hidden and counted", () => {
  const r = encounterTree(folders, list, { showEnded: false, sceneId: null });
  expect(r.pinned?.id).toBe("live");
  expect(r.hiddenEnded).toBe(2);
  expect(names(r.tree)).toEqual([
    ["Act 1", [["Phandalin", ["inn"]], "cave"]],
    ["Act 2", []],
    "road",
  ]);
  const all = encounterTree(folders, list, { showEnded: true, sceneId: null });
  expect(all.hiddenEnded).toBe(0);
  // Planned before ended in a level never arranged, newest first.
  expect(names(all.tree)).toEqual([
    ["Act 1", [["Phandalin", ["inn", "old"]], "cave"]],
    ["Act 2", []],
    "road",
    "lost",
  ]);
});

test("FR-CBT-188 This scene keeps only its encounters and drops the folders it empties", () => {
  const r = encounterTree(folders, list, { showEnded: true, sceneId: "scene-inn" });
  expect(names(r.tree)).toEqual([["Act 1", [["Phandalin", ["inn"]]]]]);
});

test("FR-CBT-189 search: names, then creatures, under the filters; empty query → nothing", () => {
  const entries = [entry("road", "gob", 3), entry("cave", "wolf", 2), entry("cave", "gob", 1)];
  const nameOf = (id: string) => ({ gob: "Goblin", wolf: "Wolf" })[id];
  const creatures = (e: EncounterRecord) => creatureNamesOf(e, entries, nameOf);
  const f = { showEnded: false, sceneId: null };
  expect(searchEncounters(folders, list, "", f, creatures)).toEqual([]);
  expect(searchEncounters(folders, list, "goblin", f, creatures).map((e) => e.id)).toEqual([
    "cave",
    "road",
  ]);
  expect(searchEncounters(folders, list, "cave", f, creatures).map((e) => e.id)).toEqual(["cave"]);
  // Ended ones only with Show ended; the started one always.
  expect(searchEncounters(folders, list, "lost", f, creatures)).toEqual([]);
  expect(searchEncounters(folders, list, "live", f, creatures).map((e) => e.id)).toEqual(["live"]);
  expect(creatureCount(list[2] as EncounterRecord, entries)).toBe(3);
});

test("FR-CBT-191 the token menu: open first, then the root's, then each folder by path", () => {
  const { open, groups } = plannedGroups(folders, list, "cave");
  expect(open?.id).toBe("cave");
  expect(groups.map((g) => [g.path, g.encounters.map((e) => e.id)])).toEqual([
    ["", ["road"]],
    ["Act 1 › Phandalin", ["inn"]],
  ]);
  expect(folderPath(folders, "town")).toBe("Act 1 › Phandalin");
  expect(folderPath(folders, null)).toBe("");
});

test("FR-CBT-185 view settings: per campaign, defaults on bad or blocked storage", () => {
  const store = new Map<string, string>();
  const backend = () => ({
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
  expect(readListPrefs("c1", backend)).toEqual(DEFAULT_PREFS);
  writeListPrefs("c1", { showEnded: true, thisScene: false, closed: ["f"] }, backend);
  expect(readListPrefs("c1", backend)).toEqual({
    showEnded: true,
    thisScene: false,
    closed: ["f"],
  });
  expect(readListPrefs("c2", backend)).toEqual(DEFAULT_PREFS);
  store.set(listPrefsKey("c1"), "{not json");
  expect(readListPrefs("c1", backend)).toEqual(DEFAULT_PREFS);
  const blocked = () => {
    throw new Error("blocked");
  };
  expect(readListPrefs("c1", blocked)).toEqual(DEFAULT_PREFS);
  expect(() => writeListPrefs("c1", DEFAULT_PREFS, blocked)).not.toThrow();
});
