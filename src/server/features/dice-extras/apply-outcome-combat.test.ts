// TRAP §13 in combat (FR-TRAP-10, -11): `dicex.applyOutcome` during CBTX's started ambush works
// as out of combat: HP through `hpRules`, no damage card, no `hp_change` row, and nothing for
// `cbt.undo` to take back.
import { describe, expect, test } from "bun:test";
import { DAMAGE_CARD_KIND } from "@shared/combat-tracker/schemas";
import { DICEX_REQUEST_INTENTS as I } from "@shared/dice-extras/requests";
import { RequestOutcomeApplied } from "@shared/events/dice-extras";
import { eq } from "drizzle-orm";
import { entity, notification } from "../../db/schema";
import { modSetup } from "../effect-modifiers/testing";

describe("FR-TRAP-11 apply in combat", () => {
  test("FR-TRAP-11 in combat: HP changes, no damage card, no hp_change row; FR-TRAP-10 not undoable", () => {
    const t = modSetup();
    expect(t.encNow().round).toBeGreaterThanOrEqual(1);
    const hp = () =>
      t.s.db.select().from(entity).where(eq(entity.id, t.miraId)).get()?.hpCurrent ?? -1;
    const { requestId } = t.run<{ requestId: string }>(I.request, {
      roll: { kind: "save", key: "con", expression: null },
      characterIds: [t.miraId, t.thornId],
      dc: 13,
      dcShown: false,
      mode: "normal",
      results: "public",
      label: "Gas cloud",
      outcome: {
        damage: { expression: "3d6", type: "poison" },
        onSuccess: "half",
        condition: { key: "poisoned" },
      },
    });
    t.run(I.closeRequest, { requestId });
    const before = { hp: hp(), rows: t.hpRows().length, events: t.events.length };
    t.run(I.applyOutcome, {
      requestId,
      damageTotal: 4,
      rows: [
        { characterId: t.miraId, save: "full", defense: "normal", condition: true },
        { characterId: t.thornId, save: "full", defense: "normal", condition: false },
      ],
    });
    expect(hp()).toBe(Math.max(0, before.hp - 4));
    expect(t.hpRows().length).toBe(before.rows);
    expect(
      t.s.db.select().from(notification).where(eq(notification.kind, DAMAGE_CARD_KIND)).all(),
    ).toEqual([]);
    const types = t.typesSince(before.events);
    expect(types).toContain(RequestOutcomeApplied.type);
    expect(types).not.toContain("HpApplied");
    expect(types).not.toContain("DamageRolled");
    // FR-TRAP-10: the event is not undoable (a wrong amount is fixed from the sheet).
    expect(RequestOutcomeApplied.undoable).toBe(false);
  });
});
