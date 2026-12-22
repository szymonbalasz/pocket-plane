// `upd.show` (FR-UPD-16): the DM sends ids only; the server looks each update up in what it read at
// start, so no text comes from a client and a DM-only update can't be shown.
import {
  PRODUCT_UPDATES_KIND,
  ShowUpdatesInput,
  type ShowUpdatesResult,
  shownText,
  UPD_SHOW_INTENT,
} from "@shared/product-updates/schemas";
import { defineCommand } from "../../commands/commands";
import { invalid, notFound } from "../../commands/errors";
import { notify } from "../notifications";
import { type UpdateFiles, updateRows } from "./list";

export const showCommand = (files: () => UpdateFiles) =>
  defineCommand({
    name: UPD_SHOW_INTENT,
    input: ShowUpdatesInput,
    execute({ ids }, env): ShowUpdatesResult {
      const wanted = new Set(ids);
      const rows = updateRows(env.tx, files()).filter((r) => wanted.has(r.id));
      if (rows.length < wanted.size) throw notFound("That update isn't in the list any more");
      if (rows.some((r) => r.audience === "dm")) {
        throw invalid("An update for the DM only can't be shown to players");
      }
      const updates = rows.map(({ title, text, kind }) => ({ title, text, kind }));
      const notificationId = notify(env, {
        kind: PRODUCT_UPDATES_KIND,
        audience: "all",
        text: shownText(updates),
        payload: { updates },
      });
      return { notificationId };
    },
  });
