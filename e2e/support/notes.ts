// Notes helpers shared by the Notes and Sessions specs.
import type { Locator } from "@playwright/test";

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
