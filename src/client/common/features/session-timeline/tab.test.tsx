// The Sessions tab as static renders over a fake sync store (SESS §7, FR-TLINE-05, -08, -10): what
// the DM sees and a player doesn't, the states, the Stats line. Typing, dialogs and the live editor:
// e2e/sessions.e2e.ts and e2e/session-timeline.e2e.ts.
import { afterEach, describe, expect, test } from "bun:test";
import type { NoteRecord } from "@shared/linked-notes/schemas";
import type { EventFrame, You } from "@shared/protocol/frames";
import { lazyAfterSnapshot } from "@shared/protocol/lazy";
import { emptyStore } from "@shared/protocol/store";
import type { SessionDaysResult, SessionView } from "@shared/sessions/schemas";
import { TooltipProvider } from "@ui/components/ui/overlays";
import { SyncContext, type SyncState } from "@ui/sync/store";
import { renderToStaticMarkup } from "react-dom/server";
import { createStore } from "zustand";
import { createWindowRegistry } from "../play-shell/registry";
import { ShellProvider } from "../play-shell/ShellContext";
import { NOT_PLAYED, type Recap } from "../session-recap/logic";
import { movesDays } from "../sessions/loose-days";
import { sessionList } from "../sessions/store";
import { dayMeta } from "./NoSession";
import type { OpenRow } from "./rows";
import { hasSections, statsLine } from "./SessionStats";
import { TimelineList } from "./SessionsTab";
import { timelineView } from "./view";

const by = { role: "dm" as const, playerId: null };
const note = (id: string, title: string): NoteRecord => ({
  id,
  campaignId: "c1",
  title,
  category: "session",
  createdBy: by,
  updatedAt: "2026-12-20T00:00:00.000Z",
  updatedBy: by,
  deletedAt: null,
  deletedBy: null,
});
const YEAR = new Date().getFullYear();
const session = (id: string, date: string, over: Partial<SessionView> = {}): SessionView => ({
  id,
  name: `Session ${id}`,
  date: `${YEAR}-${date}`,
  recapNoteId: null,
  days: [{ day: `${YEAR}-${date}`, startsAt: `${YEAR}-${date}T00:00:00.000Z` }],
  movedLoot: [],
  play: [{ fromN: 1, toN: 9 }],
  ...over,
});
const PLAYED = [
  session("1", "11-28"),
  session("2", "12-05", { recapNoteId: "two" }),
  session("3", "12-06", { play: [] }),
];
const NEXT = session("NEXT", "12-31", { upcoming: true, play: [] });
const NOTES = [note("two", "Session 2"), note("job", "The first job")];
const DAYS: SessionDaysResult = {
  days: [
    { day: `${YEAR}-12-10`, lines: 14, players: 0 },
    { day: `${YEAR}-11-02`, lines: 1, players: 1 },
  ],
};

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
        store: { ...emptyStore(), you },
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
  sessions?: SessionView[] | null;
  failed?: boolean;
  days?: SessionDaysResult;
  daysOpen?: boolean;
  role?: "dm" | "player";
  state?: SyncState["state"];
}) => {
  timelineView.open(o.open ?? null);
  const dm = (o.role ?? "dm") === "dm";
  const sessions = o.sessions === undefined ? (dm ? [...PLAYED, NEXT] : PLAYED) : o.sessions;
  return html(
    <TimelineList
      sessions={sessions && sessionList(sessions).sessions}
      notes={o.notes === undefined ? NOTES : o.notes}
      failed={o.failed ?? false}
      retry={() => {}}
      inView
      view={timelineView.state.getState()}
      dm={
        dm
          ? {
              days: { result: o.days ?? DAYS, failed: false, retry() {} },
              daysOpen: o.daysOpen ?? false,
              toggleDays() {},
            }
          : null
      }
    />,
    o,
  );
};
const ids = (s: string, id: string) => s.split(`data-testid="${id}"`).length - 1;
const button = (s: string, id: string) =>
  s.match(new RegExp(`<button[^>]*data-testid="${id}"[^>]*>`, "g")) ?? [];
const text = (s: string) =>
  s
    .replace(/<[^>]+>/g, " ")
    .replaceAll("&#x27;", "'")
    .replace(/\s+/g, " ");
