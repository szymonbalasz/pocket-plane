// Walks (WALK, ADR proposed-walks): the DM sends miniatures or tokens along a path and the server
// walks them there.
import { WALK_LEG_SIGNAL, WALK_TYPE, WalkLeg, WalkRecord } from "@shared/walks/schemas";
import { walk } from "../../db/schema";
import type { Feature } from "../../services";
import { defineRecordType } from "../../ws/records";
import { defineServerSignal } from "../../ws/signals";
import { tokenHooksOf } from "../scenes-map/token-hooks";
import {
  leaveWalk,
  pauseWalk,
  resumeWalk,
  setWalkSpeed,
  startWalk,
  stepWalkCommand,
  stopWalk,
} from "./commands";
import { campaignWalks } from "./rows";
import { WalkRunner } from "./runner";

export const walkLegSignal = defineServerSignal({ name: WALK_LEG_SIGNAL, schema: WalkLeg });

export const walks: Feature = {
  name: "walks",
  register(r) {
    const s = r.services;
    r.recordType(
      defineRecordType<WalkRecord>({
        type: WALK_TYPE,
        scope: "campaign",
        // FR-WALK-09: the path would tell players where they are going.
        audience: "dm",
        schema: WalkRecord,
        idOf: (w) => w.id,
        campaignOf: (w) => w.campaignId,
        visibility: () => "hidden",
        snapshot: ({ db }, v) => campaignWalks(db, v.campaignId),
      }),
    );
    for (const c of [pauseWalk, resumeWalk, stopWalk]) r.command(c, { intent: true });
    r.command(startWalk, { intent: true });
    r.command(setWalkSpeed, { intent: true });
    r.command(leaveWalk, { intent: true });
    r.command(stepWalkCommand(tokenHooksOf(s)));
    s.signals.registerServer(walkLegSignal);
    const runner = new WalkRunner(s);
    r.listener("walks.runner", (e) => runner.listen(e));
    // FR-WALK-13: after a restart they wait where they stood until the DM presses Resume.
    r.onStart("walks.pause", (sv) => {
      sv.db.update(walk).set({ state: "paused" }).run();
    });
  },
};
