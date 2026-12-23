// Stronghold tools (HREP §6.6 slice 1, FR-HREP-38 – -40, -43) over the clients' own intents. None
// removes a room, staff member, reminder, item or stronghold, and none rolls income: the DM does.
import {
  AddItemResult,
  ItemName,
  ItemNotes,
  ItemQty,
  PARTY_ITEM_TYPE,
  PartyItemRecord,
} from "@shared/party-board/schemas";
import {
  COINS,
  hasCoins,
  MoveCoin,
  MoveText,
  STORES_COIN_TYPE,
  StoresCoinRecord,
} from "@shared/party-loot/schemas";
import { MAX_LOAD_IDS } from "@shared/protocol/lazy";
import {
  REMINDER_SOURCE_MAX,
  REMINDER_TYPE,
  ReminderRecord,
  ReminderResult,
  SaveReminderIntent,
} from "@shared/reminders/schemas";
import {
  finishProblem,
  payProblem,
  replacedRoom,
  startProblem,
} from "@shared/strongholds/building";
import { DEFENCES_MAX, DefenceInput, defenceStats } from "@shared/strongholds/defences";
import {
  bonusSources,
  bonusSum,
  countOf,
  daysDoneOf,
  defencesOf,
  FacilityDetailInput,
  NO_FACILITY_DETAIL,
  NO_STAFF_DETAIL,
  STRONGHOLD_DETAIL_TYPE,
  StaffDetailInput,
  StrongholdDetailRecord,
} from "@shared/strongholds/details";
import { moneyOf } from "@shared/strongholds/money";
import {
  DefenceResult,
  FACILITIES_MAX,
  FacilityInput,
  FacilityResult,
  limitMessage,
  STAFF_MAX,
  STRONGHOLD_TYPE,
  STRONGHOLDS_MAX,
  StaffInput,
  StaffResult,
  StartWorkIntent,
  StrongholdRecord,
  StrongholdResult,
  UpdateStrongholdIntent,
} from "@shared/strongholds/schemas";
import { z } from "zod";
import type { AllowedIntent, WsSession } from "../client";
import { AgentError } from "../errors";
import type { PlanContext } from "../plan";
import { defineTool, registerTools } from "./registry";

const Id = z.string().min(1).max(64);

const NO_HOLD = (id: string) => `No stronghold ${id}: find ids with strongholds_list`;
const NO_ROOM = (id: string) => `No room ${id} in this stronghold: see stronghold_get`;
const NO_STAFF = (id: string) => `No staff member ${id} in this stronghold: see stronghold_get`;
const NO_DEFENCE = (id: string) => `No defence ${id} in this stronghold: see stronghold_get`;
const NO_REMINDER = (id: string) => `No reminder ${id} on this stronghold: see stronghold_get`;

/** Every field of a full-replacement input made optional, without its default: absent = as stored. */
type Patch<S extends z.ZodRawShape> = {
  [K in keyof S]: z.ZodOptional<S[K] extends z.ZodDefault<infer I> ? I : S[K]>;
};
const patchOf = <S extends z.ZodRawShape>(shape: S): Patch<S> =>
  Object.fromEntries(
    Object.entries(shape).map(([k, f]) => [
      k,
      ((f instanceof z.ZodDefault ? f.unwrap() : f) as z.ZodType).optional(),
    ]),
  ) as unknown as Patch<S>;

/** The given fields of `keys` only; undefined when there are none. */
function pick(from: Record<string, unknown>, keys: readonly string[]) {
  const given = keys.filter((k) => from[k] !== undefined).map((k) => [k, from[k]]);
  return given.length > 0 ? Object.fromEntries(given) : undefined;
}
const changed = (from: object) =>
  Object.entries(from)
    .filter(([k, v]) => k !== "id" && v !== undefined)
    .map(([k]) => k)
    .join(", ");

// ---- reads ----

async function holdOf(s: WsSession, id: string): Promise<StrongholdRecord> {
  const hold = (await s.load(STRONGHOLD_TYPE, StrongholdRecord)).find((h) => h.id === id);
  if (!hold) throw new AgentError("not_found", NO_HOLD(id));
  return hold;
}

/** `sync.load` takes 50 ids; a full stronghold has 64 rooms and staff. */
async function detailsFor(s: WsSession, ids: readonly string[]) {
  const out: StrongholdDetailRecord[] = [];
  for (let i = 0; i < ids.length; i += MAX_LOAD_IDS) {
    const part = ids.slice(i, i + MAX_LOAD_IDS);
    out.push(...(await s.load(STRONGHOLD_DETAIL_TYPE, StrongholdDetailRecord, part)));
  }
  return out;
}

