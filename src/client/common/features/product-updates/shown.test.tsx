// The What's new window's client (UPD §13): the live open on players' screens, once and after a
// resume, the window's body and the notification that opens it again.
import { describe, expect, test } from "bun:test";
import { NotificationCreated } from "@shared/events/notifications";
import { PRODUCT_UPDATES_KIND, type ShownUpdate } from "@shared/product-updates/schemas";
import type { EventFrame, You } from "@shared/protocol/frames";
import { renderToStaticMarkup } from "react-dom/server";
import { createPauseGate } from "../pause/gate";
import { createShownViews, openUpdates, SHOWN_WINDOW_KIND, type Shown, shownViews } from "./open";
import { onShownFrame, shownOf } from "./runtime";
import { ShownBody } from "./ShownWindow";
import { shownWindow } from "./window";

const AT = new Date(2026, 11, 22, 20).toISOString();
const update = (title: string): ShownUpdate => ({ title, text: `${title} text.`, kind: "new" });
const row = (id: string, titles: string[], kind = PRODUCT_UPDATES_KIND) => ({
  id,
  kind,
  createdAt: AT,
  payload: { updates: titles.map(update) },
});
const frame = (n: ReturnType<typeof row>, cause: string = NotificationCreated.type) =>
  ({
    cause: { name: cause },
    changes: [{ type: "notification", id: n.id, op: "upsert", data: n }],
  }) as unknown as Pick<EventFrame, "cause" | "changes">;

function screen(role: "dm" | "player", typing = () => false) {
  const opened: string[][] = [];
  const hidden: string[] = [];
  const gate = createPauseGate();
  const seen = new Set<string>();
  const on = (f: Pick<EventFrame, "cause" | "changes">) =>
    onShownFrame(f, {
      role,
      gate,
      seen,
      typing,
      hide: (id) => hidden.push(id),
      open: (s) => opened.push(s.updates.map((u) => u.title)),
    });
  return { opened, hidden, gate, on };
}

describe("FR-UPD-17 the live open", () => {
  test("FR-UPD-17 opens on players' screens, once per Show; the DM's own screen stays", () => {
    const p = screen("player");
    p.on(frame(row("n1", ["Maps"])));
    p.on(frame(row("n1", ["Maps"])));
    p.on(frame(row("n2", ["Traps", "Notes"])));
    expect(p.opened).toEqual([["Maps"], ["Traps", "Notes"]]);
    const dm = screen("dm");
    dm.on(frame(row("n1", ["Maps"])));
    expect(dm.opened).toEqual([]);
    // The tab says "Shown to players": no second Toast for the DM; players keep theirs.
    expect(dm.hidden).toEqual(["n1"]);
    expect(p.hidden).toEqual([]);
  });

  test("FR-UPD-17 never over a player who is typing, also when the pause ends; the next Show opens", () => {
    let typing = true;
    const p = screen("player", () => typing);
    p.on(frame(row("n1", ["Maps"])));
    p.gate.set(true);
    p.on(frame(row("n2", ["Traps"])));
    p.gate.set(false);
    expect(p.opened).toEqual([]);
    typing = false;
    p.on(frame(row("n1", ["Maps"]))); // handled: only its Toast or notification opens it now
    expect(p.opened).toEqual([]);
    p.on(frame(row("n3", ["Notes"])));
    expect(p.opened).toEqual([["Notes"]]);
  });

  test("FR-UPD-17 only a new notification of this kind opens it: no other kind, change or broken payload", () => {
    const p = screen("player");
    p.on(frame(row("n1", ["Maps"], "session-recap")));
    p.on(frame(row("n2", ["Maps"]), "NotificationDismissed"));
    p.on(frame(row("n3", [])));
    expect(p.opened).toEqual([]);
  });

  test("FR-UPD-17 while paused it waits; at resume the newest Show opens", () => {
    const p = screen("player");
    p.gate.set(true);
    p.on(frame(row("n1", ["Maps"])));
    p.on(frame(row("n2", ["Traps"])));
    expect(p.opened).toEqual([]);
    p.gate.set(false);
    expect(p.opened).toEqual([["Traps"]]);
  });

  test("FR-UPD-17 it opens as a feature open, per viewer; closing forgets it", () => {
    const views = createShownViews();
    const calls: unknown[] = [];
    const you: You = { campaignId: "c1", role: "player", playerId: "p1" };
    const shown = shownOf(row("n1", ["Maps"])) as Shown;
    openUpdates(shown, { you, views, open: (...a) => calls.push(a) });
    expect(calls).toEqual([[SHOWN_WINDOW_KIND, "main", { by: "feature" }]]);
    expect(views.get("c1.p1")).toEqual(shown);
    expect(views.get("c1.p2")).toBeNull();
    views.reset();
    expect(views.get("c1.p1")).toBeNull();
  });
});

describe("UPD §7 the window", () => {
  test("UPD §7 upd.shown: 400 × 420, min 320 × 240, no launcher, closed after a reload; a close resets it", () => {
    expect(shownWindow).toMatchObject({
      kind: "upd.shown",
      title: "What's new",
      defaultSize: { w: 400, h: 420 },
      minSize: { w: 320, h: 240 },
      restoreOpen: false,
      defaultOpen: false,
    });
    expect(shownWindow.launcher).toBeUndefined();
    shownViews.set("c1.p1", shownOf(row("n1", ["Maps"])) as Shown);
    shownWindow.onClose?.(null);
    expect(shownViews.get("c1.p1")).toBeNull();
  });

  test("UPD §7 titles, texts and badges in the order shown, with the day; text stays text", () => {
    const shown: Shown = {
      at: AT,
      updates: [
        { title: "Maps", text: "Bigger & better.", kind: "changed" },
        { title: "Traps", text: "Spring one.", kind: "new" },
      ],
    };
    const html = renderToStaticMarkup(<ShownBody shown={shown} now={new Date(2026, 11, 23)} />);
    expect(html.match(/upd-shown-row/g)).toHaveLength(2);
    expect(html).toContain("Shown 22 Dec<");
    expect(html).toContain("Bigger &amp; better.");
    expect(html.indexOf("Maps")).toBeLessThan(html.indexOf("Traps"));
    expect(html).toContain("Changed");
    expect(html).toContain("New");
    expect(renderToStaticMarkup(<ShownBody shown={shown} now={new Date(2027, 0, 3)} />)).toContain(
      "Shown 22 Dec 2026",
    );
  });
});
