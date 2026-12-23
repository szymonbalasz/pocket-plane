// stats boundary schemas (STATS §9, ADR-0059): `stats.query` / `stats.showAwards` inputs, the
// per-role results (FR-STATS-05: the player schemas have no field for a hidden number) and the
// `stats-awards` notification payload (FR-NOTE-48). Nothing here is a record type.
import { Day } from "@shared/session-timeline/days";
import { z } from "zod";
import { SESSION_LABEL_MAX, SessionNotice, sessionRefFields } from "./session-ref";

export const STATS_QUERY_INTENT = "stats.query";
export const STATS_SHOW_AWARDS_INTENT = "stats.showAwards";
/** FR-NOTE-48: the notification kind `stats.showAwards` makes. */
export const STATS_AWARDS_KIND = "stats-awards";

/** FR-STATS-13: a ≥ 6 h gap between log entries starts a new session. */
export const SESSION_GAP_MS = 6 * 60 * 60 * 1000;

/** FR-STATS-25 limits. */
export const FIGHT_ROWS_MAX = 70;
export const TIED_MAX = 8;
/** FR-TLINE-02: the newest table sessions everyone gets, and the DM's newest DM-only ones. */
export const SESSIONS_MAX = 200;
export const DM_ONLY_SESSIONS_MAX = 100;
export const ACK_MAX_BYTES = 64 * 1024;
/** The fight picker's list (FR-STATS-18), newest first. */
export const FIGHTS_MAX = 50;
/** FR-STATS-16: computed answers per connection (actor) per second; the excess is coalesced. */
export const QUERIES_PER_SECOND = 4;

/** FR-STATS-18: the special rows (DM only). */
export const DM_DIRECT_KEY = "dm-direct";
export const UNATTRIBUTED_KEY = "unattributed";
export const DM_DIRECT_NAME = "DM (direct)";
export const UNATTRIBUTED_NAME = "Unattributed";

/** FR-STATS-12: the 9 session awards, in card order. */
export const AWARD_KEYS = [
  "biggest-hit",
  "biggest-overkill",
  "most-dealt",
  "most-taken",
  "most-healing",
  "most-kills",
  "most-nat20",
  "most-nat1",
  "most-downed",
] as const;
export const AwardKey = z.enum(AWARD_KEYS);
export type AwardKey = z.infer<typeof AwardKey>;

export const AWARD_TITLE: Record<AwardKey, string> = {
  "biggest-hit": "Biggest hit",
  "biggest-overkill": "Biggest overkill",
  "most-dealt": "Most damage dealt",
  "most-taken": "Most damage taken",
  "most-healing": "Most healing",
  "most-kills": "Most kills",
  "most-nat20": "Most nat 20s",
  "most-nat1": "Most nat 1s",
  "most-downed": "Most times downed",
};

const Id = z.string().min(1).max(64);
const Name = z.string().max(120);
const Count = z.int().min(0);
/** A fight label: its name (≤ 64) and a session's (≤ 100 characters, two UTF-16 units each). */
const Label = z.string().max(280);
const Iso = z.string().max(40);

// ---------- inputs ----------

/** FR-STATS-16, STATS §9: one read-only query per scope. */
export const StatsQueryInput = z.discriminatedUnion("scope", [
  z.strictObject({ scope: z.literal("fight"), encounterId: Id.optional() }),
  // FR-SESS-21: the newest session with play unless one is named.
  z.strictObject({ scope: z.literal("session"), ...sessionRefFields }),
  // Going (SESS §9): until Loot, Inventory and Stores read the `session` records.
  z.strictObject({ scope: z.literal("sessions") }),
  // Sprint 8 (FR-STATS-45): one session's luck (absent = the newest with play) or the campaign's.
  z.strictObject({
    scope: z.literal("luck"),
    sessionId: Id.optional(),
    campaign: z.literal(true).optional(),
  }),
  z.strictObject({ scope: z.literal("trophies"), characterId: Id }),
  // Sprint 10 T3 (FR-STATS-81): the Campaign tab, campaign-wide over every session.
  z.strictObject({ scope: z.literal("campaign") }),
]);
export type StatsQueryInput = z.infer<typeof StatsQueryInput>;

