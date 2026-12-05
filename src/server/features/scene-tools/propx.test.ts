// Prop tools (PROPX §6, §13 integration): the 2,048-cell side cap, the Me (`dmHidden`) and
// over-tokens (`overhead`) switches on `scn.updateProp` with their player visibility, and the
// flags copied by Duplicate and scene duplicate.
import { describe, expect, test } from "bun:test";
import { FOG_INTENTS as F } from "@shared/fog-of-war/schemas";
import {
  SCN_INTENTS as S,
  SCENE_PROP_TYPE,
  type ScenePropRecord,
} from "@shared/scene-tools/schemas";
import { MAP_INTENTS as I, type SceneRecord } from "@shared/scenes-map/schemas";
import { eq } from "drizzle-orm";
import { armCrashHook } from "../../commands/crash";
import { stateDigest } from "../../db/digest";
import { scene } from "../../db/schema";
import type { RecordChange } from "../../events/types";
import { MAP_REST as R } from "../scenes-map/commands";
import { addAsset } from "../scenes-map/testing";
import { type SceneObject, visibilityHooks } from "../scenes-map/visibility-hooks";
import { PROP_COVERING, PROP_LOCKED } from "./props";
import { readProp, sceneProps } from "./rows";
import { scnSetup } from "./testing";

function setup() {
  const t = scnSetup();
  // Players only receive the active scene's rows (CON-22).
  t.run(I.activateScene, { sceneId: t.ambush.id });
  const place = (input: Record<string, unknown> = {}) =>
    t.run<{ propId: string }>(S.placeProp, {
      sceneId: t.ambush.id,
      assetId: "prop-barrel",
      col: 5,
      row: 3,
      ...input,
    }).propId;
  const get = (id: string) => readProp(t.s.db, id) as ScenePropRecord;
  const lastEvent = () => t.events.at(-1)?.event;
  const p1 = t.h.viewer("player", t.h.p1.id);
  const p2 = t.h.viewer("player", t.h.p2.id);
  const dm = t.h.viewer("dm");
  /** The last event's prop change as `viewer` receives it (null = nothing for them). */
  const seen = (v: typeof p1) => {
    const c = (lastEvent()?.changes ?? []).find((x) => x.type === SCENE_PROP_TYPE);
    return t.s.records.filterChange(c as RecordChange, v);
  };
  return { ...t, place, get, lastEvent, p1, p2, dm, seen };
}

describe("FR-PROPX-01 side cap", () => {
  test("FR-PROPX-01 w / h up to 2,048 on place and update; 2,049 → invalid", () => {
    const t = setup();
    const id = t.place({ col: 0, row: 0, w: 2048, h: 2048 });
    expect(t.get(id)).toMatchObject({ w: 2048, h: 2048 });
    t.run(S.updateProp, { propId: id, w: 30, h: 25 });
    expect(t.get(id)).toMatchObject({ w: 30, h: 25 });
    for (const bad of [{ w: 2049 }, { h: 2049 }]) {
      expect(t.err(() => t.run(S.updateProp, { propId: id, ...bad })).code).toBe("invalid");
      expect(t.err(() => t.place(bad)).code).toBe("invalid");
    }
    // The footprint must still overlap the map (FR-SCN-16).
    expect(t.err(() => t.place({ col: -2048, row: 0, w: 2048 })).code).toBe("invalid");
  });
});

