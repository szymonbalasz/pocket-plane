// REST for entities (ENT §9, protocol §13). Mounted at /api. No GET: the snapshot carries
// the records. No route reaches `entities.import` (FR-FIX-24). `DELETE` removes a custom monster
// nothing uses (FR-ENT-14).
import {
  CreateEntityBody,
  type DeleteEntityResponse,
  type EntityRecord,
  type EntityResponse,
  UpdateEntityBody,
} from "@shared/entities/schemas";
import { SetEntityTagsBody } from "@shared/entities/tags";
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
import { CREATE, SET_TAGS, UPDATE } from "./commands";
import { DELETE } from "./delete";

export function entityRoutes(s: Services) {
  return (
    new Hono<DmCampaignEnv>()
      .post("/entities", dmOnly(s), dmCampaign(s), jsonBody(CreateEntityBody), (c) => {
        try {
          const entity = s.commands.run(CREATE, c.req.valid("json"), {
            actor: dmActor(c.get("campaignId")),
          }) as EntityRecord;
          return c.json({ entity } satisfies EntityResponse, 201);
        } catch (err) {
          return errorResponse(c, err, s);
        }
      })
      .put("/entities/:id", dmOnly(s), dmCampaign(s), jsonBody(UpdateEntityBody), (c) => {
        try {
          const input = { ...c.req.valid("json"), id: c.req.param("id") };
          const entity = s.commands.run(UPDATE, input, {
            actor: dmActor(c.get("campaignId")),
          }) as EntityRecord;
          return c.json({ entity } satisfies EntityResponse, 200);
        } catch (err) {
          return errorResponse(c, err, s);
        }
      })
      // FR-ENT-14: delete a custom monster; `conflict` names where it is still used.
      .delete("/entities/:id", dmOnly(s), dmCampaign(s), (c) => {
        try {
          const out = s.commands.run(
            DELETE,
            { id: c.req.param("id") },
            { actor: dmActor(c.get("campaignId")) },
          ) as DeleteEntityResponse;
          return c.json(out satisfies DeleteEntityResponse, 200);
        } catch (err) {
          return errorResponse(c, err, s);
        }
      })
      // FR-ENT-45: a custom creature's tags only (whole replace of the list).
      .put("/entities/:id/tags", dmOnly(s), dmCampaign(s), jsonBody(SetEntityTagsBody), (c) => {
        try {
          const input = { ...c.req.valid("json"), id: c.req.param("id") };
          const entity = s.commands.run(SET_TAGS, input, {
            actor: dmActor(c.get("campaignId")),
          }) as EntityRecord;
          return c.json({ entity } satisfies EntityResponse, 200);
        } catch (err) {
          return errorResponse(c, err, s);
        }
      })
  );
}
