// Room and staff details (HREP §6.1, §6.5): rows ↔ records, and the writes the HOLD commands make in
// their own transaction. Nothing here emits: the changes ride on the caller's event.
import type { Defence } from "@shared/strongholds/defences";
import {
  BONUS_ROOM_GONE,
  type FacilityDetail,
  type FacilityDetailInput,
  type HoldDetail,
  NO_FACILITY_DETAIL,
  NO_STAFF_DETAIL,
  STRONGHOLD_DETAIL_TYPE,
  type StaffDetail,
  type StaffDetailInput,
  type StrongholdDetailRecord,
} from "@shared/strongholds/details";
import type { StrongholdRecord } from "@shared/strongholds/schemas";
import { and, eq, inArray } from "drizzle-orm";
import type { CommandEnv } from "../../commands/commands";
import { notFound } from "../../commands/errors";
import type { Db, Tx } from "../../db/client";
import { entity, strongholdDetail } from "../../db/schema";
import type { RecordChange } from "../../events/types";
import { requireAsset } from "../assets-pipeline/commands";

type Reader = Pick<Db | Tx, "select">;
type Row = typeof strongholdDetail.$inferSelect;

export const NO_CREATURE = "No such custom creature";

function toRecord(r: Row): StrongholdDetailRecord {
  const { id, campaignId, strongholdId, hidden } = r;
  if (r.kind === "staff")
    return {
      id,
      campaignId,
      strongholdId,
      kind: "staff",
      about: r.about,
      creatureId: r.creatureId,
      count: r.count ?? NO_STAFF_DETAIL.count,
      fights: r.fights ?? NO_STAFF_DETAIL.fights,
      hidden,
    };
  if (r.kind === "hold")
    return { id, campaignId, strongholdId, kind: "hold", defences: r.defences ?? [], hidden };
  return {
    id,
    campaignId,
    strongholdId,
    kind: "facility",
    description: r.description,
    rules: r.rules,
    requirements: r.requirements,
    staffing: r.staffing,
    imageAssetId: r.imageAssetId,
    incomeTimes: r.incomeTimes,
    incomeDays: r.incomeDays,
    bonus: r.bonus ?? null,
    daysDone: r.daysDone,
    hidden,
    bonusHidden: r.bonusHidden,
  };
}

/** The lazy `"ids"` provider; the registry's filter does campaign and visibility. */
export function detailsByIds(db: Reader, ids: readonly string[]): StrongholdDetailRecord[] {
  if (ids.length === 0) return [];
  return db
    .select()
    .from(strongholdDetail)
    .where(inArray(strongholdDetail.id, [...ids]))
    .all()
    .map(toRecord);
}

export function listDetails(db: Reader, campaignId: string): StrongholdDetailRecord[] {
  return db
    .select()
    .from(strongholdDetail)
    .where(eq(strongholdDetail.campaignId, campaignId))
    .all()
    .map(toRecord);
}

export function detailsOf(db: Reader, strongholdId: string): StrongholdDetailRecord[] {
  return db
    .select()
    .from(strongholdDetail)
    .where(eq(strongholdDetail.strongholdId, strongholdId))
    .all()
    .map(toRecord);
}

const change = (
  before: StrongholdDetailRecord | null,
  after: StrongholdDetailRecord | null,
): RecordChange => ({
  type: STRONGHOLD_DETAIL_TYPE,
  id: (after ?? before)?.id as string,
  before,
  after,
});

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const hiddenIn = (hold: StrongholdRecord, list: "facilities" | "staff", id: string): boolean =>
  hold.dmOnly ||
  (hold[list] as { id: string; dmOnly: boolean }[]).some((r) => r.id === id && r.dmOnly);

const bonusHiddenIn = (hold: StrongholdRecord, d: Pick<FacilityDetail, "bonus">): boolean =>
  !!d.bonus?.facilityId && hiddenIn(hold, "facilities", d.bonus.facilityId);

