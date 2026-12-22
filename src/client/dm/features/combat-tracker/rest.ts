// DM REST calls: encounters (CBT §9) and the creature form's entities routes (FR-CBT-05). The
// session module is imported lazily (it reads localStorage at load; keeps registries testable).
import type {
  CreateEncounterBody,
  EncounterFolderRecord,
  MoveEncounterListBody,
} from "@shared/combat-tracker/encounter-list";
import type { EncounterBody, EncounterRecord } from "@shared/combat-tracker/schemas";
import type { CreateEntityBody, EntityResponse, UpdateEntityBody } from "@shared/entities/schemas";
import { loadChunk } from "@ui/lib/lazy-chunk";

async function session() {
  // A stale chunk (BL-91): the caller's existing error + the stale notice.
  return loadChunk(() => import("../campaign-management/session"), { notice: true });
}

export const combatRest = {
  async createEncounter(body: CreateEncounterBody) {
    const { api, dmCall } = await session();
    return dmCall<{ encounter: EncounterRecord }>(api.api.encounters.$post({ json: body }));
  },
  async updateEncounter(id: string, body: EncounterBody) {
    const { api, dmCall } = await session();
    return dmCall<{ encounter: EncounterRecord }>(
      api.api.encounters[":id"].$put({ param: { id }, json: body }),
    );
  },
  async deleteEncounter(id: string) {
    const { api, dmCall } = await session();
    return dmCall<null>(api.api.encounters[":id"].$delete({ param: { id } }));
  },
  /** FR-AREA-14: the encounter's monsters whose saves against a spell start with advantage. */
  async magicResistance(id: string) {
    const { api, dmCall } = await session();
    return dmCall<{ combatantIds: string[] }>(
      api.api.encounters[":id"]["magic-resistance"].$get({ param: { id } }),
    );
  },
  /** FR-CBT-186. */
  async duplicateEncounter(id: string) {
    const { api, dmCall } = await session();
    return dmCall<{ encounter: EncounterRecord }>(
      api.api.encounters[":id"].duplicate.$post({ param: { id } }),
    );
  },
  /** FR-CBT-187. */
  async setEncounterScene(id: string, sceneId: string | null) {
    const { api, dmCall } = await session();
    return dmCall<{ encounter: EncounterRecord }>(
      api.api.encounters[":id"].scene.$put({ param: { id }, json: { sceneId } }),
    );
  },
  /** FR-CBT-183. */
  async createEncounterFolder(name: string, parentId: string | null = null) {
    const { api, dmCall } = await session();
    return dmCall<{ encounterFolder: EncounterFolderRecord }>(
      api.api["encounter-folders"].$post({ json: { name, parentId } }),
    );
  },
  async renameEncounterFolder(id: string, name: string) {
    const { api, dmCall } = await session();
    return dmCall<{ encounterFolder: EncounterFolderRecord }>(
      api.api["encounter-folders"][":id"].$patch({ param: { id }, json: { name } }),
    );
  },
  async deleteEncounterFolder(id: string) {
    const { api, dmCall } = await session();
    return dmCall<null>(api.api["encounter-folders"][":id"].$delete({ param: { id } }));
  },
  /** FR-CBT-184. */
  async moveEncounterListEntry(body: MoveEncounterListBody) {
    const { api, dmCall } = await session();
    return dmCall<null>(api.api["encounter-list"].move.$post({ json: body }));
  },
  async createEntity(body: CreateEntityBody) {
    const { api, dmCall } = await session();
    return dmCall<EntityResponse>(api.api.entities.$post({ json: body }));
  },
  async updateEntity(id: string, body: UpdateEntityBody) {
    const { api, dmCall } = await session();
    return dmCall<EntityResponse>(api.api.entities[":id"].$put({ param: { id }, json: body }));
  },
};
