// `GET /api/updates` (product-updates §9), mounted at /api: the DM secret only. A player link gets
// 401 (FR-UPD-19): players read what was shown to them, never the list.
import { Hono } from "hono";
import { dmOnly, errorResponse } from "../../http";
import type { Services } from "../../services";
import { updateFiles } from "./index";
import { listUpdates } from "./list";

export function productUpdateRoutes(s: Services) {
  return new Hono().get("/updates", dmOnly(s), (c) => {
    try {
      c.header("Cache-Control", "no-store");
      return c.json(listUpdates(s, updateFiles(s)), 200);
    } catch (err) {
      return errorResponse(c, err, s);
    }
  });
}
