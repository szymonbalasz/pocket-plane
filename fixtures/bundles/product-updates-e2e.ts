import { defineBundle } from "@server/features/fixtures-adapters/fixture-types";

/** e2e alias for product-updates.e2e.ts (UPD §13): state-changing specs never share a server. */
export default defineBundle({
  name: "product-updates-e2e",
  includes: ["product-updates"],
  fixtures: [],
});
