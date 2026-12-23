// Pure rules of the room and staff cards and of their editors' detail fields (FR-HREP-01 – -07).

import {
  type BonusSource,
  countOf,
  FacilityDetailInput,
  type FacilityDetailView,
  StaffDetailInput,
  type StaffDetailView,
  type StrongholdDetailView,
} from "@shared/strongholds/details";
import type { FacilityState } from "@shared/strongholds/schemas";
import { fieldErrorsOf, wholeNumber } from "./logic";

/** The details of the open stronghold's rooms and staff, by their id. */
export interface HoldDetails {
  rows: readonly StrongholdDetailView[];
  /** "loading" and "error": what is missing from `rows` is unknown, not empty. */
  state: "loading" | "ready" | "error";
  retry(): void;
}

/** FR-HREP-44: heads per staff row; null while that isn't known. */
export const headCounts = (d: HoldDetails) =>
  d.state === "ready" ? (id: string) => countOf(d.rows, id) : null;

export const roomDetail = (d: HoldDetails, id: string): FacilityDetailView | undefined =>
  d.rows.find((r): r is FacilityDetailView => r.id === id && r.kind === "facility");
export const staffDetail = (d: HoldDetails, id: string): StaffDetailView | undefined =>
  d.rows.find((r): r is StaffDetailView => r.id === id && r.kind === "staff");

/** FR-HREP-04: "Income 1d4 × 90 gp every 30 days", with the room's own extra "+50 %". */
export function incomeLine(
  incomeDice: string,
  d: Pick<FacilityDetailView, "incomeTimes" | "incomeDays"> | undefined,
  own: number,
): string {
  const times = d && d.incomeTimes > 1 ? ` × ${d.incomeTimes}` : "";
  const days = d?.incomeDays ?? 30;
  const every = days === 1 ? "every day" : `every ${days} days`;
  return `Income ${incomeDice}${times} gp ${every}${own > 0 ? ` · Income +${own} %` : ""}`;
}

/** What a room gives others: "+10 % income for every room", "… once built" until it is. */
export function bonusLine(
  d: FacilityDetailView | undefined,
  state: FacilityState,
  names: ReadonlyMap<string, string>,
  dmOnly = false,
): string | null {
  if (!d?.bonus || state === "replaced") return null;
  const target = d.bonus.facilityId;
  const whom = target === null ? "every room" : names.get(target);
  if (whom === undefined) return null;
  // FR-HREP-05: a hidden room's bonus never counts.
  const when = dmOnly ? " once shown to players" : state === "built" ? "" : " once built";
  return `+${d.bonus.percent} % income for ${whom}${when}`;
}

/** The morale tooltip: "Steam Rooms +10 %, Long Table +25 %". */
export const moraleTip = (from: readonly BonusSource[]) =>
  `More income in every room: ${from.map((s) => `${s.name} +${s.percent} %`).join(", ")}`;

// ---- Editors ----

/** The editors' fields by their error key, as the forms call them. */
export const ROOM_FIELDS: Record<string, string> = {
  name: "Name",
  replacesId: "Replaces",
  cost: "Cost",
  buildDays: "Build days",
  upkeep: "Upkeep",
  incomeDice: "Income dice",
  incomeTimes: "Income: dice × gp",
  incomeDays: "Income: every … days",
  bonus: "Gives income",
  order: "Order",
  effect: "In short",
};
export const STAFF_FIELDS: Record<string, string> = {
  name: "Name",
  role: "Role",
  wage: "Wage",
  notes: "Notes",
  count: "How many",
  about: "About",
};

/** Why Save is off, beside it: the field's own error may be scrolled out of sight. */
export const blockedLine = (
  errors: Partial<Record<string, string>>,
  fields: Record<string, string>,
) =>
  `To save, check: ${Object.keys(errors)
    .map((k) => fields[k] ?? k)
    .join(", ")}`;

/** A click beside the dialog closes it only while nothing was typed; Cancel, × and Escape always. */
export const keepTyped = (dirty: boolean) =>
  dirty ? { onInteractOutside: (e: { preventDefault(): void }) => e.preventDefault() } : {};

/** The facility editor's detail fields: numbers as typed. */
export interface RoomDetailDraft {
  description: string;
  rules: string;
  requirements: string;
  staffing: string;
  imageAssetId: string | null;
  incomeTimes: string;
  incomeDays: string;
  bonusPercent: string;
  bonusFor: string | null;
}

export function roomDetailDraft(d?: FacilityDetailView): RoomDetailDraft {
  return {
    description: d?.description ?? "",
    rules: d?.rules ?? "",
    requirements: d?.requirements ?? "",
    staffing: d?.staffing ?? "",
    imageAssetId: d?.imageAssetId ?? null,
    incomeTimes: String(d?.incomeTimes ?? 1),
    incomeDays: String(d?.incomeDays ?? 30),
    bonusPercent: d?.bonus ? String(d.bonus.percent) : "",
    bonusFor: d?.bonus?.facilityId ?? null,
  };
}

const numberOr = (s: string, empty: number) => (s.trim() === "" ? empty : Number(s.trim()));

/** `hold.saveFacility`'s `detail` (unvalidated); no percent = no bonus. */
export function roomDetailPayload(d: RoomDetailDraft) {
  const { bonusPercent, bonusFor, incomeTimes, incomeDays, ...texts } = d;
  return {
    ...texts,
    incomeTimes: numberOr(incomeTimes, 1),
    incomeDays: numberOr(incomeDays, 30),
    bonus:
      bonusPercent.trim() === ""
        ? null
        : { percent: Number(bonusPercent.trim()), facilityId: bonusFor },
  };
}

export const roomDetailErrors = (d: RoomDetailDraft) =>
  fieldErrorsOf(FacilityDetailInput.safeParse(roomDetailPayload(d)));

export interface StaffDetailDraft {
  about: string;
  creatureId: string | null;
  count: string;
}

export const staffDetailDraft = (d?: StaffDetailView): StaffDetailDraft => ({
  about: d?.about ?? "",
  creatureId: d && "creatureId" in d ? d.creatureId : null,
  count: String(d?.count ?? 1),
});
export const staffDetailPayload = (d: StaffDetailDraft) => ({
  ...d,
  // The field starts at 1; emptied, it is a slip and not one person.
  count: wholeNumber(d.count),
});
export const staffDetailErrors = (d: StaffDetailDraft) =>
  fieldErrorsOf(StaffDetailInput.safeParse(staffDetailPayload(d)));
