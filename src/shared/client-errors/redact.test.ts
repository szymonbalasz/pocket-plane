import { describe, expect, test } from "bun:test";
import { redact } from "./redact";

const TOKEN = "aB3_xY-9kLmNoPqRsTuVwX";

describe("log redaction (#489)", () => {
  test("#489 link tokens, auth headers and named secrets are hidden", () => {
    expect(TOKEN).toHaveLength(22);
    const text = [
      `GET /api/join/${TOKEN} failed`,
      `at render (https://x.trycloudflare.com/p/${TOKEN}:10:5)`,
      `%2Fp%2F${TOKEN}`,
      `GET https%3A%2F%2Fx.example%2Fassets%2F${TOKEN}%2Fdisplay`,
      `Authorization: Player ${TOKEN}`,
      `Bearer correct-horse-battery`,
      `params: ${TOKEN},1`,
      "secret correct-horse-battery!",
    ].join("\n");
    const out = redact(text, ["correct-horse-battery", null, ""]);
    expect(out).not.toContain(TOKEN);
    expect(out).not.toContain("correct-horse");
    expect(out).toContain("GET /api/join/[hidden] failed");
    expect(out).toContain("/p/[hidden]:10:5)");
    expect(out).toContain("Player [hidden]");
  });

  test("#489 the character before a hidden token stays, and tokens side by side all go", () => {
    for (const before of ["", " ", "/", "(", '"', "=", ",", "\n", "%2F", "%3d"]) {
      expect(redact(`${before}${TOKEN}`)).toBe(`${before}[hidden]`);
    }
    expect(redact(`${TOKEN},${TOKEN} ${TOKEN}`)).toBe("[hidden],[hidden] [hidden]");
  });

  test("#489 ordinary log text stays readable", () => {
    for (const line of [
      "2026-12-22T19:30:00.000Z INFO listening on http://127.0.0.1:4090 (API, WS, client)",
      "at x (src/server/features/character-sheet/character-sheet-routes.ts:12:3)",
      "at Map (http://127.0.0.1:4090/assets/MapCanvas-B1x2c3D4.js:1:2)",
      "at Xo (http://127.0.0.1:4090/assets/canvas-layers-C2GlezrR.js:1:102372)",
      "asset files missing for hash 0f343b0931126a20f133d67c2b018a3b0f343b0931126a20f133d67c2b018a3b",
      "Player Anna: the map stopped",
    ]) {
      expect(redact(line)).toBe(line);
    }
  });
});
