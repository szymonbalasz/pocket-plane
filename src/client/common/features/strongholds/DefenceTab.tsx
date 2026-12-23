// Defence tab (HREP §6.7, FR-HREP-48 – -50), both clients: how many defenders, who of the staff can
// fight, and the DM's list of what defends the stronghold, each with the stats in force: the better
// ones while the improving room is built, before that what it would bring. DM: add, edit, remove.
import {
  DEFENCE_NAME_MAX,
  DEFENCE_NOTES_MAX,
  DEFENCE_STATS_MAX,
  DEFENCES_MAX,
  type DefenceView,
  defenceStats,
} from "@shared/strongholds/defences";
import { countOf, defencesOf, fightsOf } from "@shared/strongholds/details";
import { HOLD_INTENTS } from "@shared/strongholds/schemas";
import { EyeOffIcon, PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { Fragment, useEffect, useId, useState } from "react";
import { Button } from "../../components/ui/button";
import { Switch } from "../../components/ui/controls";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogTitle,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../components/ui/overlays";
import { Input, Label } from "../../components/ui/primitives";
import { Tip } from "../../components/ui/tip";
import { DetailsPending } from "./DetailsPending";
import {
  type DefenceDraft,
  defenceDraft,
  defenceErrors,
  defencePayload,
  keepTyped,
} from "./detail-logic";
import { ConfirmDialog } from "./dialogs";
import { CHANGED_ELSEWHERE, headLabel, isDmOnly, sameDraft } from "./logic";
import type { HoldParts } from "./StrongholdWindow";
import { useHoldIntent, useLive } from "./send";

const NONE = "__none";
const REMOVED = "This defence was removed";

function DefenceEditor({
  parts,
  editing,
  onClose,
}: {
  parts: HoldParts;
  /** null = a new one. */
  editing: DefenceView | null;
  onClose(): void;
}) {
  const live = useLive();
  const intent = useHoldIntent();
  const uid = useId();
  // Mounted per opening: what it opened with stays the base.
  const [base] = useState(() => defenceDraft(editing));
  const [draft, setDraft] = useState<DefenceDraft>(base);
  const set = (patch: Partial<DefenceDraft>) => setDraft((d) => ({ ...d, ...patch }));
  const errors = defenceErrors(draft);
  const dirty = !sameDraft(draft, base);
  const current = editing
    ? defencesOf(parts.details.rows, parts.hold.id).find((d) => d.id === editing.id)
    : undefined;
  const gone = editing !== null && !current;
  const changed = current !== undefined && !sameDraft(defenceDraft(current), base);
  // A replaced room improves nothing any more: only a stored choice of one still shows.
  const rooms = parts.hold.facilities.filter(
    (f) => f.state !== "replaced" || f.id === draft.betterRoom,
  );
  const text = (
    k: "name" | "count" | "stats" | "notes" | "betterStats",
    label: string,
    max: number,
  ) => (
    <div className="flex flex-col gap-1">
      <Label htmlFor={`${uid}-${k}`} className="text-xs">
        {label}
      </Label>
      <Input
        id={`${uid}-${k}`}
        data-testid={`hold-defence-form-${k}`}
        inputMode={k === "count" ? "numeric" : undefined}
        maxLength={max}
        value={draft[k]}
        onChange={(e) => set({ [k]: e.target.value })}
      />
      {errors[k] && (k === "count" || dirty) && (
        <p className="text-xs text-destructive">{errors[k]}</p>
      )}
    </div>
  );
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-sm" data-testid="hold-defence-form" {...keepTyped(dirty)}>
        <DialogTitle>{editing ? `Edit ${editing.name}` : "Add defence"}</DialogTitle>
        {gone && (
          <p role="alert" className="text-sm text-destructive">
            {REMOVED}
          </p>
        )}
        {changed && <p className="text-xs text-muted-foreground">{CHANGED_ELSEWHERE}</p>}
        <form
          className="flex flex-col gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            const r = await intent.send(HOLD_INTENTS.saveDefence, {
              strongholdId: parts.hold.id,
              defence: defencePayload(draft, editing?.id),
            });
            if (r) onClose();
          }}
        >
          {text("name", "Name", DEFENCE_NAME_MAX)}
          {text("count", "How many", 9)}
          {text("stats", "Stats, such as to hit, range and damage", DEFENCE_STATS_MAX)}
          <div className="flex flex-col gap-1">
            <Label htmlFor={`${uid}-room`} className="text-xs">
              Better while this room is built
            </Label>
            <Select
              value={draft.betterRoom ?? NONE}
              onValueChange={(v) => set({ betterRoom: v === NONE ? null : v })}
            >
              <SelectTrigger
                id={`${uid}-room`}
                data-testid="hold-defence-form-room"
                className="h-9 w-full min-w-0"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>No room</SelectItem>
                {rooms.map((f) => (
                  <SelectItem key={f.id} value={f.id}>
                    {f.name}
                    {f.state === "replaced" && " (replaced)"}
                    {isDmOnly(f) && " (DM only)"}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {draft.betterRoom !== null && text("betterStats", "Better stats", DEFENCE_STATS_MAX)}
          {text("notes", "Notes", DEFENCE_NOTES_MAX)}
          <div className="flex items-center gap-2">
            <Switch
              id={`${uid}-dm`}
              data-testid="hold-defence-form-dmOnly"
              checked={draft.dmOnly}
              onCheckedChange={(dmOnly) => set({ dmOnly })}
            />
            <Label htmlFor={`${uid}-dm`} className="text-sm">
              DM only
            </Label>
          </div>
          {intent.error && (
            <p role="alert" className="text-xs text-destructive">
              {intent.error}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              data-testid="hold-defence-form-save"
              disabled={!live || intent.busy || gone || !dirty || Object.keys(errors).length > 0}
            >
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const DmOnly = () => (
  <EyeOffIcon
    className="mr-1 inline size-3.5 shrink-0 text-muted-foreground"
    aria-label="DM only"
    role="img"
  />
);

function DefenceRow({
  d,
  parts,
  onEdit,
  onRemove,
}: {
  d: DefenceView;
  parts: HoldParts;
  onEdit(): void;
  onRemove(): void;
}) {
  const live = useLive();
  const s = defenceStats(d, parts.hold.facilities);
  const improver = parts.hold.facilities.find((f) => f.id === d.better?.facilityId);
  const line = "text-xs [overflow-wrap:anywhere] text-muted-foreground";
  return (
    <li
      data-testid="hold-defence"
      data-record-id={d.id}
      className="flex min-w-0 items-start gap-1.5 rounded-md border px-2 py-1.5"
    >
      <div className="min-w-0 flex-1 text-sm">
        <p className="flex items-center gap-1.5 font-medium [overflow-wrap:anywhere]">
          {"dmOnly" in d && d.dmOnly && <DmOnly />}
          {headLabel(d.name, d.count)}
        </p>
        {s.stats && (
          <p className="[overflow-wrap:anywhere]" data-testid="hold-defence-stats">
            {s.stats}
          </p>
        )}
        {s.improvedBy && (
          <p className={line}>
            Improved by {s.improvedBy}
            {improver && isDmOnly(improver) && " (DM only: players see the stats without it)"}
          </p>
        )}
        {s.would && (
          <p className={line} data-testid="hold-defence-would">
            With {s.would.room}: {s.would.stats}
          </p>
        )}
        {d.notes && <p className={line}>{d.notes}</p>}
      </div>
      {parts.dm && (
        <div className="flex shrink-0 items-center">
          <Tip content={`Edit ${d.name}`} off={!live}>
            <Button
              size="icon"
              variant="ghost"
              className="size-7"
              aria-label={`Edit ${d.name}`}
              data-testid="hold-defence-edit"
              disabled={!live}
              onClick={onEdit}
            >
              <PencilIcon className="size-3.5" />
            </Button>
          </Tip>
          <Tip content={`Remove ${d.name}`} off={!live}>
            <Button
              size="icon"
              variant="ghost"
              className="size-7"
              aria-label={`Remove ${d.name}`}
              data-testid="hold-defence-remove"
              disabled={!live}
              onClick={onRemove}
            >
              <Trash2Icon className="size-3.5" />
            </Button>
          </Tip>
        </div>
      )}
    </li>
  );
}

export function DefenceTab({ parts }: { parts: HoldParts }) {
  const live = useLive();
  const remove = useHoldIntent();
  const { setError } = remove;
  const [editing, setEditing] = useState<{ d: DefenceView | null } | null>(null);
  const [removing, setRemoving] = useState<DefenceView | null>(null);
  useEffect(() => {
    if (removing) setError(null);
  }, [removing, setError]);
  const { hold, details } = parts;
  // Also while it reloads, so an open editor keeps its text; the DM's rows are kept meanwhile.
  const loaded =
    details.state === "ready" || (parts.dm && (details.rows.length > 0 || editing !== null));
  if (!loaded) return <DetailsPending details={details} />;
  const rows = defencesOf(details.rows, hold.id);
  const full = rows.length >= DEFENCES_MAX;
  const heads = (id: string) => countOf(details.rows, id);
  const people = hold.staff.reduce((n, m) => n + heads(m.id), 0);
  const fighters = hold.staff.filter((m) => fightsOf(details.rows, m.id));
  const able = fighters.reduce((n, m) => n + heads(m.id), 0);
  return (
    <div className="flex flex-col gap-3 pb-2 text-sm" data-testid="hold-defence-tab">
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
        {hold.defenders !== undefined && (
          <>
            <dt className="text-muted-foreground">Defenders</dt>
            <dd data-testid="hold-defence-defenders">
              {"defendersDmOnly" in hold && hold.defendersDmOnly && <DmOnly />}
              {hold.defenders === 0 ? "None" : hold.defenders}
            </dd>
          </>
        )}
        <dt className="text-muted-foreground">Staff who can fight</dt>
        <dd data-testid="hold-defence-fighters" data-value={able}>
          {people === 0 ? "No staff yet" : `${able} of ${people}`}
          {fighters.length > 0 && (
            <span className="text-muted-foreground">
              :{" "}
              {fighters.map((m, i) => (
                <Fragment key={m.id}>
                  {i > 0 && ", "}
                  {isDmOnly(m) && <DmOnly />}
                  {headLabel(m.name, heads(m.id))}
                </Fragment>
              ))}
            </span>
          )}
        </dd>
      </dl>
      {rows.length === 0 ? (
        <p className="text-muted-foreground" data-testid="hold-defence-empty">
          No weapons or other defences yet
        </p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {rows.map((d) => (
            <DefenceRow
              key={d.id}
              d={d}
              parts={parts}
              onEdit={() => setEditing({ d })}
              onRemove={() => setRemoving(d)}
            />
          ))}
        </ul>
      )}
      {parts.dm && (
        <>
          <Button
            size="sm"
            variant="outline"
            className="h-7 self-start"
            data-testid="hold-defence-add"
            disabled={!live || full}
            onClick={() => setEditing({ d: null })}
          >
            <PlusIcon className="size-3.5" /> Add defence
          </Button>
          {full && (
            <p className="text-xs text-muted-foreground" data-testid="hold-defence-full">
              That's all {DEFENCES_MAX} kinds there is room for. Remove one to add another.
            </p>
          )}
          {editing && (
            <DefenceEditor
              key={editing.d?.id ?? "new"}
              parts={parts}
              editing={editing.d}
              onClose={() => setEditing(null)}
            />
          )}
          <ConfirmDialog
            open={removing !== null}
            onOpenChange={(o) => !o && setRemoving(null)}
            title={`Remove ${removing?.name ?? ""}?`}
            summary="It leaves the Defence tab. This can't be undone."
            action="Remove"
            testId="hold-defence-remove"
            busy={remove.busy}
            error={remove.error}
            onConfirm={async () => {
              const r = await remove.send(HOLD_INTENTS.removeDefence, {
                strongholdId: hold.id,
                defenceId: removing?.id,
              });
              if (r) setRemoving(null);
            }}
          />
        </>
      )}
    </div>
  );
}
