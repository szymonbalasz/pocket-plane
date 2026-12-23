// Test support for sessions: party-loot's seed (two players, Mira and Thorn, a second campaign) with
// a manual clock set to the local noon of a day.
import type { NoteRecord, WriteRecapResult } from "@shared/linked-notes/schemas";
import {
  SESSION_TYPE,
  SESSIONS_INTENTS,
  type SessionDaysResult,
  type SessionView,
} from "@shared/sessions/schemas";
import { and, eq } from "drizzle-orm";
import { manualClock, seededContext } from "../../commands/context";
import { note, session, sessionDay } from "../../db/schema";
import type { Actor } from "../../events/types";
import { createTestServices } from "../../testing/services";
import type { Viewer } from "../../ws/records";
import { ROLL } from "../dice-roll-log/commands";
import { loadText } from "../linked-notes/collab";
import { NOTES_INTENTS } from "../linked-notes/commands";
import { toNoteRecord } from "../linked-notes/rows";
import { seedLoot } from "../party-loot/testing";
import { startOfDay } from "./build";
import { sessionsOf } from "./index";

export const HOUR = 3_600_000;
/** Noon on `day` where the tests run, so a line's day is that day in every time zone. */
export const noon = (day: string) =>
  // biome-ignore lint/style/noRestrictedGlobals: parses a test's own date, not a clock read.
  Date.parse(startOfDay(day)) + 12 * HOUR;

export function sessionsSetup(start = "2026-12-01") {
  const clock = manualClock(noon(start));
  const t = seedLoot(createTestServices({ clock }));
  const { s } = t;
  const run = <R>(name: string, input: unknown, actor: Actor = t.dm) =>
    s.commands.run(name, input, { actor }) as R;
  const dmV = t.viewer("dm");
  const p1V = t.viewer("player", t.p1.id);
  const load = (v: Viewer, type: string = SESSION_TYPE, ids?: string[]) =>
    s.records.load({ db: s.db, presence: { list: () => [] } }, v, type, ids)[type] ?? [];

  /** A physical d20 on the log; hidden unless a player rolls it or `public`. */
  const roll = (actor: Actor = t.dm, o: { public?: boolean } = {}) =>
    run<{ entryId: string }>(
      ROLL,
      {
        expression: "1d20",
        category: "other",
        manual: { diceTotal: 10 },
        ...(actor.role === "player" ? {} : { public: o.public ?? false }),
      },
      actor,
    );
  const save = (input: Record<string, unknown> = {}, actor?: Actor) =>
    run<{ sessionId: string }>(SESSIONS_INTENTS.save, input, actor).sessionId;
  const writeRecap = (sessionId: string, actor: Actor = t.p1Actor) =>
    run<WriteRecapResult>(NOTES_INTENTS.writeRecap, { sessionId }, actor);
  const noteOf = (id: string): NoteRecord =>
    toNoteRecord(s.db.select().from(note).where(eq(note.id, id)).get() as never);
  const list = (v: Viewer = dmV) => load(v) as SessionView[];
  const names = (v: Viewer = dmV) => list(v).map((x) => x.name);
  const view = (id: string, v: Viewer = dmV) => list(v).find((x) => x.id === id) as SessionView;
  const row = (id: string) => s.db.select().from(session).where(eq(session.id, id)).get();
  const days = () =>
    s.db
      .select({ day: sessionDay.day, sessionId: sessionDay.sessionId })
      .from(sessionDay)
      .where(and(eq(sessionDay.campaignId, t.campaignId)))
      .all();
  /** What `v`'s connection is sent about sessions while `f` runs. */
  const sent = (v: Viewer, f: () => unknown) => {
    const from = t.events.length;
    f();
    return t.events
      .slice(from)
      .flatMap((e) => s.records.filterChanges(e.event.changes, v).changes)
      .filter((c) => c.type.startsWith("session"));
  };
  const bodyOf = (id: string) =>
    loadText(s.db, s.db.select().from(note).where(eq(note.id, id)).get() as never).toString();
  /** A Session note with a text, as people write one. */
  const sessionNote = (title: string, body = "") => {
    const { noteId } = run<{ noteId: string }>(NOTES_INTENTS.create, {
      title,
      category: "session",
    });
    if (body !== "") setBody(noteId, body);
    return noteId;
  };
  const setBody = (noteId: string, body: string) =>
    s.commands.run(
      "notes.seedBody",
      { noteId, body },
      { actor: t.dm, ctx: seededContext({ disposable: true, key: "sessions-test", clock }) },
    );
  const relink = (input: Record<string, unknown>, actor?: Actor) =>
    run(SESSIONS_INTENTS.relink, input, actor);
  const merge = (id: string, intoId: string) => run(SESSIONS_INTENTS.merge, { id, intoId });
  const remove = (id: string) => run(SESSIONS_INTENTS.delete, { id });
  const loose = () => run<SessionDaysResult>(SESSIONS_INTENTS.days, {}).days;
  const loot = (text = "Sword") => run<{ entryId: string }>("loot.add", { text, gp: 1 }).entryId;
  const rt = sessionsOf(s);
  return {
    ...t,
    clock,
    run,
    dmV,
    p1V,
    load,
    roll,
    save,
    writeRecap,
    noteOf,
    list,
    names,
    bodyOf,
    setBody,
    sessionNote,
    relink,
    merge,
    remove,
    loose,
    loot,
    view,
    row,
    days,
    sent,
    rt,
    sources: rt.sources,
    to: (day: string) => clock.set(noon(day)),
  };
}