/** FR-STATS-20. */
export const ShowAwardsInput = z.strictObject({ sessionId: Id });
export type ShowAwardsInput = z.infer<typeof ShowAwardsInput>;
export const ShowAwardsResult = z.strictObject({ notificationId: Id });
export type ShowAwardsResult = z.infer<typeof ShowAwardsResult>;

// ---------- fight (FR-STATS-15, -18) ----------

const FightStatus = z.enum(["started", "ended"]);

/**
 * One picker entry. `key` = the encounter id: a player's list holds only fights with a public
 * fact, whose public lines already carry that id (FR-STATS-17's refresh filter needs it).
 * `label`: the DM's encounter name; a player's "Fight N"; both with the session it began in,
 * "Fight 2 · Session 37" (none: its date; FR-SESS-20).
 */
export const FightSummary = z.strictObject({ key: Id, label: Label, status: FightStatus });
export type FightSummary = z.infer<typeof FightSummary>;

const RowCounts = {
  key: Id,
  name: Name,
  /** A companion's row sits under its current owner's (FR-STATS-09); the owner's row key. */
  ownerKey: Id.optional(),
  dealt: Count,
  taken: Count,
  healed: Count,
  kills: Count,
};

/** FR-STATS-05: a player's row: party only, log numbers only. */
export const PlayerFightRow = z.strictObject({
  ...RowCounts,
  kind: z.enum(["pc", "companion"]),
});
export type PlayerFightRow = z.infer<typeof PlayerFightRow>;

/** The DM's row: + monsters and special rows, hidden flag, downs and Effective (OQ-STATS-06 A). */
export const DmFightRow = z.strictObject({
  ...RowCounts,
  kind: z.enum(["pc", "companion", "monster", "special"]),
  hidden: z.boolean(),
  downs: Count,
  effective: z.strictObject({ dealt: Count, taken: Count, healed: Count }),
});
export type DmFightRow = z.infer<typeof DmFightRow>;

// ---------- highlights (sprint 8, FR-STATS-31–36) ----------

/** FR-STATS-36: the Highlights items' `data-record-id`s, in display order. */
export const HIGHLIGHT_KEYS = [
  "mvp",
  "biggest-hit",
  "biggest-overkill",
  "most-healing",
  "kills",
  // Not "downs": that key is the DM fight row's (the leak scans look for it).
  "downed",
  "nat20",
  "nat1",
  "rounds",
  "duration",
  "standing",
] as const;
export type HighlightKey = (typeof HIGHLIGHT_KEYS)[number];
/** FR-STATS-48: kills / downs listed, then "+N". */
export const FELL_LIST_MAX = 20;

const winnerFields = {
  /** A party character's id (companions roll into the current owner); a DM's monster: its combatant id. */
  key: Id,
  name: Name,
  /** The owning player (colour); null = the DM's (a monster, a DM character). */
  playerId: Id.nullable(),
  /** Companion names whose facts counted ("Mira + Owlbear"). */
  with: z.array(Name).min(1).max(8).optional(),
};
export const PlayerHighlightWinner = z.strictObject(winnerFields);
/** The DM's winners may be monsters; `hidden` = a hidden side (the eye-off mark). */
export const DmHighlightWinner = z.strictObject({ ...winnerFields, hidden: z.boolean() });

/** The line behind a biggest-* item ("Thorn → Goblin 1, 30"). */
export const HighlightDetail = z.strictObject({ from: Name, to: Name, raw: Count });

const statOf = <W extends z.ZodType>(winner: W) =>
  z.strictObject({
    /** Sum / count / max; null + no winners = nobody scored (the item is hidden). */
    value: Count.nullable(),
    winners: z.array(winner).max(TIED_MAX),
    more: z.int().min(1).optional(),
    detail: HighlightDetail.optional(),
  });
export const PlayerHighlightStat = statOf(PlayerHighlightWinner);
export const DmHighlightStat = statOf(DmHighlightWinner);
export type PlayerHighlightStat = z.infer<typeof PlayerHighlightStat>;
export type DmHighlightStat = z.infer<typeof DmHighlightStat>;

