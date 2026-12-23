// Facilities tab (FR-HOLD-25): rows in the DM's order: name + state Badge, the figures line, the
// Income roll button (FR-HOLD-33: the macros' roll path, a plain `dice.roll` as "DM" / "Me"),
// "Order: …", the effect (3 lines, More expands), Replaces / Replaced by, the staff who work there,
// DM eye-off on DM-only rows. DM: Add facility, row menu Edit, Move up / down, Remove… (FR-HOLD-17's
// confirm names the reminders it removes).
import type { ReminderView } from "@shared/reminders/schemas";
import { bonusSources, bonusSum } from "@shared/strongholds/details";
import { HOLD_INTENTS } from "@shared/strongholds/schemas";
import { EllipsisIcon, EyeOffIcon, PlusIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "../../components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../../components/ui/menus";
import { Badge } from "../../components/ui/primitives";
import { Tip } from "../../components/ui/tip";
import { cn } from "../../lib/utils";
import { useSync } from "../../sync/store";
import { toastIntentError } from "../combat-tracker/store";
import { RollButton, useRollControl } from "../dice-roll-log/roll-control";
import { RoomCard } from "./DetailCards";
import { bonusLine, incomeLine, roomDetail } from "./detail-logic";
import { ConfirmDialog } from "./dialogs";
import { FacilityEditor } from "./FacilityEditor";
import {
  type FacilityView,
  facilityReminderCount,
  figuresLine,
  incomeRollIntent,
  isDmOnly,
  type ReminderPrefill,
  reminderPrefill,
  removeFacilityBody,
  replacedBy,
  STATE_LABELS,
  staffByFacility,
} from "./logic";
import type { HoldParts } from "./StrongholdWindow";
import { useHoldIntent, useLive } from "./send";
import { useCard } from "./use-card";

/** The name of a replaced room that opens a card: a button doesn't inherit the struck line. */
const STRUCK_LINK = "[text-decoration-line:underline_line-through]";

const STATE_CLASS: Record<FacilityView["state"], string> = {
  planned: "border-border bg-transparent text-muted-foreground",
  building: "border-transparent bg-caution/15 text-caution-foreground",
  built: "border-transparent bg-positive/15 text-positive-foreground",
  replaced: "border-border bg-transparent text-muted-foreground line-through",
};

/**
 * FR-HOLD-33: "‹Facility› income", category `other`, no actor (rolls as "DM" / "Me"). FR-HREP-04:
 * it rolls only the dice; the label says what they are multiplied by.
 */
export function IncomeButton({
  f,
  times,
}: {
  f: FacilityView & { incomeDice: string };
  times: number;
}) {
  const live = useLive();
  const connection = useSync((s) => s.connection);
  const label = `${f.name} income`;
  const control = useRollControl({
    expressions: [f.incomeDice],
    category: "other",
    label,
    onRoll: (r) => {
      connection
        .sendIntent("dice.roll", incomeRollIntent({ name: f.name, incomeDice: f.incomeDice }, r))
        .catch(toastIntentError);
    },
  });
  return (
    <RollButton
      control={control}
      data-testid="hold-facility-income"
      data-record-id={f.id}
      size="sm"
      variant="outline"
      className="h-6 px-2"
      disabled={!live}
    >
      Income {f.incomeDice}
      {times > 1 && ` × ${times} gp`}
    </RollButton>
  );
}

/** FR-HOLD-25, FR-HREP-04 – -06: the figures, the income, what the room gives others. */
function roomLines(parts: HoldParts, f: FacilityView, names: Map<string, string>): string[] {
  const { details, hold } = parts;
  const d = roomDetail(details, f.id);
  const own = bonusSum(bonusSources(hold.facilities, details.rows, f.id));
  return [
    figuresLine(f),
    // While the details load, the multiplier and the days aren't known.
    f.incomeDice !== null && details.state === "ready" ? incomeLine(f.incomeDice, d, own) : "",
    bonusLine(d, f.state, names, isDmOnly(f)) ?? "",
  ].filter((line) => line !== "");
}

function FacilityRow({
  f,
  index,
  count,
  names,
  replacer,
  staff,
  reminders,
  parts,
  onEdit,
  onOpen,
  onMakeReminder,
}: {
  f: FacilityView;
  index: number;
  count: number;
  names: Map<string, string>;
  replacer: string | undefined;
  staff: string[];
  reminders: readonly ReminderView[];
  parts: HoldParts;
  onEdit(f: FacilityView): void;
  /** Opens the room's card (FR-HREP-01). */
  onOpen(f: FacilityView): void;
  onMakeReminder(p: ReminderPrefill): void;
}) {
  const live = useLive();
  const move = useHoldIntent();
  const remove = useHoldIntent();
  const [removing, setRemoving] = useState(false);
  const detail = roomDetail(parts.details, f.id);
  const figures = roomLines(parts, f, names);
  const replaces = f.replacesId !== null ? names.get(f.replacesId) : undefined;
  const dmOnly = isDmOnly(f);
  const moveTo = (to: number) =>
    void move.send(HOLD_INTENTS.moveRow, {
      strongholdId: parts.hold.id,
      list: "facilities",
      id: f.id,
      index: to,
    });
  return (
    <li
      data-testid="hold-facility"
      data-record-id={f.id}
      data-state={f.state}
      data-dm-only={String(dmOnly)}
      className="flex min-w-0 flex-col rounded-md border px-2 py-1"
    >
      <div className="flex min-w-0 items-start gap-1.5">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
          {dmOnly && (
            <EyeOffIcon
              className="size-3.5 shrink-0 text-muted-foreground"
              aria-label="DM only"
              data-testid="hold-facility-dm-only"
            />
          )}
          <span
            data-testid="hold-facility-name"
            className={`font-medium [overflow-wrap:anywhere] ${f.state === "replaced" ? "line-through" : ""}`}
          >
            {detail ? (
              <button
                type="button"
                data-testid="hold-facility-open"
                data-record-id={f.id}
                className={cn(
                  "text-left underline-offset-2 hover:decoration-solid",
                  f.state === "replaced" ? STRUCK_LINK : "underline decoration-dotted",
                )}
                onClick={() => onOpen(f)}
              >
                {f.name}
              </button>
            ) : (
              f.name
            )}
          </span>
          <Badge className={STATE_CLASS[f.state]} data-testid="hold-facility-state">
            {STATE_LABELS[f.state]}
          </Badge>
        </div>
        {f.incomeDice !== null && (
          <IncomeButton f={{ ...f, incomeDice: f.incomeDice }} times={detail?.incomeTimes ?? 1} />
        )}
        {parts.dm && (
          <DropdownMenu>
            <Tip content={`${f.name} menu`} off={!live}>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="size-6 shrink-0"
                  aria-label={`${f.name} menu`}
                  data-testid="hold-facility-menu"
                  data-record-id={f.id}
                  disabled={!live}
                >
                  <EllipsisIcon className="size-4" />
                </Button>
              </DropdownMenuTrigger>
            </Tip>
            <DropdownMenuContent align="end">
              <DropdownMenuItem data-testid="hold-facility-edit" onSelect={() => onEdit(f)}>
                Edit…
              </DropdownMenuItem>
              <DropdownMenuItem
                data-testid="hold-facility-make-reminder"
                onSelect={() => onMakeReminder(reminderPrefill(parts.hold, f))}
              >
                Make reminder
              </DropdownMenuItem>
              <DropdownMenuItem
                data-testid="hold-facility-up"
                disabled={index === 0 || move.busy}
                onSelect={() => moveTo(index - 1)}
              >
                Move up
              </DropdownMenuItem>
              <DropdownMenuItem
                data-testid="hold-facility-down"
                disabled={index === count - 1 || move.busy}
                onSelect={() => moveTo(index + 1)}
              >
                Move down
              </DropdownMenuItem>
              <DropdownMenuItem
                data-testid="hold-facility-remove"
                variant="destructive"
                onSelect={() => {
                  remove.setError(null);
                  setRemoving(true);
                }}
              >
                Remove…
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      {figures.length > 0 && (
        <p
          className="text-xs [overflow-wrap:anywhere] text-muted-foreground"
          data-testid="hold-facility-figures"
        >
          {figures.join(" · ")}
        </p>
      )}
      {f.order !== "" && (
        <p className="text-xs [overflow-wrap:anywhere]" data-testid="hold-facility-order">
          Order: {f.order}
        </p>
      )}
      {f.effect !== "" && (
        <p
          data-testid="hold-facility-effect"
          className="text-xs [overflow-wrap:anywhere] whitespace-pre-wrap"
        >
          {f.effect}
        </p>
      )}
      {(replaces || replacer) && (
        <p className="text-xs text-muted-foreground" data-testid="hold-facility-replaces">
          {[replaces && `Replaces ${replaces}`, replacer && `Replaced by ${replacer}`]
            .filter(Boolean)
            .join(" · ")}
        </p>
      )}
      {staff.length > 0 && (
        <p
          className="text-xs [overflow-wrap:anywhere] text-muted-foreground"
          data-testid="hold-facility-staff"
        >
          {staff.join(", ")}
        </p>
      )}
      {move.error && (
        <p role="alert" className="text-xs text-destructive">
          {move.error}
        </p>
      )}
      {parts.dm && (
        <ConfirmDialog
          open={removing}
          onOpenChange={setRemoving}
          title={`Remove ${f.name}?`}
          summary={removeFacilityBody(facilityReminderCount(f.id, reminders), staff.length)}
          action="Remove"
          testId="hold-facility-remove"
          busy={remove.busy}
          error={remove.error}
          onConfirm={async () => {
            const r = await remove.send(HOLD_INTENTS.removeFacility, {
              strongholdId: parts.hold.id,
              facilityId: f.id,
            });
            if (r) setRemoving(false);
          }}
        />
      )}
    </li>
  );
}

export function FacilitiesTab({
  parts,
  reminders,
  suggestions,
  onMakeReminder,
}: {
  parts: HoldParts;
  reminders: readonly ReminderView[];
  suggestions: readonly string[];
  /** FR-HOLD-29: opens REM's editor prefilled from this facility. */
  onMakeReminder(p: ReminderPrefill): void;
}) {
  const live = useLive();
  const { facilities, staff } = parts.hold;
  const names = new Map(facilities.map((f) => [f.id, f.name]));
  const replacers = replacedBy(facilities);
  const workers = staffByFacility(staff);
  const [editing, setEditing] = useState<{ facility: FacilityView | null } | null>(null);
  // Removed, hidden from this player, or its details emptied: back to the list by itself.
  const cards = useCard(
    (id) => facilities.some((f) => f.id === id) && roomDetail(parts.details, id) !== undefined,
    parts.details.state === "ready",
  );
  const card = facilities.find((f) => f.id === cards.cardId);
  const cardDetail = card && roomDetail(parts.details, card.id);
  return (
    <div ref={cards.root} className="flex flex-col gap-1.5">
      {card && cardDetail ? (
        <RoomCard
          id={card.id}
          name={card.name}
          badge={<Badge className={STATE_CLASS[card.state]}>{STATE_LABELS[card.state]}</Badge>}
          lines={[
            ...roomLines(parts, card, names),
            ...(card.order === "" ? [] : [`Order: ${card.order}`]),
            ...(workers.has(card.id) ? [`Staff: ${workers.get(card.id)?.join(", ")}`] : []),
          ]}
          effect={card.effect}
          detail={cardDetail}
          onBack={cards.close}
          onEdit={parts.dm ? () => setEditing({ facility: card }) : undefined}
        />
      ) : facilities.length === 0 ? (
        <p className="text-sm text-muted-foreground" data-testid="hold-facilities-empty">
          No facilities yet
        </p>
      ) : (
        <ul className="flex flex-col gap-1">
          {facilities.map((f, i) => (
            <FacilityRow
              key={f.id}
              f={f}
              index={i}
              count={facilities.length}
              names={names}
              replacer={replacers.get(f.id)}
              staff={workers.get(f.id) ?? []}
              reminders={reminders}
              parts={parts}
              onEdit={(facility) => setEditing({ facility })}
              onOpen={(room) => cards.open(room.id)}
              onMakeReminder={onMakeReminder}
            />
          ))}
        </ul>
      )}
      {parts.dm && !(card && cardDetail) && (
        <Button
          size="sm"
          variant="outline"
          className="h-7 self-start"
          data-testid="hold-facility-add"
          disabled={!live}
          onClick={() => setEditing({ facility: null })}
        >
          <PlusIcon className="size-3.5" /> Add facility
        </Button>
      )}
      {parts.dm && (
        <FacilityEditor
          strongholdId={parts.hold.id}
          editing={editing?.facility ?? null}
          current={
            editing?.facility ? facilities.find((f) => f.id === editing.facility?.id) : undefined
          }
          facilities={facilities}
          suggestions={suggestions}
          details={parts.details}
          open={editing !== null}
          onOpenChange={(o) => {
            if (!o) setEditing(null);
          }}
        />
      )}
    </div>
  );
}
