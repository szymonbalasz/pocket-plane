// area-spells slice 2: `cbt.rollSaves` (FR-AREA-10, -11), the `card-saves` life cycle (-13), the
// saves line and its reveal (-21–23), Magic Resistance (-14). Raw player frames:
// `area-spells.sync.test.ts`.
import { describe, expect, test } from "bun:test";
import { SavesLogDmPayload, SavesLogPayload } from "@shared/combat-tracker/saves-kind";
import {
  CARD_SAVES_TYPE,
  type CardSavesRecord,
  CBT_INTENTS,
  type RollSavesResult,
} from "@shared/combat-tracker/schemas";
import { lineText } from "@shared/dice-roll-log/kind-types";
import { formatEntry } from "@shared/dice-roll-log/line";
import { SET_ENTRY_HIDDEN } from "@shared/dice-roll-log/schemas";
import { MOD_INTENTS } from "@shared/effect-modifiers/intents";
import { MAP_INTENTS } from "@shared/scenes-map/schemas";
import { eq } from "drizzle-orm";
import { armCrashHook } from "../../commands/crash";
import { cardSaves, roll } from "../../db/schema";
import { createEntity } from "../entities/commands";
import { type AreaSetup, areaSetup, CLOAKED } from "./area-testing";
import { endCommand } from "./lifecycle";

type Mode = "normal" | "advantage";
type Ask = { name: string; mode?: Mode; replaces?: string };

const rollSaves = (t: AreaSetup, cardId: string, asks: (string | Ask)[], actor = t.h.dm) =>
  t.run<RollSavesResult>(
    CBT_INTENTS.rollSaves,
    {
      cardId,
      targets: asks.map((a) => {
        const x: Ask = typeof a === "string" ? { name: a } : a;
        return {
          targetId: t.id(x.name),
          mode: x.mode ?? "normal",
          ...(x.replaces ? { replaces: x.replaces } : {}),
        };
      }),
    },
    actor,
  );
const stored = (t: AreaSetup) =>
  t.s.db.select().from(cardSaves).all() as unknown as CardSavesRecord[];
const onWire = (t: AreaSetup) => t.snap(t.dmV, CARD_SAVES_TYPE) as CardSavesRecord[];
const rolls = (t: AreaSetup) => t.s.db.select().from(roll).all().length;
const lastEntry = (t: AreaSetup) => {
  const e = t.entries().at(-1);
  if (e?.kind !== "cbt.saves") throw new Error("no saves line");
  return { e, p: SavesLogPayload.parse(e.payload), dm: SavesLogDmPayload.parse(e.dmPayload) };
};
const ALL = ["Goblin", CLOAKED, "Wolf"];

describe("FR-AREA-10 cbt.rollSaves", () => {
  test("FR-AREA-10 rolls 1d20 + save bonus per target against the card's DC and stores it", () => {
    const t = areaSetup();
    const cardId = t.cast(t.fireball, 28);
    const dc = t.card(cardId).p.saveDc?.dc as number;
    expect(dc).toBe(11);
    const r = rollSaves(t, cardId, ["Goblin", CLOAKED, { name: "Wolf", mode: "advantage" }]);
    expect(r.skipped).toEqual([]);
    const [row] = stored(t);
    expect(row?.cardId).toBe(cardId);
    expect(row?.targets.map((x) => [x.targetId, x.asked, x.mode])).toEqual([
      [t.id("Goblin"), "normal", "normal"],
      [t.id(CLOAKED), "normal", "normal"],
      [t.id("Wolf"), "advantage", "advantage"],
    ]);
    for (const s of row?.targets ?? []) {
      expect(s.success).toBe(s.total >= dc);
      const die = t.s.db.select().from(roll).where(eq(roll.id, s.rollId)).get();
      expect(die?.total).toBe(s.total);
      expect(die?.category).toBe("saving-throw");
    }
    const e = t.events.at(-1)?.event;
    expect(e?.type).toBe("SavesRolled");
    expect(e?.payload).toEqual({ cardId, encounterId: t.enc.id, entryId: r.entryId });
  });

  test("FR-AREA-10 an active effect counts, and its bonus die stays off the entry (FR-AREA-23)", () => {
    const t = areaSetup();
    t.run(MOD_INTENTS.apply, {
      targets: [{ combatantId: t.id("Goblin") }],
      preset: { key: "bless" },
    });
    const cardId = t.cast(t.fireball, 28);
    rollSaves(t, cardId, ["Goblin"]);
    const { e, p, dm } = lastEntry(t);
    const s = stored(t)[0]?.targets[0];
    expect(e.rollIds).toEqual([s?.rollId as string]);
    expect(dm.rollIds).toHaveLength(1);
    expect(dm.saves[0]?.mods?.[0]?.label).toBe("Bless");
    expect(p.saves[0]?.total).toBe(s?.total as number);
    const base = t.s.db
      .select()
      .from(roll)
      .where(eq(roll.id, s?.rollId as string))
      .get();
    expect(s?.total).toBe((base?.total ?? 0) + (dm.saves[0]?.mods?.[0]?.value ?? 0));
  });
});

