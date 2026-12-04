// e2e-bundle: base
// Campaign reference folder (FR-CAMP-53–55): the DM opens Campaign options, saves a folder the
// server can see (this checkout, quoted as Windows "Copy as path" does) → Found; a path that isn't
// there → saved, Not found; Clear → none. A relative path is refused inline. The REST rules and
// the no-player leak rule: bun test (reference.test.ts).
import { expect, test } from "@playwright/test";
import { e2eEnv, loginDm, rolePage } from "./support/env";
import { openWindow } from "./support/shell";

test("FR-CAMP-53 FR-CAMP-54 FR-CAMP-55 Reference folder: save found, save missing, clear, relative refused", async ({
  browser,
}) => {
  const { secret } = e2eEnv();
  const dm = await rolePage(browser);
  await dm.setViewportSize({ width: 1600, height: 900 });
  await loginDm(dm, secret);
  await expect(dm.getByTestId("sync-connection-status")).toHaveAttribute("data-state", "live");

  const panel = await openWindow(dm, "camp.players");
  await panel.getByTestId("camp-options-open").click();
  const section = dm.getByTestId("camp-options").getByTestId("camp-reference");
  const input = section.getByTestId("camp-reference-input");
  const status = section.getByTestId("camp-reference-status");
  await expect(status).toHaveAttribute("data-state", "none");

  // The server runs from this checkout, so it is a folder the server can see.
  const here = process.cwd();
  await input.fill(`"${here}"`);
  await section.getByTestId("camp-reference-save").click();
  await expect(status).toHaveAttribute("data-state", "found");
  await expect(input).toHaveValue(here);

  const gone = `${here}${here.includes("\\") ? "\\" : "/"}no-such-reference-folder`;
  await input.fill(gone);
  await section.getByTestId("camp-reference-save").click();
  await expect(status).toHaveAttribute("data-state", "missing");
  await expect(status).toContainText("Not found");

  await input.fill("quests");
  await section.getByTestId("camp-reference-save").click();
  await expect(section.getByTestId("camp-reference-error")).toContainText("Use a full path");
  await expect(status).toHaveAttribute("data-state", "missing");

  await section.getByTestId("camp-reference-clear").click();
  await expect(status).toHaveAttribute("data-state", "none");
  await expect(input).toHaveValue("");
  await expect(section.getByTestId("camp-reference-clear")).toHaveCount(0);
});
