import { expect, test } from "bun:test";
import { RelinkSessionIntent, SessionDaysResult } from "./schemas";

test("FR-SESS-13 relink names exactly one thing, and always a target or null", () => {
  const ok = (x: unknown) => RelinkSessionIntent.safeParse(x).success;
  expect(ok({ loot: "l", sessionId: "s" })).toBe(true);
  expect(ok({ fight: "f", sessionId: null })).toBe(true);
  expect(ok({ day: "2026-12-06", sessionId: "s" })).toBe(true);
  expect(ok({ day: "2026-02-30", sessionId: "s" })).toBe(false);
  expect(ok({ loot: "l", fight: "f", sessionId: "s" })).toBe(false);
  expect(ok({ sessionId: "s" })).toBe(false);
  expect(ok({ loot: "l" })).toBe(false);
});

test("sessions.days answers days, and says when the upgrade failed", () => {
  const days = [{ day: "2026-12-10", lines: 14, players: 0 }];
  expect(SessionDaysResult.safeParse({ days }).success).toBe(true);
  expect(SessionDaysResult.safeParse({ days, upgradeFailed: true }).success).toBe(true);
  expect(SessionDaysResult.safeParse({ days, upgradeFailed: false }).success).toBe(false);
});
