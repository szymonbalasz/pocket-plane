// Attack popup target list (FR-CBT-33) and Undo label (FR-CBT-35): pure, DOM-free (bun test).
// Rows = selection rows (combatants bound to a selected token, selection order) ∪ added rows
// (picked in "Add target", add order). Only eligible combatants: active, non-removed, of the
// started encounter, not the attacker. Client memory only; the server re-checks on apply.
import { absorb } from "@shared/combat-extras/rules";
import { naturalMark, publicRuling } from "@shared/combat-tracker/log-kinds";
import { clampHp, hitHint, steppedDamage, undoGroup } from "@shared/combat-tracker/rules";
import {
  APPLY_TARGETS_MAX,
  type CardSaveTarget,
  type DamageMultiplier,
  type HpChangeRecord,
  type OnSuccess,
  type SaveStep,
} from "@shared/combat-tracker/schemas";
import type { ModEffect } from "@shared/effect-modifiers/rules";
import { defensePreset, type TargetLike } from "@shared/effect-modifiers/target-facts";

export interface TargetCandidate {
  id: string;
  encounterId: string;
  tokenId: string | null;
  name: string;
  hidden?: boolean;
  active?: boolean;
  removed?: boolean;
}

export interface TargetRow<C extends TargetCandidate> {
  c: C;
  /** "ruled": a ruled hit of the damage step (FR-CBT-89, sprint 5). */
  source: "selection" | "added" | "ruled";
}

export function eligibleTargets<C extends TargetCandidate>(
  combatants: readonly C[],
  encounterId: string,
  attackerId: string,
): C[] {
  return combatants.filter(
    (c) => c.encounterId === encounterId && c.active !== false && !c.removed && c.id !== attackerId,
  );
}

export interface TargetList<C extends TargetCandidate> {
  rows: TargetRow<C>[];
  /** Selected tokens not bound to an eligible combatant (the attacker's own token excepted). */
  notInCombat: number;
  /** > 20 rows: Apply disabled ("Max 20 targets"). */
  tooMany: boolean;
}

export function targetList<C extends TargetCandidate>(o: {
  combatants: readonly C[];
  encounterId: string;
  attackerId: string;
  selectedTokenIds: readonly string[];
  added: readonly string[];
}): TargetList<C> {
  const eligible = eligibleTargets(o.combatants, o.encounterId, o.attackerId);
  const attackerToken = o.combatants.find((c) => c.id === o.attackerId)?.tokenId ?? null;
  const rows: TargetRow<C>[] = [];
  const seen = new Set<string>();
  let notInCombat = 0;
  for (const tokenId of o.selectedTokenIds) {
    const c = eligible.find((x) => x.tokenId === tokenId);
    if (!c) {
      if (tokenId !== attackerToken) notInCombat += 1;
      continue;
    }
    if (seen.has(c.id)) continue;
    seen.add(c.id);
    rows.push({ c, source: "selection" });
  }
  for (const id of o.added) {
    const c = eligible.find((x) => x.id === id);
    if (!c || seen.has(c.id)) continue;
    seen.add(c.id);
    rows.push({ c, source: "added" });
  }
  return { rows, notInCombat, tooMany: rows.length > APPLY_TARGETS_MAX };
}

/**
 * Adding a combatant: one whose token is on the viewed scene is selected (it becomes a selection
 * row); any other (hidden off-scene, token-less) becomes an added row.
 */
export function addAction(
  c: TargetCandidate,
  tokenSceneOf: (tokenId: string) => string | null,
  viewedSceneId: string | null,
): { select: string } | { add: string } {
  if (c.tokenId && viewedSceneId && tokenSceneOf(c.tokenId) === viewedSceneId) {
    return { select: c.tokenId };
  }
  return { add: c.id };
}

/** Per-target hit preset: nat 20 hit, nat 1 miss, else total ≥ AC; unknown AC → hit. */
export function presetHit(natural: number | null, toHitTotal: number, ac: number | null): boolean {
  return ac === null ? true : hitHint(natural, toHitTotal, ac);
}

/**
 * FR-CBT-57 (R4): a target row whose Hit / Miss contradicts the natural roll (Hit on a natural 1,
 * Miss on a natural 20): the mark beside the toggle and the players' wording (FR-CBT-58).
 */
export function naturalContradiction(
  natural: number | null,
  hit: boolean,
): { natural: 1 | 20; hint: string } | null {
  const mark = naturalMark(natural);
  if (mark === null || !publicRuling(natural, hit)) return null;
  return { natural: mark, hint: `Players see: DM ruled ${hit ? "hit" : "miss"}` };
}

/**
 * Undo Tooltip (FR-CBT-25, FR-CBT-35, FR-CBT-80): one row reads "Undo: Sela → Goblin 2, 6
 * damage", "…, miss" (hit false) or "Undo: DM → Mira, heal 5", the amount being `raw` (dealt
 * after the multiplier), not `applied`; "Undo: Goblin → Goblin, Goblin 2 (2 targets)" for a
 * multi-target apply. Null = nothing to undo.
 */
