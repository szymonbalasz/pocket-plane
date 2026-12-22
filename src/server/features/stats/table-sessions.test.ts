// FR-TLINE-01, -02: `stats.query {scope: "sessions"}` with `table` and `olderTo`, in-process, over
// synthetic log lines: the caps, the DM and players agreeing on every table session, the ack size.
import { describe, expect, test } from "bun:test";
import { dayOf } from "@shared/session-timeline/days";
import {
  ACK_MAX_BYTES,
  DM_ONLY_SESSIONS_MAX,
  PlayerSessionsResult,
  SESSIONS_MAX,
  type SessionsResult,
} from "@shared/stats/schemas";
import { fixedClock } from "../../commands/context";
import { gameLogEntry } from "../../db/schema";
import { statsSetup } from "./testing";

const HOUR = 3_600_000;
const T0 = Date.parse("2020-01-01T18:00:00.000Z");
const iso = (ms: number) => fixedClock(ms).iso();

/** Log lines straight into the table; the ambush's own lines come first (`n` continues). */
function withLines(lines: { at: number; pub: boolean }[]) {
  const t = statsSetup();
  // The setup's lines sit at the manual clock (2026): out of the way of a synthetic past.
  t.s.db.$client.run("DELETE FROM game_log_entry");
  t.memory().cache.drop(t.h.campaignId);
  const rows = lines.map((l, i) => ({
    id: `line-${i}`,
    campaignId: t.h.campaignId,
    n: i + 1,
    at: iso(l.at),
    kind: "roll",
    category: "other" as const,
    public: l.pub,
    undone: false,
    rollerRole: "dm" as const,
    rollerPlayerId: null,
    actorName: "DM",
    payload: {},
    dmPayload: null,
    rollIds: [],
    encounterId: null,
    audiencePlayerId: null,
    supersededBy: null,
  }));
  for (let i = 0; i < rows.length; i += 200) {
    t.s.db
      .insert(gameLogEntry)
      .values(rows.slice(i, i + 200))
      .run();
  }
  return t;
}

const tablesOf = (r: SessionsResult) => r.sessions.flatMap((s) => (s.table ? [s.table] : []));

describe("FR-TLINE-02 the session list", () => {
  test("FR-TLINE-01 FR-TLINE-02 the DM gets the players' times and day; a prep night is null for the DM and absent for players", () => {
    const t = withLines([
      { at: T0 - HOUR, pub: false },
      { at: T0, pub: true },
      { at: T0 + 2 * HOUR, pub: true },
      { at: T0 + 3 * HOUR, pub: false },
      { at: T0 + 48 * HOUR, pub: false },
    ]);
    const table = { day: dayOf(iso(T0)), from: iso(T0), to: iso(T0 + 2 * HOUR) };
    const dm = t.sessions();
    expect(dm.sessions.map((s) => s.table)).toEqual([null, table]);
    // The DM's other fields are as before: their own times.
    expect(dm.sessions[1]).toMatchObject({ from: iso(T0 - HOUR), to: iso(T0 + 3 * HOUR) });
    const player = t.sessions(t.p1);
    expect(PlayerSessionsResult.parse(player)).toEqual({
      sessions: [{ fromN: 1, toN: 4, from: table.from, to: table.to, fights: 0, table }],
    });
    expect(t.sessions(t.p2)).toEqual(player);
  });

  test("FR-TLINE-02 past 200: the DM and players hold the same table sessions, the DM 100 DM-only ones too, within the ack limit", () => {
    // 230 table sessions, a prep night after each of the first 150.
    const lines: { at: number; pub: boolean }[] = [];
    for (let i = 0; i < 230; i++) {
      const start = T0 + i * 48 * HOUR;
      lines.push({ at: start, pub: true }, { at: start + 3 * HOUR, pub: true });
      if (i < 150) lines.push({ at: start + 24 * HOUR, pub: false });
    }
    const t = withLines(lines);
    const dm = t.sessions();
    const player = t.sessions(t.p1);
    expect(player.sessions).toHaveLength(SESSIONS_MAX);
    expect(dm.sessions).toHaveLength(SESSIONS_MAX + DM_ONLY_SESSIONS_MAX);
    expect(tablesOf(dm)).toEqual(tablesOf(player));
    // Newest first, and the newest of the cut ones is the 30th.
    expect(player.sessions[0]?.table?.from).toBe(iso(T0 + 229 * 48 * HOUR));
    const olderTo = iso(T0 + 29 * 48 * HOUR + 3 * HOUR);
    expect([dm.olderTo, player.olderTo]).toEqual([olderTo, olderTo]);
    // The DM-only ones are the newest 100 of the 150.
    const prep = dm.sessions.filter((s) => s.table === null);
    expect(prep.at(-1)?.from).toBe(iso(T0 + 50 * 48 * HOUR + 24 * HOUR));
    // Measured (protocol §217): 50,645 B for the DM's 300 rows, 39,245 B for a player's 200.
    const bytes = (r: SessionsResult) => Buffer.byteLength(JSON.stringify(r));
    expect(bytes(player)).toBeLessThan(42_000);
    expect(bytes(dm)).toBeLessThan(54_000);
    expect(54_000).toBeLessThan(ACK_MAX_BYTES);
  });

  test("FR-TLINE-02 nothing cut: no `olderTo`", () => {
    const t = withLines([{ at: T0, pub: true }]);
    expect(t.sessions()).not.toHaveProperty("olderTo");
  });
});
