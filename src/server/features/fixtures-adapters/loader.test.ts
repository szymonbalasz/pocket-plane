import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { dayOf } from "@shared/session-timeline/days";
import type { CommandContext } from "../../commands/context";
import * as contextModule from "../../commands/context";
import { parseConfig } from "../../config";
import { closeDb, openFileDb } from "../../db/client";
import { campaign, gameLogEntry, player } from "../../db/schema";
import { silentLogger } from "../../log";
import { acquireLock, LockHeldError, lockPath } from "../../runtime/lock";
import { readManifest, writeManifest } from "../../runtime/manifest";
import { StartupError, startServer } from "../../server";
import { addPlayer, createCampaign } from "../campaign-management/commands";
import { rollCommand } from "../dice-roll-log/commands";
import { lootAdd } from "../party-loot/commands";
import { defineBundle, defineFixture, type FixtureLibrary, step } from "./fixture-types";
import { FixtureError, load, reset, resetAndLoad, resolveBundle } from "./loader";

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) {
    try {
      // Retries EBUSY / EPERM / ENOTEMPTY a few times (Node's rmSync backoff).
      rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    } catch (err) {
      // Windows: a just-closed SQLite handle (or a scanner) can hold a file past the retries;
      // a leftover OS temp dir is harmless, so teardown must not fail the test.
      const code = (err as NodeJS.ErrnoException).code;
      if (code !== "EBUSY" && code !== "EPERM") throw err;
    }
  }
});

function tempConfig(env: Record<string, string> = {}) {
  const dir = mkdtempSync(path.join(os.tmpdir(), "pp-loader-test-"));
  dirs.push(dir);
  return parseConfig({
    PP_PORT: "0",
    PP_DATA_DIR: dir,
    PP_DATA_DISPOSABLE: "1",
    PP_DM_SECRET: "loader-test-secret",
    ...env,
  });
}

const fx = {
  campaign: defineFixture({
    key: "campaign",
    kind: "setup",
    requires: [],
    ownerSpec: "t",
    steps: [step(createCampaign, { name: "C" })],
  }),
  p1: defineFixture({
    key: "p1",
    kind: "setup",
    requires: ["campaign"],
    ownerSpec: "t",
    steps: [step(addPlayer, { name: "P1" })],
  }),
  p2: defineFixture({
    key: "p2",
    kind: "setup",
    requires: ["campaign"],
    ownerSpec: "t",
    steps: [step(addPlayer, { name: "P2" })],
  }),
  broken: defineFixture({
    key: "broken",
    kind: "setup",
    requires: ["p1"],
    ownerSpec: "t",
    steps: [step(addPlayer, { name: "OK" }), step(addPlayer, { name: "p1" })],
  }),
  // A step sent as a player (CBT §13.1 `late-hit-ruled`): `as` names a loaded player fixture.
  asP1: defineFixture({
    key: "as-p1",
    kind: "setup",
    requires: ["p1"],
    ownerSpec: "t",
    steps: [
      step(rollCommand, { expression: "1d20", manual: { diceTotal: 7 } }, { as: "p1" }),
      step(rollCommand, { expression: "1d20", manual: { diceTotal: 8 } }),
    ],
  }),
  // `agoMinutes` (TLINE §13): a day-named player and a roll, each at its fixture's own clock.
  ago2d: defineFixture({
    key: "ago-2d",
    kind: "setup",
    requires: ["p1"],
    ownerSpec: "t",
    agoMinutes: 2 * 24 * 60,
    steps: [
      step(rollCommand, { expression: "1d20", manual: { diceTotal: 3 } }),
      step(addPlayer, (r) => ({ name: `Day ${r.day()}` })),
    ],
  }),
  ago1d: defineFixture({
    key: "ago-1d",
    kind: "setup",
    requires: ["p1"],
    ownerSpec: "t",
    agoMinutes: 24 * 60,
    steps: [step(rollCommand, { expression: "1d20", manual: { diceTotal: 4 } })],
  }),
  agoSilent: defineFixture({
    key: "ago-silent",
    kind: "setup",
    requires: ["p1"],
    ownerSpec: "t",
    agoMinutes: 9 * 24 * 60,
    steps: [step(addPlayer, { name: "Silent" })],
  }),
  agoLoot: defineFixture({
    key: "ago-loot",
    kind: "setup",
    requires: ["p1"],
    ownerSpec: "t",
    agoMinutes: 3 * 24 * 60,
    steps: [step(lootAdd, { text: "Coins", gp: 1 })],
  }),
  asMissing: defineFixture({
    key: "as-missing",
    kind: "setup",
    requires: ["p1"],
    ownerSpec: "t",
    steps: [step(rollCommand, { expression: "1d20" }, { as: "p2" })],
  }),
  cycA: defineFixture({
    key: "cyc-a",
    kind: "setup",
    requires: ["cyc-b"],
    ownerSpec: "t",
    steps: [],
  }),
  cycB: defineFixture({
    key: "cyc-b",
    kind: "setup",
    requires: ["cyc-a"],
    ownerSpec: "t",
    steps: [],
  }),
  missing: defineFixture({
    key: "missing",
    kind: "setup",
    requires: ["nope"],
    ownerSpec: "t",
    steps: [],
  }),
};