export function undoLabel(rows: readonly HpChangeRecord[]): {
  text: string;
  expectedHpChangeId: string;
} | null {
  const unit = undoGroup(rows);
  const last = unit[0];
  if (!last) return null;
  const who = last.attackerName ?? "DM";
  if (unit.length === 1) {
    const what =
      last.kind === "heal"
        ? `heal ${last.raw}`
        : last.hit === false
          ? "miss"
          : `${last.raw} damage`;
    return { text: `Undo: ${who} → ${last.targetName}, ${what}`, expectedHpChangeId: last.id };
  }
  const names = [...unit].reverse().map((r) => r.targetName);
  return {
    text: `Undo: ${who} → ${names.join(", ")} (${unit.length} targets)`,
    expectedHpChangeId: last.id,
  };
}

/** HP and temp HP the DM sees for one creature (FR-CBT-78). */
export interface HpTemp {
  cur: number;
  max: number;
  temp: number;
}

/**
 * FR-CBT-78 (G5): HP and temp HP after `amount`, by CBTX's absorption (FR-CBTX-15, the shared
 * `absorb`): damage drains temp HP first, then HP (clamped); heal ignores temp HP.
 */
export function hpAfter(hp: HpTemp, kind: "damage" | "heal", amount: number): HpTemp {
  if (kind === "heal") return { ...hp, cur: clampHp(hp.cur, amount, hp.max) };
  const { absorbed, rest } = absorb(hp.temp, amount);
  return { ...hp, cur: clampHp(hp.cur, -rest, hp.max), temp: hp.temp - absorbed };
}

/** "10 (+5)" with temp HP, else "10". */
export const hpTempText = (hp: Pick<HpTemp, "cur" | "temp">) =>
  hp.temp > 0 ? `${hp.cur} (+${hp.temp})` : `${hp.cur}`;

/** FR-CBT-78 popup target preview: "Thorn 10 (+5) → 10 (+2)", "Goblin 7 → 1". */
export const previewText = (name: string, hp: HpTemp, raw: number) =>
  `${name} ${hpTempText(hp)} → ${hpTempText(hpAfter(hp, "damage", raw))}`;

/** FR-CBT-78 Damage / heal dialog: "HP 10 / 10 · Temp 5" (no temp → "HP 10 / 10"). */
export const hpDialogText = (hp: HpTemp) =>
  `HP ${hp.cur} / ${hp.max}${hp.temp > 0 ? ` · Temp ${hp.temp}` : ""}`;

// ---------- partial cards (FR-CBT-72, N7) ----------

/** Which rolls a card holds: both, to-hit only (damage pending) or damage only. */
export type CardShape = "full" | "toHit" | "damage";

export function cardShape(p: { toHit: unknown; damage: unknown }): CardShape {
  if (p.toHit === null) return "damage";
  return p.damage === null ? "toHit" : "full";
}

/**
 * Hit preset of a target row: a damage-only card has no to-hit, so every row starts Hit
 * (FR-CBT-72); else the to-hit rule (FR-CBT-33).
 */
export function rowPreset(
  shape: CardShape,
  natural: number | null,
  toHitTotal: number,
  ac: number | null,
): boolean {
  return shape === "damage" ? true : presetHit(natural, toHitTotal, ac);
}

/**
 * The total an editable cell shows: the DM's draft once typed, else the rolled value (so damage
 * attaching while the popup is open fills the cell, and a typed total stays); "" = none yet.
 */
export function shownTotal(draft: string | null, rolled: number | null | undefined): string {
  if (draft !== null) return draft;
  return rolled == null ? "" : String(rolled);
}

/** An integer total typed in a cell, else null (empty or not a number). */
export function totalOf(s: string): number | null {
  const n = Number(s);
  return s.trim() !== "" && Number.isInteger(n) ? n : null;
}

/**
 * FR-CBT-72: Apply needs rows, at most 20, and a damage total unless every row is a Miss (a
 * to-hit-only card whose damage hasn't been rolled).
 */
export function applyReady(
  hits: readonly boolean[],
  damageTotal: number | null,
  tooMany: boolean,
): boolean {
  if (hits.length === 0 || tooMany) return false;
  return damageTotal !== null || hits.every((h) => !h);
}

// ---------- weapon damage parts (FR-CBT-82, FR-MOD-58; sprint 4) ----------

/** An extra part's preset on one target row: its multiplier and the defense hint behind it. */
export interface PartPreset {
  multiplier: DamageMultiplier;
  /** "Half (Fire Ward)"; null = no defense applies (Normal). */
  hint: string | null;
}

/**
 * FR-MOD-58: each extra part's multiplier preset from the target's defenses for that part's own
 * type (`defensePreset`: resistance Half, immunity None, vulnerability Double, both Normal);
 * none → Normal. The base part keeps the row's preset (the card's `damageType`).
 */
