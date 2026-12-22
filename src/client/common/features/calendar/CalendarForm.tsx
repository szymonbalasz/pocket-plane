// The calendar itself (FR-CAL-14 to -16), in the window's place of the month: presets, months,
// weekdays, the year's suffix and a weekday to pin; the first save also sets today's date. Above
// Save, what a change of the months will move, today first. The form keeps the calendar it was
// opened on: its `rev`, and its date as the day whose weekday is picked, so a date moved meanwhile
// shifts nothing; a calendar changed meanwhile asks to open the form again.
import { dateText } from "@shared/calendar/dates";
import { PRESETS } from "@shared/calendar/presets";
import type {
  CalendarEventView,
  CalendarRecord,
  SaveCalendarResult,
} from "@shared/calendar/schemas";
import {
  CAL_INTENTS,
  CALENDAR_FORM_CHANGED,
  MONTH_NAME_MAX,
  MONTHS_MAX,
  SUFFIX_MAX,
  WEEKDAY_NAME_MAX,
  WEEKDAYS_MAX,
} from "@shared/calendar/schemas";
import { ArrowDownIcon, ArrowUpIcon, PlusIcon, XIcon } from "lucide-react";
import { type ReactNode, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "../../components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../components/ui/overlays";
import { Input, Label } from "../../components/ui/primitives";
import { Tip } from "../../components/ui/tip";
import { DateFields } from "./DateControls";
import {
  type CalendarDraft,
  calendarChanged,
  calendarDraftOf,
  draftChoices,
  draftMoves,
  firstDraft,
  type MonthDraft,
  movesHeading,
  readCalendar,
  withPreset,
} from "./logic";
import { useCalIntent, useLive } from "./send";

/** `list` with the item at `i` moved one place. */
function swapped<T>(list: readonly T[], i: number, by: 1 | -1): T[] {
  const out = [...list];
  const [a, b] = [out[i], out[i + by]];
  if (a === undefined || b === undefined) return out;
  out[i] = b;
  out[i + by] = a;
  return out;
}

function RowButton({
  label,
  testId,
  index,
  disabled,
  onClick,
  children,
}: {
  label: string;
  testId: string;
  index: number;
  disabled: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Tip content={label} off={disabled}>
      <Button
        type="button"
        data-testid={testId}
        data-index={index}
        aria-label={label}
        size="icon"
        variant="ghost"
        className="size-7 shrink-0"
        disabled={disabled}
        onClick={onClick}
      >
        {children}
      </Button>
    </Tip>
  );
}

function Moves({
  base,
  draft,
  events,
}: {
  base: CalendarRecord;
  draft: CalendarDraft;
  events: readonly CalendarEventView[];
}) {
  const moves = useMemo(() => draftMoves(base, draft, events), [base, draft, events]);
  if (!moves || (!moves.today && moves.moved.length === 0)) return null;
  const heading = movesHeading(moves);
  return (
    <div
      data-testid="cal-moves"
      data-count={moves.moved.length}
      className="max-h-24 shrink-0 overflow-y-auto rounded-md border px-2 py-1 text-xs"
    >
      {moves.today && (
        <p data-testid="cal-moves-today">
          Today: {moves.today.from} → {moves.today.to}
        </p>
      )}
      {heading && <p>{heading}</p>}
      <ul className="text-muted-foreground">
        {moves.moved.map((m, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: a plain text list, two titles may be alike
          <li key={i} className="[overflow-wrap:anywhere]">
            {m.title}, {m.from} → {m.to}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** What the server says the save moved (it works it out again). */
function savedNote({ moved, today }: SaveCalendarResult): string | null {
  const events = moved.length === 1 ? "1 event" : `${moved.length} events`;
  if (today) return moved.length > 0 ? `Moved today's date and ${events}` : "Moved today's date";
  return moved.length > 0 ? `Moved ${events}` : null;
}

export function CalendarForm({
  base,
  now,
  events,
  ready,
  onDone,
}: {
  /** The calendar the form was opened on; null = the first set-up. */
  base: CalendarRecord | null;
  /** The calendar as it is now. */
  now: CalendarRecord | null;
  events: readonly CalendarEventView[];
  ready: boolean;
  onDone: () => void;
}) {
  const live = useLive();
  const intent = useCalIntent();
  const [d, setD] = useState<CalendarDraft>(() => (base ? calendarDraftOf(base) : firstDraft()));
  const set = (next: (x: CalendarDraft) => CalendarDraft) => {
    setD(next);
    intent.setError(null);
  };
  const setMonth = (i: number, patch: Partial<MonthDraft>) =>
    set((x) => ({ ...x, months: x.months.map((m, j) => (j === i ? { ...m, ...patch } : m)) }));
  const read = readCalendar(d, base);
  const stale = ready && base !== null && now !== null && now.rev !== base.rev && !intent.busy;
  const unchanged = base !== null && !calendarChanged(d, base);
  const off = !live || intent.busy || !ready || stale || unchanged;
  const save = async () => {
    if (off || "error" in read) return;
    const r = await intent.send(CAL_INTENTS.save, read.intent);
    if (!r) return;
    const note = savedNote(r.result as SaveCalendarResult);
    if (note) toast(note);
    onDone();
  };
  const removeWeekday = (i: number) =>
    set((x) => ({
      ...x,
      weekdays: x.weekdays.filter((_, j) => j !== i),
      weekday: Math.max(
        0,
        x.weekday > i ? x.weekday - 1 : Math.min(x.weekday, x.weekdays.length - 2),
      ),
    }));
  const moveWeekday = (i: number, by: 1 | -1) =>
    set((x) => ({
      ...x,
      weekdays: swapped(x.weekdays, i, by),
      weekday: x.weekday === i ? i + by : x.weekday === i + by ? i : x.weekday,
    }));
  const problem = stale ? CALENDAR_FORM_CHANGED : intent.error;
  return (
    <form
      data-testid="cal-form"
      data-first={base === null}
      className="flex min-h-0 flex-1 flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <h3 className="shrink-0 text-sm font-medium">
        {base ? "Edit calendar" : "Set up the calendar"}
      </h3>
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-0.5">
        {/* First: nobody saves a calendar without seeing which day it is. */}
        {d.today && (
          <fieldset className="flex min-w-0 flex-col gap-1">
            <legend className="mb-1 text-xs font-medium">Today's date</legend>
            <DateFields
              months={draftChoices(d)}
              value={d.today}
              onChange={(today) => set((x) => ({ ...x, today }))}
            />
          </fieldset>
        )}
        <Label className="flex flex-col gap-1 text-xs">
          {base ? `${dateText(base, base.today)} is a` : "That day is a"}
          <Select
            value={String(d.weekday)}
            onValueChange={(v) => set((x) => ({ ...x, weekday: Number(v) }))}
          >
            <SelectTrigger
              data-testid="cal-form-weekday"
              data-value={d.weekday}
              className="h-8 w-full min-w-0 [&>span]:truncate"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {d.weekdays.map((w, i) => (
                <SelectItem
                  key={w.key}
                  value={String(i)}
                  data-testid="cal-form-weekday-option"
                  data-value={i}
                >
                  {w.name.trim() || `Weekday ${i + 1}`}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Label>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-medium">Fill in</span>
          {PRESETS.map((p) => (
            <Button
              key={p.key}
              type="button"
              data-testid="cal-preset"
              data-value={p.key}
              size="sm"
              variant="outline"
              className="h-7 px-2 text-xs"
              onClick={() => set((x) => withPreset(x, p))}
            >
              {p.label}
            </Button>
          ))}
        </div>
        <fieldset className="flex min-w-0 flex-col gap-1">
          <legend className="mb-1 text-xs font-medium">Months and their days</legend>
          {d.months.map((m, i) => (
            <div
              key={m.key}
              data-testid="cal-form-month"
              data-index={i}
              className="flex min-w-0 items-center gap-1"
            >
              <Input
                data-testid="cal-form-month-name"
                data-index={i}
                aria-label={`Month ${i + 1}`}
                className="h-7 min-w-0 flex-1 px-2 text-sm"
                maxLength={MONTH_NAME_MAX}
                value={m.name}
                onChange={(e) => setMonth(i, { name: e.target.value })}
              />
              <Input
                data-testid="cal-form-month-days"
                data-index={i}
                aria-label={`Days in month ${i + 1}`}
                inputMode="numeric"
                className="h-7 w-12 shrink-0 px-2 text-sm"
                value={m.days}
                onChange={(e) => setMonth(i, { days: e.target.value })}
              />
              <RowButton
                label="Move up"
                testId="cal-form-month-up"
                index={i}
                disabled={i === 0}
                onClick={() => set((x) => ({ ...x, months: swapped(x.months, i, -1) }))}
              >
                <ArrowUpIcon className="size-3.5" />
              </RowButton>
              <RowButton
                label="Move down"
                testId="cal-form-month-down"
                index={i}
                disabled={i === d.months.length - 1}
                onClick={() => set((x) => ({ ...x, months: swapped(x.months, i, 1) }))}
              >
                <ArrowDownIcon className="size-3.5" />
              </RowButton>
              <RowButton
                label="Remove month"
                testId="cal-form-month-remove"
                index={i}
                disabled={d.months.length === 1}
                onClick={() => set((x) => ({ ...x, months: x.months.filter((_, j) => j !== i) }))}
              >
                <XIcon className="size-3.5" />
              </RowButton>
            </div>
          ))}
          <Button
            type="button"
            data-testid="cal-form-month-add"
            size="sm"
            variant="outline"
            className="h-7 self-start px-2 text-xs"
            disabled={d.months.length >= MONTHS_MAX}
            onClick={() =>
              set((x) => ({
                ...x,
                months: [...x.months, { key: `new-${x.nextKey}`, name: "", days: "30" }],
                nextKey: x.nextKey + 1,
              }))
            }
          >
            <PlusIcon className="size-3.5" /> Month
          </Button>
        </fieldset>
        <fieldset className="flex min-w-0 flex-col gap-1">
          <legend className="mb-1 text-xs font-medium">Weekdays</legend>
          {d.weekdays.map((w, i) => (
            <div key={w.key} className="flex min-w-0 items-center gap-1">
              <Input
                data-testid="cal-form-weekday-name"
                data-index={i}
                aria-label={`Weekday ${i + 1}`}
                className="h-7 min-w-0 flex-1 px-2 text-sm"
                maxLength={WEEKDAY_NAME_MAX}
                value={w.name}
                onChange={(e) =>
                  set((x) => ({
                    ...x,
                    weekdays: x.weekdays.map((v, j) =>
                      j === i ? { ...v, name: e.target.value } : v,
                    ),
                  }))
                }
              />
              <RowButton
                label="Move up"
                testId="cal-form-weekday-up"
                index={i}
                disabled={i === 0}
                onClick={() => moveWeekday(i, -1)}
              >
                <ArrowUpIcon className="size-3.5" />
              </RowButton>
              <RowButton
                label="Move down"
                testId="cal-form-weekday-down"
                index={i}
                disabled={i === d.weekdays.length - 1}
                onClick={() => moveWeekday(i, 1)}
              >
                <ArrowDownIcon className="size-3.5" />
              </RowButton>
              <RowButton
                label="Remove weekday"
                testId="cal-form-weekday-remove"
                index={i}
                disabled={d.weekdays.length === 1}
                onClick={() => removeWeekday(i)}
              >
                <XIcon className="size-3.5" />
              </RowButton>
            </div>
          ))}
          <Button
            type="button"
            data-testid="cal-form-weekday-add"
            size="sm"
            variant="outline"
            className="h-7 self-start px-2 text-xs"
            disabled={d.weekdays.length >= WEEKDAYS_MAX}
            onClick={() =>
              set((x) => ({
                ...x,
                weekdays: [...x.weekdays, { key: `new-${x.nextKey}`, name: "" }],
                nextKey: x.nextKey + 1,
              }))
            }
          >
            <PlusIcon className="size-3.5" /> Weekday
          </Button>
        </fieldset>
        <Label className="flex flex-col gap-1 text-xs">
          After the year (may stay empty)
          <Input
            data-testid="cal-form-suffix"
            className="h-8 w-32 px-2 text-sm"
            maxLength={SUFFIX_MAX}
            value={d.suffix}
            onChange={(e) => set((x) => ({ ...x, suffix: e.target.value }))}
          />
        </Label>
      </div>
      {base && now && !stale && <Moves base={now} draft={d} events={events} />}
      {problem ? (
        <p data-testid="cal-form-error" role="alert" className="text-xs text-destructive">
          {problem}
        </p>
      ) : (
        "error" in read && (
          <p data-testid="cal-form-hint" className="text-xs text-muted-foreground">
            {read.error}
          </p>
        )
      )}
      <div className="flex shrink-0 items-center justify-end gap-1">
        {base && (
          <Button
            type="button"
            data-testid="cal-form-cancel"
            size="sm"
            variant="ghost"
            className="h-8"
            onClick={onDone}
          >
            Cancel
          </Button>
        )}
        <Button
          type="submit"
          data-testid="cal-form-save"
          size="sm"
          className="h-8"
          disabled={off || "error" in read}
        >
          Save
        </Button>
      </div>
    </form>
  );
}
