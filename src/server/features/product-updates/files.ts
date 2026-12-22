// The update files (FR-UPD-06, -08): read once, at start, from the checkout the server runs from.
// Nothing here may stop the server: what can't be read is left out with one warning.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { type ProductUpdate, parseUpdateFile } from "@shared/product-updates/update-file";
import type { Config } from "../../config";
import type { Logger } from "../../log";

/** `updates/`; in test mode the five of `fixtures/updates/`, so tests don't move with the repo. */
export const updatesDir = (config: Pick<Config, "root" | "testMode">): string =>
  config.testMode
    ? path.join(config.root, "fixtures", "updates")
    : path.join(config.root, "updates");

export function readUpdateFiles(dir: string, log: Logger): ProductUpdate[] {
  let names: string[];
  try {
    names = readdirSync(dir)
      .filter((n) => !n.startsWith("."))
      .sort();
  } catch (err) {
    log.warn(`product updates: can't read ${dir} (${(err as Error).message}); none are listed`);
    return [];
  }
  const updates: ProductUpdate[] = [];
  for (const name of names) {
    try {
      const r = parseUpdateFile(name, readFileSync(path.join(dir, name), "utf8"));
      if (r.ok) updates.push(r.update);
      else log.warn(`product updates: ${name} left out: ${r.reason}`);
    } catch (err) {
      log.warn(`product updates: ${name} left out: ${(err as Error).message}`);
    }
  }
  return updates;
}
