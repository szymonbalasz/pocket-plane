// The DM's date row (FR-CAL-06): +1 day, +1 week, Set date… (day, month, year; Pass days) and the
// ⋯ menu with Edit calendar…. `DateFields` is the day / month / year part every form shares.
import type { CalendarRecord } from "@shared/calendar/schemas";
import { CAL_INTENTS } from "@shared/calendar/schemas";
import { EllipsisIcon, PencilIcon } from "lucide-react";
import { type FormEvent, useId, useState } from "react";
import { Button } from "../../components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "../../components/ui/controls";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../../components/ui/menus";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../components/ui/overlays";
import { Input, Label } from "../../components/ui/primitives";
import { Tip } from "../../components/ui/tip";
import {
  type DateDraft,
  dateDraftOf,
  type MonthChoice,
  monthChoices,
  readDate,
  readPassDays,
} from "./logic";
import { useCalIntent, useLive } from "./send";

export function DateFields({
  months,
  value,
  onChange,
}: {
  months: readonly MonthChoice[];
  value: DateDraft;
  onChange: (d: DateDraft) => void;
}) {
  return (
    <div className="grid min-w-0 grid-cols-[3.5rem_minmax(0,1fr)_5rem] gap-1.5">
      <Label className="flex min-w-0 flex-col gap-1 text-xs">
        Day
        <Input
          data-testid="cal-date-day"
          inputMode="numeric"
          className="h-8 px-2 text-sm"
          value={value.day}
          onChange={(e) => onChange({ ...value, day: e.target.value })}
        />
      </Label>
      <Label className="flex min-w-0 flex-col gap-1 text-xs">
        Month
        <Select value={value.month} onValueChange={(month) => onChange({ ...value, month })}>
          <SelectTrigger
            data-testid="cal-date-month"
            data-value={value.month}
            className="h-8 w-full min-w-0 [&>span]:truncate"
          >
            <SelectValue placeholder="Pick a month" />
          </SelectTrigger>
          <SelectContent>
            {months.map((m) => (
              <SelectItem
                key={m.key}
                value={m.key}
                data-testid="cal-date-month-option"
                data-value={m.key}
              >
                {m.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Label>
      <Label className="flex min-w-0 flex-col gap-1 text-xs">
        Year
        <Input
          data-testid="cal-date-year"
          className="h-8 px-2 text-sm"
          value={value.year}
          onChange={(e) => onChange({ ...value, year: e.target.value })}
        />
      </Label>
    </div>
  );
}

function SetDate({ cal }: { cal: CalendarRecord }) {
  const live = useLive();
  const intent = useCalIntent();
  const passId = useId();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(() => dateDraftOf(cal.months, cal.today));
  const [pass, setPass] = useState("");
  const off = !live || intent.busy;
  const date = readDate(monthChoices(cal.months), draft);
  const days = readPassDays(pass);
  const send = async (payload: unknown) => {
    if (await intent.send(CAL_INTENTS.move, payload)) setOpen(false);
  };
  const submitDate = (e: FormEvent) => {
    e.preventDefault();
    if (!off && "day" in date) void send({ to: date.day, rev: cal.rev });
  };
  const submitPass = (e: FormEvent) => {
    e.preventDefault();
    if (!off && days !== null) void send({ by: days });
  };
  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        if (o) {
          setDraft(dateDraftOf(cal.months, cal.today));
          setPass("");
          intent.setError(null);
        }
        setOpen(o);
      }}
    >
      <PopoverTrigger asChild>
        <Button
          type="button"
          data-testid="cal-set-date"
          size="sm"
          variant="outline"
          className="h-7 px-2 text-xs"
          disabled={!live}
        >
          Set date…
        </Button>
      </PopoverTrigger>
      <PopoverContent data-testid="cal-set-date-form" align="start" className="w-80 p-3">
        <form className="flex flex-col gap-2" onSubmit={submitDate}>
          <DateFields months={monthChoices(cal.months)} value={draft} onChange={setDraft} />
          <div className="flex items-center justify-between gap-2">
            <p className="min-w-0 text-xs text-muted-foreground">
              {"error" in date ? date.error : ""}
            </p>
            <Button
              type="submit"
              data-testid="cal-set-date-save"
              size="sm"
              className="h-7 shrink-0"
              disabled={off || "error" in date || date.day === cal.today}
            >
              Set date
            </Button>
          </div>
        </form>
        <form className="mt-3 flex flex-col gap-1 border-t pt-3" onSubmit={submitPass}>
          <Label htmlFor={passId} className="text-xs">
            Pass days
          </Label>
          <div className="flex items-center gap-1.5">
            <Input
              id={passId}
              data-testid="cal-pass-days"
              inputMode="numeric"
              placeholder="1 to 9,999"
              className="h-8 min-w-0 flex-1 px-2 text-sm"
              value={pass}
              onChange={(e) => setPass(e.target.value)}
            />
            <Button
              type="submit"
              data-testid="cal-pass"
              size="sm"
              className="h-8"
              disabled={off || days === null}
            >
              Pass
            </Button>
            <Button
              type="button"
              data-testid="cal-go-back"
              size="sm"
              variant="outline"
              className="h-8"
              disabled={off || days === null}
              onClick={() => days !== null && void send({ by: -days })}
            >
              Go back
            </Button>
          </div>
        </form>
        {intent.error && (
          <p
            data-testid="cal-set-date-error"
            role="alert"
            className="mt-2 text-xs text-destructive"
          >
            {intent.error}
          </p>
        )}
      </PopoverContent>
    </Popover>
  );
}

export function DateControls({ cal, onEdit }: { cal: CalendarRecord; onEdit: () => void }) {
  const live = useLive();
  const intent = useCalIntent();
  const off = !live || intent.busy;
  const week = cal.weekdays.length;
  const by = (n: number) => void intent.send(CAL_INTENTS.move, { by: n });
  return (
    <div className="flex shrink-0 flex-col gap-1">
      <div className="flex min-w-0 items-center gap-1">
        <Button
          type="button"
          data-testid="cal-day-on"
          size="sm"
          variant="outline"
          className="h-7 px-2 text-xs"
          disabled={off}
          onClick={() => by(1)}
        >
          +1 day
        </Button>
        <Tip content={week === 1 ? "1 day" : `${week} days`} off={off}>
          <Button
            type="button"
            data-testid="cal-week-on"
            size="sm"
            variant="outline"
            className="h-7 px-2 text-xs"
            disabled={off}
            onClick={() => by(week)}
          >
            +1 week
          </Button>
        </Tip>
        <SetDate cal={cal} />
        <DropdownMenu>
          <Tip content="Calendar menu" off={!live}>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                data-testid="cal-menu"
                aria-label="Calendar menu"
                size="icon"
                variant="ghost"
                className="ml-auto size-7 shrink-0"
                disabled={!live}
              >
                <EllipsisIcon className="size-3.5" />
              </Button>
            </DropdownMenuTrigger>
          </Tip>
          <DropdownMenuContent align="end">
            <DropdownMenuItem data-testid="cal-edit" onSelect={onEdit}>
              <PencilIcon /> Edit calendar…
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {intent.error && (
        <p data-testid="cal-move-error" role="alert" className="text-xs text-destructive">
          {intent.error}
        </p>
      )}
    </div>
  );
}
