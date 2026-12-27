// The walking speed the DM last used (FR-WALK-03), remembered per browser, never sent by itself.
import { WALK_SPEED } from "@shared/walks/schemas";
import { create } from "zustand";

const KEY = "pp.walk.v1.speed";

type SpeedStorage = Pick<Storage, "getItem" | "setItem">;

const browserStorage = (): SpeedStorage | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

/** Anything unreadable or out of range → the default. */
export function loadSpeed(storage: SpeedStorage | null = browserStorage()): number {
  try {
    const v = Number(storage?.getItem(KEY) ?? Number.NaN);
    return v >= WALK_SPEED.min && v <= WALK_SPEED.max ? v : WALK_SPEED.default;
  } catch {
    return WALK_SPEED.default;
  }
}

export const useWalkSpeed = create<{ speed: number; set(speed: number): void }>((set) => ({
  speed: loadSpeed(),
  set(speed) {
    try {
      browserStorage()?.setItem(KEY, String(speed));
    } catch {
      // Blocked storage: it still holds for this page.
    }
    set({ speed });
  },
}));

export const speedLabel = (speed: number): string => `${speed}×`;
