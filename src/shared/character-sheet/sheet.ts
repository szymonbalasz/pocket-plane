// character-sheet-full (CHARX §8.2, §9): the `creature-sheet` record, its row lists and the CHARX
// intents. Strict zod everywhere: one schema for commands, record type, fixtures and clients.
import {
  Abilities,
  Ability,
  Attack,
  ClassRow,
  Cr,
  Damage,
  DamageType,
  EntityName,
  HitDie,
  Overrides,
  SaveProficiencies,
  Senses,
  SHEET_FULL_MESSAGE,
  Size,
  Skills,
  Speed,
  Spellcasting,
  SpellLevelKey,
  TokenShape,
} from "@shared/entities/schemas";
import {
  RestKind,
  type SHEET_EDIT_FIELDS,
  SheetResource,
  SheetRowList,
  SheetStatus,
} from "@shared/events/character-sheet";
import { SpellRowFx, SpellRowFxRecord } from "@shared/spell-fx/fx";
import { OnSuccess } from "@shared/traps/outcome";
import { z } from "zod";

export const CREATURE_SHEET_TYPE = "creature-sheet";

/** FR-CHARX-03: a `creature-sheet` row ≤ 48 KB (UTF-8 bytes of its JSON). */
export const SHEET_MAX_BYTES = 48 * 1024;

export const jsonBytes = (v: unknown): number => new TextEncoder().encode(JSON.stringify(v)).length;

const Id = z.string().min(1).max(64);
const int = (min: number, max: number) => z.number().int().min(min).max(max);
const rowName = (max: number) => z.string().trim().min(1).max(max);
const text = (max: number) => z.string().max(max);

// ---------- row lists (CHARX §8.2) ----------

export const SPELL_ROLLS = ["none", "attack", "save"] as const;
export const SpellRoll = z.enum(SPELL_ROLLS);
export type SpellRoll = z.infer<typeof SpellRoll>;
export const SpellEffect = z.enum(["damage", "healing"]);
export type SpellEffect = z.infer<typeof SpellEffect>;

const spellFields = {
  name: rowName(60),
  level: int(0, 9),
  prepared: z.boolean().default(false),
  concentration: z.boolean().default(false),
  ritual: z.boolean().default(false),
  roll: SpellRoll.default("none"),
  /** Iff `roll: save`. */
  saveAbility: Ability.optional(),
  /** FR-AREA-06: what a success does; only with `roll: save`. Absent = from the spell's text. */
  onSuccess: OnSuccess.optional(),
  /** Entities' damage grammar (`NdM±K`). */
  damage: Damage.optional(),
  effect: SpellEffect.default("damage"),
  damageType: DamageType.optional(),
  notes: text(200).default(""),
};

/** `saveAbility` iff, `onSuccess` only with `roll: save`; `roll: attack` ⇒ `effect: damage`. */
function spellRules(
  s: { roll: SpellRoll; saveAbility?: Ability; onSuccess?: OnSuccess; effect: SpellEffect },
  c: z.RefinementCtx,
) {
  if ((s.roll === "save") !== (s.saveAbility !== undefined)) {
    c.addIssue({
      code: "custom",
      path: ["saveAbility"],
      message: s.roll === "save" ? "Pick the save ability" : "Save ability only for save spells",
    });
  }
  if (s.roll !== "save" && s.onSuccess !== undefined) {
    c.addIssue({ code: "custom", path: ["onSuccess"], message: "Only for save spells" });
  }
  if (s.roll === "attack" && s.effect !== "damage") {
    c.addIssue({ code: "custom", path: ["effect"], message: "An attack spell deals damage" });
  }
}

/**
 * spell-fx (FR-VFX-05): the row's optional map effect; stored rows take any preset key (a newer
 * server's preset still parses), `char.putRow` only catalogue presets with parsed params.
 */
export const SpellRow = z
  .strictObject({ id: Id, ...spellFields, fx: SpellRowFxRecord.optional() })
  .superRefine(spellRules);
export type SpellRow = z.infer<typeof SpellRow>;
export type SpellRowInput = z.input<typeof SpellRow>;

