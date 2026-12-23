// Room and staff details (HREP §6.1): record `stronghold-detail`, lazy `"ids"`, one per facility or
// staff member (id = theirs), beside the unchanged `stronghold` record (its 48 KB bound). No row =
// the defaults. Also morale: what the rooms' bonuses add to other rooms' income.
import { z } from "zod";
import { cleanMultiline } from "../reminders/text";
import { Defence, PlayerDefence, redactDefences } from "./defences";
import type { FacilityState } from "./schemas";

export const STRONGHOLD_DETAIL_TYPE = "stronghold-detail";

/** FR-HREP-01, -02 bounds. */
export const ROOM_DESCRIPTION_MAX = 600;
export const ROOM_RULES_MAX = 2_000;
export const ROOM_REQUIREMENTS_MAX = 400;
export const ROOM_STAFFING_MAX = 300;
export const INCOME_TIMES_MAX = 999;
export const INCOME_DAYS_MAX = 999;
export const INCOME_DAYS_DEFAULT = 30;
export const BONUS_MAX = 200;
export const STAFF_ABOUT_MAX = 2_000;
export const STAFF_COUNT_MAX = 999;

const Id = z.string().min(1).max(64);
/** 1 to `max`, with a message a DM or an agent can act on. */
const whole = (max: number) => {
  const message = `A whole number, 1 to ${max}`;
  return z.int(message).min(1, message).max(max, message);
};
/** The room a bonus is for isn't one of this stronghold's. */
export const BONUS_ROOM_GONE = "The room this bonus is for isn't in this stronghold";

/** FR-HREP-05: `facilityId` null = every room with income. */
export const IncomeBonus = z.strictObject({
  percent: whole(BONUS_MAX),
  facilityId: Id.nullable(),
});
export type IncomeBonus = z.infer<typeof IncomeBonus>;

/** A room's details: the full replacement (absent on `hold.saveFacility` = unchanged). */
export const FacilityDetailInput = z.strictObject({
  description: cleanMultiline(0, ROOM_DESCRIPTION_MAX, "Description").default(""),
  rules: cleanMultiline(0, ROOM_RULES_MAX, "Rules").default(""),
  requirements: cleanMultiline(0, ROOM_REQUIREMENTS_MAX, "Requirements").default(""),
  staffing: cleanMultiline(0, ROOM_STAFFING_MAX, "Staffing").default(""),
  imageAssetId: Id.nullable().default(null),
  incomeTimes: whole(INCOME_TIMES_MAX).default(1),
  incomeDays: whole(INCOME_DAYS_MAX).default(INCOME_DAYS_DEFAULT),
  bonus: IncomeBonus.nullable().default(null),
});
export type FacilityDetailInput = z.output<typeof FacilityDetailInput>;

export const StaffDetailInput = z.strictObject({
  about: cleanMultiline(0, STAFF_ABOUT_MAX, "About").default(""),
  creatureId: Id.nullable().default(null),
  /** FR-HREP-44: how many the row stands for ("Guards ×10"); the wage is each one's. */
  count: whole(STAFF_COUNT_MAX).default(1),
  /** FR-HREP-49: they can fight when the stronghold is attacked. */
  fights: z.boolean().default(false),
});
export type StaffDetailInput = z.output<typeof StaffDetailInput>;

/** The details of a room or staff member without a row. */
export const NO_FACILITY_DETAIL: FacilityDetailInput = FacilityDetailInput.parse({});
export const NO_STAFF_DETAIL: StaffDetailInput = StaffDetailInput.parse({});

const head = { id: z.string(), campaignId: z.string(), strongholdId: z.string() };
const facilityFields = {
  kind: z.literal("facility"),
  description: z.string(),
  rules: z.string(),
  requirements: z.string(),
  staffing: z.string(),
  imageAssetId: z.string().nullable(),
  incomeTimes: z.int(),
  incomeDays: z.int(),
  bonus: IncomeBonus.nullable(),
  /** FR-HREP-10: days of work done; the server's own (no input takes it). null = 0 while building. */
  daysDone: z.int().nullable(),
};
const staffFields = {
  kind: z.literal("staff"),
  about: z.string(),
  count: z.int(),
  fights: z.boolean(),
};

/**
 * The DM's record. `hidden` = the stronghold or the row itself is DM only, `bonusHidden` = the
 * bonus is for a DM-only room: copies the server rewrites with every flip (FR-HREP-35, -37).
 */
export const FacilityDetail = z.strictObject({
  ...head,
  ...facilityFields,
  hidden: z.boolean(),
  bonusHidden: z.boolean(),
});
export type FacilityDetail = z.infer<typeof FacilityDetail>;
export const StaffDetail = z.strictObject({
  ...head,
  ...staffFields,
  creatureId: z.string().nullable(),
  hidden: z.boolean(),
});
export type StaffDetail = z.infer<typeof StaffDetail>;
/** FR-HREP-48: the stronghold's own row (id = the stronghold's): what defends it. */
export const HoldDetail = z.strictObject({
  ...head,
  kind: z.literal("hold"),
  defences: z.array(Defence),
  hidden: z.boolean(),
});
export type HoldDetail = z.infer<typeof HoldDetail>;
export const StrongholdDetailRecord = z.discriminatedUnion("kind", [
  FacilityDetail,
  StaffDetail,
  HoldDetail,
]);
export type StrongholdDetailRecord = z.infer<typeof StrongholdDetailRecord>;

