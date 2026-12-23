// Putting sessions right afterwards (SESS §6.3, §6.4), DM only: relink, set the recap, merge, delete,
// and the days in no session. No roll, fight or loot is ever deleted here: only what holds them.
import { NOTE_BODY_MAX_BYTES, NOTE_NOT_FOUND } from "@shared/linked-notes/schemas";
import { LOOT_ENTRY_TYPE } from "@shared/party-loot/schemas";
import { lootEntryVisibility } from "@shared/party-loot/visibility";
import { dayText } from "@shared/session-timeline/days";
import { SessionDeleted, SessionMerged, SessionRelinked } from "@shared/sessions/events";
import {
  DeleteSessionIntent,
  DM_NOTES_TOO_BIG,
  dateTaken,
  FIGHT_NOT_STARTED,
  HIDDEN_LOOT,
  hasRecap,
  MERGE_INTO_ITSELF,
  MergeSessionIntent,
  NO_PLAY_THAT_DAY,
  NOT_A_SESSION_NOTE,
  NOTE_IS_OTHERS_RECAP,
  RelinkSessionIntent,
  SESSION_DM_NOTE_TYPE,
  SESSIONS_INTENTS,
  SessionDaysIntent,
  type SessionDaysResult,
  SetSessionRecapIntent,
} from "@shared/sessions/schemas";
import { addition } from "@shared/sessions/texts";
import { and, eq } from "drizzle-orm";
import { type CommandEnv, defineCommand } from "../../commands/commands";
import { conflict, invalid, notFound } from "../../commands/errors";
import { encounter, lootEntry, session, sessionDay } from "../../db/schema";
import type { RecordChange } from "../../events/types";
import { adoptRecapNote, mergeRecaps } from "../linked-notes/recap";
import { getNoteRow } from "../linked-notes/rows";
import { getEntry } from "../party-loot/rows";
import { campaignOf } from "../scenes-map/rows";
import {
  dayStretches,
  looseDays,
  type SessionRow,
  type SessionSources,
  sessionRows,
} from "./build";
import { changing, linkRecap, requirePlayed, rowOf, sessionOfNote, todayOf } from "./commands";
import { toDmNote } from "./records";

const dayRow = (env: CommandEnv, cid: string, day: string) =>
  env.tx
    .select()
    .from(sessionDay)
    .where(and(eq(sessionDay.campaignId, cid), eq(sessionDay.day, day)))
    .get();

function putDay(
  env: CommandEnv,
  cid: string,
  day: string,
  set: { sessionId: string | null; known: boolean },
): void {
  env.tx
    .insert(sessionDay)
    .values({ campaignId: cid, day, ...set })
    .onConflictDoUpdate({ target: [sessionDay.campaignId, sessionDay.day], set })
    .run();
}

/** FR-SESS-12: a day with lines is set aside, so detection leaves it alone; one without is free. */
function release(src: SessionSources, env: CommandEnv, cid: string, days: readonly string[]): void {
  const played = new Set(dayStretches(src, env.tx, cid).map((s) => s.day));
  for (const day of days) {
    if (played.has(day)) putDay(env, cid, day, { sessionId: null, known: false });
    else
      env.tx
        .delete(sessionDay)
        .where(and(eq(sessionDay.campaignId, cid), eq(sessionDay.day, day)))
        .run();
  }
}

/** Moves loot entry `id` to a session, or back to by date; its record change. */
function moveLoot(
  env: CommandEnv,
  cid: string,
  id: string,
  sessionId: string | null,
): RecordChange {
  const before = getEntry(env.tx, cid, id);
  env.tx.update(lootEntry).set({ sessionId }).where(eq(lootEntry.id, id)).run();
  return { type: LOOT_ENTRY_TYPE, id, before, after: getEntry(env.tx, cid, id) };
}

/** What the DM moved to `from` by hand goes to `to` (null = by date again). */
function moveAll(env: CommandEnv, cid: string, from: string, to: string | null): RecordChange[] {
  env.tx
    .update(encounter)
    .set({ sessionId: to })
    .where(and(eq(encounter.campaignId, cid), eq(encounter.sessionId, from)))
    .run();
  return env.tx
    .select({ id: lootEntry.id })
    .from(lootEntry)
    .where(and(eq(lootEntry.campaignId, cid), eq(lootEntry.sessionId, from)))
    .all()
    .map((e) => moveLoot(env, cid, e.id, to));
}

