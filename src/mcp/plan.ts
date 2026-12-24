// `plan_check` (FR-AGENT-19): a whole plan checked against one fresh read; writes nothing.
// Generic checks here (known tool, its zod input); per-tool checks are each tool's `plan`.
import { PlayerRecord } from "@shared/campaign-management/schemas";
import {
  CREATURE_SHEET_TYPE,
  CreatureSheetRecord,
  ROW_LIMITS,
} from "@shared/character-sheet/sheet";
import { EFFECT_TYPE, EffectRecord } from "@shared/combat-extras/schemas";
import { ENCOUNTER_TYPE, EncounterRecord } from "@shared/combat-tracker/schemas";
import { EFFECT_PRESET_TYPE, EffectPresetRecord } from "@shared/effect-modifiers/schemas";
import { RULE_TRIGGER_TYPE, RuleTriggerRecord } from "@shared/effect-modifiers/trigger-records";
import {
  ENTITY_TYPE,
  type EntityKind,
  EntityRecord,
  entityNameKey,
  IMPORTED_ENTITY_TYPE,
  ImportedEntityRecord,
} from "@shared/entities/schemas";
import type { SheetRowList } from "@shared/events/character-sheet";
import { NOTE_TYPE, NoteRecord } from "@shared/linked-notes/schemas";
import {
  HANDOUT_TYPE,
  HandoutRecord,
  PARTY_ITEM_TYPE,
  PartyItemRecord,
} from "@shared/party-board/schemas";
import { LOOT_ENTRY_TYPE, LootEntryRecord } from "@shared/party-loot/schemas";
import type { Issue } from "@shared/protocol/codes";
import { REMINDER_TYPE, ReminderRecord } from "@shared/reminders/schemas";
import { SCENE_TYPE, SceneRecord } from "@shared/scenes-map/schemas";
import { SESSION_TYPE, SessionView } from "@shared/sessions/schemas";
import type { DefenceView } from "@shared/strongholds/defences";
import {
  defencesOf,
  STRONGHOLD_DETAIL_TYPE,
  StrongholdDetailRecord,
} from "@shared/strongholds/details";
import {
  STRONGHOLD_REPORT_BODY_TYPE,
  STRONGHOLD_REPORT_TYPE,
  StrongholdReportBody,
  StrongholdReportRecord,
} from "@shared/strongholds/reports";
import { STRONGHOLD_TYPE, StrongholdRecord } from "@shared/strongholds/schemas";
import { z } from "zod";
import type { Caller, WsSession } from "./client";
import { defineTool, type ToolDef } from "./tools/registry";

export const PLAN_CALLS_MAX = 100;
export const PLAN_CHECK = "plan_check";

export const PlanCheckInput = z.strictObject({
  calls: z
    .array(z.strictObject({ tool: z.string().min(1).max(64), input: z.unknown().optional() }))
    .min(1)
    .max(PLAN_CALLS_MAX),
});
export type PlanCheckInput = z.infer<typeof PlanCheckInput>;

export interface PlanIssue {
  /** Index into `calls`. */
  call: number;
  path: Issue["path"];
  message: string;
}
export interface PlanResult {
  ok: boolean;
  issues: PlanIssue[];
  would: string[];
}

/** The one fresh read a plan is checked against. */
export interface PlanWorld {
  campaign: { id: string; name: string };
  players: PlayerRecord[];
  entities: EntityRecord[];
  sheets: CreatureSheetRecord[];
  presets: EffectPresetRecord[];
  effects: EffectRecord[];
  /** The campaign's battle-map scenes, DM view (map-variants §6.3). */
  scenes: SceneRecord[];
  /** Every `rule-trigger` of the campaign (a lazy type: `sync.load`, cached). */
  triggers(): Promise<RuleTriggerRecord[]>;
  /** The newest ledger rows (the snapshot's window, not all of them). */
  loot: LootEntryRecord[];
  /** The newest fights and every planned or running one (the snapshot's window). */
  encounters: EncounterRecord[];
  /** Every note, without its text (a lazy type: `sync.load`, cached). */
  notes(): Promise<NoteRecord[]>;
  /** Every session, the DM's view (a lazy type: `sync.load`, cached). */
  sessions(): Promise<SessionView[]>;
  /** Every handout, without its text (a lazy type: `sync.load`, cached). */
  handouts(): Promise<HandoutRecord[]>;
  /** Every stronghold, reminder and party or Stores item (lazy types: `sync.load`, cached). */
  strongholds(): Promise<StrongholdRecord[]>;
  /** What defends one stronghold. */
  defences(strongholdId: string): Promise<readonly DefenceView[]>;
  /** Every stronghold report's header (cached), and what is in one. */
  reports(): Promise<StrongholdReportRecord[]>;
  reportBody(id: string): Promise<StrongholdReportBody | null>;
  reminders(): Promise<ReminderRecord[]>;
  partyItems(): Promise<PartyItemRecord[]>;
  /** An imported definition by id (`sync.load`, cached); null = none. */
  imported(id: string): Promise<ImportedEntityRecord | null>;
}