const coinsIn = (s: WsSession, id: string) => {
  const row = s.records(STORES_COIN_TYPE, StoresCoinRecord).find((r) => r.strongholdId === id);
  return Object.fromEntries(COINS.map((k) => [k, row?.[k] ?? 0]));
};

function moraleOf(hold: StrongholdRecord, details: readonly StrongholdDetailRecord[]) {
  const from = bonusSources(hold.facilities, details, null);
  return { percent: bonusSum(from), from: from.map((x) => ({ room: x.name, percent: x.percent })) };
}

function roomView(hold: StrongholdRecord, details: readonly StrongholdDetailRecord[], id: string) {
  const room = hold.facilities.find((f) => f.id === id);
  if (!room) throw new AgentError("not_found", NO_ROOM(id));
  const d = details.find((x) => x.id === id);
  const own = d?.kind === "facility" ? pick(d, Object.keys(NO_FACILITY_DETAIL)) : undefined;
  const daysDone = daysDoneOf(room, d?.kind === "facility" ? d : undefined);
  return { ...room, ...NO_FACILITY_DETAIL, ...own, daysDone };
}

function staffView(hold: StrongholdRecord, details: readonly StrongholdDetailRecord[], id: string) {
  const member = hold.staff.find((m) => m.id === id);
  if (!member) throw new AgentError("not_found", NO_STAFF(id));
  const d = details.find((x) => x.id === id);
  const own = d?.kind === "staff" ? pick(d, Object.keys(NO_STAFF_DETAIL)) : undefined;
  return { ...member, ...NO_STAFF_DETAIL, ...own };
}

/** The defences as stored, with the stats in force now (an improving room may be built or not). */
const defenceViews = (hold: StrongholdRecord, details: readonly StrongholdDetailRecord[]) =>
  defencesOf(details, hold.id).map((d) => {
    const { betterHidden: _b, ...own } = { betterHidden: false, ...d };
    return { ...own, statsNow: defenceStats(d, hold.facilities).stats };
  });

function moneyView(hold: StrongholdRecord, details: readonly StrongholdDetailRecord[]) {
  const { income, costs, costsPerDay } = moneyOf(hold, details);
  return { averageIncome: income, costs, left: income - costs, costsPerDay };
}

const reminderView = (r: ReminderRecord) => ({
  id: r.id,
  facilityId: r.facilityId,
  characterId: r.characterId,
  text: r.text,
  source: r.source,
  rolls: r.rolls,
  dmOnly: r.dmOnly,
});

const headerOf = ({
  campaignId: _c,
  seq: _s,
  facilities: _f,
  staff: _m,
  ...rest
}: StrongholdRecord) => rest;

async function storesItems(s: WsSession, id: string) {
  return (await s.load(PARTY_ITEM_TYPE, PartyItemRecord))
    .filter((i) => i.strongholdId === id)
    .map((i) => ({
      itemId: i.id,
      name: i.name,
      qty: i.qty,
      notes: i.notes,
      dmOnly: i.dmOnly === true,
    }));
}

const strongholdsList = defineTool({
  name: "strongholds_list",
  description:
    "List the active campaign's strongholds: {id, name, dmOnly, defenders, rooms: [{id, name, " +
    "state, dmOnly}], staff (how many people), morale: {percent, from}, coins (in its Stores)}. A dmOnly " +
    "stronghold or room is unknown to the players: never tell them about it.",
  input: z.strictObject({}),
  write: false,
  run: ({ caller }) =>
    caller.ws({}, async (s) => {
      const holds = await s.load(STRONGHOLD_TYPE, StrongholdRecord);
      const strongholds = [];
      for (const h of holds) {
        const details = await detailsFor(
          s,
          [...h.facilities, ...h.staff].map((r) => r.id),
        );
        strongholds.push({
          id: h.id,
          name: h.name,
          dmOnly: h.dmOnly,
          defenders: h.defenders,
          rooms: h.facilities.map(({ id, name, state, dmOnly }) => ({ id, name, state, dmOnly })),
          staff: h.staff.reduce((n, m) => n + countOf(details, m.id), 0),
          morale: moraleOf(h, details),
          coins: coinsIn(s, h.id),
        });
      }
      return { campaign: s.campaign, strongholds };
    }),
});

