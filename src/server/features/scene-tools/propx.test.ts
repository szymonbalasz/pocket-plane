// Prop tools (PROPX §6, §13 integration): the 2,048-cell side cap, the Me (`dmHidden`) and
// over-tokens (`overhead`) switches on `scn.updateProp` with their player visibility, and the
// flags copied by Duplicate and scene duplicate.
import { describe, expect, test } from "bun:test";
import {
  SCN_INTENTS as S,
  SCENE_PROP_TYPE,
  type ScenePropRecord,
} from "@shared/scene-tools/schemas";
import { MAP_INTENTS as I, type SceneRecord } from "@shared/scenes-map/schemas";
import type { RecordChange } from "../../events/types";
import { MAP_REST as R } from "../scenes-map/commands";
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
