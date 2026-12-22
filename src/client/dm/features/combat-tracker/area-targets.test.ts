// Targets in area (area-spells FR-AREA-01 to -03) and the template hold (FR-AREA-24): pure rules
// and stores; the canvas and the popup together are e2e's (`area-spells.e2e.ts`).
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { TemplateRecordView } from "@shared/scene-tools/schemas";
import { cancelAoe, endHeld, useAoe } from "@ui/features/scene-tools/aoe-store";
import type { EphemeralTemplate, TemplateView } from "@ui/features/scene-tools/templates";
import { useMapTool } from "@ui/features/scenes-map/tool-store";
import { setTargeting } from "../scenes-map/selection";
import {
  type AreaToken,
  drawnTemplates,
  pickTemplate,
  takenText,
  tokensInArea,
} from "./area-targets";

const SCENE = {
  id: "s1",
  gridCellSize: 70,
  gridOffsetX: 0,
  gridOffsetY: 0,
  mapWidth: 1400,
  mapHeight: 980,
};
const view = (o: Partial<TemplateView> = {}): TemplateView => ({
  shape: "cube",
  x: 4,
  y: 4,
  size: 10,
  width: null,
  angle: 0,
  footprint: null,
  label: "",
  ...o,
});
const kept = (id: string, o: Partial<TemplateRecordView> = {}) =>
  ({
    id,
    sceneId: "s1",
    ...view(),
    hidden: false,
    placedByPlayerId: null,
    ...o,
  }) as TemplateRecordView;
const eph = (id: string, playerId: string | null, o: Partial<EphemeralTemplate> = {}) =>
  ({
    id,
    key: id,
    sceneId: "s1",
    from: playerId ? { role: "player", playerId } : { role: "dm", playerId: null },
    template: view(),
    dmOnly: false,
    at: 0,
    ...o,
  }) as EphemeralTemplate;
const drawn = (o: Partial<Parameters<typeof drawnTemplates>[0]> = {}) =>
  drawnTemplates({ sceneId: "s1", kept: [], others: [], own: null, dmOnlyOff: false, ...o });

test("FR-AREA-02 the template taken is named while the selection still has a token of it", () => {
  const taken = { text: "Fog Cloud, by DM", tokenIds: ["a", "b"] };
  expect(takenText(null, ["a"])).toBeNull();
  expect(takenText(taken, ["a", "b"])).toBe("Fog Cloud, by DM");
  expect(takenText(taken, ["b", "c"])).toBe("Fog Cloud, by DM");
  expect(takenText(taken, ["c"])).toBeNull();
  expect(takenText(taken, [])).toBeNull();
  // One that held nobody says which it was, until the DM picks somebody.
  const empty = { ...taken, tokenIds: [] };
  expect([takenText(empty, []), takenText(empty, ["c"])]).toEqual(["Fog Cloud, by DM", null]);
});

describe("FR-AREA-01 the templates the map draws", () => {
  test("FR-AREA-01 kept, players', other DM tabs' and this tab's own, on the viewed scene only", () => {
    const all = drawn({
      kept: [kept("k1"), kept("k2", { sceneId: "s2" })],
      others: [eph("a", "p1"), eph("b", null), eph("c", "p2", { sceneId: "s2" })],
      own: { sceneId: "s1", template: view() },
    });
    expect(all.map((t) => [t.id, t.kind])).toEqual([
      ["k1", "kept"],
      ["eph-a", "ephemeral"],
      ["eph-b", "ephemeral"],
      ["eph-own", "own"],
    ]);
    expect(drawn({ own: { sceneId: "s2", template: view() } })).toEqual([]);
  });

  test("FR-AREA-01 DM-only items off: what isn't drawn isn't offered", () => {
    const o = { kept: [kept("k1", { hidden: true })], others: [eph("a", null, { dmOnly: true })] };
    expect(drawn(o)).toHaveLength(2);
    expect(drawn({ ...o, dmOnlyOff: true })).toEqual([]);
  });
});

describe("FR-AREA-02 which template", () => {
  const attacker = { id: "cb-mira", entityId: "mira" };
  const base = {
    card: { attackName: "Fireball", spellId: "sp1" },
    rollerPlayerId: "p1" as string | null,
    attacker,
    effects: [] as Parameters<typeof pickTemplate>[0]["effects"],
  };
  const cast = (o: object = {}) =>
    ({
      targetCombatantId: null,
      targetCharacterId: "mira",
      sourceCombatantId: null,
      fx: { preset: "black-tentacles", params: {}, spellId: "sp1", templateId: "k2" },
      ...o,
    }) as Parameters<typeof pickTemplate>[0]["effects"][number];

  test("FR-AREA-02 (a) cast into it: before everything else; another caster's or spell's isn't it", () => {
    const templates = drawn({ kept: [kept("k1"), kept("k2")], others: [eph("a", "p1")] });
    const pick = (effects: (typeof base)["effects"]) =>
      pickTemplate({ ...base, templates, effects })?.id;
    expect(pick([cast()])).toBe("k2");
    expect(pick([cast({ targetCharacterId: null, targetCombatantId: "cb-mira" })])).toBe("k2");
    expect(pick([cast({ targetCharacterId: "thorn" })])).toBe("eph-a");
    expect(
      pick([cast({ fx: { preset: "x", params: {}, spellId: "sp2", templateId: "k2" } })]),
    ).toBe("eph-a");
  });

  test("FR-AREA-02 (b) the roller's own ephemeral: that player's on a player's card, this tab's on the DM's", () => {
    const templates = drawn({
      kept: [kept("k1", { label: "Fireball" })],
      others: [eph("a", "p1"), eph("b", "p2"), eph("d", null)],
      own: { sceneId: "s1", template: view() },
    });
    expect(pickTemplate({ ...base, templates })?.id).toBe("eph-a");
    expect(pickTemplate({ ...base, templates, rollerPlayerId: "p2" })?.id).toBe("eph-b");
    expect(pickTemplate({ ...base, templates, rollerPlayerId: null })?.id).toBe("eph-own");
  });

  test("FR-AREA-02 (c) the label is the spell's name, case ignored; (d) the only one", () => {
    const templates = drawn({
      kept: [kept("k1", { label: "Fog Cloud" }), kept("k2", { label: "fireBALL " })],
    });
    expect(pickTemplate({ ...base, templates })?.id).toBe("k2");
    expect(pickTemplate({ ...base, templates: drawn({ kept: [kept("k1")] }) })?.id).toBe("k1");
  });

  test("FR-AREA-02 no rule finds exactly one → the list; a rule with two passes to the next", () => {
    const two = drawn({ kept: [kept("k1"), kept("k2")] });
    expect(pickTemplate({ ...base, templates: two })).toBeNull();
    expect(pickTemplate({ ...base, templates: [] })).toBeNull();
    const tabs = drawn({
      kept: [kept("k1", { label: "Fireball" })],
      others: [eph("a", "p1"), eph("b", "p1")],
    });
    expect(pickTemplate({ ...base, templates: tabs })?.id).toBe("k1");
  });
});

