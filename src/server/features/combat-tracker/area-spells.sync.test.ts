// area-spells leak scan over real sockets (§13): the bytes both players receive, live and after a
// reconnect, for the outcome words (FR-AREA-20) and the saves line (FR-AREA-22). Hidden Wolf, renamed "Cloaked figure" (a goblin).
import { afterEach, describe, expect, test } from "bun:test";
import type { CardSavesRecord, CardSaveTarget } from "@shared/combat-tracker/schemas";
import { eq } from "drizzle-orm";
import { cardSaves, player } from "../../db/schema";
import { startTestServer, type TestClient, type TestServer } from "../../testing/harness";
import { TEST_SECRET } from "../../testing/services";
import { PUT_ENTRY } from "../compendium/homebrew";
import { type AreaSetup, areaSetup, CLOAKED } from "./area-testing";
import { leaksIn } from "./testing";

let server: TestServer | null = null;
afterEach(async () => {
  await server?.stop();
  server = null;
});

const barrier = async (c: TestClient) => {
  c.send({ type: "ping" });
  await c.next("pong");
};

/** The seeded fight served over sockets: the DM and both players live. */
async function serve(t: AreaSetup) {
  const h = await startTestServer({ db: t.s.db, fake: false });
  server = h;
  const token = (id: string) =>
    t.s.db.select().from(player).where(eq(player.id, id)).get()?.linkToken as string;
  const live = (id: string) => h.live({ role: "player", token: token(id) });
  const dm = await h.live({ role: "dm", secret: TEST_SECRET });
  const players = [await live(t.h.p1.id), await live(t.h.p2.id)];
  /** Sends a DM intent; what each player's socket got because of it. */
  const act = async (name: string, input: unknown) => {
    const from = players.map((p) => p.raw().length);
    dm.intent(name, input);
    const ack = await dm.next("ack", 3000);
    for (const p of players) await barrier(p);
    return { ack, got: players.map((p, i) => p.raw().slice(from[i])) };
  };
  /** Fresh snapshots of both players, as bytes. */
  const again = async () => {
    const out: string[] = [];
    for (const id of [t.h.p1.id, t.h.p2.id]) out.push((await live(id)).raw());
    return out;
  };
  return { dm, players, act, again };
}

const applied = (t: AreaSetup) => {
  const cardId = t.cast(t.fireball, 28);
  t.roll(cardId);
  return t.applyInput(cardId, [
    t.to("Goblin", "half"),
    t.to(CLOAKED, "half", "half"),
    t.to("Wolf", "none"),
  ]);
};
const STEP_LEAKS = ["dmPayload", "saveStep", "save_step", "Wolf"];
const count = (s: string, part: string) => s.split(part).length - 1;

