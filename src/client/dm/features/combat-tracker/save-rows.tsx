// The attack popup's save card parts (area-spells §7, slice 4): the save line with its Half |
// Nothing switch (FR-AREA-09), Roll saves (FR-AREA-12), one target's controls (save result, adv,
// Save, Defense; FR-AREA-15 to -17) and the Magic Resistance read (FR-AREA-14). The rules are in
// `targets.ts`; the server rolls, stores and applies.
import { MULTIPLIER_LABEL } from "@shared/combat-tracker/rules";
import {
  type CardSaveTarget,
  CBT_INTENTS,
  type CombatantView,
  type DamageCardPayload,
  type DamageMultiplier,
  type OnSuccess,
  type RollSavesResult,
  type SaveStep,
} from "@shared/combat-tracker/schemas";
import { Medallion } from "@ui/components/kit/medallion";
import { Button } from "@ui/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@ui/components/ui/controls";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Tooltip,
} from "@ui/components/ui/overlays";
import { Tip } from "@ui/components/ui/tip";
import { cn } from "@ui/lib/utils";
import { EyeOffIcon } from "lucide-react";
import { type ReactNode, useEffect } from "react";
import { create } from "zustand";
import { combatRest } from "./rest";
import { rollSavesButton, type SaveRow } from "./targets";

const ITEM = "h-6 px-1.5 text-xs";
const SAVES: readonly (readonly [SaveStep, string])[] = [
  ["full", "Full"],
  ["half", "Half"],
  ["none", "None"],
];
const DEFENSES: readonly DamageMultiplier[] = ["normal", "half", "none", "double"];
const MODE_SHORT = { advantage: "adv", disadvantage: "dis", normal: "normal" } as const;

// ---------- Magic Resistance (FR-AREA-14) ----------

/** The read of the open popup's card: `key` names the fight's monsters it was made for. */
export const useMagicResistanceRead = create<{ key: string | null; ids: readonly string[] }>(
  () => ({ key: null, ids: [] }),
);

/**
 * Which of `monsters` resist magic. Read when a spell's save card opens and when the monsters
 * change; until then `ready` is false (Roll saves waits). A failed read counts as nobody.
 * `encounterId` null = no spell's save card: nothing to read.
 */
export function useMagicResistance(
  encounterId: string | null,
  monsters: readonly { id: string; entityId?: string | null }[],
): { ready: boolean; ids: ReadonlySet<string> } {
  const read = useMagicResistanceRead();
  const key =
    encounterId === null
      ? null
      : [encounterId, ...monsters.map((c) => `${c.id}:${c.entityId ?? ""}`).sort()].join(" ");
  useEffect(() => {
    if (encounterId === null || key === null) return;
    let live = true;
    const done = (ids: readonly string[]) => {
      if (live) useMagicResistanceRead.setState({ key, ids });
    };
    combatRest.magicResistance(encounterId).then(
      (r) => done(r?.combatantIds ?? []),
      () => done([]),
    );
    return () => {
      live = false;
      useMagicResistanceRead.setState({ key: null, ids: [] });
    };
  }, [encounterId, key]);
  const ready = key === null || read.key === key;
  return { ready, ids: new Set(ready && key !== null ? read.ids : []) };
}

// ---------- the save line and Roll saves ----------

/** FR-AREA-09: "DC 15 DEX · [Half | Nothing] on a success"; a spell without a save says so. */
export function SaveLine({
  card,
  onSuccess,
  onChange,
}: {
  card: Pick<DamageCardPayload, "saveDc" | "spellId" | "toHit">;
  onSuccess: OnSuccess;
  onChange(v: OnSuccess): void;
}) {
  if (!card.saveDc) {
    return card.spellId !== undefined && card.toHit === null ? (
      <p data-testid="area-no-save" className="text-xs text-muted-foreground">
        No save DC on this card
      </p>
    ) : null;
  }
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
      <span data-testid="area-save-dc">
        DC {card.saveDc.dc} {card.saveDc.ability.toUpperCase()} ·
      </span>
      <ToggleGroup
        type="single"
        data-testid="area-on-success"
        data-value={onSuccess}
        aria-label="On a success"
        value={onSuccess}
        onValueChange={(v) => v && onChange(v as OnSuccess)}
      >
        <ToggleGroupItem
          value="half"
          data-testid="area-on-success-option"
          data-value="half"
          className={ITEM}
        >
          Half
        </ToggleGroupItem>
        <ToggleGroupItem
          value="none"
          data-testid="area-on-success-option"
          data-value="none"
          className={ITEM}
        >
          Nothing
        </ToggleGroupItem>
      </ToggleGroup>
      <span>on a success</span>
    </div>
  );
}

/** FR-AREA-12: "Roll saves (8)": the monster rows without a current save, those alone. */
export function RollSavesButton({
  cardId,
  rows,
  tooMany,
  ready,
  disabled,
  send,
}: {
  cardId: string;
  rows: readonly (SaveRow & { id: string })[];
  tooMany: boolean;
  ready: boolean;
  disabled: boolean;
  send<R>(name: string, payload: unknown): Promise<R | undefined>;
}) {
  const b = rollSavesButton({ rows, tooMany, ready });
  const button = (
    <Button
      size="sm"
      variant="outline"
      className="h-7 px-2 text-xs"
      data-testid="area-roll-saves"
      disabled={disabled || b.reason !== null}
      // A second DM tab's roll → `conflict` "Saves were just rolled"; its record is here by then.
      onClick={() =>
        void send<RollSavesResult>(CBT_INTENTS.rollSaves, { cardId, targets: b.targets })
      }
    >
      {b.label}
    </Button>
  );
  return b.reason === null ? (
    button
  ) : (
    <Tip content={b.reason} off>
      {button}
    </Tip>
  );
}

