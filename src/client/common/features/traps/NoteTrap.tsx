// A DM map note's trap in the note panels (FR-TRAP-13–15), a lazy chunk the DM alone loads: the
// form's Trap fold (the composer's fields: roll, DC, Show DC, mode, eye, outcome; empty = no
// trap), the card's trap row ("Trap: DEX save DC 15 · 2d10 piercing, half · prone") with Spring
// trap, and `springNote` (the pin menu's item). Players never load it and never get a `trap`.

import type { RollMode } from "@shared/dice-roll-log/schemas";
import { MAP_NOTE_TYPE, type MapNoteRecord } from "@shared/map-notes/schemas";
import type { RecordStore } from "@shared/protocol/store";
import { TOKEN_TYPE } from "@shared/scenes-map/schemas";
import { EyeIcon, EyeOffIcon } from "lucide-react";
import { useContext, useState } from "react";
import { Button } from "../../components/ui/button";
import { Checkbox, ToggleGroup, ToggleGroupItem } from "../../components/ui/controls";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "../../components/ui/overlays";
import { Input, Label } from "../../components/ui/primitives";
import { Tip } from "../../components/ui/tip";
import { cn } from "../../lib/utils";
import { SyncContext, useSync } from "../../sync/store";
import { ROLL_CHOICES, targetOptions } from "../dice-extras/request-logic";
import { DICEX_REQUESTS_KIND } from "../dice-extras/window-kind";
import type { TrapDraft } from "../map-notes/logic";
import { useOpenWindow } from "../play-shell/ShellContext";
import {
  outcomeEmpty,
  sameTrap,
  springPrefill,
  type TrapForm,
  trapFormOf,
  trapOfForm,
  trapRowText,
} from "./logic";
import { Fold, OutcomeFields } from "./OutcomeFields";
import { springTrap } from "./store";

const SELECT = "h-7 min-w-0 gap-1 px-1.5 py-0 text-xs [&>span]:truncate";
const MODES: readonly [RollMode, string][] = [
  ["disadvantage", "Dis"],
  ["normal", "Normal"],
  ["advantage", "Adv"],
];

/** The draft's trap state for a form. */
export function trapDraftOf(form: TrapForm, note: MapNoteRecord | undefined): TrapDraft {
  const r = trapOfForm(form);
  const value = "trap" in r ? r.trap : null;
  return {
    form,
    value,
    error: "error" in r ? r.error : null,
    dirty: "trap" in r && !sameTrap(value, note?.trap),
  };
}

/**
 * FR-TRAP-13: the form's Trap fold (DM notes only). Open when the note has a trap; `draft`
 * undefined = untouched (the note's trap shown, nothing sent).
 */