const FEATURE_USES_MAX = 20;
/**
 * FR-CHARX-58 (sprint 4, OQ-CHARX-27): a feature row's `used` may pass `usesMax` by up to 9
 * (uses left down to −9, the floor). Slots and hit dice keep `0 … max`.
 */
export const FEATURE_OVERSPEND_MAX = 9;
const FEATURE_USED_MAX = FEATURE_USES_MAX + FEATURE_OVERSPEND_MAX;

/** FR-CRES-09: what a feature row's Use spends (`amount` "ask" = asked at each Use). */
export const SPEND_AMOUNT_MAX = 20;
export const SpendLink = z.strictObject({
  from: z.union([
    z.strictObject({ feature: Id }),
    z.strictObject({ pact: z.literal(true) }),
    z.strictObject({ slot: z.literal("any") }),
  ]),
  amount: z.union([int(1, SPEND_AMOUNT_MAX), z.literal("ask")]),
});
export type SpendLink = z.infer<typeof SpendLink>;

const featureFields = {
  name: rowName(60),
  source: text(40).default(""),
  text: text(600).default(""),
  usesMax: int(1, FEATURE_USES_MAX).optional(),
  /** The rest that resets `used` (`char.rest`, FR-CHARX-122; OQ-CHARX-08 reopened). */
  reset: RestKind.optional(),
  /** FR-CRES-05: this row is the sorcerer's sorcery points (`usesMax` = the points). */
  pool: z.literal("sorcery-points").optional(),
  /** FR-CRES-09: the row's Use spends this. */
  spend: SpendLink.optional(),
};

export const FeatureRow = z
  .strictObject({ id: Id, ...featureFields, used: int(0, FEATURE_USED_MAX).default(0) })
  .refine((f) => f.used <= (f.usesMax === undefined ? 0 : f.usesMax + FEATURE_OVERSPEND_MAX), {
    path: ["used"],
    message: `Used must not exceed the uses + ${FEATURE_OVERSPEND_MAX}`,
  })
  .refine((f) => f.pool === undefined || f.usesMax !== undefined, {
    path: ["usesMax"],
    message: "Sorcery points need a number of uses",
  })
  .refine((f) => !(f.spend && "feature" in f.spend.from && f.spend.from.feature === f.id), {
    path: ["spend"],
    message: "A row can't spend from itself",
  });
export type FeatureRow = z.infer<typeof FeatureRow>;

const itemFields = {
  name: rowName(60),
  qty: int(0, 9999).default(1),
  equipped: z.boolean().default(false),
  notes: text(120).default(""),
};
export const ItemRow = z.strictObject({ id: Id, ...itemFields });
export type ItemRow = z.infer<typeof ItemRow>;

export const ProficiencyNotes = z.strictObject({
  armor: text(200).default(""),
  weapons: text(200).default(""),
  tools: text(200).default(""),
  languages: text(200).default(""),
});
export type ProficiencyNotes = z.infer<typeof ProficiencyNotes>;

/** Row limits per list (FR-CHARX-01, CHARX §8). */
export const ROW_LIMITS: Readonly<Record<SheetRowList, number>> = {
  attacks: 20,
  spells: 40,
  features: 30,
  items: 80,
};

const uniqueIds = <T extends { id: string }>(rows: T[]) =>
  new Set(rows.map((r) => r.id)).size === rows.length;

const rows = <S extends z.ZodType<{ id: string }>>(row: S, max: number) =>
  z.array(row).max(max).refine(uniqueIds, { message: "Row ids must be unique" });

/** Counters (FR-CHARX-17): absent = 0. */
export const SlotsUsed = z.partialRecord(SpellLevelKey, int(0, 9));
export type SlotsUsed = z.infer<typeof SlotsUsed>;
export const HitDiceUsed = z.partialRecord(HitDie, int(0, 20));
export type HitDiceUsed = z.infer<typeof HitDiceUsed>;
/** FR-CRES-02: pact slots used, `0 … spellcasting.pact.slots`. */
export const PactUsed = int(0, 4);
/** FR-CRES-07: slot levels a created slot may have (Flexible Casting: 1st–5th). */
export const CREATED_SLOT_LEVELS = ["1", "2", "3", "4", "5"] as const;
export const CreatedSlotLevel = z.enum(CREATED_SLOT_LEVELS);
export type CreatedSlotLevel = z.infer<typeof CreatedSlotLevel>;
/** FR-CRES-08: created slots not yet spent, per level; absent = 0; gone on a long rest. */
export const SlotsCreated = z.partialRecord(CreatedSlotLevel, int(0, 9));
export type SlotsCreated = z.infer<typeof SlotsCreated>;

