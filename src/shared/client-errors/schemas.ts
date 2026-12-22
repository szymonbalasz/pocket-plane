// `POST /api/client-errors` (protocol §216, #489): an error in someone's browser, for the server log.
import { z } from "zod";

export const MAX_ERROR_MESSAGE = 500;
export const MAX_ERROR_STACK = 4_000;
export const MAX_ERROR_WHERE = 80;
/** Reports one person may send a minute; the client keeps to it too. */
export const CLIENT_ERRORS_PER_MINUTE = 10;

export const ClientErrorReport = z.strictObject({
  client: z.enum(["dm", "player"]),
  /** The part that failed: `map`, `window <kind>`, `page`, `script`, `promise`, … */
  where: z.string().min(1).max(MAX_ERROR_WHERE),
  message: z.string().min(1).max(MAX_ERROR_MESSAGE),
  stack: z.string().max(MAX_ERROR_STACK).optional(),
});
export type ClientErrorReport = z.infer<typeof ClientErrorReport>;