export function TrapFold({
  note,
  draft,
  disabled,
  onChange,
}: {
  note: MapNoteRecord | undefined;
  draft: TrapDraft | undefined;
  disabled: boolean;
  onChange: (d: TrapDraft) => void;
}) {
  const f = draft?.form ?? trapFormOf(note?.trap);
  const [open, setOpen] = useState(note?.trap != null);
  const set = (p: Partial<TrapForm>) => onChange(trapDraftOf({ ...f, ...p }, note));
  const empty = f.dc.trim() === "" && outcomeEmpty(f.outcome);
  const summary = draft ? draft.value : (note?.trap ?? null);
  return (
    <Fold
      title="Trap"
      testId="trap-note"
      open={open}
      onOpenChange={setOpen}
      hint={summary ? trapRowText(summary).replace(/^Trap: /, "") : empty ? "none" : undefined}
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <Select value={f.choice} disabled={disabled} onValueChange={(v) => set({ choice: v })}>
          <SelectTrigger
            data-testid="trap-note-roll"
            data-value={f.choice}
            aria-label="Trap roll"
            className={cn(SELECT, "max-w-36")}
          >
            <SelectValue>{ROLL_CHOICES.find((c) => c.value === f.choice)?.label}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {(["Skills", "Saves", "Checks", "Other"] as const).map((g) => (
              <SelectGroup key={g}>
                <SelectLabel>{g}</SelectLabel>
                {ROLL_CHOICES.filter((c) => c.group === g).map((c) => (
                  <SelectItem
                    key={c.value}
                    value={c.value}
                    data-testid="trap-note-roll-option"
                    data-value={c.value}
                  >
                    {c.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            ))}
          </SelectContent>
        </Select>
        {f.choice === "custom" && (
          <Input
            data-testid="trap-note-expression"
            aria-label="Trap dice"
            placeholder="1d20+2"
            className="h-7 w-24 font-mono text-xs"
            value={f.expression}
            disabled={disabled}
            onChange={(e) => set({ expression: e.target.value })}
          />
        )}
        <Input
          data-testid="trap-note-dc"
          aria-label="Trap DC"
          placeholder="DC"
          inputMode="numeric"
          className="h-7 w-14 text-xs"
          value={f.dc}
          disabled={disabled}
          onChange={(e) => set({ dc: e.target.value })}
        />
        <Label className="flex items-center gap-1 text-xs">
          <Checkbox
            data-testid="trap-note-dc-shown"
            checked={f.dcShown}
            disabled={disabled}
            onCheckedChange={(v) => set({ dcShown: v === true })}
          />
          Show DC
        </Label>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <ToggleGroup
          type="single"
          data-testid="trap-note-mode"
          data-value={f.mode}
          aria-label="Trap mode"
          value={f.mode}
          disabled={disabled}
          onValueChange={(v) => v && set({ mode: v as RollMode })}
        >
          {MODES.map(([m, label]) => (
            <ToggleGroupItem key={m} value={m} aria-label={m} className="h-[26px] px-1.5 text-xs">
              {label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <Tip
          content={
            f.results === "public"
              ? "Everyone sees the results"
              : "Only you and the PC's player see the results"
          }
        >
          <Button
            type="button"
            data-testid="trap-note-results"
            data-state={f.results}
            aria-label={f.results === "public" ? "Results public" : "Results hidden"}
            size="icon"
            variant="ghost"
            disabled={disabled}
            className={cn("size-7", f.results === "hidden" && "text-visibility-hidden")}
            onClick={() => set({ results: f.results === "public" ? "hidden" : "public" })}
          >
            {f.results === "public" ? (
              <EyeIcon className="size-4" />
            ) : (
              <EyeOffIcon className="size-4" />
            )}
          </Button>
        </Tip>
      </div>
      <OutcomeFields
        value={f.outcome}
        disabled={disabled}
        onChange={(outcome) => set({ outcome })}
      />
    </Fold>
  );
}

/**
 * FR-TRAP-15: fill the Requests composer from the note's trap: label = title, PCs with a token on
 * the note's scene ticked (eligible ones). False when the note has no trap.
 */
export function springNote(n: MapNoteRecord, store: RecordStore): boolean {
  if (!n.trap) return false;
  const tokens = Object.values(store.records[TOKEN_TYPE] ?? {}) as {
    sceneId: string;
    definitionId: string;
  }[];
  const eligible = targetOptions(store)
    .filter((o) => o.blocked === null)
    .map((o) => o.id);
  springTrap(springPrefill(n.trap, n.title, n.sceneId, tokens, eligible));
  return true;
}

/** Spring the note and open the Requests window (the pin menu's item). */
export function springAndOpen(
  n: MapNoteRecord,
  store: RecordStore,
  open: ReturnType<typeof useOpenWindow>,
): void {
  if (springNote(n, store)) open(DICEX_REQUESTS_KIND, undefined, { by: "feature" });
}

/** Spring the note (by id, as the store holds it now) and open the Requests window. */
export function useSpring(): (noteId: string) => void {
  const open = useOpenWindow();
  const sync = useContext(SyncContext);
  return (noteId) => {
    const store = sync?.getState().store;
    const n = store?.records[MAP_NOTE_TYPE]?.[noteId] as MapNoteRecord | undefined;
    if (n && store) springAndOpen(n, store, open);
  };
}

/** FR-TRAP-14: the card's trap row and Spring trap (DM; a note with a trap). */
export function TrapCardRow({ n }: { n: MapNoteRecord }) {
  const live = useSync((s) => s.state === "live");
  const spring = useSpring();
  if (!n.trap) return null;
  return (
    <div className="flex items-center gap-2 rounded-md border p-1.5">
      <p data-testid="trap-card-row" className="min-w-0 flex-1 text-xs">
        {trapRowText(n.trap)}
      </p>
      <Button
        type="button"
        variant="outline"
        size="sm"
        data-testid="trap-spring"
        disabled={!live}
        onClick={() => spring(n.id)}
      >
        Spring trap
      </Button>
    </div>
  );
}
