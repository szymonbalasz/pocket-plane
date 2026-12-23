// Facility editor (FR-HOLD-26, DM): FR-HOLD-04's fields; State and Replaces Selects; Order Input
// with this campaign's suggestions (FR-HOLD-32, a native datalist: no built-in list); Income dice
// with the live notation check; DM only Switch. Save disabled while invalid, unchanged, not `live`
// or in flight; a reject shows inline, a lost intent the Toast (FR-HOLD-26). Live (FR-HOLD-34): the
// facility removed while open → "This facility was removed", Save disabled; changed by another
// tab → "Changed in another tab", the draft kept. FR-HREP-01 – -05: the room card's texts and picture,
// income × and days, the bonus; saved with the room, and only when they were loaded and changed.
import {
  ROOM_DESCRIPTION_MAX,
  ROOM_REQUIREMENTS_MAX,
  ROOM_RULES_MAX,
  ROOM_STAFFING_MAX,
} from "@shared/strongholds/details";
import {
  FACILITY_EFFECT_MAX,
  FACILITY_ORDER_MAX,
  FACILITY_STATES,
  type FacilityResult,
  type FacilityState,
  HOLD_INTENTS,
  HOLD_NAME_MAX,
} from "@shared/strongholds/schemas";
import { XIcon } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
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
import { AssetImg } from "../assets-pipeline/AssetImg";
import { ImageAttach } from "../assets-pipeline/attach/ImageAttach";
import { Textarea } from "../party-board/controls";
import {
  blockedLine,
  type HoldDetails,
  keepTyped,
  ROOM_FIELDS,
  type RoomDetailDraft,
  roomDetail,
  roomDetailDraft,
  roomDetailErrors,
  roomDetailPayload,
} from "./detail-logic";
import {
  CHANGED_ELSEWHERE,
  FACILITY_REMOVED,
  type FacilityDraft,
  type FacilityView,
  facilityDraft,
  facilityErrors,
  facilityPayload,
  NEW_FACILITY,
  STATE_LABELS,
  sameDraft,
} from "./logic";
import { useHoldIntent, useLive } from "./send";
import { useDetailDraft } from "./use-detail-draft";

const NONE = "__none";

/** The card's texts: field, label, bound, rows. */
const CARD_TEXTS = [
  ["description", "Card: what it looks like", ROOM_DESCRIPTION_MAX, 2],
  ["rules", "Card: rules", ROOM_RULES_MAX, 5],
  ["requirements", "Card: requirements", ROOM_REQUIREMENTS_MAX, 2],
  ["staffing", "Card: staffing", ROOM_STAFFING_MAX, 2],
] as const;

export interface FacilityEditorProps {
  strongholdId: string;
  /** null = Add facility. */
  editing: FacilityView | null;
  /** The facility as it is now (live); undefined once removed. */
  current: FacilityView | undefined;
  facilities: readonly FacilityView[];
  suggestions: readonly string[];
  details: HoldDetails;
  open: boolean;
  onOpenChange(o: boolean): void;
  /** Add facility: what the new one starts with (an upgrade's Replaces, FR-HREP-08). */
  prefill?: Partial<FacilityDraft>;
  onSaved?(facilityId: string): void;
}

function Field({
  label,
  id,
  error,
  children,
}: {
  label: string;
  id: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <Label htmlFor={id} className="text-xs">
        {label}
      </Label>
      {children}
      {error && (
        <p className="text-xs text-destructive" data-testid="hold-facility-form-field-error">
          {error}
        </p>
      )}
    </div>
  );
}

