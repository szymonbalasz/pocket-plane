// FR-MAP-152 (#487): token-menu actions act on the selection when the right-clicked token is in
// it; one intent per token, one toast for refusals.
import { expect, test } from "bun:test";
import { actedOnIds } from "@ui/features/scenes-map/selection-logic";
import { sendEach } from "./token-menu-entries";

test("FR-MAP-152 the right-clicked token plus its selection; alone when not selected", () => {
  expect(actedOnIds(["a", "b", "c"], "b")).toEqual(["a", "b", "c"]);
  expect(actedOnIds(["a", "b"], "z")).toEqual(["z"]);
  expect(actedOnIds([], "z")).toEqual(["z"]);
});

test("FR-MAP-152 sendEach sends one intent per token and shows only the first refusal", async () => {
  const sent: unknown[] = [];
  const rejected: unknown[] = [];
  const send = (name: string, payload: unknown) => {
    sent.push([name, payload]);
    const id = (payload as { tokenId: string }).tokenId;
    return id === "ok" ? Promise.resolve({}) : Promise.reject(new Error(`no ${id}`));
  };
  await sendEach(
    send,
    "map.setTokenHidden",
    [{ tokenId: "ok" }, { tokenId: "x" }, { tokenId: "y" }],
    (e) => rejected.push(e),
  );
  expect(sent).toHaveLength(3);
  expect(rejected).toHaveLength(1);
  expect((rejected[0] as Error).message).toBe("no x");
  // Nothing to change: nothing sent, no toast.
  await sendEach(send, "map.deleteToken", [], (e) => rejected.push(e));
  expect(sent).toHaveLength(3);
  expect(rejected).toHaveLength(1);
});