const NO_ROOM = { ...NO_FACILITY_DETAIL, daysDone: null };
const EMPTY = { facility: NO_ROOM, staff: NO_STAFF_DETAIL, hold: { defences: [] } };
const COLUMNS = { ...NO_ROOM, ...NO_STAFF_DETAIL, defences: null };

/** Writes one detail; the defaults drop the row, so "no row" stays the one form of "no details". */
function put(env: CommandEnv, after: StrongholdDetailRecord): RecordChange[] {
  const before = detailsByIds(env.tx, [after.id])[0] ?? null;
  const { id, campaignId, strongholdId, kind, hidden, ...rest } = after;
  const { bonusHidden = false, ...fields } = rest as typeof rest & { bonusHidden?: boolean };
  if (same(fields, EMPTY[kind])) {
    if (!before) return [];
    env.tx.delete(strongholdDetail).where(eq(strongholdDetail.id, id)).run();
    return [change(before, null)];
  }
  if (same(before, after)) return [];
  const row = { ...COLUMNS, ...fields, id, campaignId, strongholdId, kind, hidden, bonusHidden };
  if (before) env.tx.update(strongholdDetail).set(row).where(eq(strongholdDetail.id, id)).run();
  else env.tx.insert(strongholdDetail).values(row).run();
  return [change(before, after)];
}

/**
 * FR-HREP-01, -03: a room's details; the image and the bonus's room must exist. `daysDone` isn't
 * the editors' to write: it stays as stored.
 */
export function saveFacilityDetail(
  env: CommandEnv,
  hold: StrongholdRecord,
  id: string,
  input: FacilityDetailInput,
): RecordChange[] {
  if (input.imageAssetId !== null) requireAsset(env, input.imageAssetId);
  const target = input.bonus?.facilityId ?? null;
  if (target !== null && !hold.facilities.some((f) => f.id === target))
    throw notFound(BONUS_ROOM_GONE);
  const { description, rules, requirements, staffing } = input;
  const { imageAssetId, incomeTimes, incomeDays, bonus } = input;
  const stored = detailsByIds(env.tx, [id])[0];
  const after: FacilityDetail = {
    id,
    campaignId: hold.campaignId,
    strongholdId: hold.id,
    kind: "facility",
    description,
    rules,
    requirements,
    staffing,
    imageAssetId,
    incomeTimes,
    incomeDays,
    bonus,
    daysDone: stored?.kind === "facility" ? stored.daysDone : null,
    hidden: hiddenIn(hold, "facilities", id),
    bonusHidden: bonusHiddenIn(hold, { bonus }),
  };
  return put(env, after);
}

/** FR-HREP-02, -03: a staff member's details; the creature is a custom one of the campaign. */
export function saveStaffDetail(
  env: CommandEnv,
  hold: StrongholdRecord,
  id: string,
  { about, creatureId, count, fights }: StaffDetailInput,
): RecordChange[] {
  if (creatureId !== null) {
    const found = env.tx
      .select({ id: entity.id })
      .from(entity)
      .where(
        and(
          eq(entity.id, creatureId),
          eq(entity.campaignId, hold.campaignId),
          eq(entity.kind, "monster"),
        ),
      )
      .get();
    if (!found) throw notFound(NO_CREATURE);
  }
  const after: StaffDetail = {
    id,
    campaignId: hold.campaignId,
    strongholdId: hold.id,
    kind: "staff",
    about,
    creatureId,
    count,
    fights,
    hidden: hiddenIn(hold, "staff", id),
  };
  return put(env, after);
}

/**
 * FR-HREP-35, -37: after a HOLD command wrote `hold`, brings its details in step: the DM-only
 * copies, a bonus whose room is gone, the days of a room no longer building (FR-HREP-13), the row
 * of a removed room or staff member. `moved`: bonuses for one room go to another (FR-HREP-12).
 */
