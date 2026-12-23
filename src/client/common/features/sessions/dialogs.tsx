// The DM's session dialogs (SESS §6.3, §7): New session / Set session, Merge into…, Delete… and the
// one that picks a session for a loot entry, a fight, a day or a note. The server decides; a refusal
// shows inline and nothing closes.
import { isNoteTitle, NOTE_TITLE_MAX } from "@shared/linked-notes/titles";
import { dayOf, dayText, isDay } from "@shared/session-timeline/days";
import { suggestedName } from "@shared/sessions/names";
import {
  type DeleteSessionInput,
  type MergeSessionInput,
  type RelinkSessionInput,
  type SaveSessionInput,
  type SaveSessionResult,
  SESSIONS_INTENTS,
  type SessionView,
  type SetSessionRecapInput,
} from "@shared/sessions/schemas";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "../../components/ui/overlays";
import { Input, Label } from "../../components/ui/primitives";
import { useIntent, useLive } from "../linked-notes/intent";
import { dateNotes, deleteNotes, mergeNotes, SET_RECAP_TEXT } from "./dialog-text";
import { SessionPicker } from "./SessionPicker";
import { useSessions } from "./store";

interface DialogProps {
  open: boolean;
  onOpenChange(open: boolean): void;
}

const Refusal = ({ text }: { text: string | null }) =>
  text === null ? null : (
    <p role="alert" className="text-xs text-destructive" data-testid="sess-dialog-error">
      {text}
    </p>
  );

function Lines({ lines }: { lines: readonly string[] }) {
  return (
    <ul className="m-0 flex list-none flex-col gap-1 p-0" data-testid="sess-dialog-says">
      {lines.map((l) => (
        <li key={l}>{l}</li>
      ))}
    </ul>
  );
}

const Buttons = ({
  onCancel,
  children,
}: {
  onCancel(): void;
  /** The confirm button. */
  children: ReactNode;
}) => (
  <DialogFooter>
    <Button type="button" variant="outline" onClick={onCancel}>
      Cancel
    </Button>
    {children}
  </DialogFooter>
);

/** FR-SESS-09, -10: a name and a date. Without `session`: a new one, the suggested name selected. */
export function SessionDialog({
  open,
  onOpenChange,
  session,
  sessions,
  onSaved,
}: DialogProps & {
  session?: SessionView;
  sessions: readonly SessionView[];
  onSaved?(sessionId: string): void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-w-sm"
        data-testid={session ? "sess-set-dialog" : "sess-new-dialog"}
      >
        <DialogTitle>{session ? "Set session" : "New session"}</DialogTitle>
        {/* Mounted per opening: a fresh draft each time. */}
        <SessionForm
          session={session}
          sessions={sessions}
          onDone={(id) => {
            onOpenChange(false);
            if (id !== null) onSaved?.(id);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

function SessionForm({
  session,
  sessions,
  onDone,
}: {
  session: SessionView | undefined;
  sessions: readonly SessionView[];
  onDone(sessionId: string | null): void;
}) {
  const live = useLive();
  const intent = useIntent();
  const [date, setDate] = useState(() => session?.date ?? dayOf(new Date().toISOString()));
  /** Null = not typed in yet: the suggestion, which can follow the date. */
  const [typed, setTyped] = useState<string | null>(session?.name ?? null);
  const name =
    typed ?? suggestedName(sessions, isDay(date) ? date : dayOf(new Date().toISOString()));
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    field.current?.focus();
    field.current?.select();
  }, []);
  const clean = name.trim();
  const same = session !== undefined && clean === session.name && date === session.date;
  const valid = isNoteTitle(clean) && isDay(date) && !same;
  const says = isDay(date)
    ? dateNotes({ sessions, date, session, thisYear: new Date().getFullYear() })
    : [];
  const save = async () => {
    const input: SaveSessionInput = {
      ...(session ? { id: session.id } : {}),
      name: clean,
      date,
    };
    const r = await intent.send<SaveSessionResult>(SESSIONS_INTENTS.save, input);
    if (r) onDone(r.result.sessionId);
  };
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid && live && !intent.busy) void save();
      }}
    >
      <Label className="flex flex-col items-start gap-1">
        Name
        <Input
          ref={field}
          data-testid="sess-name"
          value={name}
          maxLength={NOTE_TITLE_MAX + 20}
          onChange={(e) => {
            setTyped(e.target.value);
            intent.setError(null);
          }}
        />
      </Label>
      {clean !== "" && !isNoteTitle(clean) && (
        <p className="text-xs text-muted-foreground">
          1–{NOTE_TITLE_MAX} characters, no [[, ]], | or line break
        </p>
      )}
      <Label className="flex flex-col items-start gap-1">
        Date
        <Input
          type="date"
          data-testid="sess-date"
          min="2000-01-01"
          max="2099-12-31"
          value={date}
          onChange={(e) => {
            setDate(e.target.value);
            intent.setError(null);
          }}
        />
      </Label>
      {says.length > 0 && (
        <div className="text-xs text-muted-foreground">
          <Lines lines={says} />
        </div>
      )}
      <Refusal text={intent.error} />
      <Buttons onCancel={() => onDone(null)}>
        <Button type="submit" data-testid="sess-save" disabled={!live || intent.busy || !valid}>
          {session ? "Save" : "Create"}
        </Button>
      </Buttons>
    </form>
  );
}

