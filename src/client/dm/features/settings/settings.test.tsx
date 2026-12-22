// Settings (SET §13 Unit): the window, the tab and section registries, the tab's memory over the
// real shell controller, one line per section, and the search's command per section. Static renders
// (no DOM in bun test); the clicks run in e2e/settings.e2e.ts. Later features append tabs and
// sections: the registry tests check the rules and this spec's own rows, never the whole list.
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { FEATURES } from "@shared/campaign-management/features";
import { layoutKey } from "@shared/play-shell/layout";
import type { You } from "@shared/protocol/frames";
import { lazyAfterSnapshot } from "@shared/protocol/lazy";
import { emptyStore, type RecordStore } from "@shared/protocol/store";
import { MAP_SETTINGS_TYPE } from "@shared/scene-tools/schemas";
import { TooltipProvider } from "@ui/components/ui/overlays";
import { PartyVisionSwitch } from "@ui/features/fog-of-war/PartyVisionSwitch";
import { COMMANDS } from "@ui/features/play-shell/commands";
import { PREFS_KIND, sectionIdProblems } from "@ui/features/play-shell/PreferencesWindow";
import { forClient, localEntries, rankLocal, whenOf } from "@ui/features/play-shell/palette/rank";
import { testCtx } from "@ui/features/play-shell/palette/test-env";
import { createWindowRegistry, windowCommands } from "@ui/features/play-shell/registry";
import { ShellProvider } from "@ui/features/play-shell/ShellContext";
import { createShellController } from "@ui/features/play-shell/shell-store";
import { createLayoutStorage } from "@ui/features/play-shell/storage";
import { SyncContext, type SyncState } from "@ui/sync/store";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createStore } from "zustand";
import { campaignSections } from "../../campaign-sections";
import { dmPrefSections } from "../../pref-sections";
import { settingsTabs } from "../../settings-tabs";
import { PublicCategories } from "../dice-roll-log/PublicCategories";
import { DiagonalRulePanel, diagonalsSection } from "../scene-tools/diagonal-rule-panel";
import { CampaignTab } from "./CampaignTab";
import { settingsCommands } from "./commands";
import { SettingsWindow, sortedTabs } from "./SettingsWindow";
import {
  CAMPAIGN_TAB,
  createSettingsTabStore,
  openSettings,
  settingsTab,
  YOU_TAB,
} from "./tab-store";
import { YOU_KEYWORDS } from "./tabs";
import { type CampaignSection, defineCampaignSection, sectionHeadingId } from "./types";

// The players panel pulls in the DM session, which needs a DOM at import.
mock.module("../campaign-management/PlayersPanel", () => ({ PlayersPanel: () => null }));
const { dmWindows } = await import("../../windows");

// The shell reads the viewport, its title marker takes `document`: stubs do for a static render.
const g = globalThis as { window?: unknown; document?: unknown };
beforeAll(() => {
  g.window = {
    innerWidth: 1440,
    innerHeight: 900,
    addEventListener() {},
    removeEventListener() {},
  };
  g.document = { title: "", hidden: false };
});
afterAll(() => {
  delete g.window;
  delete g.document;
});

const dmYou = (campaignId: string) => ({ campaignId, role: "dm", playerId: null }) as You;

function dmStore(campaignId = "c1"): RecordStore {
  return {
    ...emptyStore(),
    you: dmYou(campaignId),
    records: { campaign: { [campaignId]: { id: campaignId, name: "Curse of the Vale" } } },
  } as RecordStore;
}

function render(node: ReactNode, state = "live"): string {
  const sync = createStore<SyncState>()(
    () =>
      ({
        state,
        store: dmStore(),
        viewAs: { loading: null },
        lazy: lazyAfterSnapshot(0),
        connection: { sendIntent: () => Promise.resolve({}), onEvent: () => () => {} },
      }) as unknown as SyncState,
  );
  return renderToStaticMarkup(
    <SyncContext.Provider value={sync}>
      <TooltipProvider delayDuration={0} skipDelayDuration={0}>
        <ShellProvider registry={createWindowRegistry("dm", [])}>{node}</ShellProvider>
      </TooltipProvider>
    </SyncContext.Provider>,
  );
}

/** Every spec's `prefix:` front matter, lowercased (FR-SHELL-75). */
function specPrefixes(): Set<string> {
  const dir = fileURLToPath(new URL("../../../../../docs/specs/", import.meta.url));
  const out = new Set<string>();
  for (const f of readdirSync(dir, { recursive: true }) as string[]) {
    if (!f.endsWith(".md")) continue;
    const m = /^prefix:\s*([A-Z]+)\s*$/m.exec(readFileSync(path.join(dir, f), "utf8"));
    if (m?.[1]) out.add(m[1].toLowerCase());
  }
  return out;
}

