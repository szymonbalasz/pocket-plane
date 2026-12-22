// Test-only: the `calendar` bundle's records as each viewer holds them, and a static render over a
// fake sync store. Clicks and the real layout: e2e/calendar.e2e.ts.
import { type CalendarShape, dayOfDate, weekOffsetFor } from "@shared/calendar/dates";
import { type CalendarPreset, PRESETS } from "@shared/calendar/presets";
import {
  CALENDAR_EVENT_TYPE,
  CALENDAR_TYPE,
  type CalendarEventRecord,
  type CalendarEventView,
  type CalendarRecord,
  eventVisibility,
  redactEvent,
} from "@shared/calendar/schemas";
import { CALENDAR_FEATURE } from "@shared/campaign-management/features";
import type { You } from "@shared/protocol/frames";
import { type LazyState, lazyAfterSnapshot, markLoaded } from "@shared/protocol/lazy";
import { emptyStore, type RecordStore } from "@shared/protocol/store";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createStore } from "zustand";
import { TooltipProvider } from "../../components/ui/overlays";
import { SyncContext, type SyncState } from "../../sync/store";

export const DM: You = { campaignId: "c", role: "dm", playerId: null };
export const P1: You = { campaignId: "c", role: "player", playerId: "p1" };

const simple = PRESETS[0] as CalendarPreset;
const MONTHS = simple.months.map((m, i) => ({ id: `m${i + 1}`, ...m }));

/** A day of Early Winter. */
export const winter = (day: number, year = 1492): number =>
  dayOfDate(MONTHS, { year, month: 9, day });
export const TODAY = winter(14);

export const calendar = (o: Partial<CalendarRecord> = {}): CalendarRecord => ({
  id: "c",
  rev: 1,
  months: MONTHS,
  weekdays: [...simple.weekdays],
  suffix: "",
  weekOffset: weekOffsetFor(simple.weekdays, TODAY, 1),
  today: TODAY,
  ...o,
});

/** A shape with `days`-long months and `weekdays` weekdays; year 0 starts on the first one. */
export const shape = (days: readonly number[], weekdays: number): CalendarShape => ({
  months: days.map((d, i) => ({ id: `s${i}`, name: `Month ${i}`, days: d })),
  weekdays: Array.from({ length: weekdays }, (_, i) => `Weekday ${i}`),
  suffix: "",
  weekOffset: 0,
});

export const event = (
  o: Partial<CalendarEventRecord> & Pick<CalendarEventRecord, "id" | "title" | "day">,
): CalendarEventRecord => ({
  campaignId: "c",
  text: "",
  yearly: false,
  dmOnly: false,
  ...o,
});

export const EVENTS: CalendarEventRecord[] = [
  event({ id: "e-fair", title: "Harvest fair", day: winter(16), text: "On the green" }),
  event({ id: "e-secret", title: "CAL-SECRET cult strikes", day: winter(15), dmOnly: true }),
  event({ id: "e-founding", title: "Founding day", day: winter(30, 1480), yearly: true }),
];

/** What a viewer holds (FR-CAL-12, the shared rule the server applies). */
export const viewOf = (rows: readonly CalendarEventRecord[], you: You): CalendarEventView[] =>
  rows.flatMap((e) => {
    const v = eventVisibility(e, you);
    return v === "hidden" ? [] : [v === "full" ? e : redactEvent(e)];
  });

export interface StoreOpts {
  /** null = not set up. */
  cal?: CalendarRecord | null;
  events?: readonly CalendarEventRecord[];
  lazy?: "ready" | "loading" | "error";
  live?: boolean;
  /** The campaign's switch (default on). */
  on?: boolean;
}

/** The synced store alone, for `available` and `isFeatureOn`. */
export function recordStore(you: You, o: StoreOpts = {}): RecordStore {
  const cal = o.cal === undefined ? calendar() : o.cal;
  const ready = (o.lazy ?? "ready") === "ready";
  const events = ready ? viewOf(o.events ?? EVENTS, you) : [];
  const features = o.on === false ? [] : [CALENDAR_FEATURE];
  return {
    ...emptyStore(),
    you,
    records: {
      campaign: { [you.campaignId]: { id: you.campaignId, name: "Campaign", features } },
      [CALENDAR_TYPE]: ready && cal ? { [cal.id]: cal } : {},
      [CALENDAR_EVENT_TYPE]: Object.fromEntries(events.map((e) => [e.id, e])),
    },
  };
}

export function renderWith(you: You, node: ReactNode, o: StoreOpts = {}): string {
  let lazy: LazyState = lazyAfterSnapshot(1);
  for (const type of [CALENDAR_TYPE, CALENDAR_EVENT_TYPE]) {
    const state = o.lazy ?? "ready";
    if (state === "ready") lazy = { ...lazy, loaded: markLoaded(lazy.loaded, type) };
    if (state === "error") lazy = { ...lazy, failed: markLoaded(lazy.failed, type) };
    if (state === "loading") lazy = { ...lazy, loading: markLoaded(lazy.loading, type) };
  }
  const store = createStore<SyncState>()(
    () =>
      ({
        state: o.live === false ? "reconnecting" : "live",
        everLive: true,
        store: recordStore(you, o),
        lazy,
        connection: {
          load: () => null,
          retryLoad: () => null,
          sendIntent: () => Promise.resolve({}),
        },
      }) as unknown as SyncState,
  );
  return renderToStaticMarkup(
    <SyncContext.Provider value={store}>
      <TooltipProvider delayDuration={0} skipDelayDuration={0}>
        {node}
      </TooltipProvider>
    </SyncContext.Provider>,
  );
}

/** Opening tags of every element with `data-testid=id`, in document order. */
export const tags = (html: string, id: string): string[] =>
  [...html.matchAll(new RegExp(`<[^>]*data-testid="${id}"[^>]*>`, "g"))].map((m) => m[0]);

/** Values of `attr` on them. */
export const attrs = (html: string, id: string, attr: string): string[] =>
  tags(html, id).map((t) => t.match(new RegExp(`${attr}="([^"]*)"`))?.[1] ?? "");

/** The visible text of the first of them (tags stripped). */
export const textOf = (html: string, id: string): string => {
  const start = html.search(new RegExp(`<[^>]*data-testid="${id}"`));
  if (start < 0) return "";
  const tag = html.slice(start).match(/^<(\w+)/)?.[1] ?? "";
  let depth = 0;
  const re = new RegExp(`<(/?)${tag}\\b[^>]*>`, "g");
  re.lastIndex = start;
  for (let m = re.exec(html); m; m = re.exec(html)) {
    depth += m[1] ? -1 : 1;
    if (depth === 0) return html.slice(start, m.index).replace(/<[^>]*>/g, "");
  }
  return "";
};
