// Internal commands for the fixture loader only (no route, no WS intent; as dice-extras'
// `setLookFor`). A fixture step can name records it created (`r.id`) but not the facilities inside
// a stronghold (JSON leaves, FR-HOLD-01), so these take a facility **by name** and then run the
// real command logic unchanged: `hold.saveFacility` (replaces, details), `hold.saveStaff` (works
// in, details), `rem.save` (facility link). Unknown name → `not_found`.
import {
  type SaveReminderIntent,
  SaveReminderIntent as SaveReminderSchema,
} from "@shared/reminders/schemas";
import { DefenceInput } from "@shared/strongholds/defences";
import { FacilityDetailInput, StaffDetailInput } from "@shared/strongholds/details";
import { PlanInput, reportTotals } from "@shared/strongholds/reports";
import { FACILITY_GONE, FacilityInput, STAFF_GONE, StaffInput } from "@shared/strongholds/schemas";
import { z } from "zod";
import { type CommandEnv, defineCommand } from "../../commands/commands";
import { invalid, notFound, zodIssues } from "../../commands/errors";
import { saveReminder } from "../reminders/commands";
import { campaignOf } from "../scenes-map/rows";
import { emitUpdated, loadHold, saveFacilityIn, saveStaffIn } from "./commands";
import { saveDefenceIn } from "./defences";
import { putDaysDone } from "./details";
import { approveReport, editReport, makeReport, savePlan, saveReportLine } from "./reports";
import { bodiesByIds } from "./reports-rows";
import { getStronghold } from "./rows";

const Id = z.string().min(1).max(64);

function facilityIdByName(env: CommandEnv, strongholdId: string, name: string): string {
  const hold = getStronghold(env.tx, campaignOf(env.actor), strongholdId);
  const f = hold?.facilities.find((x) => x.name === name);
  if (!f) throw notFound(FACILITY_GONE);
  return f.id;
}

/** `hold.saveFacility` with `replaces` = another facility's name. */
export const saveFacilityByName = defineCommand({
  name: "hold.saveFacilityByName",
  input: z.strictObject({
    strongholdId: Id,
    replaces: z.string().min(1).optional(),
    facility: FacilityInput,
  }),
  execute({ strongholdId, replaces, facility }, env) {
    const replacesId =
      replaces === undefined ? facility.replacesId : facilityIdByName(env, strongholdId, replaces);
    return saveFacilityIn(env, strongholdId, { ...facility, replacesId });
  },
});

/** `hold.saveStaff` with `worksIn` = a facility's name. */
export const saveStaffByName = defineCommand({
  name: "hold.saveStaffByName",
  input: z.strictObject({
    strongholdId: Id,
    worksIn: z.string().min(1).optional(),
    staff: StaffInput,
  }),
  execute({ strongholdId, worksIn, staff }, env) {
    const facilityId =
      worksIn === undefined ? staff.facilityId : facilityIdByName(env, strongholdId, worksIn);
    return saveStaffIn(env, strongholdId, { ...staff, facilityId });
  },
});

/** `hold.saveFacility` with only `detail` changed; `bonusFor` = the bonus's room by name. */
export const saveFacilityDetailByName = defineCommand({
  name: "hold.saveFacilityDetailByName",
  input: z.strictObject({
    strongholdId: Id,
    room: z.string().min(1),
    detail: FacilityDetailInput,
    bonusFor: z.string().min(1).optional(),
  }),
  execute({ strongholdId, room, detail, bonusFor }, env) {
    const id = facilityIdByName(env, strongholdId, room);
    const hold = getStronghold(env.tx, campaignOf(env.actor), strongholdId);
    const facility = hold?.facilities.find((f) => f.id === id);
    if (!facility) throw notFound(FACILITY_GONE);
    const bonus =
      detail.bonus && bonusFor !== undefined
        ? { ...detail.bonus, facilityId: facilityIdByName(env, strongholdId, bonusFor) }
        : detail.bonus;
    return saveFacilityIn(env, strongholdId, facility, { ...detail, bonus });
  },
});

