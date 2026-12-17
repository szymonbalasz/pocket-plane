import { beforeEach, describe, expect, test } from "bun:test";
import { createShownMemory } from "./shown";
import {
  closeForm,
  openCard,
  openPlaceForm,
  resetMapNotesUi,
  sceneShown,
  setDraft,
  useMapNotesUi,
} from "./store";
import { cancelNoteTool } from "./tool";

const ui = () => useMapNotesUi.getState();

describe("the note form and card", () => {
  beforeEach(resetMapNotesUi);

  test("FR-MAPN-01 a click while placing moves the form and keeps its text", () => {
    openPlaceForm("s1", 1, 1, { x: 10, y: 10 });
    setDraft({ title: "Secret door?" });
    openPlaceForm("s1", 4, 5, { x: 50, y: 60 });
    expect(ui().form?.target).toEqual({ mode: "place", sceneId: "s1", x: 4, y: 5 });
    expect(ui().form?.draft.title).toBe("Secret door?");
    closeForm();
    openPlaceForm("s1", 1, 1, { x: 10, y: 10 });
    expect(ui().form?.draft.title).toBe("");
  });

  test("FR-MAPN-19 one card at a time; opening a form closes it", () => {
    openCard("a", "s1", { x: 0, y: 0 });
    openCard("b", "s1", { x: 0, y: 0 });
    expect(ui().card?.noteId).toBe("b");
    openPlaceForm("s1", 1, 1, { x: 0, y: 0 });
    expect(ui().card).toBeNull();
  });

  test("MAPN §11 a scene switch drops the other scene's form and card", () => {
    sceneShown("s1");
    openPlaceForm("s1", 1, 1, { x: 0, y: 0 });
    expect(sceneShown("s1").dropped).toBe(false);
    expect(sceneShown("s2").dropped).toBe(true);
    expect(ui().form).toBeNull();
    openCard("a", "s2", { x: 0, y: 0 });
    sceneShown("s3");
    expect(ui().card).toBeNull();
  });
});

describe("Show map notes", () => {
  test("FR-MAPN-21 per campaign, on by default, kept in browser storage", () => {
    const kept = new Map<string, string>();
    const backend = {
      getItem: (k: string) => kept.get(k) ?? null,
      setItem: (k: string, v: string) => void kept.set(k, v),
    };
    const m = createShownMemory(() => backend);
    expect(m.read("c1")).toBe(true);
    m.write("c1", false);
    expect(createShownMemory(() => backend).read("c1")).toBe(false);
    expect(m.read("c2")).toBe(true);
  });

  test("FR-MAPN-21 a storage failure keeps the switch in memory", () => {
    const m = createShownMemory(() => {
      throw new Error("blocked");
    });
    expect(m.read("c1")).toBe(true);
    m.write("c1", false);
    expect(m.read("c1")).toBe(false);
  });
});

describe("Esc and the Note tool (MAPN §11)", () => {
  test("FR-MAPN-01 Esc closes the form; leaving live, a tool switch or an open dialog keep it", () => {
    resetMapNotesUi();
    openPlaceForm("s1", 1, 2, { x: 0, y: 0 });
    expect(cancelNoteTool("live", () => false)).toBe(false);
    expect(cancelNoteTool("tool", () => false)).toBe(false);
    expect(useMapNotesUi.getState().form).not.toBeNull();
    // From library open over the form: its Esc is its own.
    expect(cancelNoteTool("escape", () => true)).toBe(false);
    expect(useMapNotesUi.getState().form).not.toBeNull();
    expect(cancelNoteTool("escape", () => false)).toBe(true);
    expect(useMapNotesUi.getState().form).toBeNull();
    // Nothing open: Esc goes on to the canvas.
    expect(cancelNoteTool("escape", () => false)).toBe(false);
  });
});
