// FR-CBT-182 (#487): token menu "Add to encounter ▸ New / ‹planned›" from the selected tokens.
import { expect, test } from "bun:test";
import { EncounterBody, type EncounterRecord, QUANTITY_MAX } from "@shared/combat-tracker/schemas";
import { addPicks, type PickDef, picksFromTokens } from "./add-to-encounter";
import { plannedGroups } from "./encounter-list-view";

const defs: Record<string, PickDef> = {
  gob: { kind: "monster", companionOf: null },
  ogre: { kind: "monster" },
  mira: { kind: "character" },
  wolf: { kind: "monster", companionOf: "mira" }, // a pet
};
const tok = (definitionId: string) => ({ definitionId });

test("FR-CBT-182 monsters become enemy entries per creature; characters, pets, unknown skipped", () => {
  const p = picksFromTokens(
    [tok("gob"), tok("mira"), tok("gob"), tok("wolf"), tok("ogre"), tok("gone"), tok("gob")],
    (id) => defs[id],
  );
  expect(p).toEqual({ ids: ["gob", "gob", "ogre", "gob"], skipped: 3 });
  const { entries, capped } = addPicks([], p.ids);
  expect(capped).toBe(false);
  expect(entries).toEqual([
    { definitionId: "gob", quantity: 3, hpMode: "average", side: "enemy" },
    { definitionId: "ogre", quantity: 1, hpMode: "average", side: "enemy" },
  ]);
  // What the menu sends for a new encounter is a valid body.
  expect(() =>
    EncounterBody.parse({ name: "New encounter", partyCharacterIds: null, entries }),
  ).not.toThrow();
});

test("FR-CBT-182 into a planned encounter: adds to its enemy entries, keeps friendly ones, caps", () => {
  const existing = [
    { definitionId: "gob", quantity: 2, hpMode: "rolled" as const, side: "enemy" as const },
    { definitionId: "gob", quantity: 1, hpMode: "average" as const, side: "ally" as const },
  ];
  const { entries, capped } = addPicks(existing, ["gob", "ogre"]);
  expect(capped).toBe(false);
  expect(entries).toEqual([
    { definitionId: "gob", quantity: 3, hpMode: "rolled", side: "enemy" },
    { definitionId: "gob", quantity: 1, hpMode: "average", side: "ally" },
    { definitionId: "ogre", quantity: 1, hpMode: "average", side: "enemy" },
  ]);
  const full = [
    {
      definitionId: "gob",
      quantity: QUANTITY_MAX - 1,
      hpMode: "average" as const,
      side: "enemy" as const,
    },
  ];
  const r = addPicks(full, ["gob", "gob"]);
  expect(r.capped).toBe(true);
  expect(r.entries[0]?.quantity).toBe(QUANTITY_MAX);
});

test("FR-CBT-182 the submenu lists planned encounters, the open one first, then newest", () => {
  const enc = (id: string, seq: number, status: string) =>
    ({ id, seq, status, name: id }) as unknown as EncounterRecord;
  const list = [
    enc("a", 1, "planned"),
    enc("b", 2, "started"),
    enc("c", 3, "planned"),
    enc("d", 4, "ended"),
    enc("e", 5, "planned"),
  ];
  const ids = (openId: string | null) => {
    const { open, groups } = plannedGroups([], list, openId);
    return [...(open ? [open] : []), ...groups.flatMap((g) => g.encounters)].map((e) => e.id);
  };
  expect(ids(null)).toEqual(["e", "c", "a"]);
  expect(ids("a")).toEqual(["a", "e", "c"]);
  expect(ids("b")).toEqual(["e", "c", "a"]);
});
