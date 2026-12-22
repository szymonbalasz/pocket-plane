// Protocol §216 (#489): who may report, the limits, and what the log line holds.
import { beforeEach, describe, expect, test } from "bun:test";
import { CLIENT_ERRORS_PER_MINUTE } from "@shared/client-errors/schemas";
import { createApp } from "../../app";
import { manualClock } from "../../commands/context";
import { campaign, eventLog, player } from "../../db/schema";
import type { Logger } from "../../log";
import type { Services } from "../../services";
import { createTestServices, TEST_SECRET } from "../../testing/services";

const ANNA = "annaLinkToken_01234567";
const BEN = "benLinkToken_012345678";
const DM = `Bearer ${TEST_SECRET}`;

describe("POST /api/client-errors (#489)", () => {
  let s: Services;
  let app: ReturnType<typeof createApp>;
  let clock: ReturnType<typeof manualClock>;
  let lines: string[];

  beforeEach(() => {
    clock = manualClock();
    s = createTestServices({ clock });
    lines = [];
    const error = (m: string, extra?: unknown) => {
      lines.push(extra === undefined ? m : `${m} ${extra}`);
    };
    s.log = { ...s.log, error } satisfies Logger;
    const at = "2026-12-22T19:00:00.000Z";
    s.db
      .insert(campaign)
      .values({ id: "c1", name: "Camp", active: false, createdAt: at, updatedAt: at })
      .run();
    s.db
      .insert(player)
      .values([
        {
          id: "p1",
          campaignId: "c1",
          name: "Anna",
          linkToken: ANNA,
          color: "#112233",
          createdAt: at,
          updatedAt: at,
        },
        {
          id: "p2",
          campaignId: "c1",
          name: "Ben",
          linkToken: BEN,
          color: "#112233",
          createdAt: at,
          updatedAt: at,
        },
      ] as (typeof player.$inferInsert)[])
      .run();
    app = createApp(s);
  });

  const report = { client: "player", where: "map", message: "boom" };
  const post = (auth: string | null, body: unknown = report) =>
    app.request("/api/client-errors", {
      method: "POST",
      headers: { "content-type": "application/json", ...(auth && { authorization: auth }) },
      body: JSON.stringify(body),
    });

  test("#489 a player's and the DM's report: one error line each with role and name, nothing stored", async () => {
    const events = s.db.select().from(eventLog).all().length;
    expect((await post(`Player ${ANNA}`)).status).toBe(204);
    expect((await post(DM, { ...report, client: "dm", stack: "Error: boom\n  at x" })).status).toBe(
      204,
    );
    expect(lines).toEqual([
      'client error: player "Anna", player client, in map: boom',
      "client error: dm, dm client, in map: boom | Error: boom | at x",
    ]);
    expect(s.db.select().from(eventLog).all()).toHaveLength(events);
  });

  test("#489 no or a wrong credential → 401, no line", async () => {
    for (const auth of [
      null,
      "Bearer wrong-secret-1",
      "Player nope",
      `Player ${ANNA}x`,
      "Basic a",
    ]) {
      expect((await post(auth)).status).toBe(401);
    }
    expect(lines).toEqual([]);
  });

  test("#489 limits: message 500, stack 4,000, known fields only, small body", async () => {
    const full = { ...report, message: "m".repeat(500), stack: "\u0001".repeat(4000) };
    expect((await post(DM, full)).status).toBe(204);
    for (const bad of [
      { ...report, message: "m".repeat(501) },
      { ...report, stack: "s".repeat(4001) },
      { ...report, message: "" },
      { ...report, client: "admin" },
      { ...report, url: "http://x/p/token" },
      { ...report, stack: "s".repeat(40_000) },
    ]) {
      expect((await post(DM, bad)).status).toBe(400);
    }
    expect(lines).toHaveLength(1);
  });

  test("#489 at most 10 a minute per person; others aren't affected; free again after a minute", async () => {
    for (let i = 0; i < CLIENT_ERRORS_PER_MINUTE; i++) {
      expect((await post(`Player ${ANNA}`)).status).toBe(204);
    }
    expect((await post(`Player ${ANNA}`)).status).toBe(429);
    expect((await post(`Player ${BEN}`)).status).toBe(204);
    expect((await post(DM)).status).toBe(204);
    expect(lines).toHaveLength(12);
    clock.advance(60_000);
    expect((await post(`Player ${ANNA}`)).status).toBe(204);
  });

  test("#489 never the link token or the DM secret, wherever the browser put it", async () => {
    await post(`Player ${ANNA}`, {
      client: "player",
      where: `/p/${ANNA}`,
      message: `failed for ${ANNA} and /p/${BEN}`,
      stack: `at https://x.example/p/${ANNA}:1:2 with ${TEST_SECRET}`,
    });
    expect(lines).toHaveLength(1);
    for (const secret of [ANNA, BEN, TEST_SECRET]) expect(lines[0]).not.toContain(secret);
  });

  test("#489 one line whatever is sent: line breaks, control and invisible characters go", async () => {
    await post(`Player ${ANNA}`, {
      ...report,
      where: "map\r\n2026-12-22 ERROR forged",
      message: "a\u001b[31mred\u0000\u202eflip\u2028next",
      stack: "one\n\n  two\ttab",
    });
    expect(lines).toEqual([
      'client error: player "Anna", player client, in map | 2026-12-22 ERROR forged: a [31mred flip | next | one | two tab',
    ]);
  });
});
