// The Calendar's lists: Coming up (FR-CAL-05), Show all (drawn as you scroll) and a picked day
// (FR-CAL-04). DM-only events in muted text with the eye-off marker, which says it.
import type { CalendarShape } from "@shared/calendar/dates";
import { distanceText, longDateText } from "@shared/calendar/dates";
import type { CalendarEventView } from "@shared/calendar/schemas";
import { EyeOffIcon, PencilIcon, PlusIcon, XIcon } from "lucide-react";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Button } from "../../components/ui/button";
import { Badge } from "../../components/ui/primitives";
import { Tip } from "../../components/ui/tip";
import { cn } from "../../lib/utils";
import {
  allEvents,
  comingUp,
  type EventOnDay,
  eventsOn,
  lengthOf,
  NOTHING_COMING,
  rowDateText,
  rowsInView,
} from "./logic";

interface ListProps {
  cal: CalendarShape;
  today: number;
  events: readonly CalendarEventView[];
}

const HEADING = "text-xs font-medium text-muted-foreground";
/** A list row's height, px (`h-7`): Show all places its rows by it. */
const ROW = 28;

/** A row's title; one too long for the row shows whole in a Tooltip (FR-SHELL-30). */
function RowTitle({ title }: { title: string }) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const [cut, setCut] = useState(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: measured again for a new title, and attached again once the Tooltip wraps or unwraps it
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setCut(el.scrollWidth > el.clientWidth);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [title, cut]);
  const text = (
    <span ref={ref} data-testid="cal-event-row-title" data-cut={cut} className="min-w-0 truncate">
      {title}
    </span>
  );
  return cut ? <Tip content={title}>{text}</Tip> : text;
}

function EventRow({
  cal,
  today,
  row,
  onPick,
}: {
  cal: CalendarShape;
  today: number;
  row: EventOnDay;
  onPick: (day: number) => void;
}) {
  const { event, day } = row;
  return (
    <Button
      type="button"
      data-testid="cal-event"
      data-record-id={event.id}
      data-day={day}
      size="sm"
      variant="ghost"
      className="h-7 w-full min-w-0 justify-start gap-2 px-1 text-sm font-normal"
      onClick={() => onPick(day)}
    >
      <span className="max-w-[45%] shrink-0 truncate text-xs text-muted-foreground tabular-nums">
        {rowDateText(cal, day, today)}
      </span>
      <span
        className={cn(
          "flex min-w-0 flex-1 items-center gap-1 text-left",
          event.dmOnly && "text-muted-foreground",
        )}
      >
        {event.dmOnly && <EyeOffIcon aria-label="DM only" className="size-3.5 shrink-0" />}
        <RowTitle title={event.title} />
      </span>
      <span
        data-testid="cal-event-distance"
        className="shrink-0 text-xs text-muted-foreground tabular-nums"
      >
        {distanceText(day, today)}
      </span>
    </Button>
  );
}

function ListHeading({
  title,
  action,
  onAction,
}: {
  title: string;
  action: string;
  onAction: () => void;
}) {
  return (
    <div className="flex shrink-0 items-center justify-between gap-2">
      <h3 className={HEADING}>{title}</h3>
      <Button
        type="button"
        data-testid="cal-show-all"
        size="sm"
        variant="ghost"
        className="h-7 px-2 text-xs"
        onClick={onAction}
      >
        {action}
      </Button>
    </div>
  );
}

export function ComingUp({
  cal,
  today,
  events,
  isDm,
  onPick,
  onShowAll,
}: ListProps & { isDm: boolean; onPick: (day: number) => void; onShowAll: () => void }) {
  const rows = useMemo(() => comingUp(events, today, lengthOf(cal)), [events, today, cal]);
  return (
    <section data-testid="cal-coming" aria-label="Coming up" className="flex min-w-0 flex-col">
      <ListHeading title="Coming up" action="Show all" onAction={onShowAll} />
      {rows.length === 0 && (
        <p data-testid="cal-empty" className="px-1 text-sm text-muted-foreground">
          {NOTHING_COMING}
        </p>
      )}
      {rows.length === 0 && isDm && (
        <p className="px-1 text-xs text-muted-foreground">Pick a day to add an event.</p>
      )}
      {rows.map((row) => (
        <EventRow key={row.event.id} cal={cal} today={today} row={row} onPick={onPick} />
      ))}
    </section>
  );
}

