// FR-TLINE-04: a tab's body knows whether it is in view. Switching tabs and minimising in the real
// window is e2e's (`session-timeline.e2e.ts`): static renders mount the chosen tab only.
import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { TabChosen, useInView } from "./in-view";

const Probe = () => <i>{String(useInView())}</i>;

test("FR-TLINE-04 a tab that isn't the chosen one is out of view; outside a tab the window decides", () => {
  const seen = (chosen: boolean) =>
    renderToStaticMarkup(
      <TabChosen.Provider value={chosen}>
        <Probe />
      </TabChosen.Provider>,
    );
  expect(seen(true)).toBe("<i>true</i>");
  expect(seen(false)).toBe("<i>false</i>");
  expect(renderToStaticMarkup(<Probe />)).toBe("<i>true</i>");
});
