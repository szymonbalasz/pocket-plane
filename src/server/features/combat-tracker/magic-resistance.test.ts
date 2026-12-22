// FR-AREA-14: which monsters of a fight have Magic Resistance, over the REST read: imported (the
// bundled SRD's Quasit), derived with and without copied text, custom rows; DM only.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { CHARX_INTENTS } from "@shared/character-sheet/sheet";
import { and, eq } from "drizzle-orm";
import { combatant, compendiumEntry, player } from "../../db/schema";
import { startTestServer, type TestServer } from "../../testing/harness";
import { TEST_SECRET } from "../../testing/services";
import { DERIVE_MONSTER } from "../compendium/derive";
import { IMPORT_RECORDED } from "../compendium/import";
import { loadSrd51 } from "../compendium/sources/srd-5.1";
import { createEntity } from "../entities/commands";
import { areaSetup } from "./area-testing";
import { isMagicResistance } from "./magic-resistance";

test("FR-AREA-14 the trait's name: case and a trailing bracket ignored", () => {
  for (const n of ["Magic Resistance", "magic resistance ", "Magic Resistance (Aura)"]) {
    expect(isMagicResistance(n)).toBe(true);
  }
  for (const n of ["Limited Magic Resistance", "Magic Resistance Aura", "Magic Weapons", ""]) {
    expect(isMagicResistance(n)).toBe(false);
  }
});

describe("FR-AREA-14 GET /api/encounters/:id/magic-resistance", () => {
  const t = areaSetup();
  let h: TestServer;
  const custom = (name: string, extra: object = {}) =>
    t.run<{ id: string }>(createEntity.name, {
      kind: "monster",
      name,
      statBlock: { size: "tiny", ac: 13, hpMax: 7, initBonus: 3, attacks: [], cr: "1" },
      ...extra,
    }).id;
  const feature = (creatureId: string, name: string) =>
    t.run(CHARX_INTENTS.putRow, { creatureId, list: "features", row: { name } });

  beforeAll(async () => {
    const b = loadSrd51();
    t.run(IMPORT_RECORDED, {
      source: { ...b.source },
      version: b.version,
      responses: b.responses,
    });
    const quasit = t.s.db
      .select()
      .from(compendiumEntry)
      .where(and(eq(compendiumEntry.kind, "monster"), eq(compendiumEntry.name, "Quasit")))
      .get();
    if (!quasit?.definitionId) throw new Error("no SRD Quasit");
    const derive = (name: string, copyText: boolean) =>
      t.run<{ entity: { id: string } }>(DERIVE_MONSTER, {
        entryId: quasit.id,
        entity: {
          kind: "monster",
          name,
          statBlock: { size: "tiny", ac: 13, hpMax: 7, initBonus: 3, attacks: [], cr: "1" },
        },
        copyText,
      }).entity.id;
    const plain = derive("Plain Imp", false);
    const copied = derive("Copied Imp", true);
    // Its own Features rows decide: the DM took the trait off this one.
    const edited = derive("Tamed Imp", false);
    feature(edited, "Keen Smell");
    const ward = custom("Warded Golem");
    feature(ward, "Keen Smell");
    feature(ward, "MAGIC RESISTANCE (golem)");
    const none = custom("Mud Golem");
    // A creature derived from a custom one without rows of its own.
    const heir = custom("Warded Heir", { derivedFromId: ward });
    t.run("cbtx.addCombatants", {
      encounterId: t.enc.id,
      items: [quasit.definitionId, plain, copied, edited, ward, none, heir].map((definitionId) => ({
        definitionId,
        quantity: 1,
      })),
    });
    h = await startTestServer({ db: t.s.db, fake: false });
  });
  afterAll(() => h.stop());

  const read = (secret: string, id = t.enc.id) =>
    fetch(`${h.http}/api/encounters/${id}/magic-resistance`, {
      headers: { authorization: `Bearer ${secret}` },
    });

  test("FR-AREA-14 imported, derived without copied text, copied, custom; the sheet's rows win over the base", async () => {
    const res = await read(TEST_SECRET);
    expect(res.status).toBe(200);
    const { combatantIds } = (await res.json()) as { combatantIds: string[] };
    const nameOf = (id: string) =>
      t.s.db.select().from(combatant).where(eq(combatant.id, id)).get()?.name ?? id;
    expect(combatantIds.map(nameOf).sort()).toEqual([
      "Copied Imp",
      "Plain Imp",
      "Quasit",
      "Warded Golem",
      "Warded Heir",
    ]);
  });

  test("FR-AREA-14 players are refused; an unknown encounter is not found", async () => {
    const link = t.s.db.select().from(player).where(eq(player.id, t.h.p1.id)).get()?.linkToken;
    const asPlayer = await read(link ?? "");
    expect(asPlayer.status).toBeGreaterThanOrEqual(401);
    expect(await asPlayer.text()).not.toContain("combatantIds");
    expect((await read(TEST_SECRET, "nope")).status).toBe(404);
  });
});
