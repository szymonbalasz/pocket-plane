// A recap note's date (FR-TLINE-08, -13, -14): the days still without a recap as one click each,
// then a date field with Save and Clear. Anyone may set it.

import type { NoteRecord } from "@shared/linked-notes/schemas";
import { dayText, isDay } from "@shared/session-timeline/days";
import { useState } from "react";
import { Button } from "../../components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "../../components/ui/menus";
import { Input } from "../../components/ui/primitives";
import { useIntent } from "../linked-notes/intent";

export function DatePopover({
  note,
  label,
  freeDays,
  thisYear,
  live,
}: {
  note: NoteRecord;
  label: string;
  freeDays: readonly string[];
  thisYear: number;
  live: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const intent = useIntent();
  const save = async (playedOn: string | null) => {
    if (await intent.send("notes.setPlayedOn", { noteId: note.id, playedOn })) setOpen(false);
  };
  const off = !live || intent.busy;
  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        if (o) {
          setValue(note.playedOn ?? "");
          intent.setError(null);
        }
        setOpen(o);
      }}
    >
      <PopoverTrigger asChild>
        <Button
          size="sm"
          variant="outline"
          className="h-7"
          data-testid="tline-set-date"
          disabled={!live || note.deletedAt !== null}
        >
          {label}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="flex w-64 flex-col gap-2 p-3" align="end">
        <p className="text-sm font-medium">Played on</p>
        {freeDays.length > 0 && (
          <div className="flex flex-col gap-1">
            <p className="text-xs text-muted-foreground">Sessions without a recap</p>
            <div className="flex flex-wrap gap-1">
              {freeDays.map((day) => (
                <Button
                  key={day}
                  size="sm"
                  variant="outline"
                  className="h-7 px-2 tabular-nums"
                  data-testid="tline-date-day"
                  data-day={day}
                  disabled={off}
                  onClick={() => void save(day)}
                >
                  {dayText(day, thisYear)}
                </Button>
              ))}
            </div>
          </div>
        )}
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (isDay(value) && !off) void save(value);
          }}
        >
          <Input
            type="date"
            aria-label="Date"
            className="h-8"
            data-testid="tline-date-input"
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              intent.setError(null);
            }}
          />
          {intent.error && (
            <p role="alert" className="text-xs text-destructive">
              {intent.error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              data-testid="tline-date-clear"
              disabled={off || note.playedOn === null}
              onClick={() => void save(null)}
            >
              Clear
            </Button>
            <Button
              type="submit"
              size="sm"
              data-testid="tline-date-save"
              disabled={off || !isDay(value) || value === note.playedOn}
            >
              Save
            </Button>
          </div>
        </form>
      </PopoverContent>
    </Popover>
  );
}
