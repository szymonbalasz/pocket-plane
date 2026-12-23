// Staff tab (FR-HOLD-27): rows in the DM's order: name, role, wage ("2 gp a day"), "works in ‹facility›",
// notes (muted); DM eye-off on DM-only rows. DM: Add staff, Edit (Dialog: FR-HOLD-05's fields,
// Works in Select), Move up / down, Remove (inline confirm). FR-HREP-02: a name with more to read
// opens the staff card; the editor adds About and the DM-only creature link.
import { ENTITY_TYPE, type EntityRecord } from "@shared/entities/schemas";
import { countOf, hasStaffCard, STAFF_ABOUT_MAX } from "@shared/strongholds/details";
import {
  HOLD_INTENTS,
  HOLD_NAME_MAX,
  STAFF_NOTES_MAX,
  STAFF_ROLE_MAX,
} from "@shared/strongholds/schemas";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  EyeOffIcon,
  PencilIcon,
  PlusIcon,
  Trash2Icon,
} from "lucide-react";
import { useEffect, useId, useState } from "react";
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
import { useRecords } from "../../sync/store";
import type { LookupRow } from "../combat-tracker/lookup";
import { CreatureLookup } from "../combat-tracker/parts";
import { Textarea } from "../party-board/controls";
import { StaffCard } from "./DetailCards";
import {
  blockedLine,
  keepTyped,
  STAFF_FIELDS,
  type StaffDetailDraft,
  staffDetail,
  staffDetailDraft,
  staffDetailErrors,
  staffDetailPayload,
} from "./detail-logic";
import {
  CHANGED_ELSEWHERE,
  headLabel,
  isDmOnly,
  NEW_STAFF,
  STAFF_REMOVED,
  type StaffDraft,
  type StaffView,
  sameDraft,
  staffDraft,
  staffErrors,
  staffPayload,
  wageLine,
} from "./logic";
import type { HoldParts } from "./StrongholdWindow";
import { useHoldIntent, useLive } from "./send";
import { useCard } from "./use-card";
import { useDetailDraft } from "./use-detail-draft";

const NONE = "__none";

/** FR-HREP-02 (DM): an optional custom creature; no creature is ever needed. */
function CreatureField({
  creatureId,
  disabled,
  onChange,
}: {
  creatureId: string | null;
  disabled: boolean;
  onChange(id: string | null): void;
}) {
  const entities = useRecords<EntityRecord>(ENTITY_TYPE);
  const rows: LookupRow[] = entities
    .filter((e) => e.kind === "monster" && e.companionOf === null)
    .map((e) => ({ id: e.id, name: e.name, cr: null, xp: null, badge: "Creature" }));
  const chosen = entities.find((e) => e.id === creatureId);
  return (
    <div className="flex flex-col gap-1">
      <Label className="text-xs">Creature (optional, DM only)</Label>
      {creatureId !== null ? (
        <div className="flex items-center gap-2 text-sm">
          <span data-testid="hold-staff-form-creature" data-record-id={creatureId}>
            {chosen?.name ?? "Unknown creature"}
          </span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7 px-2"
            data-testid="hold-staff-form-creature-remove"
            disabled={disabled}
            onClick={() => onChange(null)}
          >
            Unlink
          </Button>
        </div>
      ) : (
        <CreatureLookup
          rows={rows}
          disabled={disabled}
          testId="hold-staff-form-creature-input"
          placeholder="Link a creature…"
          onPick={onChange}
        />
      )}
    </div>
  );
}

