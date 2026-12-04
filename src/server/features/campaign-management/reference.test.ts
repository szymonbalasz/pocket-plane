// FR-CAMP-52–54: the campaign's reference folder. Path rules, the REST set / clear / list with
// `referenceFound`, the logged event without the path, and the leak rule: no player frame (snapshot
// or change) ever carries it.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { ReferenceDir } from "@shared/campaign-management/reference";
import { CampaignReferenceSet } from "@shared/events/campaign-management";
import { eq } from "drizzle-orm";
import { campaign } from "../../db/schema";
import { readEventLog } from "../../events/log";
import { type AssetServer, startAssetServer, TEST_SECRET } from "../assets-pipeline/testing";

describe("FR-CAMP-52 reference folder path rules", () => {
  test("FR-CAMP-52 absolute Windows, UNC and POSIX paths pass (trimmed, one pair of quotes dropped); relative, empty, control chars and over-long fail", () => {
    for (const ok of [
      "D:\\Campaigns\\Quests",
      "d:/campaigns/quests",
      "\\\\nas\\dnd\\quests",
      "/home/dm/quests",
    ]) {
      expect(ReferenceDir.safeParse(`  ${ok} `)).toEqual({ success: true, data: ok });
      expect(ReferenceDir.safeParse(` "${ok}" `)).toEqual({ success: true, data: ok });
    }
    for (const bad of ["", "   ", "quests", "./quests", "~/quests", "D:quests", "D:\\a\u0007b"]) {
      expect(ReferenceDir.safeParse(bad).success).toBe(false);
    }
    expect(ReferenceDir.safeParse(`/${"a".repeat(1024)}`).success).toBe(false);
    expect(ReferenceDir.safeParse(`/${"a".repeat(1023)}`).success).toBe(true);
  });
});

describe("FR-CAMP-53 / -54 reference folder over REST", () => {
  let h: AssetServer;
  let folder: string;
  beforeEach(async () => {
    h = await startAssetServer();
    folder = mkdtempSync(path.join(os.tmpdir(), "pp-reference-"));
  });
  afterEach(async () => {
    await h.stop();
    rmSync(folder, { recursive: true, force: true });
  });

  const put = (id: string, body: unknown, auth: string | null = TEST_SECRET) =>
    fetch(`${h.http}/api/campaigns/${id}/reference-dir`, {
      method: "PUT",
      headers: {
        "content-type": "application/json",
        ...(auth === null ? {} : { authorization: `Bearer ${auth}` }),
      },
      body: JSON.stringify(body),
    });
  const list = async () => {
    const r = await fetch(`${h.http}/api/campaigns`, {
      headers: { authorization: `Bearer ${TEST_SECRET}` },
    });
    return ((await r.json()) as { campaigns: Record<string, unknown>[] }).campaigns;
  };
  const stored = () =>
    h.db
      .select({ d: campaign.referenceDir })
      .from(campaign)
      .where(eq(campaign.id, h.campaignId))
      .get()?.d;
  const logged = () => readEventLog(h.db).filter((e) => e.type === CampaignReferenceSet.type);

  test("FR-CAMP-53 set, same value no-op, a missing folder accepted, clear; one logged event per change, never the path", async () => {
    const r = await put(h.campaignId, { dir: `  ${folder}  ` });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({
      campaign: {
        id: h.campaignId,
        name: "Fixture Campaign",
        active: true,
        referenceDir: folder,
        referenceFound: true,
      },
    });
    expect(stored()).toBe(folder);
    expect(logged()).toHaveLength(1);

    expect((await put(h.campaignId, { dir: folder })).status).toBe(200);
    expect(logged()).toHaveLength(1);

    const gone = path.join(folder, "not-here");
    const missing = await put(h.campaignId, { dir: gone });
    expect(await missing.json()).toMatchObject({
      campaign: { referenceDir: gone, referenceFound: false },
    });

    const cleared = await put(h.campaignId, { dir: null });
    const body = (await cleared.json()) as { campaign: Record<string, unknown> };
    expect(body.campaign).not.toHaveProperty("referenceDir");
    expect(stored()).toBeNull();

    expect(logged().map((e) => e.payload)).toEqual([
      { campaignId: h.campaignId },
      { campaignId: h.campaignId },
      { campaignId: h.campaignId },
    ]);
    // JSON doubles a Windows path's backslashes: look for the folder's unique name instead.
    expect(JSON.stringify(readEventLog(h.db))).not.toContain(path.basename(folder));
  });

  test("FR-CAMP-53 refusals: relative path 400, unknown campaign 404, no secret or a player token 401", async () => {
    const rel = await put(h.campaignId, { dir: "quests" });
    expect(rel.status).toBe(400);
    expect(await rel.json()).toMatchObject({ code: "invalid" });
    expect((await put("no-such-campaign", { dir: folder })).status).toBe(404);
    expect((await put(h.campaignId, { dir: folder }, null)).status).toBe(401);
    expect((await put(h.campaignId, { dir: folder }, h.p1.linkToken)).status).toBe(401);
    expect(stored()).toBeNull();
    expect(logged()).toHaveLength(0);
  });

  test("FR-CAMP-54 the list carries referenceDir / referenceFound only for campaigns with a folder, checked at read time", async () => {
    await put(h.campaignId, { dir: folder });
    const first = (await list()).find((c) => c.id === h.campaignId);
    expect(first).toMatchObject({ referenceDir: folder, referenceFound: true });
    const second = (await list()).find((c) => c.id === h.secondCampaignId);
    expect(second).toEqual({ id: h.secondCampaignId, name: "Second Campaign", active: false });

    rmSync(folder, { recursive: true, force: true });
    const after = (await list()).find((c) => c.id === h.campaignId);
    expect(after).toMatchObject({ referenceDir: folder, referenceFound: false });
  });

  test("FR-CAMP-53 the path never reaches a player: not in the snapshot, no frame on set, not after a reconnect", async () => {
    const p1 = await h.live({ role: "player", token: h.p1.linkToken });
    const dm = await h.live({ role: "dm", secret: TEST_SECRET });
    await put(h.campaignId, { dir: folder });
    await Bun.sleep(100);
    const again = await h.live({ role: "player", token: h.p1.linkToken });
    const dmAgain = await h.live({ role: "dm", secret: TEST_SECRET });
    // Raw frames are JSON (backslashes doubled): look for the folder's unique name.
    const name = path.basename(folder);
    for (const c of [p1, again, dm, dmAgain]) expect(c.raw()).not.toContain(name);
    expect(stored()).toBe(folder);
  });
});