const fellFields = {
  fell: z.enum(["kill", "down"]),
  /** The attacker's fact name; null = the DM's direct damage ("Goblin 1 falls"). */
  from: Name.nullable(),
  to: Name,
  /** The line has the overkill callout ("Overkill! …"). */
  callout: z.boolean(),
};
/** FR-STATS-31: one kill / down in log order, as the feed words it (FR-STATS-27). */
export const PlayerFellEvent = z.strictObject(fellFields);
export type PlayerFellEvent = z.infer<typeof PlayerFellEvent>;
/** The DM's: + `hidden` (players never saw the line) and a callout's overkill amount. */
export const DmFellEvent = z.strictObject({
  ...fellFields,
  hidden: z.boolean(),
  overkill: Count.optional(),
});
export type DmFellEvent = z.infer<typeof DmFellEvent>;
const fellListOf = <E extends z.ZodType>(event: E) =>
  z.strictObject({
    events: z.array(event).max(FELL_LIST_MAX),
    more: z.int().min(1).optional(),
  });

const highlightFields = <S extends z.ZodType, E extends z.ZodType>(stat: S, event: E) => ({
  mvp: stat,
  "biggest-hit": stat,
  "biggest-overkill": stat,
  "most-healing": stat,
  kills: fellListOf(event),
  downed: fellListOf(event),
  nat20: stat,
  nat1: stat,
  rounds: Count,
  /** ms from Start to End (to now while started). */
  duration: Count,
});

/**
 * FR-STATS-31, -35, -47: a player's Highlights: party only, public facts, no hidden mark, no
 * Still standing, no overkill amount (Biggest overkill = the callout line's `raw`).
 */
export const PlayerHighlights = z.strictObject(
  highlightFields(PlayerHighlightStat, PlayerFellEvent),
);
export type PlayerHighlights = z.infer<typeof PlayerHighlights>;

/** FR-STATS-31: the DM's monsters still standing at End (or now). */
export const StandingSide = z.strictObject({ key: Id, name: Name, hidden: z.boolean() });
export const DmHighlights = z.strictObject({
  ...highlightFields(DmHighlightStat, DmFellEvent),
  standing: z.array(StandingSide).max(FIGHT_ROWS_MAX),
});
export type DmHighlights = z.infer<typeof DmHighlights>;

const fightOf = <R extends z.ZodType, H extends z.ZodType>(row: R, highlights: H) =>
  z.strictObject({
    key: Id,
    label: Label,
    round: Count,
    status: FightStatus,
    rows: z.array(row).max(FIGHT_ROWS_MAX),
    /** Sprint 8 (FR-STATS-31): always sent; required (SB1: acks aren't stored, none predate it). */
    highlights,
  });

/** `fight` null = no fight yet (FR-STATS-24); `fights` = the picker, newest first. */
const fightResultOf = <R extends z.ZodType, H extends z.ZodType>(row: R, highlights: H) =>
  z.strictObject({
    fight: fightOf(row, highlights).nullable(),
    fights: z.array(FightSummary).max(FIGHTS_MAX),
  });
export const PlayerFightResult = fightResultOf(PlayerFightRow, PlayerHighlights);
export const DmFightResult = fightResultOf(DmFightRow, DmHighlights);
export type PlayerFightResult = z.infer<typeof PlayerFightResult>;
export type DmFightResult = z.infer<typeof DmFightResult>;

// ---------- sessions (FR-STATS-13, -19) ----------

/**
 * A session for one viewer: `fromN` / `toN` the unclipped keys (same for every viewer); `from` /
 * `to` the viewer's first / last visible entry (players: public only); `fights` the viewer's.
 */
export const SessionSummary = z.strictObject({
  fromN: z.int().min(1),
  toN: z.int().min(1),
  from: Iso,
  to: Iso,
  fights: Count,
});
export type SessionSummary = z.infer<typeof SessionSummary>;

/** A winner: a party character (companions roll into the current owner, `with` their names). */
export const AwardWinner = z.strictObject({
  characterId: Id,
  name: Name,
  /** The owning player (the client's player colour); null = the DM's character. */
  playerId: Id.nullable(),
  with: z.array(Name).min(1).max(8).optional(),
});
export type AwardWinner = z.infer<typeof AwardWinner>;