const sectionIds = (html: string) =>
  [...html.matchAll(/data-testid="set-section" data-record-id="([^"]+)"/g)].map((m) => m[1] ?? "");

describe("window (FR-SET-01)", () => {
  test("FR-SET-01 window (DM): shell.prefs, titled Settings; Preferences' sizes, place, restoreOpen false, no launcher (the players': player/features/play-shell/prefs.test.ts)", () => {
    const same = {
      kind: "shell.prefs",
      defaultSize: { w: 360, h: 560 },
      minOpenH: 400,
      minSize: { w: 320, h: 280 },
      defaultPosition: { anchor: "top-right", dx: 12 },
      restoreOpen: false,
    } as const;
    const dm = dmWindows.get(PREFS_KIND);
    expect(dm).toMatchObject({ ...same, title: "Settings" });
    expect(dm?.launcher).toBeUndefined();
  });

  test("FR-SET-01 FR-SET-05 the tab row over the open tab; You holds today's Preferences sections, unchanged", () => {
    settingsTab.bind("c1");
    const html = render(<SettingsWindow tabs={settingsTabs} />);
    expect(html).toContain(`data-testid="set-window" data-value="${CAMPAIGN_TAB}"`);
    const tabs = [...html.matchAll(/data-testid="set-tab" data-value="([^"]+)"/g)].map((m) => m[1]);
    expect(tabs).toEqual(sortedTabs(settingsTabs).map((t) => t.id));
    // Only the shown tab is mounted before a visit.
    expect(html).toContain('data-testid="set-section"');
    expect(html).not.toContain('data-testid="ui-prefs-window"');
    const you = settingsTabs.find((t) => t.id === YOU_TAB);
    expect(you?.sections?.map((s) => s.id)).toEqual(dmPrefSections.map((s) => s.id));
    expect(
      Object.keys(YOU_KEYWORDS).filter((k) => !dmPrefSections.some((s) => s.id === k)),
    ).toEqual([]);
  });
});

/** A section's line; where it depends on the value, for both diagonal rules (5/10/5 first). */
function lines({ line }: CampaignSection): string[] {
  if (typeof line !== "function") return [line ?? ""];
  return ["5-10-5", "5"].map((diagonalRule) =>
    line({
      ...emptyStore(),
      records: { [MAP_SETTINGS_TYPE]: { c1: { id: "c1", diagonalRule } } },
    }),
  );
}

describe("registries (FR-SET-02, -06)", () => {
  test("FR-SET-02 / -06 registries: unique ids with a known spec prefix; this spec's tabs and sections in order", () => {
    const prefixes = specPrefixes();
    expect(prefixes.has("set")).toBe(true);
    expect(sectionIdProblems(campaignSections, prefixes)).toEqual([]);
    expect(sectionIdProblems(settingsTabs, prefixes)).toEqual([]);
    const own = (ids: readonly string[], mine: readonly string[]) =>
      ids.filter((id) => mine.includes(id));
    const tabIds = sortedTabs(settingsTabs).map((t) => t.id);
    expect(own(tabIds, [CAMPAIGN_TAB, YOU_TAB])).toEqual([CAMPAIGN_TAB, YOU_TAB]);
    const mine = [
      "camp.name",
      "camp.features",
      "fog.party-vision",
      "scn.diagonals",
      "dice.public",
      "camp.sounds",
      "camp.reference",
    ];
    expect(own(sectionIds(render(<CampaignTab sections={campaignSections} />)), mine)).toEqual(
      mine,
    );
  });

  test("FR-SET-07 one line each: every section one plain line, every feature its own, at most 120 characters", () => {
    for (const s of campaignSections) {
      if (s.id === "camp.features") continue;
      for (const line of lines(s)) {
        expect(`${s.id}: ${line.length > 0 && line.length <= 120}`).toBe(`${s.id}: true`);
      }
    }
    for (const f of FEATURES) {
      expect(f.description.length > 0 && f.description.length <= 120).toBe(true);
    }
    const html = render(<CampaignTab sections={campaignSections} />);
    const shown = new Set(sectionIds(html));
    for (const s of campaignSections) {
      const line = lines(s)[0];
      // A feature's own section is there only while the feature is on (FR-SET-06 `available`).
      if (s.available && !shown.has(s.id)) continue;
      if (line) expect(html).toContain(line.replaceAll("'", "&#x27;"));
    }
    // Diagonals: the line says what the chosen option means.
    expect(lines(diagonalsSection)).toEqual([
      "Every second diagonal counts 10 ft. Used by the ruler, templates and sight.",
      "Every diagonal counts 5 ft. Used by the ruler, templates and sight.",
    ]);
  });

  test("FR-SET-08 the campaign's name and Rename…; Rename works while disconnected, live controls are off", () => {
    const html = render(<CampaignTab sections={campaignSections} />, "reconnecting");
    const tag = (id: string) => new RegExp(`<[a-z]+[^>]*data-testid="${id}"[^>]*>`).exec(html)?.[0];
    expect(html).toContain("Curse of the Vale</span>");
    expect(tag("set-campaign-rename")).not.toContain('disabled=""');
    expect(tag("camp-feature-switch")).toContain('disabled=""');
  });

  test("SET §11 a section whose `available` throws is left out with a warning; the others stay", () => {
    const warn = console.warn;
    const said: unknown[] = [];
    console.warn = (...a) => void said.push(a[0]);
    try {
      const mk = (id: string, available?: () => boolean) =>
        defineCampaignSection({ id, title: id, order: 1, available, Component: () => null });
      const bad = mk("camp.bad", () => {
        throw new Error("boom");
      });
      expect(sectionIds(render(<CampaignTab sections={[bad, mk("camp.good")]} />))).toEqual([
        "camp.good",
      ]);
      expect(String(said[0])).toContain("camp.bad");
    } finally {
      console.warn = warn;
    }
  });
});

