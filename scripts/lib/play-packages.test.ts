// `play`'s package step (#489): quiet when nothing changed, one line when something did, and a
// failure never stops the start. The outputs are Bun 1.5.0's.
import { describe, expect, test } from "bun:test";
import { type InstallResult, installPackages, runInstall } from "./play-packages";

const HEAD = "bun install v1.5.0 (9749a871a)\n\n";

async function lines(run: () => Promise<InstallResult>): Promise<string[]> {
  const said: string[] = [];
  await installPackages((l) => said.push(l), run);
  return said;
}

describe("play installs the lockfile's packages (#489)", () => {
  test("#489 nothing changed: no line", async () => {
    const output = `${HEAD}Checked 612 installs across 700 packages (no changes) [9.00ms]\n`;
    expect(await lines(async () => ({ code: 0, output }))).toEqual([]);
  });

  test("#489 packages changed: one line", async () => {
    const some = `${HEAD}+ zustand@5.1.0\n+ hono@5.0.0\n\n69 packages installed [273.00ms]\n`;
    expect(await lines(async () => ({ code: 0, output: some }))).toEqual([
      "packages updated (69 installed).",
    ]);
    const one = `${HEAD}+ zustand@5.1.0\n\n1 package installed [4.00ms]\n`;
    expect(await lines(async () => ({ code: 0, output: one }))).toEqual([
      "packages updated (1 installed).",
    ]);
  });

  test("#489 offline, a hang or no bun at all: a warning with the reason, and it returns", async () => {
    const offline = `${HEAD}error: DNSResolveFailed downloading tarball zustand@5.0.2\n`;
    const cases: [() => Promise<InstallResult>, string][] = [
      [async () => ({ code: 1, output: offline }), "DNSResolveFailed downloading tarball"],
      [async () => ({ code: 7, output: "" }), "exit code 7"],
      [async () => ({ code: null, output: "" }), "no answer from the network"],
      [() => Promise.reject(new Error("ENOENT: bun")), "ENOENT: bun"],
    ];
    for (const [run, why] of cases) {
      const said = await lines(run);
      expect(said).toHaveLength(1);
      expect(said[0]).toStartWith("WARNING: ");
      expect(said[0]).toContain(why);
      // Stopped half-way: some packages new, others old.
      expect(said[0]?.includes("may be half updated")).toBe(why === "no answer from the network");
      expect(said[0]).toContain("Going on with the ones that are here");
    }
  });

  test("#489 the runner returns code and both outputs, and stops a command that never ends", async () => {
    const js = (code: string) => [process.execPath, "-e", code];
    const r = await runInstall(js("console.log('out'); console.error('err'); process.exit(3)"));
    expect(r.code).toBe(3);
    expect(r.output).toContain("out");
    expect(r.output).toContain("err");
    const started = performance.now();
    expect(await runInstall(js("await Bun.sleep(30_000)"), 200)).toEqual({
      code: null,
      output: "",
    });
    expect(performance.now() - started).toBeLessThan(5_000);
  });
});