describe("FR-AREA-20 save words on players' sockets", () => {
  test("FR-AREA-20 shown: only the visible goblin's step; the hidden and renamed ones read amounts", async () => {
    const t = areaSetup();
    const input = applied(t);
    const s = await serve(t);
    const { got } = await s.act("cbt.applyCard", input);
    const [mine = "", other = ""] = got;
    expect(mine).toContain("Goblin");
    // One public payload with the step; the roller also reads it on their card.
    expect(count(other, '"save":"half"')).toBe(1);
    expect(count(mine, '"save":"half"')).toBe(2);
    for (const raw of [...got, ...(await s.again())]) {
      expect(raw).not.toContain('"save":"none"');
      expect(leaksIn(raw, STEP_LEAKS)).toEqual([]);
    }
  });

  test("FR-AREA-20 saving throws hidden: no step at all, live or after a reconnect", async () => {
    const t = areaSetup();
    t.savesShown(false);
    const input = applied(t);
    const s = await serve(t);
    const { got } = await s.act("cbt.applyCard", input);
    for (const raw of [...got, ...(await s.again())]) {
      expect(raw).not.toContain('"save":"');
      expect(leaksIn(raw, STEP_LEAKS)).toEqual([]);
    }
  });

  test("FR-AREA-20 the DM hides the saves line, then applies: no step in any frame, live or after a reconnect; shown again and re-applied, there is", async () => {
    const t = areaSetup();
    const input = applied(t);
    const line = t.entries().at(-1);
    const s = await serve(t);
    const hid = await s.act("dice.setEntryHidden", { entryId: line?.id, hidden: true });
    for (const raw of hid.got) expect(raw).not.toContain('"saves"');
    const { got } = await s.act("cbt.applyCard", input);
    for (const raw of got) expect(raw).toContain("Goblin");
    for (const raw of [...got, ...(await s.again())]) {
      expect(raw).not.toContain('"save":"');
      expect(raw).not.toContain('"saves":[');
      expect(leaksIn(raw, STEP_LEAKS)).toEqual([]);
    }
    // Showing the line rewrites nothing already written.
    const shown = await s.act("dice.setEntryHidden", { entryId: line?.id, hidden: false });
    for (const raw of [...shown.got, ...(await s.again())]) {
      expect(raw).toContain('"saves":[');
      expect(raw).not.toContain('"save":"');
    }
    t.undo();
    const again = await s.act("cbt.applyCard", input);
    expect(again.got.map((raw) => count(raw, '"save":"half"'))).toEqual([2, 1]);
  });

  test("FR-AREA-20 rolled with saving throws off, switched on before Apply: no step in any frame", async () => {
    const t = areaSetup();
    t.savesShown(false);
    const input = applied(t);
    t.savesShown(true);
    const s = await serve(t);
    const { got } = await s.act("cbt.applyCard", input);
    for (const raw of got) expect(raw).toContain("Goblin");
    for (const raw of [...got, ...(await s.again())]) {
      expect(raw).not.toContain('"save":"');
      expect(raw).not.toContain('"saves":[');
      expect(leaksIn(raw, STEP_LEAKS)).toEqual([]);
    }
  });

  test("FR-AREA-20 revealing the hidden creature's outcome line still tells no save", async () => {
    const t = areaSetup();
    const input = applied(t);
    const s = await serve(t);
    await s.act("cbt.applyCard", input);
    const wolf = t.entries().at(-1);
    expect(wolf?.public).toBe(false);
    const { got } = await s.act("dice.setEntryHidden", { entryId: wolf?.id, hidden: false });
    for (const raw of got) {
      expect(raw).toContain("Wolf");
      expect(raw).not.toContain("save");
      expect(raw).not.toContain("dmPayload");
    }
  });
});

