import { expect, test } from "bun:test";
import { fightTip } from "./FightText";

test("FR-SESS-20 a fight's label has its session's date in the tooltip: a detail line's too, the longest name wins; a date or an unknown name has none", () => {
  const sessions = [
    { name: "The mill", date: "2026-10-20" },
    { name: "Back · The mill", date: "2025-12-06" },
    { name: "Session 3", date: "2026-10-27" },
  ];
  const tip = (text: string) => fightTip(text, sessions, 2026);
  expect(tip("Fight 2 · The mill")).toBe("The mill · 20 Oct");
  expect(tip("Thorn → Goblin, 30, Old Crypt · Session 3")).toBe("Session 3 · 27 Oct");
  expect(tip("Fight 1 · Back · The mill")).toBe("Back · The mill · 6 Dec 2025");
  expect(tip("Fight 4 · Session 33")).toBeUndefined();
  expect(tip("Fight 2 · Tue 20 Oct")).toBeUndefined();
  expect(tip("The mill")).toBeUndefined();
});
