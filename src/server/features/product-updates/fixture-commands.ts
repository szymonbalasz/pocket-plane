// Internal command for the fixture loader only (no route, no WS intent; as strongholds'): start
// steps don't run while fixtures load, so this writes first runs at the fixture's own time, and the
// mark that says the feature has run before (product-updates §13).
import { UpdateId } from "@shared/product-updates/schemas";
import { z } from "zod";
import { defineCommand } from "../../commands/commands";
import { productUpdateRun } from "../../db/schema";
import { setMark } from "./runs";

export const seedRuns = defineCommand({
  name: "upd.seedRuns",
  input: z.strictObject({ ids: z.array(UpdateId).min(1).max(20) }),
  execute({ ids }, { tx, ctx }) {
    const firstRunAt = ctx.clock.iso();
    for (const updateId of ids) tx.insert(productUpdateRun).values({ updateId, firstRunAt }).run();
    setMark(tx, firstRunAt);
  },
});