const linkedTo = (env: CommandEnv, cid: string, id: string) =>
  env.tx
    .select()
    .from(sessionDay)
    .where(and(eq(sessionDay.campaignId, cid), eq(sessionDay.sessionId, id)))
    .all();

/**
 * `sessions.relink` (FR-SESS-13): a loot entry, a fight or a day moves to a session; null = by date
 * (a day: unlinked, set aside). Where it already is → ack, no write. An upcoming session, loot players
 * can't see (undoing is fine) and a fight that hasn't started → `invalid`; a session's own date → `conflict`.
 */
export const relinkSession = (src: SessionSources) =>
  defineCommand({
    name: SESSIONS_INTENTS.relink,
    input: RelinkSessionIntent,
    execute(input, env): void {
      const cid = campaignOf(env.actor);
      const { sessionId } = input;
      const rows = sessionRows(env.tx, cid);
      if (sessionId !== null) requirePlayed(src, env, cid, rowOf(rows, sessionId));
      const relinked = (
        what: "loot" | "fight" | "day",
        id: string,
        write: () => RecordChange[],
        touched?: (string | null)[],
      ) =>
        changing(src, env, cid, SessionRelinked.type, () => {
          const changes = write();
          return { payload: { what, id, sessionId }, changes, touched };
        });

      if ("loot" in input) {
        const entry = getEntry(env.tx, cid, input.loot);
        if (!entry) throw notFound("Loot entry not found");
        if ((entry.sessionId ?? null) === sessionId) return;
        if (sessionId !== null && lootEntryVisibility(entry, { role: "player" }) === "hidden")
          throw invalid(HIDDEN_LOOT);
        relinked("loot", entry.id, () => [moveLoot(env, cid, entry.id, sessionId)]);
        return;
      }
      if ("fight" in input) {
        const fight = env.tx
          .select()
          .from(encounter)
          .where(and(eq(encounter.id, input.fight), eq(encounter.campaignId, cid)))
          .get();
        if (!fight) throw notFound("Encounter not found");
        if (fight.sessionId === sessionId) return;
        if (sessionId !== null && fight.status === "planned") throw invalid(FIGHT_NOT_STARTED);
        // Neither session's record need differ, but both sessions' stats do.
        const both = [fight.sessionId, sessionId];
        relinked(
          "fight",
          fight.id,
          () => {
            env.tx.update(encounter).set({ sessionId }).where(eq(encounter.id, fight.id)).run();
            return [];
          },
          both,
        );
        return;
      }
      const { day } = input;
      const own = rows.find((r) => r.date === day);
      if (own) {
        if (own.id === sessionId) return;
        throw conflict(dateTaken(own.name, dayText(day, Number(todayOf(env).slice(0, 4)))));
      }
      const had = dayRow(env, cid, day);
      if ((had?.sessionId ?? null) === sessionId) return;
      if (!had?.sessionId && !dayStretches(src, env.tx, cid).some((s) => s.day === day))
        throw invalid(NO_PLAY_THAT_DAY);
      relinked("day", day, () => {
        if (sessionId === null) release(src, env, cid, [day]);
        else putDay(env, cid, day, { sessionId, known: had?.sessionId ? had.known : false });
        return [];
      });
    },
  });

/**
 * `sessions.setRecap` (FR-SESS-17): a live Session note without a session becomes the recap of one that
 * has none (a binned one counts as none). Null takes the recap off, its title unchanged.
 */
export const setSessionRecap = (src: SessionSources) =>
  defineCommand({
    name: SESSIONS_INTENTS.setRecap,
    input: SetSessionRecapIntent,
    execute({ id, noteId }, env): void {
      const cid = campaignOf(env.actor);
      const row = rowOf(sessionRows(env.tx, cid), id);
      if (row.recapNoteId === noteId) return;
      if (noteId === null) {
        linkRecap(src, env, id, null);
        return;
      }
      requirePlayed(src, env, cid, row);
      const next = getNoteRow(env.tx, cid, noteId);
      if (!next || next.deletedAt !== null) throw notFound(NOTE_NOT_FOUND);
      if (next.category !== "session") throw invalid(NOT_A_SESSION_NOTE);
      const had = row.recapNoteId === null ? null : getNoteRow(env.tx, cid, row.recapNoteId);
      if (had?.deletedAt === null) throw conflict(hasRecap(row.name));
      if (sessionOfNote(env, noteId)) throw conflict(NOTE_IS_OTHERS_RECAP);
      linkRecap(src, env, id, noteId);
      adoptRecapNote(env, cid, next, row.name);
    },
  });