describe("FR-AREA-11 refusals roll nothing", () => {
  test("FR-AREA-11 card, target and role refusals", () => {
    const t = areaSetup();
    const cardId = t.cast(t.fireball, 28);
    const plain = t.toHit("Mira", 14).cardId;
    const before = [rolls(t), t.entries().length];
    const refused = (fn: () => unknown) => {
      const e = t.err(fn);
      return [e.code, e.message];
    };
    expect(refused(() => rollSaves(t, plain, ["Goblin"]))).toEqual([
      "invalid",
      "This card has no save",
    ]);
    expect(refused(() => rollSaves(t, cardId, ["Goblin", "Thorn"]))[0]).toBe("invalid");
    expect(refused(() => rollSaves(t, cardId, ["Mira"]))[0]).toBe("invalid");
    expect(refused(() => rollSaves(t, "nope", ["Goblin"]))[0]).toBe("not_found");
    expect(refused(() => rollSaves(t, cardId, ["Goblin", "Goblin"]))[0]).toBe("invalid");
    expect(refused(() => rollSaves(t, cardId, ["Goblin"], t.p1))[0]).toBe("forbidden");
    t.run(CBT_INTENTS.setRemoved, { combatantId: t.id("Wolf"), removed: true });
    expect(refused(() => rollSaves(t, cardId, ["Goblin", "Wolf"]))[0]).toBe("not_found");
    expect([rolls(t), t.entries().length]).toEqual(before);
    expect(stored(t)).toEqual([]);
    t.apply(cardId, [t.to("Goblin")]);
    expect(refused(() => rollSaves(t, cardId, ["Goblin"]))).toEqual([
      "conflict",
      "No longer pending",
    ]);
    const next = t.cast(t.fireball, 28);
    t.run(endCommand.name, { encounterId: t.enc.id });
    expect(refused(() => rollSaves(t, next, ["Goblin"]))[0]).toBe("conflict");
  });

  test("FR-AREA-11 a target with a save: conflict unless `replaces` names it; then one save stays", () => {
    const t = areaSetup();
    const cardId = t.cast(t.fireball, 28);
    rollSaves(t, cardId, ["Goblin", "Wolf"]);
    const [first, wolf] = stored(t)[0]?.targets ?? [];
    const before = rolls(t);
    for (const a of ["Goblin", { name: "Goblin", replaces: wolf?.rollId }] as (string | Ask)[]) {
      const e = t.err(() => rollSaves(t, cardId, [CLOAKED, a]));
      expect([e.code, e.message]).toEqual(["conflict", "Saves were just rolled"]);
    }
    expect(rolls(t)).toBe(before);
    rollSaves(t, cardId, [{ name: "Goblin", mode: "advantage", replaces: first?.rollId }]);
    expect(stored(t)).toHaveLength(1);
    expect(stored(t)[0]?.targets.map((x) => [x.targetId, x.asked])).toEqual([
      [t.id("Wolf"), "normal"],
      [t.id("Goblin"), "advantage"],
    ]);
  });

  test("FR-AREA-11 no ability scores → skipped; everyone skipped → no line, no record", () => {
    const t = areaSetup();
    const blob = t.run<{ id: string }>(createEntity.name, {
      kind: "monster",
      name: "Blob",
      statBlock: { size: "medium", ac: 8, hpMax: 9, initBonus: 0, attacks: [], cr: "1" },
    }).id;
    t.run("cbtx.addCombatants", {
      encounterId: t.enc.id,
      items: [{ definitionId: blob, quantity: 1 }],
    });
    const cardId = t.cast(t.fireball, 28);
    const n = t.entries().length;
    expect(rollSaves(t, cardId, ["Blob"])).toEqual({ entryId: null, skipped: [t.id("Blob")] });
    expect([t.entries().length, stored(t).length]).toEqual([n, 0]);
    expect(rollSaves(t, cardId, ["Blob", "Goblin"]).skipped).toEqual([t.id("Blob")]);
    expect(stored(t)[0]?.targets.map((x) => x.targetId)).toEqual([t.id("Goblin")]);
  });
});