const strongholdGet = defineTool({
  name: "stronghold_get",
  description:
    "One stronghold whole: its header and notes, every room and staff member with their details, " +
    "morale, `money` (30 days: average income, upkeep and wages, what is left), `defences` " +
    "(`statsNow` = the stats in force), what its Stores hold (coins, items) and the reminders " +
    "linked to it.",
  input: z.strictObject({ id: Id }),
  write: false,
  run: ({ caller }, { id }) =>
    caller.ws({}, async (s) => {
      const hold = await holdOf(s, id);
      const details = await detailsFor(
        s,
        [hold, ...hold.facilities, ...hold.staff].map((r) => r.id),
      );
      const reminders = await s.load(REMINDER_TYPE, ReminderRecord);
      return {
        campaign: s.campaign,
        stronghold: {
          ...headerOf(hold),
          morale: moraleOf(hold, details),
          rooms: hold.facilities.map((f) => roomView(hold, details, f.id)),
          staff: hold.staff.map((m) => staffView(hold, details, m.id)),
          money: moneyView(hold, details),
          defences: defenceViews(hold, details),
          stores: { coins: coinsIn(s, id), items: await storesItems(s, id) },
          reminders: reminders.filter((r) => r.strongholdId === id).map(reminderView),
        },
      };
    }),
});

// ---- plan_check ----

async function planHold(ctx: PlanContext, id: string): Promise<StrongholdRecord | null> {
  const hold = (await ctx.world.strongholds()).find((h) => h.id === id);
  if (!hold) ctx.issue(["id"], NO_HOLD(id));
  return hold ?? null;
}

const planRoom = (
  ctx: PlanContext,
  hold: StrongholdRecord,
  id: string | null | undefined,
  path: string[],
) => {
  if (id && !hold.facilities.some((f) => f.id === id)) ctx.issue(path, NO_ROOM(id));
};

/** The cap over what is there and what earlier calls of the plan add. */
function planCap(ctx: PlanContext, key: string, has: number, max: number, what: string) {
  const planned = ctx.planned<true>(key);
  planned.push(true);
  if (has + planned.length > max) ctx.issue([], limitMessage(what, max));
}

// ---- writes ----

const { strongholdId: _hold, ...headerShape } = UpdateStrongholdIntent.shape;
const SaveInput = z
  .strictObject({ id: Id.optional(), ...headerShape })
  .refine((v) => v.id !== undefined || v.name !== undefined, {
    message: "A new stronghold needs a name",
    path: ["name"],
  })
  .refine((v) => Object.keys(v).some((k) => k !== "id"), "Give a field to change");

const strongholdSave = defineTool({
  name: "stronghold_save",
  description:
    "Make a stronghold (no `id`; `name` needed) or change one (`id` from strongholds_list; what " +
    "you leave out stays). A new one is DM only until `dmOnly: false`: show it to the players only " +
    "when the DM asks. `notes` (≤ 4 000) and `defenders` can be hidden on their own with " +
    "`notesDmOnly` and `defendersDmOnly`. Check strongholds_list before making one.",
  input: SaveInput,
  write: true,
  run: ({ caller }, { id, ...patch }) =>
    caller.ws({ write: true }, async (s) => {
      let strongholdId = id;
      let rest: Record<string, unknown> = patch;
      if (strongholdId === undefined) {
        const { name, ...more } = patch;
        rest = more;
        strongholdId = answer(
          StrongholdResult,
          await s.intent("hold.create", { name }),
          "hold.create",
        ).strongholdId;
      }
      if (Object.values(rest).some((v) => v !== undefined))
        await s.intent("hold.update", { strongholdId, ...rest });
      return { campaign: s.campaign, stronghold: headerOf(await holdOf(s, strongholdId)) };
    }),
  async plan(ctx, { id, ...patch }) {
    const holds = await ctx.world.strongholds();
    const hold = id === undefined ? null : await planHold(ctx, id);
    if (patch.name !== undefined) {
      const others = holds.filter((h) => h.id !== id).map((h) => h.name);
      ctx.claimName("stronghold", patch.name, ["name"], others);
    }
    if (id === undefined) {
      planCap(ctx, "strongholds", holds.length, STRONGHOLDS_MAX, "Stronghold");
      const seen = patch.dmOnly === false ? "shown to players" : "DM only";
      return `stronghold_save: new "${patch.name}", ${seen}`;
    }
    if (!hold) return "stronghold_save: nothing (no such stronghold)";
    const flip =
      patch.dmOnly === undefined || patch.dmOnly === hold.dmOnly
        ? ""
        : patch.dmOnly
          ? "; players lose sight of it"
          : "; players see it from now on";
    return `stronghold_save: "${hold.name}": ${changed(patch)}${flip}`;
  },
});