export function refreshDetails(
  env: CommandEnv,
  hold: StrongholdRecord,
  moved?: { from: string; to: string },
): RecordChange[] {
  return detailsOf(env.tx, hold.id).flatMap((d) => {
    if (d.kind === "hold") return putDefences(env, hold, d.defences, moved);
    const list = d.kind === "facility" ? "facilities" : "staff";
    if (!(hold[list] as { id: string }[]).some((r) => r.id === d.id)) {
      env.tx.delete(strongholdDetail).where(eq(strongholdDetail.id, d.id)).run();
      return [change(d, null)];
    }
    const hidden = hiddenIn(hold, list, d.id);
    if (d.kind === "staff") return put(env, { ...d, hidden });
    const had = d.bonus?.facilityId ?? null;
    const target = moved && had === moved.from ? moved.to : had;
    const gone = target !== null && !hold.facilities.some((f) => f.id === target);
    const bonus = d.bonus && !gone ? { ...d.bonus, facilityId: target } : null;
    const building = hold.facilities.some((f) => f.id === d.id && f.state === "building");
    const daysDone = building ? d.daysDone : null;
    return put(env, { ...d, bonus, daysDone, hidden, bonusHidden: bonusHiddenIn(hold, { bonus }) });
  });
}

/**
 * FR-HREP-48: the stronghold's defences, whole; the improving room must be there (one that went
 * takes the improvement along), and players' copies follow it.
 */
export function putDefences(
  env: CommandEnv,
  hold: StrongholdRecord,
  rows: readonly Omit<Defence, "betterHidden">[],
  moved?: { from: string; to: string },
): RecordChange[] {
  const defences = rows.map(({ id, name, count, stats, notes, better: b, dmOnly }): Defence => {
    const facilityId = b && moved && b.facilityId === moved.from ? moved.to : b?.facilityId;
    const there = hold.facilities.some((f) => f.id === facilityId);
    const better = b && facilityId && there ? { facilityId, stats: b.stats } : null;
    const betterHidden = better !== null && hiddenIn(hold, "facilities", better.facilityId);
    return { id, name, count, stats, notes, better, dmOnly, betterHidden };
  });
  const after: HoldDetail = {
    id: hold.id,
    campaignId: hold.campaignId,
    strongholdId: hold.id,
    kind: "hold",
    defences,
    hidden: hold.dmOnly,
  };
  return put(env, after);
}

/** The days of work done on a room that is building (FR-HREP-10); `hold` as it is now. */
export function putDaysDone(
  env: CommandEnv,
  hold: StrongholdRecord,
  id: string,
  daysDone: number,
): RecordChange[] {
  const stored = detailsByIds(env.tx, [id])[0];
  if (stored?.kind === "facility") return put(env, { ...stored, daysDone });
  const after: FacilityDetail = {
    ...NO_FACILITY_DETAIL,
    id,
    campaignId: hold.campaignId,
    strongholdId: hold.id,
    kind: "facility",
    daysDone,
    hidden: hiddenIn(hold, "facilities", id),
    bonusHidden: false,
  };
  return put(env, after);
}

/** With the stronghold (FR-HOLD-19): every detail goes, before its row does. */
export function deleteDetails(env: CommandEnv, strongholdId: string): RecordChange[] {
  const rows = detailsOf(env.tx, strongholdId);
  env.tx.delete(strongholdDetail).where(eq(strongholdDetail.strongholdId, strongholdId)).run();
  return rows.map((r) => change(r, null));
}

/** FR-HREP-02: a deleted creature empties the link (in `entities.delete`'s transaction). */
export function unlinkCreature(env: CommandEnv, creatureId: string): RecordChange[] {
  return env.tx
    .select()
    .from(strongholdDetail)
    .where(eq(strongholdDetail.creatureId, creatureId))
    .all()
    .map(toRecord)
    .flatMap((d) => (d.kind === "staff" ? put(env, { ...d, creatureId: null }) : []));
}