/** FR-HREP-10: days of work done on a building room; nothing but passing days writes them. */
export const saveDaysDoneByName = defineCommand({
  name: "hold.saveDaysDoneByName",
  input: z.strictObject({ strongholdId: Id, room: z.string().min(1), daysDone: z.int().min(0) }),
  execute({ strongholdId, room, daysDone }, env) {
    const facilityId = facilityIdByName(env, strongholdId, room);
    const hold = loadHold(env, campaignOf(env.actor), strongholdId);
    emitUpdated(
      env,
      { strongholdId, part: "facility", facilityId },
      putDaysDone(env, hold, facilityId, daysDone),
    );
  },
});

/** `hold.saveStaff` with only `detail` changed. */
export const saveStaffDetailByName = defineCommand({
  name: "hold.saveStaffDetailByName",
  input: z.strictObject({ strongholdId: Id, member: z.string().min(1), detail: StaffDetailInput }),
  execute({ strongholdId, member, detail }, env) {
    const hold = getStronghold(env.tx, campaignOf(env.actor), strongholdId);
    const staff = hold?.staff.find((m) => m.name === member);
    if (!staff) throw notFound(STAFF_GONE);
    return saveStaffIn(env, strongholdId, staff, detail);
  },
});

/** `hold.saveDefence` with `betterWith` = the improving room's name and the stats it brings. */
export const saveDefenceByName = defineCommand({
  name: "hold.saveDefenceByName",
  input: z.strictObject({
    strongholdId: Id,
    defence: DefenceInput,
    betterWith: z.strictObject({ room: z.string().min(1), stats: z.string().min(1) }).optional(),
  }),
  execute({ strongholdId, defence, betterWith }, env) {
    const better = betterWith && {
      facilityId: facilityIdByName(env, strongholdId, betterWith.room),
      stats: betterWith.stats,
    };
    return saveDefenceIn(env, strongholdId, better ? { ...defence, better } : defence);
  },
});

/** `hold.savePlan` with the steward by name. */
export const savePlanByName = defineCommand({
  name: "hold.savePlanByName",
  input: z.strictObject({ strongholdId: Id, steward: z.string().min(1), plan: PlanInput }),
  execute({ strongholdId, steward, plan }, env) {
    const hold = getStronghold(env.tx, campaignOf(env.actor), strongholdId);
    const member = hold?.staff.find((m) => m.name === steward);
    if (!member) throw notFound(STAFF_GONE);
    savePlan.execute({ strongholdId, plan: { ...plan, stewardId: member.id } }, env);
  },
});

/** A 30-day report made, its lines typed by label, and approved. */
export const approvedReportByName = defineCommand({
  name: "hold.approvedReportByName",
  input: z.strictObject({
    strongholdId: Id,
    when: z.string(),
    text: z.string().min(1),
    typed: z.record(z.string(), z.int().min(0)),
  }),
  execute({ strongholdId, when, text, typed }, env) {
    const { reportId } = makeReport.execute({ strongholdId, days: 30, when }, env);
    const body = () => bodiesByIds(env.tx, [reportId])[0];
    for (const l of body()?.lines ?? [])
      if (typed[l.label] !== undefined)
        saveReportLine.execute({ reportId, line: { id: l.id, typed: typed[l.label] } }, env);
    editReport.execute({ reportId, text }, env);
    const { net } = reportTotals(body()?.lines ?? [], body()?.sharePercent ?? 0);
    approveReport.execute({ reportId, net }, env);
  },
});

/** `rem.save` (DM) linked to `facility` (a name) of `reminder.strongholdId`. */
export const saveReminderByName = defineCommand({
  name: "rem.saveByName",
  input: z.strictObject({
    facility: z.string().min(1),
    reminder: z.custom<SaveReminderIntent & { strongholdId: string }>(
      (v) => typeof v === "object" && v !== null,
    ),
  }),
  execute({ facility, reminder }, env) {
    const facilityId = facilityIdByName(env, reminder.strongholdId, facility);
    const parsed = SaveReminderSchema.safeParse({ ...reminder, facilityId });
    if (!parsed.success) throw invalid("Invalid reminder", zodIssues(parsed.error));
    return saveReminder.execute(parsed.data, env);
  },
});
