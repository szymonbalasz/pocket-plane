// e2e-bundle: creature-tags
// FR-ENT-45: the Creatures window's tag tabs. Players = Mira, her Owlbear pet and the
// Player-tagged Spiritual Weapon; Named / Generic by tag; Monsters = the untagged Elite Goblin
// Warrior + imported monsters; search finds a creature by its tag.
import { expect, test } from "@playwright/test";
import { e2eEnv, loginDm, rolePage } from "./support/env";
import { openWindow } from "./support/shell";

test("FR-ENT-45 Creatures window tag tabs and tag search", async ({ browser }, info) => {
  const { secret } = e2eEnv();
  const dm = await rolePage(browser);
  await loginDm(dm, secret);
  await expect(dm.getByTestId("sync-connection-status")).toHaveAttribute("data-state", "live");
  const win = await openWindow(dm, "ent.creatures");
  const list = win.getByTestId("ent-list");
  const names = list.getByTestId("ent-list-row-name");
  const shot = async (name: string) =>
    win.screenshot({ path: info.outputPath(`creature-tags-${name}.png`) });

  await win.getByTestId("ent-list-tab-player").click();
  await expect(names).toHaveText(["Mira", "Owlbear", "Spiritual Weapon"]);
  await shot("players");

  await win.getByTestId("ent-list-tab-named-npc").click();
  await expect(names).toHaveText(["Grek the Cult Leader"]);
  await expect(list.getByTestId("ent-list-row-tags")).toHaveText("Named NPC, Cult");
  await shot("named");

  await win.getByTestId("ent-list-tab-generic-npc").click();
  await expect(names).toHaveText(["Town Guard"]);

  await win.getByTestId("ent-list-tab-monster").click();
  await expect(names.first()).toBeVisible();
  await expect(names).toContainText(["Elite Goblin Warrior"]);
  await expect(names).not.toContainText(["Town Guard"]);
  await shot("monsters");

  await win.getByTestId("ent-list-tab-all").click();
  await win.getByTestId("ent-list-search").fill("cult");
  await expect(names.first()).toHaveText("Grek the Cult Leader");
});