function answer<S extends z.ZodType>(
  schema: S,
  value: unknown,
  intent: AllowedIntent,
): z.output<S> {
  const r = schema.safeParse(value);
  if (!r.success) throw new AgentError("internal", `Unexpected ${intent} answer.`);
  return r.data;
}

const facilityKeys = Object.keys(FacilityInput.shape);
const facilityDetailKeys = Object.keys(FacilityDetailInput.shape);
const RoomPatch = z
  .strictObject({
    ...patchOf(FacilityInput.shape),
    ...patchOf(FacilityDetailInput.shape),
  })
  .refine((v) => v.id !== undefined || (v.name !== undefined && v.state !== undefined), {
    message: "A new room needs a name and a state",
    path: ["name"],
  });

const putRoom = defineTool({
  name: "stronghold_put_room",
  description:
    "Add a room to stronghold `id`, or change one (`room.id`; what you leave out stays). `state`: " +
    "planned | building | built | replaced. `cost` gp to build, `buildDays`, `upkeep` gp a day. " +
    "Income is `incomeDice` × `incomeTimes` gp every `incomeDays` days (1d4 × 90 every 30). `effect` " +
    "(≤ 600) is the short text in the list; the room's card shows `description` (≤ 600, what it " +
    "looks like), `rules` (≤ 2 000, its whole rules text), `requirements`, `staffing` and one " +
    "picture `imageAssetId` (from asset_upload or assets_list). `bonus` {percent, facilityId: null = " +
    "every room with income, or one other room's id} adds to income while this room is built. An " +
    "upgrade is a new, planned room whose `replacesId` is the old one: start and finish it with " +
    "stronghold_build. Setting `state` here pays nothing and replaces nothing. Players see it at " +
    "once unless `dmOnly`.",
  input: z.strictObject({ id: Id, room: RoomPatch }),
  write: true,
  run: ({ caller }, { id, room }) =>
    caller.ws({ write: true }, async (s) => {
      let hold = await holdOf(s, id);
      const stored =
        room.id === undefined ? undefined : hold.facilities.find((f) => f.id === room.id);
      if (room.id !== undefined && !stored) throw new AgentError("not_found", NO_ROOM(room.id));
      const set = pick(room, facilityDetailKeys);
      const before =
        set && stored
          ? pick(roomView(hold, await detailsFor(s, [stored.id]), stored.id), facilityDetailKeys)
          : {};
      const { facilityId } = answer(
        FacilityResult,
        await s.intent("hold.saveFacility", {
          strongholdId: id,
          facility: { ...stored, ...pick(room, facilityKeys) },
          ...(set ? { detail: { ...before, ...set } } : {}),
        }),
        "hold.saveFacility",
      );
      hold = await holdOf(s, id);
      return {
        campaign: s.campaign,
        room: roomView(hold, await detailsFor(s, [facilityId]), facilityId),
      };
    }),
  async plan(ctx, { id, room }) {
    const hold = await planHold(ctx, id);
    if (!hold) return "stronghold_put_room: nothing (no such stronghold)";
    planRoom(ctx, hold, room.replacesId, ["room", "replacesId"]);
    planRoom(ctx, hold, room.bonus?.facilityId, ["room", "bonus", "facilityId"]);
    if (room.id === undefined) {
      planCap(ctx, `rooms:${id}`, hold.facilities.length, FACILITIES_MAX, "Facility");
      const again = hold.facilities.some((f) => f.name.toLowerCase() === room.name?.toLowerCase());
      return (
        `stronghold_put_room: "${hold.name}": new room "${room.name}", ${room.state}` +
        `${room.dmOnly ? ", DM only" : ""}${again ? " (there is already a room with this name)" : ""}`
      );
    }
    planRoom(ctx, hold, room.id, ["room", "id"]);
    const was = hold.facilities.find((f) => f.id === room.id);
    return `stronghold_put_room: "${hold.name}": ${was?.name ?? room.id}: ${changed(room)}`;
  },
});

