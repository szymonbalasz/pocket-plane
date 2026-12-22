// Inventory tab of `party.board`, both clients (FR-PARTY-24): rows by name; everyone **Take** (to
// one of the viewer's characters; picker if > 1; qty) and **Give…** (one of the viewer's
// characters' sheet items → Party or another character); the DM's Add form, row Edit and Remove,
// and Move to any character. Reads the synced store; every change is an intent
// (`party.addItem` / `editItem` / `removeItem` / `moveItem`). Locks, reject and lost-intent rules
// as FR-LOOT-16. *(S9)* `holder`: the party inventory lists rows without `strongholdId` only
// (FR-PARTY-77); a Stores (the Stronghold window's Stores tab, FR-HOLD-28) lists its rows with
// Take / Move… to the Party or a character, Give… into it, the DM's Add to Stores and "DM only"
// rows (eye-off; OQ-HOLD-12 A, FR-LOOT-36, -37). *(S10 H4, BL-96)* A party row's Take / Move… also
// goes into the Stores the viewer may use (players: shown strongholds, FR-LOOT-33). FR-CMP-84: a
// row's name links to the compendium item of that name (as a sheet's, FR-CMP-77). FR-TLINE-21: a row
// names the latest session it was awarded in; its tooltip lists every one.
import { CREATURE_SHEET_TYPE, type CreatureSheetRecord } from "@shared/character-sheet/sheet";
import { ENTITY_TYPE } from "@shared/entities/schemas";
import { awardTimes } from "@shared/party-board/award-times";
import { PARTY_ITEM_TYPE, type PartyItemRecord } from "@shared/party-board/schemas";
import { EyeOffIcon } from "lucide-react";
import {
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useId,
  useMemo,
  useState,
} from "react";
import { toast } from "sonner";
import { Button } from "../../components/ui/button";
import { Switch } from "../../components/ui/controls";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../components/ui/overlays";
import { Input, Label } from "../../components/ui/primitives";
import { cn } from "../../lib/utils";
import { useLazyRecords, useRecords, useSync } from "../../sync/store";
import { CompendiumNameLinks, LinkedName } from "../compendium/name-links";
import { useStores } from "../party-loot/LootLog";
import { submitEnabled } from "../party-loot/logic";
import { type SessionLabel, useSessionLabels } from "../session-timeline/labels";
import { SessionLabelText } from "../session-timeline/SessionLabelText";
import { useInView } from "./in-view";
import {
  addPayload,
  canTakeOrGive,
  EMPTY_ITEM,
  editDraftOf,
  editPayload,
  endOf,
  type GiveSource,
  givePayload,
  giveSources,
  type HolderCopy,
  holderCopy,
  holderGiveTargets,
  holderRows,
  holderTakePayload,
  holderTakeTargets,
  ITEM_INTENTS as I,
  type InvCharacter,
  type InvViewer,
  type ItemDraft,
  type ItemHolder,
  removePayload,
  sortItems,
  type TargetOption,
} from "./inventory-logic";
import { intentFailure } from "./logic";
import { LoadingRows, RetryLoad } from "./Viewer";

const ITEM_KIND = ["item"] as const;

