import { describe, expect, test } from "bun:test";
import {
  ENCOUNTER_FOLDER_TYPE,
  type EncounterFolderRecord,
} from "@shared/combat-tracker/encounter-list";
import {
  ENCOUNTER_ENTRY_TYPE,
  ENCOUNTER_TYPE,
  type EncounterRecord,
} from "@shared/combat-tracker/schemas";
import { createApp } from "../../app";
import { TEST_SECRET } from "../../testing/services";
import {
  createEncounterFolder,
  deleteEncounterFolder,
  duplicateEncounter,
  encounterEntriesIn,
  moveEncounterListEntry,
  renameEncounterFolder,
  setEncounterScene,
} from "./encounter-list";
import { createEncounter, updateEncounter } from "./encounters";
import { combatRecordTypes, redactEncounter } from "./records";
import { combatSetup } from "./testing";

function setup() {
  const t = combatSetup();
  const folder = (name: string, parentId: string | null = null) =>
    t.run<EncounterFolderRecord>(createEncounterFolder.name, { name, parentId });
  const enc = (name: string, folderId: string | null = null) =>
    t.run<EncounterRecord>(createEncounter.name, {
      name,
      partyCharacterIds: null,
      entries: [{ definitionId: t.h.goblinId, quantity: 2 }],
      folderId,
    });
  const level = (parentId: string | null) =>
    encounterEntriesIn(t.s.db, t.h.campaignId, parentId).map((e) => e.name);
  const move = (
    kind: "encounter" | "folder",
    id: string,
    parentId: string | null,
    beforeId: string | null,
  ) => t.run(moveEncounterListEntry.name, { kind, id, parentId, beforeId });
  return { ...t, folder, enc, level, move };
}

describe("FR-CBT-183 encounter folders", () => {
  test("FR-CBT-183 create, nest, rename; a new encounter joins its folder", () => {
    const t = setup();
    const act1 = t.folder("Act 1");
    const sub = t.folder("Phandalin", act1.id);
    const e = t.enc("Redbrand Hideout", sub.id);
    expect(e.folderId).toBe(sub.id);
    expect(t.level(sub.id)).toEqual(["Redbrand Hideout"]);
    expect(t.level(act1.id)).toEqual(["Phandalin"]);
    t.run(renameEncounterFolder.name, { id: act1.id, name: "Act One" });
    expect(t.events.at(-1)?.event.type).toBe("EncounterFolderRenamed");
    expect(t.logTypes().slice(-1)).toEqual(["EncounterFolderRenamed"]);
  });

  test("FR-CBT-183 nests at most 5 levels; unknown or other-campaign folder → not_found", () => {
    const t = setup();
    let parent: string | null = null;
    for (const n of ["1", "2", "3", "4", "5"]) parent = t.folder(n, parent).id;
    expect(t.err(() => t.folder("6", parent)).code).toBe("conflict");
    expect(t.err(() => t.folder("x", "nope")).code).toBe("not_found");
    expect(t.err(() => t.enc("x", "nope")).code).toBe("not_found");
  });

  test("FR-CBT-183 delete moves its encounters and subfolders up a level, in its place", () => {
    const t = setup();
    const a = t.folder("A");
    const b = t.folder("B");
    t.move("folder", b.id, null, a.id); // arranged root: B, A
    const inner = t.folder("Inner", a.id);
    const e = t.enc("Cave", a.id);
    t.run(deleteEncounterFolder.name, { id: a.id });
    const ev = t.events.at(-1)?.event;
    expect(ev?.type).toBe("EncounterFolderDeleted");
    expect(ev?.changes.find((c) => c.type === ENCOUNTER_FOLDER_TYPE && c.after === null)?.id).toBe(
      a.id,
    );
    expect(t.level(null)).toEqual(["B", "Inner", "Cave"]);
    const moved = ev?.changes.find((c) => c.type === ENCOUNTER_TYPE && c.id === e.id);
    expect((moved?.after as EncounterRecord | undefined)?.folderId).toBeNull();
    expect(inner.id).toBeTruthy();
  });

  test("FR-CBT-183 folders are DM only; the player's encounter never carries folder or order", () => {
    const rt = combatRecordTypes.find((r) => r.type === ENCOUNTER_FOLDER_TYPE);
    expect(rt?.audience).toBe("dm");
    const t = setup();
    const f = t.folder("Spoiler: the dragon");
    const e = t.enc("Lair", f.id);
    const redacted = redactEncounter({ ...e, status: "started" });
    expect(redacted).not.toHaveProperty("folderId");
    expect(redacted).not.toHaveProperty("position");
    expect(JSON.stringify(redacted)).not.toContain(f.id);
  });
});

