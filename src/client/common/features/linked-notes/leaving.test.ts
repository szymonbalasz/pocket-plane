// FR-TLINE-09: an editor left with unsent typing lives on off screen, sends it, then closes; the
// same note opened again picks it up; text that can't be sent any more is offered once.
import { describe, expect, test } from "bun:test";
import { undo } from "@codemirror/commands";
import { NOTE_BODY_MAX_BYTES } from "@shared/linked-notes/schemas";
import { LeavingNotes } from "./leaving";
import { FakeAuthority, FakeClock, FakeEditor } from "./testing";

const START = "Found in the Duke's office.";

async function setup(doc = START) {
  const clock = new FakeClock();
  const auth = new FakeAuthority("n1", doc);
  const e = new FakeEditor(auth, clock, "tab");
  await e.session.open();
  await clock.advance(0);
  const lost: { noteId: string; text: string; title: string }[] = [];
  const offs: string[] = [];
  const page = new LeavingNotes((noteId, text, title) => lost.push({ noteId, text, title }));
  const leave = () => page.leave(e.session, () => offs.push("off"), "The burnt ledger");
  return { clock, auth, e, page, leave, lost, offs };
}

describe("FR-TLINE-09 leaving an editor", () => {
  test("FR-TLINE-09 nothing unsent: closed at once", async () => {
    const t = await setup();
    t.leave();
    await t.clock.advance(0);
    expect([t.auth.here(), t.offs, t.page.size]).toEqual([[], ["off"], 0]);
  });

  test("FR-TLINE-09 typing not sent yet goes first, without waiting for the batch, then the editor closes", async () => {
    const t = await setup();
    t.e.type("end", " unsent");
    t.leave();
    expect(t.page.size).toBe(1);
    await t.clock.advance(0);
    expect(t.auth.text.toString()).toBe(`${START} unsent`);
    expect(t.auth.asked).toEqual(["notes.open", "notes.push", "notes.close"]);
    expect([t.auth.here(), t.offs, t.page.size, t.lost]).toEqual([[], ["off"], 0, []]);
  });

  test("FR-TLINE-09 left offline: sent rebased at the reconnect, then closed", async () => {
    const t = await setup();
    const other = new FakeEditor(t.auth, t.clock, "other");
    await other.session.open();
    t.e.disconnect();
    t.e.type("end", " offline");
    t.leave();
    other.type(0, ">");
    await t.clock.advance(60_000);
    expect([t.page.size, t.auth.text.toString()]).toEqual([1, `>${START}`]);
    t.e.reconnect();
    await t.clock.advance(1_000);
    expect(t.auth.text.toString()).toBe(`>${START} offline`);
    expect(other.doc).toBe(`>${START} offline`);
    expect(t.auth.here().map((h) => h.clientId)).toEqual(["other"]);
    expect([t.page.size, t.offs, t.lost]).toEqual([0, ["off"], []]);
  });

  test("FR-TLINE-09 opening the note again on the page picks the session up: text, undo and editor kept", async () => {
    const t = await setup();
    t.e.disconnect();
    t.e.type("end", " offline");
    t.leave();
    expect(t.page.take("other-note")).toBeNull();
    const held = t.page.take("n1");
    expect(held?.session).toBe(t.e.session);
    expect([t.page.size, t.offs]).toEqual([0, []]);
    // A new view takes it over.
    t.e.state = t.e.session.attach({ host: t.e, extensions: [], onChange: () => {} });
    expect(t.e.doc).toBe(`${START} offline`);
    t.e.type("end", "!");
    t.e.reconnect();
    await t.clock.advance(1_000);
    expect(t.auth.text.toString()).toBe(`${START} offline!`);
    expect(t.auth.here().map((h) => h.clientId)).toEqual(["tab"]);
    const back = () => undo({ state: t.e.state, dispatch: (tr) => t.e.dispatch(tr) });
    back();
    expect(t.e.doc).toBe(`${START} offline`);
    // What was typed before the first view went is still undoable.
    back();
    expect(t.e.doc).toBe(START);
  });

  test("FR-TLINE-09 the note gone meanwhile: the text is offered once with the title it was left under, and nothing stays behind", async () => {
    const t = await setup();
    t.e.disconnect();
    t.e.type("end", " offline");
    t.leave();
    t.auth.gone = true;
    t.e.reconnect();
    await t.clock.advance(60_000);
    expect(t.lost).toEqual([{ noteId: "n1", text: `${START} offline`, title: "The burnt ledger" }]);
    expect([t.page.size, t.offs]).toEqual([0, ["off"]]);
  });

  test("FR-TLINE-09 the note full meanwhile: the text is offered once", async () => {
    const t = await setup("a".repeat(NOTE_BODY_MAX_BYTES - 20));
    const other = new FakeEditor(t.auth, t.clock, "other");
    await other.session.open();
    t.e.disconnect();
    t.e.type("end", "0123456789");
    t.leave();
    other.type("end", "abcdefghijklmno");
    await t.clock.advance(1_000);
    t.e.reconnect();
    await t.clock.advance(60_000);
    expect(t.lost.map((l) => l.text.includes("0123456789"))).toEqual([true]);
    expect([t.page.size, t.auth.here().map((h) => h.clientId)]).toEqual([0, ["other"]]);
  });

  test("FR-TLINE-09 FR-TLINE-26 left before its open was answered: closed, nothing to send", async () => {
    const clock = new FakeClock();
    const auth = new FakeAuthority("n1", START);
    const e = new FakeEditor(auth, clock, "tab");
    const page = new LeavingNotes(() => {});
    void e.session.open();
    page.leave(e.session, () => {}, "");
    await clock.advance(0);
    expect([page.size, auth.here()]).toEqual([0, []]);
  });
});
