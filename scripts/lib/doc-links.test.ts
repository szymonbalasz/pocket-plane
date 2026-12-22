import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  anchorsOf,
  brokenLinks,
  DOC_FILE,
  headingSlug,
  indexProblems,
  linksOf,
  repoFiles,
} from "./doc-links";

const ROOT = path.join(import.meta.dir, "../..");
const known = repoFiles();

test("docs: every relative link and anchor in docs/, AGENTS.md and README.md leads somewhere", () => {
  const files = known.filter((f) => DOC_FILE.test(f));
  expect(files).toContain("AGENTS.md");
  expect(files.length).toBeGreaterThan(200);
  const broken = brokenLinks(ROOT, files, known);
  expect(broken.map((b) => `${b.file}:${b.line} ${b.target}: ${b.why}`)).toEqual([]);
});

test.each(["docs/protocol", "docs/data-model"])(
  "docs: the section index of %s has one right row per section",
  (dir) => {
    const files = known.filter((f) => path.posix.dirname(f) === dir && f.endsWith(".md"));
    const texts = files.map(
      (f) => [path.posix.basename(f), readFileSync(path.join(ROOT, f), "utf8")] as const,
    );
    expect(files.length).toBeGreaterThan(20);
    expect(indexProblems(new Map(texts))).toEqual([]);
  },
);

test("doc links: anchors as GitHub makes them; code and fences don't count", () => {
  expect(headingSlug("9.4.1 The test loop: targeted locally, everything in CI")).toBe(
    "941-the-test-loop-targeted-locally-everything-in-ci",
  );
  expect(headingSlug("42. Freeform fog + darkness (V1)")).toBe("42-freeform-fog--darkness-v1");
  expect(headingSlug("`stats.query`, [From](x.md) on heals — ×2")).toBe(
    "statsquery-from-on-heals--2",
  );
  const text = '# A\n## B\n## B\n```sh\n# not a heading\n```\n<a id="own"></a>\n';
  expect([...anchorsOf(text)]).toEqual(["a", "b", "b-1", "own"]);
  const links =
    "[a](x.md#y) `[b](no.md)` [c](https://x.y) ![d](d.png)\n~~~\n[e](no.md)\n~~~\n[f]: f.md";
  expect(linksOf("t.md", links).map((l) => [l.line, l.target])).toEqual([
    [1, "x.md#y"],
    [1, "d.png"],
    [5, "f.md"],
  ]);
});

test("doc links: a missing file, an ignored file and a missing heading are named", () => {
  const root = mkdtempSync(path.join(tmpdir(), "pp-doc-links-"));
  mkdirSync(path.join(root, "docs/sub"), { recursive: true });
  const text =
    "# T\n[1](sub/b.md#b) [2](sub/) [3](#t) [4](../.verify/r.md) [5](no.md) [6](sub/b.md#x)";
  writeFileSync(path.join(root, "docs/a.md"), `${text} [7](local.md)\n`);
  writeFileSync(path.join(root, "docs/sub/b.md"), "# B\n");
  writeFileSync(path.join(root, "docs/local.md"), "on disk, but git ignores it\n");
  const broken = brokenLinks(root, ["docs/a.md"], ["docs/a.md", "docs/sub/b.md"]);
  expect(broken.map((b) => [b.line, b.target, b.why])).toEqual([
    [2, "no.md", "no such file"],
    [2, "sub/b.md#x", "no such heading"],
    [2, "local.md", "no such file"],
  ]);
});

test("doc index: a missing row, a wrong file, a number used twice, a row without a section", () => {
  const row = (n: string, title: string, file: string) =>
    `| ${n} | ${title} | [${file}](${file}) |`;
  const readme = ["| § | Section | File |", "|---|---|---|"];
  const good = new Map([
    [
      "README.md",
      [...readme, row("1", "One", "001-a.md"), row("—", "Loose", "001-a.md")].join("\n"),
    ],
    ["001-a.md", "# A\n## 1. One\n## Loose\n"],
  ]);
  expect(indexProblems(good)).toEqual([]);
  const bad = new Map([
    [
      "README.md",
      [...readme, row("1", "One", "002-b.md"), row("3", "Three", "001-a.md")].join("\n"),
    ],
    ["001-a.md", "# A\n## 1. One\n## 2. Two\n"],
    ["002-b.md", "# B\n## 2. Other two\n"],
  ]);
  expect(indexProblems(bad)).toEqual([
    "README.md: §1 is in 001-a.md, its row says 002-b.md",
    "README.md: §2 is in 001-a.md, its row says nothing",
    "§2 is in 001-a.md and in 002-b.md",
    "README.md: §2 is in 002-b.md, its row says nothing",
    "README.md: a row for §3, but no such section",
  ]);
});
