import { defineBundle } from "@server/features/fixtures-adapters/fixture-types";

/**
 * UPD §13: `base` + `player-2` and Mira; two updates first run 40 and 10 days ago, a two-hour
 * session 3 days ago, a hidden DM roll yesterday. The other three updates of `fixtures/updates/`
 * first run at the server's start. Load and start with `PP_TEST_MODE=1`.
 */
export default defineBundle({
  name: "product-updates",
  includes: ["base"],
  fixtures: [
    "player-2",
    "char-mira",
    "upd-runs-oldest",
    "upd-runs-older",
    "upd-session-open",
    "upd-session-close",
    "upd-prep",
  ],
});