const staffKeys = Object.keys(StaffInput.shape);
const staffDetailKeys = Object.keys(StaffDetailInput.shape);
const StaffPatch = z
  .strictObject({ ...patchOf(StaffInput.shape), ...patchOf(StaffDetailInput.shape) })
  .refine((v) => v.id !== undefined || v.name !== undefined, {
    message: "A new staff member needs a name",
    path: ["name"],
  });

const putStaff = defineTool({
  name: "stronghold_put_staff",
  description:
    "Add someone to stronghold `id`'s staff, or change them (`staff.id`; what you leave out stays): " +
    "`name`, `role`, `count` (a group in one row: 10 guards), `wage` gp a day for each, `notes` (≤ 200, one line in the list), `about` (≤ 2 000, the " +
    "whole text), `facilityId` the room they work in, `fights` (they can fight in its defence). They need no creature; `creatureId` links a " +
    "custom one, for the DM only. Players read name, role, wage, notes and about unless `dmOnly`: " +
    "secrets don't go there.",
  input: z.strictObject({ id: Id, staff: StaffPatch }),
  write: true,
  run: ({ caller }, { id, staff }) =>
    caller.ws({ write: true }, async (s) => {
      let hold = await holdOf(s, id);
      const stored = staff.id === undefined ? undefined : hold.staff.find((m) => m.id === staff.id);
      if (staff.id !== undefined && !stored) throw new AgentError("not_found", NO_STAFF(staff.id));
      const set = pick(staff, staffDetailKeys);
      const before =
        set && stored
          ? pick(staffView(hold, await detailsFor(s, [stored.id]), stored.id), staffDetailKeys)
          : {};
      const { staffId } = answer(
        StaffResult,
        await s.intent("hold.saveStaff", {
          strongholdId: id,
          staff: { ...stored, ...pick(staff, staffKeys) },
          ...(set ? { detail: { ...before, ...set } } : {}),
        }),
        "hold.saveStaff",
      );
      hold = await holdOf(s, id);
      return {
        campaign: s.campaign,
        staff: staffView(hold, await detailsFor(s, [staffId]), staffId),
      };
    }),
  async plan(ctx, { id, staff }) {
    const hold = await planHold(ctx, id);
    if (!hold) return "stronghold_put_staff: nothing (no such stronghold)";
    planRoom(ctx, hold, staff.facilityId, ["staff", "facilityId"]);
    if (staff.creatureId) await ctx.target(staff.creatureId, ["staff", "creatureId"], "monster");
    if (staff.id === undefined) {
      planCap(ctx, `staff:${id}`, hold.staff.length, STAFF_MAX, "Staff");
      const again = hold.staff.some((m) => m.name.toLowerCase() === staff.name?.toLowerCase());
      return (
        `stronghold_put_staff: "${hold.name}": new, ${staff.name}${staff.role ? `, ${staff.role}` : ""}` +
        `${staff.dmOnly ? ", DM only" : ""}${again ? " (there is already someone with this name)" : ""}`
      );
    }
    const was = hold.staff.find((m) => m.id === staff.id);
    if (!was) ctx.issue(["staff", "id"], NO_STAFF(staff.id));
    return `stronghold_put_staff: "${hold.name}": ${was?.name ?? staff.id}: ${changed(staff)}`;
  },
});

const DefencePatch = z
  .strictObject(patchOf(DefenceInput.shape))
  .refine((v) => v.id !== undefined || v.name !== undefined, {
    message: "A new defence needs a name",
    path: ["name"],
  });