describe("second places (FR-SET-10, -11)", () => {
  test("FR-SET-11 no shared id: the fog bar's, Ruler panel's and Game log's controls beside Settings', all in one page, share no element id and no test ID", () => {
    const both = render(
      <>
        <PartyVisionSwitch disabled={false} />
        <DiagonalRulePanel />
        <PublicCategories testId="dice-settings-category" idPrefix="dice-settings" className="" />
        <CampaignTab sections={campaignSections} />
      </>,
    );
    const ids = [...both.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
    expect(ids).toEqual(expect.arrayContaining(["fog-party-vision", "set-party-vision"]));
    expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
    const count = (testId: string) => both.split(`data-testid="${testId}"`).length - 1;
    for (const id of ["fog-party-vision", "set-party-vision", "scn-diagonal-rule", "set-diagonals"])
      expect(`${id}: ${count(id)}`).toBe(`${id}: 1`);
    expect(count("set-log-category")).toBe(9);
    expect(count("dice-settings-category")).toBe(9);
    // Each inline control is named by its section's heading.
    for (const id of ["fog.party-vision", "scn.diagonals"]) {
      expect(ids).toContain(sectionHeadingId(id));
      expect(both).toContain(`aria-labelledby="${sectionHeadingId(id)}"`);
    }
  });

  test("FR-SET-08 not live: Party vision, Diagonals and the roll kinds are off", () => {
    const html = render(<CampaignTab sections={campaignSections} />, "reconnecting");
    for (const id of ["set-party-vision", "set-diagonals-5", "set-log-category"]) {
      const tag = new RegExp(`<button[^>]*data-testid="${id}"[^>]*>`).exec(html)?.[0];
      expect(tag).toContain('disabled=""');
    }
  });
});

describe("tab memory (FR-SET-03)", () => {
  /** The DM's real windows over a shell controller, as the play page runs them. */
  function shell() {
    const data = new Map<string, string>();
    let you = dmYou("c1");
    const c = createShellController({
      registry: dmWindows,
      storage: createLayoutStorage(() => ({
        getItem: (k) => data.get(k) ?? null,
        setItem: (k, v) => void data.set(k, v),
      })),
      viewport: () => ({ w: 1440, h: 900 }),
      you: () => you,
    });
    const all = new Set(dmWindows.defs.map((d) => d.kind));
    const go = (campaignId: string) => {
      you = dmYou(campaignId);
      c.restore(layoutKey(campaignId, { role: "dm" }));
      settingsTab.bind(campaignId); // the window's companion
    };
    const open = () => c.dispatch({ type: "open", kind: PREFS_KIND, by: "user" }, all);
    const state = () =>
      c.store.getState().windows.find((w) => w.kind === PREFS_KIND)?.state ?? "closed";
    go("c1");
    return { c, all, go, open, state };
  }

  test("FR-SET-03 tab: Campaign first; kept while minimised; a close resets it", () => {
    settingsTab.reset();
    const s = shell();
    s.open();
    expect(settingsTab.get("c1")).toBe(CAMPAIGN_TAB);
    settingsTab.choose("c1", YOU_TAB);
    s.c.dispatch({ type: "minimise", kind: PREFS_KIND }, s.all);
    expect(settingsTab.get("c1")).toBe(YOU_TAB);
    s.open();
    expect(settingsTab.get("c1")).toBe(YOU_TAB);
    s.c.dispatch({ type: "close", kind: PREFS_KIND }, s.all);
    expect(settingsTab.get("c1")).toBe(CAMPAIGN_TAB);
  });

  test("FR-SET-03 tab: a campaign switch closes the window without onClose and resets the tab, also after switching back", () => {
    const s = shell();
    s.open();
    settingsTab.choose("c1", YOU_TAB);
    s.go("c2");
    expect(s.state()).toBe("closed");
    expect(settingsTab.get("c2")).toBe(CAMPAIGN_TAB);
    s.go("c1");
    expect(settingsTab.get("c1")).toBe(CAMPAIGN_TAB);
  });

  test("FR-SET-03 a tab chosen in another campaign never shows, even before the switch is bound; a resync of the same campaign keeps it", () => {
    const store = createSettingsTabStore();
    const opened: string[] = [];
    openSettings(YOU_TAB, { you: dmYou("c1"), open: (k) => void opened.push(k), store });
    expect(opened).toEqual([PREFS_KIND]);
    store.bind("c1");
    expect(store.get("c1")).toBe(YOU_TAB);
    expect(store.get("c2")).toBe(CAMPAIGN_TAB);
  });
});

describe("search (FR-SET-14, -15)", () => {
  const commands = settingsCommands(settingsTabs);
  const list = [...COMMANDS, ...commands];
  const find = (q: string, client: "dm" | "player" = "dm") => {
    const ctx = testCtx({ client });
    return rankLocal(
      localEntries(
        forClient(list, ctx, () => false),
        [],
        ctx,
      ),
      q,
    ).flatMap((s) => s.rows.map((r) => r.title));
  };

  test("FR-SET-14 a command per section: 'Settings: ‹heading›' for every section of both tabs, found by an option's name", () => {
    const titles = commands.map((c) => c.title);
    for (const s of [...campaignSections, ...dmPrefSections]) {
      expect(titles).toContain(`Settings: ${s.title}`);
    }
    expect(find("gems")).toContain("Settings: Optional features");
    expect(find("attack")).toContain("Settings: Rolls players see");
    expect(find("diagonals")).toContain("Settings: Diagonals");
    expect(find("your turn")).toContain("Settings: Alert sounds");
    expect(find("party")).toContain("Settings: Party vision");
    expect(find("rename")).toContain("Settings: Campaign");
    expect(find("log out")).toContain("Settings: Account");
    for (const [query, title] of [
      ["campaign options", "Campaign"],
      ["ruler", "Diagonals"],
      ["5 ft", "Diagonals"],
      ["5/10/5", "Diagonals"],
      ["notes folder", "Reference folder"],
      ["assistant", "Reference folder"],
      ["hide rolls", "Rolls players see"],
    ] as const) {
      expect(`${query}: ${find(query).join(", ")}`).toContain(`Settings: ${title}`);
    }
    expect(commands.every((c) => c.group === "Commands" && c.clients.join() === "dm")).toBe(true);
  });

  test("FR-SET-14 none for players; a tab without sections gets one for itself", () => {
    const ctx = testCtx({ client: "player" });
    expect(forClient(commands, ctx, () => true)).toEqual([]);
    const [own] = settingsCommands([
      { id: "set.later", title: "Later", order: 90, Component: () => null },
    ]);
    expect(own?.title).toBe("Settings: Later");
    const dm = testCtx();
    own?.run(dm);
    expect(dm.calls).toEqual([`open:${PREFS_KIND}`]);
    expect(dm.sent).toEqual([]);
    settingsTab.reset();
  });

  test("FR-SET-14 running one shows its tab and opens the window; it sends nothing", () => {
    const ctx = testCtx();
    const you = commands.find((c) => c.title === "Settings: Layout");
    expect(you && whenOf(you, ctx)).toBe(true);
    you?.run(ctx);
    expect(ctx.calls).toEqual([`open:${PREFS_KIND}`]);
    expect(ctx.sent).toEqual([]);
    expect(settingsTab.get("c1")).toBe(YOU_TAB);
    settingsTab.reset();
  });

  test("FR-SET-15 a window's commands reach the palette's list: no keys, ids unique across both sources", () => {
    const own = windowCommands(dmWindows);
    expect(own.map((c) => c.id)).toEqual(commands.map((c) => c.id));
    expect(own.some((c) => c.keys)).toBe(false);
    const ids = [...COMMANDS, ...own].map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
