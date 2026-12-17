// Traps, DM client renders (TRAP §13 unit, static renders over a fake sync store): the composer's
// Outcome fold (FR-TRAP-02) and Spring trap's hand-off into it (FR-TRAP-15), the request card's
// Apply panel with its presets, hints and amounts (FR-TRAP-04–07), and "Applied hh:mm".
import { afterEach, describe, expect, test } from "bun:test";
import type { RollRequestRecord } from "@shared/dice-extras/requests";
import { emptyStore } from "@shared/protocol/store";
import type { Trap } from "@shared/traps/trap";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createStore } from "zustand";
import { TooltipProvider } from "../../components/ui/overlays";
import { SyncContext, type SyncState } from "../../sync/store";
import { RequestsWindow } from "../dice-extras/RequestsWindow";
import { createWindowRegistry } from "../play-shell/registry";
import { ShellProvider } from "../play-shell/ShellContext";
import { springPrefill } from "./logic";
import { resetTrapsUi, springTrap } from "./store";

const PLATE: Trap = {
  roll: { kind: "save", key: "dex", expression: null },
  dc: 15,
  dcShown: true,
  mode: "normal",
  results: "public",
  outcome: {
    damage: { expression: "2d10", type: "piercing" },
    onSuccess: "half",
    condition: { key: "prone" },
  },
};
const mira = { id: "mira", kind: "character", name: "Mira", ownerPlayerId: "p1" };
const brakka = { id: "brakka", kind: "character", name: "Brakka", ownerPlayerId: "p2" };
const fireWard = {
  id: "fx1",
  label: "Fire Ward",
  targetCharacterId: "mira",
  targetCombatantId: null,
  modifiers: [{ kind: "defense", types: ["fire"], level: "resistance" }],
  endedAt: null,
};

const target = (characterId: string, name: string, o: object = {}) => ({
  characterId,
  playerId: characterId === "mira" ? "p1" : "p2",
  name,
  notificationId: `n-${characterId}`,
  state: "open" as const,
  entryId: null,
  total: null,
  natural: null,
  success: null,
  at: null,
  ...o,
});
const request = (o: Partial<RollRequestRecord> = {}): RollRequestRecord => ({
  id: "r1",
  campaignId: "c1",
  seq: 1,
  roll: PLATE.roll,
  label: "Pressure plate",
  dc: 15,
  dcShown: true,
  mode: "normal",
  results: "public",
  state: "closed",
  targets: [
    target("mira", "Mira", { state: "rolled", entryId: "e1", total: 17, success: true }),
    target("brakka", "Brakka", { state: "declined" }),
  ],
  createdAt: "2026-12-17T19:00:00.000Z",
  closedAt: "2026-12-17T19:01:00.000Z",
  outcome: PLATE.outcome,
  applied: null,
  ...o,
});

function render(node: ReactNode, records: Record<string, Record<string, unknown>> = {}) {
  const sync = createStore<SyncState>()(
    () =>
      ({
        state: "live",
        store: {
          ...emptyStore(),
          you: { campaignId: "c1", role: "dm", playerId: null },
          records: { entity: { mira, brakka }, ...records },
        },
        notLiveSince: null,
        everLive: true,
        connection: { sendIntent: () => Promise.resolve({}) },
      }) as unknown as SyncState,
  );
  const g = globalThis as { document?: unknown };
  g.document = { title: "", hidden: false };
  try {
    return renderToStaticMarkup(
      <SyncContext.Provider value={sync}>
        <TooltipProvider delayDuration={0} skipDelayDuration={0}>
          <ShellProvider registry={createWindowRegistry("dm", [])}>{node}</ShellProvider>
        </TooltipProvider>
      </SyncContext.Provider>,
    );
  } finally {
    delete g.document;
  }
}

/** The element whose attributes include `attrs` (all of them), as its opening tag. */
const tag = (html: string, ...attrs: string[]) =>
  html.match(/<[^>]+>/g)?.find((t) => attrs.every((a) => t.includes(a))) ?? null;

afterEach(resetTrapsUi);

