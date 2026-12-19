// biome-ignore-all lint/suspicious/noThenProperty: `then` is the rule's effect field (MOD §8.4); rules are data, never awaited.
// FR-ENT-14 (OQ-ENT-07 decided 2026-12-19): `entities.delete` / `DELETE /api/entities/:id`.
import { describe, expect, test } from "bun:test";
import { CREATURE_SHEET_TYPE } from "@shared/character-sheet/sheet";
import { ROLL_MACRO_TYPE } from "@shared/dice-extras/macros";
import { TRIGGER_INTENTS } from "@shared/effect-modifiers/trigger-intents";
import { RULE_TRIGGER_TYPE } from "@shared/effect-modifiers/trigger-records";
import { ENTITY_TYPE } from "@shared/entities/schemas";
import { EntityDeleted } from "@shared/events/entities";
import { MAP_INTENTS } from "@shared/scenes-map/schemas";
import { getTableConfig, type SQLiteTable } from "drizzle-orm/sqlite-core";
import { createApp } from "../../app";
import * as schema from "../../db/schema";
import { readEventLog } from "../../events/log";
import { TEST_SECRET } from "../../testing/services";
import { createEncounter } from "../combat-tracker/encounters";
import { endCommand, startCommand } from "../combat-tracker/lifecycle";
import { combatSetup } from "../combat-tracker/testing";
import { saveMacro } from "../dice-extras/macros";
import { createScene, placeToken } from "../scenes-map/commands";
import { CREATE, UPDATE } from "./commands";
import {
  CHARACTER_DELETE_MESSAGE,
  DELETE,
  ENTITY_REFERENCES,
  PET_DELETE_MESSAGE,
  USES_SHOWN_MAX,
  usedMessage,
} from "./delete";
import { CREATE_PET } from "./pets";
import { goblinBlock } from "./testing";

const rule = {
  on: "hit",
  when: [{ if: "via", via: "weapon" }],
  every: "turn",
  then: { do: "damage", formula: "1d6", type: "radiant" },
};

function setup() {
  const t = combatSetup();
  const custom = (name: string) =>
    t.run<{ id: string }>(CREATE, { kind: "monster", name, statBlock: goblinBlock }).id;
  const del = (id: string, actor = t.h.dm) => t.run<{ entityId: string }>(DELETE, { id }, actor);
  const exists = (id: string) =>
    (t.s.db.$client
      .query<{ n: number }, [string]>("SELECT count(*) AS n FROM entity WHERE id = ?")
      .get(id)?.n ?? 0) === 1;
  return { ...t, custom, del, exists };
}

