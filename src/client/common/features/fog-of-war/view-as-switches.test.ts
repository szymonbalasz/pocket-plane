// MVAR §13 client unit rows: View as follows the scene's player switches (FR-MVAR-28), from the DM
// scene record: Tokens off dims every token (own, party, unowned); Fog off = every point clear and
// nobody blind (an unowned Invisible token still needs a Sees-invisible polygon); Props off dims
// every prop, Structure off every door, while View as is loaded on the scene. View as Party too.
import { afterEach, describe, expect, test } from "bun:test";
import type { FogRecord, VisionRecord } from "@shared/fog-of-war/schemas";
import { VIEW_AS_PARTY } from "@shared/protocol/scene-window";
import { emptyStore, type RecordStore } from "@shared/protocol/store";
import type { TokenView } from "@shared/scenes-map/schemas";
import { decorateToken } from "../scenes-map/decorations";
import { tokenOverlays } from "../scenes-map/token-overlays";
import {
  SWITCHES_ON,
  useViewAs,
  viewAsDimmed,
  viewAsSees,
  viewAsSwitches,
  visionOf,
} from "./view-as";

const dm = { client: "dm", selected: false, targeting: false } as const;
const rect = (c0: number, r0: number, c1: number, r1: number) => [c0, r0, c1, r0, c1, r1, c0, r1];
const token = (t: Partial<TokenView> & { invisible?: true }) =>
  ({
    id: "t",
    sceneId: "s",
    col: 2,
    row: 2,
    size: "medium",
    ownerPlayerId: null,
    hidden: false,
    ...t,
  }) as TokenView;
const fog: FogRecord = {
  id: "s",
  campaignId: "c",
  fill: "fog",
  box: [0, 0, 10, 6],
  runs: "",
  shapes: [],
  darkness: [{ id: "d", circle: [7.5, 2.5, 1] }],
  explored: false,
  undo: null,
};
const vision: VisionRecord = {
  id: "s:p1",
  sceneId: "s",
  playerId: "p1",
  blind: false,
  see: [rect(0, 0, 4, 4)],
  dark: [],
  src: ["t1"],
};
const storeWith = (
  sw: {
    playersFog?: boolean;
    playersTokens?: boolean;
    playersProps?: boolean;
    playersStructure?: boolean;
  },
  v = true,
): RecordStore => ({
  ...emptyStore(),
  records: {
    scene: { s: { id: "s", playersFog: true, playersTokens: true, ...sw } },
    fog: { s: fog },
    ...(v ? { vision: { [vision.id]: vision } } : {}),
  },
});
const viewAs = (playerId = "p1") =>
  useViewAs.setState({ playerId, loaded: { sceneId: "s", playerId } });
const dimOf = (t: TokenView, s: RecordStore) => decorateToken(tokenOverlays, t, s, dm).dim;

describe("FR-MVAR-28 View as follows the player switches (DM)", () => {
  afterEach(() => useViewAs.setState({ playerId: null, loaded: null }));

  test("FR-MVAR-28 the switches come from the DM scene record; absent = on", () => {
    expect(viewAsSwitches(storeWith({ playersTokens: false }).records, "s")).toEqual({
      ...SWITCHES_ON,
      tokens: false,
    });
    expect(viewAsSwitches(emptyStore().records, "s")).toEqual(SWITCHES_ON);
  });

  test("FR-MVAR-28 Tokens off: every token dims for P, their own and the party's included; on: as before", () => {
    viewAs();
    const off = storeWith({ playersTokens: false });
    expect(dimOf(token({}), off)).toBe(true);
    expect(dimOf(token({ ownerPlayerId: "p1" }), off)).toBe(true);
    expect(dimOf(token({ ownerPlayerId: "p2" }), off)).toBe(true);
    const on = storeWith({});
    expect(dimOf(token({}), on)).toBe(false); // (2, 2) inside P1's polygon
    expect(dimOf(token({ col: 7 }), on)).toBe(true); // in fog
  });

  test("FR-MVAR-28 Fog off: a fogged or dark cell shows; nobody blind; hidden still dims; Invisible needs Sees invisible", () => {
    viewAs();
    const off = storeWith({ playersFog: false }, false);
    expect(dimOf(token({ col: 9, row: 5 }), off)).toBe(false); // fogged, no sight
    expect(dimOf(token({ col: 7 }), off)).toBe(false); // in darkness
    expect(dimOf(token({ hidden: true }), off)).toBe(true);
    expect(dimOf(token({ invisible: true }), off)).toBe(true);
    const blind = visionOf({ ...vision, blind: true, see: [] });
    expect(viewAsSees(token({ ownerPlayerId: "p2" }), "p1", blind, fog)).toBe(false);
    expect(
      viewAsSees(token({ ownerPlayerId: "p2" }), "p1", blind, fog, { ...SWITCHES_ON, fog: false }),
    ).toBe(true);
  });

  test("FR-MVAR-28 View as Party follows the switches too", () => {
    viewAs(VIEW_AS_PARTY);
    expect(dimOf(token({ ownerPlayerId: "p1" }), storeWith({ playersTokens: false }))).toBe(true);
    expect(dimOf(token({ col: 9, row: 5 }), storeWith({ playersFog: false }))).toBe(false);
  });

  test("FR-MVAR-28 Props off dims every prop, Structure off every door, while View as (P or Party) is on that scene", () => {
    const records = storeWith({ playersProps: false, playersStructure: false }).records;
    const p1 = { sceneId: "s", playerId: "p1" };
    expect(viewAsDimmed(records, "s", p1)).toEqual({ props: true, doors: true });
    expect(viewAsDimmed(records, "s", { sceneId: "s", playerId: VIEW_AS_PARTY })).toEqual({
      props: true,
      doors: true,
    });
    // View as off, or loaded on another scene: nothing dims.
    expect(viewAsDimmed(records, "s", null)).toEqual({ props: false, doors: false });
    expect(viewAsDimmed(records, "s", { sceneId: "t", playerId: "p1" })).toEqual({
      props: false,
      doors: false,
    });
    expect(viewAsDimmed(storeWith({ playersProps: false }).records, "s", p1)).toEqual({
      props: true,
      doors: false,
    });
    expect(viewAsDimmed(storeWith({}).records, "s", p1)).toEqual({ props: false, doors: false });
  });
});