export function extraPartPresets(
  effects: readonly ModEffect[],
  target: TargetLike,
  types: readonly string[],
): PartPreset[] {
  return types.map((type) => {
    const d = defensePreset(effects, target, type);
    return { multiplier: d?.multiplier ?? "normal", hint: d?.hint ?? null };
  });
}

/**
 * FR-CBT-82: a row's weapon damage: floor(base × m) + Σ floor(part_i × m_i); a miss → 0 (the
 * server decides at apply; this is the preview). FR-AREA-18: on a save card every part takes the
 * target's save step first.
 */
export function weaponRaw(
  hit: boolean,
  base: number,
  multiplier: DamageMultiplier,
  parts: readonly { total: number; multiplier: DamageMultiplier }[],
  save?: SaveStep,
): number {
  return parts.reduce(
    (s, x) => s + steppedDamage(hit, x.total, save, x.multiplier),
    steppedDamage(hit, base, save, multiplier),
  );
}

// ---------- save cards (area-spells FR-AREA-09 to -17) ----------

/** The DM's edits of a save card (client memory, per card; absent = the presets). */
export interface AreaDraft {
  /** FR-AREA-09: this card's Half | Nothing on a success. */
  onSuccess?: OnSuccess;
  /** Per target: a Save set by hand (kept when the row is rolled later), the adv switch. */
  rows: Readonly<Record<string, { save?: SaveStep; adv?: boolean }>>;
}

/** One target's save on the card. */
export interface SaveRow {
  /** The adv switch; null = a player character, whose save the DM never rolls here. */
  adv: boolean | null;
  /** The save stored for this target (`replaces` names it), asked either way. */
  stored: CardSaveTarget | null;
  /** The stored save, if it was asked as the switch stands now (FR-AREA-15). */
  current: CardSaveTarget | null;
  /** FR-AREA-17: Full on a fail or without a roll, `onSuccess` on a success; the DM's own wins. */
  save: SaveStep;
  /** A player character whose Save nobody has set: applied as Full, shown as not set. */
  unset: boolean;
  /** FR-AREA-11: a monster without ability scores; nothing to roll. */
  noScores: boolean;
}

export function saveRow(o: {
  kind: "pc" | "monster";
  stored: CardSaveTarget | null;
  draft: { save?: SaveStep; adv?: boolean } | undefined;
  onSuccess: OnSuccess;
  /** FR-AREA-14: Magic Resistance, on a spell's card. */
  resists: boolean;
  noScores: boolean;
}): SaveRow {
  const pc = o.kind === "pc";
  const adv = pc ? null : (o.draft?.adv ?? (o.stored ? o.stored.asked === "advantage" : o.resists));
  const current =
    adv !== null && o.stored && (o.stored.asked === "advantage") === adv ? o.stored : null;
  return {
    adv,
    stored: o.stored,
    current,
    save: o.draft?.save ?? (current?.success ? o.onSuccess : "full"),
    unset: pc && o.draft?.save === undefined,
    noScores: !pc && o.noScores,
  };
}

/** Beside Apply: whose Save is still the DM's to set ("Thorn", "Thorn, Mira"); null = nobody's. */
export function unsetSaves(
  rows: readonly { c: { name: string }; save: Pick<SaveRow, "unset"> | null }[],
): string | null {
  const names = rows.filter((x) => x.save?.unset).map((x) => x.c.name);
  return names.length ? names.join(", ") : null;
}

/** What `cbt.rollSaves` sends per target (FR-AREA-10, -15). */
export interface SaveAskTarget {
  targetId: string;
  mode: "normal" | "advantage";
  replaces?: string;
}

/**
 * FR-AREA-05, -12: the Roll saves button: "Roll saves (8)" = the monster rows without a current
 * save, and only those are sent; none left → "Saves rolled". `reason` = why it is off.
 */
export function rollSavesButton(o: {
  rows: readonly (SaveRow & { id: string })[];
  tooMany: boolean;
  /** FR-AREA-14's read returned or failed. */
  ready: boolean;
}): { label: string; targets: SaveAskTarget[]; reason: string | null } {
  const monsters = o.rows.filter((r) => r.adv !== null);
  const rollable = monsters.filter((r) => !r.noScores);
  const targets = rollable
    .filter((r) => r.current === null)
    .map((r) => ({
      targetId: r.id,
      mode: r.adv ? ("advantage" as const) : ("normal" as const),
      ...(r.stored ? { replaces: r.stored.rollId } : {}),
    }));
  const label =
    targets.length > 0
      ? `Roll saves (${targets.length})`
      : rollable.length > 0
        ? "Saves rolled"
        : "Roll saves";
  const reason =
    o.rows.length === 0
      ? "Add targets first"
      : monsters.length === 0
        ? "No monster to roll for"
        : rollable.length === 0
          ? NO_SCORES
          : targets.length === 0
            ? "Every monster has its save"
            : o.tooMany
              ? `Max ${APPLY_TARGETS_MAX} targets`
              : o.ready
                ? null
                : "Reading the creatures' traits";
  return { label, targets, reason };
}

/** FR-AREA-11: under a row the server can't roll for. */
export const NO_SCORES = "No ability scores";
