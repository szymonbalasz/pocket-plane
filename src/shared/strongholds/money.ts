// The Money tab's sums (HREP §6.7, FR-HREP-46, -47): what a stronghold earns on average and costs
// in 30 days, over the rows the viewer receives. Nothing is stored and nothing is rolled.
import { parseExpression, type Term } from "../dice-roll-log/grammar";
import { COINS, type Coins } from "../party-loot/schemas";
import {
  bonusSources,
  bonusSum,
  countOf,
  INCOME_DAYS_DEFAULT,
  type StrongholdDetailView,
} from "./details";
import type { FacilityState } from "./schemas";

export const MONEY_DAYS = 30;

interface MoneyRoom {
  id: string;
  name: string;
  state: FacilityState;
  upkeep: number | null;
  incomeDice: string | null;
  replacesId: string | null;
  dmOnly?: boolean;
}
export interface MoneyHold {
  facilities: readonly MoneyRoom[];
  staff: readonly { id: string; name: string; wage: number | null; dmOnly?: boolean }[];
}

/** The mean of one dice term: per face value, how many of the kept dice reach it. */
function termAverage(t: Term): number {
  if (t.kind === "const") return t.sign * t.value;
  if (!t.keep) return (t.sign * t.count * (t.faces + 1)) / 2;
  const { which, n } = t.keep;
  let sum = 0;
  for (let face = 1; face <= t.faces; face++) {
    const p = (t.faces - face + 1) / t.faces;
    // `at` = the chance that exactly i of the dice show `face` or more.
    let at = [1];
    for (let die = 0; die < t.count; die++)
      at = Array.from({ length: at.length + 1 }, (_, i) => {
        return (at[i] ?? 0) * (1 - p) + (at[i - 1] ?? 0) * p;
      });
    at.forEach((chance, i) => {
      sum += chance * (which === "h" ? Math.min(i, n) : Math.max(0, i - (t.count - n)));
    });
  }
  return t.sign * sum;
}

/** The average roll of a dice expression; 0 for one that can't be read. */
export function averageRoll(expression: string): number {
  const r = parseExpression(expression);
  return r.ok ? r.value.reduce((n, t) => n + termAverage(t), 0) : 0;
}

export interface MoneyRow {
  id: string;
  name: string;
  kind: "room" | "staff";
  /** Whole gp in 30 days. */
  income: number;
  costs: number;
  /** A room's roll: "1d4 × 90 gp", with "+20 %" and "every 10 days" when that applies. */
  roll: string | null;
  heads: number;
  dmOnly: boolean;
}
export interface Money {
  rows: MoneyRow[];
  income: number;
  costs: number;
  /** Costs of one day, exact. */
  costsPerDay: number;
}

/** FR-HREP-46: the rooms that are built, then the staff with a wage. */
export function moneyOf(hold: MoneyHold, details: readonly StrongholdDetailView[]): Money {
  const morale = bonusSum(bonusSources(hold.facilities, details, null));
  const rooms = hold.facilities.flatMap((f): MoneyRow[] => {
    if (f.state !== "built" || (f.incomeDice === null && !f.upkeep)) return [];
    const found = details.find((d) => d.id === f.id);
    const d = found?.kind === "facility" ? found : undefined;
    const times = d?.incomeTimes ?? 1;
    const days = d?.incomeDays ?? INCOME_DAYS_DEFAULT;
    const bonus = morale + bonusSum(bonusSources(hold.facilities, details, f.id));
    const income =
      f.incomeDice === null
        ? 0
        : (averageRoll(f.incomeDice) * times * (100 + bonus) * MONEY_DAYS) / (100 * days);
    const roll =
      f.incomeDice === null
        ? null
        : `${f.incomeDice}${times > 1 ? ` × ${times}` : ""} gp${bonus > 0 ? `, +${bonus} %` : ""}` +
          (days === INCOME_DAYS_DEFAULT ? "" : days === 1 ? ", every day" : `, every ${days} days`);
    return [
      {
        id: f.id,
        name: f.name,
        kind: "room",
        income: Math.round(income),
        costs: (f.upkeep ?? 0) * MONEY_DAYS,
        roll,
        heads: 1,
        dmOnly: f.dmOnly === true,
      },
    ];
  });
  const staff = hold.staff.flatMap((m): MoneyRow[] => {
    if (!m.wage) return [];
    const heads = countOf(details, m.id);
    const costs = m.wage * heads * MONEY_DAYS;
    const dmOnly = m.dmOnly === true;
    return [{ id: m.id, name: m.name, kind: "staff", income: 0, costs, roll: null, heads, dmOnly }];
  });
  const rows = [...rooms, ...staff];
  const costs = rows.reduce((n, r) => n + r.costs, 0);
  return {
    rows,
    income: rows.reduce((n, r) => n + r.income, 0),
    costs,
    costsPerDay: costs / MONEY_DAYS,
  };
}

/**
 * FR-HREP-47: what the average 30 days change by once `id` is built: its own income and upkeep, what
 * its bonuses add, less the room it replaces (all of them, for an upgrade of an upgrade).
 */
export function moneyWith(
  hold: MoneyHold,
  details: readonly StrongholdDetailView[],
  id: string,
): number {
  const gone = new Set<string>();
  for (
    let next = hold.facilities.find((f) => f.id === id)?.replacesId ?? null;
    next !== null && next !== id && !gone.has(next);
    next = hold.facilities.find((f) => f.id === next)?.replacesId ?? null
  )
    gone.add(next);
  const facilities = hold.facilities.map((f): MoneyRoom => {
    if (f.id === id) return { ...f, state: "built" };
    return gone.has(f.id) ? { ...f, state: "replaced" } : f;
  });
  // A bonus for the room that goes moves to the new one (FR-HREP-12).
  const moved = details.map((d) =>
    d.kind === "facility" && d.bonus?.facilityId && gone.has(d.bonus.facilityId)
      ? { ...d, bonus: { ...d.bonus, facilityId: id } }
      : d,
  );
  const net = (m: Money) => m.income - m.costs;
  return net(moneyOf({ ...hold, facilities }, moved)) - net(moneyOf(hold, details));
}

const IN_GP: Record<(typeof COINS)[number], number> = { cp: 0.01, sp: 0.1, ep: 0.5, gp: 1, pp: 10 };
/** Whole days the coins pay for the costs without any income; null when nothing costs. */
export function daysCovered(coins: Coins, costsPerDay: number): number | null {
  if (costsPerDay <= 0) return null;
  const gp = COINS.reduce((n, k) => n + coins[k] * IN_GP[k], 0);
  return Math.max(0, Math.floor(gp / costsPerDay + 1e-9));
}
