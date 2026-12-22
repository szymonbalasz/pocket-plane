import { describe, expect, test } from "bun:test";
import { onSuccessOfText, onSuccessOfTexts } from "./on-success";

const HALF = "A target takes 8d6 fire damage on a failed save, or half as much on a success.";
const NONE = "The target must succeed on a Dexterity saving throw or take 1d8 radiant damage.";
const UNKNOWN = "The target must succeed on a Wisdom saving throw or become charmed.";

describe("FR-AREA-08 what a success does, from the text", () => {
  test("FR-AREA-08 half as much / half damage → half, whatever else the text says", () => {
    expect(onSuccessOfText(HALF)).toBe("half");
    expect(onSuccessOfText("A creature takes *half\ndamage* on a successful save.")).toBe("half");
    expect(onSuccessOfText(`${NONE} In the dark it takes half as much damage.`)).toBe("half");
  });

  test("FR-AREA-08 a save or dice, or dice on a failed save → none", () => {
    expect(onSuccessOfText(NONE)).toBe("none");
    expect(
      onSuccessOfText("Make a save. On a failed save, the target takes 10d6 + 40 force damage."),
    ).toBe("none");
    expect(onSuccessOfText("On a **failed save**, a creature takes d4 psychic damage.")).toBe(
      "none",
    );
  });

  test("FR-AREA-08 anything else is unknown: another effect, dice in the next sentence, half the speed", () => {
    expect(onSuccessOfText(UNKNOWN)).toBeNull();
    expect(
      onSuccessOfText("On a failed save, it falls. It then takes 2d6 cold damage."),
    ).toBeNull();
    expect(onSuccessOfText("It must succeed on a save. It moves at half speed.")).toBeNull();
    expect(onSuccessOfText("")).toBeNull();
  });

  test("FR-AREA-07, -08 several texts: all none → none; unknown, a disagreement or no text → half", () => {
    expect(onSuccessOfTexts([NONE, NONE])).toBe("none");
    expect(onSuccessOfTexts([NONE, HALF])).toBe("half");
    expect(onSuccessOfTexts([NONE, UNKNOWN])).toBe("half");
    expect(onSuccessOfTexts([UNKNOWN])).toBe("half");
    expect(onSuccessOfTexts([])).toBe("half");
  });
});