describe("FR-AREA-13 card-saves life cycle", () => {
  const change = (t: AreaSetup, type: string) =>
    t.events
      .filter((e) => e.event.type === type)
      .flatMap((e) => e.event.changes)
      .filter((c) => c.type === CARD_SAVES_TYPE)
      .map((c) => (c.after === null ? "delete" : "upsert"));

  test("FR-AREA-13 in the DM's snapshot only; Apply takes it off, Undo brings the same rolls back", () => {
    const t = areaSetup();
    const cardId = t.cast(t.fireball, 28);
    rollSaves(t, cardId, ALL);
    const before = onWire(t);
    expect(before).toHaveLength(1);
    expect(t.snap(t.p1V, CARD_SAVES_TYPE)).toEqual([]);
    expect(t.snap(t.p2V, CARD_SAVES_TYPE)).toEqual([]);
    const n = rolls(t);
    t.apply(cardId, [t.to("Goblin", "half"), t.to("Wolf")]);
    expect(change(t, "AttackApplied")).toEqual(["delete"]);
    expect(onWire(t)).toEqual([]);
    t.undo();
    expect(change(t, "CombatEntryUndone")).toEqual(["upsert"]);
    expect(onWire(t)).toEqual(before);
    expect(rolls(t)).toBe(n);
  });

  test("FR-AREA-13 dismissing the card, or ending the fight, takes it off the wire", () => {
    const t = areaSetup();
    const cardId = t.cast(t.fireball, 28);
    rollSaves(t, cardId, ["Goblin"]);
    t.run("note.dismiss", { id: cardId });
    expect(change(t, "NotificationDismissed")).toEqual(["delete"]);
    expect(onWire(t)).toEqual([]);
    const next = t.cast(t.flame, 5);
    rollSaves(t, next, ["Goblin"]);
    expect(onWire(t)).toHaveLength(1);
    t.run(endCommand.name, { encounterId: t.enc.id });
    expect(change(t, "NotificationDismissed")).toEqual(["delete", "delete"]);
    expect(onWire(t)).toEqual([]);
  });

  test("FR-AREA-13 over 40 saves the oldest drop", () => {
    const t = areaSetup();
    const cardId = t.cast(t.fireball, 28);
    rollSaves(t, cardId, ["Goblin"]);
    const one = stored(t)[0]?.targets[0];
    if (!one) throw new Error("no save");
    const old = Array.from({ length: 40 }, (_, i) => ({ ...one, targetId: `old-${i}` }));
    t.s.db.update(cardSaves).set({ targets: old }).run();
    rollSaves(t, cardId, ["Goblin", "Wolf"]);
    const ids = stored(t)[0]?.targets.map((x) => x.targetId) ?? [];
    expect(ids).toHaveLength(40);
    expect([ids[0], ids.at(-1)]).toEqual(["old-2", t.id("Wolf")]);
  });

  test("FR-AREA-10 crash before commit (§11) → no roll, record or line", () => {
    const t = areaSetup();
    const cardId = t.cast(t.fireball, 28);
    const before = [rolls(t), t.entries().length, stored(t).length];
    try {
      armCrashHook({ point: "before-commit", target: CBT_INTENTS.rollSaves }, () => {
        throw new Error("killed");
      });
      expect(() => rollSaves(t, cardId, ALL)).toThrow();
    } finally {
      armCrashHook(null);
    }
    expect([rolls(t), t.entries().length, stored(t).length]).toEqual(before);
  });
});