describe("Traps (DM client)", () => {
  test("FR-TRAP-02 composer: an Outcome fold under DC, folded and empty, off until a DC is set", () => {
    const html = render(<RequestsWindow />);
    const fold = tag(html, 'data-testid="trap-outcome-fold"');
    expect(fold).toContain('disabled=""');
    expect(html).toContain("set a DC first");
    expect(html).not.toContain('data-testid="trap-outcome-damage"');
  });

  test("FR-TRAP-15 Spring trap fills the composer: roll, DC, Show DC, label, PCs on the scene ticked, the outcome unfolded", () => {
    springTrap(
      springPrefill(
        PLATE,
        "Pressure plate",
        "hall",
        [{ sceneId: "hall", definitionId: "mira" }],
        ["brakka", "mira"],
      ),
    );
    const html = render(<RequestsWindow />, { "roll-request": { r0: request({ state: "open" }) } });
    // Opens on the composer even with a request open.
    expect(tag(html, 'data-testid="dicex-request-fold"')).toContain('data-state="open"');
    expect(tag(html, 'data-testid="dicex-request-roll"')).toContain('data-value="save:dex"');
    expect(tag(html, 'data-testid="dicex-request-label"')).toContain('value="Pressure plate"');
    expect(tag(html, 'data-testid="dicex-request-dc"')).toContain('value="15"');
    expect(tag(html, 'data-testid="dicex-request-target"', 'data-record-id="mira"')).toContain(
      'data-state="on"',
    );
    expect(tag(html, 'data-testid="dicex-request-target"', 'data-record-id="brakka"')).toContain(
      'data-state="off"',
    );
    expect(tag(html, 'data-testid="trap-outcome-damage"')).toContain('value="2d10"');
    expect(tag(html, 'data-testid="trap-outcome-type"')).toContain('data-value="piercing"');
    expect(tag(html, 'data-testid="trap-outcome-condition"')).toContain('data-value="prone"');
    expect(tag(html, 'data-testid="trap-outcome-success"')).toContain('data-value="half"');
    expect(tag(html, 'data-testid="dicex-request-send"')).not.toContain('disabled=""');
  });

  test("FR-TRAP-04 FR-TRAP-05 FR-TRAP-06 Apply panel on a closed request: presets, the outcome's Roll, Apply off until a damage total", () => {
    const html = render(<RequestsWindow />, { "roll-request": { r1: request() } });
    expect(html).toContain("On a fail: 2d10 piercing, half · prone");
    const miraRow = tag(html, 'data-testid="trap-row"', 'data-record-id="mira"');
    expect(miraRow).toContain('data-save="half"');
    expect(miraRow).toContain('data-condition="false"');
    const brakkaRow = tag(html, 'data-testid="trap-row"', 'data-record-id="brakka"');
    expect(brakkaRow).toContain('data-save="full"');
    expect(brakkaRow).toContain('data-result="declined"');
    expect(brakkaRow).toContain('data-condition="true"');
    expect(html).toContain("17 ✓");
    expect(html).toContain("Declined");
    expect(tag(html, 'data-testid="trap-apply-roll"')).not.toBeNull();
    expect(html).toContain("Roll 2d10 piercing");
    expect(tag(html, 'data-testid="trap-apply"')).toContain('disabled=""');
    // Not on an open request, nor once applied.
    const open = render(<RequestsWindow />, { "roll-request": { r1: request({ state: "open" }) } });
    expect(open).not.toContain('data-testid="trap-apply-panel"');
  });

  test("FR-TRAP-06 Defense presets from the PC's effects: Half (Fire Ward) on fire", () => {
    const fire = request({
      outcome: { ...PLATE.outcome, damage: { expression: "3d6", type: "fire" } },
      targets: [target("mira", "Mira", { state: "rolled", total: 8, success: false })],
    });
    const html = render(<RequestsWindow />, {
      "roll-request": { r1: fire },
      effect: { fx1: fireWard },
    });
    const row = tag(html, 'data-testid="trap-row"', 'data-record-id="mira"');
    expect(row).toContain('data-defense="half"');
    expect(row).toContain('data-save="full"');
    expect(html).toContain("Half (Fire Ward)");
  });

  test("FR-TRAP-04 a condition-only outcome: no damage field, Apply ready", () => {
    const gas = request({
      outcome: { damage: null, onSuccess: "half", condition: { key: "poisoned" } },
    });
    const html = render(<RequestsWindow />, { "roll-request": { r1: gas } });
    expect(html).not.toContain('data-testid="trap-apply-damage"');
    expect(tag(html, 'data-testid="trap-apply"')).not.toContain('disabled=""');
    expect(html).not.toContain('data-testid="trap-row-amount"');
  });

  test("TRAP §7 applied: 'Applied hh:mm' with each PC's HP replaces the panel", () => {
    const at = "2026-12-17T19:42:00.000Z";
    const html = render(<RequestsWindow />, {
      "roll-request": {
        r1: request({
          applied: {
            at,
            damageTotal: 14,
            damageEntryId: null,
            rows: [
              { characterId: "mira", save: "half", defense: "normal", condition: false, amount: 7 },
              {
                characterId: "brakka",
                save: "full",
                defense: "normal",
                condition: true,
                amount: 14,
              },
            ],
          },
        }),
      },
    });
    expect(html).not.toContain('data-testid="trap-apply-panel"');
    const time = new Date(at).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
    expect(html).toContain(`Applied ${time} · Mira 7 · Brakka 14`);
  });
});
