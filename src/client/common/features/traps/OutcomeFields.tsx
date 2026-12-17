// The Outcome fold's fields (FR-TRAP-02; the note form's Trap fold reuses them, FR-TRAP-13):
// Damage (dice Input + type Select), On a success (Half · None; off without damage), Condition on
// a fail (Select, None default; exhaustion shows a level). Kit Select, Input, ToggleGroup only.
import type { Condition } from "@shared/combat-extras/conditions";
import type { OnSuccess } from "@shared/traps/outcome";
import { ChevronRightIcon } from "lucide-react";
import type { ReactNode } from "react";
import { ToggleGroup, ToggleGroupItem } from "../../components/ui/controls";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "../../components/ui/menus";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../components/ui/overlays";
import { Input, Label } from "../../components/ui/primitives";
import { cn } from "../../lib/utils";
import {
  CONDITIONS,
  conditionName,
  DAMAGE_TYPES,
  type DamageType,
  type OutcomeForm,
} from "./logic";

const SELECT = "h-7 min-w-0 gap-1 px-1.5 py-0 text-xs [&>span]:truncate";
const NONE = "none";
const LEVELS = [1, 2, 3, 4, 5, 6] as const;

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** A titled fold (chevron + label), as the kit's section folds. */
export function Fold({
  title,
  testId,
  open,
  onOpenChange,
  disabled,
  hint,
  children,
}: {
  title: string;
  testId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  disabled?: boolean;
  /** Muted text beside the title (why it's off, or what it holds). */
  hint?: string;
  children: ReactNode;
}) {
  return (
    <Collapsible
      open={open && !disabled}
      onOpenChange={onOpenChange}
      data-testid={testId}
      className="group/fold flex flex-col gap-1.5"
    >
      <CollapsibleTrigger
        data-testid={`${testId}-fold`}
        disabled={disabled}
        className="flex items-center gap-1 self-start text-xs font-medium text-muted-foreground disabled:opacity-60"
      >
        <ChevronRightIcon className="size-3 transition-transform group-data-[state=open]/fold:rotate-90" />
        {title}
        {hint && <span className="font-normal">{` · ${hint}`}</span>}
      </CollapsibleTrigger>
      <CollapsibleContent className="flex flex-col gap-1.5 pl-4">{children}</CollapsibleContent>
    </Collapsible>
  );
}

export function OutcomeFields({
  value: f,
  onChange,
  disabled,
}: {
  value: OutcomeForm;
  onChange: (f: OutcomeForm) => void;
  disabled?: boolean;
}) {
  const noDamage = f.expression.trim() === "";
  return (
    <div data-testid="trap-outcome-fields" className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <Label className="w-16 text-xs">Damage</Label>
        <Input
          data-testid="trap-outcome-damage"
          aria-label="Damage dice"
          placeholder="2d10"
          maxLength={20}
          className="h-7 w-20 font-mono text-xs"
          value={f.expression}
          disabled={disabled}
          onChange={(e) => onChange({ ...f, expression: e.target.value })}
        />
        <Select
          value={f.type === "" ? NONE : f.type}
          disabled={disabled}
          onValueChange={(v) => onChange({ ...f, type: v === NONE ? "" : (v as DamageType) })}
        >
          <SelectTrigger
            data-testid="trap-outcome-type"
            data-value={f.type === "" ? NONE : f.type}
            aria-label="Damage type"
            className={cn(SELECT, "w-28")}
          >
            <SelectValue>{f.type === "" ? "Untyped" : capital(f.type)}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NONE} data-testid="trap-outcome-type-option" data-value={NONE}>
              Untyped
            </SelectItem>
            {DAMAGE_TYPES.map((t) => (
              <SelectItem key={t} value={t} data-testid="trap-outcome-type-option" data-value={t}>
                {capital(t)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <Label className="w-16 text-xs">On a success</Label>
        <ToggleGroup
          type="single"
          data-testid="trap-outcome-success"
          data-value={f.onSuccess}
          aria-label="On a success"
          value={f.onSuccess}
          disabled={disabled || noDamage}
          onValueChange={(v) => v && onChange({ ...f, onSuccess: v as OnSuccess })}
        >
          <ToggleGroupItem value="half" aria-label="Half" className="h-[26px] px-1.5 text-xs">
            Half
          </ToggleGroupItem>
          <ToggleGroupItem value="none" aria-label="None" className="h-[26px] px-1.5 text-xs">
            None
          </ToggleGroupItem>
        </ToggleGroup>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <Label className="w-16 text-xs">On a fail</Label>
        <Select
          value={f.condition === "" ? NONE : f.condition}
          disabled={disabled}
          onValueChange={(v) => onChange({ ...f, condition: v === NONE ? "" : (v as Condition) })}
        >
          <SelectTrigger
            data-testid="trap-outcome-condition"
            data-value={f.condition === "" ? NONE : f.condition}
            aria-label="Condition on a fail"
            className={cn(SELECT, "w-32")}
          >
            <SelectValue>
              {f.condition === "" ? "No condition" : conditionName(f.condition)}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NONE} data-testid="trap-outcome-condition-option" data-value={NONE}>
              No condition
            </SelectItem>
            {CONDITIONS.map((c) => (
              <SelectItem
                key={c}
                value={c}
                data-testid="trap-outcome-condition-option"
                data-value={c}
              >
                {conditionName(c)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {f.condition === "exhaustion" && (
          <Select
            value={String(f.level)}
            disabled={disabled}
            onValueChange={(v) => onChange({ ...f, level: Number(v) })}
          >
            <SelectTrigger
              data-testid="trap-outcome-level"
              data-value={String(f.level)}
              aria-label="Exhaustion level"
              className={cn(SELECT, "w-20")}
            >
              <SelectValue>{`Level ${f.level}`}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {LEVELS.map((l) => (
                <SelectItem
                  key={l}
                  value={String(l)}
                  data-testid="trap-outcome-level-option"
                  data-value={String(l)}
                >
                  {`Level ${l}`}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>
    </div>
  );
}
