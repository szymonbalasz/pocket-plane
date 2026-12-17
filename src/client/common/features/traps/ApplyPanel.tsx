// The Apply panel in a DM request card (FR-TRAP-04–08; TRAP §7): once a request with an outcome is
// closed and not applied. Damage total (typed, or Roll: the normal roll control, purpose damage,
// the outcome's type, DM only), one row per target (result, Save, Defense with its hint,
// Condition, the HP it takes), Apply → `dicex.applyOutcome`. Applied → "Applied 19:42". The
// panel's edits are client memory until Apply (TRAP §8). Two lines per target so the 360 px
// window holds it (FR-DICEX-86); the card list scrolls.
import { EFFECT_TYPE, type EffectView } from "@shared/combat-extras/schemas";
import { DICEX_REQUEST_INTENTS, type RollRequestRecord } from "@shared/dice-extras/requests";
import { GAME_LOG_ENTRY_TYPE, type StagedPart } from "@shared/dice-roll-log/schemas";
import { conditionText, type DefenseStep, type SaveStep } from "@shared/traps/outcome";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "../../components/ui/button";
import { Checkbox, ToggleGroup, ToggleGroupItem } from "../../components/ui/controls";
import { Input, Label } from "../../components/ui/primitives";
import { Tip } from "../../components/ui/tip";
import { useRecords, useSync } from "../../sync/store";
import { toastIntentError } from "../combat-tracker/store";
import { RollButton, rollButtonTip, useRollControl } from "../dice-roll-log/roll-control";
import {
  type ApplyRow,
  appliedText,
  applyInput,
  applyRows,
  damageLabel,
  damagePart,
  damageRollIntent,
  damageTotalOf,
  entryTotal,
  resultText,
  rowAmount,
} from "./logic";
import { setRolled, useTrapsUi } from "./store";

const SAVES: readonly [SaveStep, string][] = [
  ["full", "Full"],
  ["half", "Half"],
  ["none", "None"],
];
const DEFENSES: readonly [DefenseStep, string][] = [
  ["normal", "Normal"],
  ["half", "Half"],
  ["none", "None"],
  ["double", "Double"],
];
const ITEM = "h-6 px-1.5 text-xs";

function useActiveEffects(): EffectView[] {
  const effects = useRecords<EffectView>(EFFECT_TYPE);
  return useMemo(() => effects.filter((e) => (e.endedAt ?? null) === null), [effects]);
}

/** FR-TRAP-05: the Damage field and its Roll (the normal roll control). */
function DamageField({
  r,
  part,
  value,
  onChange,
  disabled,
}: {
  r: RollRequestRecord;
  part: StagedPart;
  value: string;
  onChange: (v: string) => void;
  disabled: boolean;
}) {
  const connection = useSync((s) => s.connection);
  const control = useRollControl({
    expressions: [part.expression],
    category: "damage",
    label: damageLabel(r.label),
    purpose: "damage",
    partTypes: [part.type ?? null],
    slotLabels: [part.type ? part.type.charAt(0).toUpperCase() + part.type.slice(1) : null],
    onRoll(req) {
      connection
        .sendIntent("dice.roll", damageRollIntent(r.label, part, req))
        .then((res) => {
          const entryId = (res as { entryId?: string } | undefined)?.entryId;
          if (entryId) setRolled(r.id, entryId);
        })
        .catch(toastIntentError);
    },
  });
  return (
    <div className="flex items-center gap-1.5">
      <Label className="text-xs">Damage</Label>
      <Input
        data-testid="trap-apply-damage"
        aria-label="Damage total"
        inputMode="numeric"
        placeholder="Total"
        className="h-7 w-16 text-xs"
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
      />
      <Tip content={rollButtonTip(control, `Roll ${part.expression}, only you see it`)}>
        <RollButton
          control={control}
          type="button"
          data-testid="trap-apply-roll"
          size="sm"
          variant="outline"
          className="h-7 px-2 text-xs"
          disabled={disabled}
        >
          {`Roll ${part.expression}${part.type ? ` ${part.type}` : ""}`}
        </RollButton>
      </Tip>
    </div>
  );
}