const inOrder = (s: string, words: string[]) => {
  const at = words.map((w) => text(s).indexOf(w));
  expect(at.every((n) => n >= 0)).toBe(true);
  expect(at.toSorted((a, b) => a - b)).toEqual(at);
};

afterEach(() => timelineView.reset());

describe("Sessions tab", () => {
  test("SESS §7 the DM: New session, Upcoming, Played, No session with its days in a closed fold", () => {
    const s = tab({});
    inOrder(s, [
      "New session",
      "Upcoming (DM only)",
      "Session NEXT",
      "Played",
      "Session 3 6 Dec No recap yet",
      "Session 2 5 Dec",
      "Session 1 28 Nov No recap yet",
      "No session",
      "The first job",
      "Days in no session 2",
    ]);
    expect(ids(s, "tline-row")).toBe(5);
    expect(ids(s, "sess-day")).toBe(0);
    // Closed rows: Set session on the upcoming one and the note only.
    expect([ids(s, "sess-set"), ids(s, "sess-set-note")]).toEqual([1, 1]);
    const open = tab({ daysOpen: true });
    expect(ids(open, "sess-day")).toBe(2);
    expect(text(open)).toContain("10 Dec 14 lines, DM only Make session Add to…");
  });

  test("SESS §7, §10 a player: played sessions, Write recap and notes; nothing to manage, no DM note", () => {
    const s = tab({ role: "player", open: { session: "2" } });
    expect(ids(s, "tline-row")).toBe(4);
    expect(s).not.toContain('data-testid="sess-');
    expect(text(s)).not.toMatch(/DM|Upcoming|Played/);
    expect([ids(s, "tline-write"), ids(s, "tline-open-notes")]).toEqual([1, 1]);
  });

  test("FR-SESS-15 Write recap on the newest session without one, and on an open one; disabled offline", () => {
    const at = (o: Parameters<typeof tab>[0]) =>
      button(tab(o), "tline-write").map((b) => b.match(/data-record-id="([^"]+)"/)?.[1]);
    expect(at({ role: "player" })).toEqual(["3"]);
    expect(at({ role: "player", open: { session: "1" } })).toEqual(["3", "1"]);
    expect(button(tab({ state: "reconnecting" }), "tline-write")[0]).toContain('disabled=""');
  });

  test("FR-SESS-08 an open upcoming session: Set session, more and its DM note; no recap, no stats", () => {
    const s = tab({ open: { session: "NEXT" }, sessions: [NEXT], notes: [], days: { days: [] } });
    expect([ids(s, "sess-set"), ids(s, "sess-more")]).toEqual([1, 1]);
    expect(ids(s, "tline-write") + ids(s, "tline-stats") + ids(s, "tline-stats-note")).toBe(0);
  });

  test("SESS §7 offline: the rows stay, managing is disabled", () => {
    const s = tab({ state: "reconnecting", open: { session: "2" }, daysOpen: true });
    expect(ids(s, "tline-row")).toBe(5);
    const managing = ["sess-new", "sess-set", "sess-more", "sess-set-note", "sess-day-make"];
    for (const id of [...managing, "sess-day-add"]) {
      const all = button(s, id);
      expect(all.length).toBeGreaterThan(0);
      expect(all.every((b) => b.includes('disabled=""'))).toBe(true);
    }
  });

  test("FR-SESS-11 a session of several days lists the linked ones, for the DM", () => {
    const [one] = PLAYED as [SessionView];
    const two = { ...one, days: [...one.days, { day: `${YEAR}-11-30`, startsAt: null }] };
    const s = tab({ sessions: [two], open: { session: "1" } });
    expect(text(s)).toContain("Also holds 30 Nov");
    expect(ids(s, "sess-linked-day")).toBe(1);
    const player = tab({ sessions: [two], open: { session: "1" }, role: "player" });
    expect(ids(player, "sess-linked-day")).toBe(0);
  });

  test("SESS §7 empty, loading, failed; FR-SESS-19 the notice of a failed upgrade", () => {
    const none = { sessions: [], notes: [], days: { days: [] } };
    expect(text(tab(none))).toContain("No sessions yet");
    expect(ids(tab({ notes: null }), "tline-loading")).toBe(1);
    expect(ids(tab({ sessions: null }), "tline-loading")).toBe(1);
    const failed = tab({ sessions: null, failed: true });
    expect(text(failed)).toContain("Couldn't load the sessions");
    expect(ids(failed, "tline-retry")).toBe(1);
    // The notes are there all the same.
    expect(text(failed)).toContain("The first job");
    expect(ids(tab({}), "sess-upgrade-failed")).toBe(0);
    expect(ids(tab({ days: { days: [], upgradeFailed: true } }), "sess-upgrade-failed")).toBe(1);
  });

  test("FR-SESS-20 a session named by its date shows it once", () => {
    const dated = session("1", "12-22", { name: `22 Dec ${YEAR}` });
    const s = text(tab({ sessions: [dated], notes: [], days: { days: [] } }));
    expect(s.split("22 Dec")).toHaveLength(2);
  });

  test("SESS §7 a day a session holds by now is gone from No session at once, its count too", () => {
    const made = session("9", "12-10");
    const s = tab({ sessions: [...PLAYED, made], daysOpen: true });
    expect(ids(s, "sess-day")).toBe(1);
    expect(text(s)).toContain("Days in no session 1");
    const [one] = PLAYED as [SessionView];
    const linked = { ...one, days: DAYS.days.map(({ day }) => ({ day, startsAt: null })) };
    expect(ids(tab({ sessions: [linked], daysOpen: true }), "sess-days")).toBe(0);
  });

  test("SESS §7 what a day in no session says", () => {
    expect(DAYS.days.map(dayMeta)).toEqual(["14 lines, DM only", "1 line, 1 player"]);
    expect(dayMeta({ lines: 30, players: 2 })).toBe("30 lines, 2 players");
  });

  test("SESS §9 the days are asked again after a session changed; per log line only while the fold is open", () => {
    const frame = (type: string) =>
      ({ changes: [{ type, id: "x", op: "upsert", data: {} }] }) as unknown as EventFrame;
    expect(movesDays(frame("session"), false)).toBe(true);
    expect([false, true].map((o) => movesDays(frame("game-log-entry"), o))).toEqual([false, true]);
    expect(movesDays(frame("token"), true)).toBe(false);
  });
});