describe("FR-PROPX-10..12 the Me switch", () => {
  test("FR-PROPX-10 scn.updateProp {dmHidden} saves on the prop; unchanged → no event", () => {
    const t = setup();
    const id = t.place();
    expect(t.get(id).dmHidden).toBeUndefined();
    t.run(S.updateProp, { propId: id, dmHidden: true });
    expect(t.lastEvent()).toMatchObject({ type: "PropUpdated", payload: { propId: id } });
    expect(t.get(id).dmHidden).toBe(true);
    const events = t.events.length;
    t.run(S.updateProp, { propId: id, dmHidden: true });
    expect(t.events.length).toBe(events);
    t.run(S.updateProp, { propId: id, dmHidden: false });
    expect(t.get(id).dmHidden).toBeUndefined();
    t.run(S.updateProp, { propId: id, dmHidden: false });
    expect(t.events.length).toBe(events + 1);
  });

  test("FR-PROPX-12 dmHidden reaches the DM only; a flip changes nothing in any player's row", () => {
    const t = setup();
    const id = t.place();
    t.run(S.updateProp, { propId: id, dmHidden: true });
    expect(t.seen(t.dm)).toMatchObject({ data: { id, dmHidden: true } });
    expect(t.seen(t.p1)).toBeNull();
    expect(t.seen(t.p2)).toBeNull();
    // A later change reaches players without the flag.
    t.run(S.updateProp, { propId: id, col: 6 });
    const row = t.seen(t.p1) as { data: object };
    expect(row.data).toMatchObject({ id, col: 6 });
    expect(row.data).not.toHaveProperty("dmHidden");
    t.run(S.updateProp, { propId: id, dmHidden: false });
    expect(t.seen(t.p1)).toBeNull();
    expect(t.seen(t.dm)).toMatchObject({ data: { id } });
    expect((t.seen(t.dm) as { data: object }).data).not.toHaveProperty("dmHidden");
  });

  test("FR-PROPX-11 Me never hides a prop from players; Players (hidden) still does", () => {
    const t = setup();
    const id = t.place();
    t.run(S.updateProp, { propId: id, dmHidden: true });
    const snap = (v: typeof t.p1) =>
      t.s.records.filterChange(
        { type: SCENE_PROP_TYPE, id, before: null, after: t.get(id) } as RecordChange,
        v,
      );
    expect(snap(t.p1)).toMatchObject({ data: { id } });
    t.run(S.setPropHidden, { propId: id, hidden: true });
    expect(snap(t.p1)).toBeNull();
    expect(snap(t.dm)).toMatchObject({ data: { id, hidden: true, dmHidden: true } });
  });
});

describe("FR-PROPX-30 over tokens", () => {
  test("FR-PROPX-30 scn.updateProp {overhead} reaches players on a visible prop only", () => {
    const t = setup();
    const id = t.place();
    t.run(S.updateProp, { propId: id, overhead: true });
    expect(t.get(id).overhead).toBe(true);
    expect(t.seen(t.p1)).toMatchObject({ data: { id, overhead: true } });
    expect(t.seen(t.dm)).toMatchObject({ data: { id, overhead: true } });
    const hid = t.place({ col: 8, hidden: true });
    t.run(S.updateProp, { propId: hid, overhead: true });
    expect(t.seen(t.p1)).toBeNull();
    expect(t.seen(t.dm)).toMatchObject({ data: { id: hid, overhead: true } });
    t.run(S.updateProp, { propId: id, overhead: false });
    expect(t.get(id).overhead).toBeUndefined();
    expect((t.seen(t.p1) as { data: object }).data).not.toHaveProperty("overhead");
  });
});

describe("FR-PROPX-41 copies", () => {
  test("FR-PROPX-41 scn.duplicateProp copies dmHidden and overhead", () => {
    const t = setup();
    const id = t.place();
    t.run(S.updateProp, { propId: id, dmHidden: true, overhead: true });
    const copy = t.run<{ propId: string }>(S.duplicateProp, { propId: id }).propId;
    expect(t.get(copy)).toMatchObject({ col: 6, row: 3, dmHidden: true, overhead: true });
    const plain = t.run<{ propId: string }>(S.duplicateProp, { propId: t.place({ col: 1 }) });
    expect(t.get(plain.propId).dmHidden).toBeUndefined();
    expect(t.get(plain.propId).overhead).toBeUndefined();
  });

  test("FR-PROPX-41 scene duplicate copies dmHidden, overhead and coversMap", () => {
    const t = setup();
    t.writeProp(t.ambush.id, "canopy", "prop-barrel", {
      col: 0,
      row: 0,
      w: 20,
      h: 14,
      overhead: true,
      coversMap: true,
      dmHidden: true,
    });
    t.writeProp(t.ambush.id, "chest", "prop-chest", { col: 3, row: 3 });
    const copy = t.run<SceneRecord>(R.duplicateScene, { id: t.ambush.id });
    const props = sceneProps(t.s.db, copy.id);
    expect(props[0]).toMatchObject({
      col: 0,
      row: 0,
      w: 20,
      h: 14,
      overhead: true,
      coversMap: true,
      dmHidden: true,
    });
    expect(props[1]).not.toHaveProperty("overhead");
    expect(props[1]).not.toHaveProperty("coversMap");
    expect(props[1]).not.toHaveProperty("dmHidden");
  });
});

