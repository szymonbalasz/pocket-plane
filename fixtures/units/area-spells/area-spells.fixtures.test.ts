import { afterAll, describe, expect, test } from "bun:test";
import { closeDb } from "@server/db/client";
import { aoeTemplate, combatant, creatureSheet, effect, encounter } from "@server/db/schema";
import { magicResistantCombatants } from "@server/features/combat-tracker/magic-resistance";
import { spellTextsOf } from "@server/features/compendium/spell-texts";
import { onSuccessOfTexts } from "@shared/compendium/on-success";
import { asc } from "drizzle-orm";
import { loadBundle } from "../../index";

const cleanups: (() => void)[] = [];
afterAll(() => {
  for (const c of cleanups) c();
});

describe("area-spells fixtures (AREA §13)", () => {
  test("FR-AREA-12 bundle area-spells loads from empty: the fight, its odd creatures, Mira's rows, Fog Cloud", async () => {
    const r = await loadBundle("area-spells", { testMode: true });
    cleanups.push(r.cleanup);
    expect(r.manifest.status).toBe("complete");
    const db = r.openDb();
    try {
      const enc = db.select().from(encounter).get();
      expect([enc?.name, enc?.status, enc?.round]).toEqual(["Warren Raid", "started", 1]);
      const cs = db.select().from(combatant).orderBy(asc(combatant.seq)).all();
      expect(cs.map((c) => c.name)).toEqual([
        "Mira",
        "Thorn",
        "Goblin",
        ...[2, 3, 4, 5, 6, 7, 8].map((n) => `Goblin ${n}`),
        "Cloaked figure",
        "Quasit",
      ]);
      expect(cs.filter((c) => c.hidden).map((c) => c.name)).toEqual(["Goblin 7"]);
      const by = (name: string) => cs.find((c) => c.name === name)?.id as string;
      expect(cs.every((c) => c.tokenId !== null)).toBe(true);
      const ward = db.select().from(effect).all();
      expect(ward.map((e) => [e.label, e.targetCombatantId])).toEqual([
        ["Fire Ward", by("Goblin 8")],
      ]);
      expect(magicResistantCombatants(db, enc?.campaignId ?? "", enc?.id ?? "")).toEqual([
        by("Quasit"),
      ]);
      const spells = db
        .select()
        .from(creatureSheet)
        .all()
        .flatMap((s) => s.spells as object[]);
      expect(spells).toMatchObject([{ name: "Fireball" }, { name: "Sacred Flame" }]);
      expect(db.select().from(aoeTemplate).all()).toMatchObject([
        { label: "Fog Cloud", shape: "sphere", size: 5, x: 11, y: 5 },
      ]);
      // FR-AREA-07: both cards read what a success does from the SRD's own words.
      const read = spellTextsOf(db);
      const viewer = { role: "dm" as const, campaignId: enc?.campaignId ?? "", playerId: null };
      expect(onSuccessOfTexts(read(viewer, "Fireball"))).toBe("half");
      expect(onSuccessOfTexts(read(viewer, "Sacred Flame"))).toBe("none");
    } finally {
      closeDb(db);
    }
  });
});
