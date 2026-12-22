// e2e-bundle: area-spells
// Area spells against monsters (AREA §13), DM + player-1 (Mira) on "Warren Raid": her unkept
// Fireball sphere → Targets in area → Roll saves → presets as rolled → Apply → HP → Undo → the
// saves still there; then 20 rows at 1280×720: Apply and the buttons in view, no player's token
// covered. Rules and edge cases: bun test.
import { expect, type Locator, type Page, test } from "@playwright/test";
import { footprintsOf, overlaps } from "./support/canvas";
import { e2eEnv, loginDm, rolePage } from "./support/env";
import { rollNow } from "./support/rolls";
import { openWindow } from "./support/shell";
import { dmIntent } from "./support/text-fit";

async function box(l: Locator) {
  const b = await l.boundingBox();
  if (!b) throw new Error("no box");
  return { x: b.x, y: b.y, w: b.width, h: b.height };
}

const live = (page: Page) =>
  expect(page.getByTestId("sync-connection-status")).toHaveAttribute("data-state", "live");

/** Mira's player, on the sheet's Actions tab. */
async function miraSheet(player: Page): Promise<Locator> {
  const sheet = await openWindow(player, "char.sheet");
  await sheet.locator('[data-testid="charx-tab"][data-value="actions"]').click();
  return sheet;
}

/** The Damage button of Mira's spell `name`, rolled at once. */
const rollSpell = (sheet: Locator, name: string) =>
  rollNow(
    sheet
      .getByTestId("charx-spell")
      .filter({ hasText: name })
      .getByRole("button", { name: /damage/i })
      .first(),
  );

test("FR-AREA-05 / -16 sec. 7 20 rows at 1280×720: one line each, the list scrolls, buttons and Apply in view, no player's token covered; a 21st turns both off", async ({
  browser,
}) => {
  const { secret, link, recordId } = e2eEnv();
  const encounterId = recordId("area-combat", "encounter");
  const dm = await rolePage(browser);
  await dm.setViewportSize({ width: 1280, height: 720 });
  await loginDm(dm, secret);
  await live(dm);
  await expect(dm.getByTestId("map-canvas")).toHaveAttribute("data-loading", "false");
  // The party beside the fight, so the map has a free spot of the popup's height.
  await dmIntent(dm, secret, "map.teleportToken", {
    tokenId: recordId("area-hall", "token", 0),
    col: 12,
    row: 10,
  });
  await dmIntent(dm, secret, "cbtx.addCombatants", {
    encounterId,
    items: [{ definitionId: recordId("enemy-1", "imported-entity"), quantity: 11 }],
  });
  const player = await rolePage(browser);
  await player.goto(link("Player 1"));
  await live(player);
  const sheet = await miraSheet(player);

  const init = await openWindow(dm, "cbt.initiative");
  await rollSpell(sheet, "Fireball");
  await init.getByTestId("cbt-init-card").last().click();
  const popup = dm.getByTestId("cbt-popup");
  await expect(popup.getByTestId("area-save-dc")).toHaveText(/DC 15 DEX/);
  await dm.screenshot({ path: test.info().outputPath("open.png") });
  const at = await box(popup);

  const rows = popup.getByTestId("cbt-popup-target-row");
  const goblins = dm
    .getByTestId("cbt-popup-target-option")
    .filter({ hasText: /Goblin|Quasit|Cloaked/ });
  for (let n = 1; n <= 20; n++) {
    await popup.getByTestId("cbt-popup-target-add").click();
    await goblins.first().click();
    await expect(rows).toHaveCount(n);
  }
  await expect(popup.getByTestId("area-roll-saves")).toHaveText("Roll saves (20)");
  await popup.getByTestId("area-roll-saves").click();
  await expect(popup.getByTestId("area-roll-saves")).toHaveText("Saves rolled");
  await expect(popup.locator('[data-testid="area-save-result"][data-value="none"]')).toHaveCount(0);

  // Placed at its full height when it opened: it grew in place, and covers neither player's token.
  const full = await box(popup);
  expect([full.x, full.y]).toEqual([at.x, at.y]);
  expect(full.y + full.h).toBeLessThanOrEqual(720);
  const pcs = await footprintsOf(dm, ["Mira", "Thorn"]);
  expect(pcs.map((p) => p.label).sort()).toEqual(["Mira", "Thorn"]);
  expect(pcs.filter((p) => overlaps(full, p)).map((p) => p.label)).toEqual([]);
  // The list scrolls; the save line, Roll saves and Apply are on screen.
  const list = popup.locator('[data-slot="card-targets"]');
  expect((await box(list)).h).toBeLessThanOrEqual(288);
  for (const id of ["area-on-success", "area-roll-saves", "cbt-popup-apply"]) {
    await expect(popup.getByTestId(id)).toBeInViewport({ ratio: 1 });
  }
  // A row's controls stay on one line and leave its name room.
  const lines = await rows.evaluateAll((els) =>
    els.map((e) => {
      const line = e.firstElementChild as HTMLElement;
      const name = e.querySelector("[data-target-name]") as HTMLElement;
      return {
        text: name.textContent,
        over: line.scrollWidth - line.clientWidth,
        name: name.clientWidth,
        cut: name.scrollWidth > name.clientWidth,
      };
    }),
  );
  expect(lines.filter((l) => l.over > 0 || (l.cut && l.name < 60))).toEqual([]);
  await dm.screenshot({ path: test.info().outputPath("full.png") });

  // FR-AREA-05: the 21st.
  await popup.getByTestId("cbt-popup-target-add").click();
  await goblins.first().click();
  await expect(rows).toHaveCount(21);
  await expect(popup.getByTestId("cbt-popup-max-targets")).toHaveText("Max 20 targets");
  await expect(popup.getByTestId("area-roll-saves")).toBeDisabled();
  await expect(popup.getByTestId("cbt-popup-apply")).toBeDisabled();
  await player.context().close();
  await dm.context().close();
});