export interface PlanContext {
  /** Index of the call being checked. */
  readonly call: number;
  readonly world: PlanWorld;
  /** For a checker's extra read-only lookups (e.g. a compendium entry). */
  readonly caller: Caller;
  /** `path` is relative to the call's `input`. */
  issue(path: Issue["path"], message: string): void;
  /** The target exists, is `kind` and isn't imported; null (with an issue) otherwise. */
  target(id: string, path: Issue["path"], kind: EntityKind): Promise<EntityRecord | null>;
  /** FR-ENT-08: unique case-insensitive among the campaign's entities of `kind`, and the plan's. */
  claimEntityName(kind: EntityKind, name: string, path: Issue["path"]): void;
  /** The same rule for any other name scope (e.g. homebrew per kind, FR-CMP-24). */
  claimName(scope: string, name: string, path: Issue["path"], existing: Iterable<string>): void;
  /** `ROW_LIMITS` incl. rows planned earlier for the same creature (or planned creature key). */
  planRows(creatureId: string, list: SheetRowList, add: number, path: Issue["path"]): void;
  /** What earlier calls of this plan would add under `key`; a checker appends its own (FR-AGENT-38). */
  planned<T>(key: string): T[];
}

/** Runs the generic checks, then each tool's checker, in plan order. Pure but for `world`. */
export async function checkPlan(
  calls: PlanCheckInput["calls"],
  tools: readonly ToolDef[],
  world: PlanWorld,
  caller: Caller,
): Promise<PlanResult> {
  const issues: PlanIssue[] = [];
  const would: string[] = [];
  const claimed = new Map<string, Map<string, number>>();
  const plannedRows = new Map<string, number>();
  const plannedByKey = new Map<string, unknown[]>();

  for (const [i, call] of calls.entries()) {
    const add = (path: Issue["path"], message: string) => issues.push({ call: i, path, message });
    const tool = tools.find((t) => t.name === call.tool);
    if (!tool || tool.name === PLAN_CHECK) {
      add(["tool"], `Unknown tool "${call.tool}"`);
      continue;
    }
    const parsed = tool.input.safeParse(call.input ?? {});
    if (!parsed.success) {
      for (const iss of parsed.error.issues) {
        add(["input", ...(iss.path as Issue["path"])], iss.message);
      }
      continue;
    }
    const claimName: PlanContext["claimName"] = (scope, name, path, existing) => {
      const key = entityNameKey(name.trim());
      const planned = claimed.get(scope) ?? new Map<string, number>();
      claimed.set(scope, planned);
      const earlier = planned.get(key);
      if (earlier !== undefined) {
        add(["input", ...path], `Name "${name}" is already used by call ${earlier}`);
      } else if ([...existing].some((n) => entityNameKey(n) === key)) {
        add(["input", ...path], `Name "${name}" is taken`);
      }
      if (earlier === undefined) planned.set(key, i);
    };
    const ctx: PlanContext = {
      call: i,
      world,
      caller,
      issue: (path, message) => add(["input", ...path], message),
      async target(id, path, kind) {
        const e = world.entities.find((x) => x.id === id);
        if (e) {
          if (e.kind !== kind) add(["input", ...path], `Not a ${kind}: ${e.name}`);
          return e.kind === kind ? e : null;
        }
        const imp = await world.imported(id);
        add(
          ["input", ...path],
          imp
            ? `${imp.name} is imported and read-only: derive a custom creature`
            : `No ${kind} ${id}`,
        );
        return null;
      },
      claimEntityName: (kind, name, path) =>
        claimName(
          `entity:${kind}`,
          name,
          path,
          world.entities.filter((e) => e.kind === kind).map((e) => e.name),
        ),
      claimName,
      planRows(creatureId, list, n, path) {
        const key = `${creatureId}:${list}`;
        const e = world.entities.find((x) => x.id === creatureId);
        const sheet = world.sheets.find((s) => s.id === creatureId);
        const has =
          list === "attacks" ? (e?.statBlock.attacks.length ?? 0) : (sheet?.[list].length ?? 0);
        const before = plannedRows.get(key) ?? 0;
        plannedRows.set(key, before + n);
        if (has + before + n > ROW_LIMITS[list]) {
          add(
            ["input", ...path],
            `Too many ${list}: ${ROW_LIMITS[list]} max (has ${has}, the plan adds ${before + n})`,
          );
        }
      },
      planned<T>(key: string) {
        const list = plannedByKey.get(key) ?? [];
        plannedByKey.set(key, list);
        return list as T[];
      },
    };
    would.push(tool.plan ? await tool.plan(ctx, parsed.data) : `${tool.name}: read only`);
  }
  return { ok: issues.length === 0, issues, would };
}