describe("FR-AREA-03 who is in it", () => {
  // A 10 ft cube at (4, 4): squares 4–5 × 4–5.
  const token = (id: string, col: number, row: number, o: Partial<AreaToken> = {}): AreaToken => ({
    id,
    sceneId: "s1",
    col,
    row,
    size: "medium",
    ...o,
  });
  const combatant = (tokenId: string, o: object = {}) => ({
    id: `cb-${tokenId}`,
    tokenId,
    kind: "monster" as const,
    hpCurrent: 7 as number | null,
    ...o,
  });
  const inside = (tokens: AreaToken[], combatants: ReturnType<typeof combatant>[] = []) =>
    tokensInArea({
      template: view(),
      scene: SCENE,
      rule: "5-10-5",
      tokens,
      combatants,
      attackerId: "cb-mira",
    });

  test("FR-AREA-03 one square is enough: a large token half in; the square beside it isn't", () => {
    const tokens = [
      token("in", 4, 4),
      token("ogre", 2, 3, { size: "large" }),
      token("ogre2", 3, 3, { size: "large" }),
      token("beside", 6, 4),
      token("elsewhere", 4, 4, { sceneId: "s2" }),
    ];
    expect(inside(tokens)).toEqual(["in", "ogre2"]);
  });

  test("FR-AREA-03 the attacker and monsters at 0 HP are left out; hidden ones, a PC at 0 and tokens outside the fight stay", () => {
    const tokens = ["mira", "dead", "hidden", "pc", "stranger"].map((id) => token(id, 5, 5));
    const combatants = [
      combatant("mira", { kind: "pc", hpCurrent: null }),
      combatant("dead", { hpCurrent: 0 }),
      combatant("hidden", { hidden: true }),
      combatant("pc", { kind: "pc", hpCurrent: 0 }),
    ];
    expect(inside(tokens, combatants)).toEqual(["hidden", "pc", "stranger"]);
  });
});

describe("FR-AREA-24 the DM's own template stays while the popup is open", () => {
  const OWN = { sceneId: "s1", template: view() };
  const reset = () => {
    setTargeting(false);
    useAoe.setState({ own: null, held: false, gesture: null, selectedId: null });
    useMapTool.getState().setTool("select");
  };
  beforeEach(() => {
    reset();
    useMapTool.getState().setTool("aoe");
    useAoe.setState({ own: OWN });
  });
  afterEach(reset);

  test("FR-AREA-24 held: the forced switch to Select keeps it; closing brings the tool back with it", () => {
    setTargeting(true);
    expect(useMapTool.getState().tool).toBe("select");
    // What the canvas does for the tool that was left.
    cancelAoe("tool");
    expect(useAoe.getState().own).toBe(OWN);
    setTargeting(false);
    expect(useMapTool.getState().tool).toBe("aoe");
    expect(useAoe.getState()).toMatchObject({ own: OWN, held: false });
    // Not held any more: the next switch clears it as before (FR-SCN-34).
    cancelAoe("tool");
    expect(useAoe.getState().own).toBeNull();
  });

  test("FR-AREA-24 a scene switch, leaving the map and not live still end it, held or cancelled", () => {
    for (const reason of ["scene", "live"] as const) {
      useAoe.setState({ own: OWN });
      setTargeting(true);
      endHeld(reason);
      expect(useAoe.getState().own).toBeNull();
      setTargeting(false);
    }
    for (const reason of ["scene", "live", "unmount", "escape"] as const) {
      useAoe.setState({ own: OWN });
      setTargeting(true);
      cancelAoe(reason);
      expect(useAoe.getState().own).toBeNull();
      setTargeting(false);
    }
  });

  test("FR-AREA-24 not held: the layer's end does nothing (the tool's own cancel does it)", () => {
    endHeld("scene");
    expect(useAoe.getState().own).toBe(OWN);
  });

  test("FR-AREA-24 one drawn during the popup, when another tool comes back, doesn't stay behind", () => {
    useMapTool.getState().setTool("select");
    useAoe.setState({ own: null });
    setTargeting(true);
    useAoe.setState({ own: OWN });
    setTargeting(false);
    expect(useAoe.getState().own).toBeNull();
  });
});
