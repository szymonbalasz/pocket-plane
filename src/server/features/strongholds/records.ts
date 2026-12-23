// Record types `stronghold` (lazy `"all"`, FR-HOLD-01, -08) and the derived snapshot type
// `stronghold-index` (≤ 8 rows, review ruling 6). DM full; a player never gets a DM-only
// stronghold (not even its index row); a shown one redacted inside (no DM-only rows / fields,
// no flags, `seq` or `updatedAt`).
import {
  detailVisibility,
  redactDetail,
  STRONGHOLD_DETAIL_TYPE,
  StrongholdDetailRecord,
} from "@shared/strongholds/details";
import {
  redactIndex,
  redactStronghold,
  STRONGHOLD_INDEX_TYPE,
  STRONGHOLD_TYPE,
  StrongholdIndexRecord,
  StrongholdRecord,
  strongholdVisibility,
} from "@shared/strongholds/schemas";
import { defineRecordType } from "../../ws/records";
import { detailsByIds, listDetails } from "./details";
import { listIndex, listStrongholds } from "./rows";

export const strongholdType = defineRecordType<StrongholdRecord>({
  type: STRONGHOLD_TYPE,
  scope: "campaign",
  lazy: "all",
  schema: StrongholdRecord,
  idOf: (r) => r.id,
  campaignOf: (r) => r.campaignId,
  visibility: (r, v) => strongholdVisibility(r, v),
  redact: (r) => redactStronghold(r),
  snapshot: ({ db }, v) => listStrongholds(db, v.campaignId),
});

export const strongholdIndexType = defineRecordType<StrongholdIndexRecord>({
  type: STRONGHOLD_INDEX_TYPE,
  scope: "campaign",
  derived: true,
  schema: StrongholdIndexRecord,
  idOf: (r) => r.id,
  campaignOf: (r) => r.campaignId,
  visibility: (r, v) => strongholdVisibility(r, v),
  redact: (r) => redactIndex(r),
  snapshot: ({ db }, v) => listIndex(db, v.campaignId),
});

/** FR-HREP-01, -02: room and staff details, lazy `"ids"` (an open stronghold loads its own). */
export const strongholdDetailType = defineRecordType<StrongholdDetailRecord>({
  type: STRONGHOLD_DETAIL_TYPE,
  scope: "campaign",
  lazy: "ids",
  schema: StrongholdDetailRecord,
  idOf: (r) => r.id,
  campaignOf: (r) => r.campaignId,
  visibility: (r, v) => detailVisibility(r, v),
  redact: (r) => redactDetail(r),
  // Unused for an `"ids"` type's loads (byIds answers them); kept total for the registry.
  snapshot: ({ db }, v) => listDetails(db, v.campaignId),
  byIds: ({ db }, _v, ids) => detailsByIds(db, ids),
});
