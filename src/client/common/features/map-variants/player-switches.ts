// Player switches on the DM client (MVAR §6.2, FR-MVAR-29): the pure rules the top-bar "Players
// see" button and the palette commands share. Each change is one `map.setPlayerSwitches`; the
// server decides and enforces (ADR-0082). The switches ride the DM scene record only.
import { PLAYER_SWITCHES, type PlayerSwitch, type SceneRecord } from "@shared/scenes-map/schemas";

/** The four switches as the UI names them, in the spec's order (FR-MVAR-29). */
export const SWITCH_LABELS: Record<PlayerSwitch, string> = {
  fog: "Fog",
  tokens: "Tokens",
  props: "Props",
  structure: "Structure",
};

type Switches = Pick<
  SceneRecord,
  "playersFog" | "playersTokens" | "playersProps" | "playersStructure"
>;

const FIELD: Record<PlayerSwitch, keyof Switches> = {
  fog: "playersFog",
  tokens: "playersTokens",
  props: "playersProps",
  structure: "playersStructure",
};

/** One switch of a scene (on = players see that category). */
export const switchOn = (s: Switches, k: PlayerSwitch): boolean => s[FIELD[k]] !== false;

/** How many of the four are on. */
export const onCount = (s: Switches): number =>
  PLAYER_SWITCHES.filter((k) => switchOn(s, k)).length;

/** Any switch off (the Scenes row's eye-off icon, the button's tint). */
export const anyOff = (s: Switches): boolean => onCount(s) < PLAYER_SWITCHES.length;

/** FR-MVAR-29: "Players see: all" or "Players see: 2 / 4". */
export function playersSeeLabel(s: Switches): string {
  const n = onCount(s);
  return n === PLAYER_SWITCHES.length
    ? "Players see: all"
    : `Players see: ${n} / ${PLAYER_SWITCHES.length}`;
}

/** The button's short text: "all" or "2/4" (the full label is its Tooltip and name). */
export function playersSeeShort(s: Switches): string {
  const n = onCount(s);
  return n === PLAYER_SWITCHES.length ? "all" : `${n}/${PLAYER_SWITCHES.length}`;
}

/** `map.setPlayerSwitches` input for one switch. */
export const switchInput = (sceneId: string, k: PlayerSwitch, on: boolean) => ({
  sceneId,
  [k]: on,
});
