// Product updates on the server (UPD §13): first runs over real folders, bad files, `upd.show` and
// its crash seams.
import { afterEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { UPD } from "@fixtures/units/product-updates/upd";
import { NotificationCreated } from "@shared/events/notifications";
import { morningAfter } from "@shared/product-updates/first-run";
import {
  PRODUCT_UPDATES_KIND,
  type ShowUpdatesResult,
  UPD_SHOW_INTENT,
} from "@shared/product-updates/schemas";
import { eq } from "drizzle-orm";
import { manualClock } from "../../commands/context";
import { armCrashHook } from "../../commands/crash";
import { dbMeta, eventLog, notification, productUpdateRun } from "../../db/schema";
import type { Actor } from "../../events/types";
import type { Logger } from "../../log";
import { createServices } from "../../services";
import { createTestServices, DM_ACTOR } from "../../testing/services";
import { activateCampaign, addPlayer, createCampaign } from "../campaign-management/commands";
import { updatesDir } from "./files";
import { loadUpdates, updateFiles } from "./index";
import { listUpdates, updateRows } from "./list";
import { hasMark, RECORD_RUNS, UPDATES_MARK } from "./runs";

const DAY = 24 * 3_600_000;
const T0 = Date.parse("2026-12-22T12:00:00.000Z");

const dirs: string[] = [];
afterEach(() => {
  armCrashHook(null);
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

const body = (title: string, audience = "all") =>
  JSON.stringify({ title, text: "It does a thing.", kind: "new", audience });

function setup(files: Record<string, string> = {}) {
  const dir = mkdtempSync(path.join(os.tmpdir(), "pp-updates-"));
  dirs.push(dir);
  const put = (name: string, content: string) => writeFileSync(path.join(dir, name), content);
  for (const [name, content] of Object.entries(files)) put(name, content);
  const warnings: string[] = [];
  const log: Logger = { debug() {}, info() {}, warn: (m) => warnings.push(m), error() {} };
  const clock = manualClock(T0);
  const base = createTestServices({ clock });
  const s = createServices({ config: base.config, db: base.db, log, clock });
  const start = (from = dir) => loadUpdates(s, from);
  const runs = () =>
    Object.fromEntries(
      s.db
        .select()
        .from(productUpdateRun)
        .all()
        .map((r) => [r.updateId, r.firstRunAt]),
    );
  return { s, dir, put, warnings, clock, start, runs };
}
const at = (ms: number) => new Date(ms).toISOString();

describe("FR-UPD-06 FR-UPD-07 first run", () => {
  test("FR-UPD-06 FR-UPD-07 the first start counts from the morning after each update's own day; later starts keep it and give new files their own time", () => {
    const t = setup({
      "2026-12-04-maps.json": body("Maps"),
      "2026-12-22-traps.json": body("Traps"),
      "2027-03-01-later.json": body("Later"),
    });
    t.start();
    const first = {
      "2026-12-04-maps": at(morningAfter("2026-12-04")),
      // That morning hasn't come yet: now, never the future.
      "2026-12-22-traps": at(Math.min(morningAfter("2026-12-22"), T0)),
      "2027-03-01-later": at(T0),
    };
    expect(t.runs()).toEqual(first);
    expect(hasMark(t.s.db)).toBe(true);

    t.clock.advance(3 * DAY);
    t.put("2026-12-05-notes.json", body("Notes"));
    // Running already: a new file counts from the next start.
    expect(updateFiles(t.s).has("2026-12-05-notes")).toBe(false);
    t.start();
    expect(t.runs()).toEqual({ ...first, "2026-12-05-notes": at(T0 + 3 * DAY) });
    expect(updateRows(t.s.db, updateFiles(t.s))[0]?.id).toBe("2026-12-05-notes");
  });

  test("FR-UPD-05 FR-UPD-06 a deleted file leaves the list and its time stays for when it comes back", () => {
    const t = setup({ "2026-12-04-maps.json": body("Maps") });
    t.start();
    const before = t.runs();
    const empty = path.join(t.dir, "older-checkout");
    mkdirSync(empty);
    t.clock.advance(DAY);
    t.start(empty);
    expect(updateRows(t.s.db, updateFiles(t.s))).toEqual([]);
    expect(t.runs()).toEqual(before);
    t.start();
    expect(t.runs()).toEqual(before);
  });

  test("FR-UPD-06 the first start with an empty folder still sets the mark", () => {
    const t = setup();
    t.start();
    t.put("2026-12-04-maps.json", body("Maps"));
    t.start();
    expect(t.runs()).toEqual({ "2026-12-04-maps": at(T0) });
  });

  test("a crash while storing first runs stores none, and the next start does it", () => {
    const t = setup({ "2026-12-04-maps.json": body("Maps") });
    armCrashHook({ point: "before-commit", target: RECORD_RUNS }, () => {
      throw new Error("killed");
    });
    t.start();
    armCrashHook(null);
    expect(t.runs()).toEqual({});
    expect(hasMark(t.s.db)).toBe(false);
    t.start();
    expect(t.runs()).toEqual({ "2026-12-04-maps": at(morningAfter("2026-12-04")) });
  });
});

describe("FR-UPD-08 bad file, no folder → starts", () => {
  test("FR-UPD-08 a bad file is left out with one warning that names it", () => {
    const t = setup({
      "2026-12-04-maps.json": body("Maps"),
      "2026-12-05-broken.json": "{",
      "2026-12-06-jargon.json": body("A new endpoint"),
    });
    mkdirSync(path.join(t.dir, "2026-12-07-a-folder.json"));
    t.start();
    expect(Object.keys(t.runs())).toEqual(["2026-12-04-maps"]);
    expect(t.warnings).toHaveLength(3);
    expect(t.warnings[0]).toContain("2026-12-05-broken.json");
    expect(t.warnings[1]).toContain("endpoint");
    expect(t.warnings[2]).toContain("2026-12-07-a-folder.json");
  });

  test("FR-UPD-08 no folder: one warning, an empty list", () => {
    const t = setup();
    t.start(path.join(t.dir, "missing"));
    expect(t.warnings).toHaveLength(1);
    expect(listUpdates(t.s, updateFiles(t.s))).toEqual({ updates: [], lastSession: null });
  });

  test("FR-UPD-08 a failed write: one warning, known updates stay listed, new ones wait", () => {
    const t = setup({ "2026-12-04-maps.json": body("Maps") });
    t.start();
    t.put("2026-12-05-notes.json", body("Notes"));
    t.s.db.$client.run(
      "CREATE TRIGGER full BEFORE INSERT ON product_update_run BEGIN SELECT RAISE(ABORT, 'disk full'); END",
    );
    t.start();
    expect(t.warnings).toHaveLength(1);
    expect(t.warnings[0]).toContain("disk full");
    expect(updateRows(t.s.db, updateFiles(t.s)).map((r) => r.id)).toEqual(["2026-12-04-maps"]);
  });

  test("the server reads updates/ of its checkout, and fixtures/updates/ in test mode", () => {
    const root = path.join("some", "checkout");
    expect(updatesDir({ root, testMode: false })).toBe(path.join(root, "updates"));
    expect(updatesDir({ root, testMode: true })).toBe(path.join(root, "fixtures", "updates"));
  });
});

describe("FR-UPD-16 show", () => {
  function shown() {
    const t = setup();
    const campaignId = t.s.commands.run(createCampaign, { name: "C" }, { actor: DM_ACTOR }).id;
    t.s.commands.run(activateCampaign, { id: campaignId }, { actor: DM_ACTOR });
    const p = t.s.commands.run(addPlayer, { name: "P" }, { actor: DM_ACTOR });
    const dm: Actor = { ...DM_ACTOR, campaignId };
    const player: Actor = { role: "player", playerId: p.id, campaignId };
    t.s.db.delete(eventLog).run();
    // The real start step, over fixtures/updates/.
    loadUpdates(t.s);
    const show = (ids: unknown, actor: Actor = dm) =>
      t.s.commands.run(UPD_SHOW_INTENT, { ids }, { actor }) as ShowUpdatesResult;
    const rows = () =>
      t.s.db.select().from(notification).where(eq(notification.kind, PRODUCT_UPDATES_KIND)).all();
    return { ...t, show, rows, player };
  }
  const code = (fn: () => unknown) => {
    try {
      fn();
    } catch (err) {
      return (err as { code?: string }).code;
    }
    return "ok";
  };

  test("FR-UPD-16 one notification for everyone, texts from the server, newest first; logged", () => {
    const t = shown();
    const { notificationId } = t.show([UPD.oldest, UPD.doors]);
    const [row, ...rest] = t.rows();
    expect(rest).toEqual([]);
    expect(row).toMatchObject({
      id: notificationId,
      audience: "all",
      state: "info",
      text: "What's new: 2 updates",
    });
    expect(row?.payload).toEqual({
      updates: [
        {
          title: "Quieter doors",
          text: "Opening a door no longer moves everyone's view of the map.",
          kind: "changed",
        },
        {
          title: "Ink trails",
          text: "Your token leaves a fading line where it walked this turn.",
          kind: "new",
        },
      ],
    });
    const logged = t.s.db.select().from(eventLog).all();
    expect(logged.map((e) => e.type)).toEqual([NotificationCreated.type]);
  });

  test("FR-UPD-16 refusals change nothing: DM only, unknown, 0 or 21 ids, one twice, a path, text from the client, a player", () => {
    const t = shown();
    expect(code(() => t.show([UPD.doors, UPD.dmOnly]))).toBe("invalid");
    expect(code(() => t.show([UPD.doors, "2026-01-01-unknown"]))).toBe("not_found");
    expect(code(() => t.show([]))).toBe("invalid");
    const many = Array.from({ length: 21 }, (_, i) => `2026-01-01-u${i}`);
    expect(code(() => t.show(many))).toBe("invalid");
    expect(code(() => t.show([UPD.doors, UPD.doors]))).toBe("invalid");
    expect(code(() => t.show(["../../package"]))).toBe("invalid");
    expect(
      code(() =>
        t.s.commands.run(
          UPD_SHOW_INTENT,
          { ids: [UPD.doors], text: "Hi" },
          { actor: { role: "dm", playerId: null, campaignId: t.player.campaignId } },
        ),
      ),
    ).toBe("invalid");
    expect(code(() => t.show([UPD.doors], t.player))).toBe("forbidden");
    expect(t.rows()).toEqual([]);
    expect(t.s.db.select().from(eventLog).all()).toEqual([]);
  });

  test("FR-UPD-16 a crash before the commit shows nothing, after it everything", () => {
    const t = shown();
    const kill = () => {
      throw new Error("killed");
    };
    armCrashHook({ point: "before-commit", target: UPD_SHOW_INTENT }, kill);
    expect(() => t.show([UPD.doors])).toThrow();
    expect(t.rows()).toEqual([]);
    armCrashHook({ point: "after-commit", target: UPD_SHOW_INTENT }, kill);
    expect(() => t.show([UPD.doors])).toThrow();
    expect(t.rows()).toHaveLength(1);
  });

  test("seedRuns is the fixture loader's: no intent; the mark is one db_meta row", () => {
    const t = shown();
    expect(t.s.intents.has("upd.seedRuns")).toBe(false);
    expect(t.s.intents.has(UPD_SHOW_INTENT)).toBe(true);
    expect(t.s.db.select().from(dbMeta).where(eq(dbMeta.key, UPDATES_MARK)).all()).toHaveLength(1);
  });
});
