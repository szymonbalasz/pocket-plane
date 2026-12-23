// Build… and Upgrade… (HREP §6.2, FR-HREP-08 – -10; DM): Upgrade lists the planned rooms that
// replace this one, and New room…; then one form: cost, days, requirements, staffing, where the gold
// comes from. The server checks all of it again. Finish now (FR-HREP-11) asks once.
import {
  coinsOf,
  PARTY_POT_TYPE,
  type PartyPotRecord,
  STORES_COIN_TYPE,
  type StoresCoinRecord,
} from "@shared/party-loot/schemas";
import {
  type PaySource,
  payProblem,
  replacedRoom,
  startProblem,
} from "@shared/strongholds/building";
import {
  COST_MAX,
  type Facility,
  HOLD_INTENTS,
  type StrongholdRecord,
} from "@shared/strongholds/schemas";
import { PlusIcon } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../components/ui/overlays";
import { Input, Label } from "../../components/ui/primitives";
import { useRecords } from "../../sync/store";
import { keepTyped, roomDetail } from "./detail-logic";
import { ConfirmDialog } from "./dialogs";
import { belowZero, figuresLine, finishBody, payAmount, secretSuccessor, signed } from "./logic";
import type { HoldParts } from "./StrongholdWindow";
import { useHoldIntent, useLive } from "./send";

/** A planned room to build, or a built one to choose an upgrade for. */
export type BuildTarget = { build: string } | { upgrade: string };

const PAID = "paid";
const FROM_LABELS: Record<PaySource, string> = { stores: "the Stores", party: "the party pot" };

/** The gold there now; coins of other kinds aren't changed into gold. */
function useGold(strongholdId: string): Record<PaySource, number> {
  const stores = useRecords<StoresCoinRecord>(STORES_COIN_TYPE);
  const pots = useRecords<PartyPotRecord>(PARTY_POT_TYPE);
  const coin = stores.find((r) => r.strongholdId === strongholdId);
  return { stores: coin ? coinsOf(coin).gp : 0, party: pots[0]?.gp ?? 0 };
}