function RowView({
  row,
  amount,
  hasCondition,
  conditionLabel,
  disabled,
  onChange,
}: {
  row: ApplyRow;
  amount: number | null;
  hasCondition: boolean;
  conditionLabel: string;
  disabled: boolean;
  onChange: (row: ApplyRow) => void;
}) {
  return (
    <li
      data-testid="trap-row"
      data-record-id={row.characterId}
      data-result={row.result}
      data-save={row.save}
      data-defense={row.defense}
      data-condition={String(row.condition)}
      data-amount={amount ?? ""}
      className="flex flex-col gap-1 border-t pt-1 first:border-t-0 first:pt-0"
    >
      <div className="flex items-center gap-2 text-xs">
        <span className="min-w-0 flex-1 truncate font-medium">{row.name}</span>
        <span data-testid="trap-row-result" className="text-muted-foreground">
          {resultText(row)}
        </span>
        {amount !== null && (
          <span data-testid="trap-row-amount" className="w-10 text-right font-mono">
            {`−${amount}`}
          </span>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-1">
        <ToggleGroup
          type="single"
          data-testid="trap-row-save"
          data-value={row.save}
          aria-label={`${row.name} save`}
          value={row.save}
          disabled={disabled}
          onValueChange={(v) => v && onChange({ ...row, save: v as SaveStep })}
        >
          {SAVES.map(([v, label]) => (
            <ToggleGroupItem key={v} value={v} aria-label={label} className={ITEM}>
              {label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <Tip content={row.hint ?? "No resistance or immunity"}>
          <ToggleGroup
            type="single"
            data-testid="trap-row-defense"
            data-value={row.defense}
            data-hint={row.hint ?? ""}
            aria-label={`${row.name} defense`}
            value={row.defense}
            disabled={disabled}
            onValueChange={(v) => v && onChange({ ...row, defense: v as DefenseStep })}
          >
            {DEFENSES.map(([v, label]) => (
              <ToggleGroupItem key={v} value={v} aria-label={label} className={ITEM}>
                {label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </Tip>
        {hasCondition && (
          <Label className="flex items-center gap-1 text-xs">
            <Checkbox
              data-testid="trap-row-condition"
              checked={row.condition}
              disabled={disabled}
              onCheckedChange={(v) => onChange({ ...row, condition: v === true })}
            />
            {conditionLabel}
          </Label>
        )}
      </div>
      {row.hint && (
        <span data-testid="trap-row-hint" className="text-xs text-muted-foreground">
          {row.hint}
        </span>
      )}
    </li>
  );
}

export function ApplyPanel({ r }: { r: RollRequestRecord }) {
  const live = useSync((s) => s.state === "live");
  const connection = useSync((s) => s.connection);
  const effects = useActiveEffects();
  // FR-TRAP-06: preset once; the DM's changes stay until Apply.
  const [rows, setRows] = useState<ApplyRow[]>(() => applyRows(r, effects));
  const [damage, setDamage] = useState("");
  const [busy, setBusy] = useState(false);
  const rolledId = useTrapsUi((s) => s.rolled[r.id]);
  const rolledTotal = useSync((s) =>
    // The store keeps records untyped per type; entryTotal reads only payload / undone / supersededBy.
    rolledId ? entryTotal(s.store.records[GAME_LOG_ENTRY_TYPE]?.[rolledId] as never) : null,
  );
  // The roll's total fills the field once its line arrives (each new roll once).
  const filled = useRef<string | null>(null);
  useEffect(() => {
    if (!rolledId || rolledTotal === null || filled.current === rolledId) return;
    filled.current = rolledId;
    setDamage(String(rolledTotal));
  }, [rolledId, rolledTotal]);
  const outcome = r.outcome;
  if (!outcome) return null;
  const part = damagePart(outcome);
  const total = outcome.damage ? damageTotalOf(damage) : null;
  const rolled =
    rolledId && rolledTotal !== null ? { entryId: rolledId, total: rolledTotal } : null;
  const out = applyInput(r, rows, damage, rolled);
  const off = !live || busy;
  return (
    <div data-testid="trap-apply-panel" className="flex flex-col gap-1.5 rounded-md border p-1.5">
      <ul className="flex flex-col gap-1">
        {rows.map((row) => (
          <RowView
            key={row.characterId}
            row={row}
            amount={outcome.damage ? rowAmount(row, total) : null}
            hasCondition={outcome.condition !== null}
            conditionLabel={outcome.condition ? conditionText(outcome.condition) : ""}
            disabled={off}
            onChange={(next) =>
              setRows(rows.map((x) => (x.characterId === next.characterId ? next : x)))
            }
          />
        ))}
      </ul>
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        {part ? (
          <DamageField r={r} part={part} value={damage} onChange={setDamage} disabled={off} />
        ) : (
          <span />
        )}
        <Button
          type="button"
          data-testid="trap-apply"
          size="sm"
          className="h-7"
          disabled={off || !("input" in out)}
          onClick={() => {
            if (!("input" in out)) return;
            setBusy(true);
            connection
              .sendIntent(DICEX_REQUEST_INTENTS.applyOutcome, out.input)
              .catch(toastIntentError)
              .finally(() => setBusy(false));
          }}
        >
          Apply
        </Button>
      </div>
    </div>
  );
}

/** "Applied 19:42 · Mira 3 · Brakka 14" (TRAP §7 states). */
export function AppliedLine({ r }: { r: RollRequestRecord }) {
  if (!r.applied) return null;
  const names = new Map(r.targets.map((t) => [t.characterId, t.name]));
  const hp = r.outcome?.damage
    ? r.applied.rows.map((x) => `${names.get(x.characterId) ?? "?"} ${x.amount}`)
    : [];
  return (
    <p data-testid="trap-applied" data-at={r.applied.at} className="text-xs text-muted-foreground">
      {[appliedText(r.applied.at), ...hp].join(" · ")}
    </p>
  );
}