const putDefence = defineTool({
  name: "stronghold_put_defence",
  description:
    "Add something that defends stronghold `id` (a ballista, a gate, a trap), or change it " +
    "(`defence.id` from stronghold_get; what you leave out stays): `name`, `count`, `stats` (≤ 160: to " +
    "hit, range, damage), `notes` (≤ 160), `better` {facilityId, stats} = the stats while that room " +
    "is built (null = none). People aren't defences: they are staff, with `fights`. Players see it " +
    "unless `dmOnly`.",
  input: z.strictObject({ id: Id, defence: DefencePatch }),
  write: true,
  run: ({ caller }, { id, defence }) =>
    caller.ws({ write: true }, async (s) => {
      const hold = await holdOf(s, id);
      const now = async () => defenceViews(hold, await detailsFor(s, [id]));
      const stored =
        defence.id === undefined ? undefined : (await now()).find((d) => d.id === defence.id);
      if (defence.id !== undefined && !stored)
        throw new AgentError("not_found", NO_DEFENCE(defence.id));
      const { statsNow: _s, ...before } = stored ?? { statsNow: "" };
      const { defenceId } = answer(
        DefenceResult,
        await s.intent("hold.saveDefence", {
          strongholdId: id,
          defence: { ...before, ...pick(defence, Object.keys(DefenceInput.shape)) },
        }),
        "hold.saveDefence",
      );
      return { campaign: s.campaign, defence: (await now()).find((d) => d.id === defenceId) };
    }),
  async plan(ctx, { id, defence }) {
    const hold = await planHold(ctx, id);
    if (!hold) return "stronghold_put_defence: nothing (no such stronghold)";
    planRoom(ctx, hold, defence.better?.facilityId, ["defence", "better", "facilityId"]);
    const stored = await ctx.world.defences(id);
    const was = stored.find((d) => d.id === defence.id);
    if (defence.id === undefined)
      planCap(ctx, `defences:${id}`, stored.length, DEFENCES_MAX, "Defence");
    else if (!was) ctx.issue(["defence", "id"], NO_DEFENCE(defence.id));
    const what =
      defence.id === undefined
        ? `new, ${defence.name}${(defence.count ?? 1) > 1 ? ` ×${defence.count}` : ""}${defence.dmOnly ? ", DM only" : ""}`
        : `${was?.name ?? defence.id}: ${changed(defence)}`;
    return `stronghold_put_defence: "${hold.name}": ${what}`;
  },
});

const reminderShape = SaveReminderIntent.shape;
const ReminderInput = z
  .strictObject({
    id: Id,
    reminderId: Id.optional(),
    facilityId: Id.nullable().optional(),
    characterId: Id.nullable().optional(),
    text: reminderShape.text.optional(),
    source: reminderShape.source.unwrap().optional(),
    rolls: reminderShape.rolls.unwrap().optional(),
    dmOnly: z.boolean().optional(),
  })
  .refine((v) => v.reminderId !== undefined || v.text !== undefined, {
    message: "A new reminder needs a text",
    path: ["text"],
  });

const putReminder = defineTool({
  name: "stronghold_put_reminder",
  description:
    "Put a benefit of stronghold `id` in front of the players as a reminder, or change one " +
    "(`reminderId` from stronghold_get; what you leave out stays). `text` (≤ 500) is what they can " +
    "use and when; `facilityId` the room it comes from (null = the whole stronghold); `characterId` " +
    "one character (null = the party); `rolls` up to 4 {label, expression} they can roll from it, " +
    "given whole. `source` is filled in from the stronghold and room. Nobody sees one of a DM-only " +
    "room, or with `dmOnly`.",
  input: ReminderInput,
  write: true,
  run: ({ caller }, { id, reminderId, ...set }) =>
    caller.ws({ write: true }, async (s) => {
      const hold = await holdOf(s, id);
      const all = async () => await s.load(REMINDER_TYPE, ReminderRecord);
      const stored =
        reminderId === undefined
          ? undefined
          : (await all()).find((r) => r.id === reminderId && r.strongholdId === id);
      if (reminderId !== undefined && !stored)
        throw new AgentError("not_found", NO_REMINDER(reminderId));
      const facilityId =
        set.facilityId === undefined ? (stored?.facilityId ?? null) : set.facilityId;
      const characterId =
        set.characterId === undefined ? (stored?.characterId ?? null) : set.characterId;
      const room = hold.facilities.find((f) => f.id === facilityId);
      if (facilityId !== null && !room) throw new AgentError("not_found", NO_ROOM(facilityId));
      const source = room ? `${hold.name}: ${room.name}` : hold.name;
      const made = answer(
        ReminderResult,
        await s.intent("rem.save", {
          ...(stored ? { id: stored.id } : {}),
          target: characterId === null ? { kind: "party" } : { kind: "character", characterId },
          text: set.text ?? stored?.text,
          source: set.source ?? stored?.source ?? source.slice(0, REMINDER_SOURCE_MAX).trimEnd(),
          rolls: set.rolls ?? stored?.rolls ?? [],
          dmOnly: set.dmOnly ?? stored?.dmOnly ?? false,
          strongholdId: id,
          facilityId,
        }),
        "rem.save",
      );
      const saved = (await all()).find((r) => r.id === made.reminderId);
      if (!saved) throw new AgentError("not_found", NO_REMINDER(made.reminderId));
      return { campaign: s.campaign, reminder: reminderView(saved) };
    }),
  async plan(ctx, { id, reminderId, ...set }) {
    const hold = await planHold(ctx, id);
    if (!hold) return "stronghold_put_reminder: nothing (no such stronghold)";
    planRoom(ctx, hold, set.facilityId, ["facilityId"]);
    if (set.characterId) await ctx.target(set.characterId, ["characterId"], "character");
    const who = ctx.world.entities.find((e) => e.id === set.characterId)?.name ?? "the party";
    if (reminderId === undefined)
      return `stronghold_put_reminder: "${hold.name}": new, for ${who}: "${set.text}"`;
    const stored = (await ctx.world.reminders()).find((r) => r.id === reminderId);
    if (stored?.strongholdId !== id) ctx.issue(["reminderId"], NO_REMINDER(reminderId));
    return `stronghold_put_reminder: "${hold.name}": ${changed(set)}`;
  },
});

