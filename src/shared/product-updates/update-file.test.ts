import { expect, test } from "bun:test";
import {
  ProductUpdatesPayload,
  SHOW_MAX,
  SHOW_PAYLOAD_BYTES_MAX,
  UPDATE_BYTES_MAX,
  UPDATE_TEXT_MAX,
  UPDATE_TITLE_MAX,
} from "./schemas";
import { notPlain, parseUpdateFile } from "./update-file";

const good = {
  title: "Blind rolls",
  text: "The DM can ask for a roll whose result only they see.",
  kind: "new",
  audience: "all",
};
const parse = (over: Record<string, unknown> = {}, name = "2026-12-19-blind-rolls.json") =>
  parseUpdateFile(name, JSON.stringify({ ...good, ...over }));
const reason = (over: Record<string, unknown>, name?: string) => {
  const r = parse(over, name);
  return r.ok ? null : r.reason;
};

test("FR-UPD-01 the file name is the id: a real date and a kebab-case slug, at most 60 characters", () => {
  const r = parse();
  expect(r).toEqual({ ok: true, update: { id: "2026-12-19-blind-rolls", ...good } } as never);
  const slug = "x".repeat(60 - "2026-12-19-".length);
  expect(reason({}, `2026-12-19-${slug}.json`)).toBeNull();
  expect(reason({}, `2026-12-19-${slug}x.json`)).toContain("over 60 characters");
  expect(reason({}, "2026-02-30-blind-rolls.json")).toContain("doesn't exist");
  expect(reason({}, "2026-13-01-blind-rolls.json")).toContain("doesn't exist");
  for (const name of [
    "blind-rolls.json",
    "2026-12-19.json",
    "2026-12-19-Blind.json",
    "2026-12-19-blind_rolls.json",
    "2026-12-19-blind--rolls.json",
    "2026-12-19-blind-rolls-.json",
    "26-12-19-blind-rolls.json",
  ])
    expect(reason({}, name)).toContain("<yyyy-mm-dd>-<slug>");
  expect(reason({}, "2026-12-19-blind-rolls.md")).toBe("not a .json file");
});

test("FR-UPD-02 rules: four fields and nothing else, lengths, one line, trimmed, no full stop in the title", () => {
  expect(parseUpdateFile("2026-12-19-a.json", "{")).toEqual({
    ok: false,
    reason: "not valid JSON",
  });
  expect(parseUpdateFile("2026-12-19-a.json", "[]").ok).toBe(false);
  expect(reason({ link: "x" })).toContain("link");
  expect(reason({ kind: "fixed" })).toContain("kind");
  expect(reason({ audience: "players" })).toContain("audience");
  expect(reason({ title: undefined })).toBe("title is missing");
  expect(reason({ title: "" })).toContain("empty");
  expect(reason({ title: "a".repeat(UPDATE_TITLE_MAX) })).toBeNull();
  expect(reason({ title: "a".repeat(UPDATE_TITLE_MAX + 1) })).toContain("over 60");
  expect(reason({ title: "Blind rolls." })).toContain("full stop");
  expect(reason({ text: "a".repeat(UPDATE_TEXT_MAX) })).toBeNull();
  expect(reason({ text: "a".repeat(UPDATE_TEXT_MAX + 1) })).toContain("over 160");
  for (const text of [" One.", "One. ", "One.\nTwo.", "One.\tTwo."])
    expect(reason({ text })).toContain("one line");
  expect(reason({ text: "One. Two! Three?" })).toContain("two sentences");
  expect(reason({ text: "Bring food, drink, etc. for the road. Then rest." })).toBeNull();
});

test("FR-UPD-02 rules: 260 bytes as stored pass, 261 don't, and 20 such updates fit one Show", () => {
  // "é" is 2 bytes, a quote is stored as 2 (escaped).
  const title = "é".repeat(50);
  const text = '"'.repeat(80);
  expect(reason({ title, text })).toBeNull();
  expect(reason({ title, text: `${text}a` })).toContain(`over ${UPDATE_BYTES_MAX} bytes`);
  const payload = {
    updates: Array.from({ length: SHOW_MAX }, () => ({ title, text, kind: "changed" })),
  };
  expect(ProductUpdatesPayload.safeParse(payload).success).toBe(true);
  expect(new TextEncoder().encode(JSON.stringify(payload)).length).toBeLessThanOrEqual(
    SHOW_PAYLOAD_BYTES_MAX,
  );
});

test("FR-UPD-03 rules: each refused pattern, in the title and in the text", () => {
  const refused = [
    "See FR-CBT-12",
    "As in ADR-0016",
    "Fixes BL-7",
    "Answers OQ-UPD-01",
    "Decided in #489",
    "Press `R`",
    "The dm_hidden switch",
    "A {name} field",
    "Maps < 10",
    "Maps > 10",
    "C:\\maps",
    "Calls roll()",
    "Run it with --play",
    "camp.setFeature",
    "Start play.ts",
    "The seenBy list",
    "An API for maps",
    "CI is faster",
    "One DB each",
    "MCP tools",
    "A REST call",
    "Fewer WS messages",
    "A new endpoint",
    "Two fixtures",
    "The intent",
    "Smaller payload",
    "A refactor",
    "Schema changes",
    "First slice",
    "A snapshot",
    "WebSocket fixes",
  ];
  for (const s of refused) {
    expect([s, notPlain(s)]).not.toEqual([s, null]);
    expect(reason({ title: s })).toStartWith("title has ");
    expect(reason({ text: s })).toStartWith("text has ");
  }
});

test("FR-UPD-03 rules: plain words pass", () => {
  for (const s of [
    "D&D and 5e",
    "Take a long rest",
    "The rest of the party",
    "Works on macOS, iPad and iPhone",
    "Two iPads at the table",
    "Griffon's Saddlebag",
    "A DC-15 save (or worse)",
    "Rolls 2d6 + 3, e.g. for traps, at 7 a.m. too",
    "A well-made, 3.5-inch map",
    "Intentional damage",
    "McDuff's token",
  ])
    expect([s, notPlain(s)]).toEqual([s, null]);
});
