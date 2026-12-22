// The Sessions tab as static renders over a fake sync store (FR-TLINE-05, -06, -08, -10 – -12, -14).
// Typing, the popover and the live editor: e2e/session-timeline.e2e.ts.
import { afterEach, describe, expect, test } from "bun:test";
import { NOTE_TYPE, type NoteRecord } from "@shared/linked-notes/schemas";
import type { EventFrame, You } from "@shared/protocol/frames";
import { lazyAfterSnapshot } from "@shared/protocol/lazy";
import { emptyStore } from "@shared/protocol/store";
import type { SessionsResult } from "@shared/stats/schemas";
import { TooltipProvider } from "@ui/components/ui/overlays";
import { SyncContext, type SyncState } from "@ui/sync/store";
import { renderToStaticMarkup } from "react-dom/server";
import { createStore } from "zustand";
import { createWindowRegistry } from "../play-shell/registry";
import { ShellProvider } from "../play-shell/ShellContext";
import { DayStats, lootIn, statsLine } from "./DayStats";
import type { OpenRow } from "./rows";
import { TimelineList } from "./SessionsTab";
import { type SessionListView, timelineOf } from "./sessions";
import { timelineView } from "./view";

const by = { role: "dm" as const, playerId: null };
const note = (id: string, title: string, playedOn: string | null): NoteRecord => ({
  id,
  campaignId: "c1",
  title,
  category: "session",
  playedOn,
  createdBy: by,
  updatedAt: "2026-12-20T00:00:00.000Z",
  updatedBy: by,
  deletedAt: null,
  deletedBy: null,
});
const row = (fromN: number, day: string, from: string, to: string, fights = 3) => {
  const at = { from: `${day}T${from}:00.000Z`, to: `${day}T${to}:00.000Z` };
  return { fromN, toN: fromN + 9, ...at, fights, table: { day, ...at } };
};
const RESULT: SessionsResult = {
  sessions: [
    row(30, "2026-12-19", "18:00", "21:00"),
    row(20, "2026-12-12", "18:00", "22:00"),
    row(1, "2026-11-28", "18:00", "21:00"),
  ],
};
const listOf = (result: SessionsResult | null, status: "ok" | "error" = "ok"): SessionListView => ({
  status,
  ...(result ? timelineOf(result) : { sessions: null, olderTo: null, ranges: [] }),
  retry() {},
});
const NOTES = [
  note("ledger", "The burnt ledger", "2026-12-12"),
  note("job", "The first job", null),
];

function html(
  el: React.ReactNode,
  o: { role?: "dm" | "player"; state?: SyncState["state"] } = {},
): string {
  const you: You = { campaignId: "c1", role: o.role ?? "dm", playerId: null };
  const store = createStore<SyncState>()(
    () =>
      ({
        state: o.state ?? "live",
        everLive: true,
        store: { ...emptyStore(), you, records: { [NOTE_TYPE]: {} } },
        lazy: lazyAfterSnapshot(1),
        connection: { load: () => null, retryLoad: () => null },
      }) as unknown as SyncState,
  );
  const g = globalThis as { document?: unknown };
  g.document = { title: "", hidden: false };
  try {
    return renderToStaticMarkup(
      <SyncContext.Provider value={store}>
        <ShellProvider registry={createWindowRegistry(you.role, [])}>
          <TooltipProvider delayDuration={0} skipDelayDuration={0}>
            {el}
          </TooltipProvider>
        </ShellProvider>
      </SyncContext.Provider>,
    );
  } finally {
    delete g.document;
  }
}

const tab = (o: {
  open?: OpenRow | null;
  notes?: NoteRecord[] | null;
  list?: SessionListView;
  role?: "dm" | "player";
  state?: SyncState["state"];
}) => {
  timelineView.open(o.open ?? null);
  return html(
    <TimelineList
      list={o.list ?? listOf(RESULT)}
      notes={o.notes === undefined ? NOTES : o.notes}
      notesFailed={false}
      retryNotes={() => {}}
      inView
      view={timelineView.state.getState()}
    />,
    o,
  );
};
const ids = (s: string, id: string) => s.split(`data-testid="${id}"`).length - 1;
const text = (s: string) =>
  s
    .replace(/<[^>]+>/g, " ")
    .replaceAll("&#x27;", "'")
    .replace(/\s+/g, " ");

afterEach(() => timelineView.reset());

