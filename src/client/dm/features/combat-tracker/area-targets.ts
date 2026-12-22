// Targets in area (area-spells FR-AREA-01 to -04): which template the popup takes and who stands
// in it. Pure and DOM-free: the templates come as the DM's map draws them (kept records, others'
// ephemerals, this tab's own), the squares are the drawn ones (`templateCells`).
import type { EffectView } from "@shared/combat-extras/schemas";
import type { DamageCardPayload } from "@shared/combat-tracker/schemas";
import { templateCells } from "@shared/scene-tools/geometry";
import type { DiagonalRule, TemplateRecordView } from "@shared/scene-tools/schemas";
import { footprint, type MapRect } from "@shared/scenes-map/geometry";
import type { TokenSize } from "@shared/scenes-map/schemas";
import {
  type EphemeralTemplate,
  keptView,
  type TemplateView,
} from "@ui/features/scene-tools/templates";
import { type MarkPerson, placerOf } from "@ui/features/scenes-map/mark-colors";

/** A template the map draws now. */
export interface AreaTemplate {
  /** Record id, `eph-<key>` or `eph-own`, as the canvas names it. */
  id: string;
  kind: "kept" | "ephemeral" | "own";
  template: TemplateView;
  who: MarkPerson;
}

/** FR-AREA-01: the viewed scene's templates as drawn: kept, others' ephemerals, this tab's own. */
export function drawnTemplates(o: {
  sceneId: string;
  kept: readonly TemplateRecordView[];
  others: readonly EphemeralTemplate[];
  own: { sceneId: string; template: TemplateView } | null;
  /** The "DM-only items" switch is off: hidden ones aren't drawn. */
  dmOnlyOff: boolean;
}): AreaTemplate[] {
  const on = <T extends { sceneId: string }>(t: T) => t.sceneId === o.sceneId;
  return [
    ...o.kept
      .filter((r) => on(r) && !(r.hidden && o.dmOnlyOff))
      .map((r) => ({
        id: r.id,
        kind: "kept" as const,
        template: keptView(r),
        who: placerOf(r),
      })),
    ...o.others
      .filter((e) => on(e) && !(e.dmOnly && o.dmOnlyOff))
      .map((e) => ({
        id: `eph-${e.id}`,
        kind: "ephemeral" as const,
        template: e.template,
        who: e.from,
      })),
    ...(o.own && on(o.own)
      ? [
          {
            id: "eph-own",
            kind: "own" as const,
            template: o.own.template,
            who: { role: "dm" as const },
          },
        ]
      : []),
  ];
}

/**
 * FR-AREA-02: the first rule that finds exactly one: (a) the one the attacker's active effect with
 * this spell was cast into; (b) the roller's own ephemeral (a player's card: that player's; the
 * DM's: this tab's); (c) the one labelled with the spell's name; (d) the only one. Null: the DM
 * picks from a list.
 */
export function pickTemplate(o: {
  templates: readonly AreaTemplate[];
  card: Pick<DamageCardPayload, "attackName" | "spellId">;
  /** The player who rolled the card; null = the DM. */
  rollerPlayerId: string | null;
  attacker: { id: string; entityId?: string | null } | undefined;
  /** Active effects only. */
  effects: readonly Pick<
    EffectView,
    "targetCombatantId" | "targetCharacterId" | "sourceCombatantId" | "fx"
  >[];
}): AreaTemplate | null {
  const { attacker, card } = o;
  const castInto = new Set(
    o.effects.flatMap((e) =>
      attacker &&
      card.spellId !== undefined &&
      e.fx?.spellId === card.spellId &&
      e.fx.templateId !== undefined &&
      (e.targetCombatantId === attacker.id ||
        e.sourceCombatantId === attacker.id ||
        (e.targetCharacterId !== null && e.targetCharacterId === attacker.entityId))
        ? [e.fx.templateId]
        : [],
    ),
  );
  const name = card.attackName.trim().toLowerCase();
  const rules: ((t: AreaTemplate) => boolean)[] = [
    (t) => castInto.has(t.id),
    (t) =>
      o.rollerPlayerId === null
        ? t.kind === "own"
        : t.kind === "ephemeral" && t.who.role === "player" && t.who.playerId === o.rollerPlayerId,
    (t) => t.template.label.trim().toLowerCase() === name,
    () => true,
  ];
  for (const rule of rules) {
    const found = o.templates.filter(rule);
    if (found.length === 1) return found[0] ?? null;
  }
  return null;
}

/** The template the DM took and the tokens it gave the selection. */
export interface TakenTemplate {
  /** "Fog Cloud, by DM". */
  text: string;
  tokenIds: readonly string[];
}

/**
 * The line under the buttons: the template taken, while the selection still has a token of it (one
 * that held nobody: until something is selected).
 */
export function takenText(taken: TakenTemplate | null, selected: readonly string[]): string | null {
  if (!taken) return null;
  const { tokenIds } = taken;
  const current = tokenIds.length
    ? tokenIds.some((id) => selected.includes(id))
    : selected.length === 0;
  return current ? taken.text : null;
}

/** The token facts FR-AREA-03 reads. */
export interface AreaToken {
  id: string;
  sceneId: string;
  col: number;
  row: number;
  size: TokenSize;
}

/**
 * FR-AREA-03: the scene's tokens with at least one square among the template's affected ones, the
 * attacker's and monsters at 0 HP left out, hidden ones included; the store's order.
 */
export function tokensInArea(o: {
  template: TemplateView;
  scene: MapRect & { id: string };
  rule: DiagonalRule;
  tokens: readonly AreaToken[];
  combatants: readonly {
    id: string;
    tokenId: string | null;
    kind: "pc" | "monster";
    hpCurrent?: number | null;
    removed?: boolean;
  }[];
  attackerId: string;
}): string[] {
  const key = (c: number, r: number) => `${c},${r}`;
  const cells = new Set(
    templateCells(o.template, o.scene, { cut: true, rule: o.rule }).map(([c, r]) => key(c, r)),
  );
  const out = new Set(
    o.combatants.flatMap((c) =>
      c.tokenId !== null &&
      !c.removed &&
      (c.id === o.attackerId || (c.kind === "monster" && c.hpCurrent === 0))
        ? [c.tokenId]
        : [],
    ),
  );
  const inside = (t: AreaToken) => {
    const n = footprint(t.size);
    for (let dc = 0; dc < n; dc++) {
      for (let dr = 0; dr < n; dr++) if (cells.has(key(t.col + dc, t.row + dr))) return true;
    }
    return false;
  };
  return o.tokens
    .filter((t) => t.sceneId === o.scene.id && !out.has(t.id) && inside(t))
    .map((t) => t.id);
}
