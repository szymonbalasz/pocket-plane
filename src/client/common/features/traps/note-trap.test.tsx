// Traps on DM map notes, client (FR-TRAP-12–15): the form's payloads (a DM note's trap on place,
// a changed one or null on update, never a player's key), the Trap fold's draft, the card's trap
// row with Spring trap, and Spring trap's hand-off from a note (PCs with a token on its scene).
import { afterEach, describe, expect, test } from "bun:test";
import type { MapNoteRecord } from "@shared/map-notes/schemas";
import { emptyStore, type RecordStore } from "@shared/protocol/store";
import { PlaceTrapNoteInput, type Trap, UpdateTrapNoteInput } from "@shared/traps/trap";
import { renderToStaticMarkup } from "react-dom/server";
import { createStore } from "zustand";
import { TooltipProvider } from "../../components/ui/overlays";
import { SyncContext, type SyncState } from "../../sync/store";
import { draftError, draftOf, EMPTY_DRAFT, placePayload, updatePayload } from "../map-notes/logic";
import { createWindowRegistry } from "../play-shell/registry";
import { ShellProvider } from "../play-shell/ShellContext";
import { EMPTY_TRAP_FORM, outcomeFormOf, trapFormOf } from "./logic";
import { springNote, TrapCardRow, TrapFold, trapDraftOf } from "./NoteTrap";
import { resetTrapsUi, useTrapsUi } from "./store";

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

const note = (p: Partial<MapNoteRecord> = {}): MapNoteRecord => ({
  id: "n1",
  campaignId: "c1",
  sceneId: "hall",
  seq: 1,
  x: 2,
  y: 3,
  title: "Pressure plate",
  text: "",
  icon: "danger",
  authorPlayerId: null,
  authorName: "DM",
  hidden: true,
  imageAssetIds: [],
  createdAt: "2026-12-17T10:00:00.000Z",
  updatedAt: "2026-12-17T10:00:00.000Z",
  ...p,
});

const AT = { sceneId: "hall", x: 2, y: 3 };