describe("FR-TLINE-10 the Stats fold", () => {
  const recapOf = (o: {
    downed?: number;
    fights?: { events: number; more?: number }[];
    played?: boolean;
    loot?: number;
  }) =>
    ({
      played: o.played ?? true,
      fights: (o.fights ?? []).map(({ events, ...more }) => ({
        downed: { events: Array(events).fill({}), ...more },
      })),
      party: [{ downed: o.downed ?? 0 }, { downed: 0 }],
      loot: {
        rows: Array(o.loot ?? 1).fill({}),
        totals: { coins: { pp: 0, gp: 420, ep: 0, sp: 0, cp: 0 } },
      },
    }) as unknown as Recap;
  const line = (recap: Recap | null) => statsLine({ play: [{ fromN: 1, toN: 9 }] }, recap);

  test("FR-TLINE-10 the line: fights, downs and net gold; nothing before the answer", () => {
    expect(line(null)).toBe("");
    expect(line(recapOf({ downed: 1, fights: [{ events: 1 }] }))).toBe(
      "1 fight · 1 down · +420 gp",
    );
    // An ally the fight names, though no character fell; past the list's end; outside any fight.
    expect(line(recapOf({ fights: [{ events: 1 }] }))).toContain("· 1 down ·");
    const many = recapOf({ downed: 2, fights: [{ events: 10, more: 2 }, { events: 1 }] });
    expect(line(many)).toContain("· 13 downs ·");
    expect(line(recapOf({ downed: 1 }))).toBe("0 fights · 1 down · +420 gp");
  });

  test("FR-SESS-23 without play the line says so at once; only its loot can be opened", () => {
    expect(text(tab({ open: { session: "3" }, role: "player" }))).toContain(NOT_PLAYED);
    // Play this viewer can't see is no play; the answer decides, not the record.
    expect(line(recapOf({ played: false }))).toBe(NOT_PLAYED);
    expect(statsLine({ play: [] }, recapOf({ fights: [{ events: 0 }] }))).toContain("1 fight");
    expect([0, 1].map((loot) => hasSections(recapOf({ played: false, loot })))).toEqual([
      false,
      true,
    ]);
    expect([null, recapOf({ loot: 0 })].map(hasSections)).toEqual([true, true]);
  });
});
