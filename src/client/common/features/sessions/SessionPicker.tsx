// The list of sessions a dialog picks from: newest first, the newest 200 with Show older
// (FR-SESS-01), after the caller's own first choice ("By date").
import { dayText } from "@shared/session-timeline/days";
import type { SessionView } from "@shared/sessions/schemas";
import { useId, useState } from "react";
import { Button } from "../../components/ui/button";
import { ScrollArea } from "../../components/ui/scroll-area";
import { RadioGroup, RadioGroupItem } from "../party-board/controls";
import { LIST_STEP } from "../session-timeline/rows";

export function SessionPicker({
  sessions,
  value,
  onChange,
  first,
  disabled = false,
}: {
  sessions: readonly SessionView[];
  value: string;
  onChange(value: string): void;
  first?: { value: string; label: string };
  disabled?: boolean;
}) {
  const prefix = useId();
  const [limit, setLimit] = useState(LIST_STEP);
  const thisYear = new Date().getFullYear();
  // The picked one always shows.
  const shown = sessions.slice(0, Math.max(limit, sessions.findIndex((s) => s.id === value) + 1));
  const option = (id: string, name: string, date?: string) => (
    <label
      key={id}
      htmlFor={`${prefix}-${id}`}
      className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-accent"
    >
      <RadioGroupItem
        id={`${prefix}-${id}`}
        value={id}
        data-testid="sess-pick"
        data-record-id={id}
      />
      <span className="min-w-0 flex-1 truncate">{name}</span>
      {date && <span className="shrink-0 text-muted-foreground tabular-nums">{date}</span>}
    </label>
  );
  if (!first && sessions.length === 0)
    return <p className="text-sm text-muted-foreground">No session to pick</p>;
  return (
    <ScrollArea className="max-h-64 rounded-md border [&>[data-slot=scroll-area-viewport]]:max-h-64">
      <RadioGroup
        aria-label="Session"
        className="gap-0 p-1"
        value={value}
        onValueChange={onChange}
        disabled={disabled}
      >
        {first && option(first.value, first.label)}
        {shown.map((s) => option(s.id, s.name, dayText(s.date, thisYear)))}
      </RadioGroup>
      {sessions.length > shown.length && (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="w-full"
          data-testid="sess-pick-older"
          onClick={() => setLimit((n) => n + LIST_STEP)}
        >
          Show older
        </Button>
      )}
    </ScrollArea>
  );
}
