// FR-TLINE-20, -21, FR-SESS-20 in Loot: rows grouped under session names, and what the log shows without a
// session list. Live headings, tooltips and clicks: `e2e/loot-sessions.e2e.ts`.
import { describe, expect, test } from "bun:test";
import { LOOT_ENTRY_TYPE, type LootEntryRecord } from "@shared/party-loot/schemas";
import { lazyAfterSnapshot, markLoaded } from "@shared/protocol/lazy";
import { emptyStore } from "@shared/protocol/store";
import type { SessionView } from "@shared/sessions/schemas";
import { SESSION_TYPE } from "@shared/sessions/schemas";
import { renderToStaticMarkup } from "react-dom/server";
import { createStore } from "zustand";
import { TooltipProvider } from "../../components/ui/overlays";
import { SyncContext, type SyncState } from "../../sync/store";
import { createWindowRegistry } from "../play-shell/registry";
import { ShellProvider } from "../play-shell/ShellContext";
import { EARLIER, labelOf, labelsOf, withDate } from "../sessions/labels";
import { SessionLabelText } from "../sessions/SessionLabelText";
import { sessionList } from "../sessions/store";
import { LootLog } from "./LootLog";
import { bySession, newestFirst } from "./logic";

const session = (id: string, name: string, date: string): SessionView => ({
  id,
  name,
  date,
  recapNoteId: null,
  days: [{ day: date, startsAt: `${date}T00:00:00.000Z` }],
  movedLoot: [],
  play: [],
});
const SESSIONS = [
  session("s1", "Session 1", "2026-12-05"),
  session("s2", "The burnt ledger", "2026-12-12"),
];
const list = sessionList(SESSIONS);
const label = (e: Pick<LootEntryRecord, "createdAt" | "sessionId">) =>
  labelOf(list.ofLoot(e), 2026);
const entry = (id: string, at: string, over: Partial<LootEntryRecord> = {}): LootEntryRecord =>
  ({
    id,
    campaignId: "c1",
    kind: "loot",
    from: { kind: "world" },
    to: { kind: "party" },
    text: id,
    cp: 0,
    sp: 0,
    ep: 0,
    gp: 1,
    pp: 0,
    createdAt: `${at}:00.000Z`,
    editedAt: null,
    ...over,
  }) as LootEntryRecord;
const ENTRIES = [
  entry("early", "2026-11-01T10:00"),
  entry("first", "2026-12-05T19:00"),
  entry("morning", "2026-12-12T09:00"),
  entry("move", "2026-12-12T17:00", { kind: "move" }),
  entry("evening", "2026-12-12T21:00"),
  entry("after", "2026-12-15T10:00"),
];