function BuildForm({
  parts,
  f,
  onDone,
}: {
  parts: HoldParts;
  f: Facility;
  /** Started, or cancelled. */
  onDone(): void;
}) {
  const live = useLive();
  const intent = useHoldIntent();
  const uid = useId();
  const hold = parts.hold as StrongholdRecord;
  const gold = useGold(hold.id);
  const [from, setFrom] = useState<PaySource | typeof PAID>(PAID);
  // Until an amount is typed it follows the cost, also when that changes meanwhile.
  const [typed, setTyped] = useState<string | null>(null);
  const gp = typed ?? (f.cost === null ? "" : String(f.cost));
  const detail = roomDetail(parts.details, f.id);
  const old = replacedRoom(hold.facilities, f);
  const problem = startProblem(hold.facilities, f);
  const blocked = (["party", "stores"] as const).map((s) => payProblem(hold, f, s)).find(Boolean);
  const sources = (["stores", "party"] as const).filter((s) => payProblem(hold, f, s) === null);
  // The room or stronghold may turn DM only while the dialog is open.
  const source = from !== PAID && sources.includes(from) ? from : PAID;
  const amount = payAmount(gp);
  const secret = secretSuccessor(hold, f);
  const start = async () => {
    const r = await intent.send(HOLD_INTENTS.startWork, {
      strongholdId: hold.id,
      facilityId: f.id,
      ...(source === PAID ? {} : { pay: { from: source, gp: amount } }),
    });
    if (r) onDone();
  };
  return (
    <form
      className="flex flex-col gap-2 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        void start();
      }}
    >
      <DialogDescription data-testid="hold-build-lines">
        {[figuresLine(f), old?.state === "built" && `${old.name} keeps working until it is done`]
          .filter(Boolean)
          .join(" · ")}
      </DialogDescription>
      {detail?.requirements && (
        <p className="[overflow-wrap:anywhere] whitespace-pre-wrap" data-testid="hold-build-needs">
          <span className="font-medium">Requirements:</span> {detail.requirements}
        </p>
      )}
      {detail?.staffing && (
        <p
          className="[overflow-wrap:anywhere] whitespace-pre-wrap"
          data-testid="hold-build-staffing"
        >
          <span className="font-medium">Staffing:</span> {detail.staffing}
        </p>
      )}
      <div className="grid grid-cols-2 gap-2">
        <div className="flex min-w-0 flex-col gap-1">
          <Label htmlFor={`${uid}-from`} className="text-xs">
            Paid from
          </Label>
          <Select value={source} onValueChange={(v) => setFrom(v as typeof from)}>
            <SelectTrigger
              id={`${uid}-from`}
              data-testid="hold-build-from"
              className="h-9 w-full min-w-0"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={PAID} data-testid="hold-build-from-option" data-value={PAID}>
                Already paid
              </SelectItem>
              {sources.map((s) => (
                <SelectItem key={s} value={s} data-testid="hold-build-from-option" data-value={s}>
                  {s === "stores" ? "The Stores" : "Party pot"} ({signed(gold[s])} gp)
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {source !== PAID && (
          <div className="flex min-w-0 flex-col gap-1">
            <Label htmlFor={`${uid}-gp`} className="text-xs">
              Amount (gp)
            </Label>
            <Input
              id={`${uid}-gp`}
              data-testid="hold-build-gp"
              inputMode="numeric"
              value={gp}
              onChange={(e) => setTyped(e.target.value)}
            />
          </div>
        )}
      </div>
      {source !== PAID && amount === null && (
        <p className="text-xs text-destructive">A whole number, 1 to {COST_MAX}</p>
      )}
      {source !== PAID && amount !== null && belowZero(gold[source], amount) !== null && (
        <p className="text-xs text-caution-foreground" data-testid="hold-build-below">
          Leaves {FROM_LABELS[source]} at {belowZero(gold[source], amount)} gp. You can still start.
        </p>
      )}
      {blocked && (
        <p className="text-xs text-muted-foreground" data-testid="hold-build-hidden">
          {blocked}
        </p>
      )}
      {secret && (
        <p className="text-xs text-muted-foreground" data-testid="hold-build-secret">
          {secret}
        </p>
      )}
      {(problem ?? intent.error) && (
        <p role="alert" className="text-xs text-destructive" data-testid="hold-build-error">
          {problem ?? intent.error}
        </p>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button
          type="submit"
          data-testid="hold-build-start"
          disabled={
            !live || intent.busy || problem !== null || (source !== PAID && amount === null)
          }
        >
          {f.buildDays === 0 ? "Build now" : "Start building"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function UpgradeList({
  parts,
  old,
  onPick,
  onNew,
}: {
  parts: HoldParts;
  old: Facility;
  onPick(id: string): void;
  onNew(): void;
}) {
  const live = useLive();
  const rooms = (parts.hold as StrongholdRecord).facilities.filter((r) => r.replacesId === old.id);
  const planned = rooms.filter((r) => r.state === "planned");
  const working = rooms.find((r) => r.state === "building");
  return (
    <div className="flex flex-col gap-2 text-sm">
      <DialogDescription>
        {working
          ? `${working.name} is being built in its place.`
          : planned.length > 0
            ? "Choose the room that takes its place."
            : "No room is planned to take its place yet."}
      </DialogDescription>
      {!working &&
        planned.map((r) => (
          <Button
            key={r.id}
            variant="outline"
            className="h-auto min-w-0 flex-col items-start gap-0 py-1.5 text-left whitespace-normal"
            data-testid="hold-build-pick"
            data-record-id={r.id}
            onClick={() => onPick(r.id)}
          >
            <span className="font-medium [overflow-wrap:anywhere]">{r.name}</span>
            <span className="text-xs text-muted-foreground">{figuresLine(r)}</span>
          </Button>
        ))}
      {!working && (
        <Button
          variant="outline"
          className="self-start"
          data-testid="hold-build-new"
          disabled={!live}
          onClick={onNew}
        >
          <PlusIcon className="size-3.5" /> New room…
        </Button>
      )}
    </div>
  );
}

export function BuildDialog({
  parts,
  target,
  onTarget,
  onNew,
}: {
  parts: HoldParts;
  target: BuildTarget | null;
  onTarget(t: BuildTarget | null): void;
  /** New room… that replaces `oldId`. */
  onNew(oldId: string): void;
}) {
  const rooms = (parts.hold as StrongholdRecord).facilities;
  const f = target && "build" in target ? rooms.find((r) => r.id === target.build) : undefined;
  const old =
    target && "upgrade" in target
      ? rooms.find((r) => r.id === target.upgrade)
      : f && replacedRoom(rooms, f);
  const title = f
    ? old
      ? `Upgrade ${old.name} to ${f.name}`
      : `Build ${f.name}`
    : `Upgrade ${old?.name}`;
  return (
    <Dialog open={!!(f ?? old)} onOpenChange={(o) => !o && onTarget(null)}>
      <DialogContent className="max-w-sm" data-testid="hold-build" {...keepTyped(!!f)}>
        <DialogTitle>{title}</DialogTitle>
        {f ? (
          <BuildForm key={f.id} parts={parts} f={f} onDone={() => onTarget(null)} />
        ) : (
          old && (
            <UpgradeList
              parts={parts}
              old={old}
              onPick={(id) => onTarget({ build: id })}
              onNew={() => onNew(old.id)}
            />
          )
        )}
      </DialogContent>
    </Dialog>
  );
}

/** FR-HREP-11: Finish now, asked once. */
export function FinishDialog({
  parts,
  id,
  onClose,
}: {
  parts: HoldParts;
  id: string | null;
  onClose(): void;
}) {
  const intent = useHoldIntent();
  const { setError } = intent;
  const hold = parts.hold as StrongholdRecord;
  const f = hold.facilities.find((r) => r.id === id);
  useEffect(() => {
    if (id !== null) setError(null);
  }, [id, setError]);
  return (
    <ConfirmDialog
      open={f !== undefined}
      onOpenChange={(o) => !o && onClose()}
      title={`Finish ${f?.name ?? ""} now?`}
      summary={f && finishBody(hold, f)}
      action="Finish now"
      destructive={false}
      testId="hold-finish"
      busy={intent.busy}
      error={intent.error}
      onConfirm={async () => {
        const r = await intent.send(HOLD_INTENTS.finishWork, {
          strongholdId: hold.id,
          facilityId: id,
        });
        if (r) onClose();
      }}
    />
  );
}
