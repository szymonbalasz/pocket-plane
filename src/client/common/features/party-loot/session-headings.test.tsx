// FR-TLINE-19 – -21 in Loot: rows grouped under session labels, and what the log shows without a
// session list. Live headings, tooltips and clicks: `e2e/loot-sessions.e2e.ts`.
import { describe, expect, test } from "bun:test";
import { LOOT_ENTRY_TYPE, type LootEntryRecord } from "@shared/party-loot/schemas";
import { lazyAfterSnapshot } from "@shared/protocol/lazy";
import { emptyStore } from "@shared/protocol/store";
import { lootRanges } from "@shared/session-timeline/loot-ranges";
import { renderToStaticMarkup } from "react-dom/server";
import { createStore } from "zustand";
import { TooltipProvider } from "../../components/ui/overlays";
import { SyncContext, type SyncState } from "../../sync/store";
import { type LabelSource, labelAt, recapsByDay } from "../session-timeline/labels";
import { SessionLabelText } from "../session-timeline/SessionLabelText";
import { LootLog } from "./LootLog";
import { bySession, newestFirst } from "./logic";

const session = (day: string, from: string, to: string, fromN: number) => ({
  fromN,
  day,
  fights: 0,
  from: `${from}:00.000Z`,
  to: `${to}:00.000Z`,
});
const src: LabelSource = {
  list: {
    ranges: lootRanges([
      session("2026-12-05", "2026-12-05T18:00", "2026-12-05T22:00", 1),
      // Two sessions on one day.
      session("2026-12-12", "2026-12-12T08:00", "2026-12-12T10:00", 20),
      session("2026-12-12", "2026-12-12T18:00", "2026-12-12T22:00", 40),
    ]),
    olderTo: null,
  },
  recaps: recapsByDay([
    {
      id: "n1",
      title: "The burnt ledger",
      category: "session",
      playedOn: "2026-12-12",
      deletedAt: null,
    },
  ]),
  thisYear: 2026,
};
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
  test("FR-TLINE-20 rows sit under label headings, newest first, moves included; two sessions on one day share one", () => {
    const groups = bySession(newestFirst(ENTRIES), (e) => labelAt(e.createdAt, src));
    expect(groups.map((g) => [g.label.text, g.entries.map((e) => e.id)])).toEqual([
      ["Since last session", ["after"]],
      ["The burnt ledger · 12 Dec", ["evening", "move", "morning"]],
      ["5 Dec", ["first"]],
      ["Before the first session", ["early"]],
    ]);
    expect(bySession([], () => ({ key: "x" }))).toEqual([]);
  });

  const render = (node: React.ReactNode, records = {}) => {
    const sync = createStore<SyncState>()(
      () =>
        ({
          state: "live",
          store: {
            ...emptyStore(),
            you: { campaignId: "c1", role: "player", playerId: "p1" },
            records,
          },
          lazy: lazyAfterSnapshot(1),
          connection: { onEvent: () => () => {}, load: () => null, sendIntent: async () => ({}) },
        }) as unknown as SyncState,
    );
    return renderToStaticMarkup(
      <SyncContext.Provider value={sync}>
        <TooltipProvider delayDuration={0} skipDelayDuration={0}>
          {node}
        </TooltipProvider>
      </SyncContext.Provider>,
    );
  };

  test("FR-TLINE-20 without the session list the log shows every row, no heading and no clock time", () => {
    const rows = Object.fromEntries(ENTRIES.map((e) => [e.id, e]));
    const html = render(<LootLog />, { [LOOT_ENTRY_TYPE]: rows });
    expect(html.match(/data-testid="loot-entry"/g)).toHaveLength(ENTRIES.length);
    expect(html).not.toContain("loot-session");
    expect(html).not.toContain("<time");
  });

  test("FR-TLINE-19 the three texts aren't links", () => {
    const html = render(<SessionLabelText label={labelAt("2026-12-15T10:00:00.000Z", src)} />);
    expect(html).toBe("<span>Since last session</span>");
  });
});