describe("entities.delete (FR-ENT-14)", () => {
  test("FR-ENT-14 deletes an unused custom monster with its NPC sheet, triggers and macros", () => {
    const t = setup();
    const id = t.custom("Belamon (old)");
    t.run("char.edit", { creatureId: id, set: { notes: "made by mistake" } });
    const triggerId = t.run<{ triggerId: string }>(TRIGGER_INTENTS.putTrigger, {
      trigger: { definitionId: id, name: "Smite", enabled: true, rule },
    }).triggerId;
    const macroId = t.run<{ macroId: string }>(saveMacro.name, {
      name: "Claws",
      expression: "2d6",
      category: "damage",
      creatureId: id,
    }).macroId;
    const before = t.events.length;
    const logBefore = readEventLog(t.s.db).length;

    expect(t.del(id)).toEqual({ entityId: id });

    expect(t.exists(id)).toBe(false);
    expect(t.count("creature_sheet WHERE entity_id = '" + id + "'")).toBe(0);
    expect(t.count("rule_trigger WHERE definition_id = '" + id + "'")).toBe(0);
    expect(t.count("roll_macro WHERE creature_id = '" + id + "'")).toBe(0);
    const evs = t.events.slice(before).map((d) => d.event);
    expect(evs.map((e) => e.type)).toEqual([EntityDeleted.type]);
    const ev = evs[0] as (typeof evs)[number];
    expect(ev.payload).toEqual({ entityId: id, name: "Belamon (old)" });
    const deletes = ev.changes.map((c) => [c.type, c.id, c.after]);
    expect(deletes).toContainEqual([CREATURE_SHEET_TYPE, id, null]);
    expect(deletes).toContainEqual([RULE_TRIGGER_TYPE, triggerId, null]);
    expect(deletes).toContainEqual([ROLL_MACRO_TYPE, macroId, null]);
    expect(deletes.at(-1)).toEqual([ENTITY_TYPE, id, null]);
    expect(readEventLog(t.s.db).length).toBe(logBefore + 1);
    // Gone from the DM's snapshot; players never had it.
    const dm = t.h.snapshot(t.h.viewer("dm"));
    expect(((dm[ENTITY_TYPE] ?? []) as { id: string }[]).some((e) => e.id === id)).toBe(false);
  });

  test("FR-ENT-14 a placed token blocks, naming the scene; nothing changes", () => {
    const t = setup();
    const logBefore = readEventLog(t.s.db).length;
    const e = t.err(() => t.del(t.eliteId));
    expect(e.code).toBe("conflict");
    expect(e.message).toBe(
      "Elite Goblin Warrior is still used: a token on Goblin Ambush. Remove those first.",
    );
    expect(t.exists(t.eliteId)).toBe(true);
    expect(readEventLog(t.s.db).length).toBe(logBefore);
  });

  test("FR-ENT-14 the token gone, an encounter entry still blocks; then it deletes", () => {
    const t = setup();
    t.run(MAP_INTENTS.deleteToken, { tokenId: t.tokens.elite });
    const enc = t.createAmbush();
    const e = t.err(() => t.del(t.eliteId));
    expect(e.code).toBe("conflict");
    expect(e.message).toContain("encounter Ambush at the Ford");
    t.run("cbt.deleteEncounter", { id: enc.id });
    expect(t.del(t.eliteId)).toEqual({ entityId: t.eliteId });
  });

  test("FR-ENT-14 a creature that fought can't be deleted, during or after the fight", () => {
    const t = setup();
    const enc = t.createAmbush();
    t.run(startCommand.name, { encounterId: enc.id, sceneId: t.sceneId });
    // Its token stays on the map: the fight is named first, a token would never unblock it.
    const during = t.err(() => t.del(t.eliteId));
    expect(during.code).toBe("conflict");
    expect(during.message).toBe(
      "Elite Goblin Warrior has been in a fight (encounter Ambush at the Ford), so it can't be " +
        "deleted. Rename or retag it instead.",
    );
    t.run(endCommand.name, { encounterId: enc.id });
    expect(t.err(() => t.del(t.eliteId)).message).toBe(during.message);
    // The ended encounter can't be removed, so the refusal never says "Remove those first".
    expect(t.err(() => t.run("cbt.deleteEncounter", { id: enc.id })).code).toBe("conflict");
    expect(t.exists(t.eliteId)).toBe(true);
  });

  test("FR-ENT-14 a released pet deletes like any custom monster", () => {
    const t = setup();
    const pet = t.run<{ id: string }>(CREATE_PET, {
      baseDefinitionId: t.h.wolfId,
      companionOf: t.miraId,
      name: "Wolfie",
    });
    const rec = t.s.db.$client
      .query<{ s: string }, [string]>("SELECT stat_block AS s FROM entity WHERE id = ?")
      .get(pet.id);
    t.run(UPDATE, {
      id: pet.id,
      name: "Wolfie",
      portraitAssetId: null,
      tokenShape: null,
      statBlock: JSON.parse(rec?.s ?? "{}"),
      companionOf: null,
    });
    expect(t.del(pet.id)).toEqual({ entityId: pet.id });
  });

  test("FR-ENT-14 tokens are counted per scene; more than five places are summarised", () => {
    const t = setup();
    const id = t.custom("Crossbow Grunt (old)");
    const s2 = t.run<{ id: string }>(createScene.name, { name: "Town", mapAssetId: "map-town" });
    for (const [sceneId, col] of [
      [t.sceneId, 1],
      [t.sceneId, 3],
      [s2.id, 1],
    ] as const) {
      t.run(placeToken.name, { sceneId, definitionId: id, col, row: 1 });
    }
    t.run(createEncounter.name, {
      name: "Gate",
      partyCharacterIds: null,
      entries: [{ definitionId: id, quantity: 1 }],
    });
    const e = t.err(() => t.del(id));
    expect(e.message).toBe(
      "Crossbow Grunt (old) is still used: 2 tokens on Goblin Ambush, a token on Town, " +
        "encounter Gate. Remove those first.",
    );
    const many = Array.from({ length: USES_SHOWN_MAX + 2 }, (_, i) => `encounter E${i}`);
    expect(usedMessage("X", many)).toBe(
      "X is still used: encounter E0, encounter E1, encounter E2, encounter E3, encounter E4 " +
        "and 2 more. Remove those first.",
    );
  });

  test("FR-ENT-14 imported → forbidden, character → invalid, other campaign → not_found", () => {
    const t = setup();
    expect(t.err(() => t.del(t.h.goblinId)).code).toBe("forbidden");
    const c = t.err(() => t.del(t.miraId));
    expect(c.code).toBe("invalid");
    expect(c.message).toBe(CHARACTER_DELETE_MESSAGE);
    expect(t.err(() => t.del("no-such-id")).code).toBe("not_found");
    const other = t.run<{ id: string }>(
      CREATE,
      { kind: "monster", name: "Elsewhere", statBlock: goblinBlock },
      { ...t.h.dm, campaignId: t.h.secondCampaignId },
    ).id;
    expect(t.err(() => t.del(other)).code).toBe("not_found");
    expect(t.exists(other)).toBe(true);
  });

  test("FR-ENT-14 a pet is refused until released", () => {
    const t = setup();
    const pet = t.run<{ id: string }>(CREATE_PET, {
      baseDefinitionId: t.h.wolfId,
      companionOf: t.miraId,
      name: "Wolfie",
    }).id;
    const e = t.err(() => t.del(pet));
    expect(e.code).toBe("conflict");
    expect(e.message).toBe(PET_DELETE_MESSAGE);
  });

  test("FR-ENT-14 REST: DM 200, no DM secret 401, refusal 409 with the message", async () => {
    const t = setup();
    const id = t.custom("Orc Grunt (old)");
    const app = createApp(t.s);
    const call = (eid: string, secret?: string) =>
      app.request(`/api/entities/${eid}`, {
        method: "DELETE",
        headers: secret ? { authorization: `Bearer ${secret}` } : {},
      });
    expect((await call(id)).status).toBe(401);
    const ok = await call(id, TEST_SECRET);
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ entityId: id });
    const used = await call(t.eliteId, TEST_SECRET);
    expect(used.status).toBe(409);
    expect(JSON.stringify(await used.json())).toContain("a token on Goblin Ambush");
  });
});

describe("FR-ENT-14 every reference to a creature is classified", () => {
  test("FR-ENT-14 schema walk: each FK to entity.id is a block, owned or other", () => {
    const listed = new Set<string>([
      ...ENTITY_REFERENCES.blocks,
      ...ENTITY_REFERENCES.owned,
      ...ENTITY_REFERENCES.other,
    ]);
    const unclassified: string[] = [];
    const seen: string[] = [];
    for (const v of Object.values(schema)) {
      if (!v || typeof v !== "object" || !(Symbol.for("drizzle:IsDrizzleTable") in v)) continue;
      const cfg = getTableConfig(v as SQLiteTable);
      for (const fk of cfg.foreignKeys) {
        const ref = fk.reference();
        if (getTableConfig(ref.foreignTable).name !== "entity") continue;
        for (const col of ref.columns) {
          const key = `${cfg.name}.${col.name}`;
          seen.push(key);
          if (!listed.has(key)) unclassified.push(key);
        }
      }
    }
    expect(seen).toContain("token.definition_id"); // the walk found the tables
    expect(unclassified).toEqual([]);
  });
});