describe("FR-AREA-22 the saves line on players' sockets", () => {
  /** What must never reach a player: the record, the DM's parts, who was left out. */
  const hiddenNames = (t: AreaSetup) => ["Wolf", CLOAKED, t.id("Wolf")];
  const DM_ONLY = ["card-saves", "dmPayload", "advantage", '"dc":11,"saves"', "constant", "1d20"];
  const press = (t: AreaSetup) => {
    const cardId = t.cast(t.fireball, 28);
    const targets = ["Goblin", CLOAKED, "Wolf"].map((n) => ({
      targetId: t.id(n),
      mode: n === "Goblin" ? "advantage" : "normal",
    }));
    return { cardId, input: { cardId, targets } };
  };
  const stored = (t: AreaSetup) =>
    t.s.db.select().from(cardSaves).all()[0]?.targets as CardSaveTarget[];
  /** The frames of this press only (snapshots name the cloaked token itself on the map). */
  const expectClean = (t: AreaSetup, raw: string) => {
    for (const s of [...DM_ONLY, ...hiddenNames(t)]) expect(raw).not.toContain(s);
    for (const s of stored(t).slice(1)) expect(raw).not.toContain(s.rollId);
  };

  test("FR-AREA-22 shown: the visible goblin's name, total and result, nothing of the others", async () => {
    const t = areaSetup();
    const { input } = press(t);
    const s = await serve(t);
    const { got } = await s.act("cbt.rollSaves", input);
    const goblin = stored(t)[0];
    for (const raw of got) {
      expect(raw).toContain(
        `"saves":[{"name":"Goblin","total":${goblin?.total},"success":${goblin?.success}}]`,
      );
      expectClean(t, raw);
    }
    // A fresh snapshot: no record of the rolled saves, no roll ids of the left-out two.
    for (const raw of await s.again()) {
      expect(raw).toContain("cbt.saves");
      expect(raw).not.toContain("card-saves");
      expect(raw).not.toContain("Wolf");
      for (const x of stored(t).slice(1)) expect(raw).not.toContain(x.rollId);
    }
  });

  test("FR-AREA-22 saving throws hidden: no frame at all; after the DM reveals it, only the goblin", async () => {
    const t = areaSetup();
    t.savesShown(false);
    const { input } = press(t);
    const s = await serve(t);
    const { got } = await s.act("cbt.rollSaves", input);
    for (const raw of got) {
      expect(raw).not.toContain("saves");
      expect(raw).not.toContain("SavesRolled");
      expectClean(t, raw);
    }
    const entryId = t.entries().at(-1)?.id;
    const shown = await s.act("dice.setEntryHidden", { entryId, hidden: false });
    for (const raw of shown.got) {
      expect(raw).toContain('"saves":[{"name":"Goblin"');
      expectClean(t, raw);
    }
  });

  test("FR-AREA-22 hidden attacker, or nobody listed: no line for players", async () => {
    const t = areaSetup();
    const { cardId } = press(t);
    const s = await serve(t);
    const nobody = await s.act("cbt.rollSaves", {
      cardId,
      targets: [{ targetId: t.id("Wolf"), mode: "normal" }],
    });
    for (const raw of nobody.got) expect(raw).not.toContain("saves");
    t.run("map.setTokenHidden", { tokenId: t.tokens.mira, hidden: true });
    const attacker = await s.act("cbt.rollSaves", {
      cardId,
      targets: [{ targetId: t.id("Goblin"), mode: "normal" }],
    });
    for (const raw of attacker.got) expect(raw).not.toContain("cbt.saves");
  });

  test("FR-AREA-13 the rolled saves come back to the DM after a restart, never to a player", async () => {
    const t = areaSetup();
    const { input } = press(t);
    const s = await serve(t);
    await s.act("cbt.rollSaves", input);
    await server?.restart();
    const dm = await server?.live({ role: "dm", secret: TEST_SECRET });
    const [rec] = Object.values(dm?.store.records["card-saves"] ?? {}) as CardSavesRecord[];
    expect(rec?.targets).toEqual(stored(t));
    for (const raw of await s.again()) expect(raw).not.toContain("card-saves");
  });

  test("FR-AREA-10 players can't roll saves", async () => {
    const t = areaSetup();
    const { input } = press(t);
    const s = await serve(t);
    s.players[0]?.intent("cbt.rollSaves", input);
    await s.players[0]?.next("reject", 3000);
    expect(t.s.db.select().from(cardSaves).all()).toEqual([]);
  });
});

describe("FR-AREA-07 the save card on players' sockets", () => {
  test("FR-AREA-07 a DM-only spell of that name changes nothing a player gets; a shared one does", async () => {
    const t = areaSetup();
    const homebrew = (name: string, shared: boolean) =>
      t.run(PUT_ENTRY, {
        shared,
        entry: {
          kind: "spell",
          name,
          facets: {
            level: 1,
            school: "evocation",
            classes: [],
            concentration: false,
            ritual: false,
          },
          body: {
            castingTime: "1 action",
            range: "60 feet",
            components: "V",
            duration: "Instantaneous",
            text: "It must succeed on a Dexterity saving throw or take 1d8 fire damage.",
          },
        },
      });
    homebrew("Secret Spark", false);
    homebrew("Shared Spark", true);
    const spell = (name: string) =>
      t.spell({
        name,
        level: 1,
        roll: "save",
        saveAbility: "dex",
        damage: "1d8",
        damageType: "fire",
      });
    const secret = spell("Secret Spark");
    const shared = spell("Shared Spark");
    const s = await serve(t);
    const [mira, other] = s.players as [TestClient, TestClient];
    const roll = async (spellId: string) => {
      const from = [mira.raw().length, other.raw().length] as const;
      mira.intent("cbt.rollDamage", { attackerId: t.id("Mira"), spellId });
      await mira.next("ack", 3000);
      await barrier(other);
      return [mira.raw().slice(from[0]), other.raw().slice(from[1])] as const;
    };
    const [mine, theirs] = await roll(secret);
    expect(mine).toContain('"onSuccess":"half"');
    expect(mine).not.toContain('"onSuccess":"none"');
    // The card is its roller's; the other player gets no save DC at all.
    expect(theirs).not.toContain("onSuccess");
    expect((await roll(shared))[0]).toContain('"onSuccess":"none"');
  });
});
