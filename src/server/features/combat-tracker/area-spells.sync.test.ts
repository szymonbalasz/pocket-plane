// area-spells leak scan over real sockets (§13): the bytes both players receive, live and after a
// reconnect, for the outcome words (FR-AREA-20). Hidden Wolf, renamed "Cloaked figure" (a goblin).
import { afterEach, describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { player } from "../../db/schema";
import { startTestServer, type TestClient, type TestServer } from "../../testing/harness";
import { TEST_SECRET } from "../../testing/services";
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