export function FacilityEditor(p: FacilityEditorProps) {
  const live = useLive();
  const intent = useHoldIntent();
  const uid = useId();
  const base = p.editing ? facilityDraft(p.editing) : { ...NEW_FACILITY, ...p.prefill };
  const [draft, setDraft] = useState<FacilityDraft>(base);
  const { setError } = intent;
  // Reset on each open (a new target or Add).
  // biome-ignore lint/correctness/useExhaustiveDependencies: only when the dialog (re)opens
  useEffect(() => {
    if (p.open) {
      setDraft(base);
      setError(null);
    }
  }, [p.open, p.editing?.id]);
  const id = p.editing?.id;
  const known = p.editing === null || p.details.state === "ready";
  const detail = useDetailDraft<RoomDetailDraft>({
    open: p.open,
    id,
    known,
    now: roomDetailDraft(id === undefined ? undefined : roomDetail(p.details, id)),
  });
  const texts = detail.draft ?? roomDetailDraft();
  const detailErrors = detail.draft ? roomDetailErrors(detail.draft) : {};
  const setText = <K extends keyof RoomDetailDraft>(k: K, v: RoomDetailDraft[K]) =>
    detail.set({ [k]: v } as Pick<RoomDetailDraft, K>);
  const form = useRef<HTMLFormElement>(null);
  const gone = p.editing !== null && p.current === undefined;
  const changed =
    p.editing !== null &&
    p.current !== undefined &&
    (!sameDraft(facilityDraft(p.current), base) || detail.changedElsewhere);
  const errors = facilityErrors(draft, id);
  const invalid = Object.keys(errors).length > 0 || Object.keys(detailErrors).length > 0;
  const dirty = !sameDraft(draft, base) || detail.dirty;
  const set = <K extends keyof FacilityDraft>(k: K, v: FacilityDraft[K]) =>
    setDraft((d) => ({ ...d, [k]: v }));
  const save = async () => {
    const r = await intent.send(HOLD_INTENTS.saveFacility, {
      strongholdId: p.strongholdId,
      facility: facilityPayload(draft, id),
      ...(detail.draft && detail.dirty ? { detail: roomDetailPayload(detail.draft) } : {}),
    });
    if (!r) return;
    p.onOpenChange(false);
    p.onSaved?.((r.result as FacilityResult).facilityId);
  };
  const others = p.facilities.filter((f) => f.id !== id);
  // An upgrade takes over the bonuses for the old room, its own among them (FR-HREP-12).
  const bonusRooms = p.facilities.filter((f) => f.id !== id || f.id === texts.bonusFor);
  const f = (name: string) => `${uid}-${name}`;
  const tid = (name: string) => `hold-facility-form-${name}`;
  return (
    <Dialog open={p.open} onOpenChange={p.onOpenChange}>
      <DialogContent className="max-w-md" data-testid="hold-facility-form" {...keepTyped(dirty)}>
        <DialogTitle>{p.editing ? `Edit ${p.editing.name}` : "Add facility"}</DialogTitle>
        {gone && (
          <p
            role="alert"
            className="text-sm text-destructive"
            data-testid="hold-facility-form-gone"
          >
            {FACILITY_REMOVED}
          </p>
        )}
        {changed && !gone && (
          <p className="text-xs text-muted-foreground" data-testid="hold-facility-form-changed">
            {CHANGED_ELSEWHERE}
          </p>
        )}
        <form
          ref={form}
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <div className="grid max-h-[55vh] grid-cols-2 gap-2 overflow-y-auto pr-1">
            <div className="col-span-2">
              <Field
                label="Name"
                id={f("name")}
                error={draft.name === "" ? undefined : errors.name}
              >
                <Input
                  id={f("name")}
                  data-testid={tid("name")}
                  value={draft.name}
                  maxLength={HOLD_NAME_MAX}
                  onChange={(e) => set("name", e.target.value)}
                />
              </Field>
            </div>
            <Field label="State" id={f("state")}>
              <Select value={draft.state} onValueChange={(v) => set("state", v as FacilityState)}>
                <SelectTrigger id={f("state")} data-testid={tid("state")} className="h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {FACILITY_STATES.map((s) => (
                    <SelectItem key={s} value={s} data-testid={tid("state-option")} data-value={s}>
                      {STATE_LABELS[s]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Replaces" id={f("replaces")} error={errors.replacesId}>
              <Select
                value={draft.replacesId ?? NONE}
                onValueChange={(v) => set("replacesId", v === NONE ? null : v)}
              >
                <SelectTrigger id={f("replaces")} data-testid={tid("replacesId")} className="h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>Nothing</SelectItem>
                  {others.map((o) => (
                    <SelectItem key={o.id} value={o.id}>
                      {o.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            {(["cost", "buildDays", "upkeep"] as const).map((k) => (
              <Field
                key={k}
                label={
                  k === "cost"
                    ? "Cost (gp)"
                    : k === "buildDays"
                      ? "Build days"
                      : "Upkeep (gp a day)"
                }
                id={f(k)}
                error={errors[k]}
              >
                <Input
                  id={f(k)}
                  data-testid={tid(k)}
                  inputMode="numeric"
                  value={draft[k]}
                  onChange={(e) => set(k, e.target.value)}
                />
              </Field>
            ))}
            <Field label="Income dice" id={f("dice")} error={errors.incomeDice}>
              <Input
                id={f("dice")}
                data-testid={tid("incomeDice")}
                placeholder="e.g. 2d6"
                value={draft.incomeDice}
                onChange={(e) => set("incomeDice", e.target.value)}
              />
            </Field>
            {(["incomeTimes", "incomeDays"] as const).map((k) => (
              <Field
                key={k}
                label={k === "incomeTimes" ? "Income: dice × gp" : "Income: every … days"}
                id={f(k)}
                error={detailErrors[k]}
              >
                <Input
                  id={f(k)}
                  data-testid={tid(k)}
                  inputMode="numeric"
                  disabled={!detail.draft}
                  value={texts[k]}
                  onChange={(e) => setText(k, e.target.value)}
                />
              </Field>
            ))}
            <Field label="Gives income (+ %)" id={f("bonus")} error={detailErrors.bonus}>
              <Input
                id={f("bonus")}
                data-testid={tid("bonusPercent")}
                inputMode="numeric"
                placeholder="none"
                disabled={!detail.draft}
                value={texts.bonusPercent}
                onChange={(e) => setText("bonusPercent", e.target.value)}
              />
            </Field>
            <Field label="… to" id={f("bonusFor")}>
              <Select
                value={texts.bonusFor ?? NONE}
                disabled={!detail.draft || texts.bonusPercent.trim() === ""}
                onValueChange={(v) => setText("bonusFor", v === NONE ? null : v)}
              >
                <SelectTrigger id={f("bonusFor")} data-testid={tid("bonusFor")} className="h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>Every room</SelectItem>
                  {bonusRooms.map((o) => (
                    <SelectItem key={o.id} value={o.id}>
                      {o.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <div className="col-span-2">
              <Field label="Order" id={f("order")} error={errors.order}>
                <Input
                  id={f("order")}
                  data-testid={tid("order")}
                  list={f("orders")}
                  value={draft.order}
                  maxLength={FACILITY_ORDER_MAX}
                  onChange={(e) => set("order", e.target.value)}
                />
                <datalist id={f("orders")} data-testid="hold-facility-form-suggestions">
                  {p.suggestions.map((s) => (
                    <option key={s} value={s} />
                  ))}
                </datalist>
              </Field>
            </div>
            <div className="col-span-2">
              <Field label="In short (in the list)" id={f("effect")} error={errors.effect}>
                <Textarea
                  id={f("effect")}
                  data-testid={tid("effect")}
                  rows={3}
                  value={draft.effect}
                  maxLength={FACILITY_EFFECT_MAX}
                  onChange={(e) => set("effect", e.target.value)}
                />
                <span className="self-end text-xs text-muted-foreground">
                  {draft.effect.length} / {FACILITY_EFFECT_MAX}
                </span>
              </Field>
            </div>
            {!detail.draft && (
              <p className="col-span-2 text-xs text-muted-foreground" data-testid={tid("loading")}>
                {p.details.state === "error" ? (
                  <>
                    Couldn't load the room's card.{" "}
                    <button type="button" className="underline" onClick={p.details.retry}>
                      Retry
                    </button>
                  </>
                ) : (
                  "Loading the room's card…"
                )}
              </p>
            )}
            {CARD_TEXTS.map(([k, label, max, rows]) => (
              <div key={k} className="col-span-2">
                <Field label={label} id={f(k)} error={detailErrors[k]}>
                  <Textarea
                    id={f(k)}
                    data-testid={tid(k)}
                    rows={rows}
                    disabled={!detail.draft}
                    value={texts[k]}
                    maxLength={max}
                    onChange={(e) => setText(k, e.target.value)}
                  />
                </Field>
              </div>
            ))}
            <div className="col-span-2 flex flex-col gap-1.5" data-testid={tid("image")}>
              <Label className="text-xs">Picture</Label>
              {texts.imageAssetId !== null && (
                <div className="relative self-start">
                  <AssetImg
                    id={texts.imageAssetId}
                    file="thumb"
                    alt="Picture"
                    className="size-16 rounded border"
                  />
                  <Tip content="Remove picture">
                    <button
                      type="button"
                      data-testid={tid("image-remove")}
                      aria-label="Remove picture"
                      onClick={() => setText("imageAssetId", null)}
                      className="absolute -top-1.5 -right-1.5 flex size-5 items-center justify-center rounded-full border bg-background text-muted-foreground hover:text-foreground"
                    >
                      <XIcon className="size-3" />
                    </button>
                  </Tip>
                </div>
              )}
              <ImageAttach
                max={1}
                count={texts.imageAssetId === null ? 0 : 1}
                owner="hold-facility-form"
                context="stronghold"
                listed
                disabled={!detail.draft}
                pasteTarget={form}
                dropTarget={form}
                onAdd={(image) => setText("imageAssetId", image)}
              />
            </div>
            <div className="col-span-2 flex items-center gap-2">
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
              data-testid="hold-facility-form-error"
            >
              {intent.error}
            </p>
          )}
          {invalid && dirty && (
            <p className="text-xs text-destructive" data-testid="hold-facility-form-blocked">
              {blockedLine({ ...errors, ...detailErrors }, ROOM_FIELDS)}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => p.onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              data-testid="hold-facility-form-save"
              disabled={!live || intent.busy || invalid || gone || (p.editing !== null && !dirty)}
            >
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
