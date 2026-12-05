// Token-mirror rows. Leaf module: fog's scene re-derive reads these, so it imports nothing from
// fog or the scenes-map registries.
import type { TokenMirrorRecord } from "@shared/token-mirrors/schemas";
import { asc, eq } from "drizzle-orm";
import type { Db } from "../../db/client";
import { tokenMirror } from "../../db/schema";
import { isAnimatedAsset } from "../assets-pipeline/animated";

type Read = Pick<Db, "select">;
type Row = typeof tokenMirror.$inferSelect;

export function toMirrorRecord(r: Row): TokenMirrorRecord {
  // FR-MVAR-26: `playersOff` is a server-only copy, on the record only when true (the visibility
  // fn reads it); `dmMirrorRecord` strips it, `redactMirror` never copies it.
  const { createdAt: _c, updatedAt: _u, playersOff, ...rest } = r;
  const rec = playersOff ? { ...rest, playersOff: true as const } : rest;
  // FR-ANIM-06: derived from the copied art; on the wire only when true.
  return isAnimatedAsset(rest.imageAssetId) ? { ...rec, imageAnimated: true } : rec;
}

export function readMirror(read: Read, id: string): TokenMirrorRecord | null {
  const r = read.select().from(tokenMirror).where(eq(tokenMirror.id, id)).get();
  return r ? toMirrorRecord(r) : null;
}

const listed = (read: Read, where: ReturnType<typeof eq>): TokenMirrorRecord[] =>
  read
    .select()
    .from(tokenMirror)
    .where(where)
    .orderBy(asc(tokenMirror.seq))
    .all()
    .map(toMirrorRecord);

export const sceneMirrors = (read: Read, sceneId: string) =>
  listed(read, eq(tokenMirror.sceneId, sceneId));

export const mirrorsOfToken = (read: Read, tokenId: string) =>
  listed(read, eq(tokenMirror.tokenId, tokenId));

export const campaignMirrors = (read: Read, campaignId: string) =>
  listed(read, eq(tokenMirror.campaignId, campaignId));