/** "Thorn → Goblin 1, 30, ‹fight label›": the line behind a biggest-* award (`raw` = its number). */
export const AwardDetail = z.strictObject({ from: Name, to: Name, raw: Count, fight: Label });
export type AwardDetail = z.infer<typeof AwardDetail>;

/**
 * FR-STATS-12. `value` = the sum / count / max raw; Biggest overkill: the DM's the overkill amount,
 * a player's the callout line's `raw` (the same number as `detail.raw`: no `raw − value`). Null +
 * no winners = nobody scored. Ties: every winner up to 8, `more` = the rest.
 */
export const Award = z.strictObject({
  key: AwardKey,
  value: Count.nullable(),
  winners: z.array(AwardWinner).max(TIED_MAX),
  more: z.int().min(1).optional(),
  detail: AwardDetail.optional(),
});
export type Award = z.infer<typeof Award>;

/**
 * BL-111 / BL-121: a player's cards leave out each award an unseen line could change (FR-STATS-12),
 * the rest in card order; the DM's are always 9.
 */
export const SessionAwards = z.strictObject({
  sessionId: Id,
  /** False = nothing of its play is seen by this viewer (FR-SESS-23). */
  played: z.boolean(),
  awards: z
    .array(Award)
    .max(AWARD_KEYS.length)
    .refine(
      (a) =>
        a.every(
          (x, i) =>
            i === 0 || AWARD_KEYS.indexOf(x.key) > AWARD_KEYS.indexOf(a[i - 1]?.key as AwardKey),
        ),
      { message: "Awards in card order, each once" },
    ),
});
export type SessionAwards = z.infer<typeof SessionAwards>;

/** `session` null = no session the viewer can list yet (FR-STATS-24). */
export const SessionResult = z.strictObject({ session: SessionAwards.nullable() });
export type SessionResult = z.infer<typeof SessionResult>;

/**
 * FR-TLINE-02: a session as the players list it: `day` = the server's local date of `from`; the
 * times are the players' for the DM too.
 */
export const SessionTable = z.strictObject({ day: Day, from: Iso, to: Iso });
export type SessionTable = z.infer<typeof SessionTable>;

/** Players only list table sessions, so theirs always has `table`. */
export const PlayerSessionRow = SessionSummary.extend({ table: SessionTable });
/** The DM's: `table` null = a session of DM-only lines. */
export const DmSessionRow = SessionSummary.extend({ table: SessionTable.nullable() });
export type SessionRow = z.infer<typeof DmSessionRow>;

const sessionsResultOf = <R extends z.ZodType>(row: R, max: number) =>
  z.strictObject({
    sessions: z.array(row).max(max),
    /** Older table sessions were cut: when the newest of those ended (FR-TLINE-16). */
    olderTo: Iso.optional(),
  });
export const PlayerSessionsResult = sessionsResultOf(PlayerSessionRow, SESSIONS_MAX);
/** The DM's; a player's answer parses with it too, so the shared windows use this one. */
export const SessionsResult = sessionsResultOf(DmSessionRow, SESSIONS_MAX + DM_ONLY_SESSIONS_MAX);
export type SessionsResult = z.infer<typeof SessionsResult>;

// ---------- luck (sprint 8, FR-STATS-37–41) ----------

export const LUCK_ROWS_MAX = 70;
/** FR-STATS-39: the DM's row of DM, monster and token d20s (hidden included). */
export const DM_DICE_KEY = "dm-dice";
export const DM_DICE_NAME = "DM dice";

/** FR-STATS-89: a d20's faces. A row's `faces[0]` counts the 1s, `faces[19]` the 20s. */
export const D20_FACES = 20;

const luckRowFields = {
  /** A party character's id; the DM's extra row `dm-dice`. */
  key: Id,
  name: Name,
  playerId: Id.nullable(),
  rolls: Count,
  /** Every d20 face with a value, kept and dropped (OQ-STATS-26 A). */
  d20s: Count,
  /** Mean of the faces, 1 decimal; null = none ("—"). */
  avg: z.number().min(1).max(20).nullable(),
  nat20: Count,
  nat1: Count,
  /** FR-STATS-89: how often each face came up; adds up to `d20s`. */
  faces: z.array(Count).length(D20_FACES),
};
export const DmLuckRow = z.strictObject(luckRowFields);
export type DmLuckRow = z.infer<typeof DmLuckRow>;
/** FR-STATS-47: no `dm-dice` for players. */
export const PlayerLuckRow = DmLuckRow.refine((r) => r.key !== DM_DICE_KEY, "DM-only row");