function render(node: React.ReactNode, store: RecordStore = emptyStore()) {
  const sync = createStore<SyncState>()(
    () =>
      ({
        state: "live",
        store: { ...store, you: { campaignId: "c1", role: "dm", playerId: null } },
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

afterEach(resetTrapsUi);

describe("Traps on map notes (client)", () => {
  test("FR-TRAP-13 place: a DM note sends its trap; untouched or empty sends none; a player never sends the key", () => {
    const trap = trapDraftOf(trapFormOf(PLATE), undefined);
    expect(trap).toMatchObject({ value: PLATE, error: null, dirty: true });
    const draft = { ...EMPTY_DRAFT, title: "Pressure plate", trap };
    const dm = placePayload("dm", AT, draft);
    expect(dm.trap).toEqual(PLATE);
    expect(PlaceTrapNoteInput.safeParse(dm).success).toBe(true);
    expect("trap" in placePayload("dm", AT, { ...draft, trap: undefined })).toBe(false);
    const empty = trapDraftOf(EMPTY_TRAP_FORM, undefined);
    expect("trap" in placePayload("dm", AT, { ...draft, trap: empty })).toBe(false);
    expect("trap" in placePayload("player", AT, draft)).toBe(false);
  });

  test("FR-TRAP-13 update: a changed trap, null to clear; unchanged or untouched sends nothing; never on a player's", () => {
    const n = note({ trap: PLATE });
    // Opening the edit form leaves the trap untouched.
    expect(updatePayload("dm", n, draftOf(n))).toBeNull();
    // Touched but the same: nothing to send.
    const same = trapDraftOf(trapFormOf(PLATE), n);
    expect(same.dirty).toBe(false);
    expect(updatePayload("dm", n, { ...draftOf(n), trap: same })).toBeNull();
    const dc14 = trapDraftOf({ ...trapFormOf(PLATE), dc: "14" }, n);
    const upd = updatePayload("dm", n, { ...draftOf(n), trap: dc14 });
    expect(upd).toEqual({ noteId: "n1", trap: { ...PLATE, dc: 14 } });
    expect(UpdateTrapNoteInput.safeParse(upd).success).toBe(true);
    const cleared = trapDraftOf(EMPTY_TRAP_FORM, n);
    expect(updatePayload("dm", n, { ...draftOf(n), trap: cleared })).toEqual({
      noteId: "n1",
      trap: null,
    });
    // A player's note (and a player client) never carries it.
    const pn = note({ authorPlayerId: "p1" });
    expect(updatePayload("dm", pn, { ...draftOf(pn), title: "x", trap: dc14 })).toEqual({
      noteId: "n1",
      title: "x",
    });
    expect(updatePayload("player", n, { ...draftOf(n), title: "x", trap: dc14 })).toEqual({
      noteId: "n1",
      title: "x",
    });
  });

  test("FR-TRAP-13 a half-filled trap blocks Save with its problem", () => {
    const half = trapDraftOf({ ...EMPTY_TRAP_FORM, dc: "15" }, undefined);
    expect(draftError({ ...EMPTY_DRAFT, title: "Plate", trap: half })).toBe(
      "Trap: add damage or a condition",
    );
    const noDc = trapDraftOf(
      { ...EMPTY_TRAP_FORM, outcome: outcomeFormOf(PLATE.outcome) },
      undefined,
    );
    expect(draftError({ ...EMPTY_DRAFT, title: "Plate", trap: noDc })).toBe(
      "Trap: An outcome needs a DC",
    );
  });

  test("FR-TRAP-13 the Trap fold: open on a trapped note with its fields; folded on a new one", () => {
    const open = render(
      <TrapFold
        note={note({ trap: PLATE })}
        draft={undefined}
        disabled={false}
        onChange={() => {}}
      />,
    );
    expect(open).toContain('data-testid="trap-note-dc"');
    expect(open).toContain('value="15"');
    expect(open).toContain('data-value="save:dex"');
    expect(open).toContain('value="2d10"');
    const fresh = render(
      <TrapFold note={undefined} draft={undefined} disabled={false} onChange={() => {}} />,
    );
    expect(fresh).toContain('data-testid="trap-note-fold"');
    expect(fresh).not.toContain('data-testid="trap-note-dc"');
  });

  test("FR-TRAP-14 the card's trap row and Spring trap (DM)", () => {
    const html = render(<TrapCardRow n={note({ trap: PLATE })} />);
    expect(html).toContain("Trap: DEX save DC 15 · 2d10 piercing, half · prone");
    expect(html).toContain('data-testid="trap-spring"');
    expect(render(<TrapCardRow n={note()} />)).toBe("");
  });

  test("FR-TRAP-15 Spring trap from a note: composer prefilled, PCs with a token on its scene ticked; the note is not changed", () => {
    const store: RecordStore = {
      ...emptyStore(),
      records: {
        entity: {
          mira: { id: "mira", kind: "character", name: "Mira", ownerPlayerId: "p1" },
          brakka: { id: "brakka", kind: "character", name: "Brakka", ownerPlayerId: "p2" },
          thorn: { id: "thorn", kind: "character", name: "Thorn", ownerPlayerId: "p1" },
          ghost: { id: "ghost", kind: "character", name: "Ghost", ownerPlayerId: null },
        },
        token: {
          t1: { id: "t1", sceneId: "hall", definitionId: "mira" },
          t2: { id: "t2", sceneId: "hall", definitionId: "brakka" },
          t3: { id: "t3", sceneId: "hall", definitionId: "ghost" },
          t4: { id: "t4", sceneId: "crypt", definitionId: "thorn" },
        },
      },
    };
    const n = note({ trap: PLATE });
    const before = JSON.stringify(n);
    expect(springNote(n, store)).toBe(true);
    const ui = useTrapsUi.getState();
    expect(ui.rev).toBe(1);
    expect(ui.prefill).toMatchObject({
      choice: "save:dex",
      dc: "15",
      label: "Pressure plate",
      targets: ["brakka", "mira"],
    });
    expect(JSON.stringify(n)).toBe(before);
    // Sprung again: a fresh hand-off. A note without a trap does nothing.
    springNote(n, store);
    expect(useTrapsUi.getState().rev).toBe(2);
    expect(springNote(note(), store)).toBe(false);
    // On an overview (no tokens there): nobody ticked.
    springNote(note({ trap: PLATE, sceneId: "ovw-1" }), store);
    expect(useTrapsUi.getState().prefill?.targets).toEqual([]);
  });
});