/** FR-SESS-11. Neither side can be upcoming. */
export function MergeDialog({
  open,
  onOpenChange,
  session,
  sessions,
  hasRecap,
  onMerged,
}: DialogProps & {
  session: SessionView;
  sessions: readonly SessionView[];
  hasRecap(s: SessionView): boolean;
  onMerged(intoId: string): void;
}) {
  const live = useLive();
  const intent = useIntent();
  const [pick, setPick] = useState("");
  const { setError } = intent;
  useEffect(() => {
    if (!open) return;
    setPick("");
    setError(null);
  }, [open, setError]);
  const targets = sessions.filter((s) => s.id !== session.id && !s.upcoming);
  const into = targets.find((s) => s.id === pick);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm" data-testid="sess-merge-dialog">
        <DialogTitle>Merge {session.name} into…</DialogTitle>
        <SessionPicker sessions={targets} value={pick} onChange={setPick} />
        {into && (
          <DialogDescription asChild>
            <div>
              <Lines
                lines={mergeNotes({
                  session,
                  into,
                  recap: hasRecap(session),
                  intoRecap: hasRecap(into),
                  thisYear: new Date().getFullYear(),
                })}
              />
            </div>
          </DialogDescription>
        )}
        <Refusal text={intent.error} />
        <Buttons onCancel={() => onOpenChange(false)}>
          <Button
            data-testid="sess-merge-confirm"
            disabled={!live || intent.busy || !into}
            onClick={async () => {
              if (!into) return;
              const input: MergeSessionInput = { id: session.id, intoId: into.id };
              if (await intent.send(SESSIONS_INTENTS.merge, input)) {
                onOpenChange(false);
                onMerged(into.id);
              }
            }}
          >
            Merge
          </Button>
        </Buttons>
      </DialogContent>
    </Dialog>
  );
}

/** FR-SESS-12. */
export function DeleteSessionDialog({
  open,
  onOpenChange,
  session,
  recap,
}: DialogProps & { session: SessionView; recap: boolean }) {
  const live = useLive();
  const intent = useIntent();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent role="alertdialog" className="max-w-sm" data-testid="sess-delete-dialog">
        <DialogTitle>Delete {session.name}?</DialogTitle>
        <DialogDescription asChild>
          <div>
            <Lines lines={deleteNotes({ session, recap, thisYear: new Date().getFullYear() })} />
          </div>
        </DialogDescription>
        <Refusal text={intent.error} />
        <Buttons onCancel={() => onOpenChange(false)}>
          <Button
            variant="destructive"
            data-testid="sess-delete-confirm"
            disabled={!live || intent.busy}
            onClick={async () => {
              const input: DeleteSessionInput = { id: session.id };
              if (await intent.send(SESSIONS_INTENTS.delete, input)) onOpenChange(false);
            }}
          >
            Delete
          </Button>
        </Buttons>
      </DialogContent>
    </Dialog>
  );
}

const BY_DATE = "by-date";

/** What is moved (FR-SESS-13), or the note that becomes a recap (FR-SESS-17). */
export type MoveTarget = { loot: string } | { fight: string } | { day: string } | { note: string };

/**
 * Move to session… / Add to… / Set session of a note. `current`: where the loot was moved by hand
 * (By date undoes that). Nothing tells it of a fight: no option is chosen at first then.
 */
export function MoveDialog({
  open,
  onOpenChange,
  target,
  current = null,
  allowed = () => true,
  onMoved,
}: DialogProps & {
  target: MoveTarget;
  current?: string | null;
  allowed?(s: SessionView): boolean;
  onMoved?(sessionId: string | null): void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm" data-testid="sess-move-dialog">
        <DialogTitle>{moveTitle(target)}</DialogTitle>
        <MoveForm
          target={target}
          current={current}
          allowed={allowed}
          onDone={() => onOpenChange(false)}
          onMoved={onMoved}
        />
      </DialogContent>
    </Dialog>
  );
}

const moveTitle = (t: MoveTarget): string => {
  if ("note" in t) return "Set session";
  if ("day" in t) return `Add ${dayText(t.day, new Date().getFullYear())} to…`;
  return "Move to session…";
};

function MoveForm({
  target,
  current,
  allowed,
  onDone,
  onMoved,
}: {
  target: MoveTarget;
  current: string | null;
  allowed(s: SessionView): boolean;
  onDone(): void;
  onMoved?(sessionId: string | null): void;
}) {
  const live = useLive();
  const intent = useIntent();
  const { sessions } = useSessions();
  const byDate = "loot" in target || "fight" in target;
  const was = "loot" in target ? (current ?? BY_DATE) : "";
  const [pick, setPick] = useState(was);
  const move = async () => {
    const sessionId = pick === BY_DATE ? null : pick;
    let sent: { result: unknown } | undefined;
    if ("note" in target) {
      const input: SetSessionRecapInput = { id: pick, noteId: target.note };
      sent = await intent.send(SESSIONS_INTENTS.setRecap, input);
    } else {
      const input: RelinkSessionInput = { ...target, sessionId };
      sent = await intent.send(SESSIONS_INTENTS.relink, input);
    }
    if (!sent) return;
    onDone();
    onMoved?.(sessionId);
  };
  return (
    <>
      <SessionPicker
        // Nothing can be moved to an upcoming session (SESS §9).
        sessions={sessions.filter((s) => !s.upcoming && allowed(s))}
        value={pick}
        onChange={(v) => {
          setPick(v);
          intent.setError(null);
        }}
        first={byDate ? { value: BY_DATE, label: "By date" } : undefined}
      />
      {"note" in target && <DialogDescription>{SET_RECAP_TEXT}</DialogDescription>}
      <Refusal text={intent.error} />
      <Buttons onCancel={onDone}>
        <Button
          data-testid="sess-move-confirm"
          disabled={!live || intent.busy || pick === "" || pick === was}
          onClick={() => void move()}
        >
          {"note" in target ? "Set session" : "day" in target ? "Add" : "Move"}
        </Button>
      </Buttons>
    </>
  );
}
