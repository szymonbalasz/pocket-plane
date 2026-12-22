// The event form (FR-CAL-11), in the window's place of the month: title, date, text, Every year,
// Shown to players (off for a new event); Delete asks inline. The date is kept as typed and read
// against the months of now, so months changed meanwhile never put an event on a wrong day.
import type { EventDays } from "@shared/calendar/dates";
import type { CalendarEventView, CalendarRecord } from "@shared/calendar/schemas";
import {
  CAL_INTENTS,
  EVENT_CHANGED,
  EVENT_NOT_FOUND,
  EVENT_TEXT_MAX,
  EVENT_TITLE_MAX,
} from "@shared/calendar/schemas";
import { useId, useState } from "react";
import { Button } from "../../components/ui/button";
import { Checkbox, Switch } from "../../components/ui/controls";
import { Input, Label } from "../../components/ui/primitives";
import { Textarea } from "../party-board/controls";
import { DateFields } from "./DateControls";
import { type EventDraft, eventChanged, monthChoices, readEvent } from "./logic";
import { useCalIntent, useLive } from "./send";

export function EventForm({
  cal,
  draft: initial,
  row,
  ready,
  onDone,
}: {
  cal: CalendarRecord;
  draft: EventDraft;
  /** The stored event of an edit, as it is now. */
  row: CalendarEventView | undefined;
  /** The events are loaded (false while a reload after a reconnect runs). */
  ready: boolean;
  /** Closed: with what was saved, if it was. */
  onDone: (saved?: EventDays) => void;
}) {
  const live = useLive();
  const intent = useCalIntent();
  const uid = useId();
  const [d, setD] = useState(initial);
  const [confirm, setConfirm] = useState(false);
  const set = (patch: Partial<EventDraft>) => {
    setD((x) => ({ ...x, ...patch }));
    intent.setError(null);
  };
  const read = readEvent(cal, d);
  const gone = ready && d.id !== undefined && row === undefined && !intent.busy;
  // Changed in another tab: saving would undo that (a hidden event would be shown again).
  const changed = ready && !intent.busy && eventChanged(cal, d, row);
  const off = !live || intent.busy || !ready || gone || changed;
  const save = async () => {
    if (off || "error" in read) return;
    if (await intent.send(CAL_INTENTS.saveEvent, read.intent)) onDone(read.intent);
  };
  const remove = async () => {
    setConfirm(false);
    if (await intent.send(CAL_INTENTS.deleteEvent, { id: d.id })) onDone();
  };
  const problem = gone ? EVENT_NOT_FOUND : changed ? EVENT_CHANGED : intent.error;
  return (
    <form
      data-testid="cal-event-form"
      data-record-id={d.id ?? ""}
      className="flex min-h-0 flex-1 flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <h3 className="shrink-0 text-sm font-medium">{d.id ? "Edit event" : "New event"}</h3>
      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-0.5">
        <Label className="flex flex-col gap-1 text-xs">
          Title
          <Input
            data-testid="cal-event-title"
            className="h-8 px-2 text-sm"
            maxLength={EVENT_TITLE_MAX}
            value={d.title}
            autoFocus
            onChange={(e) => set({ title: e.target.value })}
          />
        </Label>
        <DateFields
          months={monthChoices(cal.months)}
          value={d.date}
          onChange={(date) => set({ date })}
        />
        <Label className="flex flex-col gap-1 text-xs">
          Text
          <Textarea
            data-testid="cal-event-text-input"
            className="min-h-14 px-2 text-sm"
            maxLength={EVENT_TEXT_MAX}
            value={d.text}
            onChange={(e) => set({ text: e.target.value })}
          />
        </Label>
        <div className="flex items-center gap-2">
          <Checkbox
            id={`${uid}-yearly`}
            data-testid="cal-event-yearly"
            checked={d.yearly}
            onCheckedChange={(v) => set({ yearly: v === true })}
          />
          <Label htmlFor={`${uid}-yearly`} className="text-sm font-normal">
            Every year
          </Label>
        </div>
        <div className="flex items-center gap-2">
          <Switch
            id={`${uid}-shown`}
            data-testid="cal-event-shown"
            checked={d.shown}
            onCheckedChange={(shown) => set({ shown })}
          />
          <Label htmlFor={`${uid}-shown`} className="text-sm font-normal">
            Shown to players
          </Label>
        </div>
      </div>
      {problem ? (
        <p data-testid="cal-event-error" role="alert" className="text-xs text-destructive">
          {problem}
        </p>
      ) : (
        "error" in read && <p className="text-xs text-muted-foreground">{read.error}</p>
      )}
      <div className="flex shrink-0 flex-wrap items-center justify-end gap-1">
        {d.id !== undefined &&
          (confirm ? (
            <Button
              type="button"
              data-testid="cal-event-delete-confirm"
              size="sm"
              variant="destructive"
              className="mr-auto h-8"
              disabled={off}
              onClick={() => void remove()}
            >
              Delete?
            </Button>
          ) : (
            <Button
              type="button"
              data-testid="cal-event-delete"
              size="sm"
              variant="ghost"
              className="mr-auto h-8 text-destructive"
              disabled={off}
              onClick={() => setConfirm(true)}
            >
              Delete
            </Button>
          ))}
        <Button
          type="button"
          data-testid="cal-event-cancel"
          size="sm"
          variant="ghost"
          className="h-8"
          onClick={() => onDone()}
        >
          Cancel
        </Button>
        <Button
          type="submit"
          data-testid="cal-event-save"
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
