// The attack popup's save card (area-spells FR-AREA-05, -09, -11, -12, -15 to -18): the pure rules
// (row, button, amounts), then the popup over an in-code store: Mira's Fireball on two goblins, a
// warded Quasit and Thorn.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { EFFECT_TYPE } from "@shared/combat-extras/schemas";
import {
  APPLY_TARGETS_MAX,
  CARD_SAVES_TYPE,
  type CardSaveTarget,
  COMBATANT_TYPE,
  type DamageCardPayload,
  ENCOUNTER_TYPE,
} from "@shared/combat-tracker/schemas";
import { lazyAfterSnapshot } from "@shared/protocol/lazy";
import type { RecordStore } from "@shared/protocol/store";
import { TooltipProvider } from "@ui/components/ui/overlays";
import { cardNote, combatStore, flameCard } from "@ui/features/gems/combat-fixture";
import { SyncContext, type SyncState } from "@ui/sync/store";
import { renderToStaticMarkup } from "react-dom/server";
import { createStore } from "zustand";
import { PopupBody } from "./attack-popup";
import { fullListHeight, popupPlacement, TARGET_LIST_H } from "./popup-placement";
import { emptyDraft, useCombatDialogs } from "./popup-store";
import { saveText, useMagicResistanceRead } from "./save-rows";
import { rollSavesButton, saveRow, unsetSaves, weaponRaw } from "./targets";

const stored = (o: Partial<CardSaveTarget> = {}): CardSaveTarget => ({
  targetId: "g1",
  rollId: "r1",
  asked: "normal",
  mode: "normal",
  total: 17,
  success: true,
  ...o,
});
const row = (o: Partial<Parameters<typeof saveRow>[0]> = {}) =>
  saveRow({
    kind: "monster",
    stored: null,
    draft: undefined,
    onSuccess: "half",
    resists: false,
    noScores: false,
    ...o,
  });

describe("FR-AREA-15 adv switch", () => {
  test("FR-AREA-15 default: off; on with Magic Resistance; what the stored save was asked with wins over both", () => {
    expect(row().adv).toBe(false);
    expect(row({ resists: true }).adv).toBe(true);
    expect(row({ resists: true, stored: stored() }).adv).toBe(false);
    expect(row({ stored: stored({ asked: "advantage" }) }).adv).toBe(true);
    expect(row({ resists: true, draft: { adv: false } }).adv).toBe(false);
  });

  test("FR-AREA-15 switching a rolled row: its save isn't current, back: it is again", () => {
    const s = stored();
    expect(row({ stored: s }).current).toBe(s);
    const switched = row({ stored: s, draft: { adv: true } });
    expect([switched.current, switched.stored, switched.save]).toEqual([null, s, "full"]);
    expect(row({ stored: s, draft: { adv: false } }).current).toBe(s);
    const b = rollSavesButton({ rows: [{ id: "g1", ...switched }], tooMany: false, ready: true });
    expect(b.label).toBe("Roll saves (1)");
    expect(b.targets).toEqual([{ targetId: "g1", mode: "advantage", replaces: "r1" }]);
  });

  test("FR-AREA-15 the mode actually rolled shows where effects changed it", () => {
    expect(saveText(stored({ total: 9 }))).toBe("9");
    expect(saveText(stored({ total: 9, mode: "disadvantage" }))).toBe("9 dis");
    expect(saveText(stored({ asked: "advantage", mode: "advantage" }))).toBe("17");
    expect(saveText(stored({ asked: "advantage", mode: "normal" }))).toBe("17 normal");
  });
});

describe("FR-AREA-17 Save presets", () => {
  test("FR-AREA-17 Full on a fail and with no roll; on a success what the card's switch says", () => {
    expect(row().save).toBe("full");
    expect(row({ stored: stored({ success: false }) }).save).toBe("full");
    expect(row({ stored: stored() }).save).toBe("half");
    expect(row({ stored: stored(), onSuccess: "none" }).save).toBe("none");
  });

  test("FR-AREA-17 a Save set by hand stays when the row is rolled later or the switch changes", () => {
    const draft = { save: "full" as const };
    const r = row({ stored: stored(), draft, onSuccess: "none" });
    expect([r.save, r.current?.total]).toEqual(["full", 17]);
  });

  test("FR-AREA-17 a player character: no adv, never a roll, Full until the DM sets it", () => {
    expect(row({ kind: "pc", resists: true })).toEqual({
      adv: null,
      stored: null,
      current: null,
      save: "full",
      unset: true,
      noScores: false,
    });
    const set = row({ kind: "pc", draft: { save: "half" } });
    expect([set.save, set.unset]).toEqual(["half", false]);
    // Full picked by hand is a pick too; a monster's row is never "not set".
    expect(row({ kind: "pc", draft: { save: "full" } }).unset).toBe(false);
    expect(row().unset).toBe(false);
  });

  test("FR-AREA-17 whose Save the DM still has to set, by name", () => {
    const pc = (name: string, unset: boolean) => ({ c: { name }, save: { unset } });
    expect(unsetSaves([pc("Goblin", false), pc("Thorn", true), pc("Mira", true)])).toBe(
      "Thorn, Mira",
    );
    expect(unsetSaves([pc("Thorn", false), { c: { name: "Mira" }, save: null }])).toBeNull();
  });
});