/** One item intent in flight per form: reject → inline, lost to a disconnect → toast. */
function useItemIntent(lost: string) {
  const connection = useSync((s) => s.connection);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const send = async (name: string, payload: unknown): Promise<boolean> => {
    if (busy) return false;
    setBusy(true);
    setError(null);
    try {
      await connection.sendIntent(name, payload);
      return true;
    } catch (err) {
      const f = intentFailure(err, lost);
      if (f.kind === "toast") toast.error(f.message);
      else setError(f.message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, send };
}

function ErrorLine({
  message,
  testId = "party-item-error",
}: {
  message: string | null;
  testId?: string;
}) {
  if (!message) return null;
  return (
    <p data-testid={testId} role="alert" className="text-xs text-destructive">
      {message}
    </p>
  );
}

function QtyInput({ value, onChange }: { value: string; onChange(v: string): void }) {
  return (
    <Input
      data-testid="party-item-qty"
      aria-label="Quantity"
      inputMode="numeric"
      className="h-8 w-16 px-2 text-xs tabular-nums"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

/** Target picker: a Select when there is a choice, else the one target as text. */
function TargetPicker({
  options,
  value,
  onChange,
}: {
  options: TargetOption[];
  value: string;
  onChange(key: string): void;
}) {
  if (options.length === 1) {
    const only = options[0] as TargetOption;
    return (
      <span
        data-testid="party-item-target"
        data-value={only.key}
        className="min-w-0 flex-1 truncate text-xs text-muted-foreground"
      >
        To {only.label}
      </span>
    );
  }
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger
        data-testid="party-item-target"
        data-value={value}
        aria-label="To"
        className="h-8 min-w-0 flex-1"
      >
        <SelectValue placeholder="To" />
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem
            key={o.key}
            value={o.key}
            data-testid="party-item-target-option"
            data-value={o.key}
            data-dm-only={o.hidden ? "true" : undefined}
          >
            {o.hidden && (
              <EyeOffIcon className="size-3.5 text-muted-foreground" aria-label="DM only" />
            )}
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

const pick = (options: TargetOption[], chosen: string) =>
  options.some((o) => o.key === chosen) ? chosen : (options[0]?.key ?? "");

const escapeTo = (onCancel: () => void) => (e: KeyboardEvent) => {
  if (e.key === "Escape") onCancel();
};

/**
 * Take: this party row → one of the viewer's characters (any for the DM) *(S10 H4)* or a Stores
 * ("Move"). *(S9)* A Stores row: → Party or those characters.
 */
function TakeForm({
  item,
  holder,
  options,
  copy,
  live,
  onDone,
}: {
  item: PartyItemRecord;
  holder: ItemHolder;
  options: TargetOption[];
  copy: HolderCopy;
  live: boolean;
  onDone(): void;
}) {
  const [chosen, setChosen] = useState("");
  const target = pick(options, chosen);
  const [qty, setQty] = useState("1");
  const { busy, error, send } = useItemIntent(copy.lostMove);
  const parsed = holderTakePayload(item, holder, target, qty);
  const enabled = submitEnabled({ valid: parsed.ok, live, busy });
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!enabled || !parsed.ok) return;
    if (await send(I.moveItem, parsed.value)) onDone();
  };
  return (
    <form
      data-testid="party-item-take-form"
      onSubmit={submit}
      onKeyDown={escapeTo(onDone)}
      className="flex flex-col gap-1 pb-1.5"
    >
      <fieldset disabled={!live} className="flex items-center gap-1">
        <TargetPicker options={options} value={target} onChange={setChosen} />
        <QtyInput value={qty} onChange={setQty} />
        <Button type="submit" size="sm" data-testid="party-item-submit" disabled={!enabled}>
          {endOf(target)?.kind === "stores" ? "Move" : "Take"}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          data-testid="party-item-cancel"
          onClick={onDone}
        >
          Cancel
        </Button>
      </fieldset>
      <ErrorLine message={error ?? (!parsed.ok && qty !== "" ? parsed.message : null)} />
    </form>
  );
}

/** DM Remove (sold / used up): qty ≤ held. */
function RemoveForm({
  item,
  copy,
  live,
  onDone,
}: {
  item: PartyItemRecord;
  copy: HolderCopy;
  live: boolean;
  onDone(): void;
}) {
  const [qty, setQty] = useState(String(item.qty));
  const { busy, error, send } = useItemIntent(copy.lostRemove);
  const parsed = removePayload(item, qty);
  const enabled = submitEnabled({ valid: parsed.ok, live, busy });
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!enabled || !parsed.ok) return;
    if (await send(I.removeItem, parsed.value)) onDone();
  };
  return (
    <form
      data-testid="party-item-remove-form"
      onSubmit={submit}
      onKeyDown={escapeTo(onDone)}
      className="flex flex-col gap-1 pb-1.5"
    >
      <fieldset disabled={!live} className="flex items-center gap-1">
        <span className="min-w-0 flex-1 text-xs text-muted-foreground">{copy.removeFrom}</span>
        <QtyInput value={qty} onChange={setQty} />
        <Button
          type="submit"
          size="sm"
          variant="destructive"
          data-testid="party-item-submit"
          disabled={!enabled}
        >
          Remove
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          data-testid="party-item-cancel"
          onClick={onDone}
        >
          Cancel
        </Button>
      </fieldset>
      <ErrorLine message={error ?? (!parsed.ok && qty !== "" ? parsed.message : null)} />
    </form>
  );
}

/** Name / qty / notes Inputs of the Add and Edit forms. */
function ItemInputs({
  draft,
  onChange,
  prefix,
}: {
  draft: ItemDraft;
  onChange(d: ItemDraft): void;
  prefix: "party-item-add" | "party-item-edit";
}) {
  return (
    <div className="flex gap-1">
      <Input
        data-testid={`${prefix}-name`}
        aria-label="Item"
        placeholder="Healer's kit"
        className="h-8 min-w-0 flex-1 text-sm"
        value={draft.name}
        onChange={(e) => onChange({ ...draft, name: e.target.value })}
      />
      <Input
        data-testid={`${prefix}-qty`}
        aria-label="Quantity"
        inputMode="numeric"
        className="h-8 w-16 px-2 text-xs tabular-nums"
        value={draft.qty}
        onChange={(e) => onChange({ ...draft, qty: e.target.value })}
      />
      <Input
        data-testid={`${prefix}-notes`}
        aria-label="Notes"
        placeholder="Notes"
        className="h-8 min-w-0 flex-1 text-sm"
        value={draft.notes}
        onChange={(e) => onChange({ ...draft, notes: e.target.value })}
      />
    </div>
  );
}

/** *(S9)* The Stores rows' "DM only" Switch (OQ-HOLD-12 A). */
function DmOnlySwitch({
  draft,
  onChange,
  testId,
}: {
  draft: ItemDraft;
  onChange(d: ItemDraft): void;
  testId: string;
}) {
  const uid = useId();
  return (
    <div className="flex items-center gap-1.5">
      <Switch
        id={uid}
        data-testid={testId}
        data-value={String(draft.dmOnly === true)}
        checked={draft.dmOnly === true}
        onCheckedChange={(v) => onChange({ ...draft, dmOnly: v })}
      />
      <Label htmlFor={uid} className="text-xs">
        DM only
      </Label>
    </div>
  );
}

/** DM Edit: full replacement (FR-PARTY-20); Enter saves, Esc cancels. *(S9)* Stores: DM only. */
function EditForm({
  item,
  copy,
  live,
  onDone,
}: {
  item: PartyItemRecord;
  copy: HolderCopy;
  live: boolean;
  onDone(): void;
}) {
  const [draft, setDraft] = useState<ItemDraft>(() => editDraftOf(item));
  const { busy, error, send } = useItemIntent(copy.lostEdit);
  const parsed = editPayload(item, draft);
  const enabled = submitEnabled({ valid: parsed.ok, live, busy, unchanged: parsed.unchanged });
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!enabled || !parsed.ok) return;
    if (await send(I.editItem, parsed.value)) onDone();
  };
  return (
    <form
      data-testid="party-item-edit-form"
      onSubmit={submit}
      onKeyDown={escapeTo(onDone)}
      className="flex flex-col gap-1 pb-1.5"
    >
      <fieldset disabled={!live} className="flex flex-col gap-1">
        <ItemInputs draft={draft} onChange={setDraft} prefix="party-item-edit" />
        <div className="flex items-center justify-end gap-1">
          {item.strongholdId !== undefined && (
            <div className="mr-auto">
              <DmOnlySwitch draft={draft} onChange={setDraft} testId="party-item-edit-dm-only" />
            </div>
          )}
          <Button
            type="button"
            size="sm"
            variant="ghost"
            data-testid="party-item-cancel"
            onClick={onDone}
          >
            Cancel
          </Button>
          <Button type="submit" size="sm" data-testid="party-item-submit" disabled={!enabled}>
            Save
          </Button>
        </div>
      </fieldset>
      <ErrorLine message={error ?? (!parsed.ok ? parsed.message : null)} />
    </form>
  );
}