describe.each(["dm", "player"] as const)("Sessions tab (%s)", (role) => {
  test("FR-TLINE-05 FR-TLINE-06 FR-TLINE-14 newest day first, No recap yet, then No date with Set date", () => {
    const s = tab({ role });
    const words = ["19 Dec", "No recap yet", "12 Dec", "The burnt ledger", "28 Nov", "No date"];
    const at = [...words, "The first job", "Set date"].map((w) => text(s).indexOf(w));
    expect(at.every((n) => n >= 0)).toBe(true);
    expect(at.toSorted((a, b) => a - b)).toEqual(at);
    expect(ids(s, "tline-row")).toBe(4);
    expect(ids(s, "tline-set-date")).toBe(1);
  });

  test("FR-TLINE-12 nothing open without a recap: one Write recap, on the newest day without one; disabled offline", () => {
    const button = (s: string) => s.match(/<button[^>]*data-testid="tline-write"[^>]*>/g) ?? [];
    const on = button(tab({ role }));
    expect(on).toHaveLength(1);
    expect(on[0]).toContain('data-day="2026-12-19"');
    expect(on[0]).not.toContain('disabled=""');
    expect(button(tab({ role, state: "reconnecting" }))[0]).toContain('disabled=""');
  });

  test("FR-TLINE-12 FR-TLINE-07 an open day without a recap has Write recap as well; a default title reads Recap", () => {
    const s = tab({
      role,
      open: { day: "2026-11-28" },
      notes: [note("plain", "Session 12 Dec 2026", "2026-12-12")],
    });
    const on = s.match(/<button[^>]*data-testid="tline-write"[^>]*>/g) ?? [];
    expect(on.map((b) => b.match(/data-day="([^"]+)"/)?.[1])).toEqual(["2026-12-19", "2026-11-28"]);
    expect(text(s)).toContain("12 Dec Recap");
    expect(text(s)).not.toContain("Session 12 Dec 2026");
  });

  test("FR-TLINE-08 only the open row has Rename, Date, Open in Notes and its Stats line", () => {
    const s = tab({ role, open: { note: "ledger" } });
    const open = s.match(/<article[^>]*>/g)?.filter((a) => a.includes('data-state="open"'));
    expect(open).toHaveLength(1);
    expect(open?.[0]).toContain('data-record-id="ledger"');
    for (const id of ["tline-rename", "tline-open-notes", "tline-stats"])
      expect(ids(s, id)).toBe(1);
    expect(text(s)).toContain("· 3 fights");
  });
});

describe("Sessions tab states", () => {
  test("FR-TLINE-05 empty, loading and failed", () => {
    expect(text(tab({ notes: [], list: listOf({ sessions: [] }) }))).toContain("No sessions yet");
    expect(ids(tab({ notes: null }), "tline-loading")).toBe(1);
    expect(ids(tab({ list: { ...listOf(null), status: "loading" } }), "tline-loading")).toBe(1);
    const failed = tab({ list: listOf(null, "error") });
    expect(text(failed)).toContain("Couldn't load the sessions");
    expect(ids(failed, "tline-retry")).toBe(1);
    // The notes are there all the same.
    expect(ids(failed, "tline-row")).toBe(2);
  });
});

describe("FR-TLINE-10 FR-TLINE-11 the Stats fold", () => {
  const stats = (day: string, result = RESULT, open = false) => {
    const list = listOf(result);
    const sessions = (list.sessions ?? []).filter((s) => s.day === day);
    return html(
      <DayStats
        day={day}
        sessions={sessions}
        list={list}
        inView
        live
        open={open}
        onToggle={() => {}}
      />,
    );
  };

  test("FR-TLINE-11 a date without a session says so; two sessions name the longest once open", () => {
    expect(text(stats("2026-12-01"))).toContain("No session was played on this date");
    const two = { sessions: [row(40, "2026-12-19", "10:00", "11:30", 1), ...RESULT.sessions] };
    expect(text(stats("2026-12-19", two))).toContain("· 3 fights");
    expect(text(stats("2026-12-19", two))).not.toContain("2 sessions this day");
    expect(text(stats("2026-12-19", two, true))).toContain(
      "2 sessions this day. Stats are from the longest,",
    );
  });

  test("FR-TLINE-10 the closed line has the fights; open adds downs and net gold", () => {
    expect([statsLine(1, null), statsLine(0, null)]).toEqual(["1 fight", "0 fights"]);
    const recap = (downed: number, ...fights: { events: number; more?: number }[]) =>
      ({
        fights: fights.map(({ events, ...more }) => ({
          downed: { events: Array(events).fill({}), ...more },
        })),
        party: [{ downed }, { downed: 0 }],
        loot: { totals: { coins: { pp: 0, gp: 420, ep: 0, sp: 0, cp: 0 } } },
      }) as unknown as Parameters<typeof statsLine>[1];
    expect(statsLine(1, recap(1, { events: 1 }))).toBe("1 fight · 1 down · +420 gp");
    // An ally the fight names, though no character fell; past the list's end; outside any fight.
    expect(statsLine(1, recap(0, { events: 1 }))).toContain("· 1 down ·");
    expect(statsLine(2, recap(2, { events: 10, more: 2 }, { events: 1 }))).toContain(
      "· 13 downs ·",
    );
    expect(statsLine(0, recap(1))).toContain("· 1 down ·");
  });

  test("FR-TLINE-10 only loot in that session's range asks again", () => {
    const list = timelineOf(RESULT);
    const loot = (createdAt: string) =>
      ({
        changes: [{ type: "loot-entry", id: "x", op: "upsert", data: { createdAt } }],
      }) as unknown as EventFrame;
    expect(lootIn(loot("2026-12-12T23:00:00.000Z"), list, 20)).toBe(true);
    expect(lootIn(loot("2026-12-19T19:00:00.000Z"), list, 20)).toBe(false);
  });
});