describe("FR-AREA-05, -12 the Roll saves button", () => {
  const button = (
    rows: (Partial<Parameters<typeof saveRow>[0]> & { id: string })[],
    o: { tooMany?: boolean; ready?: boolean } = {},
  ) =>
    rollSavesButton({
      rows: rows.map(({ id, ...r }) => ({ id, ...row(r) })),
      tooMany: false,
      ready: true,
      ...o,
    });

  test("FR-AREA-12 counts and sends the monster rows without a current save, never a PC", () => {
    const b = button([
      { id: "g1", stored: stored() },
      { id: "g2" },
      { id: "q", resists: true },
      { id: "pc", kind: "pc" },
    ]);
    expect([b.label, b.reason]).toEqual(["Roll saves (2)", null]);
    expect(b.targets).toEqual([
      { targetId: "g2", mode: "normal" },
      { targetId: "q", mode: "advantage" },
    ]);
  });

  test("FR-AREA-12 off, with its reason: none left, no rows, PCs only, the traits not read yet", () => {
    expect(button([{ id: "g1", stored: stored() }])).toMatchObject({
      label: "Saves rolled",
      reason: "Every monster has its save",
    });
    expect(button([])).toMatchObject({ label: "Roll saves", reason: "Add targets first" });
    expect(button([{ id: "pc", kind: "pc" }]).reason).toBe("No monster to roll for");
    expect(button([{ id: "g1" }], { ready: false })).toMatchObject({
      label: "Roll saves (1)",
      reason: "Reading the creatures' traits",
    });
  });

  test("FR-AREA-05 more than 20 rows: off, 'Max 20 targets'", () => {
    const rows = Array.from({ length: APPLY_TARGETS_MAX + 1 }, (_, i) => ({ id: `g${i}` }));
    expect(button(rows, { tooMany: true }).reason).toBe("Max 20 targets");
  });

  test("FR-AREA-11 a monster without ability scores isn't counted or sent", () => {
    const b = button([{ id: "g1", noScores: true }, { id: "g2" }]);
    expect(b.targets.map((t) => t.targetId)).toEqual(["g2"]);
    expect(button([{ id: "g1", noScores: true }]).reason).toBe("No ability scores");
  });
});

test("FR-AREA-18 the preview: every part takes the save step, then its own defense", () => {
  const fire = [{ total: 9, multiplier: "normal" as const }];
  expect(weaponRaw(true, 28, "half", [], "half")).toBe(7);
  expect(weaponRaw(true, 27, "double", fire, "half")).toBe(26 + 4);
  expect(weaponRaw(true, 28, "normal", fire, "none")).toBe(0);
  expect(weaponRaw(true, 27, "half", fire)).toBe(13 + 9);
});

// ---------- the popup ----------

const PC = "cb-thorn";
const monster = (id: string, name: string, o: object = {}) => ({
  id,
  encounterId: "e1",
  name,
  kind: "monster",
  hidden: false,
  hpCurrent: 30,
  hpMax: 30,
  tempHp: 0,
  tokenId: null,
  imageAssetId: null,
  entityId: null,
  initiative: 12,
  ...o,
});
const FIREBALL: DamageCardPayload = {
  ...flameCard(),
  attackName: "Fireball",
  damageType: "fire",
  toHit: null,
  damage: { rollId: "r-fire", dice: [[28, true]], constant: 0, total: 28, manual: true },
  spellId: "sp-fireball",
  saveDc: { dc: 15, ability: "dex", onSuccess: "half" },
};
const note = (p: DamageCardPayload) => cardNote(p, { audience: "dm", audiencePlayerId: null });

