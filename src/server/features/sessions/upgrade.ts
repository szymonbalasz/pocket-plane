// The first-start upgrade (FR-SESS-19): a campaign from before stored sessions gets them, once, from its
// dated recap notes and its play days. One transaction per campaign, marked done in the same one, so a
// crash or a failure leaves nothing half made; it is tried again at the next start.
import { titleFold } from "@shared/linked-notes/titles";
import { Day, dayWithYear, recapTitle } from "@shared/session-timeline/days";
import { SessionsMade } from "@shared/sessions/events";
import { freeName } from "@shared/sessions/names";
import { and, asc, eq, isNotNull, isNull } from "drizzle-orm";
import { z } from "zod";
import { type CommandEnv, defineCommand } from "../../commands/commands";
import { forbidden } from "../../commands/errors";
import { campaign, note, session, sessionDay } from "../../db/schema";
import type { Services } from "../../services";
import { rebuildLinks } from "../linked-notes/links";
import { adoptRecapNote, renameRecapNote } from "../linked-notes/recap";
import { getNoteRow, type NoteRow } from "../linked-notes/rows";
import { campaignOf } from "../scenes-map/rows";
import { dayStretches, type SessionSources, sessionRows } from "./build";
import { changing } from "./commands";

export const MAKE_SESSIONS = "sessions.make";
export const SEED_OLD_SHAPE = "sessions.seedOldShape";

function insertSession(
  env: CommandEnv,
  cid: string,
  s: { name: string; date: string; recapNoteId: string | null },
): void {
  const at = env.ctx.clock.iso();
  env.tx
    .insert(session)
    .values({
      id: env.ctx.ids.next(),
      campaignId: cid,
      ...s,
      nameFold: titleFold(s.name),
      createdAt: at,
      updatedAt: at,
    })
    .run();
}

/** Live, dated Session notes, by date, then title. */
const datedNotes = (env: CommandEnv, cid: string) =>
  env.tx
    .select()
    .from(note)
    .where(
      and(
        eq(note.campaignId, cid),
        eq(note.category, "session"),
        isNull(note.deletedAt),
        isNotNull(note.playedOn),
      ),
    )
    .orderBy(asc(note.playedOn), asc(note.titleFold), asc(note.id))
    .all();

/**
 * (1) Each dated note becomes the recap of a session with its title and date, the first by title when a
 * date has several; (2) each other day with public lines by two players gets a session named by its date.
 * Days linked or set aside are left alone, and a session made by hand after a failed upgrade is kept:
 * it takes the note if it has no recap.
 */
function makeSessions(src: SessionSources, env: CommandEnv, cid: string): void {
  const taken = (fold: string) => sessionRows(env.tx, cid).some((s) => s.nameFold === fold);
  const kept = new Set(
    env.tx
      .select({ day: sessionDay.day })
      .from(sessionDay)
      .where(eq(sessionDay.campaignId, cid))
      .all()
      .map((d) => d.day),
  );
  const byHand = sessionRows(env.tx, cid);
  const recaps = new Map<string, NoteRow>();
  for (const n of datedNotes(env, cid)) {
    const day = n.playedOn as string;
    if (recaps.has(day) || kept.has(day) || byHand.some((s) => s.recapNoteId === n.id)) continue;
    recaps.set(day, n);
  }
  // Those with the default title last: the date it becomes must not take another recap's own title.
  const isDefault = (day: string, n: NoteRow) => n.titleFold === titleFold(recapTitle(day));
  const order = [...recaps].sort((a, b) => Number(isDefault(...a)) - Number(isDefault(...b)));
  for (const [day, n] of order) {
    const own = byHand.find((s) => s.date === day);
    if (own) {
      if (own.recapNoteId !== null) continue;
      env.tx.update(session).set({ recapNoteId: n.id }).where(eq(session.id, own.id)).run();
      // Read again: a recap renamed a moment ago may have rewritten a link in this one's text.
      adoptRecapNote(env, cid, getNoteRow(env.tx, cid, n.id) as NoteRow, own.name);
      continue;
    }
    const name = freeName(isDefault(day, n) ? dayWithYear(day) : n.title, taken);
    insertSession(env, cid, { name, date: day, recapNoteId: n.id });
    renameRecapNote(env, cid, n.id, name);
  }

  const players = src.players(env.tx, cid);
  const byDay = new Map<string, Set<string>>();
  for (const s of dayStretches(src, env.tx, cid)) {
    const ids = byDay.get(s.day) ?? new Set();
    for (const id of players.get(s.bounds.fromN)?.ids ?? []) ids.add(id);
    byDay.set(s.day, ids);
  }
  const held = new Set(sessionRows(env.tx, cid).map((s) => s.date));
  for (const [day, ids] of byDay) {
    if (ids.size < 2 || held.has(day) || kept.has(day)) continue;
    insertSession(env, cid, {
      name: freeName(dayWithYear(day), taken),
      date: day,
      recapNoteId: null,
    });
  }
}

/** Server only: makes the campaign's sessions and marks it done; done already → nothing. */
export const makeSessionsCommand = (src: SessionSources) =>
  defineCommand({
    name: MAKE_SESSIONS,
    input: z.strictObject({}),
    roles: [],
    execute(_input, env): void {
      const cid = campaignOf(env.actor);
      const row = env.tx.select().from(campaign).where(eq(campaign.id, cid)).get();
      if (!row || row.sessionsMadeAt !== null) return;
      changing(src, env, cid, SessionsMade.type, () => {
        makeSessions(src, env, cid);
        env.tx
          .update(campaign)
          .set({ sessionsMadeAt: env.ctx.clock.iso() })
          .where(eq(campaign.id, cid))
          .run();
        return { payload: { sessions: sessionRows(env.tx, cid).length } };
      });
    },
  });

/**
 * Fixtures only: the campaign as one from before stored sessions, so a server's start upgrades it, with
 * `noteId` a recap note dated `playedOn`. Nothing else writes that column any more.
 */
export const seedOldShape = defineCommand({
  name: SEED_OLD_SHAPE,
  input: z.strictObject({ noteId: z.string(), playedOn: Day }),
  execute({ noteId, playedOn }, env): void {
    if (env.ctx.fixtureKey === undefined) throw forbidden("Fixtures only");
    env.tx.update(note).set({ playedOn }).where(eq(note.id, noteId)).run();
    env.tx
      .update(campaign)
      .set({ sessionsMadeAt: null })
      .where(eq(campaign.id, campaignOf(env.actor)))
      .run();
  },
});

/**
 * At server start, every campaign not done yet. One that fails is rolled back and logged, and the
 * server starts anyway; returns the failed ones, for the DM's Sessions tab.
 */
export function upgradeCampaigns(s: Services): Set<string> {
  const failed = new Set<string>();
  const todo = s.db.select().from(campaign).where(isNull(campaign.sessionsMadeAt)).all();
  if (todo.length === 0) return failed;
  try {
    // Notes from before links existed: a renamed recap's links are found by these rows.
    rebuildLinks(s.db, s.log);
  } catch (err) {
    s.log.error("sessions: the notes' links couldn't be read before the upgrade", err);
  }
  for (const c of todo) {
    try {
      const actor = { role: "system" as const, playerId: null, campaignId: c.id };
      s.commands.run(MAKE_SESSIONS, {}, { actor });
      s.log.info("sessions: made a campaign's sessions from its recaps and play days");
    } catch (err) {
      failed.add(c.id);
      s.log.error(
        "sessions: a campaign's upgrade failed; it is tried again at the next start",
        err,
      );
    }
  }
  return failed;
}
