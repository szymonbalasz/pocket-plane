// Handout tools (AGENT §6 slice 8, FR-AGENT-50 – -54): the DM's handouts over the client's own
// intents. No delete, and nothing here opens a handout on a player's screen: the DM does both.
import {
  type CreateHandoutIntent,
  CreateHandoutResult,
  HANDOUT_BODY_TYPE,
  HANDOUT_LIMIT_MESSAGE,
  HANDOUT_MAX,
  HANDOUT_TYPE,
  HandoutBody,
  HandoutBodyRecord,
  HandoutImages,
  HandoutRecord,
  HandoutTitle,
  SharedWith,
} from "@shared/party-board/schemas";
import { z } from "zod";
import type { WsSession } from "../client";
import { AgentError } from "../errors";
import type { PlanContext } from "../plan";
import { ListInput, page } from "./read";
import { defineTool, registerTools } from "./registry";

const HandoutId = z.string().min(1).max(64);

const NO_HANDOUT = (id: string) => `No handout ${id}: find ids with handouts_list`;
const noHandout = (id: string) => new AgentError("not_found", NO_HANDOUT(id));

/** A handout as the list returns it: the header, without the campaign and the order number. */
const summary = ({ campaignId: _c, seq: _s, ...rest }: HandoutRecord) => rest;

async function handoutOf(s: WsSession, id: string) {
  const [header] = await s.load(HANDOUT_TYPE, HandoutRecord, [id]);
  const [text] = await s.load(HANDOUT_BODY_TYPE, HandoutBodyRecord, [id]);
  if (!header || !text) throw noHandout(id);
  return { ...summary(header), body: text.body };
}

// ---- reads ----

const handoutsList = defineTool({
  name: "handouts_list",
  description:
    "List the active campaign's handouts (letters, clues, pictures the DM shows players), newest " +
    "first, unshared ones included (DM only: never tell players about those): {id, title, " +
    "imageAssetIds, sharedWith: {mode: none | all | players, playerIds}, rev, createdAt, updatedAt, " +
    "sharedAt}. No text: that is handout_get. `q` filters by title; pass `nextCursor` back as " +
    "`cursor` for the next 50.",
  input: ListInput,
  write: false,
  run: ({ caller }, input) =>
    caller.ws({}, async (s) => {
      const rows = (await s.load(HANDOUT_TYPE, HandoutRecord)).map((r) => ({
        ...r,
        name: r.title,
      }));
      const { items, nextCursor } = page(rows, input, (a, b) => b.seq - a.seq);
      return {
        campaign: s.campaign,
        handouts: items.map(({ name: _, ...r }) => summary(r)),
        nextCursor,
      };
    }),
});

const handoutGet = defineTool({
  name: "handout_get",
  description: "One handout by id: what handouts_list gives plus its text (`body`).",
  input: z.strictObject({ handoutId: HandoutId }),
  write: false,
  run: ({ caller }, { handoutId }) =>
    caller.ws({}, async (s) => ({
      campaign: s.campaign,
      handout: await handoutOf(s, handoutId),
    })),
});

// ---- plan_check ----

/** Whom a handout is shared with once the plan's earlier calls ran. */
interface PlannedShare {
  handoutId: string;
  sharedWith: SharedWith;
}

async function planTarget(ctx: PlanContext, handoutId: string) {
  const hit = (await ctx.world.handouts()).find((x) => x.id === handoutId);
  if (!hit) {
    ctx.issue(["handoutId"], NO_HANDOUT(handoutId));
    return null;
  }
  const shares = ctx.planned<PlannedShare>("handout-shares");
  const sharedWith =
    shares.findLast((x) => x.handoutId === handoutId)?.sharedWith ?? hit.sharedWith;
  return { title: hit.title, sharedWith, shares };
}

// ---- writes ----

const handoutCreate = defineTool({
  name: "handout_create",
  description:
    "Make a handout: `title` (≤ 80), `body` (plain text, line breaks kept, no markdown, ≤ 10 000) " +
    "and `imageAssetIds` (≤ 10, in order; ids from asset_upload, assets_list or an entry's own " +
    "images). It starts unshared: no player sees it until handout_share. Write what the players " +
    "read, never DM notes. Titles may repeat, so check handouts_list before making it again.",
  input: z.strictObject({
    title: HandoutTitle,
    body: HandoutBody.optional(),
    imageAssetIds: HandoutImages.optional(),
  }),
  write: true,
  run: ({ caller }, { title, body = "", imageAssetIds = [] }) =>
    caller.ws({ write: true }, async (s) => {
      const payload: CreateHandoutIntent = { title, body, imageAssetIds };
      const made = CreateHandoutResult.safeParse(await s.intent("party.createHandout", payload));
      if (!made.success) throw new AgentError("internal", "Unexpected party.createHandout answer.");
      return { campaign: s.campaign, handout: await handoutOf(s, made.data.handoutId) };
    }),
  async plan(ctx, { title, body = "", imageAssetIds = [] }) {
    const now = await ctx.world.handouts();
    const planned = ctx.planned<string>("handout-titles");
    planned.push(title);
    if (now.length + planned.length > HANDOUT_MAX) ctx.issue([], HANDOUT_LIMIT_MESSAGE);
    // The server allows it, but a second one is usually a rerun.
    const again = [...now.map((x) => x.title), ...planned.slice(0, -1)].includes(title);
    return (
      `handout_create: "${title}", ${body.length} characters, ${imageAssetIds.length} images, ` +
      `unshared${again ? " (there is already a handout with this title)" : ""}`
    );
  },
});

