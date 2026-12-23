// Settings → What's new (UPD §13): the ranges, the ticks and each state of the tab. Static renders
// (no DOM in bun test); the clicks run in e2e/product-updates.e2e.ts.
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import type { UpdateRow, UpdatesResponse } from "@shared/product-updates/schemas";
import { dayOf } from "@shared/session-timeline/days";
import { TooltipProvider } from "@ui/components/ui/overlays";
import { renderToStaticMarkup } from "react-dom/server";
import {
  emptyText,
  type NewsState,
  rowsOf,
  sessionChoice,
  sessionTip,
  withData,
  withRange,
  withTick,
} from "./logic";
import { copyUpdates, NewsBody, newsTab } from "./NewsTab";

const toasts: string[] = [];
const say = Object.assign((m: string) => toasts.push(m), { error: (m: string) => toasts.push(m) });
mock.module("sonner", () => ({ toast: say }));

const g = globalThis as { document?: unknown };
beforeAll(() => {
  g.document = { title: "", hidden: false };
});
afterAll(() => {
  delete g.document;
});

const DAY = 24 * 3_600_000;
const NOW = new Date(2026, 11, 22, 12).getTime();
const iso = (daysAgo: number) => new Date(NOW - daysAgo * DAY).toISOString();
const row = (id: string, daysAgo: number, audience: "all" | "dm" = "all"): UpdateRow => ({
  id: `2026-12-01-${id}`,
  title: `Title ${id}`,
  text: `Text ${id}.`,
  kind: "new",
  audience,
  firstRunAt: iso(daysAgo),
  firstRunDay: dayOf(iso(daysAgo)),
});
const SESSION = { name: "Session 38", date: "2026-12-14", to: iso(8) };
const data = (updates: UpdateRow[], lastSession: UpdatesResponse["lastSession"] = SESSION) => ({
  updates,
  lastSession,
});
const four = data([row("a", 1), row("secret", 2, "dm"), row("b", 10), row("c", 40)]);
const short = (ids: Iterable<string>) => [...ids].map((id) => id.replace("2026-12-01-", ""));
const start = (d: UpdatesResponse = four) => withData(null, d, NOW);

function render(
  news: NewsState | null,
  over: { failed?: boolean; live?: boolean; refusal?: string } = {},
) {
  return renderToStaticMarkup(
    <TooltipProvider delayDuration={0} skipDelayDuration={0}>
      <NewsBody
        news={news}
        failed={over.failed ?? false}
        live={over.live ?? true}
        sending={false}
        refusal={over.refusal ?? null}
        onChange={() => {}}
        onRetry={() => {}}
        onCopy={() => {}}
        onShow={() => {}}
      />
    </TooltipProvider>,
  );
}
const disabled = (html: string, id: string) =>
  new RegExp(`<button[^>]*data-testid="${id}"[^>]*>`).exec(html)?.[0].includes('disabled=""');

describe("What's new: ranges and ticks", () => {
  test("FR-UPD-11 FR-SESS-20 since the last session first, by its name, its date in the tooltip; no session yet → the last 30 days", () => {
    const s = start();
    expect(s.range).toBe("session");
    expect(sessionChoice(s)).toBe("Since Session 38");
    expect(sessionTip(s)).toBe("Session 38 · 14 Dec");
    expect(sessionTip(withRange(s, "month"))).toBeUndefined();
    expect(short(rowsOf(s).map((r) => r.id))).toEqual(["a", "secret"]);
    expect(short(rowsOf(withRange(s, "month")).map((r) => r.id))).toEqual(["a", "secret", "b"]);
    expect(rowsOf(withRange(s, "all"))).toHaveLength(4);
    const none = start(data(four.updates, null));
    expect(sessionChoice(none)).toBe("No session yet");
    expect(rowsOf(none)).toHaveLength(3);
  });

  test("FR-UPD-13 everything ticked on open and on a range change, never a DM-only one", () => {
    let s = start();
    expect(short(s.ticked)).toEqual(["a"]);
    s = withTick(s, "2026-12-01-a", false);
    expect(short(s.ticked)).toEqual([]);
    s = withRange(s, "all");
    expect(short(s.ticked)).toEqual(["a", "b", "c"]);
  });

  test("FR-UPD-13 at most 20: the newest are ticked, another only once one is freed", () => {
    const many = data(Array.from({ length: 25 }, (_, i) => row(`n${i}`, 1)));
    let s = start(many);
    expect(s.ticked.size).toBe(20);
    s = withTick(s, "2026-12-01-n24", true);
    expect(s.ticked.has("2026-12-01-n24")).toBe(false);
    s = withTick(withTick(s, "2026-12-01-n0", false), "2026-12-01-n24", true);
    expect(s.ticked.size).toBe(20);
    expect(s.ticked.has("2026-12-01-n24")).toBe(true);
    const html = render(s);
    expect(html).toContain("20 ticked · 20 at most");
    expect(html.match(/data-testid="upd-tick"/g)).toHaveLength(25);
    expect(
      html.match(
        /<button[^>]*disabled=""[^>]*data-testid="upd-tick"|<button[^>]*data-testid="upd-tick"[^>]*disabled=""/g,
      ),
    ).toHaveLength(5);
  });

  test("UPD §11 after a reconnect the ticks stay for updates still listed; a new one comes ticked", () => {
    let s = withRange(start(), "all");
    s = withTick(s, "2026-12-01-b", false);
    s = withData(s, data([row("new", 0), row("a", 1), row("b", 10)]), NOW + 1);
    expect(s.range).toBe("all");
    expect(short(s.ticked).sort()).toEqual(["a", "new"]);
  });
});

