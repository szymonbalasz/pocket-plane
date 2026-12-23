// Room and staff details (HREP §6.1, §6.5): rows ↔ records, and the writes the HOLD commands make in
// their own transaction. Nothing here emits: the changes ride on the caller's event.
import {
  type FacilityDetail,
  type FacilityDetailInput,
  NO_FACILITY_DETAIL,
  NO_STAFF_DETAIL,
  STRONGHOLD_DETAIL_TYPE,
  type StaffDetail,
  type StaffDetailInput,
  type StrongholdDetailRecord,
} from "@shared/strongholds/details";
import { FACILITY_GONE, type StrongholdRecord } from "@shared/strongholds/schemas";
import { and, eq, inArray } from "drizzle-orm";
import type { CommandEnv } from "../../commands/commands";
import { invalid, notFound } from "../../commands/errors";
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
      hidden,
    };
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

const COLUMNS = { ...NO_FACILITY_DETAIL, ...NO_STAFF_DETAIL };

/** Writes one detail; the defaults drop the row, so "no row" stays the one form of "no details". */
function put(env: CommandEnv, after: StrongholdDetailRecord): RecordChange[] {
  const before = detailsByIds(env.tx, [after.id])[0] ?? null;
  const { id, campaignId, strongholdId, kind, hidden, ...rest } = after;
  const { bonusHidden = false, ...fields } = rest as typeof rest & { bonusHidden?: boolean };
  const empty = same(fields, kind === "facility" ? NO_FACILITY_DETAIL : NO_STAFF_DETAIL);
  if (empty) {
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

/** FR-HREP-01, -03: a room's details; the image and the bonus's room must exist. */
export function saveFacilityDetail(
  env: CommandEnv,
  hold: StrongholdRecord,
  id: string,
  input: FacilityDetailInput,
): RecordChange[] {
  if (input.imageAssetId !== null) requireAsset(env, input.imageAssetId);
  const target = input.bonus?.facilityId ?? null;
  if (target === id) throw invalid("A room can't have a bonus for itself alone");
  if (target !== null && !hold.facilities.some((f) => f.id === target))
    throw notFound(FACILITY_GONE);
  const { description, rules, requirements, staffing } = input;
  const { imageAssetId, incomeTimes, incomeDays, bonus } = input;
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
  { about, creatureId }: StaffDetailInput,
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
    hidden: hiddenIn(hold, "staff", id),
  };
  return put(env, after);
}

/**
 * FR-HREP-35, -37: after a HOLD command wrote `hold`, brings its details in step: the DM-only
 * copies, a bonus whose room is gone, the row of a removed room or staff member.
 */
export function refreshDetails(env: CommandEnv, hold: StrongholdRecord): RecordChange[] {
  return detailsOf(env.tx, hold.id).flatMap((d) => {
    const list = d.kind === "facility" ? "facilities" : "staff";
    if (!(hold[list] as { id: string }[]).some((r) => r.id === d.id)) {
      env.tx.delete(strongholdDetail).where(eq(strongholdDetail.id, d.id)).run();
      return [change(d, null)];
    }
    const hidden = hiddenIn(hold, list, d.id);
    if (d.kind === "staff") return put(env, { ...d, hidden });
    const target = d.bonus?.facilityId ?? null;
    const gone = target !== null && !hold.facilities.some((f) => f.id === target);
    const bonus = gone ? null : d.bonus;
    return put(env, { ...d, bonus, hidden, bonusHidden: bonusHiddenIn(hold, { bonus }) });
  });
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
