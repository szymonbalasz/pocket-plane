// e2e-bundle: traps
// Traps (TRAP §13 E2E): DM A, player-1 B (Mira), player-2 C (Brakka). A sees the trap badge and
// the card's trap row; "Fire jet" shown to B: the pin and title, no trap row, no `trap` on the
// wire. A springs "Pressure plate" (composer filled, Mira and Brakka ticked) → Send; B rolls, C
// declines → the card closes with the Apply panel preset (Mira by her result, Brakka Full +
// prone); A rolls the damage (DM only) → Apply → HP on both sheets, Brakka prone on A's and C's
// canvas, "Applied hh:mm"; no outcome or trap ever reached a player.
import { expect, type Page, test } from "@playwright/test";
import { e2eEnv, loginDm, rolePage } from "./support/env";
import { onPin, pinNamed } from "./support/pins";
import { pickSheet } from "./support/sheet";
import { openWindow, shellWindow } from "./support/shell";

const live = (page: Page) =>
  expect(page.getByTestId("sync-connection-status")).toHaveAttribute("data-state", "live");

/** Konva nodes named `name` with id `id` (visible ones), with a few attrs. */
const nodes = (page: Page, name: string, id: string) =>
  page.evaluate(
    ([name, id]) => {
      type KNode = { id(): string; getAttr(a: string): unknown; isVisible(): boolean };
      type KStage = { find(s: string): KNode[] };
      const K = (window as unknown as { Konva?: { stages: KStage[] } }).Konva;
      return (K?.stages ?? [])
        .flatMap((s) => s.find(`.${name}`))
        .filter((n) => n.id() === id && n.isVisible())
        .map((n) => ({ value: n.getAttr("value") }));
    },
    [name, id] as const,
  );

/** A sheet's current HP (the first number of "38 / 44"). */
async function hpOf(page: Page): Promise<number> {
  const sheet = await openWindow(page, "char.sheet");
  const text = (await sheet.getByTestId("char-sheet-hp").first().textContent()) ?? "";
  const hp = Number(/(\d+)/.exec(text)?.[1]);
  await sheet.getByTestId("ui-window-close").click();
  return hp;
}

