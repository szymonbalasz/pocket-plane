// Log-entry kind `cbt.saves` (FR-AREA-21–23): one line per press of Roll saves. The DM reads
// "Fireball, DEX saves, DC 15: Goblin 1 ✗ 9 (1d20+2: 7 + 2) · Quasit ✓ 16 adv (…)"; players
// "Fireball, DEX saves: Goblin 1 ✗ 9 · Quasit ✓ 16". `payload.saves` holds only the creatures
// players may know of (whatever `public` is, so a later reveal tells no more); everything else,
// the left-out creatures included, sits in `dmPayload`.
import { defineLogKind, type LineSegment } from "@shared/dice-roll-log/kind-types";
import { rollBreakdownSegments } from "@shared/dice-roll-log/roll-kind";
import { ROLL_MODS_MAX, RollMode } from "@shared/dice-roll-log/schemas";
import { Ability } from "@shared/entities/schemas";
import { z } from "zod";
import { APPLY_TARGETS_MAX, LOG_KIND_SAVES } from "./schemas";

export const SaveLogItem = z.strictObject({
  name: z.string(),
  total: z.int(),
  success: z.boolean(),
});
export type SaveLogItem = z.infer<typeof SaveLogItem>;

export const SavesLogPayload = z.strictObject({
  attackName: z.string(),
  ability: Ability,
  /** FR-AREA-22: only creatures players may know of; empty = the DM can't reveal the line. */
  saves: z.array(SaveLogItem).max(APPLY_TARGETS_MAX),
});
export type SavesLogPayload = z.infer<typeof SavesLogPayload>;

/** A bonus on the save (Bless), as the DM reads it. */
const SaveLogMod = z.strictObject({ label: z.string(), value: z.int() });

export const SaveLogDmItem = SaveLogItem.extend({
  mode: RollMode,
  expression: z.string(),
  dice: z.array(z.tuple([z.int().nullable(), z.boolean()])).max(10),
  constant: z.int(),
  mods: z.array(SaveLogMod).max(ROLL_MODS_MAX).optional(),
});
export type SaveLogDmItem = z.infer<typeof SaveLogDmItem>;

export const SavesLogDmPayload = z.strictObject({
  dc: z.int(),
  /** Every creature rolled, roll order, the ones players don't read included. */
  saves: z.array(SaveLogDmItem).min(1).max(APPLY_TARGETS_MAX),
  /** FR-AREA-23: the roll ids kept off the entry (left-out creatures' d20s, bonus dice). */
  rollIds: z.array(z.string().min(1).max(64)).min(1).optional(),
});
export type SavesLogDmPayload = z.infer<typeof SavesLogDmPayload>;

const signed = (n: number) => (n < 0 ? ` − ${-n}` : ` + ${n}`);

/** "Goblin 1 ✗ 9", the DM's with the mode, the dice and each bonus. */
function saveSegments(s: SaveLogItem, dm: SaveLogDmItem | null): LineSegment[] {
  const out: LineSegment[] = [
    { text: s.name },
    { text: ` ${s.success ? "✓" : "✗"} ` },
    { text: String(s.total), style: "total" },
  ];
  if (!dm) return out;
  if (dm.mode !== "normal") out.push({ text: dm.mode === "advantage" ? " adv" : " dis" });
  out.push(...rollBreakdownSegments({ ...dm, mode: "normal" }));
  for (const m of dm.mods ?? []) {
    out.push({ text: `${signed(m.value)} ${m.label}`, style: "muted" });
  }
  return out;
}

export const savesLogKind = defineLogKind<SavesLogPayload, SavesLogDmPayload>({
  kind: LOG_KIND_SAVES,
  payload: SavesLogPayload,
  dmPayload: SavesLogDmPayload,
  formatLine({ payload: p, dmPayload: dm }) {
    const dc = dm ? `, DC ${dm.dc}` : "";
    const items = dm
      ? dm.saves.map((s) => saveSegments(s, s))
      : p.saves.map((s) => saveSegments(s, null));
    return [
      { text: `${p.attackName}, ${p.ability.toUpperCase()} saves${dc}: ` },
      ...items.flatMap((s, i) => (i ? [{ text: " · " }, ...s] : s)),
    ];
  },
});
