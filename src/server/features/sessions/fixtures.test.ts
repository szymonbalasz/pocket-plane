// The `sessions` bundle's stored sessions (SESS §13): what the Sessions tab and the loot labels show.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { loadBundle } from "@fixtures/index";
import { TLINE } from "@fixtures/units/session-timeline/tline";
import type { SessionView } from "@shared/sessions/schemas";
import { sessionList } from "@ui/features/sessions/store";
import { closeDb, type Db } from "../../db/client";
import { lootEntry, note, session } from "../../db/schema";
import { createTestServices } from "../../testing/services";
import { buildSessions } from "./build";
import { sessionsOf } from "./index";

let db: Db;
let cleanup: () => void;
beforeAll(async () => {
  const loaded = await loadBundle("sessions", { testMode: true });
  cleanup = loaded.cleanup;
  db = loaded.openDb();
}, 60_000);
afterAll(() => {
  closeDb(db);
  try {
    cleanup();
  } catch {
    // Windows may hold the WAL briefly; a leftover temp dir is harmless.
  }
});

test("SESS §13 `sessions`: three stored sessions with their play, one with its recap; loot reads their names", () => {
  const s = createTestServices({ db });
  const campaignId = db.select().from(session).all()[0]?.campaignId as string;
  const built = buildSessions(sessionsOf(s).sources, db, campaignId, "2099-01-01");
  const views: SessionView[] = built.map((r) => r.player);
  expect(views.map((v) => [v.name, v.play.length, v.recapNoteId !== null])).toEqual([
    [TLINE.firstSession, 1, false],
    [TLINE.ledger, 1, true],
    [TLINE.lastSession, 1, false],
  ]);
  const recap = db
    .select()
    .from(note)
    .all()
    .find((n) => n.id === views[1]?.recapNoteId);
  expect(recap).toMatchObject({ title: TLINE.ledger, body: TLINE.ledgerBody });
  const list = sessionList(views);
  const strongbox = db
    .select()
    .from(lootEntry)
    .all()
    .find((e) => e.text === TLINE.strongbox);
  expect(list.ofLoot(strongbox as never)?.name).toBe(TLINE.ledger);
});
