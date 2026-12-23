// FR-PARTY-46: how far the tab strip scrolls to show the chosen tab, clear of its faded ends.
import { expect, test } from "bun:test";
import { scrollToTab } from "./tab-in-view";

const strip = { left: 100, width: 300 };

test("FR-PARTY-46 a tab past either end is scrolled in whole; one in sight stays where it is", () => {
  expect(scrollToTab(strip, { left: 200, width: 80 })).toBe(0);
  // Cut at the right, or far past it: its end and the fade fit.
  expect(scrollToTab(strip, { left: 350, width: 80 })).toBe(58);
  expect(scrollToTab(strip, { left: 700, width: 80 })).toBe(408);
  // Past the left.
  expect(scrollToTab(strip, { left: 40, width: 80 })).toBe(-88);
  // Wider than the strip: its start shows.
  expect(scrollToTab(strip, { left: 200, width: 500 })).toBe(72);
});