const lib: FixtureLibrary = {
  fixtures: Object.values(fx),
  bundles: [
    defineBundle({ name: "base", includes: [], fixtures: ["campaign", "p1"] }),
    defineBundle({ name: "two", includes: ["base"], fixtures: ["p2", "p1"] }),
    defineBundle({ name: "nested", includes: ["two"], fixtures: ["campaign"] }),
    defineBundle({ name: "no-base", includes: [], fixtures: ["p1"] }),
    defineBundle({ name: "broken", includes: ["base"], fixtures: ["broken"] }),
    defineBundle({ name: "cycle", includes: ["base"], fixtures: ["cyc-a"] }),
    defineBundle({ name: "missing", includes: ["base"], fixtures: ["missing"] }),
    defineBundle({ name: "unknown", includes: ["base"], fixtures: ["what"] }),
    defineBundle({ name: "as-player", includes: ["base"], fixtures: ["as-p1"] }),
    defineBundle({ name: "ago", includes: ["base"], fixtures: ["ago-2d", "ago-1d", "ago-silent"] }),
    defineBundle({ name: "ago-wrong", includes: ["base"], fixtures: ["ago-1d", "ago-2d"] }),
    defineBundle({ name: "ago-loot-wrong", includes: ["base"], fixtures: ["ago-1d", "ago-loot"] }),
    defineBundle({ name: "as-missing", includes: ["base"], fixtures: ["as-missing"] }),
  ],
};

