// Loot read helper for session-recap (FR-RECAP-14, seams S8; RECAP SP3 by assignment): the ledger
// rows of a session (FR-SESS-05) whose one end is `world` and the other the party or a character,
// oldest first. Moves between the party and characters are left out, and so is any row with a
// Stores end (`stores`): a move, for the DM too, so a DM-only Stores never reaches a recap.
// Read-only; the same rows for every viewer (FR-LOOT-10).
import { and, asc, count, eq, gte, isNull, lt, max, or, sql } from "drizzle-orm";
import type { Db, Tx } from "../../db/client";
import { lootEntry } from "../../db/schema";

type Reader = Pick<Db | Tx, "select">;

export interface RecapLootEntry {
  id: string;
  kind: "loot" | "move" | "item";
  /** The party side: `world` → it is a gain, it → `world` a spend / removal. */
  side: { kind: "party" } | { kind: "character"; characterId: string };
  /** +1 = from the world, −1 = to the world. */
  sign: 1 | -1;
  text: string;
  cp: number;
  sp: number;
  ep: number;
  gp: number;
  pp: number;
  qty: number | null;
}

const PARTY_SIDE = ["party", "character"];

/** `world ↔ party / character` only (no Stores end, no move between party and characters). */
const recapShape = sql`((${lootEntry.fromKind} = 'world' and ${lootEntry.toKind} in ('party', 'character')) or (${lootEntry.toKind} = 'world' and ${lootEntry.fromKind} in ('party', 'character')))`;

/** FR-SESS-05, -13: the loot of a session. */
export interface LootScope {
  /** Entries moved to it by hand, whenever they were given; null = none. */
  sessionId: string | null;
  /** When entries that weren't moved are its own: `fromAt ≤ createdAt < toAt` (null = no end). */
  ranges: readonly { fromAt: string; toAt: string | null }[];
}

const inScope = (campaignId: string, s: LootScope) =>
  and(
    eq(lootEntry.campaignId, campaignId),
    or(
      s.sessionId === null ? undefined : eq(lootEntry.sessionId, s.sessionId),
      ...s.ranges.map((r) =>
        and(
          isNull(lootEntry.sessionId),
          gte(lootEntry.createdAt, r.fromAt),
          r.toAt === null ? undefined : lt(lootEntry.createdAt, r.toAt),
        ),
      ),
      // Never the whole campaign when there is neither.
      sql`0`,
    ),
  );

/** FR-RECAP-14: the recap's ledger rows of a session, oldest first. */
export function lootRows(db: Reader, campaignId: string, scope: LootScope): RecapLootEntry[] {
  const rows = db
    .select()
    .from(lootEntry)
    .where(and(inScope(campaignId, scope), recapShape))
    .orderBy(asc(lootEntry.createdAt), asc(lootEntry.seq))
    .all();
  return rows.flatMap((r): RecapLootEntry[] => {
    const fromWorld = r.fromKind === "world";
    const kind = fromWorld ? r.toKind : r.fromKind;
    const characterId = fromWorld ? r.toCharacterId : r.fromCharacterId;
    // Belt and braces: the SQL shape already keeps Stores and party ↔ character rows out.
    if (!PARTY_SIDE.includes(kind) || r.fromKind === r.toKind) return [];
    return [
      {
        id: r.id,
        kind: r.kind,
        side: kind === "character" ? { kind, characterId: characterId ?? "" } : { kind: "party" },
        sign: fromWorld ? 1 : -1,
        text: r.text,
        cp: r.cp,
        sp: r.sp,
        ep: r.ep,
        gp: r.gp,
        pp: r.pp,
        qty: r.qty,
      },
    ];
  });
}

/**
 * FR-RECAP-29: the loot high-water of a session: the highest `seq`, the newest
 * `editedAt` and (FR-TLINE-18) the number of the recap's rows (one grouped read), so a new row, an
 * edit, a move or a range that grew backwards stales a memo.
 */
export function lootHighWater(db: Reader, campaignId: string, scope: LootScope): string {
  const row = db
    .select({ seq: max(lootEntry.seq), edited: max(lootEntry.editedAt), rows: count() })
    .from(lootEntry)
    .where(and(inScope(campaignId, scope), recapShape))
    .get();
  return `${row?.seq ?? 0}|${row?.edited ?? ""}|${row?.rows ?? 0}`;
}
