// What the DM shows never opens over a player who is typing (UPD walkthrough, must fix 1): the
// typing check and the helper. Its callers have their own tests.
import { afterEach, expect, test } from "bun:test";
import { isTypingNow, openShown } from "./open-shown";

const g = globalThis as { document?: unknown };
const had = g.document;
afterEach(() => {
  if (had === undefined) delete g.document;
  else g.document = had;
});

/** Focus on an element whose own tag / attribute `matches`. */
function focus(el: { matches?: string; editable?: boolean } | null) {
  g.document = {
    activeElement: el && {
      isContentEditable: el.editable ?? false,
      closest: (sel: string) =>
        el.matches && sel.split(", ").some((s) => s.startsWith(el.matches as string)) ? el : null,
    },
  };
}

test("typing = focus in an input, a textarea or an editor; not a button, not nothing", () => {
  for (const [el, typing] of [
    [{ matches: "input" }, true],
    [{ matches: "textarea" }, true],
    [{ editable: true }, true],
    [{ matches: "[contenteditable" }, true],
    [{ matches: "button" }, false],
    [{}, false], // the page itself
    [null, false],
  ] as const) {
    focus(el);
    expect([el, isTypingNow()]).toEqual([el, typing]);
    let opened = 0;
    expect(openShown(() => opened++)).toBe(!typing);
    expect(opened).toBe(typing ? 0 : 1);
  }
  delete g.document;
  expect(isTypingNow()).toBe(false);
});
