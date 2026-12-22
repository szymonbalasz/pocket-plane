// Notes helpers shared by the Notes and Sessions specs.
import { expect, type Locator } from "@playwright/test";

/**
 * The note's text as the editor holds it (N5: the live preview draws it differently per caret,
 * so the drawn lines aren't the text). CodeMirror's own back-reference on its content element
 * (`cmTile.root.view`, as `EditorView.findFromDOM`; the version is pinned by the lockfile).
 */
export const docText = (within: Locator) =>
  within.getByTestId("notes-editor").evaluate((el) => {
    type Doc = { toString(): string };
    const content = el.querySelector(".cm-content") as
      | (Element & { cmTile?: { root?: { view?: { state: { doc: Doc } } } } })
      | null;
    const view = content?.cmTile?.root?.view;
    if (!view) throw new Error("no editor view");
    return view.state.doc.toString();
  });

/** N8: opens every closed category fold-out of the list (their state is per browser). */
export async function expandGroups(win: Locator) {
  // The list has loaded: a fold-out, a Recent row or "No notes yet".
  await expect(
    win
      .locator(
        '[data-testid="notes-group"], [data-testid="notes-list"] [data-testid="notes-list-item"], [data-testid="notes-empty"]',
      )
      .first(),
  ).toBeVisible();
  const closed = win.locator('[data-testid="notes-group"][data-state="closed"]');
  while ((await closed.count()) > 0) await closed.first().click();
}
