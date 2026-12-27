// Picking where a walk goes (FR-WALK-01, -02), shared by both canvases: a tool off the rail, picked by
// the menu's **Walk to…**. A click sets off to that point; a Ctrl- or Shift-click adds a stop on the
// way and keeps picking; Go or Enter sets off to the last stop. Esc and Cancel drop it. A point
// where someone of the group wouldn't fit is no target. DOM-free for `bun test`.
import {
  StartWalkInput,
  WALK_INTENTS,
  WALK_POINTS_MAX,
  type WalkKind,
  type WalkPoint,
} from "@shared/walks/schemas";
import { create } from "zustand";
import { toastReject } from "../scenes-map/intents";
import { useWalkSpeed } from "./speed";

export const WALK_TOOL_ID = "walk";

type Send = (name: string, input: unknown) => Promise<unknown>;

export interface WalkPickState {
  kind: WalkKind;
  /** The overview or battle scene; null = no pick. */
  sceneId: string | null;
  memberIds: readonly string[];
  /** Who walks, for the panel. */
  label: string;
  stops: readonly WalkPoint[];
  /** The point under the pointer, if they could walk there. */
  hover: WalkPoint | null;
}

const IDLE: WalkPickState = {
  kind: "overview",
  sceneId: null,
  memberIds: [],
  label: "",
  stops: [],
  hover: null,
};

export const useWalkPick = create<WalkPickState>(() => IDLE);

export const beginPick = (p: Pick<WalkPickState, "kind" | "sceneId" | "memberIds" | "label">) =>
  useWalkPick.setState({ ...IDLE, ...p });

export const dropPick = () => useWalkPick.setState(IDLE);

const same = (a: WalkPoint | null | undefined, b: WalkPoint | null | undefined) =>
  a?.x === b?.x && a?.y === b?.y;

export function hoverPick(at: WalkPoint | null): void {
  if (!same(useWalkPick.getState().hover, at)) useWalkPick.setState({ hover: at });
}

/** Sends the walk; the pick is over either way. */
function go(send: Send, path: readonly WalkPoint[]): void {
  const { kind, sceneId, memberIds } = useWalkPick.getState();
  dropPick();
  const speed = useWalkSpeed.getState().speed;
  const input = StartWalkInput.parse({ kind, sceneId, memberIds, path, speed });
  send(WALK_INTENTS.start, input).catch(toastReject);
}

/** A press at `at` (null: nobody can stand there). True: the walk set off. */
export function pressPick(at: WalkPoint | null, addStop: boolean, send: Send): boolean {
  const { stops } = useWalkPick.getState();
  if (!at) return false;
  const path = same(stops.at(-1), at) ? stops : [...stops, at];
  if (addStop && path.length < WALK_POINTS_MAX) {
    useWalkPick.setState({ stops: path, hover: null });
    return false;
  }
  go(send, path);
  return true;
}

/** Go / Enter: to the last stop. False with no stop yet. */
export function goPick(send: Send): boolean {
  const { stops } = useWalkPick.getState();
  if (stops.length === 0) return false;
  go(send, stops);
  return true;
}

/** Backspace: the last stop is taken back. */
export const undoStop = () => useWalkPick.setState((s) => ({ stops: s.stops.slice(0, -1) }));

/** "Mira", "Mira and Thorn", "Mira +2". */
export function groupLabel(names: readonly string[]): string {
  const [a = "Someone", b] = names.map((n) => n.trim() || "Someone");
  if (names.length <= 1) return a;
  return names.length === 2 ? `${a} and ${b}` : `${a} +${names.length - 1}`;
}