describe("Loot by session", () => {
  test("FR-TLINE-20 FR-SESS-20 rows sit under session names, newest first, moves included; loot after a session is still its loot", () => {
    const groups = bySession(newestFirst(ENTRIES), label);
    expect(groups.map((g) => [g.label.text, g.label.date, g.entries.map((e) => e.id)])).toEqual([
      ["The burnt ledger", "12 Dec", ["after", "evening", "move", "morning"]],
      ["Session 1", "5 Dec", ["first"]],
      ["Earlier", null, ["early"]],
    ]);
    expect(bySession([], () => ({ key: "x", day: null }))).toEqual([]);
  });

  test("FR-SESS-13 an entry the DM moved sits under that session's heading", () => {
    const moved = entry("sword", "2026-12-12T20:00", { sessionId: "s1" });
    const groups = bySession(newestFirst([...ENTRIES, moved]), label);
    expect(groups.find((g) => g.label.key === "s1")?.entries.map((e) => e.id)).toEqual([
      "sword",
      "first",
    ]);
  });

  test("FR-SESS-13 headings go by the session's date: a new item moved to an older one doesn't lift it", () => {
    const moved = entry("ring", "2026-12-20T20:00", { sessionId: "s1" });
    const groups = bySession(newestFirst([...ENTRIES, moved]), label);
    expect(groups.map((g) => g.label.key)).toEqual(["s2", "s1", "earlier"]);
    expect(groups[1]?.entries.map((e) => e.id)).toEqual(["ring", "first"]);
  });

  test("FR-SESS-20 a session named by its date says it once", () => {
    const named = (name: string) => withDate(labelOf(session("s", name, "2026-12-22"), 2026));
    expect(["22 Dec 2026", "22 Dec 2026 (2)", "The heist"].map(named)).toEqual([
      "22 Dec 2026",
      "22 Dec 2026 (2)",
      "The heist · 22 Dec",
    ]);
    // Another day's name isn't its date.
    expect(named("21 Dec 2026")).toBe("21 Dec 2026 · 22 Dec");
  });

  test("FR-TLINE-21 an item's sessions, newest first, each once; the date has its year when it isn't this one", () => {
    const times = ["2026-12-05T19:00", "2026-12-12T09:00", "2026-11-01T10:00", "2026-12-12T21:00"];
    const labels = labelsOf(
      times.map((t) => `${t}:00.000Z`),
      list,
      2027,
    );
    expect(labels.map(withDate)).toEqual([
      "The burnt ledger · 12 Dec 2026",
      "Session 1 · 5 Dec 2026",
      "Earlier",
    ]);
  });

  const render = (
    node: React.ReactNode,
    records = {},
    loaded = false,
    role: "dm" | "player" = "player",
  ) => {
    const lazy = lazyAfterSnapshot(1);
    const sync = createStore<SyncState>()(
      () =>
        ({
          state: "live",
          store: {
            ...emptyStore(),
            you: { campaignId: "c1", role, playerId: role === "dm" ? null : "p1" },
            records,
          },
          lazy: loaded ? { ...lazy, loaded: markLoaded(lazy.loaded, SESSION_TYPE) } : lazy,
          connection: { onEvent: () => () => {}, load: () => null, sendIntent: async () => ({}) },
        }) as unknown as SyncState,
    );
    // The shell's provider reads the page's title.
    const g = globalThis as { document?: unknown };
    g.document = { title: "", hidden: false };
    try {
      return renderToStaticMarkup(
        <SyncContext.Provider value={sync}>
          <TooltipProvider delayDuration={0} skipDelayDuration={0}>
            {node}
          </TooltipProvider>
        </SyncContext.Provider>,
      );
    } finally {
      delete g.document;
    }
  };

  test("FR-TLINE-20 without the session list the log shows every row, no heading and no clock time", () => {
    const rows = Object.fromEntries(ENTRIES.map((e) => [e.id, e]));
    const html = render(<LootLog />, { [LOOT_ENTRY_TYPE]: rows });
    expect(html.match(/data-testid="loot-entry"/g)).toHaveLength(ENTRIES.length);
    expect(html).not.toContain("loot-session");
    expect(html).not.toContain("<time");
  });

  test("FR-SESS-20 with it, each session's name heads its rows", () => {
    const rows = Object.fromEntries(ENTRIES.map((e) => [e.id, e]));
    const sessions = Object.fromEntries(SESSIONS.map((x) => [x.id, x]));
    const node = (
      <ShellProvider registry={createWindowRegistry("player", [])}>
        <LootLog />
      </ShellProvider>
    );
    const html = render(node, { [LOOT_ENTRY_TYPE]: rows, [SESSION_TYPE]: sessions }, true);
    expect([...(html.match(/data-testid="loot-session" data-record-id="[^"]+"/g) ?? [])]).toEqual(
      ["s2", "s1", "earlier"].map((id) => `data-testid="loot-session" data-record-id="${id}"`),
    );
  });

  test("FR-SESS-13 Move to session… is the DM's, and only on loot players can see", () => {
    const hidden = entry("gem", "2026-12-12T20:00", { itemHidden: true });
    const rows = Object.fromEntries([...ENTRIES, hidden].map((e) => [e.id, e]));
    const buttons = (role: "dm" | "player") => {
      const node = (
        <ShellProvider registry={createWindowRegistry(role, [])}>
          <LootLog />
        </ShellProvider>
      );
      const html = render(node, { [LOOT_ENTRY_TYPE]: rows }, true, role);
      return html.split('data-testid="sess-move-loot"').length - 1;
    };
    // `ENTRIES` holds one move from the world to the party, visible too.
    expect([buttons("dm"), buttons("player")]).toEqual([ENTRIES.length, 0]);
  });

  test("FR-SESS-20 Earlier isn't a link", () => {
    expect(render(<SessionLabelText label={EARLIER} />)).toBe("<span>Earlier</span>");
  });
});
