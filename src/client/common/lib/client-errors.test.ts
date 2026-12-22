// What a browser reports (protocol §216, #489), and that every error boundary does.
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { ClientErrorReport } from "@shared/client-errors/schemas";
import { createReporter } from "./client-errors";

const TOKEN = "aB3_xY-9kLmNoPqRsTuVwX";

function setup(client: "dm" | "player" = "player") {
  const sent: { report: ClientErrorReport; authorization: string }[] = [];
  const env = {
    now: 1_000_000,
    status: 204,
    credential: TOKEN as string | null,
    down: false,
  };
  const report = createReporter({
    client,
    credential: () => env.credential,
    now: () => env.now,
    send: async (r, authorization) => {
      sent.push({ report: r, authorization });
      if (env.down) throw new TypeError("Failed to fetch");
      return env.status;
    },
  });
  return { env, sent, report };
}

describe("client error reports (#489)", () => {
  test("#489 the server's schema accepts what is sent; long texts are cut, the link token is out", () => {
    const { sent, report } = setup();
    const err = new Error(`${"long ".repeat(200)}`);
    err.stack = `at https://x.example/p/${TOKEN}:1:2\n${"frame\n".repeat(2000)}`;
    report(err, `window ${"k".repeat(200)}`);
    expect(ClientErrorReport.safeParse(sent[0]?.report).success).toBe(true);
    expect(sent[0]?.report.message).toHaveLength(500);
    expect(sent[0]?.report.stack).toHaveLength(4000);
    expect(JSON.stringify(sent[0]?.report)).not.toContain(TOKEN);
    expect(sent[0]?.authorization).toBe(`Player ${TOKEN}`);
    const dm = setup("dm");
    dm.report("plain text", "promise");
    expect(dm.sent[0]).toEqual({
      report: { client: "dm", where: "promise", message: "plain text" },
      authorization: `Bearer ${TOKEN}`,
    });
  });

  test("#489 browser noise and a page that isn't signed in send nothing", () => {
    const { env, sent, report } = setup();
    report("ResizeObserver loop completed with undelivered notifications.", "script");
    report("Script error.", "script");
    report(new Error("ResizeObserver loop limit exceeded"), "script");
    env.credential = null;
    report(new Error("on the login page"), "script");
    expect(sent).toEqual([]);
  });

  test("#489 the same message once a minute, at most 10 different ones", () => {
    const { env, sent, report } = setup();
    for (let i = 0; i < 50; i++) report(new Error("again"), "map");
    expect(sent).toHaveLength(1);
    for (let i = 0; i < 50; i++) report(new Error(`number ${i}`), "map");
    expect(sent).toHaveLength(10);
    env.now += 60_000;
    report(new Error("again"), "map");
    expect(sent).toHaveLength(11);
  });

  test("#489 a refused report stops them: for good after 401, for a minute after 429; no answer is no error", async () => {
    const wrong = setup("dm");
    wrong.env.status = 401;
    wrong.report("one", "script");
    await Bun.sleep(0);
    wrong.env.now += 3_600_000;
    wrong.report("two", "script");
    expect(wrong.sent).toHaveLength(1);

    const many = setup();
    many.env.status = 429;
    many.report("one", "script");
    await Bun.sleep(0);
    many.report("two", "script");
    expect(many.sent).toHaveLength(1);
    many.env.now += 60_000;
    many.report("two", "script");
    expect(many.sent).toHaveLength(2);

    const down = setup();
    down.env.down = true;
    down.report("one", "script");
    await Bun.sleep(0);
    down.report("two", "script");
    expect(down.sent).toHaveLength(2);
  });

  test("#489 every React error boundary in the clients reports", () => {
    const root = path.join(import.meta.dir, "..", "..");
    const boundaries = readdirSync(root, { recursive: true, encoding: "utf8" })
      .filter((f) => /\.tsx?$/.test(f) && !/\.(test|bench)\.tsx?$/.test(f))
      .map((f) => ({ f, src: readFileSync(path.join(root, f), "utf8") }))
      .map(({ f, src }) => ({
        f,
        boundaries: src.match(/static getDerivedStateFromError/g)?.length ?? 0,
        // The call sits in `componentDidCatch`, one per boundary.
        reporting:
          src.match(/componentDidCatch\([^{]*\{(?:(?!\n {2}\})[\s\S])*?reportClientError\(/g)
            ?.length ?? 0,
      }))
      .filter((x) => x.boundaries > 0);
    expect(boundaries.length).toBeGreaterThanOrEqual(5);
    expect(boundaries.filter((x) => x.reporting !== x.boundaries)).toEqual([]);
  });
});