function StaffEditor({
  parts,
  editing,
  open,
  onOpenChange,
}: {
  parts: HoldParts;
  editing: StaffView | null;
  open: boolean;
  onOpenChange(o: boolean): void;
}) {
  const live = useLive();
  const intent = useHoldIntent();
  const uid = useId();
  const base = editing ? staffDraft(editing) : NEW_STAFF;
  const [draft, setDraft] = useState<StaffDraft>(base);
  const { setError } = intent;
  // biome-ignore lint/correctness/useExhaustiveDependencies: only when the dialog (re)opens
  useEffect(() => {
    if (open) {
      setDraft(editing ? staffDraft(editing) : NEW_STAFF);
      setError(null);
    }
  }, [open, editing?.id]);
  const id = editing?.id;
  const detail = useDetailDraft<StaffDetailDraft>({
    open,
    id,
    known: editing === null || parts.details.state === "ready",
    now: staffDetailDraft(id === undefined ? undefined : staffDetail(parts.details, id)),
  });
  const detailErrors = detail.draft ? staffDetailErrors(detail.draft) : {};
  const current = id ? parts.hold.staff.find((m) => m.id === id) : undefined;
  const gone = editing !== null && current === undefined;
  const changed =
    current !== undefined && (!sameDraft(staffDraft(current), base) || detail.changedElsewhere);
  const errors = staffErrors(draft, id);
  const invalid = Object.keys(errors).length > 0 || Object.keys(detailErrors).length > 0;
  const dirty = !sameDraft(draft, base) || detail.dirty;
  const set = <K extends keyof StaffDraft>(k: K, v: StaffDraft[K]) =>
    setDraft((d) => ({ ...d, [k]: v }));
  const f = (n: string) => `${uid}-${n}`;
  const tid = (n: string) => `hold-staff-form-${n}`;
  const save = async () => {
    const r = await intent.send(HOLD_INTENTS.saveStaff, {
      strongholdId: parts.hold.id,
      staff: staffPayload(draft, id),
      ...(detail.draft && detail.dirty ? { detail: staffDetailPayload(detail.draft) } : {}),
    });
    if (r) onOpenChange(false);
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm" data-testid="hold-staff-form" {...keepTyped(dirty)}>
        <DialogTitle>{editing ? `Edit ${editing.name}` : "Add staff"}</DialogTitle>
        {gone && (
          <p role="alert" className="text-sm text-destructive" data-testid="hold-staff-form-gone">
            {STAFF_REMOVED}
          </p>
        )}
        {changed && !gone && <p className="text-xs text-muted-foreground">{CHANGED_ELSEWHERE}</p>}
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <div className="flex max-h-[55vh] flex-col gap-2 overflow-y-auto pr-1">
            {(
              [
                ["name", "Name", HOLD_NAME_MAX],
                ["role", "Role", STAFF_ROLE_MAX],
                ["wage", "Wage (gp a day, each)", 6],
                ["notes", "Notes", STAFF_NOTES_MAX],
              ] as const
            ).map(([k, label, max]) => (
              <div key={k} className="flex flex-col gap-1">
                <Label htmlFor={f(k)} className="text-xs">
                  {label}
                </Label>
                <Input
                  id={f(k)}
                  data-testid={tid(k)}
                  inputMode={k === "wage" ? "numeric" : undefined}
                  maxLength={max}
                  value={draft[k]}
                  onChange={(e) => set(k, e.target.value)}
                />
                {errors[k] && (k !== "name" || draft.name !== "") && (
                  <p className="text-xs text-destructive">{errors[k]}</p>
                )}
              </div>
            ))}
            <div className="flex flex-col gap-1">
              <Label htmlFor={f("count")} className="text-xs">
                How many (for a group, such as guards)
              </Label>
              <Input
                id={f("count")}
                data-testid={tid("count")}
                inputMode="numeric"
                disabled={!detail.draft}
                value={detail.draft?.count ?? ""}
                onChange={(e) => detail.set({ count: e.target.value })}
              />
              {detailErrors.count && (
                <p className="text-xs text-destructive">{detailErrors.count}</p>
              )}
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor={f("works")} className="text-xs">
                Works in
              </Label>
              <Select
                value={draft.facilityId ?? NONE}
                onValueChange={(v) => set("facilityId", v === NONE ? null : v)}
              >
                <SelectTrigger id={f("works")} data-testid={tid("facilityId")} className="h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>Nowhere in particular</SelectItem>
                  {parts.hold.facilities.map((x) => (
                    <SelectItem key={x.id} value={x.id}>
                      {x.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor={f("about")} className="text-xs">
                About
              </Label>
              <Textarea
                id={f("about")}
                data-testid={tid("about")}
                rows={4}
                disabled={!detail.draft}
                value={detail.draft?.about ?? ""}
                maxLength={STAFF_ABOUT_MAX}
                onChange={(e) => detail.set({ about: e.target.value })}
              />
              {detailErrors.about && (
                <p className="text-xs text-destructive">{detailErrors.about}</p>
              )}
              {!detail.draft && (
                <p className="text-xs text-muted-foreground">
                  {parts.details.state === "error" ? (
                    <>
                      Couldn't load this.{" "}
                      <button type="button" className="underline" onClick={parts.details.retry}>
                        Retry
                      </button>
                    </>
                  ) : (
                    "Loading…"
                  )}
                </p>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Switch
                id={f("fights")}
                data-testid={tid("fights")}
                disabled={!detail.draft}
                checked={detail.draft?.fights ?? false}
                onCheckedChange={(fights) => detail.set({ fights })}
              />
              <Label htmlFor={f("fights")} className="text-sm">
                Can fight
              </Label>
            </div>
            <CreatureField
              creatureId={detail.draft?.creatureId ?? null}
              disabled={!detail.draft}
              onChange={(creatureId) => detail.set({ creatureId })}
            />
            <div className="flex items-center gap-2">
              <Switch
                id={f("dm")}
                data-testid={tid("dmOnly")}
                checked={draft.dmOnly}
                onCheckedChange={(v) => set("dmOnly", v)}
              />
              <Label htmlFor={f("dm")} className="text-sm">
                DM only
              </Label>
            </div>
          </div>
          {intent.error && (
            <p
              role="alert"
              className="text-xs text-destructive"
              data-testid="hold-staff-form-error"
            >
              {intent.error}
            </p>
          )}
          {invalid && dirty && (
            <p className="text-xs text-destructive" data-testid="hold-staff-form-blocked">
              {blockedLine({ ...errors, ...detailErrors }, STAFF_FIELDS)}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              data-testid="hold-staff-form-save"
              disabled={!live || intent.busy || gone || invalid || (editing !== null && !dirty)}
            >
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function StaffRow({
  m,
  index,
  count,
  works,
  parts,
  onEdit,
  onOpen,
}: {
  m: StaffView;
  index: number;
  count: number;
  works: string | undefined;
  parts: HoldParts;
  onEdit(m: StaffView): void;
  /** Opens the staff card (FR-HREP-02). */
  onOpen(m: StaffView): void;
}) {
  const live = useLive();
  const intent = useHoldIntent();
  const [confirming, setConfirming] = useState(false);
  const dmOnly = isDmOnly(m);
  const heads = countOf(parts.details.rows, m.id);
  const detail = staffDetail(parts.details, m.id);
  const label = headLabel(m.name, heads);
  const moveTo = (to: number) =>
    void intent.send(HOLD_INTENTS.moveRow, {
      strongholdId: parts.hold.id,
      list: "staff",
      id: m.id,
      index: to,
    });
  const icon = "size-7 shrink-0";
  return (
    <li
      data-testid="hold-staff"
      data-record-id={m.id}
      data-dm-only={String(dmOnly)}
      className="flex min-w-0 items-start gap-1.5 rounded-md border px-2 py-1.5"
    >
      <div className="min-w-0 flex-1 text-sm">
        <div className="flex flex-wrap items-center gap-x-1.5">
          {dmOnly && <EyeOffIcon className="size-3.5 text-muted-foreground" aria-label="DM only" />}
          <span className="font-medium [overflow-wrap:anywhere]" data-testid="hold-staff-name">
            {detail && hasStaffCard(detail) ? (
              <button
                type="button"
                data-testid="hold-staff-open"
                data-record-id={m.id}
                className="text-left underline decoration-dotted underline-offset-2 hover:decoration-solid"
                onClick={() => onOpen(m)}
              >
                {label}
              </button>
            ) : (
              label
            )}
          </span>
          {m.role && <span className="[overflow-wrap:anywhere]">{m.role}</span>}
          {detail?.fights && (
            <span className="text-muted-foreground" data-testid="hold-staff-fights">
              can fight
            </span>
          )}
          {m.wage !== null && <span data-testid="hold-staff-wage">{wageLine(m.wage, heads)}</span>}
        </div>
        {works && <p className="text-xs [overflow-wrap:anywhere]">works in {works}</p>}
        {m.notes && (
          <p className="text-xs [overflow-wrap:anywhere] text-muted-foreground">{m.notes}</p>
        )}
        {intent.error && (
          <p role="alert" className="text-xs text-destructive">
            {intent.error}
          </p>
        )}
      </div>
      {parts.dm &&
        (confirming ? (
          <div className="flex shrink-0 items-center gap-1">
            <Button
              size="sm"
              variant="destructive"
              className="h-7 px-2"
              data-testid="hold-staff-remove-confirm"
              disabled={!live || intent.busy}
              onClick={async () => {
                if (
                  await intent.send(HOLD_INTENTS.removeStaff, {
                    strongholdId: parts.hold.id,
                    staffId: m.id,
                  })
                )
                  setConfirming(false);
              }}
            >
              Remove
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-7 px-2"
              onClick={() => setConfirming(false)}
            >
              Keep
            </Button>
          </div>
        ) : (
          <div className="flex shrink-0 items-center">
            <Tip content={`Move ${m.name} up`} off={!live || index === 0 || intent.busy}>
              <Button
                size="icon"
                variant="ghost"
                className={icon}
                aria-label={`Move ${m.name} up`}
                data-testid="hold-staff-up"
                disabled={!live || index === 0 || intent.busy}
                onClick={() => moveTo(index - 1)}
              >
                <ArrowUpIcon className="size-3.5" />
              </Button>
            </Tip>
            <Tip content={`Move ${m.name} down`} off={!live || index === count - 1 || intent.busy}>
              <Button
                size="icon"
                variant="ghost"
                className={icon}
                aria-label={`Move ${m.name} down`}
                data-testid="hold-staff-down"
                disabled={!live || index === count - 1 || intent.busy}
                onClick={() => moveTo(index + 1)}
              >
                <ArrowDownIcon className="size-3.5" />
              </Button>
            </Tip>
            <Tip content={`Edit ${m.name}`} off={!live}>
              <Button
                size="icon"
                variant="ghost"
                className={icon}
                aria-label={`Edit ${m.name}`}
                data-testid="hold-staff-edit"
                disabled={!live}
                onClick={() => onEdit(m)}
              >
                <PencilIcon className="size-3.5" />
              </Button>
            </Tip>
            <Tip content={`Remove ${m.name}`} off={!live}>
              <Button
                size="icon"
                variant="ghost"
                className={icon}
                aria-label={`Remove ${m.name}`}
                data-testid="hold-staff-remove"
                disabled={!live}
                onClick={() => setConfirming(true)}
              >
                <Trash2Icon className="size-3.5" />
              </Button>
            </Tip>
          </div>
        ))}
    </li>
  );
}

export function StaffTab({ parts }: { parts: HoldParts }) {
  const live = useLive();
  const { staff, facilities } = parts.hold;
  const names = new Map(facilities.map((f) => [f.id, f.name]));
  const [editing, setEditing] = useState<{ m: StaffView | null } | null>(null);
  const cardOf = (id: string) => {
    const d = staffDetail(parts.details, id);
    return d && hasStaffCard(d) ? d : undefined;
  };
  const cards = useCard(
    (id) => staff.some((m) => m.id === id) && cardOf(id) !== undefined,
    parts.details.state === "ready",
  );
  const card = staff.find((m) => m.id === cards.cardId);
  const cardDetail = card && cardOf(card.id);
  const cardWorks = card?.facilityId ? names.get(card.facilityId) : undefined;
  return (
    <div ref={cards.root} className="flex flex-col gap-1.5">
      {card && cardDetail ? (
        <StaffCard
          id={card.id}
          name={headLabel(card.name, cardDetail.count)}
          lines={[
            ...(card.role ? [card.role] : []),
            ...(card.wage === null ? [] : [wageLine(card.wage, cardDetail.count)]),
            ...(cardWorks ? [`works in ${cardWorks}`] : []),
            ...(card.notes ? [card.notes] : []),
          ]}
          detail={cardDetail}
          onBack={cards.close}
          onEdit={parts.dm ? () => setEditing({ m: card }) : undefined}
        />
      ) : staff.length === 0 ? (
        <p className="text-sm text-muted-foreground" data-testid="hold-staff-empty">
          No staff yet
        </p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {staff.map((m, i) => (
            <StaffRow
              key={m.id}
              m={m}
              index={i}
              count={staff.length}
              works={m.facilityId !== null ? names.get(m.facilityId) : undefined}
              parts={parts}
              onEdit={(x) => setEditing({ m: x })}
              onOpen={(x) => cards.open(x.id)}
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
            data-testid="hold-staff-add"
            hidden={cardDetail !== undefined}
            disabled={!live}
            onClick={() => setEditing({ m: null })}
          >
            <PlusIcon className="size-3.5" /> Add staff
          </Button>
          <StaffEditor
            parts={parts}
            editing={editing?.m ?? null}
            open={editing !== null}
            onOpenChange={(o) => {
              if (!o) setEditing(null);
            }}
          />
        </>
      )}
    </div>
  );
}