/**
 * `pending` (FR-STATS-46): campaign partials are still building; the client shows a skeleton and
 * re-queries in 1 s (`rows` empty). `sessionId`: scope `session`; absent with no
 * session yet.
 */
const luckResultOf = <R extends z.ZodType>(row: R) =>
  z.strictObject({
    luck: z.strictObject({
      scope: z.enum(["session", "campaign"]),
      sessionId: Id.optional(),
      pending: z.literal(true).optional(),
      rows: z.array(row).max(LUCK_ROWS_MAX),
    }),
  });
export const DmLuckResult = luckResultOf(DmLuckRow);
export const PlayerLuckResult = luckResultOf(PlayerLuckRow);
export type DmLuckResult = z.infer<typeof DmLuckResult>;
export type PlayerLuckResult = z.infer<typeof PlayerLuckResult>;

// ---------- trophies (sprint 8, FR-STATS-42–44) ----------

/** FR-STATS-42 Lifetime (campaign-wide; 0 = "—" in the UI). */
export const TrophyLifetime = z.strictObject({
  avgD20: z.number().min(1).max(20).nullable(),
  nat20: Count,
  nat1: Count,
  fights: Count,
  dealt: Count,
  taken: Count,
  healing: Count,
  kills: Count,
  downed: Count,
});
export type TrophyLifetime = z.infer<typeof TrophyLifetime>;

/**
 * One record: `value` (Biggest overkill per role, FR-STATS-12: a player's is the callout line's
 * `raw`), the target of a hit, the viewer's fight label. Null = none yet.
 */
export const TrophyRecord = z
  .strictObject({ value: Count, to: Name.optional(), fight: Label })
  .nullable();
export type TrophyRecord = z.infer<typeof TrophyRecord>;
/** BL-121: a key left out = withheld for players (an unseen line could change it; no row). */
export const TrophyRecords = z.strictObject({
  "biggest-hit": TrophyRecord.optional(),
  "biggest-overkill": TrophyRecord.optional(),
  "best-fight-damage": TrophyRecord.optional(),
  "best-fight-kills": TrophyRecord.optional(),
});
export type TrophyRecords = z.infer<typeof TrophyRecords>;

/** `pending`: as luck's (no `lifetime` / `records` then). */
export const TrophiesResult = z.strictObject({
  trophies: z.strictObject({
    characterId: Id,
    pending: z.literal(true).optional(),
    lifetime: TrophyLifetime.optional(),
    records: TrophyRecords.optional(),
  }),
});
export type TrophiesResult = z.infer<typeof TrophiesResult>;

// ---------- campaign (sprint 10 T3, FR-STATS-81–87) ----------

/** FR-STATS-84: party rows and awards rows. */
export const CAMPAIGN_ROWS_MAX = 70;

/** FR-STATS-82: one party character's lifetime totals (Trophies' Lifetime definitions). */
export const CampaignRow = z.strictObject({
  /** The character id (companions roll into the current owner, FR-STATS-09). */
  key: Id,
  name: Name,
  playerId: Id.nullable(),
  dealt: Count,
  taken: Count,
  healed: Count,
  kills: Count,
  downed: Count,
  nat20: Count,
  nat1: Count,
  fights: Count,
});
export type CampaignRow = z.infer<typeof CampaignRow>;

/** FR-STATS-83: the campaign records, in display order. */
export const CAMPAIGN_RECORD_KEYS = [
  "biggest-hit",
  "biggest-overkill",
  "best-fight-damage",
  "best-fight-kills",
  "best-fight-healing",
] as const;
export type CampaignRecordKey = (typeof CAMPAIGN_RECORD_KEYS)[number];

/**
 * One record: who (a party character), `value` (Biggest overkill per role, FR-STATS-12: a player's
 * is the callout line's `raw`), the target of a hit, `fight` = the viewer's fight label with
 * its session (DM "Old Crypt · Session 37"; players "Fight 1 · Session 37"). Null = none yet.
 */
