// area-spells §12 (CON-44): 20 rolled saves on every pending card of the heavy session keep the DM
// under the snapshot ceiling and cost players nothing; one record ≤ 5 KB; one saves line for 20
// creatures ≤ 1.5 KB for players and ≤ 5 KB for the DM.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { loadBundle } from "@fixtures/index";
import { type SaveLogDmItem, savesLogKind } from "@shared/combat-tracker/saves-kind";
import { CARD_SAVES_TYPE } from "@shared/combat-tracker/schemas";
import { SNAPSHOT_CEILING } from "../../ws/hub";
import {
  buildRealisticHeavy,
  HEAVY,
  servicesFromBundle,
  snapshotFrames,
  snapshotSizes,
  type ViewerSize,
} from "../../ws/testing/snapshot-size";

const uuid = (kind: string, i: number) => `${kind}-${String(i).padStart(35 - kind.length, "0")}`;

describe("CON-44 card-saves", () => {
  let b: Awaited<ReturnType<typeof servicesFromBundle>>;
  beforeAll(async () => {
    b = await servicesFromBundle(await loadBundle("session-sim", { testMode: true }));
    buildRealisticHeavy(b.s);
  });
  afterAll(() => b.cleanup());

  test("AREA §12 20 saves on each pending card: DM under the ceiling, players unchanged, a record ≤ 5 KB", () => {
    const sql = b.s.db.$client;
    const enc = sql
      .query<{ id: string; cid: string }, []>(
        "SELECT id, campaign_id AS cid FROM encounter WHERE status = 'started'",
      )
      .get();
    if (!enc) throw new Error("no started encounter");
    const cards = sql
      .query<{ id: string }, [string]>(
        "SELECT id FROM notification WHERE kind = 'damage-card' AND state = 'pending' AND json_extract(payload, '$.encounterId') = ?",
      )
      .all(enc.id);
    expect(cards).toHaveLength(HEAVY.pendingCards);
    const before = snapshotSizes(b.s);
    const targets = JSON.stringify(
      Array.from({ length: 20 }, (_, i) => ({
        targetId: uuid("target", i),
        rollId: uuid("roll", i),
        asked: "advantage",
        mode: "advantage",
        total: 27,
        success: false,
      })),
    );
    const insert = sql.query(
      "INSERT INTO card_saves (id, campaign_id, encounter_id, card_id, targets, created_at) VALUES (?, ?, ?, ?, ?, '2026-10-19T00:00:00.000Z')",
    );
    for (const [i, c] of cards.entries()) insert.run(uuid("s", i), enc.cid, enc.id, c.id, targets);
    const after = snapshotSizes(b.s);
    const [dm0, ...p0] = before as [ViewerSize, ...ViewerSize[]];
    const [dm1, ...p1] = after as [ViewerSize, ...ViewerSize[]];
    const added = dm1.bytes - dm0.bytes;
    expect(dm1.types[CARD_SAVES_TYPE]?.rows).toBe(HEAVY.pendingCards);
    expect(added / HEAVY.pendingCards).toBeLessThan(5 * 1024);
    expect(dm1.bytes).toBeLessThan(SNAPSHOT_CEILING.dm);
    expect(p1.map((v) => v.bytes)).toEqual(p0.map((v) => v.bytes));
    for (const f of snapshotFrames(b.s).filter((x) => x.viewer.role === "player")) {
      expect(JSON.stringify(f.records)).not.toContain(CARD_SAVES_TYPE);
    }
    console.log(
      `AREA CON-44: DM ${dm0.bytes} → ${dm1.bytes} B (+${added} for ${cards.length} cards × 20 saves), ${SNAPSHOT_CEILING.dm - dm1.bytes} B left`,
    );
  });

  test("AREA §12 a saves line for 20 creatures: players ≤ 1.5 KB, DM ≤ 5 KB", () => {
    const item: SaveLogDmItem = {
      name: "Elite Goblin Warrior 12",
      total: 17,
      success: false,
      mode: "advantage",
      expression: "2d20kh1+2",
      dice: [
        [15, true],
        [11, false],
      ],
      constant: 2,
    };
    const { name, total, success } = item;
    const many = <T>(x: T) => Array.from({ length: 20 }, () => x);
    const payload = savesLogKind.payload.parse({
      attackName: "Fireball",
      ability: "dex",
      saves: many({ name, total, success }),
    });
    const dm = savesLogKind.dmPayload?.parse({ dc: 15, saves: many(item) });
    expect(JSON.stringify(payload).length).toBeLessThan(1536);
    expect(JSON.stringify({ payload, dm }).length).toBeLessThan(5 * 1024);
  });
});