/** Both DM notes as one, below a heading with the merged session's name; its change and the other's end. */
function mergeDmNotes(env: CommandEnv, from: SessionRow, into: SessionRow): RecordChange[] {
  const gone = { type: SESSION_DM_NOTE_TYPE, id: from.id, before: toDmNote(from), after: null };
  const added = addition(into.dmNote, from.name, from.dmNote);
  if (added === "") return [gone];
  const dmNote = into.dmNote + added;
  if (Buffer.byteLength(dmNote, "utf8") > NOTE_BODY_MAX_BYTES) throw conflict(DM_NOTES_TOO_BIG);
  const after = { ...into, dmNote, dmNoteVersion: into.dmNoteVersion + 1 };
  env.tx
    .update(session)
    .set({ dmNote, dmNoteVersion: after.dmNoteVersion })
    .where(eq(session.id, into.id))
    .run();
  return [
    { type: SESSION_DM_NOTE_TYPE, id: into.id, before: toDmNote(into), after: toDmNote(after) },
    gone,
  ];
}

/**
 * `sessions.merge` (FR-SESS-11): its date, its linked days, all that was moved to it, its DM note and
 * its recap become `intoId`'s, and it is gone. Its own date was a session players saw, so it keeps
 * counting for loot without a public line (`known`, FR-SESS-05).
 */
export const mergeSession = (src: SessionSources) =>
  defineCommand({
    name: SESSIONS_INTENTS.merge,
    input: MergeSessionIntent,
    execute({ id, intoId }, env): void {
      const cid = campaignOf(env.actor);
      const rows = sessionRows(env.tx, cid);
      const [from, into] = [rowOf(rows, id), rowOf(rows, intoId)];
      if (id === intoId) throw invalid(MERGE_INTO_ITSELF);
      for (const s of [from, into]) requirePlayed(src, env, cid, s);
      changing(src, env, cid, SessionMerged.type, () => {
        const recapNoteId = mergeRecaps(env, cid, from, into);
        const changes = [...moveAll(env, cid, id, intoId), ...mergeDmNotes(env, from, into)];
        for (const d of linkedTo(env, cid, id))
          putDay(env, cid, d.day, { sessionId: intoId, known: d.known });
        env.tx.delete(session).where(eq(session.id, id)).run();
        putDay(env, cid, from.date, { sessionId: intoId, known: true });
        env.tx
          .update(session)
          .set({ recapNoteId, updatedAt: env.ctx.clock.iso() })
          .where(eq(session.id, intoId))
          .run();
        return { payload: { sessionId: id, intoId }, changes };
      });
    },
  });

/**
 * `sessions.delete` (FR-SESS-12): its days are set aside or free, what was moved to it goes by date
 * again, its recap stays as a Session note, its DM note is gone.
 */
export const deleteSession = (src: SessionSources) =>
  defineCommand({
    name: SESSIONS_INTENTS.delete,
    input: DeleteSessionIntent,
    execute({ id }, env): void {
      const cid = campaignOf(env.actor);
      const row = rowOf(sessionRows(env.tx, cid), id);
      changing(src, env, cid, SessionDeleted.type, () => {
        const changes = moveAll(env, cid, id, null);
        release(src, env, cid, [row.date, ...linkedTo(env, cid, id).map((d) => d.day)]);
        env.tx.delete(session).where(eq(session.id, id)).run();
        changes.push({ type: SESSION_DM_NOTE_TYPE, id, before: toDmNote(row), after: null });
        return { payload: { sessionId: id }, changes };
      });
    },
  });

/**
 * `sessions.days`: the days with play in no session, set aside or not, newest first, and whether this
 * campaign's upgrade failed at this start (FR-SESS-19). Reads only.
 */
export const sessionDays = (src: SessionSources, upgradeFailed: (campaignId: string) => boolean) =>
  defineCommand({
    name: SESSIONS_INTENTS.days,
    input: SessionDaysIntent,
    execute(_input, env): SessionDaysResult {
      const cid = campaignOf(env.actor);
      return {
        days: looseDays(src, env.tx, cid),
        ...(upgradeFailed(cid) ? { upgradeFailed: true as const } : {}),
      };
    },
  });