describe("FR-PROPX-02..04 covering mode", () => {
  test("FR-PROPX-02 Fit to map writes the map's cells as the footprint; Stop covering keeps it", () => {
    const t = setup();
    const id = t.place({ col: 3, row: 2, w: 2, h: 1 });
    t.run(S.updateProp, { propId: id, coversMap: true });
    expect(t.get(id)).toMatchObject({ col: 0, row: 0, w: 20, h: 14, coversMap: true });
    expect(t.seen(t.p1)).toMatchObject({ data: { id, coversMap: true, w: 20, h: 14 } });
    // Same value → no event.
    const events = t.events.length;
    t.run(S.updateProp, { propId: id, coversMap: true });
    expect(t.events.length).toBe(events);
    t.run(S.updateProp, { propId: id, coversMap: false });
    expect(t.get(id)).toMatchObject({ col: 0, row: 0, w: 20, h: 14 });
    expect(t.get(id).coversMap).toBeUndefined();
    // Draws by cells again: move and resize work.
    t.run(S.updateProp, { propId: id, col: 1, w: 3, h: 3 });
    expect(t.get(id)).toMatchObject({ col: 1, w: 3, h: 3 });
  });

  test("FR-PROPX-03 move, resize, rotate on a covering prop → conflict; other fields still work", () => {
    const t = setup();
    const id = t.place();
    t.run(S.updateProp, { propId: id, coversMap: true });
    const events = t.events.length;
    for (const bad of [{ col: 1 }, { row: 1 }, { w: 3 }, { h: 3 }, { rotation: 90 }]) {
      expect(t.err(() => t.run(S.updateProp, { propId: id, ...bad }))).toMatchObject({
        code: "conflict",
        message: PROP_COVERING,
      });
    }
    expect(t.events.length).toBe(events);
    // Same footprint and rotation are no move; z, lock, image, flags work.
    t.run(S.updateProp, { propId: id, col: 0, rotation: 0, z: 2, overhead: true });
    expect(t.get(id)).toMatchObject({ z: 2, overhead: true, coversMap: true });
    // Stopping and moving in one intent works (undo of Fit to map).
    t.run(S.updateProp, { propId: id, coversMap: false, col: 5, row: 3, w: 1, h: 1 });
    expect(t.get(id)).toMatchObject({ col: 5, row: 3, w: 1, h: 1 });
  });

  test("FR-PROPX-03 Fit to map on a locked prop → conflict (it moves the footprint)", () => {
    const t = setup();
    const id = t.place();
    t.run(S.updateProp, { propId: id, locked: true });
    expect(t.err(() => t.run(S.updateProp, { propId: id, coversMap: true }))).toMatchObject({
      code: "conflict",
      message: PROP_LOCKED,
    });
    // Unlocking in the same intent doesn't help (as a move, FR-SCN-17).
    expect(
      t.err(() => t.run(S.updateProp, { propId: id, locked: false, coversMap: true })).code,
    ).toBe("conflict");
    // Locking a covering prop is fine; Stop covering on it keeps the footprint.
    t.run(S.updateProp, { propId: id, locked: false });
    t.run(S.updateProp, { propId: id, coversMap: true });
    t.run(S.updateProp, { propId: id, locked: true });
    t.run(S.updateProp, { propId: id, coversMap: false });
    expect(t.get(id)).toMatchObject({ w: 20, h: 14, locked: true });
  });

  test("FR-PROPX-41 a covering duplicate covers the map too (source footprint)", () => {
    const t = setup();
    const id = t.place();
    t.run(S.updateProp, { propId: id, coversMap: true });
    const copy = t.run<{ propId: string }>(S.duplicateProp, { propId: id }).propId;
    expect(t.get(copy)).toMatchObject({ col: 0, row: 0, w: 20, h: 14, coversMap: true });
  });

  test("FR-PROPX-04 grid recalibration rewrites the covering footprint in the same event", () => {
    const t = setup();
    const canopy = t.place();
    const chest = t.place({ col: 2, row: 2 });
    t.run(S.updateProp, { propId: canopy, coversMap: true });
    t.run(I.setGrid, {
      sceneId: t.ambush.id,
      cellSize: 64,
      offsetX: 10,
      offsetY: 20,
      visible: true,
      color: "#000000",
      opacity: 0.5,
    });
    const ev = t.lastEvent();
    expect(ev?.type).toBe("SceneUpdated");
    expect(t.get(canopy)).toMatchObject({ col: -1, row: -1, w: 23, h: 16, coversMap: true });
    expect(t.get(chest)).toMatchObject({ col: 2, row: 2, w: 1, h: 1 });
    const rows = (ev?.changes ?? []).filter((c) => c.type === SCENE_PROP_TYPE);
    expect(rows.at(-1)).toMatchObject({ id: canopy, after: { w: 23, h: 16 } });
    expect(rows.some((c) => c.id === chest && (c.after as ScenePropRecord).col !== 2)).toBe(false);
    // Players end with the new footprint (the last change for the record wins).
    const last = t.s.records.filterChange(rows.at(-1) as RecordChange, t.p1);
    expect(last).toMatchObject({ data: { id: canopy, w: 23, h: 16 } });
  });

  test("FR-PROPX-04 map.showVariant to a map of another size rewrites it; same size → no row", () => {
    const t = setup();
    addAsset(t.s, "map-same", t.h.campaignId, { w: 1400, h: 980 });
    addAsset(t.s, "map-big", t.h.campaignId, { w: 2800, h: 1960 });
    const canopy = t.place();
    t.run(S.updateProp, { propId: canopy, coversMap: true });
    t.run(I.putVariants, {
      sceneId: t.ambush.id,
      variants: [
        { name: "Day", assetId: "map-battle" },
        { name: "Same", assetId: "map-same" },
        { name: "Big", assetId: "map-big" },
      ],
    });
    const variant = (name: string) =>
      (t.s.db.select().from(scene).where(eq(scene.id, t.ambush.id)).get()?.mapVariants ?? []).find(
        (v) => v.name === name,
      )?.id as string;
    t.run(I.showVariant, { sceneId: t.ambush.id, variantId: variant("Same") });
    const same = (t.lastEvent()?.changes ?? []).filter((c) => c.type === SCENE_PROP_TYPE);
    expect(same).toEqual([]);
    t.run(I.showVariant, { sceneId: t.ambush.id, variantId: variant("Big") });
    expect(t.get(canopy)).toMatchObject({ col: 0, row: 0, w: 40, h: 28 });
    const big = (t.lastEvent()?.changes ?? []).filter((c) => c.type === SCENE_PROP_TYPE);
    expect(big.at(-1)).toMatchObject({ id: canopy, after: { w: 40, h: 28 } });
  });

  test("FR-PROPX-04 crash in scn.updateProp before commit → old state", () => {
    class Killed extends Error {}
    const t = setup();
    const id = t.place();
    const digest = stateDigest(t.s.db.$client).sha256;
    armCrashHook({ point: "before-commit", target: S.updateProp }, () => {
      throw new Killed();
    });
    expect(() => t.run(S.updateProp, { propId: id, coversMap: true, dmHidden: true })).toThrow();
    armCrashHook(null);
    expect(stateDigest(t.s.db.$client).sha256).toBe(digest);
    expect(t.get(id)).toMatchObject({ col: 5, row: 3, w: 1, h: 1 });
    expect(t.get(id).coversMap).toBeUndefined();
  });
});

