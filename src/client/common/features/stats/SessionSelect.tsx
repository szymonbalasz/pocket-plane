// The one session picker of Stats (Session, Luck), the dice chart and the Recap window (FR-SESS-20,
// -21): the `session` records players can see, newest first, "Session 38 · 6 Dec". One line at every
// width: a long name is cut with "…". The newest 200, then "Show older".
import type { SessionView } from "@shared/sessions/schemas";
import { sessionLabel } from "@shared/stats/session-ref";
import { type ReactNode, useMemo, useRef, useState } from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../components/ui/overlays";
import { cn } from "../../lib/utils";
import { useSessions } from "../sessions/store";

/** FR-SESS-01: pickers show this many, and as many more with each "Show older". */
export const SESSIONS_SHOWN = 200;
const OLDER = "show-older";

/** Newest first, without the DM's upcoming ones: they have nothing to show. */
export const pickable = (sessions: readonly SessionView[]): SessionView[] =>
  sessions.filter((s) => !s.upcoming);

/** The sessions a picker offers on this client. */
export function usePickableSessions(): SessionView[] {
  const { sessions } = useSessions();
  return useMemo(() => pickable(sessions), [sessions]);
}

const thisYear = () => new Date().getFullYear();

export function SessionSelect({
  testId,
  optionTestId,
  ariaLabel = "Session",
  placeholder = "No session",
  className,
  sessions,
  value,
  label,
  disabled,
  onPick,
  year = thisYear(),
  children,
}: {
  testId: string;
  optionTestId: string;
  ariaLabel?: string;
  placeholder?: string;
  className?: string;
  sessions: readonly SessionView[];
  /** The shown answer's session; "" = none. */
  value: string;
  /** What `value` reads when it is no session in the list (another choice, or records still loading). */
  label?: string;
  disabled: boolean;
  onPick(value: string): void;
  /** This year: a session of another one shows its year (tests pin it). */
  year?: number;
  /** Choices below the sessions (Luck's Campaign). */
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [limit, setLimit] = useState(SESSIONS_SHOWN);
  /** "Show older" is no choice: the list stays open. */
  const stay = useRef(false);
  const shown = sessions.find((s) => s.id === value);
  const text = shown ? sessionLabel(shown, year) : label;
  return (
    <Select
      open={open}
      onOpenChange={(next) => {
        const keep = stay.current && !next;
        stay.current = false;
        if (!keep) setOpen(next);
      }}
      value={text ? value : ""}
      onValueChange={(v) => {
        if (v === OLDER) {
          stay.current = true;
          setLimit((n) => n + SESSIONS_SHOWN);
        } else if (v !== "") onPick(v);
      }}
      disabled={disabled}
    >
      <SelectTrigger
        data-testid={testId}
        className={cn("h-8 min-w-0", className)}
        aria-label={ariaLabel}
        title={text}
      >
        <span className="min-w-0 truncate">
          <SelectValue placeholder={placeholder}>{text}</SelectValue>
        </span>
      </SelectTrigger>
      <SelectContent className="max-w-[min(24rem,calc(100vw-1rem))]">
        {sessions.slice(0, limit).map((s) => (
          <SelectItem
            key={s.id}
            value={s.id}
            className="wrap-anywhere"
            data-testid={optionTestId}
            data-record-id={s.id}
          >
            {sessionLabel(s, year)}
          </SelectItem>
        ))}
        {sessions.length > limit ? (
          <SelectItem value={OLDER} data-testid={`${testId}-older`}>
            Show older
          </SelectItem>
        ) : null}
        {children}
      </SelectContent>
    </Select>
  );
}