describe("FR-AREA-21–23 the saves line", () => {
  test("FR-AREA-21, -22 one line: the DM reads everyone, players only the visible goblin", () => {
    const t = areaSetup();
    const cardId = t.cast(t.fireball, 28);
    const n = t.entries().length;
    rollSaves(t, cardId, ["Goblin", CLOAKED, { name: "Wolf", mode: "advantage" }]);
    expect(t.entries()).toHaveLength(n + 1);
    const { e, p, dm } = lastEntry(t);
    expect([e.category, e.public]).toEqual(["saving-throw", true]);
    const [goblin, cloaked, wolf] = stored(t)[0]?.targets ?? [];
    expect(p).toEqual({
      attackName: "Fireball",
      ability: "dex",
      saves: [
        { name: "Goblin", total: goblin?.total as number, success: goblin?.success as boolean },
      ],
    });
    expect(e.rollIds).toEqual([goblin?.rollId as string]);
    expect(dm.rollIds).toEqual([cloaked?.rollId as string, wolf?.rollId as string]);
    const mark = (s?: { success: boolean }) => (s?.success ? "✓" : "✗");
    const text = (asDm: boolean) =>
      lineText(formatEntry(asDm ? e : { ...e, dmPayload: undefined }).segments);
    expect(text(false)).toBe(`Fireball, DEX saves: Goblin ${mark(goblin)} ${goblin?.total}`);
    expect(text(true)).toStartWith(
      `Fireball, DEX saves, DC 11: Goblin ${mark(goblin)} ${goblin?.total} (1d20+2: `,
    );
    expect(text(true)).toContain(` · ${CLOAKED} ${mark(cloaked)} ${cloaked?.total}`);
    expect(text(true)).toContain(` · Wolf ${mark(wolf)} ${wolf?.total} adv (`);
  });

  test("FR-AREA-22 saving throws off: DM only, but it keeps its list; a reveal shows only that", () => {
    const t = areaSetup();
    t.savesShown(false);
    const cardId = t.cast(t.fireball, 28);
    rollSaves(t, cardId, ALL);
    const { e, p } = lastEntry(t);
    expect(e.public).toBe(false);
    expect(p.saves.map((s) => s.name)).toEqual(["Goblin"]);
    t.run(SET_ENTRY_HIDDEN, { entryId: e.id, hidden: false });
    expect(lastEntry(t).e.public).toBe(true);
    expect(lastEntry(t).p).toEqual(p);
  });

  test("FR-AREA-22 a line listing nobody can't be revealed, confirmed or not", () => {
    const t = areaSetup();
    const cardId = t.cast(t.fireball, 28);
    rollSaves(t, cardId, [CLOAKED, "Wolf"]);
    const { e, p } = lastEntry(t);
    expect([e.public, p.saves, e.rollIds]).toEqual([false, [], []]);
    for (const extra of [{}, { confirmGuarded: true }]) {
      const err = t.err(() => t.run(SET_ENTRY_HIDDEN, { entryId: e.id, hidden: false, ...extra }));
      expect([err.code, err.message]).toEqual(["conflict", "No creature players may see"]);
    }
  });

  test("FR-AREA-22 a hidden attacker: no line for players", () => {
    const t = areaSetup();
    const cardId = t.cast(t.fireball, 28);
    t.run(MAP_INTENTS.setTokenHidden, { tokenId: t.tokens.mira, hidden: true });
    rollSaves(t, cardId, ["Goblin"]);
    expect(lastEntry(t).e.public).toBe(false);
  });

  test("FR-AREA-23 the line can't be rerolled", () => {
    const t = areaSetup();
    const cardId = t.cast(t.fireball, 28);
    rollSaves(t, cardId, ["Goblin"]);
    const { e } = lastEntry(t);
    expect(() => t.run("dice.reroll", { entryId: e.id, rollId: e.rollIds[0] })).toThrow();
    expect(lastEntry(t).e.supersededBy).toBeNull();
  });
});
