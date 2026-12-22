import { defineBundle } from "@server/features/fixtures-adapters/fixture-types";

/** `settings` under its own name for `e2e/settings.e2e.ts` (it flips options and switches campaign). */
export default defineBundle({ name: "settings-e2e", includes: ["settings"], fixtures: [] });