describe("FR-PROPX-05 fog cost", () => {
  test("FR-PROPX-05 a big prop's derive gets ≤ 4,096 stride points; a small one cell centres", () => {
    const t = setup();
    const seen: SceneObject[] = [];
    visibilityHooks.register({
      name: "test.points",
      derive(_read, obj) {
        seen.push(obj);
        return {};
      },
    });
    try {
      t.place({ col: 0, row: 0, w: 2048, h: 2048 });
      t.place({ col: 0, row: 0, w: 20, h: 14 });
    } finally {
      visibilityHooks.unregister("test.points");
    }
    expect(seen[0]?.points).toHaveLength(4096);
    expect(seen[1]?.points).toBeUndefined();
  });

  test("FR-PROPX-05 fog's re-derive samples the stride grid too", () => {
    const t = setup();
    t.run(F.setAll, { sceneId: t.ambush.id, fogged: true });
    // 2,048 × 2,048 from (0, 0): stride 33, so on the 20 × 14 map only cell (0, 0) is sampled.
    const id = t.place({ col: 0, row: 0, w: 2048, h: 2048 });
    expect(t.get(id).fogged).toBe(true);
    const reveal = (c: number, r: number) =>
      t.run(F.edit, {
        sceneId: t.ambush.id,
        op: "reveal",
        shape: { kind: "rect", c0: c, r0: r, c1: c, r1: r },
      });
    reveal(5, 5); // between stride points
    expect(t.get(id).fogged).toBe(true);
    reveal(0, 0);
    expect(t.get(id).fogged).toBeUndefined();
    expect(t.get(id).seenBy).toEqual([t.h.p1.id, t.h.p2.id]);
  });
});
