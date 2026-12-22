// Relative links and anchors in the repo's Markdown (docs/, AGENTS.md, README.md). Used by
// `doc-links.test.ts`: a link to a missing file or heading fails there.
import { readFileSync } from "node:fs";
import path from "node:path";
import { type Git, git } from "./affected";

/** The Markdown the link test covers. */
export const DOC_FILE = /^(docs\/.*|AGENTS|CLAUDE|README)\.md$/;

export type DocLink = { file: string; line: number; target: string };
export type BrokenLink = DocLink & { why: "no such file" | "no such heading" };

/** The text with code blocks and code spans blanked, so their brackets and `#` lines don't count. */
function prose(text: string): string[] {
  let fence: string | null = null;
  return text.split("\n").map((line) => {
    const mark = /^\s*(?:>\s*)*(`{3,}|~{3,})/.exec(line)?.[1];
    if (fence !== null) {
      if (mark?.startsWith(fence)) fence = null;
      return "";
    }
    if (mark) {
      fence = mark;
      return "";
    }
    return line;
  });
}

const blankCode = (line: string) =>
  line.replace(/(`+)(?!`).*?(?<!`)\1(?!`)/g, (s) => " ".repeat(s.length));

/** GitHub's heading anchor, before the `-1`, `-2` it adds to repeats. */
export function headingSlug(heading: string): string {
  return heading
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\p{Pc}\- ]/gu, "")
    .replace(/ /g, "-");
}

/** Every anchor a Markdown text offers: its headings and any `<a id="…">`. */
export function anchorsOf(text: string): Set<string> {
  const anchors = new Set<string>();
  const seen = new Map<string, number>();
  for (const line of prose(text)) {
    for (const m of blankCode(line).matchAll(/<a\s+(?:id|name)="([^"]+)"/g))
      if (m[1]) anchors.add(m[1]);
    const heading = /^\s{0,3}#{1,6}\s+(.*?)(?:\s+#+)?\s*$/.exec(line)?.[1];
    if (heading === undefined) continue;
    const slug = headingSlug(heading);
    let n = seen.get(slug) ?? 0;
    let anchor = n === 0 ? slug : `${slug}-${n}`;
    while (anchors.has(anchor)) anchor = `${slug}-${++n}`;
    seen.set(slug, n + 1);
    anchors.add(anchor);
  }
  return anchors;
}

/** Relative links of a Markdown text: `[text](target)`, images and `[ref]: target` lines. */
export function linksOf(file: string, text: string): DocLink[] {
  const links: DocLink[] = [];
  prose(text).forEach((raw, i) => {
    const line = blankCode(raw);
    const targets = [
      ...[...line.matchAll(/\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g)].map((m) => m[1]),
      /^\s{0,3}\[[^\]]+\]:\s+<?([^\s>]+)>?/.exec(line)?.[1],
    ];
    for (const target of targets)
      if (target && !/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(target))
        links.push({ file, line: i + 1, target });
  });
  return links;
}

/** Every file git knows or would add, posix paths: an ignored local file is no link target. */
export function repoFiles(run: Git = git): string[] {
  const out = run(["ls-files", "--cached", "--others", "--exclude-standard"]);
  return [...new Set(out.split("\n").filter(Boolean))];
}

/**
 * The links in `files` that lead to no file or no heading. `known` = every file a link may lead to
 * (their folders too). Links into `.verify/` are left out: that evidence is local by design.
 */
export function brokenLinks(root: string, files: string[], known: string[]): BrokenLink[] {
  const targets = new Set(known);
  for (const f of known)
    for (let d = path.posix.dirname(f); d !== "."; d = path.posix.dirname(d)) targets.add(d);
  const anchors = new Map<string, Set<string>>();
  const broken: BrokenLink[] = [];
  for (const file of files) {
    for (const link of linksOf(file, readFileSync(path.join(root, file), "utf8"))) {
      const [to = "", hash] = link.target.split("#", 2);
      const target = to
        ? path.posix.join(path.posix.dirname(file), decodeURIComponent(to)).replace(/\/$/, "")
        : file;
      if (target.startsWith(".verify/")) continue;
      if (!targets.has(target)) {
        broken.push({ ...link, why: "no such file" });
        continue;
      }
      if (!hash || !target.endsWith(".md")) continue;
      let offered = anchors.get(target);
      if (!offered) {
        offered = anchorsOf(readFileSync(path.join(root, target), "utf8"));
        anchors.set(target, offered);
      }
      if (!offered.has(decodeURIComponent(hash))) broken.push({ ...link, why: "no such heading" });
    }
  }
  return broken;
}

/**
 * The section index of a split doc (`docs/protocol`, `docs/data-model`): what its README's table
 * and its files disagree on. `files` = file name → text, README included.
 */
export function indexProblems(files: Map<string, string>): string[] {
  const problems: string[] = [];
  const rows = new Map<string, string>();
  for (const m of (files.get("README.md") ?? "").matchAll(
    /^\| (\d+|—) \| (.*) \| \[[^\]]*\]\(([^)]+)\) \|$/gm,
  )) {
    const key = m[1] === "—" ? (m[2] ?? "") : (m[1] ?? "");
    if (rows.has(key)) problems.push(`README.md: two rows for §${key}`);
    rows.set(key, m[3] ?? "");
  }
  const seen = new Map<string, string>();
  for (const [file, text] of files) {
    if (file === "README.md") continue;
    for (const line of prose(text)) {
      const heading = /^## (?:(\d+)\. )?(.*)$/.exec(line);
      if (!heading) continue;
      const key = heading[1] ?? heading[2] ?? "";
      if (seen.has(key)) problems.push(`§${key} is in ${seen.get(key)} and in ${file}`);
      seen.set(key, file);
      if (rows.get(key) !== file)
        problems.push(
          `README.md: §${key} is in ${file}, its row says ${rows.get(key) ?? "nothing"}`,
        );
    }
  }
  for (const key of rows.keys())
    if (!seen.has(key)) problems.push(`README.md: a row for §${key}, but no such section`);
  return problems;
}
