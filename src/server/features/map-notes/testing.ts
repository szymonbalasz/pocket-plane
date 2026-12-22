// Test support for map notes: `insertNotes` fills a scene to a cap in one call (no intents, no
// events); no fixture uses it.
import type { MapNoteIcon } from "@shared/map-notes/schemas";
import type { Trap } from "@shared/traps/trap";
import type { Db } from "../../db/client";
import { mapNote, mapNoteSeqNext } from "../../db/schema";

export function insertNotes(
  db: Db,
  f: {
    prefix: string;
    count: number;
    campaignId: string;
    sceneId: string;
    authorPlayerId?: string | null;
    authorName?: string;
    hidden?: boolean;
    title?: string;
    text?: string;
    icon?: MapNoteIcon;
    imageAssetIds?: string[];
    /** FR-TRAP-12: DM notes only. */
    trap?: Trap | null;
  },
): string[] {
  const now = "2026-01-01T00:00:00.000Z";
  const ids: string[] = [];
  // One commit for all: 2,000 single ones took over 30 s on a slow Windows disk.
  db.transaction((tx) => {
    for (let i = 0; i < f.count; i++) {
      const id = `${f.prefix}-${i}`;
      tx.insert(mapNote)
        .values({
          id,
          campaignId: f.campaignId,
          sceneId: f.sceneId,
          seq: mapNoteSeqNext,
          x: (i % 20) + 0.25,
          y: Math.floor(i / 20) + 0.75,
          title: f.title ?? `Note ${i}`,
          text: f.text ?? "",
          icon: f.icon ?? "pin",
          authorPlayerId: f.authorPlayerId ?? null,
          authorName: f.authorName ?? "DM",
          hidden: f.hidden ?? (f.authorPlayerId ? false : true),
          imageAssetIds: f.imageAssetIds ?? [],
          trap: f.trap ?? null,
          createdAt: now,
          updatedAt: now,
        })
        .run();
      ids.push(id);
    }
  });
  return ids;
}
