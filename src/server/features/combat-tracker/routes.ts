// REST for encounters (CBT §9, protocol §21). Mounted at /api. DM only; no GET but Magic
// Resistance (FR-AREA-14): the rest is in the snapshot.
import {
  CreateEncounterBody,
  CreateEncounterFolderBody,
  type EncounterFolderRecord,
  EncounterSceneBody,
  MoveEncounterListBody,
  RenameEncounterFolderBody,
} from "@shared/combat-tracker/encounter-list";
import { EncounterBody, type EncounterRecord } from "@shared/combat-tracker/schemas";
import { Hono } from "hono";
import {
  type DmCampaignEnv,
  dmActor,
  dmCampaign,
  dmOnly,
  errorResponse,
  jsonBody,
} from "../../http";
import type { Services } from "../../services";
import { ENCOUNTER_LIST_REST } from "./encounter-list";
import { ENCOUNTER_REST } from "./encounters";
import { magicResistantCombatants } from "./magic-resistance";

export function encounterRoutes(s: Services) {
  return (
    new Hono<DmCampaignEnv>()
      .post("/encounters", dmOnly(s), dmCampaign(s), jsonBody(CreateEncounterBody), (c) => {
        try {
          const encounter = s.commands.run(ENCOUNTER_REST.create, c.req.valid("json"), {
            actor: dmActor(c.get("campaignId")),
          }) as EncounterRecord;
          return c.json({ encounter }, 201);
        } catch (err) {
          return errorResponse(c, err, s);
        }
      })
      .put("/encounters/:id", dmOnly(s), dmCampaign(s), jsonBody(EncounterBody), (c) => {
        try {
          const input = { ...c.req.valid("json"), id: c.req.param("id") };
          const encounter = s.commands.run(ENCOUNTER_REST.update, input, {
            actor: dmActor(c.get("campaignId")),
          }) as EncounterRecord;
          return c.json({ encounter }, 200);
        } catch (err) {
          return errorResponse(c, err, s);
        }
      })
      .delete("/encounters/:id", dmOnly(s), dmCampaign(s), (c) => {
        try {
          s.commands.run(
            ENCOUNTER_REST.delete,
            { id: c.req.param("id") },
            { actor: dmActor(c.get("campaignId")) },
          );
          return c.body(null, 204);
        } catch (err) {
          return errorResponse(c, err, s);
        }
      })
      // FR-AREA-14: the monsters whose saves against a spell get advantage by default.
      .get("/encounters/:id/magic-resistance", dmOnly(s), dmCampaign(s), (c) => {
        try {
          const combatantIds = magicResistantCombatants(
            s.db,
            c.get("campaignId"),
            c.req.param("id"),
          );
          return c.json({ combatantIds }, 200);
        } catch (err) {
          return errorResponse(c, err, s);
        }
      })
      // FR-CBT-186: a planned copy.
      .post("/encounters/:id/duplicate", dmOnly(s), dmCampaign(s), (c) => {
        try {
          const encounter = s.commands.run(
            ENCOUNTER_LIST_REST.duplicate,
            { id: c.req.param("id") },
            { actor: dmActor(c.get("campaignId")) },
          ) as EncounterRecord;
          return c.json({ encounter }, 201);
        } catch (err) {
          return errorResponse(c, err, s);
        }
      })
      // FR-CBT-187: a planned encounter's scene link.
      .put("/encounters/:id/scene", dmOnly(s), dmCampaign(s), jsonBody(EncounterSceneBody), (c) => {
        try {
          const input = { ...c.req.valid("json"), id: c.req.param("id") };
          const encounter = s.commands.run(ENCOUNTER_LIST_REST.setScene, input, {
            actor: dmActor(c.get("campaignId")),
          }) as EncounterRecord;
          return c.json({ encounter }, 200);
        } catch (err) {
          return errorResponse(c, err, s);
        }
      })
      // FR-CBT-183: folders.
      .post(
        "/encounter-folders",
        dmOnly(s),
        dmCampaign(s),
        jsonBody(CreateEncounterFolderBody),
        (c) => {
          try {
            const encounterFolder = s.commands.run(
              ENCOUNTER_LIST_REST.createFolder,
              c.req.valid("json"),
              { actor: dmActor(c.get("campaignId")) },
            ) as EncounterFolderRecord;
            return c.json({ encounterFolder }, 201);
          } catch (err) {
            return errorResponse(c, err, s);
          }
        },
      )
      .patch(
        "/encounter-folders/:id",
        dmOnly(s),
        dmCampaign(s),
        jsonBody(RenameEncounterFolderBody),
        (c) => {
          try {
            const input = { ...c.req.valid("json"), id: c.req.param("id") };
            const encounterFolder = s.commands.run(ENCOUNTER_LIST_REST.renameFolder, input, {
              actor: dmActor(c.get("campaignId")),
            }) as EncounterFolderRecord;
            return c.json({ encounterFolder }, 200);
          } catch (err) {
            return errorResponse(c, err, s);
          }
        },
      )
      .delete("/encounter-folders/:id", dmOnly(s), dmCampaign(s), (c) => {
        try {
          s.commands.run(
            ENCOUNTER_LIST_REST.deleteFolder,
            { id: c.req.param("id") },
            { actor: dmActor(c.get("campaignId")) },
          );
          return c.body(null, 204);
        } catch (err) {
          return errorResponse(c, err, s);
        }
      })
      // FR-CBT-184: arrange the list.
      .post(
        "/encounter-list/move",
        dmOnly(s),
        dmCampaign(s),
        jsonBody(MoveEncounterListBody),
        (c) => {
          try {
            s.commands.run(ENCOUNTER_LIST_REST.move, c.req.valid("json"), {
              actor: dmActor(c.get("campaignId")),
            });
            return c.body(null, 204);
          } catch (err) {
            return errorResponse(c, err, s);
          }
        },
      )
  );
}