describe("FR-CBT-184 arranging the Encounters list", () => {
  test("FR-CBT-184 a level never arranged: folders by name, then planned, then ended, newest first", () => {
    const t = setup();
    const old = t.enc("Old");
    t.enc("Newer");
    t.folder("Zeta");
    t.folder("Alpha");
    t.s.db.$client.run(`update encounter set status = 'ended' where id = '${old.id}'`);
    t.enc("Newest");
    expect(t.level(null)).toEqual(["Alpha", "Zeta", "Newest", "Newer", "Old"]);
  });

  test("FR-CBT-184 move numbers the level once; the same spot sends no event", () => {
    const t = setup();
    const a = t.enc("A");
    const b = t.enc("B");
    const f = t.folder("F");
    expect(t.level(null)).toEqual(["F", "B", "A"]);
    t.move("encounter", a.id, null, f.id);
    expect(t.level(null)).toEqual(["A", "F", "B"]);
    expect(t.events.at(-1)?.event.type).toBe("EncounterListMoved");
    const n = t.events.length;
    t.move("encounter", a.id, null, f.id);
    expect(t.events.length).toBe(n);
    // An arranged level takes a new encounter last.
    t.enc("C");
    expect(t.level(null)).toEqual(["A", "F", "B", "C"]);
    // Into a folder, then back out before B.
    t.move("encounter", b.id, f.id, null);
    expect(t.level(f.id)).toEqual(["B"]);
    t.move("encounter", b.id, null, a.id);
    expect(t.level(null)).toEqual(["B", "A", "F", "C"]);
  });

  test("FR-CBT-184 ended encounters trail, newest first, and a move never touches them", () => {
    const t = setup();
    const ended: string[] = [];
    for (let i = 0; i < 25; i++) ended.push(t.enc(`Old ${i}`).id);
    t.s.db.$client.run("update encounter set status = 'ended'");
    const a = t.enc("A");
    const b = t.enc("B");
    const f = t.folder("F");
    // One drag at a root with 25 ended fights: only the arranged entries change.
    t.move("encounter", a.id, null, f.id);
    const changes = t.events.at(-1)?.event.changes ?? [];
    expect(changes.map((c) => c.id).sort()).toEqual([a.id, b.id, f.id].sort());
    const root = t.level(null);
    expect(root.slice(0, 4)).toEqual(["A", "F", "B", "Old 24"]);
    expect(root.at(-1)).toBe("Old 0");
    // "Before an ended one" = after every arranged entry.
    t.move("encounter", a.id, null, ended[3] as string);
    expect(t.level(null).slice(0, 3)).toEqual(["F", "B", "A"]);
    // An ended one only changes folder: one change, its place unchanged.
    t.move("encounter", ended[0] as string, f.id, null);
    expect(t.events.at(-1)?.event.changes.map((c) => c.id)).toEqual([ended[0] as string]);
    expect(t.level(f.id)).toEqual(["Old 0"]);
    // A folder delete moves its ended ones up without numbering them.
    t.run(deleteEncounterFolder.name, { id: f.id });
    expect(t.level(null).slice(0, 2)).toEqual(["B", "A"]);
    expect(t.level(null).at(-1)).toBe("Old 0");
  });

  test("FR-CBT-184 refusals: folder into itself / too deep, stale beforeId, unknown target", () => {
    const t = setup();
    const a = t.folder("A");
    const b = t.folder("B", a.id);
    expect(t.err(() => t.move("folder", a.id, b.id, null)).code).toBe("conflict");
    expect(t.err(() => t.move("folder", a.id, a.id, null)).code).toBe("conflict");
    const e = t.enc("E");
    expect(t.err(() => t.move("encounter", e.id, null, "gone")).code).toBe("conflict");
    expect(t.err(() => t.move("encounter", e.id, "nope", null)).code).toBe("not_found");
    expect(t.err(() => t.move("encounter", "nope", null, null)).code).toBe("not_found");
  });

  test("FR-CBT-184 the builder's whole replace keeps the folder and order", () => {
    const t = setup();
    const f = t.folder("F");
    const e = t.enc("E", f.id);
    const after = t.run<EncounterRecord>(updateEncounter.name, {
      id: e.id,
      name: "E2",
      partyCharacterIds: null,
      entries: [],
    });
    expect(after.folderId).toBe(f.id);
    expect(after.position).toBe(e.position);
  });

  test("FR-CBT-184 REST: 401 without the DM secret, 204 on a move", async () => {
    const t = setup();
    const e = t.enc("E");
    const f = t.folder("F");
    const app = createApp(t.s);
    const body = JSON.stringify({ kind: "encounter", id: e.id, parentId: f.id, beforeId: null });
    const post = (headers: Record<string, string>) =>
      app.request("/api/encounter-list/move", {
        method: "POST",
        headers: { "content-type": "application/json", ...headers },
        body,
      });
    expect((await post({})).status).toBe(401);
    expect((await post({ authorization: `Bearer ${TEST_SECRET}` })).status).toBe(204);
    expect(t.level(f.id)).toEqual(["E"]);
  });
});

