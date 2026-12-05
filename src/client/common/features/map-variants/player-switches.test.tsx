// Player switches on the DM client (MVAR §6.2, §13 unit (client), FR-MVAR-29): the label and count,
// the top-bar "Players see" button (static render: label, tint, nothing without a scene), its four
// Switches (state, disabled while not live, one intent per change), the top-bar slot and the
// palette's Players: show / hide ‹category› commands for the viewed scene.
import { afterEach, describe, expect, test } from "bun:test";
import { emptyStore } from "@shared/protocol/store";
import type { SceneRecord } from "@shared/scenes-map/schemas";
import { renderToStaticMarkup } from "react-dom/server";
import { TooltipProvider } from "../../components/ui/overlays";
import type { CommandCtx } from "../play-shell/palette/types";
import { TOP_BAR_ITEMS, topBarItemsFor, topBarItemWidth } from "../play-shell/top-bar-items";
import { setViewedScene } from "./logic";
import { PLAYERS_SEE_TOP_W, PlayersSeeSwitches, PlayersSeeView } from "./PlayersSee";
import { anyOff, onCount, playersSeeLabel, playersSeeShort, switchInput } from "./player-switches";
import { PLAYER_SWITCH_COMMANDS } from "./switch-commands";
import { sceneWith } from "./test-kit";

afterEach(() => setViewedScene(null));

const scene = (s: Partial<SceneRecord> = {}): SceneRecord => ({ ...sceneWith([]), ...s });
const tip = (node: React.ReactNode) =>
  renderToStaticMarkup(
    <TooltipProvider delayDuration={0} skipDelayDuration={0}>
      {node}
    </TooltipProvider>,
  );
const button = (s: SceneRecord | null, live = true) =>
  tip(<PlayersSeeView scene={s} live={live} onSet={() => {}} />);
const trigger = (html: string) =>
  html.match(/<button[^>]*data-testid="mvar-switches"[^>]*>/)?.[0] ?? "";
const switchTag = (html: string, k: string) =>
  html.match(
    new RegExp(`<button[^>]*data-testid="mvar-switch"[^>]*data-value="${k}"[^>]*>`),
  )?.[0] ??
  html.match(
    new RegExp(`<button[^>]*data-value="${k}"[^>]*data-testid="mvar-switch"[^>]*>`),
  )?.[0] ??
  "";

describe("FR-MVAR-29 Players see (DM)", () => {
  test("FR-MVAR-29 label: all four on → 'Players see: all'; else the count of four", () => {
    expect(playersSeeLabel(scene())).toBe("Players see: all");
    expect(playersSeeShort(scene())).toBe("all");
    const two = scene({ playersFog: false, playersProps: false });
    expect(onCount(two)).toBe(2);
    expect(playersSeeLabel(two)).toBe("Players see: 2 / 4");
    expect(playersSeeShort(two)).toBe("2/4");
    const none = scene({
      playersFog: false,
      playersTokens: false,
      playersProps: false,
      playersStructure: false,
    });
    expect(playersSeeLabel(none)).toBe("Players see: 0 / 4");
    expect(anyOff(scene())).toBe(false);
    expect(anyOff(two)).toBe(true);
    expect(switchInput("s1", "tokens", false)).toEqual({ sceneId: "s1", tokens: false });
  });

  test("FR-MVAR-29 the button: named by the label, tinted while a switch is off; nothing without a viewed scene", () => {
    expect(button(null)).toBe("");
    const all = trigger(button(scene()));
    expect(all).toContain('aria-label="Players see: all"');
    expect(all).toContain('data-off="false"');
    expect(all).not.toContain("text-primary");
    const off = trigger(button(scene({ playersTokens: false })));
    expect(off).toContain('aria-label="Players see: 3 / 4"');
    expect(off).toContain('data-off="true"');
    expect(off).toContain("text-primary");
  });

  test("FR-MVAR-29 the four Switches in order with their state; disabled while not live", () => {
    const html = tip(
      <PlayersSeeSwitches scene={scene({ playersFog: false })} live onSet={() => {}} />,
    );
    const order = [...html.matchAll(/data-value="(\w+)"/g)].map((m) => m[1]);
    expect(order).toEqual(["fog", "tokens", "props", "structure"]);
    expect(switchTag(html, "fog")).toContain('data-state="unchecked"');
    expect(switchTag(html, "tokens")).toContain('data-state="checked"');
    expect(html).toContain("Players see: 3 / 4");
    expect(switchTag(html, "tokens")).not.toContain(' disabled=""');
    const offline = tip(<PlayersSeeSwitches scene={scene()} live={false} onSet={() => {}} />);
    expect(switchTag(offline, "props")).toContain(' disabled=""');
  });

  test("FR-MVAR-29 top-bar slot: DM only, 40 px, after the Map select", () => {
    const dm = topBarItemsFor("dm", TOP_BAR_ITEMS);
    expect(dm.map((t) => t.id)).toEqual([
      "pause",
      "view-as",
      "mvar-map",
      "mvar-players",
      "palette",
    ]);
    const item = dm.find((t) => t.id === "mvar-players");
    expect(item ? topBarItemWidth(item, { w: 1280, h: 720 }) : 0).toBe(PLAYERS_SEE_TOP_W);
    expect(topBarItemsFor("player", TOP_BAR_ITEMS).some((t) => t.id === "mvar-players")).toBe(
      false,
    );
  });

  test("FR-MVAR-29 palette: Players: hide / show ‹category› for the viewed scene; one intent each; none without a scene", async () => {
    const sent: unknown[] = [];
    const ctx = {
      client: "dm",
      store: emptyStore(),
      live: true,
      send: async (name: string, payload: unknown) => {
        sent.push([name, payload]);
        return undefined;
      },
    } as unknown as CommandCtx;
    const rows = () =>
      PLAYER_SWITCH_COMMANDS.map((c) => ({ title: c.title, when: c.when?.(ctx) })).filter(
        (r) => r.when !== false,
      );
    expect(rows()).toEqual([]);
    setViewedScene(scene({ playersTokens: false }));
    expect(rows()).toEqual([
      { title: "Players: hide fog", when: true },
      { title: "Players: show tokens", when: true },
      { title: "Players: hide props", when: true },
      { title: "Players: hide structure", when: true },
    ]);
    expect(PLAYER_SWITCH_COMMANDS.every((c) => c.clients.join() === "dm")).toBe(true);
    await PLAYER_SWITCH_COMMANDS[1]?.run(ctx);
    await PLAYER_SWITCH_COMMANDS[3]?.run(ctx);
    expect(sent).toEqual([
      ["map.setPlayerSwitches", { sceneId: "s1", tokens: true }],
      ["map.setPlayerSwitches", { sceneId: "s1", structure: false }],
    ]);
    expect(PLAYER_SWITCH_COMMANDS[0]?.when?.({ ...ctx, live: false })).toBe("Not connected");
  });
});
