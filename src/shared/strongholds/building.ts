// Building and upgrading rooms (HREP §6.2): the rules the server enforces and the DM's window and
// the agent's plan check show beforehand. Pure; the DM only, so the messages may name any room.
import type { Facility, StrongholdRecord } from "./schemas";

export const PAY_SOURCES = ["stores", "party"] as const;
export type PaySource = (typeof PAY_SOURCES)[number];

/** FR-HREP-09: a payment is a line in the loot log, with the room's name in it. */
export const PAY_HIDDEN_ROOM =
  "Players would read this room's name in the loot log: it can only be already paid";
export const PAY_HIDDEN_HOLD =
  "Players would read of this stronghold in the loot log: pay from its Stores, or already paid";

/** The room `f` replaces when it is finished. */
export const replacedRoom = <T extends { id: string }>(
  rooms: readonly T[],
  f: { replacesId: string | null },
): T | undefined => (f.replacesId === null ? undefined : rooms.find((r) => r.id === f.replacesId));

/** FR-HREP-10: why work on `f` can't start; null = it can. */
export function startProblem(rooms: readonly Facility[], f: Facility): string | null {
  if (f.state !== "planned") return `${f.name} isn't planned`;
  const old = replacedRoom(rooms, f);
  if (!old) return null;
  if (old.state === "planned") return `Build ${old.name} first`;
  if (old.state === "building") return `Finish ${old.name} first`;
  if (old.state === "replaced") return `${old.name} is already replaced`;
  const other = rooms.find((r) => r.replacesId === old.id && r.state === "building");
  return other ? `${other.name} is already being built in place of ${old.name}` : null;
}

/** FR-HREP-11: why `f` can't be finished; null = it can. */
export const finishProblem = (f: Pick<Facility, "name" | "state">): string | null =>
  f.state === "building" ? null : `${f.name} isn't being built`;

/** FR-HREP-09: why it can't be paid from there; null = it can. */
export function payProblem(
  hold: Pick<StrongholdRecord, "dmOnly">,
  f: Pick<Facility, "dmOnly">,
  from: PaySource,
): string | null {
  if (f.dmOnly) return PAY_HIDDEN_ROOM;
  return from === "party" && hold.dmOnly ? PAY_HIDDEN_HOLD : null;
}

/** FR-HREP-12: `id` is built, the room it replaces is replaced, and that room's staff move along. */
export function finishedRooms(
  hold: Pick<StrongholdRecord, "facilities" | "staff">,
  id: string,
): Pick<StrongholdRecord, "facilities" | "staff"> {
  const oldId = hold.facilities.find((f) => f.id === id)?.replacesId ?? null;
  return {
    facilities: hold.facilities.map((f) =>
      f.id === id
        ? { ...f, state: "built" as const }
        : f.id === oldId
          ? { ...f, state: "replaced" as const }
          : f,
    ),
    staff: hold.staff.map((m) =>
      oldId !== null && m.facilityId === oldId ? { ...m, facilityId: id } : m,
    ),
  };
}