describe("FR-CBT-186 duplicate", () => {
  test("FR-CBT-186 a planned copy: name, entries, party, options, folder, scene", () => {
    const t = setup();
    const f = t.folder("F");
    const src = t.enc("Ambush", f.id);
    t.run(setEncounterScene.name, { id: src.id, sceneId: t.sceneId });
    const copy = t.run<EncounterRecord>(duplicateEncounter.name, { id: src.id });
    expect(copy).toMatchObject({
      name: "Ambush (copy)",
      status: "planned",
      folderId: f.id,
      sceneId: t.sceneId,
      createTokens: src.createTokens,
      addHidden: src.addHidden,
    });
    const ev = t.events.at(-1)?.event;
    expect(ev?.type).toBe("EncounterDuplicated");
    expect(ev?.payload).toEqual({ encounterId: copy.id, sourceId: src.id });
    expect(
      ev?.changes.filter((c) => c.type === ENCOUNTER_ENTRY_TYPE).map((c) => c.after),
    ).toMatchObject([{ definitionId: t.h.goblinId, quantity: 2, encounterId: copy.id }]);
  });

  test("FR-CBT-186 an ended encounter copies to planned; a long name is cut to fit", () => {
    const t = setup();
    const src = t.enc("x".repeat(60));
    t.s.db.$client.run(`update encounter set status = 'ended' where id = '${src.id}'`);
    const copy = t.run<EncounterRecord>(duplicateEncounter.name, { id: src.id });
    expect(copy.status).toBe("planned");
    expect([...copy.name].length).toBe(60);
    expect(copy.name.endsWith(" (copy)")).toBe(true);
  });
});

describe("FR-CBT-187 scene link", () => {
  test("FR-CBT-187 set and clear on a planned encounter; create takes one", () => {
    const t = setup();
    const e = t.enc("E");
    const linked = t.run<EncounterRecord>(setEncounterScene.name, { id: e.id, sceneId: t.sceneId });
    expect(linked.sceneId).toBe(t.sceneId);
    expect(t.events.at(-1)?.event.type).toBe("EncounterSceneSet");
    const cleared = t.run<EncounterRecord>(setEncounterScene.name, { id: e.id, sceneId: null });
    expect(cleared.sceneId).toBeNull();
    const made = t.run<EncounterRecord>(createEncounter.name, {
      name: "Linked",
      partyCharacterIds: null,
      entries: [],
      sceneId: t.sceneId,
    });
    expect(made.sceneId).toBe(t.sceneId);
  });

  test("FR-CBT-187 unknown scene → not_found; not planned → conflict", () => {
    const t = setup();
    const e = t.enc("E");
    expect(t.err(() => t.run(setEncounterScene.name, { id: e.id, sceneId: "nope" })).code).toBe(
      "not_found",
    );
    t.s.db.$client.run(`update encounter set status = 'ended' where id = '${e.id}'`);
    expect(t.err(() => t.run(setEncounterScene.name, { id: e.id, sceneId: t.sceneId })).code).toBe(
      "conflict",
    );
  });
});