export const PlayerFacilityDetail = z.strictObject({ ...head, ...facilityFields });
export type PlayerFacilityDetail = z.infer<typeof PlayerFacilityDetail>;
export const PlayerStaffDetail = z.strictObject({ ...head, ...staffFields });
export type PlayerStaffDetail = z.infer<typeof PlayerStaffDetail>;
export const PlayerHoldDetail = z.strictObject({
  ...head,
  kind: z.literal("hold"),
  defences: z.array(PlayerDefence),
});
export type PlayerHoldDetail = z.infer<typeof PlayerHoldDetail>;
export type PlayerDetailRecord = PlayerFacilityDetail | PlayerStaffDetail | PlayerHoldDetail;

export type FacilityDetailView = FacilityDetail | PlayerFacilityDetail;
export type StaffDetailView = StaffDetail | PlayerStaffDetail;
export type HoldDetailView = HoldDetail | PlayerHoldDetail;
export type StrongholdDetailView = FacilityDetailView | StaffDetailView | HoldDetailView;

/**
 * DM full; a player hidden with the stronghold or the row, and when nothing but a secret is left
 * (a bonus for a DM-only room, a creature link): an empty record would tell there is one.
 */
export function detailVisibility(
  r: StrongholdDetailRecord,
  v: { role: "dm" | "player" },
): "full" | "redacted" | "hidden" {
  if (v.role === "dm") return "full";
  if (r.hidden) return "hidden";
  if (r.kind === "hold") return redactDefences(r.defences).length > 0 ? "redacted" : "hidden";
  const seen: Record<string, unknown> = { ...redactDetail(r) };
  const none =
    r.kind === "staff"
      ? {
          about: NO_STAFF_DETAIL.about,
          count: NO_STAFF_DETAIL.count,
          fights: NO_STAFF_DETAIL.fights,
        }
      : { ...NO_FACILITY_DETAIL, daysDone: null };
  return Object.entries(none).some(([k, v]) => seen[k] !== v) ? "redacted" : "hidden";
}

/** A player's copy: no flags, no creature link, no bonus for a room they can't see. */
export function redactDetail(r: StrongholdDetailRecord): PlayerDetailRecord {
  if (r.kind === "staff") {
    const { hidden: _h, creatureId: _c, ...rest } = r;
    return rest;
  }
  if (r.kind === "hold") {
    const { hidden: _h, defences, ...rest } = r;
    return { ...rest, defences: redactDefences(defences) };
  }
  const { hidden: _h, bonusHidden, ...rest } = r;
  return bonusHidden ? { ...rest, bonus: null } : rest;
}

/** The days of work done on a room: null unless it is building. */
export const daysDoneOf = (
  f: { state: FacilityState },
  d: Pick<FacilityDetailView, "daysDone"> | undefined,
): number | null => (f.state === "building" ? (d?.daysDone ?? 0) : null);

/** How many people the staff row `id` stands for; no row = 1. */
export const countOf = (details: readonly StrongholdDetailView[], id: string): number => {
  const d = details.find((x) => x.id === id);
  return d?.kind === "staff" ? d.count : 1;
};

/** Whether they can fight; no row = no. */
export const fightsOf = (details: readonly StrongholdDetailView[], id: string): boolean => {
  const d = details.find((x) => x.id === id);
  return d?.kind === "staff" && d.fights;
};

/** What defends the stronghold `id`, as the viewer receives it. */
export const defencesOf = (details: readonly StrongholdDetailView[], id: string) => {
  const d = details.find((x) => x.id === id);
  return d?.kind === "hold" ? d.defences : [];
};

/** A room has a card when it has details of its own; days of work done alone are none. */
export const hasCard = (d: FacilityDetailView): boolean =>
  Object.entries(NO_FACILITY_DETAIL).some(([k, v]) => d[k as keyof FacilityDetailInput] !== v);
/** A staff member has one when there is more to read; a head count alone stands in the list. */
export const hasStaffCard = (d: StaffDetailView): boolean =>
  d.about !== "" || ("creatureId" in d && d.creatureId !== null);

// ---- Morale (FR-HREP-05, -06) ----

interface Room {
  id: string;
  name: string;
  state: FacilityState;
  dmOnly?: boolean;
}

export interface BonusSource {
  facilityId: string;
  name: string;
  percent: number;
}

/**
 * The bonuses that count now: from rooms that are built and not DM only (for the DM too, so no sum
 * tells of a hidden room), in the rooms' order. `target` null = morale, for every room with income;
 * an ID = that room's own extra.
 */
export function bonusSources(
  rooms: readonly Room[],
  details: readonly StrongholdDetailView[],
  target: string | null,
): BonusSource[] {
  return rooms.flatMap((f) => {
    if (f.state !== "built" || f.dmOnly === true) return [];
    const d = details.find((x) => x.id === f.id);
    if (d?.kind !== "facility" || !d.bonus || d.bonus.facilityId !== target) return [];
    return [{ facilityId: f.id, name: f.name, percent: d.bonus.percent }];
  });
}

/** Bonuses add up: 10 % + 10 % = 20 %. */
export const bonusSum = (sources: readonly BonusSource[]): number =>
  sources.reduce((n, s) => n + s.percent, 0);
