import { expect, test } from "bun:test";
import { UPDATE_NOTE, updateNote } from "./update-note";

test("FR-UPD-21 reminder: app code changed and no update added", () => {
  const update = "updates/2026-12-20-encounter-folders.json";
  for (const f of ["src/client/dm/main.tsx", "src/server/app.ts", "src/shared/traps/trap.ts"]) {
    expect(updateNote([f], [])).toBe(UPDATE_NOTE);
    expect(updateNote([f, update], [update])).toBeNull();
  }
  // Correcting an older update isn't adding one.
  expect(updateNote(["src/server/app.ts", update], [])).toBe(UPDATE_NOTE);
  // Nothing people can notice: tests, scripts, docs, the assistant's tools.
  expect(
    updateNote(
      ["src/server/app.test.ts", "src/shared/x.bench.ts", "scripts/check.ts", "src/mcp/server.ts"],
      [],
    ),
  ).toBeNull();
  expect(updateNote([], [])).toBeNull();
});
