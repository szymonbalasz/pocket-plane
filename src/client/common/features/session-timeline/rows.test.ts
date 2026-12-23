// The Sessions tab's rows and page memory (SESS §7; FR-TLINE-08, FR-SESS-01, -08, -15, -17, -20).
import { describe, expect, test } from "bun:test";
import type { NoteRecord } from "@shared/linked-notes/schemas";
import type { SessionView } from "@shared/sessions/schemas";
import { sessionList } from "../sessions/store";
import { canWrite, LIST_STEP, newestRecap, type OpenRow, openKey, tabRows } from "./rows";
import { createTimelineView } from "./view";

const by = { role: "dm" as const, playerId: null };
const note = (id: string, title: string, over: Partial<NoteRecord> = {}): NoteRecord => ({
  id,
  campaignId: "c",
  title,
  category: "session",
  playedOn: null,
  createdBy: by,
  updatedAt: "2026-12-20T00:00:00.000Z",
  updatedBy: by,
  deletedAt: null,
  deletedBy: null,
  ...over,
});
const BIN = { deletedAt: "2026-12-21T00:00:00.000Z", deletedBy: by };
const session = (id: string, date: string, over: Partial<SessionView> = {}): SessionView => ({
  id,
  name: id,
  date,
  recapNoteId: null,
  days: [{ day: date, startsAt: `${date}T00:00:00.000Z` }],
  movedLoot: [],
  play: [],
  ...over,
});
const LEDGER = note("ledger", "S2");
const JOB = note("job", "The first job");
const ALL = [
  session("S1", "2026-12-05"),
  session("S2", "2026-12-12", { recapNoteId: "ledger" }),
  session("S3", "2026-12-19"),
  session("S5", "2027-02-01", { upcoming: true }),
  session("S4", "2027-01-10", { upcoming: true }),
];
const rows = (
  notes: NoteRecord[],
  o: { open?: OpenRow; shown?: string; limit?: number; sessions?: SessionView[] } = {},
) =>
  tabRows({
    sessions: sessionList(o.sessions ?? ALL).sessions,
    notes,
    open: o.open ?? null,
    shown: o.shown ?? null,
    limit: o.limit ?? LIST_STEP,
  });
const ids = (list: { session: SessionView }[]) => list.map((r) => r.session.id);

describe("Sessions tab rows", () => {
  test("SESS §7 upcoming the next one first, played newest first, then the Session notes without a session by title", () => {
    const t = rows([
      LEDGER,
      JOB,
      note("a", "A beginning"),
      note("npc", "Duke", { category: "npc" }),
      note("bin", "Binned", BIN),
    ]);
    expect([ids(t.upcoming), ids(t.played)]).toEqual([
      ["S4", "S5"],
      ["S3", "S2", "S1"],
    ]);
    expect(t.notes.map((r) => r.note.id)).toEqual(["a", "job"]);
    expect(t.played.map((r) => r.recap?.id ?? null)).toEqual([null, "ledger", null]);
  });

  test("FR-SESS-15 a binned recap reads No recap yet and isn't listed under No session; the open one keeps its Restore", () => {
    const binned = { ...LEDGER, ...BIN };
    const t = rows([binned]);
    expect(t.played[1]?.recap).toBeNull();
    expect(t.notes).toEqual([]);
    const open = { session: "S2" };
    const o = rows([binned], { open, shown: "ledger" });
    expect(o.played[1]?.recap?.id).toBe("ledger");
    expect(canWrite(o.played[1] as never, true, o)).toBe(true);
    // A note without a session, binned while open.
    const job = { ...JOB, ...BIN };
    const kept = rows([job], { open: { note: "job" }, shown: "job" });
    expect(kept.notes.map((r) => r.key)).toEqual(["job"]);
    expect(rows([job], { open: { note: "job" } }).notes).toEqual([]);
  });

  test("FR-SESS-15 Write recap: the newest played session without one, and any open one; never an upcoming one", () => {
    const at = (open?: string) => {
      const t = rows([LEDGER]);
      return [...t.upcoming, ...t.played]
        .filter((r) => canWrite(r, r.session.id === open, t))
        .map((r) => r.session.id);
    };
    expect(at()).toEqual(["S3"]);
    expect(at("S1")).toEqual(["S3", "S1"]);
    expect(at("S2")).toEqual(["S3"]);
    expect(at("S4")).toEqual(["S3"]);
  });

  test("FR-SESS-17 a note that becomes a session's recap stays open under the same key; taken off, the session stays open", () => {
    const open: OpenRow = { note: "job" };
    expect(openKey(rows([JOB], { open }), open)).toBe("job");
    const linked = ALL.map((s) => (s.id === "S1" ? { ...s, recapNoteId: "job" } : s));
    const t = rows([JOB], { open, sessions: linked });
    expect(t.notes).toEqual([]);
    expect(openKey(t, open)).toBe("job");
    expect(t.played.at(-1)).toMatchObject({ key: "job", session: { id: "S1" } });
    expect(openKey(rows([JOB]), { session: "S1" })).toBe("S1");
    expect(openKey(rows([JOB]), { session: "gone" })).toBeNull();
    expect(openKey(rows([JOB]), null)).toBeNull();
  });

  test("FR-SESS-01 the newest 200, Show older adds 200; the one a name opened shows however old", () => {
    const many = Array.from({ length: 450 }, (_x, i) => {
      const day = new Date(Date.UTC(2025, 0, 1 + i)).toISOString().slice(0, 10);
      return session(`n${i}`, day);
    });
    const t = rows([], { sessions: many });
    expect([t.played.length, t.older, t.played[0]?.session.id]).toEqual([200, 250, "n449"]);
    expect(rows([], { sessions: many, limit: 400 }).older).toBe(50);
    const far = rows([], { sessions: many, open: { session: "n100" } });
    expect([far.played.at(-1)?.session.id, far.older]).toEqual(["n100", 100]);
  });
});

describe("FR-TLINE-08 one row open at a time", () => {
  test("FR-TLINE-08 opening another row closes the first and its Stats; closing the window resets", () => {
    const v = createTimelineView();
    v.open({ session: "a" });
    v.shows("n");
    v.toggleStats();
    v.open({ session: "b" });
    expect(v.state.getState()).toMatchObject({
      open: { session: "b" },
      stats: false,
      looked: true,
      shown: null,
    });
    v.showOlder();
    expect(v.state.getState().limit).toBe(2 * LIST_STEP);
    v.reset();
    expect(v.state.getState()).toMatchObject({ open: null, looked: false, limit: LIST_STEP });
  });

  test("FR-TLINE-08 FR-SESS-20 the newest recap opens at the first look; a name's click opens its session once", () => {
    expect(newestRecap(rows([LEDGER]))).toEqual({ session: "S2" });
    expect(newestRecap(rows([JOB]))).toBeNull();
    const v = createTimelineView();
    v.take({ sessionId: "S1", ask: 1 });
    expect(v.state.getState()).toMatchObject({ open: { session: "S1" }, reveal: 1 });
    v.open(null);
    v.take({ sessionId: "S1", ask: 1 });
    expect(v.state.getState().open).toBeNull();
    v.take({ sessionId: "S1", ask: 2 });
    expect(v.state.getState()).toMatchObject({ open: { session: "S1" }, reveal: 2 });
  });
});
