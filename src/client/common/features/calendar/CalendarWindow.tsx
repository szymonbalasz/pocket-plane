// The Calendar window body (CAL §7, FR-CAL-02 to -06), one lazy chunk, both clients. Loads the two
// lazy record types when it opens. Everything it remembers (month, picked day, open form) is
// component state: a close unmounts it, a campaign switch replaces it (the body is keyed by the
// campaign), so no form ever saves into another campaign. The forms are drawn outside the loading
// states: a draft outlives the reload after a reconnect (CAL §11).
import { longDateText, occursOn } from "@shared/calendar/dates";
import {
  CAL_INTENTS,
  CALENDAR_EVENT_TYPE,
  CALENDAR_TYPE,
  type CalendarEventView,
  type CalendarRecord,
} from "@shared/calendar/schemas";
import type { You } from "@shared/protocol/frames";
import { useEffect, useState } from "react";
import { useStore } from "zustand";
import { Button } from "../../components/ui/button";
import { Skeleton } from "../../components/ui/primitives";
import { useLazyRecords, useSync } from "../../sync/store";
import { CalendarForm } from "./CalendarForm";
import { DateControls } from "./DateControls";
import { EventForm } from "./EventForm";
import { AllEvents, ComingUp, PickedDay } from "./EventLists";
import {
  type EventDraft,
  eventDraftOf,
  LOAD_ERROR,
  lengthOf,
  type MonthRef,
  monthOf,
  newEventDraft,
  PLAYER_NOT_SET_UP,
} from "./logic";
import { MonthGrid } from "./MonthGrid";
import { useCalIntent, useLive } from "./send";
import { calendarUi } from "./ui";

type Form =
  /** `from` = the picked day it was opened on: shown again after it. */
  | { kind: "event"; draft: EventDraft; from: number }
  /** `base` null = the first set-up. */
  | { kind: "calendar"; base: CalendarRecord | null };

function MonthPage({
  cal,
  events,
  isDm,
  openForm,
  start,
}: {
  cal: CalendarRecord;
  events: readonly CalendarEventView[];
  isDm: boolean;
  openForm: (f: Form) => void;
  /** The day to show first: the one an event form was opened on, or saved to. */
  start: number | null;
}) {
  const live = useLive();
  const intent = useCalIntent();
  /** null = today's month, whatever today becomes. */
  const [month, setMonth] = useState<MonthRef | null>(start === null ? null : monthOf(cal, start));
  const [picked, setPicked] = useState<number | null>(start);
  const [all, setAll] = useState(false);
  const pick = (day: number) => {
    intent.setError(null);
    setPicked(day);
    setMonth(monthOf(cal, day));
    setAll(false);
  };
  const back = () => {
    intent.setError(null);
    setPicked(null);
  };
  if (all)
    return (
      <AllEvents
        cal={cal}
        today={cal.today}
        events={events}
        onPick={pick}
        onBack={() => setAll(false)}
      />
    );
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-1.5 overflow-y-auto">
      <MonthGrid
        cal={cal}
        today={cal.today}
        events={events}
        shown={month ?? monthOf(cal, cal.today)}
        picked={picked}
        onShow={setMonth}
        onPick={(day) => (day === picked ? back() : pick(day))}
        onToday={() => {
          setMonth(null);
          back();
        }}
      />
      {picked === null ? (
        <ComingUp
          cal={cal}
          today={cal.today}
          events={events}
          isDm={isDm}
          onPick={pick}
          onShowAll={() => setAll(true)}
        />
      ) : (
        <PickedDay
          cal={cal}
          today={cal.today}
          events={events}
          day={picked}
          error={intent.error}
          onBack={back}
          dm={
            isDm
              ? {
                  off: !live || intent.busy,
                  move: (to) => void intent.send(CAL_INTENTS.move, { to, rev: cal.rev }),
                  add: (day) =>
                    openForm({ kind: "event", draft: newEventDraft(cal, day), from: day }),
                  edit: (e) =>
                    openForm({ kind: "event", draft: eventDraftOf(cal, e), from: picked }),
                }
              : undefined
          }
        />
      )}
    </div>
  );
}