export const CampaignRecord = z
  .strictObject({
    value: Count,
    characterId: Id,
    name: Name,
    playerId: Id.nullable(),
    to: Name.optional(),
    fight: Label,
  })
  .nullable();
export type CampaignRecord = z.infer<typeof CampaignRecord>;
/** BL-121: a key left out = withheld for players (an unseen line could change it; no line). */
export const CampaignRecords = z.strictObject({
  "biggest-hit": CampaignRecord.optional(),
  "biggest-overkill": CampaignRecord.optional(),
  "best-fight-damage": CampaignRecord.optional(),
  "best-fight-kills": CampaignRecord.optional(),
  "best-fight-healing": CampaignRecord.optional(),
});
export type CampaignRecords = z.infer<typeof CampaignRecords>;

/** FR-STATS-84: one character's session awards won (ties: each winner counts), by card order. */
export const CampaignAwardsRow = z.strictObject({
  key: Id,
  name: Name,
  playerId: Id.nullable(),
  total: z.int().min(1),
  won: z
    .array(z.strictObject({ key: AwardKey, count: z.int().min(1) }))
    .min(1)
    .max(AWARD_KEYS.length),
});
export type CampaignAwardsRow = z.infer<typeof CampaignAwardsRow>;

/** FR-STATS-81: the header (sessions, fights, monsters slain) and the three parts. */
export const CampaignStats = z.strictObject({
  sessions: Count,
  fights: Count,
  slain: Count,
  rows: z.array(CampaignRow).max(CAMPAIGN_ROWS_MAX),
  records: CampaignRecords,
  awards: z.array(CampaignAwardsRow).max(CAMPAIGN_ROWS_MAX),
});
export type CampaignStats = z.infer<typeof CampaignStats>;

/**
 * Both roles (the numbers differ by the filter, not the shape; FR-STATS-86). `pending`: as luck's
 * (FR-STATS-46: partials still building; asked again in 1 s).
 */
export const CampaignResult = z.strictObject({
  campaign: z.union([z.strictObject({ pending: z.literal(true) }), CampaignStats]),
});
export type CampaignResult = z.infer<typeof CampaignResult>;

export const PlayerStatsResult = z.union([
  PlayerFightResult,
  SessionResult,
  PlayerSessionsResult,
  PlayerLuckResult,
  TrophiesResult,
  CampaignResult,
]);
export const DmStatsResult = z.union([
  DmFightResult,
  SessionResult,
  SessionsResult,
  DmLuckResult,
  TrophiesResult,
  CampaignResult,
]);
export type PlayerStatsResult = z.infer<typeof PlayerStatsResult>;
export type DmStatsResult = z.infer<typeof DmStatsResult>;

// ---------- notification (FR-NOTE-48) ----------

/** Player-safe: the session, its date and its label "Session 38 · 6 Dec" (SESS §9). */
export const StatsAwardsPayload = z.strictObject({
  ...SessionNotice.pick({ sessionId: true, day: true }).required().shape,
  label: z.string().min(1).max(SESSION_LABEL_MAX),
});
export type StatsAwardsPayload = z.infer<typeof StatsAwardsPayload>;
/** What rows made before sessions were stored hold: a derived session's key, times and date label. */
export const oldNoticeFields = {
  fromN: z.int().min(1),
  toN: z.int().min(1),
  from: Iso,
  to: Iso,
  label: z.string().min(1).max(40),
};
/** Any stored row's payload. */
export const StoredAwardsPayload = z.union([StatsAwardsPayload, z.strictObject(oldNoticeFields)]);

// ---------- fight summary notification (sprint 8, FR-NOTE-68) ----------

/** FR-NOTE-68: the kind stats' `ended` rule hook makes at End (FR-STATS-33). Toast class info. */
export const STATS_FIGHT_SUMMARY_KIND = "stats-fight-summary";
/** FR-NOTE-68: the row's text (no encounter name, no numbers). */
export const FIGHT_SUMMARY_TEXT = "Fight summary";

/** Player-safe: the encounter id is already on public lines (#327). */
export const StatsFightSummaryPayload = z.strictObject({ encounterId: Id });
export type StatsFightSummaryPayload = z.infer<typeof StatsFightSummaryPayload>;