// ---------- one target ----------

/** "17", "9 dis": the total, and the mode rolled where effects changed what the switch asked. */
export const saveText = (s: Pick<CardSaveTarget, "total" | "mode" | "asked">): string =>
  s.mode === s.asked ? String(s.total) : `${s.total} ${MODE_SHORT[s.mode]}`;

function SaveResult({ id, row }: { id: string; row: SaveRow }) {
  const s = row.current;
  return (
    <span
      data-testid="area-save-result"
      data-record-id={id}
      data-value={s ? (s.success ? "success" : "fail") : "none"}
      className={cn(
        "shrink-0 text-xs font-medium tabular-nums",
        s ? (s.success ? "text-hp-full" : "text-hp-down") : "text-muted-foreground",
      )}
    >
      {s ? `${s.success ? "✓" : "✗"} ${saveText(s)}` : "—"}
    </span>
  );
}

/**
 * FR-AREA-16: a save card's list is one grid, its rows subgrids, so Save and Defense start at the
 * same place on every row whatever the names' lengths: name · result · adv · Save · Defense ·
 * preview. Remove sits with the name, so hovering a row moves no column.
 */
export const SAVE_LIST =
  "grid grid-cols-[minmax(0,1fr)_repeat(5,auto)] content-start gap-x-1.5 gap-y-1";
export const SAVE_ROW = "col-span-full grid grid-cols-subgrid gap-y-1 [&>*]:col-span-full";
export const SAVE_LINE = "grid grid-cols-subgrid items-center text-sm";

/** FR-AREA-16: a save card's row up to its preview: no AC, no Hit / Miss (Save None says it). */
export function SaveCells({
  c,
  colour,
  row,
  defense,
  remove,
  onSave,
  onAdv,
  onDefense,
}: {
  c: CombatantView;
  colour: string | null;
  row: SaveRow;
  defense: DamageMultiplier;
  /** The row's Remove. */
  remove: ReactNode;
  onSave(v: SaveStep): void;
  onAdv(v: boolean): void;
  onDefense(v: DamageMultiplier): void;
}) {
  return (
    <>
      <span className="flex min-w-0 items-center">
        <Tooltip content={c.name}>
          <span
            data-slot="card-target-chip"
            className="inline-flex min-w-0 items-center gap-1.5 rounded-full border py-0.5 pr-2 pl-0.5"
          >
            <Medallion name={c.name} imageAssetId={c.imageAssetId} colour={colour} size="sm" />
            <span data-target-name className="min-w-0 truncate font-medium">
              {c.name}
            </span>
            {c.hidden && (
              <EyeOffIcon className="size-3.5 shrink-0 text-muted-foreground" aria-label="Hidden" />
            )}
          </span>
        </Tooltip>
        {remove}
      </span>
      <SaveResult id={c.id} row={row} />
      {row.adv === null ? (
        <span />
      ) : (
        <Tooltip content="Roll this save with advantage">
          <Button
            size="sm"
            variant={row.adv ? "default" : "outline"}
            className="h-6 shrink-0 px-1 text-[11px]"
            data-testid="area-adv"
            data-record-id={c.id}
            data-value={row.adv ? "on" : "off"}
            aria-pressed={row.adv}
            aria-label={`Advantage on ${c.name}'s save`}
            onClick={() => onAdv(!row.adv)}
          >
            adv
          </Button>
        </Tooltip>
      )}
      <ToggleGroup
        type="single"
        data-testid="area-save"
        data-record-id={c.id}
        // A player's Save nobody has set shows none picked (it applies as Full).
        data-value={row.unset ? "unset" : row.save}
        aria-label={row.unset ? `${c.name}: save, not set` : `${c.name}: save`}
        className="shrink-0"
        value={row.unset ? "" : row.save}
        onValueChange={(v) => v && onSave(v as SaveStep)}
      >
        {SAVES.map(([v, label]) => (
          <ToggleGroupItem
            key={v}
            value={v}
            data-testid="area-save-option"
            data-value={v}
            className="h-6 px-1 text-[11px]"
          >
            {label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <Select value={defense} onValueChange={(v) => onDefense(v as DamageMultiplier)}>
        <SelectTrigger
          data-testid="cbt-popup-target-mult"
          data-record-id={c.id}
          data-value={defense}
          aria-label={`${c.name}: defense`}
          className="h-6 w-[4.5rem] min-w-0 shrink-0 gap-0.5 px-1.5 text-[11px]"
        >
          <SelectValue>{MULTIPLIER_LABEL[defense]}</SelectValue>
        </SelectTrigger>
        {/* Esc closes the list, not the popup under it (its own Esc bubbles through the portal). */}
        <SelectContent onKeyDown={(e) => e.key === "Escape" && e.stopPropagation()}>
          {DEFENSES.map((m) => (
            <SelectItem
              key={m}
              value={m}
              className="text-xs"
              data-testid="cbt-popup-target-mult-option"
              data-value={m}
            >
              {MULTIPLIER_LABEL[m]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </>
  );
}