test("FR-TRAP-02 FR-TRAP-04 FR-TRAP-05 FR-TRAP-06 FR-TRAP-08 FR-TRAP-14 FR-TRAP-15 Spring trap → Send → roll / decline → Apply → HP and prone on both clients; players never see a trap", async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const { secret, link, recordId } = e2eEnv();
  const plate = recordId("traps-notes", "map-note", 0);
  const jet = recordId("traps-notes", "map-note", 1);
  const mira = recordId("char-mira", "entity");
  const brakka = recordId("traps-brakka", "entity");

  const dm = await rolePage(browser);
  await dm.setViewportSize({ width: 1440, height: 900 });
  await loginDm(dm, secret);
  const frames: string[] = [];
  const p1 = await rolePage(browser);
  await p1.setViewportSize({ width: 1280, height: 800 });
  p1.on("websocket", (ws) => ws.on("framereceived", (f) => frames.push(String(f.payload))));
  await p1.goto(link("Player 1"));
  const p2 = await rolePage(browser);
  await p2.setViewportSize({ width: 1280, height: 800 });
  p2.on("websocket", (ws) => ws.on("framereceived", (f) => frames.push(String(f.payload))));
  await p2.goto(link("Player 2"));
  for (const page of [dm, p1, p2]) await live(page);

  // FR-TRAP-14: A's hidden trapped pins carry the badge; B sees neither note.
  await expect.poll(async () => (await pinNamed(dm, "Fire jet"))?.hidden).toBe(true);
  expect((await nodes(dm, "trap-pin-badge", plate)).length).toBe(1);
  expect((await nodes(dm, "trap-pin-badge", jet)).length).toBe(1);
  expect(await pinNamed(p1, "Fire jet")).toBeNull();

  // Walkthrough 1–2: A opens "Fire jet": the trap row; shows it → B gets the pin, no trap row.
  const jetAt = await onPin(dm, "Fire jet");
  await dm.mouse.click(jetAt.x, jetAt.y);
  const card = dm.getByTestId("mapn-card");
  await expect(card.getByTestId("trap-card-row")).toHaveText(
    "Trap: DEX save DC 13 · 3d6 fire, half",
  );
  // FR-TRAP-13: Edit → the form's Trap fold, open with the trap's fields; Cancel.
  await card.getByTestId("mapn-edit").click();
  const form = dm.getByTestId("mapn-form");
  await expect(form.getByTestId("trap-note-dc")).toHaveValue("13");
  await expect(form.getByTestId("trap-note-roll")).toHaveAttribute("data-value", "save:dex");
  await expect(form.getByTestId("trap-outcome-type")).toHaveAttribute("data-value", "fire");
  await form.screenshot({ path: test.info().outputPath("dm-note-form-trap.png") });
  await form.getByTestId("mapn-form-cancel").click();
  await dm.mouse.click(jetAt.x, jetAt.y);
  await card.getByTestId("mapn-visibility").click();
  await expect.poll(async () => (await pinNamed(p1, "Fire jet"))?.hidden).toBe(false);
  expect((await nodes(p1, "trap-pin-badge", jet)).length).toBe(0);
  const jetP1 = await onPin(p1, "Fire jet");
  await p1.mouse.click(jetP1.x, jetP1.y);
  const p1Card = p1.getByTestId("mapn-card");
  await expect(p1Card.getByTestId("mapn-card-title")).toHaveText("Fire jet");
  await expect(p1Card.getByTestId("trap-card-row")).toHaveCount(0);
  await p1.keyboard.press("Escape");
  await dm.keyboard.press("Escape");

  const miraHp = await hpOf(p1);
  const brakkaHp = await hpOf(p2);
  // B: physical dice on (dice log Options), so Mira's save is a known 15 + DEX 2 = 17: saved.
  const log = await openWindow(p1, "dice.log");
  const options = log.getByTestId("dice-roll-options");
  if ((await options.getAttribute("data-state")) !== "open") await options.click();
  await log.getByTestId("dice-roll-physical").click();
  await expect(log.getByTestId("dice-log-physical")).toBeVisible();
  await log.getByTestId("ui-window-close").click();

  // Walkthrough 3: right-click "Pressure plate" → Spring trap: the composer, filled.
  const plateAt = await onPin(dm, "Pressure plate");
  await dm.mouse.click(plateAt.x, plateAt.y, { button: "right" });
  await dm.getByTestId("trap-menu-spring").click();
  const requests = shellWindow(dm, "dicex.requests");
  await expect(requests).toBeVisible();
  await expect(requests.getByTestId("dicex-request-roll")).toHaveAttribute(
    "data-value",
    "save:dex",
  );
  await expect(requests.getByTestId("dicex-request-label")).toHaveValue("Pressure plate");
  await expect(requests.getByTestId("dicex-request-dc")).toHaveValue("15");
  for (const id of [mira, brakka]) {
    await expect(
      requests.locator(`[data-testid="dicex-request-target"][data-record-id="${id}"]`),
    ).toHaveAttribute("data-state", "on");
  }
  await expect(requests.getByTestId("trap-outcome-damage")).toHaveValue("2d10");
  await expect(requests.getByTestId("trap-outcome-condition")).toHaveAttribute(
    "data-value",
    "prone",
  );
  await requests.getByTestId("dicex-request-send").click();
  const reqCard = requests.locator('[data-testid="dicex-request-card"]').first();
  await expect(reqCard).toHaveAttribute("data-state", "open");
  await expect(reqCard.getByTestId("trap-request-outcome")).toHaveText(
    "On a fail: 2d10 piercing, half · prone",
  );

  // B, C: a normal DEX save prompt, DC shown; B rolls, C declines.
  const prompt1 = p1.locator('[data-testid="note-toast"] [data-testid="dicex-prompt"]');
  await expect(prompt1).toContainText("DM: Pressure plate · Mira · DC 15");
  await prompt1.getByTestId("dicex-prompt-roll").click();
  await p1.getByTestId("dice-manual-total").fill("15");
  await p1.getByTestId("dice-manual-submit").click();
  const prompt2 = p2.locator('[data-testid="note-toast"] [data-testid="dicex-prompt"]');
  await expect(prompt2).toContainText("DM: Pressure plate · Brakka · DC 15");
  await prompt2.getByTestId("dicex-prompt-decline").click();

  // Walkthrough 4: closed; Apply presets by result (FR-TRAP-06).
  await expect(reqCard).toHaveAttribute("data-state", "closed");
  const row = (id: string) => reqCard.locator(`[data-testid="trap-row"][data-record-id="${id}"]`);
  await expect(row(brakka)).toHaveAttribute("data-result", "declined");
  await expect(row(brakka)).toHaveAttribute("data-save", "full");
  await expect(row(brakka)).toHaveAttribute("data-condition", "true");
  await expect(row(mira)).toHaveAttribute("data-result", "saved");
  await expect(row(mira).getByTestId("trap-row-result")).toHaveText("17 ✓");
  await expect(row(mira)).toHaveAttribute("data-save", "half");
  await expect(row(mira)).toHaveAttribute("data-condition", "false");
  await expect(reqCard.getByTestId("trap-apply")).toBeDisabled();

  // Walkthrough 5: Roll the damage at once (Alt; the control stages on a click) → the total.
  await reqCard.getByTestId("trap-apply-roll").click({ modifiers: ["Alt"] });
  const damage = reqCard.getByTestId("trap-apply-damage");
  await expect(damage).toHaveValue(/^\d+$/, { timeout: 10_000 });
  const total = Number(await damage.inputValue());
  expect(total).toBeGreaterThanOrEqual(2);
  expect(total).toBeLessThanOrEqual(20);
  const miraTakes = Math.floor(total / 2);
  await expect(row(mira)).toHaveAttribute("data-amount", String(miraTakes));
  await expect(row(brakka)).toHaveAttribute("data-amount", String(total));
  await requests.screenshot({ path: test.info().outputPath("dm-apply-panel.png") });
  // The damage line is the DM's until Apply: no player got it yet (FR-TRAP-05, -09).
  expect(frames.join("\n")).not.toContain("Pressure plate damage");
  await reqCard.getByTestId("trap-apply").click();
  await expect(reqCard.getByTestId("trap-applied")).toContainText("Applied");
  await expect(reqCard.getByTestId("trap-apply-panel")).toHaveCount(0);
  await requests.screenshot({ path: test.info().outputPath("dm-requests-applied.png") });

  // HP on the players' sheets: Mira's half; Brakka's 5 temp HP first.
  const miraAfter = miraHp - miraTakes;
  const brakkaAfter = brakkaHp - Math.max(0, total - 5);
  await expect.poll(() => hpOf(p1)).toBe(miraAfter);
  await expect.poll(() => hpOf(p2)).toBe(brakkaAfter);
  // Prone on Brakka's sheet for C and A (out of combat: the sheet's effect chips).
  const proneOn = async (sheet: ReturnType<typeof shellWindow>) =>
    expect(sheet.locator('[data-testid="cbtx-sheet-effect"][data-value="prone"]')).toHaveCount(1);
  const p2Sheet = await openWindow(p2, "char.sheet");
  await proneOn(p2Sheet);
  const dmSheet = await openWindow(dm, "char.sheet");
  await pickSheet(dmSheet, brakka);
  await proneOn(dmSheet);
  const dmHp = dmSheet.getByTestId("char-sheet-hp").first();
  await expect(dmHp).toContainText(String(brakkaAfter));
  // Mira saved: her HP, no prone.
  await pickSheet(dmSheet, mira);
  await expect(dmHp).toContainText(String(miraAfter));
  await expect(
    dmSheet.locator('[data-testid="cbtx-sheet-effect"][data-value="prone"]'),
  ).toHaveCount(0);
  await dmSheet.getByTestId("ui-window-close").click();
  await p2Sheet.getByTestId("ui-window-close").click();

  // Walkthrough 7: spring "Fire jet" from its card on Mira only; she declines → Full, and her
  // Fire Ward presets Defense Half (Fire Ward). The open composer refills.
  const jetAgain = await onPin(dm, "Fire jet");
  await dm.mouse.click(jetAgain.x, jetAgain.y);
  await dm.getByTestId("mapn-card").getByTestId("trap-spring").click();
  await expect(requests.getByTestId("dicex-request-label")).toHaveValue("Fire jet");
  await expect(requests.getByTestId("trap-outcome-type")).toHaveAttribute("data-value", "fire");
  await requests
    .locator(`[data-testid="dicex-request-target"][data-record-id="${brakka}"]`)
    .click();
  await dm.keyboard.press("Escape");
  await requests.getByTestId("dicex-request-send").click();
  const jetPrompt = p1
    .locator('[data-testid="note-toast"] [data-testid="dicex-prompt"]')
    .filter({ hasText: "Fire jet" });
  await jetPrompt.getByTestId("dicex-prompt-decline").click();
  const jetCard = requests
    .locator('[data-testid="dicex-request-card"]')
    .filter({ has: dm.getByTestId("trap-apply-panel") });
  const jetRow = jetCard.locator(`[data-testid="trap-row"][data-record-id="${mira}"]`);
  await expect(jetRow).toHaveAttribute("data-save", "full");
  await expect(jetRow).toHaveAttribute("data-defense", "half");
  await expect(jetRow.getByTestId("trap-row-defense")).toHaveAttribute(
    "data-hint",
    "Half (Fire Ward)",
  );
  await expect(jetCard.locator('[data-testid="trap-row"]')).toHaveCount(1);

  // FR-TRAP-03, -14: no trap, outcome or applied stamp in any player frame.
  const wire = frames.join("\n");
  expect(wire).not.toContain('"trap":');
  expect(wire).not.toContain('"onSuccess"');
  expect(wire).not.toContain('"damageEntryId"');
  await dm.screenshot({ path: test.info().outputPath("dm-applied.png") });

  for (const page of [dm, p1, p2]) await page.context().close();
});
