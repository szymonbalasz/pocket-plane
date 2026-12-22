// The month grid (FR-CAL-04): ‹ month › and Today, one column per weekday, a kit Button per day.
// Today has the accent border, the picked day the accent fill; a dot marks shared events, a hollow
// one in the hidden colour DM-only ones. Arrow keys move over the days (into the next month at an
// edge), Enter picks. Columns share the width equally, so ten of them fit the narrowest window.
import { type CalendarShape, inYears } from "@shared/calendar/dates";
import type { CalendarEventView } from "@shared/calendar/schemas";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { type KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "../../components/ui/button";
import { Tooltip } from "../../components/ui/overlays";
import { Tip } from "../../components/ui/tip";
import { cn } from "../../lib/utils";
import {
  arrowDay,
  type DayMarks,
  dayLabel,
  lengthOf,
  type MonthRef,
  marksOf,
  monthOf,
  monthView,
  shortWeekday,
  stepMonth,
} from "./logic";

function Dots({ marks }: { marks: DayMarks }) {
  return (
    <span aria-hidden className="absolute inset-x-0 bottom-0.5 flex justify-center gap-0.5">
      {marks.shared > 0 && <span className="size-1.5 rounded-full bg-current" />}
      {marks.dmOnly > 0 && (
        <span className="size-1.5 rounded-full border border-visibility-hidden bg-card" />
      )}
    </span>
  );
}

export function MonthGrid({
  cal,
  today,
  events,
  shown,
  picked,
  onShow,
  onPick,
  onToday,
}: {
  cal: CalendarShape;
  today: number;
  events: readonly CalendarEventView[];
  shown: MonthRef;
  picked: number | null;
  onShow: (m: MonthRef) => void;
  onPick: (day: number) => void;
  onToday: () => void;
}) {
  const view = monthView(cal, shown);
  const inView = (day: number | null): day is number =>
    day !== null && day >= view.first && day < view.first + view.count;
  const { first, count } = view;
  const marks = useMemo(
    () => marksOf(events, { first, count }, lengthOf(cal)),
    [events, first, count, cal],
  );
  // One day is in the tab order: the last one reached with the keys, else the picked day or today.
  const [cursor, setCursor] = useState<number | null>(null);
  const stop = [cursor, picked, today].find(inView) ?? view.first;
  const grid = useRef<HTMLDivElement | null>(null);
  const moving = useRef(false);
  useEffect(() => {
    if (!moving.current || cursor === null) return;
    moving.current = false;
    grid.current?.querySelector<HTMLElement>(`[data-day="${cursor}"]`)?.focus();
  }, [cursor]);
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const from = Number((e.target as HTMLElement).dataset.day);
    if (Number.isNaN(from) || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const to = arrowDay(cal, e.key, from);
    if (to === null) return;
    e.preventDefault();
    moving.current = true;
    setCursor(to);
    if (!inView(to)) onShow(monthOf(cal, to));
  };
  const before = stepMonth(cal, view, -1);
  const after = stepMonth(cal, view, 1);
  const columns = { gridTemplateColumns: `repeat(${cal.weekdays.length}, minmax(0, 1fr))` };
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <div className="flex min-w-0 items-center gap-1">
        <Tip content="Previous month" off={before === null}>
          <Button
            type="button"
            data-testid="cal-month-prev"
            aria-label="Previous month"
            size="icon"
            variant="ghost"
            className="size-7 shrink-0"
            disabled={before === null}
            onClick={() => before && onShow(before)}
          >
            <ChevronLeftIcon className="size-4" />
          </Button>
        </Tip>
        <h3 data-testid="cal-month" className="min-w-0 truncate text-sm font-medium">
          {view.title}
        </h3>
        <Tip content="Next month" off={after === null}>
          <Button
            type="button"
            data-testid="cal-month-next"
            aria-label="Next month"
            size="icon"
            variant="ghost"
            className="size-7 shrink-0"
            disabled={after === null}
            onClick={() => after && onShow(after)}
          >
            <ChevronRightIcon className="size-4" />
          </Button>
        </Tip>
        <Button
          type="button"
          data-testid="cal-today"
          size="sm"
          variant="outline"
          className="ml-auto h-7 shrink-0 px-2 text-xs"
          onClick={onToday}
        >
          Today
        </Button>
      </div>
      <div className="grid min-w-0" style={columns}>
        {cal.weekdays.map((name, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: a column is its place; two may be alike
          <Tooltip key={i} content={name}>
            <span
              data-testid="cal-weekday"
              className="min-w-0 truncate text-center text-xs text-muted-foreground"
            >
              {shortWeekday(name)}
            </span>
          </Tooltip>
        ))}
      </div>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: arrow keys between the day buttons */}
      <div
        ref={grid}
        data-testid="cal-grid"
        className="grid min-w-0"
        style={columns}
        onKeyDown={onKeyDown}
      >
        {Array.from({ length: count }, (_, i) => {
          const day = first + i;
          const m = marks.get(day);
          return (
            <Button
              key={day}
              type="button"
              data-testid="cal-day"
              data-day={day}
              data-events={(m?.shared ?? 0) + (m?.dmOnly ?? 0)}
              aria-label={dayLabel(cal, day, today, m)}
              aria-current={day === today ? "date" : undefined}
              aria-pressed={day === picked}
              tabIndex={day === stop ? 0 : -1}
              size="sm"
              variant="ghost"
              style={i === 0 ? { gridColumnStart: view.blanks + 1 } : undefined}
              className={cn(
                "relative h-7 w-full min-w-0 border border-transparent px-0 pb-1 text-xs font-normal tabular-nums",
                day === today && "border-primary font-semibold",
                day === picked && "bg-accent text-accent-foreground",
              )}
              disabled={!inYears(cal.months, day)}
              onClick={() => {
                setCursor(day);
                onPick(day);
              }}
            >
              {i + 1}
              {m && <Dots marks={m} />}
            </Button>
          );
        })}
      </div>
    </div>
  );
}
