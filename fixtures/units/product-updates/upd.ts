const HOUR = 60;
const DAY = 24 * HOUR;

/** UPD §13 `product-updates`: when each part ran, minutes before the load (`agoMinutes`). */
export const UPD_AGO = {
  oldest: 40 * DAY,
  older: 10 * DAY,
  session: { open: 3 * DAY + 2 * HOUR, close: 3 * DAY },
  prep: DAY,
} as const;

/** The five files of `fixtures/updates/` (read in test mode instead of `updates/`). */
export const UPD = {
  oldest: "2026-01-10-ink-trails",
  older: "2026-01-20-louder-bells",
  /** These three first run at the server's start: since the last session. */
  seals: "2026-01-28-wax-seals",
  dmOnly: "2026-01-29-obsidian-lantern",
  doors: "2026-01-30-quieter-doors",
  /** In no player frame, ack, snapshot, notification or bundle. */
  secret: "Obsidian lantern",
} as const;
