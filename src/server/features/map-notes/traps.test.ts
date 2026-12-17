// TRAP §13 integration (in process, bundle `traps`): a trap on a DM map note (FR-TRAP-12, -13),
// never in a player's `map-note` record (FR-TRAP-14), copied by scene duplicate (FR-TRAP-16).
import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { loadBundle } from "@fixtures/index";
import { TRAPS } from "@fixtures/units/traps/traps-notes";
import { MAPN_INTENTS as I, MAP_NOTE_TYPE, type MapNoteRecord } from "@shared/map-notes/schemas";
import type { Trap } from "@shared/traps/trap";
import { eq } from "drizzle-orm";
import { CommandError } from "../../commands/errors";
import { closeDb, openMemoryDb } from "../../db/client";
import { campaign, mapNote, player, scene } from "../../db/schema";
import type { Actor, DispatchedEvent } from "../../events/types";
import { silentLogger } from "../../log";
import { createServices } from "../../services";
import { createTestServices } from "../../testing/services";
import type { Viewer } from "../../ws/records";
import { MAP_REST } from "../scenes-map/commands";
import { readNote } from "./rows";

const loaded = await loadBundle("traps", { testMode: true });
afterAll(() => {
  try {
    loaded.cleanup();
  } catch {
    // Windows may hold the temp dir a moment longer; the OS cleans it up.
  }
});
const bundleBytes = (() => {
  const db = loaded.openDb();
  db.$client.run("PRAGMA wal_checkpoint(TRUNCATE)");
  const bytes = db.$client.serialize();
  closeDb(db);
  bytes[18] = 1;
  bytes[19] = 1;
  return bytes;
})();

async function boot() {
  const db = openMemoryDb(bundleBytes);
  const s = createServices({ config: createTestServices().config, db, log: silentLogger });
  for (const h of s.startHooks) await h.fn(s);
  const events: DispatchedEvent[] = [];
  s.bus.subscribe("test-capture", (e) => events.push(e));
  return { s, db, events };
}
let b: Awaited<ReturnType<typeof boot>>;
beforeEach(async () => {
  if (b) closeDb(b.db);
  b = await boot();
});

const cid = () => b.db.select().from(campaign).where(eq(campaign.active, true)).get()?.id ?? "";
const dm = (): Actor => ({ role: "dm", playerId: null, campaignId: cid() });
const playerId = (name: string) =>
  b.db.select().from(player).where(eq(player.name, name)).get()?.id as string;
const p1 = (): Actor => ({ role: "player", playerId: playerId("Player 1"), campaignId: cid() });
const hall = () => b.db.select().from(scene).where(eq(scene.name, "Trap Hall")).get()?.id as string;
const noteId = (title: string) =>
  b.db.select().from(mapNote).where(eq(mapNote.title, title)).get()?.id as string;
const note = (id: string) => readNote(b.db, id);
const run = <R = unknown>(name: string, input: unknown, actor: Actor = dm()) =>
  b.s.commands.run(name, input, { actor }) as R;
const code = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    if (e instanceof CommandError) return e.code;
    throw e;
  }
  return "ok";
};
const viewer = (role: "dm" | "player", pid: string | null = null): Viewer => ({
  connId: "t",
  campaignId: cid(),
  role,
  playerId: pid,
});

const JET: Trap = TRAPS.jet.trap as Trap;

describe("FR-TRAP-12 trap on a DM map note (bundle traps)", () => {
  test("FR-TRAP-12 FR-TRAP-13 DM place / update with a trap; null clears; same trap → no event", () => {
    const { noteId: id } = run<{ noteId: string }>(I.place, {
      sceneId: hall(),
      x: 2,
      y: 2,
      title: "Spikes",
      trap: JET,
    });
    expect(note(id).trap).toEqual(JET);
    const before = b.events.length;
    run(I.update, { noteId: id, trap: JET });
    expect(b.events.length).toBe(before);
    run(I.update, { noteId: id, trap: null });
    expect(note(id).trap).toBeNull();
    expect(b.events.at(-1)?.event.type).toBe("MapNoteUpdated");
    run(I.update, { noteId: id, trap: TRAPS.plate.trap });
    expect(note(id).trap).toEqual(TRAPS.plate.trap as Trap);
    // Updating other fields keeps the trap.
    run(I.update, { noteId: id, title: "Spike pit" });
    expect(note(id).trap).toEqual(TRAPS.plate.trap as Trap);
    // A trap needs a DC and an outcome (strict zod).
    const { outcome: _o, ...noOutcome } = JET;
    expect(code(() => run(I.update, { noteId: id, trap: noOutcome }))).toBe("invalid");
  });

  test("FR-TRAP-12 players never set a trap; player notes never carry one", () => {
    const pl = p1();
    const place = (o: object) =>
      run(I.place, { sceneId: hall(), x: 1, y: 1, title: "Mine", ...o }, pl);
    expect(code(() => place({ trap: JET }))).toBe("forbidden");
    expect(code(() => place({ trap: null }))).toBe("forbidden");
    const { noteId: mine } = place({}) as { noteId: string };
    expect(note(mine).trap).toBeNull();
    expect(code(() => run(I.update, { noteId: mine, trap: null }, pl))).toBe("forbidden");
    expect(code(() => run(I.update, { noteId: mine, trap: JET }, pl))).toBe("forbidden");
    // The DM can't put one on a player's note either.
    expect(code(() => run(I.update, { noteId: mine, trap: JET }))).toBe("forbidden");
    expect(code(() => run(I.update, { noteId: mine, trap: null }))).toBe("ok");
    expect(note(mine).trap).toBeNull();
  });

  test("FR-TRAP-14 a shown trapped note reaches players with no trap key; the DM gets it", () => {
    const jet = noteId("Fire jet");
    run(I.setHidden, { noteId: jet, hidden: false });
    const rec = note(jet);
    const asPlayer = b.s.records.view(MAP_NOTE_TYPE, rec, viewer("player", playerId("Player 1")));
    expect(asPlayer.vis).toBe("redacted");
    expect(Object.keys(asPlayer.data as object)).not.toContain("trap");
    const { trap: _t, ...rest } = rec;
    expect(asPlayer.data).toEqual(rest);
    expect((b.s.records.view(MAP_NOTE_TYPE, rec, viewer("dm")).data as MapNoteRecord).trap).toEqual(
      JET,
    );
    // A trap-only change is no change for players (no frame).
    const change = { type: MAP_NOTE_TYPE, id: jet, before: rec, after: { ...rec, trap: null } };
    expect(b.s.records.classifyChange(change, viewer("player", playerId("Player 1")))).toBe("same");
    // Hidden: nothing at all.
    const hiddenRec = note(noteId("Pressure plate"));
    expect(
      b.s.records.view(MAP_NOTE_TYPE, hiddenRec, viewer("player", playerId("Player 1"))).vis,
    ).toBe("hidden");
  });

  test("FR-TRAP-16 duplicating a scene copies the DM notes' traps", () => {
    const copy = run<{ id: string }>(MAP_REST.duplicateScene, { id: hall() });
    const copied = b.db.select().from(mapNote).where(eq(mapNote.sceneId, copy.id)).all();
    expect(copied.map((n) => [n.title, n.hidden, n.trap])).toEqual([
      [TRAPS.plate.title, true, TRAPS.plate.trap],
      [TRAPS.jet.title, true, TRAPS.jet.trap],
    ]);
  });
});