/** The world from one WS session: the DM snapshot, imported definitions loaded on demand. */
export function worldOf(s: WsSession): PlanWorld {
  const cache = new Map<string, ImportedEntityRecord | null>();
  let triggers: RuleTriggerRecord[] | undefined;
  let sessions: SessionView[] | undefined;
  let notes: NoteRecord[] | undefined;
  let handouts: HandoutRecord[] | undefined;
  let strongholds: StrongholdRecord[] | undefined;
  let reports: StrongholdReportRecord[] | undefined;
  let reminders: ReminderRecord[] | undefined;
  let partyItems: PartyItemRecord[] | undefined;
  return {
    campaign: s.campaign,
    players: s.records("player", PlayerRecord),
    entities: s.records(ENTITY_TYPE, EntityRecord),
    sheets: s.records(CREATURE_SHEET_TYPE, CreatureSheetRecord),
    presets: s.records(EFFECT_PRESET_TYPE, EffectPresetRecord),
    effects: s.records(EFFECT_TYPE, EffectRecord),
    scenes: s.records(SCENE_TYPE, SceneRecord),
    async triggers() {
      triggers ??= await s.load(RULE_TRIGGER_TYPE, RuleTriggerRecord);
      return triggers;
    },
    loot: s.records(LOOT_ENTRY_TYPE, LootEntryRecord),
    encounters: s.records(ENCOUNTER_TYPE, EncounterRecord),
    async notes() {
      notes ??= await s.load(NOTE_TYPE, NoteRecord);
      return notes;
    },
    async sessions() {
      sessions ??= await s.load(SESSION_TYPE, SessionView);
      return sessions;
    },
    async handouts() {
      handouts ??= await s.load(HANDOUT_TYPE, HandoutRecord);
      return handouts;
    },
    async strongholds() {
      strongholds ??= await s.load(STRONGHOLD_TYPE, StrongholdRecord);
      return strongholds;
    },
    async defences(id) {
      return defencesOf(await s.load(STRONGHOLD_DETAIL_TYPE, StrongholdDetailRecord, [id]), id);
    },
    async reports() {
      reports ??= await s.load(STRONGHOLD_REPORT_TYPE, StrongholdReportRecord);
      return reports;
    },
    async reportBody(id) {
      const rows = await s.load(STRONGHOLD_REPORT_BODY_TYPE, StrongholdReportBody, [id]);
      return rows[0] ?? null;
    },
    async reminders() {
      reminders ??= await s.load(REMINDER_TYPE, ReminderRecord);
      return reminders;
    },
    async partyItems() {
      partyItems ??= await s.load(PARTY_ITEM_TYPE, PartyItemRecord);
      return partyItems;
    },
    async imported(id) {
      if (!cache.has(id)) {
        const ok = id.length > 0 && id.length <= 64;
        const rows = ok ? await s.load(IMPORTED_ENTITY_TYPE, ImportedEntityRecord, [id]) : [];
        cache.set(id, rows.find((r) => r.id === id) ?? null);
      }
      return cache.get(id) ?? null;
    },
  };
}

/** The `plan_check` tool over `tools` (the registry, plus itself excluded). */
export function planCheckTool(tools: readonly ToolDef[]): ToolDef {
  return defineTool({
    name: PLAN_CHECK,
    description:
      "Check a whole plan of tool calls against one fresh read of the campaign, without writing anything. " +
      "Returns {ok, issues: [{call, path, message}], would: [summary per call]}. Run it before any write.",
    input: PlanCheckInput,
    write: false,
    run: ({ caller }, input) =>
      caller.ws({}, (s) => checkPlan(input.calls, tools, worldOf(s), caller)),
  });
}
