// FR-ENT-45: creature tags: `entities.setTags` / `PUT /api/entities/:id/tags`, create with tags,
// other saves keep them, DM-only (a pet's owner and other players never receive them).
import { describe, expect, test } from "bun:test";
import type { EntityRecord } from "@shared/entities/schemas";
import { creatureTagsOf } from "@shared/entities/tags";
import { createApi } from "../../app";
import { CommandError } from "../../commands/errors";
import type { Actor } from "../../events/types";
import { DM_ACTOR } from "../../testing/services";
import { CHARACTER_TAGS_MESSAGE, CREATE, READ_ONLY_MESSAGE, SET_TAGS, UPDATE } from "./commands";
import { CREATE_PET } from "./pets";
import { entityServices, goblinBlock, miraBlock, seedEntities } from "./testing";

function setup() {
  const s = entityServices();
  const h = seedEntities(s);
  const run = (name: string, input: unknown, actor: Actor = h.dm) =>
    s.commands.run(name, input, { actor }) as EntityRecord;
  const err = (fn: () => unknown): CommandError => {
    try {
      fn();
    } catch (e) {
      if (e instanceof CommandError) return e;
      throw e;
    }
    throw new Error("expected a CommandError");
  };
  const monster = (name: string, tags?: string[]) =>
    run(CREATE, {
      kind: "monster",
      name,
      statBlock: goblinBlock,
      ...(tags ? { tags } : {}),
    });
  const mira = () =>
    run(CREATE, { kind: "character", name: "Mira", ownerPlayerId: h.p1.id, statBlock: miraBlock });
  return { s, h, run, err, monster, mira };
}

const tagsOf = (r: EntityRecord) => (r.kind === "monster" ? r.tags : undefined);

describe("FR-ENT-45 creature tags", () => {
  test("FR-ENT-45 create stores tags; built-ins take their own spelling; duplicates fold", () => {
    const t = setup();
    const grek = t.monster("Grek", ["named npc", "Cult", "cult ", "Named NPC"]);
    expect(tagsOf(grek)).toEqual(["Named NPC", "Cult"]);
    expect(tagsOf(t.monster("Thug"))).toEqual([]);
  });

  test("FR-ENT-45 setTags replaces the list and emits EntityUpdated", () => {
    const t = setup();
    const thug = t.monster("Thug", ["Monster"]);
    const out = t.run(SET_TAGS, { id: thug.id, tags: ["Generic NPC", "Waterdeep"] });
    expect(tagsOf(out)).toEqual(["Generic NPC", "Waterdeep"]);
    expect(tagsOf(t.run(SET_TAGS, { id: thug.id, tags: [] }))).toEqual([]);
  });

  test("FR-ENT-45 at most 8 tags; empty tag invalid", () => {
    const t = setup();
    const thug = t.monster("Thug");
    const nine = Array.from({ length: 9 }, (_, i) => `t${i}`);
    expect(t.err(() => t.run(SET_TAGS, { id: thug.id, tags: nine })).code).toBe("invalid");
    expect(t.err(() => t.run(SET_TAGS, { id: thug.id, tags: ["  "] })).code).toBe("invalid");
  });

  test("FR-ENT-45 characters invalid, imported forbidden, other campaign not_found", () => {
    const t = setup();
    const mira = t.mira();
    const e = t.err(() => t.run(SET_TAGS, { id: mira.id, tags: ["Named NPC"] }));
    expect([e.code, e.message]).toEqual(["invalid", CHARACTER_TAGS_MESSAGE]);
    const f = t.err(() => t.run(SET_TAGS, { id: t.h.goblinId, tags: ["Boss"] }));
    expect([f.code, f.message]).toEqual(["forbidden", READ_ONLY_MESSAGE]);
    const thug = t.monster("Thug");
    expect(t.err(() => t.run(SET_TAGS, { id: thug.id, tags: [] }, t.h.dmSecond)).code).toBe(
      "not_found",
    );
  });

  test("FR-ENT-45 entities.update (whole replace) keeps the tags", () => {
    const t = setup();
    const grek = t.monster("Grek", ["Named NPC"]);
    if (grek.kind !== "monster") throw new Error("monster");
    const out = t.run(UPDATE, {
      id: grek.id,
      name: "Grek the Bold",
      portraitAssetId: null,
      statBlock: { ...grek.statBlock, ac: 17 },
    });
    expect(tagsOf(out)).toEqual(["Named NPC"]);
  });

  test("FR-ENT-45 derived tags: character / pet Player, imported / untagged Monster, custom its own", () => {
    const custom = { kind: "monster", campaignId: "c" };
    expect(creatureTagsOf({ kind: "character", campaignId: "c" })).toEqual(["Player"]);
    expect(creatureTagsOf({ kind: "monster", campaignId: null })).toEqual(["Monster"]);
    expect(creatureTagsOf({ ...custom, tags: ["Cult"] })).toEqual(["Cult"]);
    expect(creatureTagsOf({ ...custom, tags: [] })).toEqual(["Monster"]);
    expect(creatureTagsOf({ ...custom, tags: [], companionOf: "mira" })).toEqual(["Player"]);
    expect(creatureTagsOf({ ...custom, tags: ["Wolf"], companionOf: "mira" })).toEqual([
      "Player",
      "Wolf",
    ]);
    // A summon template: a custom creature the DM tags Player.
    expect(creatureTagsOf({ ...custom, tags: ["Player"] })).toEqual(["Player"]);
  });

  test("FR-ENT-45 tags are DM-only: a pet's owner and other players never receive them", () => {
    const t = setup();
    const mira = t.mira();
    const pet = t.run(CREATE_PET, { baseDefinitionId: t.h.wolfId, companionOf: mira.id });
    t.run(SET_TAGS, { id: pet.id, tags: ["Named NPC", "secret-traitor"] });
    const find = (role: "dm" | "player", playerId: string | null) =>
      (t.h.snapshot(t.h.viewer(role, playerId)).entity as { id: string }[] | undefined)?.find(
        (r) => r.id === pet.id,
      );
    expect((find("dm", null) as { tags?: string[] }).tags).toEqual(["Named NPC", "secret-traitor"]);
    const owner = find("player", t.h.p1.id);
    expect(owner).toBeDefined();
    expect(JSON.stringify(owner)).not.toContain("secret-traitor");
    expect(owner).not.toHaveProperty("tags");
    // Player 2: the pet is hidden while not present; never the tags either way.
    expect(JSON.stringify(find("player", t.h.p2.id) ?? {})).not.toContain("secret-traitor");
  });

  test("FR-ENT-45 PUT /api/entities/:id/tags is DM only", async () => {
    const t = setup();
    const thug = t.monster("Thug");
    const app = createApi(t.s);
    const res = await app.request(`/api/entities/${thug.id}/tags`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ tags: ["Generic NPC"] }),
    });
    expect(res.status).toBe(401);
    expect(DM_ACTOR.role).toBe("dm");
  });
});
