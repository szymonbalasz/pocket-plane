// Money tab (HREP §6.7, FR-HREP-46, -47), both clients: the reports (`Reports.tsx`), then a table of what each built room earns on
// average and costs in 30 days, the wages, the sum; how long the Stores last; what each planned room
// would change. Only sums of what the viewer holds (`money.ts`): nothing is stored or rolled here.
import {
  coinsOf,
  STORES_COIN_TYPE,
  type StoresCoinRecord,
  ZERO_COINS,
} from "@shared/party-loot/schemas";
import { daysCovered, MONEY_DAYS, moneyOf, moneyWith } from "@shared/strongholds/money";
import { EyeOffIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "../../lib/utils";
import { useRecords } from "../../sync/store";
import { DetailsPending } from "./DetailsPending";
import { headLabel, isDmOnly, signedGp, thousands } from "./logic";
import { Reports } from "./Reports";
import type { HoldParts } from "./StrongholdWindow";

const cell = "py-1 pl-3 text-right align-top whitespace-nowrap tabular-nums";
const head = "pb-1 pl-3 text-right text-xs font-medium text-muted-foreground";

const gp = (n: number) => (n === 0 ? "–" : thousands(n));

function Net({ n }: { n: number }) {
  return (
    <span className={cn(n < 0 && "text-destructive", n > 0 && "text-positive-foreground")}>
      {signedGp(n)}
    </span>
  );
}

function Name({ name, dmOnly, sub }: { name: string; dmOnly: boolean; sub?: ReactNode }) {
  return (
    <th scope="row" className="py-1 text-left font-normal [overflow-wrap:anywhere]">
      {dmOnly && (
        <EyeOffIcon
          className="mr-1 inline size-3.5 text-muted-foreground"
          aria-label="DM only"
          role="img"
        />
      )}
      {name}
      {sub && <span className="block text-xs text-muted-foreground">{sub}</span>}
    </th>
  );
}

/** The reports stand on top (HREP §7); they don't wait for the details. */
export function MoneyTab({ parts }: { parts: HoldParts }) {
  return (
    <div className="flex flex-col gap-4 pb-2 text-sm">
      <Reports key={parts.hold.id} parts={parts} />
      <MoneyTable parts={parts} />
    </div>
  );
}

function MoneyTable({ parts }: { parts: HoldParts }) {
  const { hold, details } = parts;
  const coin = useRecords<StoresCoinRecord>(STORES_COIN_TYPE).find(
    (r) => r.strongholdId === hold.id,
  );
  // What a roll is worth and how many heads a row has are in the details.
  if (details.state !== "ready") return <DetailsPending details={details} />;
  const money = moneyOf(hold, details.rows);
  const planned = hold.facilities.filter((f) => f.state === "planned" || f.state === "building");
  // The rows a player has: a planned room's sum that differs rests on a DM-only one.
  const seen = {
    facilities: hold.facilities.filter((f) => !isDmOnly(f)),
    staff: hold.staff.filter((m) => !isDmOnly(m)),
  };
  const restsOnHidden = (f: (typeof planned)[number]) =>
    !isDmOnly(f) && moneyWith(seen, details.rows, f.id) !== moneyWith(hold, details.rows, f.id);
  const covered = daysCovered(coin ? coinsOf(coin) : ZERO_COINS, money.costsPerDay);
  const hidden = money.rows.some((r) => r.dmOnly);
  return (
    <div className="flex flex-col gap-4" data-testid="hold-money">
      {money.rows.length === 0 ? (
        <p className="text-muted-foreground" data-testid="hold-money-empty">
          Nothing earns or costs anything yet
        </p>
      ) : (
        <section className="flex flex-col gap-1">
          <table className="w-full border-collapse">
            <caption className="pb-1 text-left text-xs text-muted-foreground">
              An average {MONEY_DAYS} days, in gp
            </caption>
            <thead>
              <tr>
                <th scope="col" className="pb-1 text-left text-xs font-medium">
                  <span className="sr-only">What</span>
                </th>
                <th scope="col" className={head}>
                  Income
                </th>
                <th scope="col" className={head}>
                  Costs
                </th>
                <th scope="col" className={head}>
                  Left
                </th>
              </tr>
            </thead>
            <tbody>
              {money.rows.map((r) => (
                <tr
                  key={r.id}
                  className="border-t border-border"
                  data-testid="hold-money-row"
                  data-record-id={r.id}
                >
                  <Name
                    name={headLabel(r.name, r.heads)}
                    dmOnly={r.dmOnly}
                    sub={r.kind === "staff" ? "Wages" : r.roll}
                  />
                  <td className={cell}>{gp(r.income)}</td>
                  <td className={cell}>{gp(r.costs)}</td>
                  <td className={cell}>
                    <Net n={r.income - r.costs} />
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-border font-semibold" data-testid="hold-money-total">
                <th scope="row" className="py-1 text-left">
                  Together{hidden && " (incl. DM only)"}
                </th>
                <td className={cell}>{gp(money.income)}</td>
                <td className={cell}>{gp(money.costs)}</td>
                <td className={cell}>
                  <Net n={money.income - money.costs} />
                </td>
              </tr>
            </tfoot>
          </table>
          <p className="text-xs text-muted-foreground" data-testid="hold-money-day">
            Costs {thousands(money.costsPerDay)} gp a day.
            {covered !== null &&
              ` The Stores pay for ${thousands(covered)} ${covered === 1 ? "day" : "days"} without any income.`}
          </p>
        </section>
      )}
      {planned.length > 0 && (
        <section className="flex flex-col gap-1" data-testid="hold-money-planned">
          <h4 className="font-semibold">Planned rooms</h4>
          <table className="w-full border-collapse">
            <thead>
              <tr>
                <th scope="col" className="pb-1 text-left text-xs font-medium">
                  <span className="sr-only">Room</span>
                </th>
                <th scope="col" className={head}>
                  Cost
                </th>
                <th scope="col" className={head}>
                  Days
                </th>
                <th scope="col" className={head}>
                  Adds in {MONEY_DAYS} days
                </th>
              </tr>
            </thead>
            <tbody>
              {planned.map((f) => (
                <tr
                  key={f.id}
                  className="border-t border-border"
                  data-testid="hold-money-plan"
                  data-record-id={f.id}
                >
                  <Name
                    name={f.name}
                    dmOnly={isDmOnly(f)}
                    sub={[f.state === "building" && "Building", restsOnHidden(f) && "Incl. DM only"]
                      .filter(Boolean)
                      .join(" · ")}
                  />
                  <td className={cell}>{f.cost === null ? "–" : thousands(f.cost)}</td>
                  <td className={cell}>{f.buildDays ?? "–"}</td>
                  <td className={cell}>
                    <Net n={moneyWith(hold, details.rows, f.id)} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-xs text-muted-foreground">
            With what a room adds to the others, and without the one it replaces. New staff's wages
            aren't in it.
          </p>
        </section>
      )}
    </div>
  );
}
