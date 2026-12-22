// The reminder at the end of `bun run check` (product-updates FR-UPD-21).
const APP = /^src\/(client|server|shared)\//;
const TEST = /\.(test|bench)\.tsx?$/;

export const UPDATE_NOTE =
  "note: no product update in this branch. If people will notice the change, add updates/<date>-<slug>.json (AGENTS §9.8).";

/** The reminder when app code changed and no update was added, else null. Posix paths. */
export function updateNote(changed: string[], added: string[]): string | null {
  if (added.some((f) => /^updates\/[^/]+\.json$/.test(f))) return null;
  return changed.some((f) => APP.test(f) && !TEST.test(f)) ? UPDATE_NOTE : null;
}