const strongholdBuild = defineTool({
  name: "stronghold_build",
  description:
    "Work on a room of stronghold `id`. `action: start`: a planned room is being built; one with " +
    "`replacesId` needs that room built first, which works on until the new one is done. `pay` " +
    "{from: stores | party, gp} takes the gold and writes one line in the loot log, which players " +
    "read; leave it out when it is already paid. `action: finish`: a room being built is built now, " +
    "the one it replaces is replaced, and its staff and bonuses move along. Requirements are for " +
    "the DM to judge. Only when the DM asks.",
  input: z
    .strictObject({
      id: Id,
      facilityId: Id,
      action: z.enum(["start", "finish"]),
      pay: StartWorkIntent.shape.pay,
    })
    .refine((v) => v.action === "start" || v.pay === undefined, {
      message: "Only a start is paid",
      path: ["pay"],
    }),
  write: true,
  run: ({ caller }, { id, facilityId, action, pay }) =>
    caller.ws({ write: true }, async (s) => {
      const room = { strongholdId: id, facilityId };
      if (action === "finish") await s.intent("hold.finishWork", room);
      else await s.intent("hold.startWork", { ...room, ...(pay ? { pay } : {}) });
      const hold = await holdOf(s, id);
      const details = await detailsFor(s, [facilityId]);
      return {
        campaign: s.campaign,
        room: roomView(hold, details, facilityId),
        stores: { coins: coinsIn(s, id) },
      };
    }),
  async plan(ctx, { id, facilityId, action, pay }) {
    const hold = await planHold(ctx, id);
    if (!hold) return "stronghold_build: nothing (no such stronghold)";
    planRoom(ctx, hold, facilityId, ["facilityId"]);
    const f = hold.facilities.find((x) => x.id === facilityId);
    if (!f) return `stronghold_build: "${hold.name}": nothing (no such room)`;
    const old = replacedRoom(hold.facilities, f);
    if (action === "finish") {
      const problem = finishProblem(f);
      if (problem) ctx.issue(["facilityId"], problem);
      return `stronghold_build: "${hold.name}": ${f.name} is built${old ? `, ${old.name} replaced` : ""}`;
    }
    const problem = startProblem(hold.facilities, f);
    if (problem) ctx.issue(["facilityId"], problem);
    const unpayable = pay && payProblem(hold, f, pay.from);
    if (unpayable) ctx.issue(["pay", "from"], unpayable);
    const paid = pay
      ? `${pay.gp} gp from the ${pay.from === "stores" ? "Stores" : "party pot"}`
      : "already paid";
    return `stronghold_build: "${hold.name}": start ${f.name}, ${paid}`;
  },
});

const PLACES = ["stores", "party", "outside"] as const;
const Place = z.union([z.enum(PLACES), z.strictObject({ characterId: Id })]);
type Place = z.infer<typeof Place>;
const NewItem = z.strictObject({
  name: ItemName,
  qty: ItemQty,
  notes: ItemNotes.default(""),
  dmOnly: z.boolean().default(false),
});
const StoredItem = z.strictObject({ itemId: Id, qty: ItemQty });