describe("FR-FIX-29 agoMinutes (TLINE §13)", () => {
  const NOW = Date.parse("2026-10-22T19:40:31.000Z");

  test("FR-FIX-29 a fixture runs at the anchor − agoMinutes; refs.day() is that day; others stay at the anchor", async () => {
    const config = tempConfig();
    await resetAndLoad(config, lib, "ago", { now: NOW });
    const db = openFileDb(config.dbPath);
    const lines = db.select().from(gameLogEntry).all();
    const players = db.select().from(player).all();
    closeDb(db);
    expect(lines.map((l) => l.at)).toEqual([
      "2026-10-20T19:40:00.000Z",
      "2026-10-21T19:40:00.000Z",
    ]);
    const made = Object.fromEntries(players.map((p) => [p.name, p.createdAt]));
    expect(made).toEqual({
      P1: "2026-10-22T19:40:00.000Z",
      [`Day ${dayOf("2026-10-20T19:40:00.000Z")}`]: "2026-10-20T19:40:00.000Z",
      Silent: "2026-10-13T19:40:00.000Z",
    });
  });

  test.each(["ago-wrong", "ago-loot-wrong"])(
    "FR-FIX-29 %s: a log line or loot entry older than the newest is refused, and nothing stays",
    async (bundle) => {
      const config = tempConfig();
      await expect(resetAndLoad(config, lib, bundle)).rejects.toThrow(/older than the campaign's/);
      expect(readManifest(config.dataDir)?.status).toBe("empty");
    },
  );
});

describe("resolution (FR-FIX-04, FR-FIX-15)", () => {
  test("FR-FIX-15 flattens includes, dedupes, orders by dependency then declaration", () => {
    expect(resolveBundle(lib, "two").map((f) => f.key)).toEqual(["campaign", "p1", "p2"]);
    expect(resolveBundle(lib, "nested").map((f) => f.key)).toEqual(["campaign", "p1", "p2"]);
    expect(resolveBundle(lib, "broken").map((f) => f.key)).toEqual(["campaign", "p1", "broken"]);
  });

  test("FR-FIX-15 every bundle except base includes base", () => {
    expect(() => resolveBundle(lib, "no-base")).toThrow(/must include "base"/);
  });

  test("FR-FIX-04 unknown bundle / fixture, missing dependency, cycle", () => {
    expect(() => resolveBundle(lib, "zzz")).toThrow(/Unknown bundle/);
    expect(() => resolveBundle(lib, "unknown")).toThrow(/unknown fixture "what"/);
    expect(() => resolveBundle(lib, "missing")).toThrow(/requires unknown fixture "nope"/);
    expect(() => resolveBundle(lib, "cycle")).toThrow(/cycle/);
  });
});

describe("reset and load", () => {
  test("FR-FIX-01/03/09 reset-and-load writes rows and a complete manifest without the DM secret", async () => {
    const config = tempConfig();
    const m = await resetAndLoad(config, lib, "two");
    expect(m.status).toBe("complete");
    expect(m.fixtures).toEqual(["campaign", "p1", "p2"]);
    expect(Object.keys(m.records)).toEqual(["campaign", "p1", "p2"]);
    expect(m.records.p1?.player).toHaveLength(1);
    expect(m.playerLinks.map((l) => l.player)).toEqual(["P1", "P2"]);
    expect(JSON.stringify(readManifest(config.dataDir))).not.toContain(config.dmSecret);
    await reset(config);
    const db = openFileDb(config.dbPath);
    expect(db.select().from(campaign).all()).toHaveLength(0);
    closeDb(db);
    expect(readManifest(config.dataDir)?.status).toBe("empty");
    expect(existsSync(config.assetDir)).toBe(true);
  });

  test("FR-FIX-06 load on a non-empty DB → refuses with 'reset first'", async () => {
    const config = tempConfig();
    await resetAndLoad(config, lib, "base");
    await expect(load(config, lib, "base")).rejects.toThrow(/Reset first/);
  });

  test("FR-FIX-05 a failing step → back to empty, error names bundle, fixture, step, command, message", async () => {
    const config = tempConfig();
    const err = (await resetAndLoad(config, lib, "broken").catch((e: unknown) => e)) as Error;
    expect(err).toBeInstanceOf(FixtureError);
    expect(err.message).toContain('bundle "broken"');
    expect(err.message).toContain('fixture "broken"');
    expect(err.message).toContain("step 1");
    expect(err.message).toContain('"player.add"');
    expect(err.message).toContain("already exists");
    expect(readManifest(config.dataDir)?.status).toBe("empty");
    const db = openFileDb(config.dbPath);
    expect(db.select().from(campaign).all()).toHaveLength(0);
    closeDb(db);
  });

  test("FR-FIX-05 a step `as` a player fixture runs as that player; the others as the DM; an unloaded one fails", async () => {
    const config = tempConfig();
    const m = await resetAndLoad(config, lib, "as-player");
    const db = openFileDb(config.dbPath);
    const rows = db.select().from(gameLogEntry).all();
    closeDb(db);
    expect(rows.map((r) => [r.rollerRole, r.rollerPlayerId])).toEqual([
      ["player", m.records.p1?.player?.[0] ?? null],
      ["dm", null],
    ]);
    const err = (await resetAndLoad(tempConfig(), lib, "as-missing").catch(
      (e: unknown) => e,
    )) as Error;
    expect(err).toBeInstanceOf(FixtureError);
    expect(err.message).toContain('Fixture "p2" has not been loaded yet');
  });

  test("FR-FIX-04 pre-flight failure writes nothing", async () => {
    const config = tempConfig();
    await expect(resetAndLoad(config, lib, "cycle")).rejects.toThrow(FixtureError);
    expect(readManifest(config.dataDir)).toBeNull();
    const t = tempConfig();
    await expect(resetAndLoad(t, lib, "zzz")).rejects.toThrow(/Unknown bundle/);
  });
});

describe("seeded seams per fixture key (ADR-0022, FR-DICE-03)", () => {
  test("FR-DICE-03 the loader reseeds ctx (IDs, tokens, dice) per fixture key, disposable only", async () => {
    const spy = spyOn(contextModule, "seededContext");
    try {
      await resetAndLoad(tempConfig(), lib, "two");
      expect(spy.mock.calls.map(([o]) => [o.key, o.disposable])).toEqual([
        ["campaign", true],
        ["p1", true],
        ["p2", true],
      ]);
      // Each fixture's dice stream is the one seeded from its own key, whatever the bundle.
      for (const [i, key] of ["campaign", "p1", "p2"].entries()) {
        const ctx = spy.mock.results[i]?.value as CommandContext;
        const fresh = contextModule.seededDice({ disposable: true, key });
        const a = Array.from({ length: 8 }, () => ctx.dice.next());
        expect(a).toEqual(Array.from({ length: 8 }, () => fresh.next()));
      }
    } finally {
      spy.mockRestore();
    }
  });
});

describe("guards and locks (FR-FIX-02, 27, 28)", () => {
  test("FR-FIX-02 refuses when the data dir is not flagged disposable", async () => {
    const config = { ...tempConfig(), disposable: false };
    await expect(reset(config)).rejects.toThrow(/not flagged disposable/);
    expect(readManifest(config.dataDir)).toBeNull();
  });

  test("FR-FIX-02 refuses a data dir outside <worktree>/data and the OS temp dir", async () => {
    const config = tempConfig();
    const outside = {
      ...config,
      dataDir: path.join(config.root, "src"),
      dbPath: path.join(config.root, "src", "x.db"),
    };
    await expect(reset(outside)).rejects.toThrow(/not under/);
    const sneaky = { ...config, dbPath: path.join(config.root, "package.db") };
    await expect(reset(sneaky)).rejects.toThrow(/DB path/);
  });

  test("FR-FIX-02/27 refuses while a live lock is held; server refuses while the loader holds it", async () => {
    const config = tempConfig();
    const held = acquireLock(config.dataDir, "loader", "now");
    await expect(reset(config)).rejects.toThrow(LockHeldError);
    await expect(startServer({ config, log: silentLogger })).rejects.toThrow(LockHeldError);
    held.release();
    await reset(config);
  });

  test("FR-FIX-27 a stale lock (dead PID) is cleared with a notice", async () => {
    const config = tempConfig();
    writeFileSync(
      lockPath(config.dataDir),
      JSON.stringify({ owner: "server", pid: 2_147_000_000, port: 1, startedAt: "x" }),
    );
    const notices: string[] = [];
    await reset(config, { notice: (m) => notices.push(m) });
    expect(notices[0]).toMatch(/stale lock/);
    expect(existsSync(lockPath(config.dataDir))).toBe(false);
  });

  test("FR-FIX-28 server start refuses on a resetting/loading manifest; reset-and-load recovers", async () => {
    const config = tempConfig();
    for (const status of ["resetting", "loading"] as const) {
      writeManifest(config.dataDir, {
        status,
        bundle: null,
        fixtures: [],
        records: {},
        dmUrl: null,
        playerLinks: [],
        startedAt: "x",
        durationMs: null,
      });
      await expect(startServer({ config, log: silentLogger })).rejects.toThrow(StartupError);
      await expect(load(config, lib, "base")).rejects.toThrow(/Reset first/);
    }
    const m = await resetAndLoad(config, lib, "base");
    expect(m.status).toBe("complete");
    const running = await startServer({ config, log: silentLogger });
    expect(running.port).toBeGreaterThan(0);
    await running.stop();
  });
});