const EditInput = z
  .strictObject({
    handoutId: HandoutId,
    title: HandoutTitle.optional(),
    body: HandoutBody.optional(),
    imageAssetIds: HandoutImages.optional(),
  })
  .refine(
    (v) => v.title !== undefined || v.body !== undefined || v.imageAssetIds !== undefined,
    "Give a title, body or imageAssetIds to change",
  );

const handoutEdit = defineTool({
  name: "handout_edit",
  description:
    "Change a handout's `title`, `body` or `imageAssetIds`; what you leave out stays. `body` and " +
    "`imageAssetIds` replace the whole text and the whole list, so handout_get first to change a " +
    "part. Players it is shared with see the change at once.",
  input: EditInput,
  write: true,
  run: ({ caller }, { handoutId, ...set }) =>
    caller.ws({ write: true }, async (s) => {
      // FR-AGENT-17: the intent replaces everything, so unchanged fields go back as stored.
      const now = await handoutOf(s, handoutId);
      await s.intent("party.updateHandout", {
        handoutId,
        title: set.title ?? now.title,
        body: set.body ?? now.body,
        imageAssetIds: set.imageAssetIds ?? now.imageAssetIds,
      });
      return { campaign: s.campaign, handout: await handoutOf(s, handoutId) };
    }),
  async plan(ctx, { handoutId, title, body, imageAssetIds }) {
    const target = await planTarget(ctx, handoutId);
    if (!target) return "handout_edit: nothing (no such handout)";
    const changes = [
      ...(title === undefined ? [] : [`title "${title}"`]),
      ...(body === undefined ? [] : [`text (${body.length} characters)`]),
      ...(imageAssetIds === undefined ? [] : [`images (${imageAssetIds.length})`]),
    ];
    const seen = target.sharedWith.mode === "none" ? "" : ", players see it at once";
    return `handout_edit: "${target.title}": ${changes.join(", ")}${seen}`;
  },
});

const handoutShare = defineTool({
  name: "handout_share",
  description:
    "Set who sees a handout, only when the DM asks. `sharedWith` replaces the whole choice: {mode: " +
    '"all", playerIds: []} everyone, {mode: "players", playerIds: [ids from players_list]} only ' +
    'those (list the ones who have it already too, or they lose it), {mode: "none", playerIds: []} ' +
    "unshares it. Players who newly get it see a notification; images someone already saw stay " +
    "theirs after an unshare.",
  input: z.strictObject({ handoutId: HandoutId, sharedWith: SharedWith }),
  write: true,
  run: ({ caller }, { handoutId, sharedWith }) =>
    caller.ws({ write: true }, async (s) => {
      await s.intent("party.shareHandout", { handoutId, sharedWith });
      const { body: _, ...handout } = await handoutOf(s, handoutId);
      return { campaign: s.campaign, handout };
    }),
  async plan(ctx, { handoutId, sharedWith }) {
    const target = await planTarget(ctx, handoutId);
    const { players } = ctx.world;
    const nameOf = (id: string) => players.find((p) => p.id === id)?.name;
    for (const [i, id] of sharedWith.playerIds.entries()) {
      if (nameOf(id) === undefined) ctx.issue(["sharedWith", "playerIds", i], `No player ${id}`);
    }
    if (!target) return "handout_share: nothing (no such handout)";
    target.shares.push({ handoutId, sharedWith });
    const label = ({ mode, playerIds }: SharedWith) =>
      mode === "none"
        ? "nobody"
        : mode === "all"
          ? "everyone"
          : playerIds.map((id) => nameOf(id) ?? id).join(", ");
    return `handout_share: "${target.title}": ${label(target.sharedWith)} → ${label(sharedWith)}`;
  },
});

registerTools(handoutsList, handoutGet, handoutCreate, handoutEdit, handoutShare);