function CalendarBody({ campaignId, isDm }: { campaignId: string; isDm: boolean }) {
  const cals = useLazyRecords<CalendarRecord>(CALENDAR_TYPE);
  const loaded = useLazyRecords<CalendarEventView>(CALENDAR_EVENT_TYPE);
  const state =
    cals.state === "error" || loaded.state === "error"
      ? "error"
      : cals.state === "ready" && loaded.state === "ready"
        ? "ready"
        : "loading";
  const row = cals.rows.find((c) => c.id === campaignId);
  // The last calendar seen: what an open form reads while a reload runs.
  const [last, setLast] = useState<CalendarRecord | null>(row ?? null);
  if (row && row !== last) setLast(row);
  const cal = row ?? last;
  const [form, setForm] = useState<Form | null>(null);
  /** Day numbers count in the months of one `rev`. */
  const [start, setStart] = useState<{ day: number; rev: number } | null>(null);
  // The set-up form comes by itself: nothing is set up. It goes when another tab's save arrives.
  const settingUp = form?.kind === "calendar" && form.base === null;
  if (isDm && state === "ready" && !row && !form) setForm({ kind: "calendar", base: null });
  if (state === "ready" && row && settingUp) setForm(null);

  // Settings' "Edit calendar…" (FR-CAL-14).
  const editFor = useStore(calendarUi, (s) => s.editFor);
  useEffect(() => {
    if (editFor === null || state !== "ready") return;
    calendarUi.getState().reset();
    if (editFor !== campaignId || !isDm || !row) return;
    setForm((f) => (f?.kind === "calendar" ? f : { kind: "calendar", base: row }));
  }, [editFor, state, campaignId, isDm, row]);

  const openForm = (f: Form) => {
    setStart(null);
    setForm(f);
  };
  const page = () => {
    if (state === "error")
      return (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-muted-foreground">{LOAD_ERROR}</p>
          <Button
            type="button"
            data-testid="cal-retry"
            size="sm"
            variant="outline"
            className="h-7 self-start"
            onClick={() => {
              if (cals.state === "error") cals.retry();
              if (loaded.state === "error") loaded.retry();
            }}
          >
            Retry
          </Button>
        </div>
      );
    if (state === "loading")
      return (
        <div data-testid="cal-loading" className="flex flex-col gap-2">
          <Skeleton className="h-6 w-2/3" />
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-6 w-full" />
        </div>
      );
    if (!row)
      return (
        <p data-testid="cal-not-set-up" className="text-sm text-muted-foreground">
          {PLAYER_NOT_SET_UP}
        </p>
      );
    return (
      <>
        {isDm && (
          <DateControls cal={row} onEdit={() => openForm({ kind: "calendar", base: row })} />
        )}
        {/* Changed months renumber the days: the month on show starts over (keyed by `rev`). */}
        <MonthPage
          key={row.rev}
          cal={row}
          events={loaded.rows}
          isDm={isDm}
          openForm={openForm}
          start={start?.rev === row.rev ? start.day : null}
        />
      </>
    );
  };
  return (
    <div
      data-testid="cal-window"
      data-state={state}
      aria-busy={state === "loading"}
      className="flex h-full min-h-0 min-w-0 flex-col gap-1.5"
    >
      {cal && (state === "ready" || form) && (
        <h2
          data-testid="cal-date"
          data-day={cal.today}
          className="shrink-0 text-base leading-tight font-semibold [overflow-wrap:anywhere]"
        >
          {longDateText(cal, cal.today)}
        </h2>
      )}
      {form?.kind === "calendar" && (
        <CalendarForm
          base={form.base}
          now={cal}
          events={loaded.rows}
          ready={state === "ready"}
          // The set-up form goes when the calendar arrives (above), not before: no empty page between.
          onDone={() => form.base && setForm(null)}
        />
      )}
      {form?.kind === "event" && cal && (
        <EventForm
          cal={cal}
          draft={form.draft}
          row={loaded.rows.find((e) => e.id === form.draft.id)}
          ready={state === "ready"}
          // Back to the day it was opened on, unless the event is on another one now (a yearly one
          // is still on it, whatever year it began).
          onDone={(saved) => {
            const moved = saved && !occursOn(saved, form.from, lengthOf(cal));
            setStart({ day: moved ? saved.day : form.from, rev: cal.rev });
            setForm(null);
          }}
        />
      )}
      {!form && page()}
    </div>
  );
}

/** FR-CAL-02: one campaign's body, keyed by it: a switch drops the month, the pick and any form. */
export const calendarBody = (you: You) => (
  <CalendarBody key={you.campaignId} campaignId={you.campaignId} isDm={you.role === "dm"} />
);

export default function CalendarWindow() {
  const you = useSync((s) => s.store.you);
  return you && calendarBody(you);
}