const initial = useCombatDialogs.getInitialState() as { drafts: Record<string, unknown> };
const before = initial.drafts;
const magic = useMagicResistanceRead.getInitialState() as { key: string | null; ids: string[] };
const KEY = ["e1", "g1:", "g2:", "q:"].join(" ");
beforeEach(() => {
  initial.drafts = { n1: { ...emptyDraft(), added: ["g1", "g2", "q", PC] } };
  Object.assign(magic, { key: KEY, ids: ["q"] });
});
afterEach(() => {
  initial.drafts = before;
  Object.assign(magic, { key: null, ids: [] });
});

function render(p: DamageCardPayload, targets: CardSaveTarget[] = []) {
  const n = note(p);
  const s = combatStore({ viewer: "dm", note: n });
  const store: RecordStore = {
    ...s,
    records: {
      ...s.records,
      [COMBATANT_TYPE]: {
        ...s.records[COMBATANT_TYPE],
        g1: monster("g1", "Goblin"),
        g2: monster("g2", "Goblin 2", { hidden: true }),
        q: monster("q", "Quasit"),
        [PC]: monster(PC, "Thorn", { kind: "pc" }),
      },
      [ENCOUNTER_TYPE]: { e1: { id: "e1", status: "started", round: 1, turnCombatantId: null } },
      ...(targets.length
        ? { [CARD_SAVES_TYPE]: { cs: { id: "cs", cardId: "n1", encounterId: "e1", targets } } }
        : {}),
      [EFFECT_TYPE]: {},
    },
  };
  const sync = createStore<SyncState>()(
    () =>
      ({
        state: "live",
        store,
        notLiveSince: null,
        everLive: true,
        lazy: lazyAfterSnapshot(1),
        connection: { sendIntent: () => Promise.resolve({}) },
      }) as unknown as SyncState,
  );
  return renderToStaticMarkup(
    <SyncContext.Provider value={sync}>
      <TooltipProvider delayDuration={0} skipDelayDuration={0}>
        <PopupBody card={n} close={() => {}} />
      </TooltipProvider>
    </SyncContext.Provider>,
  );
}
const tag = (html: string, id: string, record?: string) =>
  [...html.matchAll(/<[a-z]+[^>]*>/g)]
    .map((m) => m[0])
    .find(
      (t) =>
        t.includes(`data-testid="${id}"`) &&
        (record === undefined || t.includes(`data-record-id="${record}"`)),
    ) ?? "";
const value = (html: string, id: string, record?: string) =>
  /data-value="([^"]*)"/.exec(tag(html, id, record))?.[1];