/**
 * DM Add form (FR-PARTY-24): name, qty, notes; Enter submits; ack clears. *(S9)* Into a Stores:
 * "Add to Stores" (`loot-stores-add`) with "DM only" (FR-LOOT-37).
 */
function AddForm({ holder, copy, live }: { holder: ItemHolder; copy: HolderCopy; live: boolean }) {
  const empty: ItemDraft = holder === null ? EMPTY_ITEM : { ...EMPTY_ITEM, dmOnly: false };
  const [draft, setDraft] = useState<ItemDraft>(empty);
  const { busy, error, send } = useItemIntent(copy.lostAdd);
  const parsed = addPayload(draft, holder);
  const enabled = submitEnabled({ valid: parsed.ok, live, busy });
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!enabled || !parsed.ok) return;
    if (await send(I.addItem, parsed.value)) setDraft(empty);
  };
  const dirty = draft.name !== "" || draft.notes !== "" || draft.qty !== EMPTY_ITEM.qty;
  return (
    <form
      data-testid={holder === null ? "party-item-add" : "loot-stores-add"}
      onSubmit={submit}
      className="flex flex-col gap-1"
    >
      <fieldset disabled={!live} className="flex flex-wrap items-center gap-1">
        <div className="min-w-0 flex-1">
          <ItemInputs draft={draft} onChange={setDraft} prefix="party-item-add" />
        </div>
        {holder !== null && (
          <DmOnlySwitch draft={draft} onChange={setDraft} testId="loot-stores-add-dm-only" />
        )}
        <Button type="submit" size="sm" data-testid="party-item-add-submit" disabled={!enabled}>
          {holder === null ? "Add" : "Add to Stores"}
        </Button>
      </fieldset>
      <ErrorLine
        testId="party-item-add-error"
        message={error ?? (!parsed.ok && dirty ? parsed.message : null)}
      />
    </form>
  );
}