const StoresInput = z
  .strictObject({
    id: Id,
    from: Place,
    to: Place,
    coins: z
      .strictObject({
        cp: MoveCoin.default(0),
        sp: MoveCoin.default(0),
        ep: MoveCoin.default(0),
        gp: MoveCoin.default(0),
        pp: MoveCoin.default(0),
      })
      .optional(),
    text: MoveText.optional(),
    item: z.union([NewItem, StoredItem]).optional(),
  })
  .superRefine((v, ctx) => {
    const add = (path: string[], message: string) =>
      ctx.addIssue({ code: "custom", path, message });
    if ((v.from === "stores") === (v.to === "stores"))
      add(["to"], 'One of from and to is "stores", the other is not');
    if ((v.coins === undefined) === (v.item === undefined)) {
      add([], "Give coins or an item, not both");
      return;
    }
    if (v.coins && !hasCoins(v.coins)) add(["coins"], "Move at least one coin");
    if (!v.item) return;
    if (v.text !== undefined) add(["text"], "Only coins take a text");
    if (v.to === "outside") add(["to"], "The DM removes items in the app");
    else if (typeof v.from === "object")
      add(["from"], "Items leave a character's sheet in the app");
    else if (v.from === "outside" && !("name" in v.item))
      add(["item"], "A new item needs a name and qty");
    else if (v.from !== "outside" && "name" in v.item)
      add(["item"], "Name an item that is there by its itemId");
  });

const strongholdStores = defineTool({
  name: "stronghold_stores",
  description:
    "Move coins or one item into or out of the Stores of stronghold `id`. `from` and `to`: one is " +
    '"stores", the other "party" (the pot or party inventory), "outside" (bought, found, paid) or ' +
    "{characterId}. Coins: {cp, sp, ep, gp, pp} plus a short `text` for the loot log; Stores may go " +
    'below zero. A new item from "outside": {name, qty, notes, dmOnly}. An item that is there: ' +
    "{itemId, qty} (Stores items from stronghold_get). Players see every move of a stronghold they " +
    "can see. Each call moves again: don't repeat one.",
  input: StoresInput,
  write: true,
  run: ({ caller }, { id, from, to, coins, text, item }) =>
    caller.ws({ write: true }, async (s) => {
      await holdOf(s, id);
      const end = (p: Place) =>
        p === "stores"
          ? { kind: "stores", strongholdId: id }
          : p === "party"
            ? { kind: "party" }
            : p === "outside"
              ? { kind: "world" }
              : { kind: "character", characterId: p.characterId };
      if (coins)
        await s.intent("loot.move", { from: end(from), to: end(to), ...coins, text: text ?? "" });
      else if (item && "name" in item) {
        const { dmOnly, ...rest } = item;
        const made = await s.intent("party.addItem", {
          ...rest,
          holder: end("stores"),
          ...(dmOnly ? { dmOnly } : {}),
        });
        answer(AddItemResult, made, "party.addItem");
      } else if (item)
        await s.intent("party.moveItem", {
          from: end(from),
          to: end(to),
          itemId: item.itemId,
          qty: item.qty,
        });
      return {
        campaign: s.campaign,
        stores: { coins: coinsIn(s, id), items: await storesItems(s, id) },
      };
    }),
  async plan(ctx, { id, from, to, coins, item }) {
    const hold = await planHold(ctx, id);
    for (const [key, p] of [
      ["from", from],
      ["to", to],
    ] as const)
      if (typeof p === "object") await ctx.target(p.characterId, [key, "characterId"], "character");
    const label = (p: Place) =>
      typeof p === "object"
        ? (ctx.world.entities.find((e) => e.id === p.characterId)?.name ?? p.characterId)
        : p;
    let what = "";
    if (coins)
      what = COINS.filter((k) => coins[k] > 0)
        .map((k) => `${coins[k]} ${k}`)
        .join(", ");
    else if (item && "name" in item) what = `${item.name} ×${item.qty}`;
    else if (item) {
      const row = (await ctx.world.partyItems()).find((i) => i.id === item.itemId);
      const here = from === "stores" ? row?.strongholdId === id : row?.strongholdId === undefined;
      if (!row || !here) ctx.issue(["item", "itemId"], `No item ${item.itemId} there`);
      else if (row.qty < item.qty) ctx.issue(["item", "qty"], `Only ${row.qty} of ${row.name}`);
      what = `${row?.name ?? item.itemId} ×${item.qty}`;
    }
    return `stronghold_stores: "${hold?.name ?? id}": ${what}, ${label(from)} → ${label(to)}`;
  },
});

registerTools(
  strongholdsList,
  strongholdGet,
  strongholdSave,
  putRoom,
  putStaff,
  putDefence,
  putReminder,
  strongholdBuild,
  strongholdStores,
);