describe("FR-AREA-16 the popup on a save card", () => {
  test("FR-AREA-09 the save line: DC, ability and Half | Nothing, preset from the card; an old card reads half", () => {
    const html = render(FIREBALL);
    expect(html).toContain("DC 15 DEX ·");
    expect(value(html, "area-on-success")).toBe("half");
    const none = { dc: 15, ability: "dex", onSuccess: "none" } as const;
    expect(value(render({ ...FIREBALL, saveDc: none }), "area-on-success")).toBe("none");
    expect(
      value(render({ ...FIREBALL, saveDc: { dc: 15, ability: "dex" } }), "area-on-success"),
    ).toBe("half");
  });

  test("FR-AREA-16 a row: save result, adv, Save, Defense, preview; no AC and no Hit / Miss", () => {
    const html = render(FIREBALL, [
      stored(),
      stored({ targetId: "g2", rollId: "r2", total: 9, success: false }),
    ]);
    expect(html).not.toContain("cbt-popup-target-hit");
    expect(html).not.toContain("mod-popup-ac");
    expect(html).toContain("✓ 17");
    expect(html).toContain("✗ 9");
    expect(["g1", "g2", "q", PC].map((id) => value(html, "area-save-result", id))).toEqual([
      "success",
      "fail",
      "none",
      "none",
    ]);
    expect(["g1", "g2", "q", PC].map((id) => value(html, "area-save", id))).toEqual([
      "half",
      "full",
      "full",
      "unset",
    ]);
    expect(["g1", "g2", "q", PC].map((id) => value(html, "area-adv", id))).toEqual([
      "off",
      "off",
      "on",
      undefined,
    ]);
    expect(value(html, "cbt-popup-target-mult", "g1")).toBe("normal");
    expect(html).toContain("30 → 16");
    expect(html).toContain("30 → 2");
    expect(html).toContain("Roll saves (1)");
    expect(html).toContain("Apply 28");
  });

  test("FR-AREA-17 a player's row nobody set: no Save picked, named beside Apply, Apply on; set by hand: gone", () => {
    const html = render(FIREBALL);
    const options = (h: string) => {
      const at = h.indexOf(tag(h, "area-save", PC));
      return [...h.slice(at, at + 3000).matchAll(/<button[^>]*area-save-option[^>]*>/g)]
        .slice(0, 3)
        .map((m) => /data-state="(\w+)"/.exec(m[0])?.[1]);
    };
    expect(options(html)).toEqual(["off", "off", "off"]);
    expect(tag(html, "area-unset-saves")).not.toBe("");
    expect(html).toContain('<span class="truncate" title="Thorn">Thorn</span>');
    expect(tag(html, "cbt-popup-apply")).not.toContain('disabled=""');
    expect(html).toContain("30 → 2");
    initial.drafts = {
      n1: { ...emptyDraft(), added: ["g1", PC], area: { rows: { [PC]: { save: "full" } } } },
    };
    const set = render(FIREBALL);
    expect(options(set)).toEqual(["on", "off", "off"]);
    expect(set).not.toContain("area-unset-saves");
  });

  test("FR-AREA-09 Nothing on this card: a success presets None, a hand-set Save stays", () => {
    initial.drafts = {
      n1: {
        ...emptyDraft(),
        added: ["g1", "g2"],
        area: { onSuccess: "none", rows: { g2: { save: "half" } } },
      },
    };
    const html = render(FIREBALL, [stored(), stored({ targetId: "g2", rollId: "r2" })]);
    expect([value(html, "area-save", "g1"), value(html, "area-save", "g2")]).toEqual([
      "none",
      "half",
    ]);
    expect(html).toContain("30 → 30");
  });

  test("FR-AREA-14 only a spell's card: a save card no spell made starts every monster without advantage", () => {
    const { spellId: _, ...trap } = FIREBALL;
    Object.assign(magic, { key: null, ids: [] });
    const html = render(trap as DamageCardPayload);
    expect(value(html, "area-adv", "q")).toBe("off");
    // Nothing to read, so nothing to wait for.
    expect(tag(html, "area-roll-saves")).not.toContain('disabled=""');
  });

  test("FR-AREA-12 Roll saves waits for the Magic Resistance read", () => {
    const button = (html: string) => tag(html, "area-roll-saves");
    expect(button(render(FIREBALL))).not.toContain('disabled=""');
    Object.assign(magic, { key: null, ids: [] });
    expect(button(render(FIREBALL))).toContain('disabled=""');
  });

  test("FR-AREA-09 a spell's damage card without a save says so, keeps its Hit rows, no Roll saves", () => {
    const { saveDc: _, ...plain } = FIREBALL;
    const html = render(plain as DamageCardPayload);
    expect(html).toContain("No save DC on this card");
    expect(html).not.toContain("area-roll-saves");
    expect(html).toContain("cbt-popup-target-hit");
    // An attack roll's card, and one no spell made, stay silent.
    expect(render(flameCard())).not.toContain("No save DC");
    const { spellId: __, ...weapon } = plain;
    expect(render(weapon as DamageCardPayload)).not.toContain("No save DC");
  });
});

// ---------- placement (sec. 7) ----------

describe("FR-NOTE-81 amended: a card without a to-hit counts its full list", () => {
  const vp = { w: 1280, h: 720 };
  const place = (h: number, pcs: { x: number; y: number; w: number; h: number }[], grow?: number) =>
    popupPlacement({
      viewport: vp,
      tokens: [],
      pcs,
      initiative: null,
      width: 440,
      height: h,
      grow,
    });

  test("FR-AREA-01 the counted height: the list's place now, the full list then; a full one adds nothing", () => {
    expect(fullListHeight(260, 32)).toBe(260 - 32 + TARGET_LIST_H);
    expect(fullListHeight(520, TARGET_LIST_H)).toBe(520);
  });

  test("FR-AREA-01 off a PC the full list would reach, and inside the work area at that height", () => {
    // A PC low on the left: free under one added row, not under a full list.
    const pc = { x: 200, y: 560, w: 64, h: 64 };
    const full = fullListHeight(260, 32);
    const p = place(full, [pc], 0);
    const y = p.y ?? 0;
    expect(p.x + 440 <= pc.x || p.x >= pc.x + pc.w || y + full <= pc.y).toBe(true);
    expect(y).toBeGreaterThanOrEqual(p.top);
    expect(y + full).toBeLessThanOrEqual(p.bottom);
  });
});
