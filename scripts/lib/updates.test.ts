// Every product update in `updates/` (product-updates FR-UPD-04). It sits here, not in
// `src/shared/`: tests there may not read files.
import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { parseUpdateFile } from "@shared/product-updates/update-file";

const DIR = path.resolve(import.meta.dir, "../../updates");

/** "name: reason" per bad file, a title used twice included. */
function problems(files: { name: string; content: string }[]): string[] {
  const out: string[] = [];
  const titles = new Map<string, string>();
  for (const { name, content } of files) {
    const r = parseUpdateFile(name, content);
    if (!r.ok) {
      out.push(`${name}: ${r.reason}`);
      continue;
    }
    const key = r.update.title.toLowerCase();
    const first = titles.get(key);
    if (first) out.push(`${name}: same title as ${first}`);
    else titles.set(key, name);
  }
  return out;
}

test("FR-UPD-04 every file in updates/ follows the rules, and no two share a title", () => {
  const files = readdirSync(DIR)
    .filter((name) => !name.startsWith("."))
    .sort()
    .map((name) => ({ name, content: readFileSync(path.join(DIR, name), "utf8") }));
  expect(files.length).toBeGreaterThan(0);
  expect(problems(files)).toEqual([]);
});

test("FR-UPD-04 a bad file is named with its reason, a second title too", () => {
  const content = JSON.stringify({ title: "Traps", text: "A trap.", kind: "new", audience: "dm" });
  expect(
    problems([
      { name: "2026-12-18-traps.json", content },
      { name: "2026-12-19-traps.json", content: content.replace("Traps", "traps") },
      { name: "2026-02-30-maps.json", content },
      { name: "notes.txt", content },
    ]),
  ).toEqual([
    "2026-12-19-traps.json: same title as 2026-12-18-traps.json",
    "2026-02-30-maps.json: the name's date doesn't exist",
    "notes.txt: not a .json file",
  ]);
});
