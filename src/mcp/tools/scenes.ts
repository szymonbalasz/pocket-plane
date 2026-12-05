// Scene tools (AGENT §9, map-variants §6.3, FR-MVAR-40–44): list scenes, replace a scene's map
// variants (`map.putVariants`), show one (`map.showVariant`), set its player switches
// (`map.setPlayerSwitches`). DM view from the snapshot's `scene`
// records (overviews are another record type: never listed). Images come from `asset_upload`.
import {
  MAP_INTENTS,
  MAP_VARIANT_NAME_MAX,
  PutVariantsInput,
  SCENE_TYPE,
  SceneRecord,
  SetPlayerSwitchesInput,
} from "@shared/scenes-map/schemas";
import { z } from "zod";
import type { WsSession } from "../client";
import { AgentError } from "../errors";
import type { PlanContext } from "../plan";
import { ListInput, page } from "./read";
import { defineTool, registerTools } from "./registry";

const RecordId = z.string().min(1).max(64);

/** FR-MVAR-40: one scene as the tools return it. */
export function sceneSummary(s: SceneRecord) {
  return {
    id: s.id,
    name: s.name,
    active: s.active,
    mapLocked: s.mapLocked,
    mapAssetId: s.mapAssetId,
    variants: s.mapVariants.map((v) => ({ id: v.id, name: v.name, assetId: v.assetId })),
    shownVariantId: s.shownVariantId,
    players: {
      fog: s.playersFog,
      tokens: s.playersTokens,
      props: s.playersProps,
      structure: s.playersStructure,
    },
  };
}

const scenes = (s: WsSession) => s.records(SCENE_TYPE, SceneRecord);
export const noScene = (id: string) =>
  new AgentError("not_found", `No scene ${id}: find ids with scenes_list`);

/** FR-MVAR-42: a name not in the list → `not_found` naming the scene's variants. */
export function variantByName(scene: Pick<SceneRecord, "name" | "mapVariants">, name: string) {
  const key = name.trim().toLowerCase();
  const v = scene.mapVariants.find((x) => x.name.toLowerCase() === key);
  if (v) return v;
  const names = scene.mapVariants.map((x) => `"${x.name}"`).join(", ");
  throw new AgentError(
    "not_found",
    scene.mapVariants.length === 0
      ? `${scene.name} has no map variants: add them with scene_variants_put`
      : `No variant "${name}" in ${scene.name}: its variants are ${names}`,
  );
}

const scenesList = defineTool({
  name: "scenes_list",
  description:
    "List the active campaign's battle-map scenes (overviews excluded): {id, name, active, " +
    "mapLocked, mapAssetId, variants: [{id, name, assetId}], shownVariantId, players: {fog, tokens, " +
    "props, structure}}. `players` are the scene's player switches (on = players see that " +
    "category). `q` filters by name; pass `nextCursor` back as `cursor` for the next 50.",
  input: ListInput,
  write: false,
  run: ({ caller }, input) =>
    caller.ws({}, async (s) => {
      const { items, nextCursor } = page(scenes(s), input);
      return { campaign: s.campaign, scenes: items.map(sceneSummary), nextCursor };
    }),
});

/**
 * A scene's variants as earlier calls of the plan leave them (FR-AGENT-38 style). A new variant
 * has no id yet; `shownId` undefined = shown is a planned new variant (its id is unknown).
 */
interface PlannedScene {
  variants: { id?: string; name: string; assetId: string }[];
  shownId: string | null | undefined;
}
const plannedKey = (sceneId: string) => `variants:${sceneId}`;

function planScene(ctx: PlanContext, sceneId: string) {
  const scene = ctx.world.scenes.find((x) => x.id === sceneId);
  if (!scene) {
    ctx.issue(["sceneId"], `No scene ${sceneId}`);
    return null;
  }
  const history = ctx.planned<PlannedScene>(plannedKey(sceneId));
  const now: PlannedScene = history.at(-1) ?? {
    variants: scene.mapVariants,
    shownId: scene.shownVariantId,
  };
  return { scene, now, plan: (next: PlannedScene) => history.push(next) };
}

const quoted = (names: string[]) => names.map((n) => `"${n}"`).join(", ");

