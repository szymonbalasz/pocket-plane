// The DM's dialogs around a report (HREP §6.4): one line, who is asked to roll, report settings.
import {
  type PlanInput,
  REPORT_COSTS_MAX,
  REPORT_LABEL_MAX,
  type ReportView,
} from "@shared/strongholds/reports";
import { HOLD_INTENTS } from "@shared/strongholds/schemas";
import { PlusIcon, Trash2Icon } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../components/ui/overlays";
import { Input, Label } from "../../components/ui/primitives";
import { Tip } from "../../components/ui/tip";
import { useCharacters } from "../party-loot/LootLog";
import { keepTyped } from "./detail-logic";
import { ConfirmDialog } from "./dialogs";
import { CHANGED_ELSEWHERE, isDmOnly, sameDraft } from "./logic";
import {
  type CostDraft,
  type LineDraft,
  lineDraft,
  lineErrors,
  linePayload,
  mergePlanDraft,
  newCost,
  ownLine,
  type PlanDraft,
  planDraft,
  planErrors,
  planPayload,
  type ReportLineView,
} from "./report-logic";
import type { HoldParts } from "./StrongholdWindow";
import { useHoldIntent, useLive } from "./send";

const NONE = "__none";

function Field({
  id,
  label,
  testId,
  value,
  onChange,
  error,
  max,
  numeric = false,
  placeholder,
}: {
  id: string;
  label: string;
  testId: string;
  value: string;
  onChange(v: string): void;
  error?: string | false;
  max: number;
  numeric?: boolean;
  placeholder?: string;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <Label htmlFor={id} className="text-xs">
        {label}
      </Label>
      <Input
        id={id}
        data-testid={testId}
        inputMode={numeric ? "numeric" : undefined}
        maxLength={max}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

function Choice({
  id,
  label,
  testId,
  value,
  options,
  none,
  onChange,
}: {
  id: string;
  label: string;
  testId: string;
  value: string | null;
  options: readonly { id: string; label: string }[];
  /** The label of "nobody"; absent = one must be chosen. */
  none?: string;
  onChange(v: string | null): void;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <Label htmlFor={id} className="text-xs">
        {label}
      </Label>
      <Select
        value={value ?? (none ? NONE : "")}
        onValueChange={(v) => onChange(v === NONE ? null : v)}
      >
        <SelectTrigger id={id} data-testid={testId} className="h-9 w-full min-w-0">
          <SelectValue placeholder="Choose…" />
        </SelectTrigger>
        <SelectContent>
          {none && <SelectItem value={NONE}>{none}</SelectItem>}
          {options.map((o) => (
            <SelectItem
              key={o.id}
              value={o.id}
              data-testid={`${testId}-option`}
              data-value={o.label}
            >
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

const Failed = ({ children }: { children: ReactNode }) =>
  children ? (
    <p role="alert" className="text-xs text-destructive">
      {children}
    </p>
  ) : null;

/** FR-HREP-24, -25, -31: a line's label, days and number; a new one is the DM's own. */
export function LineDialog({
  reportId,
  line,
  onClose,
}: {
  reportId: string;
  /** null = a new one. */
  line: ReportLineView | null;
  onClose(): void;
}) {
  const live = useLive();
  const intent = useHoldIntent();
  const uid = useId();
  // The line as it was when this opened: a roll meanwhile doesn't touch what is typed here.
  const [base] = useState(() => lineDraft(line));
  const [first] = useState(line);
  const [draft, setDraft] = useState<LineDraft>(base);
  const [removing, setRemoving] = useState(false);
  const set = (patch: Partial<LineDraft>) => setDraft((d) => ({ ...d, ...patch }));
  const errors = lineErrors(draft, first);
  const dirty = !sameDraft(draft, base);
  const own = line === null || ownLine(line);
  const send = async (name: string, payload: object) => {
    if (await intent.send(name, { reportId, ...payload })) onClose();
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-sm" data-testid="hold-report-line-form" {...keepTyped(dirty)}>
        <DialogTitle>{line ? `Edit ${line.label}` : "Add line"}</DialogTitle>
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void send(HOLD_INTENTS.saveReportLine, { line: linePayload(draft, first) });
          }}
        >
          {!line && (
            <Choice
              id={`${uid}-kind`}
              label="Income or cost"
              testId="hold-report-line-form-kind"
              value={draft.kind}
              options={[
                { id: "income", label: "Income" },
                { id: "cost", label: "Cost" },
              ]}
              onChange={(v) => set({ kind: v === "income" ? "income" : "cost" })}
            />
          )}
          <Field
            id={`${uid}-label`}
            label="Name"
            testId="hold-report-line-form-label"
            value={draft.label}
            max={REPORT_LABEL_MAX}
            error={dirty && errors.label}
            onChange={(label) => set({ label })}
          />
          {!own && (
            <Field
              id={`${uid}-days`}
              label="Days, fewer when it was there for only part of the time"
              testId="hold-report-line-form-days"
              value={draft.days}
              max={4}
              numeric
              error={errors.days}
              onChange={(days) => set({ days })}
            />
          )}
          <Field
            id={`${uid}-typed`}
            label={own ? "Amount (gp)" : "Amount (gp), instead of the sum"}
            testId="hold-report-line-form-typed"
            value={draft.typed}
            max={9}
            numeric
            placeholder={own ? undefined : "The sum"}
            error={dirty && errors.typed}
            onChange={(typed) => set({ typed })}
          />
          <Failed>{intent.error}</Failed>
          {line && (
            <div className="flex flex-wrap gap-1.5">
              {line.roll !== null && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  data-testid="hold-report-line-form-clear"
                  disabled={!live || intent.busy}
                  onClick={() =>
                    void send(HOLD_INTENTS.saveReportLine, { line: { id: line.id, roll: null } })
                  }
                >
                  Clear the roll
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                variant="outline"
                data-testid="hold-report-line-form-remove"
                disabled={!live || intent.busy}
                onClick={() => {
                  intent.setError(null);
                  setRemoving(true);
                }}
              >
                <Trash2Icon className="size-3.5" /> Remove line…
              </Button>
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              data-testid="hold-report-line-form-save"
              disabled={!live || intent.busy || !dirty || Object.keys(errors).length > 0}
            >
              Save
            </Button>
          </DialogFooter>
        </form>
        {line && (
          <ConfirmDialog
            open={removing}
            onOpenChange={setRemoving}
            title={`Remove ${line.label}?`}
            summary={
              own
                ? "It is gone from this report."
                : "It is gone from this report, with its roll. Only a new draft works it out again."
            }
            action="Remove"
            testId="hold-report-line-remove"
            busy={intent.busy}
            error={intent.error}
            onConfirm={() => void send(HOLD_INTENTS.removeReportLine, { lineId: line.id })}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

/** FR-HREP-26. */
export function AskDialog({
  report,
  count,
  onClose,
}: {
  report: ReportView;
  /** Income lines without a number. */
  count: number;
  onClose(): void;
}) {
  const live = useLive();
  const intent = useHoldIntent();
  const uid = useId();
  const chars = useCharacters().filter((c) => c.ownerPlayerId);
  const [who, setWho] = useState(report.rollerId);
  const chosen = chars.find((c) => c.id === who);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-sm" data-testid="hold-report-ask-form">
        <DialogTitle>Ask for rolls</DialogTitle>
        <DialogDescription>
          {count === 1 ? "One income roll" : `${count} income rolls`}. All players see the income
          lines from now on, not the costs or the text.
        </DialogDescription>
        <Choice
          id={`${uid}-who`}
          label="Who rolls"
          testId="hold-report-ask-who"
          value={chosen?.id ?? null}
          options={chars.map((c) => ({ id: c.id, label: c.name }))}
          onChange={setWho}
        />
        <Failed>{intent.error}</Failed>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            data-testid="hold-report-ask-send"
            disabled={!live || intent.busy || !chosen}
            onClick={async () => {
              const sent = { reportId: report.id, characterId: chosen?.id };
              if (await intent.send(HOLD_INTENTS.askRolls, sent)) onClose();
            }}
          >
            {chosen ? `Ask ${chosen.name}` : "Ask"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** FR-HREP-21. */
export function PlanDialog({
  parts,
  plan,
  onClose,
}: {
  parts: HoldParts;
  plan: PlanInput;
  onClose(): void;
}) {
  const live = useLive();
  const intent = useHoldIntent();
  const uid = useId();
  const chars = useCharacters().filter((c) => c.ownerPlayerId);
  const [base] = useState(() => planDraft(plan));
  const [typed, setTyped] = useState<PlanDraft>(base);
  const now = planDraft(plan);
  const draft = mergePlanDraft(base, typed, now);
  const [added, setAdded] = useState(0);
  const set = (patch: Partial<PlanDraft>) => setTyped((d) => ({ ...d, ...patch }));
  const setCost = (key: string, patch: Partial<CostDraft>) =>
    set({ costs: draft.costs.map((c) => (c.key === key ? { ...c, ...patch } : c)) });
  // The costs are saved as one list, so a change here and one elsewhere can't both stay.
  const lost =
    !sameDraft(typed.costs, base.costs) &&
    !sameDraft(now.costs, base.costs) &&
    !sameDraft(now.costs, typed.costs);
  // Someone who left since is nobody: saved as such.
  const steward = parts.hold.staff.find((m) => m.id === draft.stewardId);
  const roller = chars.find((c) => c.id === draft.rollerId);
  const clean = { ...draft, stewardId: steward?.id ?? null, rollerId: roller?.id ?? null };
  const errors = planErrors(clean);
  const dirty = !sameDraft(typed, base);
  const bad = errors.share !== undefined || Object.keys(errors.costs).length > 0;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        className="max-h-[85vh] max-w-md overflow-y-auto"
        data-testid="hold-plan-form"
        {...keepTyped(dirty)}
      >
        <DialogTitle>Report settings</DialogTitle>
        <DialogDescription>
          Every new report starts from these. Reports that are already there don't change.
        </DialogDescription>
        <form
          className="flex flex-col gap-3"
          onSubmit={async (e) => {
            e.preventDefault();
            const sent = { strongholdId: parts.hold.id, plan: planPayload(clean) };
            if (await intent.send(HOLD_INTENTS.savePlan, sent)) onClose();
          }}
        >
          <div className="grid grid-cols-2 gap-2">
            <Choice
              id={`${uid}-steward`}
              label="Steward"
              testId="hold-plan-steward"
              none="Nobody"
              value={clean.stewardId}
              options={parts.hold.staff.map((m) => ({
                id: m.id,
                label: isDmOnly(m) ? `${m.name} (DM only)` : m.name,
              }))}
              onChange={(stewardId) => set({ stewardId })}
            />
            <Field
              id={`${uid}-share`}
              label="Share of the profit, in %"
              testId="hold-plan-share"
              value={draft.share}
              max={3}
              numeric
              error={errors.share}
              onChange={(share) => set({ share })}
            />
          </div>
          <Choice
            id={`${uid}-roller`}
            label="Who rolls the income"
            testId="hold-plan-roller"
            none="Chosen each time"
            value={clean.rollerId}
            options={chars.map((c) => ({ id: c.id, label: c.name }))}
            onChange={(rollerId) => set({ rollerId })}
          />
          <fieldset className="flex flex-col gap-2">
            <legend className="pb-1 text-sm font-medium">Extra costs</legend>
            {draft.costs.map((c, i) => (
              <div key={c.key} className="flex flex-col gap-1" data-testid="hold-plan-cost">
                <div className="grid grid-cols-[1fr_6rem_5.5rem_1.75rem] items-end gap-1.5">
                  <Field
                    id={`${uid}-${c.key}-label`}
                    label="Name"
                    testId="hold-plan-cost-label"
                    value={c.label}
                    max={REPORT_LABEL_MAX}
                    onChange={(label) => setCost(c.key, { label })}
                  />
                  <Field
                    id={`${uid}-${c.key}-amount`}
                    label="Gp or dice"
                    testId="hold-plan-cost-amount"
                    value={c.amount}
                    max={60}
                    onChange={(amount) => setCost(c.key, { amount })}
                  />
                  <Field
                    id={`${uid}-${c.key}-every`}
                    label="Every … days"
                    testId="hold-plan-cost-every"
                    value={c.every}
                    max={4}
                    numeric
                    onChange={(every) => setCost(c.key, { every })}
                  />
                  <Tip content="Remove this cost">
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="size-7"
                      aria-label={`Remove ${c.label || "this cost"}`}
                      data-testid="hold-plan-cost-remove"
                      onClick={() => set({ costs: draft.costs.filter((x) => x.key !== c.key) })}
                    >
                      <Trash2Icon className="size-3.5" />
                    </Button>
                  </Tip>
                </div>
                {errors.costs[i] && <p className="text-xs text-destructive">{errors.costs[i]}</p>}
              </div>
            ))}
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="self-start"
              data-testid="hold-plan-cost-add"
              disabled={draft.costs.length >= REPORT_COSTS_MAX}
              onClick={() => {
                set({ costs: [...draft.costs, newCost(`n${added}`)] });
                setAdded(added + 1);
              }}
            >
              <PlusIcon className="size-3.5" /> Add cost
            </Button>
            {lost && (
              <p className="text-xs text-muted-foreground" data-testid="hold-plan-changed">
                {CHANGED_ELSEWHERE}. Saving keeps the costs as they are here.
              </p>
            )}
          </fieldset>
          <Failed>{intent.error}</Failed>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              data-testid="hold-plan-save"
              disabled={!live || intent.busy || !dirty || bad}
            >
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