/** FR-CAL-05 Show all: every event the viewer has, opened at the first coming one. */
export function AllEvents({
  cal,
  today,
  events,
  onPick,
  onBack,
}: ListProps & { onPick: (day: number) => void; onBack: () => void }) {
  const { rows, firstComing } = useMemo(
    () => allEvents(events, today, lengthOf(cal)),
    [events, today, cal],
  );
  const scroller = useRef<HTMLDivElement | null>(null);
  const [at, setAt] = useState({ top: firstComing * ROW, height: 600 });
  const measure = (el: HTMLElement) => setAt({ top: el.scrollTop, height: el.clientHeight });
  // biome-ignore lint/correctness/useExhaustiveDependencies: placed once, when the list opens
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    el.scrollTop = firstComing * ROW;
    measure(el);
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => measure(el));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const { from, to } = rowsInView(at.top, at.height, ROW, rows.length);
  return (
    <section aria-label="All events" className="flex min-h-0 min-w-0 flex-1 flex-col">
      <ListHeading title="All events" action="Back" onAction={onBack} />
      <div
        ref={scroller}
        data-testid="cal-all"
        data-count={rows.length}
        className="min-h-0 flex-1 overflow-y-auto"
        onScroll={(e) => measure(e.currentTarget)}
      >
        {rows.length === 0 && <p className="px-1 text-sm text-muted-foreground">No events yet</p>}
        <div style={{ paddingTop: from * ROW, paddingBottom: (rows.length - to) * ROW }}>
          {rows.slice(from, to).map((row) => (
            <EventRow key={row.event.id} cal={cal} today={today} row={row} onPick={onPick} />
          ))}
        </div>
      </div>
    </section>
  );
}

/** A picked day: its date, how far away, its events; the DM moves the date there and adds. */
export function PickedDay({
  cal,
  today,
  events,
  day,
  dm,
  error,
  onBack,
}: ListProps & {
  day: number;
  /** The DM's actions; absent for a player. `off` = not live, or one is on its way. */
  dm?: {
    off: boolean;
    move: (day: number) => void;
    add: (day: number) => void;
    edit: (e: CalendarEventView) => void;
  };
  error: string | null;
  onBack: () => void;
}) {
  const rows = useMemo(() => eventsOn(events, day, lengthOf(cal)), [events, day, cal]);
  return (
    <section
      data-testid="cal-picked"
      data-day={day}
      aria-label="Picked day"
      className="flex min-w-0 flex-col gap-1"
    >
      <div className="flex min-w-0 items-start justify-between gap-2">
        <h3 className="min-w-0 pt-1 text-sm font-medium [overflow-wrap:anywhere]">
          {longDateText(cal, day)}{" "}
          <span
            data-testid="cal-picked-distance"
            className="text-xs font-normal text-muted-foreground"
          >
            {distanceText(day, today)}
          </span>
        </h3>
        <Tip content="Back to Coming up">
          <Button
            type="button"
            data-testid="cal-picked-close"
            aria-label="Back to Coming up"
            size="icon"
            variant="ghost"
            className="size-7 shrink-0"
            onClick={onBack}
          >
            <XIcon className="size-3.5" />
          </Button>
        </Tip>
      </div>
      {dm && (
        <div className="flex flex-wrap items-center gap-1">
          <Button
            type="button"
            data-testid="cal-event-add"
            size="sm"
            variant="outline"
            className="h-7 px-2 text-xs"
            disabled={dm.off}
            onClick={() => dm.add(day)}
          >
            <PlusIcon className="size-3.5" /> Event
          </Button>
          {day !== today && (
            <Button
              type="button"
              data-testid="cal-move-here"
              size="sm"
              variant="outline"
              className="h-7 px-2 text-xs"
              disabled={dm.off}
              onClick={() => dm.move(day)}
            >
              {day > today ? "Move to this day" : "Go back to this day"}
            </Button>
          )}
        </div>
      )}
      {error && (
        <p data-testid="cal-picked-error" role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
      {rows.length === 0 && <p className="text-sm text-muted-foreground">No events on this day</p>}
      {rows.map(({ event }) => (
        <article
          key={event.id}
          data-testid="cal-event"
          data-record-id={event.id}
          className="flex min-w-0 items-start gap-1 rounded-md border px-2 py-1"
        >
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              <span
                className={cn(
                  "min-w-0 text-sm [overflow-wrap:anywhere]",
                  event.dmOnly && "text-muted-foreground",
                )}
              >
                {event.title}
              </span>
              {event.dmOnly && (
                <Badge
                  variant="outline"
                  className="shrink-0 gap-1 text-[10px] text-muted-foreground"
                >
                  <EyeOffIcon className="size-3" aria-hidden /> DM only
                </Badge>
              )}
              {event.yearly && (
                <Badge variant="outline" className="shrink-0 text-[10px] text-muted-foreground">
                  Every year
                </Badge>
              )}
            </div>
            {event.text !== "" && (
              <p
                data-testid="cal-event-text"
                className="text-xs whitespace-pre-wrap text-muted-foreground [overflow-wrap:anywhere]"
              >
                {event.text}
              </p>
            )}
          </div>
          {dm && (
            <Tip content="Edit event" off={dm.off}>
              <Button
                type="button"
                data-testid="cal-event-edit"
                data-record-id={event.id}
                aria-label={`Edit ${event.title}`}
                size="icon"
                variant="ghost"
                className="size-7 shrink-0"
                disabled={dm.off}
                onClick={() => dm.edit(event)}
              >
                <PencilIcon className="size-3.5" />
              </Button>
            </Tip>
          )}
        </article>
      ))}
    </section>
  );
}
