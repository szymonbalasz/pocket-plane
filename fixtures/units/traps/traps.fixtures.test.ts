import { afterAll, describe, expect, test } from "bun:test";
import { closeDb } from "@server/db/client";
import {
  campaign,
  effect,
  entity,
  mapNote,
  player,
  rollRequest,
  scene,
  token,
} from "@server/db/schema";
import { toRequestRecord } from "@server/features/dice-extras/table-rows";
import { and, eq, isNull } from "drizzle-orm";
import { loadBundle } from "../../index";
import { TRAPS } from "./traps-notes";

const cleanups: (() => void)[] = [];
afterAll(() => {
  for (const c of cleanups) c();
});

describe("traps fixtures (TRAP §13)", () => {
  test("FR-TRAP-12 bundle traps loads from empty: Trap Hall active with Mira and Brakka, two hidden trapped DM notes", async () => {
    const r = await loadBundle("traps", { testMode: true });
    cleanups.push(r.cleanup);
    expect(r.manifest.status).toBe("complete");
    const db = r.openDb();
    try {
      const cid = db.select().from(campaign).where(eq(campaign.active, true)).get()?.id as string;
      const hall = db.select().from(scene).where(eq(scene.name, "Trap Hall")).get();
      expect(hall?.id).toBeString();
      expect(hall?.active).toBe(true);
      expect(hall?.campaignId).toBe(cid);
      const pcs = db.select().from(entity).where(eq(entity.kind, "character")).all();
      const byName = (n: string) => pcs.find((e) => e.name === n);
      const p2 = db.select().from(player).where(eq(player.name, "Player 2")).get();
      expect(byName("Brakka")?.ownerPlayerId).toBe(p2?.id ?? "");
      expect(byName("Brakka")?.tempHp).toBe(5);
      const tokens = db
        .select()
        .from(token)
        .where(eq(token.sceneId, hall?.id ?? ""))
        .all()
        .map((t) => t.definitionId)
        .sort();
      expect(tokens).toEqual([byName("Brakka")?.id, byName("Mira")?.id].sort() as string[]);
      const mira = byName("Mira")?.id as string;
      const fx = db
        .select()
        .from(effect)
        .where(and(eq(effect.targetCharacterId, mira), isNull(effect.endedAt)))
        .all();
      expect(fx.map((e) => [e.label, e.kind]).sort()).toEqual([
        ["Bless", "concentration"],
        ["Fire Ward", "custom"],
      ]);
      const notes = db
        .select()
        .from(mapNote)
        .where(eq(mapNote.sceneId, hall?.id ?? ""))
        .all();
      expect(notes.map((n) => [n.title, n.hidden, n.authorPlayerId, n.trap])).toEqual([
        [TRAPS.plate.title, true, null, TRAPS.plate.trap],
        [TRAPS.jet.title, true, null, TRAPS.jet.trap],
      ]);
    } finally {
      closeDb(db);
    }
  });

  test("FR-TRAP-04 bundle traps-apply: the Pressure plate request closed (Mira rolled, Brakka declined), not applied", async () => {
    const r = await loadBundle("traps-apply", { testMode: true });
    cleanups.push(r.cleanup);
    expect(r.manifest.status).toBe("complete");
    const db = r.openDb();
    try {
      const rows = db.select().from(rollRequest).all().map(toRequestRecord);
      expect(rows.length).toBe(1);
      const req = rows[0];
      expect(req?.label).toBe("Pressure plate");
      expect(req?.state).toBe("closed");
      expect(req?.outcome).toEqual(TRAPS.plate.trap.outcome);
      expect(req?.applied).toBeNull();
      expect(req?.targets.map((t) => [t.name, t.state, t.total, t.success])).toEqual([
        ["Mira", "rolled", 17, true],
        ["Brakka", "declined", null, null],
      ]);
    } finally {
      closeDb(db);
    }
  });
});