const sceneVariantsPut = defineTool({
  name: "scene_variants_put",
  description:
    "Replace a scene's map variants (whole list, 0–8, in order): [{id?, name 1–24, assetId}]. " +
    "Keep a variant by sending its `id`; a variant without `id` is new. Images: upload with " +
    'asset_upload (context "map"); variants of one scene should be the same size so the grid ' +
    'lines up. On a scene with no variants the current map joins the list as "Map" (unless the ' +
    "list already holds it) and is the shown one. The shown variant can't be removed: show " +
    "another first. Players never see the list, only the shown map. Returns the scene summary.",
  input: PutVariantsInput,
  write: true,
  run: ({ caller }, input) =>
    caller.ws({ write: true }, async (s) => {
      await s.intent(MAP_INTENTS.putVariants, input);
      const scene = scenes(s).find((x) => x.id === input.sceneId);
      if (!scene) throw noScene(input.sceneId);
      return { campaign: s.campaign, scene: sceneSummary(scene) };
    }),
  plan(ctx, { sceneId, variants }) {
    const p = planScene(ctx, sceneId);
    if (!p) return "scene_variants_put: nothing (no such scene)";
    const { scene, now } = p;
    const known = new Set(now.variants.flatMap((v) => (v.id === undefined ? [] : [v.id])));
    for (const [i, v] of variants.entries()) {
      if (v.id !== undefined && !known.has(v.id)) {
        ctx.issue(["variants", i, "id"], `No variant ${v.id} in ${scene.name}`);
      }
    }
    const kept = variants.some((v) => v.id !== undefined && v.id === now.shownId);
    if (typeof now.shownId === "string" && variants.length > 0 && !kept) {
      ctx.issue(["variants"], "The shown variant can't be removed: show another first");
    }
    let next: PlannedScene = { variants, shownId: variants.length === 0 ? null : now.shownId };
    if (now.variants.length === 0 && variants.length > 0) {
      // First save: the shown map (the scene's, unless an earlier call changed it) joins as "Map".
      const holding = variants.find((v) => v.assetId === scene.mapAssetId);
      next = holding
        ? { variants, shownId: holding.id }
        : {
            variants: [{ name: "Map", assetId: scene.mapAssetId }, ...variants],
            shownId: undefined,
          };
    }
    p.plan(next);
    const names = next.variants.map((v) => v.name);
    return `scene_variants_put: ${scene.name} → ${names.length} variant(s): ${names.join(", ")}`;
  },
});

export const ShowVariantToolInput = z
  .strictObject({
    sceneId: RecordId,
    variantId: RecordId.optional(),
    name: z.string().min(1).max(MAP_VARIANT_NAME_MAX).optional(),
  })
  .refine((v) => (v.variantId === undefined) !== (v.name === undefined), {
    message: "Give exactly one of variantId or name",
  });

const sceneShowVariant = defineTool({
  name: "scene_show_variant",
  description:
    "Show one of a scene's map variants (e.g. Day → Night): give exactly one of `variantId` or " +
    "`name` (case-insensitive). Tokens, walls, props and fog stay; players see the new map. Works " +
    "on a locked scene. Already shown → no change. Returns the scene summary.",
  input: ShowVariantToolInput,
  write: true,
  run: ({ caller }, input) =>
    caller.ws({ write: true }, async (s) => {
      const before = scenes(s).find((x) => x.id === input.sceneId);
      if (!before) throw noScene(input.sceneId);
      const variantId = input.variantId ?? variantByName(before, input.name as string).id;
      await s.intent(MAP_INTENTS.showVariant, { sceneId: input.sceneId, variantId });
      const scene = scenes(s).find((x) => x.id === input.sceneId) ?? before;
      return { campaign: s.campaign, scene: sceneSummary(scene) };
    }),
  plan(ctx, { sceneId, variantId, name }) {
    const p = planScene(ctx, sceneId);
    if (!p) return "scene_show_variant: nothing (no such scene)";
    const { scene, now } = p;
    const key = name?.trim().toLowerCase();
    // A planned new variant has no id yet, so only a name can reach it.
    const target = now.variants.find((v) =>
      key === undefined ? v.id === variantId : v.name.toLowerCase() === key,
    );
    if (!target) {
      const names = now.variants.map((v) => v.name);
      ctx.issue(
        name === undefined ? ["variantId"] : ["name"],
        name === undefined
          ? `No variant ${variantId} in ${scene.name}`
          : names.length === 0
            ? `${scene.name} has no map variants`
            : `No variant "${name}" in ${scene.name}: its variants are ${quoted(names)}`,
      );
      return `scene_show_variant: nothing (no such variant)`;
    }
    p.plan({ variants: now.variants, shownId: target.id });
    return `scene_show_variant: ${scene.name} shows ${target.name}`;
  },
});

const SWITCH_NAMES = ["fog", "tokens", "props", "structure"] as const;

const scenePlayerSwitches = defineTool({
  name: "scene_player_switches",
  description:
    "Set a scene's player switches (FR-MVAR-43): any of `fog`, `tokens`, `props`, `structure` " +
    "(at least one; true = players see that category, false = hidden from every player). Off " +
    "never touches a token's or prop's own Hide; switching back on restores exactly what was " +
    "there. Tokens off hides players' own tokens too; Structure off hides doors (walls still " +
    "block); Fog off shows the whole map with no fog or darkness. Works on prep and live scenes. " +
    "Returns the scene summary.",
  input: SetPlayerSwitchesInput,
  write: true,
  run: ({ caller }, input) =>
    caller.ws({ write: true }, async (s) => {
      await s.intent(MAP_INTENTS.setPlayerSwitches, input);
      const scene = scenes(s).find((x) => x.id === input.sceneId);
      if (!scene) throw noScene(input.sceneId);
      return { campaign: s.campaign, scene: sceneSummary(scene) };
    }),
  plan(ctx, input) {
    const scene = planScene(ctx, input.sceneId)?.scene;
    if (!scene) return "scene_player_switches: nothing (no such scene)";
    const set = SWITCH_NAMES.flatMap((k) =>
      input[k] === undefined ? [] : [`${k} ${input[k] ? "on" : "off"}`],
    );
    return `scene_player_switches: ${scene.name} → ${set.join(", ")}`;
  },
});

registerTools(scenesList, sceneVariantsPut, sceneShowVariant, scenePlayerSwitches);