const sourceKey = (s: GiveSource) => s.row.id;

/**
 * Give…: one of the viewer's characters' sheet items → Party or another character. *(S9)* Into a
 * Stores: → that Stores only.
 */
function GivePanel({
  sources,
  targetsOf,
  copy,
  live,
  onDone,
}: {
  sources: GiveSource[];
  targetsOf(s: GiveSource): TargetOption[];
  copy: HolderCopy;
  live: boolean;
  onDone(): void;
}) {
  const [chosen, setChosen] = useState<string | null>(null);
  const source = sources.find((s) => sourceKey(s) === chosen);
  const options = source ? targetsOf(source) : [];
  const [targetSel, setTarget] = useState("");
  const target = pick(options, targetSel);
  const [qty, setQty] = useState("1");
  const { busy, error, send } = useItemIntent(copy.lostMove);
  const parsed = givePayload(source, target, qty);
  const enabled = submitEnabled({ valid: parsed.ok, live, busy });
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!enabled || !parsed.ok) return;
    if (await send(I.moveItem, parsed.value)) onDone();
  };
  return (
    <form
      data-testid="party-item-give-form"
      onSubmit={submit}
      onKeyDown={escapeTo(onDone)}
      className="flex flex-col gap-1 rounded-md border p-1.5"
    >
      {sources.length === 0 ? (
        <p className="text-xs text-muted-foreground">No items on your characters' sheets</p>
      ) : (
        <ul className="flex max-h-40 flex-col gap-0.5 overflow-y-auto">
          {sources.map((s) => (
            <li key={sourceKey(s)}>
              <button
                type="button"
                data-testid="party-item-source"
                data-record-id={s.row.id}
                data-character-id={s.character.id}
                aria-pressed={chosen === sourceKey(s)}
                disabled={!live}
                onClick={() => setChosen(sourceKey(s))}
                className={cn(
                  "flex w-full flex-wrap items-baseline gap-x-2 rounded px-1.5 py-1 text-left text-xs hover:bg-accent disabled:opacity-50",
                  chosen === sourceKey(s) && "bg-accent",
                )}
              >
                <span className="min-w-0 [overflow-wrap:anywhere] text-muted-foreground">
                  {s.character.name}:
                </span>
                <span className="min-w-0 flex-auto [overflow-wrap:anywhere]">{s.row.name}</span>
                <span className="tabular-nums text-muted-foreground">×{s.row.qty}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <fieldset disabled={!live || !source} className="flex items-center gap-1">
        {source ? (
          <TargetPicker options={options} value={target} onChange={setTarget} />
        ) : (
          <span className="min-w-0 flex-1 text-xs text-muted-foreground">Pick an item</span>
        )}
        <QtyInput value={qty} onChange={setQty} />
        <Button type="submit" size="sm" data-testid="party-item-submit" disabled={!enabled}>
          Give
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          data-testid="party-item-cancel"
          onClick={onDone}
        >
          Cancel
        </Button>
      </fieldset>
      <ErrorLine message={error ?? (source && !parsed.ok && qty !== "" ? parsed.message : null)} />
    </form>
  );
}

/** FR-TLINE-21: the sessions a stack was awarded in, newest first; none → no line. */
function ItemSession({ itemId, labels }: { itemId: string; labels: SessionLabel[] }) {
  const latest = labels[0];
  if (!latest) return null;
  const every = (
    <span className="flex flex-col">
      {labels.map((l) => (
        <span key={l.key}>{l.text}</span>
      ))}
    </span>
  );
  return (
    <p
      data-testid="party-item-session"
      data-record-id={itemId}
      data-day={latest.key}
      className="pb-1.5 text-xs text-muted-foreground"
    >
      <SessionLabelText label={latest} tip={every} />
    </p>
  );
}

interface CharacterRecordLike extends InvCharacter {
  kind: string;
}

type Open = { kind: "take" | "edit" | "remove"; itemId: string } | { kind: "give" } | null;

/**
 * The Inventory tab (FR-PARTY-24, -77) or, with `holder`, a Stores' item list (FR-HOLD-28);
 * `storesName` = the Give… target's label ("‹Stronghold› Stores").
 */
export function InventoryTab({
  holder = null,
  storesName = "",
}: {
  holder?: ItemHolder;
  storesName?: string;
}) {
  const you = useSync((s) => s.store.you);
  const live = useSync((s) => s.state === "live");
  const { rows, state, retry } = useLazyRecords<PartyItemRecord>(PARTY_ITEM_TYPE);
  const entities = useRecords<CharacterRecordLike>(ENTITY_TYPE);
  const sheets = useSync((s) => s.store.records[CREATURE_SHEET_TYPE]) as
    | Record<string, CreatureSheetRecord | undefined>
    | undefined;
  const chars = useMemo(
    () =>
      entities
        .filter((e) => e.kind === "character")
        .map((e) => ({ id: e.id, name: e.name, ownerPlayerId: e.ownerPlayerId })),
    [entities],
  );
  const sorted = useMemo(() => sortItems(holderRows(rows, holder)), [rows, holder]);
  // FR-CMP-84: row names link to the item entry of that name the viewer may read.
  const linkNames = useMemo(
    () => sorted.map((i) => ({ kind: "item" as const, name: i.name })),
    [sorted],
  );
  const stores = useStores();
  const sessions = useSessionLabels({ inView: useInView() });
  const [open, setOpen] = useState<Open>(null);
  const campaignId = you?.campaignId ?? null;
  // A campaign switch closes any open form.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset on campaign change only
  useEffect(() => setOpen(null), [campaignId]);

  if (!you) return null;
  const viewer: InvViewer = { role: you.role === "dm" ? "dm" : "player", playerId: you.playerId };
  const isDm = viewer.role === "dm";
  const copy = holderCopy(holder);
  const givable = canTakeOrGive(chars, viewer);
  const targets = holderTakeTargets(chars, viewer, holder, stores);
  const intoStores = targets.some((t) => endOf(t.key)?.kind === "stores");
  const movable = targets.length > 0;
  const sources = giveSources(chars, sheets ?? {}, viewer);
  const targetsOf = (s: GiveSource) =>
    holderGiveTargets(chars, viewer, s.character.id, holder, storesName);
  const close = () => setOpen(null);
  const isOpen = (kind: "take" | "edit" | "remove", itemId: string) =>
    open !== null && open.kind === kind && open.itemId === itemId;

  let list: ReactNode;
  if (state === "error") list = <RetryLoad onRetry={retry} />;
  else if (state === "loading") list = <LoadingRows testId="party-item-loading" />;
  else if (sorted.length === 0)
    list = (
      <p data-testid="party-item-empty" className="p-2 text-sm text-muted-foreground">
        {copy.empty}
      </p>
    );
  else
    list = (
      <ul data-testid="party-item-list" className="flex flex-col divide-y">
        {sorted.map((i) => (
          <li
            key={i.id}
            data-testid="party-item-row"
            data-record-id={i.id}
            data-holder={holder === null ? "party" : "stores"}
            data-dm-only={isDm && holder !== null ? String(i.dmOnly === true) : undefined}
            className="flex flex-col px-1"
          >
            <div className="flex flex-wrap items-baseline gap-x-2 py-1.5 text-sm">
              {i.dmOnly && (
                <EyeOffIcon
                  className="size-3.5 shrink-0 self-center text-muted-foreground"
                  aria-label="DM only"
                  data-testid="party-item-dm-only"
                />
              )}
              <span
                data-testid="party-item-name"
                className="min-w-0 flex-auto [overflow-wrap:anywhere]"
              >
                <LinkedName kinds={ITEM_KIND} name={i.name} rowId={i.id} testId="party-item-link" />
              </span>
              <span data-testid="party-item-count" className="tabular-nums text-muted-foreground">
                ×{i.qty}
              </span>
              {(movable || isDm) && (
                <span className="ml-auto flex shrink-0 items-baseline gap-2">
                  {movable && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-6 px-2 text-xs"
                      data-testid="party-item-take"
                      disabled={!live}
                      onClick={() => setOpen({ kind: "take", itemId: i.id })}
                    >
                      {isDm || intoStores ? "Move…" : "Take"}
                    </Button>
                  )}
                  {isDm && (
                    <>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-6 px-2 text-xs"
                        data-testid="party-item-edit"
                        disabled={!live}
                        onClick={() => setOpen({ kind: "edit", itemId: i.id })}
                      >
                        Edit
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-6 px-2 text-xs"
                        data-testid="party-item-remove"
                        disabled={!live}
                        onClick={() => setOpen({ kind: "remove", itemId: i.id })}
                      >
                        Remove
                      </Button>
                    </>
                  )}
                </span>
              )}
            </div>
            {i.notes && (
              <p
                data-testid="party-item-notes"
                data-record-id={i.id}
                className="pb-1.5 text-xs [overflow-wrap:anywhere] whitespace-pre-wrap text-muted-foreground"
              >
                {i.notes}
              </p>
            )}
            {sessions.ready && <ItemSession itemId={i.id} labels={sessions.of(awardTimes(i))} />}
            {isOpen("take", i.id) && (
              <TakeForm
                item={i}
                holder={holder}
                options={targets}
                copy={copy}
                live={live}
                onDone={close}
              />
            )}
            {isOpen("edit", i.id) && <EditForm item={i} copy={copy} live={live} onDone={close} />}
            {isOpen("remove", i.id) && (
              <RemoveForm item={i} copy={copy} live={live} onDone={close} />
            )}
          </li>
        ))}
      </ul>
    );

  return (
    <div
      data-testid={holder === null ? "party-inventory" : "loot-stores-items"}
      className="flex flex-col gap-2"
    >
      {isDm && <AddForm holder={holder} copy={copy} live={live} />}
      {givable && (
        <div className="flex justify-end">
          <Button
            size="sm"
            variant="outline"
            className="h-7 px-2 text-xs"
            data-testid="party-item-give"
            disabled={!live}
            onClick={() => setOpen(open?.kind === "give" ? null : { kind: "give" })}
          >
            Give…
          </Button>
        </div>
      )}
      {open?.kind === "give" && (
        <GivePanel sources={sources} targetsOf={targetsOf} copy={copy} live={live} onDone={close} />
      )}
      <CompendiumNameLinks client={viewer.role} names={linkNames}>
        {list}
      </CompendiumNameLinks>
    </div>
  );
}
