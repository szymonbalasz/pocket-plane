// What the stronghold tools share (HREP §6.6): the read of one stronghold, its Stores' coins, the
// "absent = as stored" patches and an intent's parsed answer.
import { COINS, STORES_COIN_TYPE, StoresCoinRecord } from "@shared/party-loot/schemas";
import { STRONGHOLD_TYPE, StrongholdRecord } from "@shared/strongholds/schemas";
import { z } from "zod";
import type { AllowedIntent, WsSession } from "../client";
import { AgentError } from "../errors";

export const Id = z.string().min(1).max(64);

export const NO_HOLD = (id: string) => `No stronghold ${id}: find ids with strongholds_list`;
export const NO_ROOM = (id: string) => `No room ${id} in this stronghold: see stronghold_get`;
export const NO_STAFF = (id: string) =>
  `No staff member ${id} in this stronghold: see stronghold_get`;
/** Every field of a full-replacement input made optional, without its default: absent = as stored. */
type Patch<S extends z.ZodRawShape> = {
  [K in keyof S]: z.ZodOptional<S[K] extends z.ZodDefault<infer I> ? I : S[K]>;
};
export const patchOf = <S extends z.ZodRawShape>(shape: S): Patch<S> =>
  Object.fromEntries(
    Object.entries(shape).map(([k, f]) => [
      k,
      ((f instanceof z.ZodDefault ? f.unwrap() : f) as z.ZodType).optional(),
    ]),
  ) as unknown as Patch<S>;

/** The given fields of `keys` only; undefined when there are none. */
export function pick(from: Record<string, unknown>, keys: readonly string[]) {
  const given = keys.filter((k) => from[k] !== undefined).map((k) => [k, from[k]]);
  return given.length > 0 ? Object.fromEntries(given) : undefined;
}
export const changed = (from: object) =>
  Object.entries(from)
    .filter(([k, v]) => k !== "id" && v !== undefined)
    .map(([k]) => k)
    .join(", ");

export async function holdOf(s: WsSession, id: string): Promise<StrongholdRecord> {
  const hold = (await s.load(STRONGHOLD_TYPE, StrongholdRecord)).find((h) => h.id === id);
  if (!hold) throw new AgentError("not_found", NO_HOLD(id));
  return hold;
}

export const coinsIn = (s: WsSession, id: string) => {
  const row = s.records(STORES_COIN_TYPE, StoresCoinRecord).find((r) => r.strongholdId === id);
  return Object.fromEntries(COINS.map((k) => [k, row?.[k] ?? 0]));
};

export function answer<S extends z.ZodType>(
  schema: S,
  value: unknown,
  intent: AllowedIntent,
): z.output<S> {
  const r = schema.safeParse(value);
  if (!r.success) throw new AgentError("internal", `Unexpected ${intent} answer.`);
  return r.data;
}
