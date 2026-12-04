// FR-CAMP-52–56: the campaign's reference folder, a DM-only pointer to a folder on the server's
// machine (quests, monsters, notes…) that agents read for context. The app stores the path only:
// it never reads, copies or serves the folder (ADR-0007). Never on a sync record: `campaign` is
// `full` for players, so the path travels only on the DM's REST list.
import { z } from "zod";
import { CampaignSummary } from "./schemas";

// biome-ignore lint/suspicious/noControlCharactersInRegex: rejecting control characters is the point (CAMP §11).
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;

/**
 * Absolute on Windows (`D:\…`, `D:/…`, UNC `\\server\share`) or POSIX (`/…`), whatever the OS the
 * check runs on: `@shared` may import zod only, and CI runs on Linux.
 */
const ABSOLUTE = /^(?:[A-Za-z]:[\\/]|\\\\[^\\]|\/)/;

export const REFERENCE_DIR_MAX = 1024;

/** Trimmed, and one pair of surrounding double quotes dropped (Windows "Copy as path"). */
const unquote = (raw: string) => {
  const s = raw.trim();
  return s.length >= 2 && s.startsWith('"') && s.endsWith('"') ? s.slice(1, -1).trim() : s;
};

/** FR-CAMP-52: trimmed and unquoted, 1–1024 chars, no control chars, an absolute path. */
export const ReferenceDir = z
  .string()
  .refine((s) => !CONTROL.test(s), { message: "Folder must not contain control characters" })
  .transform(unquote)
  .refine((s) => s.length >= 1, { message: "Folder is required" })
  .refine((s) => [...s].length <= REFERENCE_DIR_MAX, {
    message: `Folder must be at most ${REFERENCE_DIR_MAX} characters`,
  })
  .refine((s) => ABSOLUTE.test(s), {
    message: "Use a full path, like D:\\Campaigns\\Quests or /home/dm/quests",
  });

/** FR-CAMP-53: `PUT /api/campaigns/:id/reference-dir`; `null` clears. */
export const SetReferenceDirBody = z.strictObject({ dir: ReferenceDir.nullable() });
export type SetReferenceDirBody = z.infer<typeof SetReferenceDirBody>;

/**
 * FR-CAMP-54: one row of the DM's `GET /api/campaigns`. `referenceDir` and `referenceFound` only
 * when a folder is set; `referenceFound` = it is a folder the server can see, checked at read time.
 */
export const CampaignListItem = CampaignSummary.extend({
  referenceDir: z.string().optional(),
  referenceFound: z.boolean().optional(),
});
export type CampaignListItem = z.infer<typeof CampaignListItem>;
