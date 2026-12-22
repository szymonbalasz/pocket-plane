// FR-AREA-07, -08 on real data: the SRD's damage-and-save spells by name, 5etools-rendered text,
// and the stamp `cbt.rollDamage` puts on a save card (row value, text, the roller's own reading).
import { beforeAll, describe, expect, test } from "bun:test";
import { CHARX_INTENTS } from "@shared/character-sheet/sheet";
import { onSuccessOfText } from "@shared/compendium/on-success";
import { areaSetup } from "../combat-tracker/area-testing";
import { entriesToMarkdown } from "./adapter/5etools/text";
import { PUT_ENTRY } from "./homebrew";
import { IMPORT_RECORDED } from "./import";
import { loadSrd51 } from "./sources/srd-5.1";
import { spellTextsOf } from "./spell-texts";

const NONE = [
  "Acid Splash",
  "Black Tentacles",
  "Disintegrate",
  "Phantasmal Killer",
  "Poison Spray",
  "Sacred Flame",
  "Vicious Mockery",
  "Weird",
];
const UNKNOWN = [
  "Bestow Curse",
  "Contact Other Plane",
  "Dream",
  "Enlarge/Reduce",
  "Feeblemind",
  "Geas",
  "Heat Metal",
  "Web",
];

test("FR-AREA-08 the SRD's spells with a save and damage dice: eight none, eight unknown, the rest half", () => {
  const spells = loadSrd51().responses.spells as { name: string; desc: string }[];
  const asks = spells.filter(
    (s) =>
      /saving throw/i.test(s.desc) &&
      /saving throw[\s\S]*\d+d\d+[^.]*damage|\d+d\d+[^.]*damage[\s\S]*saving throw/i.test(s.desc),
  );
  const by = (want: string | null) =>
    asks.filter((s) => onSuccessOfText(s.desc) === want).map((s) => s.name);
  expect(by("none")).toEqual(NONE);
  expect(by(null)).toEqual(UNKNOWN);
  expect(by("half")).toHaveLength(37);
  for (const n of ["Fireball", "Cone of Cold", "Lightning Bolt", "Shatter", "Thunderwave"]) {
    expect(by("half")).toContain(n);
  }
});

test("FR-AREA-08 5etools-rendered text: tags, emphasis and lists read alike", () => {
  const md = (entries: unknown[]) => entriesToMarkdown(entries, () => {});
  const none = md([
    "The target must succeed on a {@skill Dexterity} saving throw or take {@damage 1d8} radiant damage.",
  ]);
  expect([none.includes("{@"), onSuccessOfText(none)]).toEqual([false, "none"]);
  const failed = md([
    "Each creature makes a Constitution saving throw. {@i On a failed save}, a creature takes {@damage 4d6} {@condition poisoned|phb|poison} damage.",
  ]);
  expect(onSuccessOfText(failed)).toBe("none");
  const half = md([
    "A burst.",
    {
      type: "list",
      items: [
        "A target takes {@damage 8d6} fire damage on a failed save, or half as much damage on a successful one.",
      ],
    },
  ]);
  expect(onSuccessOfText(half)).toBe("half");
});

describe("FR-AREA-07 the stamp on the card", () => {
  const t = areaSetup();
  const stamped = (row: object, by = t.p1) => {
    const id = t.spell({
      level: 1,
      roll: "save",
      saveAbility: "dex",
      damage: "1d8",
      damageType: "fire",
      ...row,
    });
    return t.card(t.cast(id, 5, by)).p.saveDc?.onSuccess;
  };
  const homebrew = (name: string, text: string, shared: boolean) =>
    t.run(PUT_ENTRY, {
      shared,
      entry: {
        kind: "spell",
        name,
        facets: {
          level: 1,
          school: "evocation",
          classes: [],
          concentration: false,
          ritual: false,
        },
        body: {
          castingTime: "1 action",
          range: "60 feet",
          components: "V",
          duration: "Instantaneous",
          text,
        },
      },
    });
  const SAVE_OR_TAKE = "It must succeed on a Dexterity saving throw or take 1d8 fire damage.";

  beforeAll(() => {
    const b = loadSrd51();
    t.run(IMPORT_RECORDED, { source: { ...b.source }, version: b.version, responses: b.responses });
    homebrew("Secret Spark", SAVE_OR_TAKE, false);
    homebrew("Shared Spark", SAVE_OR_TAKE, true);
  });

  test("FR-AREA-07 from the text without an edit: Fireball half, Sacred Flame nothing, case ignored", () => {
    expect(t.card(t.cast(t.fireball, 28)).p.saveDc).toEqual({
      dc: 11,
      ability: "dex",
      onSuccess: "half",
    });
    expect(t.card(t.cast(t.flame, 5)).p.saveDc?.onSuccess).toBe("none");
    expect(stamped({ name: "sacred FLAME" })).toBe("none");
    expect(stamped({ name: "No Such Spell" })).toBe("half");
  });

  test("FR-AREA-07 the row's own setting wins", () => {
    expect(stamped({ name: "Sacred Flame", onSuccess: "half" })).toBe("half");
    expect(stamped({ name: "Fireball", onSuccess: "none" })).toBe("none");
  });

  test("FR-AREA-07 only texts the roller may read: a player's card never tells of a DM-only spell", () => {
    expect(stamped({ name: "Secret Spark" })).toBe("half");
    expect(stamped({ name: "Secret Spark" }, t.h.dm)).toBe("none");
    expect(stamped({ name: "Shared Spark" })).toBe("none");
    const read = spellTextsOf(t.s.db);
    const viewer = { role: "player" as const, campaignId: t.enc.campaignId, playerId: t.h.p1.id };
    expect(read(viewer, "Secret Spark")).toEqual([]);
    expect(read(viewer, "")).toEqual([]);
    expect(read(viewer, "Owlbear")).toEqual([]);
  });

  test("FR-AREA-06 `onSuccess` only on a save spell", () => {
    const e = t.err(() =>
      t.run(CHARX_INTENTS.putRow, {
        creatureId: t.miraId,
        list: "spells",
        row: { name: "Bolt", level: 1, roll: "attack", damage: "1d8", onSuccess: "none" },
      }),
    );
    expect(e.code).toBe("invalid");
  });
});
