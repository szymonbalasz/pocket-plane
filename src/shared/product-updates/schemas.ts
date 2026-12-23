// Product updates on the wire (product-updates §8, §9): the DM's list (`GET /api/updates`), the
// `upd.show` intent and the payload of the `product-updates` notification, which is all a player
// ever gets of them (FR-UPD-19). The files' own rules are in `update-file.ts`, for the server only.
import { z } from "zod";

export const PRODUCT_UPDATES_KIND = "product-updates";
export const UPD_SHOW_INTENT = "upd.show";

export const UPDATE_ID_MAX = 60;
export const UPDATE_TITLE_MAX = 60;
export const UPDATE_TEXT_MAX = 160;
/** Title and text together, as JSON stores them (UTF-8, escapes counted, without the quotes). */
export const UPDATE_BYTES_MAX = 260;
/** FR-UPD-16: updates in one Show, and the bytes its notification may hold. */
export const SHOW_MAX = 20;
export const SHOW_PAYLOAD_BYTES_MAX = 6 * 1024;
/** Updates in one `GET /api/updates`, newest first. */
export const UPDATES_LIST_MAX = 500;

const ID = /^(\d{4}-\d{2}-\d{2})-[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** A day the calendar has: 2026-02-30 is not one. */
function realDate(day: string): boolean {
  const t = Date.parse(`${day}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().startsWith(day);
}

/** The update's own date, from its id ("2026-12-20-encounter-folders" → "2026-12-20"). */
export const updateDate = (id: string): string => id.slice(0, 10);

/** FR-UPD-01: `<yyyy-mm-dd>-<slug>`, kebab-case, a real date. */
export const UpdateId = z
  .string()
  .max(UPDATE_ID_MAX, { message: `the name is over ${UPDATE_ID_MAX} characters` })
  .regex(ID, { message: "the name must read <yyyy-mm-dd>-<slug>, in small letters and dashes" })
  .refine((id) => !ID.test(id) || realDate(updateDate(id)), {
    message: "the name's date doesn't exist",
  });

export const UpdateKind = z.enum(["new", "changed"], {
  message: 'kind must be "new" or "changed"',
});
export type UpdateKind = z.infer<typeof UpdateKind>;
export const UpdateAudience = z.enum(["all", "dm"], { message: 'audience must be "all" or "dm"' });
export type UpdateAudience = z.infer<typeof UpdateAudience>;

/** FR-UPD-16: the notification's payload, the texts as they read when shown (OQ-UPD-05). */
export const ShownUpdate = z.strictObject({
  title: z.string().min(1).max(UPDATE_TITLE_MAX),
  text: z.string().min(1).max(UPDATE_TEXT_MAX),
  kind: UpdateKind,
});
export type ShownUpdate = z.infer<typeof ShownUpdate>;
export const ProductUpdatesPayload = z.strictObject({
  updates: z.array(ShownUpdate).min(1).max(SHOW_MAX),
});
export type ProductUpdatesPayload = z.infer<typeof ProductUpdatesPayload>;

export const ShowUpdatesInput = z.strictObject({
  ids: z
    .array(UpdateId)
    .min(1)
    .max(SHOW_MAX)
    .refine((ids) => new Set(ids).size === ids.length, { message: "The same update twice" }),
});
export interface ShowUpdatesResult {
  notificationId: string;
}

/** One row of the DM's list. */
export interface UpdateRow extends ShownUpdate {
  id: string;
  audience: UpdateAudience;
  /** When this server first ran it (FR-UPD-06, -07), and that day by the server's clock. */
  firstRunAt: string;
  firstRunDay: string;
}

/** FR-SESS-20: the stored session "Since Session 38" counts from, and the time it starts after. */
export interface LastSession {
  name: string;
  date: string;
  /** The last line players saw in it; none = the end of its date, on the server. */
  to: string;
}

export interface UpdatesResponse {
  updates: UpdateRow[];
  lastSession: LastSession | null;
}

/** The notification's line: "What's new: 5 updates", or the title when there is one (FR-UPD-18). */
export const shownText = (updates: readonly { title: string }[]): string =>
  updates.length === 1
    ? `What's new: ${updates[0]!.title}`
    : `What's new: ${updates.length} updates`;
