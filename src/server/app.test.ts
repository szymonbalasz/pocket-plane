import { describe, expect, test } from "bun:test";
import { createApp } from "./app";
import { createTestServices } from "./testing/services";

describe("route table", () => {
  test("FR-FIX-24 no HTTP route or WS intent for reset, load or the import pipeline", () => {
    const s = createTestServices();
    const app = createApp(s);
    const paths = app.routes.map((r) => `${r.method} ${r.path}`);
    expect(paths.length).toBeGreaterThan(0);
    // FR-FIX-24 as amended by OQ-CMP-17: `cmp.import` (a bundled source key, never data) is the
    // one routed import (FR-CMP-20).
    const routed = new Set(["POST /api/compendium/import"]);
    for (const p of paths.filter((x) => !routed.has(x))) {
      expect(p).not.toMatch(/fixture|reset|load|import/i);
    }
    // Name segments only: "mod.putPreset" is not a reset intent.
    expect([...s.intents].filter((n) => /(^|\.)(import|fixture|reset|load)/i.test(n))).toEqual([]);
    expect(s.commands.has("import.batch")).toBe(true);
  });

  test("REST routes per CAMP §9 (OQ-CAMP-15 proposed paths)", () => {
    const app = createApp(createTestServices());
    const paths = new Set(app.routes.map((r) => `${r.method} ${r.path}`));
    for (const p of [
      "POST /api/dm/login",
      "GET /api/campaigns",
      "POST /api/campaigns",
      "PATCH /api/campaigns/:id",
      "POST /api/campaigns/:id/activate",
      "PUT /api/campaigns/:id/reference-dir",
      "GET /api/players",
      "POST /api/players",
      "PATCH /api/players/:id",
      "GET /api/join/:token",
    ]) {
      expect(paths.has(p)).toBe(true);
    }
  });
});