describe("What's new: the tab", () => {
  test("FR-UPD-12 rows: title, text, the day of the first run, badges; a DM-only one has no checkbox", () => {
    const html = render(start());
    expect(html.match(/data-testid="upd-row"/g)).toHaveLength(2);
    expect(html.match(/data-testid="upd-tick"/g)).toHaveLength(1);
    expect(html).toContain('data-value="dm"');
    expect(html).toContain("DM only");
    expect(html).toContain("21 Dec");
    expect(html).toContain("Text a.");
    expect(html).toContain("1 ticked");
  });

  test("FR-UPD-15 Show needs a tick and the connection; Copy works offline; a refusal shows inline and keeps the ticks", () => {
    const s = start();
    expect([disabled(render(s), "upd-show"), disabled(render(s), "upd-copy")]).toEqual([
      false,
      false,
    ]);
    const off = render(s, { live: false });
    expect([disabled(off, "upd-show"), disabled(off, "upd-copy")]).toEqual([true, false]);
    expect(off.match(/data-testid="upd-row"/g)).toHaveLength(2);
    const none = render(withTick(s, "2026-12-01-a", false));
    expect([disabled(none, "upd-show"), disabled(none, "upd-copy")]).toEqual([true, true]);
    const refused = render(s, { refusal: "That update isn't in the list any more" });
    expect(refused).toContain("isn&#x27;t in the list any more");
    expect(refused).toContain("1 ticked");
  });

  test("FR-UPD-14 Copy as text: the ticked updates and the Toast, or that it failed", async () => {
    let text = "";
    await copyUpdates(four.updates, async (t) => {
      text = t;
    });
    expect(text).toBe("What's new\n• Title a: Text a.\n• Title b: Text b.\n• Title c: Text c.");
    await copyUpdates(four.updates, () => Promise.reject(new Error("no")));
    expect(toasts).toEqual(["Copied", "Couldn't copy"]);
  });

  test("UPD §7 states: loading, error with Retry, a failed re-read keeps the list, nothing new with a way to 30 days", () => {
    expect(render(null)).toContain("skeleton");
    const failed = render(null, { failed: true });
    expect(failed).toContain('data-testid="upd-error"');
    expect(failed).toContain('data-testid="upd-retry"');
    expect(render(start(), { failed: true })).not.toContain("upd-error");
    const s = start(data([row("b", 10)]));
    const empty = render(s);
    expect(empty).toContain('data-testid="upd-empty"');
    expect(empty).toContain("Nothing new since last session.");
    expect(empty).toContain('data-testid="upd-last-30"');
    expect(emptyText({ ...s, range: "all" })).toBe("No updates yet.");
    expect(emptyText({ range: "session", data: data([], null) })).toBe(
      "Nothing new in the last 30 days.",
    );
  });

  test("FR-UPD-11 the tab: upd.news after You; the search lists it by its title", () => {
    expect(newsTab).toMatchObject({ id: "upd.news", title: "What's new", order: 30 });
    expect(newsTab.sections).toBeUndefined();
  });
});