export const BACKGROUND_MAX = 40;
export const NOTES_MAX = 4000;

/** The sheet's content (everything but identity and timestamps). */
export const sheetDataShape = {
  status: SheetStatus,
  locked: z.boolean(),
  background: text(BACKGROUND_MAX),
  alignment: text(BACKGROUND_MAX),
  proficiencyNotes: ProficiencyNotes,
  spells: rows(SpellRow, ROW_LIMITS.spells),
  features: rows(FeatureRow, ROW_LIMITS.features).refine(
    (fs) => fs.filter((f) => f.pool === "sorcery-points").length <= 1,
    { message: "Only one sorcery points row" },
  ),
  items: rows(ItemRow, ROW_LIMITS.items),
  notes: text(NOTES_MAX),
  slotsUsed: SlotsUsed,
  hitDiceUsed: HitDiceUsed,
  pactUsed: PactUsed,
  slotsCreated: SlotsCreated,
};

/**
 * `creature-sheet` wire record = the `creature_sheet` row (CHARX §8.2) + `id` (= `entityId`: wire
 * records are keyed by `id`, like `wallet`). DM + owner only.
 */
export const CreatureSheetRecord = z
  .strictObject({
    id: z.string(),
    entityId: z.string(),
    campaignId: z.string(),
    /** Copy of the entity's owner; null for monsters (FR-CHARX-13). */
    ownerPlayerId: z.string().nullable(),
    ...sheetDataShape,
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .refine((r) => jsonBytes(r) <= SHEET_MAX_BYTES, { message: SHEET_FULL_MESSAGE });
export type CreatureSheetRecord = z.infer<typeof CreatureSheetRecord>;

export type SheetData = Omit<
  CreatureSheetRecord,
  "id" | "entityId" | "campaignId" | "ownerPlayerId" | "createdAt" | "updatedAt"
>;

/** FR-CHARX-02: a missing row = ready, unlocked, empty. */
export function defaultSheetData(): SheetData {
  return {
    status: "ready",
    locked: false,
    background: "",
    alignment: "",
    proficiencyNotes: { armor: "", weapons: "", tools: "", languages: "" },
    spells: [],
    features: [],
    items: [],
    notes: "",
    slotsUsed: {},
    hitDiceUsed: {},
    pactUsed: 0,
    slotsCreated: {},
  };
}

// ---------- intents (CHARX §9) ----------

export const CHARX_INTENTS = {
  create: "char.create",
  approve: "char.approve",
  setLock: "char.setLock",
  edit: "char.edit",
  putRow: "char.putRow",
  deleteRow: "char.deleteRow",
  moveRow: "char.moveRow",
  useResource: "char.useResource",
  rest: "char.rest",
  convertSlot: "char.convertSlot",
  createSlot: "char.createSlot",
  useFeature: "char.useFeature",
  undoResourceUse: "char.undoResourceUse",
} as const;

/** `char.create` (FR-CHARX-08). Player: `{name}` only; DM: `ownerPlayerId` required. */
export const CharCreateIntent = z.strictObject({
  name: EntityName,
  ownerPlayerId: Id.optional(),
  draft: z.boolean().optional(),
});
export type CharCreateIntent = z.input<typeof CharCreateIntent>;
export const CharCreateResult = z.object({ characterId: z.string() });
export type CharCreateResult = z.infer<typeof CharCreateResult>;

export const CharApproveIntent = z.strictObject({ characterId: Id });
export type CharApproveIntent = z.input<typeof CharApproveIntent>;

export const CharSetLockIntent = z.strictObject({ characterId: Id, locked: z.boolean() });
export type CharSetLockIntent = z.input<typeof CharSetLockIntent>;

/**
 * `char.edit` `set` (FR-CHARX-15, CHARX §9): a strict partial of the scalar fields; each present
 * key replaces that field, `null` clears an optional one. Kind and role rules are the command's.
 */
export const CharEditSet = z.strictObject({
  name: EntityName.optional(),
  species: z.string().trim().max(40).nullable().optional(),
  background: z.string().trim().max(BACKGROUND_MAX).optional(),
  alignment: z.string().trim().max(BACKGROUND_MAX).optional(),
  classes: z.array(ClassRow).min(1).max(4).nullable().optional(),
  level: int(1, 20).optional(),
  className: z.string().trim().max(40).optional(),
  cr: Cr.optional(),
  ac: int(0, 30).optional(),
  hpMax: int(1, 999).optional(),
  initBonus: int(-10, 20).optional(),
  speed: Speed.nullable().optional(),
  abilities: Abilities.nullable().optional(),
  saveProficiencies: SaveProficiencies.nullable().optional(),
  skills: Skills.nullable().optional(),
  overrides: Overrides.nullable().optional(),
  proficiencyNotes: ProficiencyNotes.optional(),
  spellcasting: Spellcasting.nullable().optional(),
  notes: text(NOTES_MAX).optional(),
  ownerPlayerId: Id.optional(),
  size: Size.optional(),
  portraitAssetId: Id.nullable().optional(),
  /** FR-CHARX-49: whole object; absent `seesInvisible` = the stored value (FR-CHARX-53). */
  senses: Senses.optional(),
  /** Default shape for new tokens (FR-ENT-22); null = round. */
  tokenShape: TokenShape.nullable().optional(),
});
export type CharEditSet = z.input<typeof CharEditSet>;

/** Compile-time check: `set` keys = the event's `SHEET_EDIT_FIELDS`. */
type SetKeys = keyof z.infer<typeof CharEditSet>;
type FieldKeys = (typeof SHEET_EDIT_FIELDS)[number];
const _sameKeys: [SetKeys, FieldKeys] extends [FieldKeys, SetKeys] ? true : never = true;
void _sameKeys;

export const CharEditIntent = z.strictObject({
  creatureId: Id,
  set: CharEditSet.refine((s) => Object.keys(s).length > 0, { message: "Nothing to change" }),
});
export type CharEditIntent = z.input<typeof CharEditIntent>;

/** Keys of `set` that live where: entity columns, `creature-sheet`, else the stat block. */
export const ENTITY_FIELDS = ["name", "ownerPlayerId", "portraitAssetId", "tokenShape"] as const;
export const SHEET_FIELDS = ["background", "alignment", "proficiencyNotes", "notes"] as const;
/** DM only (CHARX §9): player → `forbidden`. */
export const DM_ONLY_FIELDS = ["ownerPlayerId", "size", "portraitAssetId", "tokenShape"] as const;
/** Character-only keys; a monster `set` with them → `invalid`. */
export const CHARACTER_ONLY_FIELDS = [
  "classes",
  "species",
  "level",
  "className",
  "ownerPlayerId",
] as const;

/**
 * `char.putRow` (FR-CHARX-16), row per list; no `id` → create. A feature's `used` is a counter
 * (`char.useResource`): accepted so a client may send the row it holds, never written here.
 */
export const CharPutRowIntent = z.discriminatedUnion("list", [
  z.strictObject({ creatureId: Id, list: z.literal("attacks"), row: Attack }),
  z.strictObject({
    creatureId: Id,
    list: z.literal("spells"),
    row: z
      .strictObject({ id: Id.optional(), ...spellFields, fx: SpellRowFx.optional() })
      .superRefine(spellRules),
  }),
  z.strictObject({
    creatureId: Id,
    list: z.literal("features"),
    row: z.strictObject({
      id: Id.optional(),
      ...featureFields,
      used: int(0, FEATURE_USED_MAX).optional(),
    }),
  }),
  z.strictObject({
    creatureId: Id,
    list: z.literal("items"),
    row: z.strictObject({ id: Id.optional(), ...itemFields }),
  }),
]);
export type CharPutRowIntent = z.input<typeof CharPutRowIntent>;
export const CharPutRowResult = z.object({ rowId: z.string() });
export type CharPutRowResult = z.infer<typeof CharPutRowResult>;

export const CharDeleteRowIntent = z.strictObject({
  creatureId: Id,
  list: SheetRowList,
  rowId: Id,
});
export type CharDeleteRowIntent = z.input<typeof CharDeleteRowIntent>;

export const CharMoveRowIntent = z.strictObject({
  creatureId: Id,
  list: SheetRowList,
  rowId: Id,
  /** Clamped to the list (FR-CHARX-16). */
  toIndex: z.number().int().min(0).max(1000),
});
export type CharMoveRowIntent = z.input<typeof CharMoveRowIntent>;

/** `char.useResource` (FR-CHARX-17): exactly one of `delta` (−9…9, ≠ 0) and `reset: true`. */
export const CharUseResourceIntent = z
  .strictObject({
    characterId: Id,
    resource: SheetResource,
    delta: int(-9, 9)
      .refine((d) => d !== 0, "Amount must not be 0")
      .optional(),
    reset: z.literal(true).optional(),
  })
  .refine((v) => (v.delta === undefined) !== (v.reset === undefined), {
    message: "Send either delta or reset",
  });
export type CharUseResourceIntent = z.input<typeof CharUseResourceIntent>;
export const CharUseResourceResult = z.object({ before: z.int(), after: z.int() });
export type CharUseResourceResult = z.infer<typeof CharUseResourceResult>;

/** FR-CRES-06: Flexible Casting, slot → points: a spell slot of a level, or a pact slot. */
export const SlotSource = z.union([
  z.strictObject({ slot: int(1, 9) }),
  z.strictObject({ pact: z.literal(true) }),
]);
export type SlotSource = z.infer<typeof SlotSource>;
/** FR-CRES-12: the game-log line's audience; absent = public (OQ-CRES-05 A). */
const LinePublic = z.boolean().optional();
export const CharConvertSlotIntent = z.strictObject({
  characterId: Id,
  from: SlotSource,
  public: LinePublic,
});
export type CharConvertSlotIntent = z.input<typeof CharConvertSlotIntent>;
/** FR-CRES-07: Flexible Casting, points → a created slot of 1st–5th level. */
export const CharCreateSlotIntent = z.strictObject({
  characterId: Id,
  level: int(1, 5),
  public: LinePublic,
});
export type CharCreateSlotIntent = z.input<typeof CharCreateSlotIntent>;
/** Sorcery points left after the conversion; the game-log line written. */
export const CharSlotPointsResult = z.object({ points: z.int(), entryId: z.string() });
export type CharSlotPointsResult = z.infer<typeof CharSlotPointsResult>;

/**
 * FR-CRES-11: Use a feature row with a spend link. `amount` iff the link asks; `slotLevel` iff it
 * spends any slot; `overspend` spends a feature row's uses below zero (FR-MOD-59).
 */
export const CharUseFeatureIntent = z.strictObject({
  characterId: Id,
  rowId: Id,
  amount: int(1, SPEND_AMOUNT_MAX).optional(),
  slotLevel: int(1, 9).optional(),
  overspend: z.boolean().optional(),
  public: LinePublic,
});
export type CharUseFeatureIntent = z.input<typeof CharUseFeatureIntent>;
export const CharUseFeatureResult = z.object({ entryId: z.string() });
export type CharUseFeatureResult = z.infer<typeof CharUseFeatureResult>;

/** FR-CRES-12: Undo a resource-use line (its sender or the DM, until the next long rest). */
export const CharUndoResourceUseIntent = z.strictObject({ entryId: Id });
export type CharUndoResourceUseIntent = z.input<typeof CharUndoResourceUseIntent>;

/** FR-CHARX-121: the party's ticked characters at once (Party Manager) or one (the sheet). */
export const REST_CHARACTERS_MAX = 20;

/** `char.rest` (FR-CHARX-121, DM): 1–20 distinct characters, one rest kind. */
export const CharRestIntent = z.strictObject({
  characterIds: z
    .array(Id)
    .min(1)
    .max(REST_CHARACTERS_MAX)
    .refine((ids) => new Set(ids).size === ids.length, { message: "Characters must be distinct" }),
  kind: RestKind,
});
export type CharRestIntent = z.input<typeof CharRestIntent>;
/** The characters something changed for (one `CharacterRested` each), in the sent order. */
export const CharRestResult = z.object({ rested: z.array(z.string()) });
export type CharRestResult = z.infer<typeof CharRestResult>;
