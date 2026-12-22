# Protocol: gems and Inspiration reroll

Part of the [protocol](README.md): the section index and how to add one are there.

## 125. Sprint 7: gems core and campaign feature switches (GM0)

From [campaign-management](../specs/campaign-management.md#6-functional-requirements) FR-CAMP-38–41, -44, -45, [gems](../specs/gems.md#6-functional-requirements) FR-GEM-01–07, -09–16, -37, -39, -40, [dice-roll-log](../specs/dice-roll-log.md#6-functional-requirements) FR-DICE-69 and [live-sync](../specs/live-sync.md#6-functional-requirements) FR-SYNC-39 (DM #140, #312, #315; [ADR-0058](../architecture/adr/0058-feature-switches.md)). **Built by `fix/gems-core`** (server + shared + `useFeature`; no gem UI: GM3). Data side: [data model §96](../data-model/096-gems.md#96-sprint-7-gems-core-and-campaign-feature-switches-gm0).

**Intents**

| Intent | Who | Errors (one code per case) | Result | Source |
|---|---|---|---|---|
| `camp.setFeature {feature, on}` *(new)* | DM (player → `forbidden`) | key not in the registry → `invalid`; same value → ack, no event | `{}` | FR-CAMP-39 |
| `gem.adjust {characterId, gem, delta}` *(new)* | DM | gems off → `forbidden` "Gems are off in this campaign"; `delta` 0 or outside −5…+5 → `invalid`; result < 0 → `invalid` "Mira has no Fortune gem to remove", > 99 → `invalid` "At most 99 Fortune gems"; not a character of the campaign (pets, monsters, other campaigns) → `not_found` | `{held}` | FR-GEM-03, -07 |
| `gem.spend {characterId, gem, use?}` *(new; GM0: plain spends)* | DM any character; player own (entity `ownerPlayerId`) | gems off → `forbidden`; another player's character → `forbidden` "Not your character"; unknown → `not_found`; `use` missing on Action / present on another gem, `gem: "combat"` (GM2: card), extra keys (`entryId`: GM1) → `invalid`; none held → `conflict` "No Fortune gem left"; Action (2) with 1 → `conflict` "2 Action gems needed, 1 left" | `{held, entryId}` | FR-GEM-11–16 |

**Record types, kinds and the "off" rule**

| Thing | Visibility | Source |
|---|---|---|
| `campaign.features` | every connection of the campaign; **present only when non-empty** (all off: no key) | FR-CAMP-38 |
| `character-gems {id (= characterId), campaignId, characterId, inspiration, fortune, combat, divine, action}` *(new; tag `gems`)* | gems on: DM and every player full (OQ-GEM-01 A); off: hidden for everyone | FR-GEM-06, -10 |
| Log kinds `gem.award {characterId, gem, count, held}`, `gem.spend {characterId, gem, count, use?}` *(new; tag `gems`)* | public (stamped `public: true` whoever sends; roller = sender); off: hidden for everyone | FR-GEM-09, -13, FR-DICE-69 |
| `roll` kind trace (gems) | gems off: an entry with `supersededBy` set is hidden; `replaces` stripped from every payload item | FR-GEM-05, OQ-GEM-21 B |
| **Hub rule** (`ws/records.ts`) | before every role rule, DM included: a type registered with `feature` off → no snapshot key, no frame change, `sync.load` → `invalid` "Unknown record type"; a record whose `featureOf` (log entries: the kind's `feature`) is off → hidden; each `tracesOf` trace of an off feature → `hides` → hidden, `strip` → the record as sent. Window cut before the filter (ADR-0029) | FR-CAMP-44, FR-SYNC-39 |

**Registration API** (server + shared)

- `RecordTypeDef` + `feature?`, `featureOf?(r)`, `tracesOf?(r) → FeatureTrace[]` (`{feature, hides?(r), strip?(r)}`); `Viewer.features?` (the hub always sets it at snapshot time; absent = the campaign's current switches, test viewers); `RecordRegistry.provideCampaignFeatures(fn)` (campaign-management), `featuresOf(campaignId)`, `typeOff(def, viewer)`.
- `LogKindDef` + `feature?`, `traces?: LogKindTrace[]` (`@shared/dice-roll-log/kind-types.ts`); `game-log-entry` registers `featureOf` / `tracesOf` from the kind.
- Feature registry `@shared/campaign-management/features.ts` (append-only): `{key, label, description, offConfirm?, ownerSpec}`; `gems` first. Server: `featureOn(env, key)`, `assertFeatureOn(env, key, message?)` (campaign-management `features.ts`); client: `useFeature(key)` / `isFeatureOn(store, key)` (`@ui/features/campaign-management/use-feature`).

**Domain events** (`src/shared/events/campaign-management.ts`, `gems.ts`; logged, not undoable)

| Event | Changes | Player sees |
|---|---|---|
| `CampaignFeatureSet {feature, on}` *(new)* | `campaign` upsert. After the commit the listener `feature-switch` **resyncs every connection of the campaign** (fresh snapshot, viewer `features` re-read); the named exemption from ADR-0021's per-record changes | a fresh snapshot (client-only UI state kept), then the campaign upsert |
| `GemsAdjusted {characterId, gem, delta, held, entryId?}` *(new)* | `character-gems` (created on the first award) + the `gem.award` line (awards only) | both, while on |
| `GemSpent {characterId, gem, cost, held, entryId, rollIds, rerollEntryId?, supersededEntryId?, cardId?}` *(new; the optional fields: GM1 / GM2)* | `character-gems` + the `gem.spend` line | both, while on |

- **Fixtures:** units `gems-on`, `gems-awarded`, `gems-hidden`; bundles `gems` (= `session-sim-10` + on + awarded), `gems-hidden`, `gems-e2e` (e2e `e2e/gems-core.e2e.ts`). Every other bundle loads with gems off; `session-sim-11` adds none.
- **CON-44** (`snapshot-size.test.ts` heavy harness): gems off with 8 rows at 99 → every frame byte-identical (0 B); on → +20 B (`"features":["gems"]`) + 1,754 B of rows per viewer (DM 693,796 B, 879,068 B left of 1.5 MiB; players ≤ 290,926 B of 512 KiB).

## 128. Sprint 7: gems sheet block, counts and Campaign options (GM3)

From [gems](../specs/gems.md#6-functional-requirements) FR-GEM-08, -17, -32, -35, -36, [character-sheet-full](../specs/character-sheet-full.md#6-functional-requirements) FR-CHARX-71–76 and [campaign-management](../specs/campaign-management.md#6-functional-requirements) FR-CAMP-42, -43 (#315: OQ-GEM-03 B, -06 A, -11 D, -12 A, -14 A; OQ-CHARX-37 A; OQ-CAMP-33 A). **Built by `build/gems-sheet`**: client only; sends GM0's `gem.adjust`, `gem.spend` (plain spends) and `camp.setFeature` ([§125](#125-sprint-7-gems-core-and-campaign-feature-switches-gm0)). No new route, intent, event, record type, signal, browser key or snapshot byte. Data side: [data model §99](../data-model/096-gems.md#99-sprint-7-gems-sheet-block-counts-and-campaign-options-gm3).

| Piece | Contract | Source |
|---|---|---|
| Sheet section `gem.counts` (`@ui/features/gems/GemBlock.tsx`, appended to `sheet-sections.ts`) | slot `header`, order 60 (after `cbtx.effects`), kinds `character`, both clients; `available` = gems on (`isFeatureOn`) and the entity is a character. Five chips in GEM order (Inspiration, Fortune, Combat, Divine Knowledge, Action), lucide `sparkles` / `coins` / `swords` / `eye` / `zap` in `text.primary`, zeros muted, name + where it's spent in a Tooltip, `aria-label` "‹Name›: N"; static "max 5" (Tooltip "A table rule, not enforced"); counts above 5 drawn like any other | FR-CHARX-71, -72, FR-GEM-08, -35 |
| Controls | **Owner** (entity `ownerPlayerId` = you) and **DM**: "Spend" menu: Fortune, Divine Knowledge, Action gem Bonus action (1) / Reaction (1) / Action (2), Inspiration: to recall; an item is disabled while fewer than its cost are held; a pick shows "‹Spend a … gem?› ✓ ✗" for 4 s, ✓ sends one `gem.spend {characterId, gem, use?}`. **DM**: each chip opens a Popover with − / + (`gem.adjust` ±1; − disabled at 0). The sheet lock never blocks them; not `live` → disabled, a pending confirm resets; one intent in flight; a reject → inline `gem-error` (server text) | FR-CHARX-72, -76, FR-GEM-17, -32 |
| Summary card (`SummaryCard.tsx`) | gems on: one read-only row of the five counts under "Level N Class" (`charx-summary-gems`); off: nothing | FR-CHARX-73 |
| Players window (`PlayersPanel.tsx`) *(superseded, [§219](208-settings-and-updates.md#219-settings-buildsettings): the button and Dialog are gone, the switches are in Settings → Campaign)* | header line: "Options" (lucide `settings-2`) → Dialog "Campaign options — ‹campaign›" (`CampaignOptions.tsx`): one row per `FEATURES` entry (label, description, Switch from `campaign.features`); on → `camp.setFeature {on: true}` at once; off → the row shows `offConfirm` + "Turn off" / "Cancel" (no second dialog); disabled unless `live`; the switch's resync keeps it open. Party lines: gems on → "· ‹counts›" after the passives (`PartyLineGems`) | FR-CAMP-42, -43, FR-GEM-36 |
| Test IDs | `gem-block` (+ `data-record-id` = character), `gem-count` (`data-value` = gem, `data-count`), `gem-max-label`, `gem-adjust` (DM Popover, `data-value`), `gem-award`, `gem-remove` (`data-value`), `gem-spend-menu`, `gem-spend` (`data-value` = `fortune` \| `divine` \| `action:bonus` \| `action:reaction` \| `action:action` \| `inspiration`), `gem-spend-ask` (`data-value`), `gem-spend-confirm`, `gem-spend-cancel`, `gem-error`, `gem-summary-count` (`data-value`, `data-count`, `data-record-id`), `charx-summary-gems`; `camp-options-open`, `camp-options`, `camp-feature` (`data-value` = key, `data-state` = `on` \| `off`), `camp-feature-switch`, `camp-feature-confirm`, `camp-feature-cancel`, `camp-feature-error`, `camp-player-char-gems` (+ `data-record-id`) | GEM §7, CAMP §7 |
| Tests | `gems-ui.test.tsx` (`FR-CHARX-71 gem section off / on`, `FR-CHARX-72 owner / DM controls`, `FR-GEM-08 max 5 label shown, no over-limit styling at 6`, Spend menu choices `FR-GEM-12/14/16/17`, `FR-CHARX-73 summary counts`, `FR-CAMP-43 party gem counts`), `campaign-options.test.tsx` (`FR-CAMP-42 options dialog`); e2e `gems-ui.e2e.ts` (bundle `gems-ui-e2e` = `gems-hidden` alias) | |
| CON-44 | 0 B: no record, field or frame | — |

## 130. Sprint 7: Inspiration reroll (GM1)

From [gems](../specs/gems.md#6-functional-requirements) FR-GEM-05, -13, -18–24, -33, -37, [dice-roll-log](../specs/dice-roll-log.md#6-functional-requirements) FR-DICE-62–68, -70, -71 and [combat-tracker](../specs/combat-tracker.md#6-functional-requirements) FR-CBT-126, -127, -129 (#140, #315; OQ-GEM-05 A, -13 A, -20 A, -21 B, OQ-DICE-41 A, OQ-CBT-85 A; rulings-a #1, #15, #17, #19). **Built by `build/gems-reroll`**. Data side: [data model §101](../data-model/096-gems.md#101-sprint-7-inspiration-reroll-gm1).

## 134. Sprint 7: Combat gem (GM2)

From [gems](../specs/gems.md#6-functional-requirements) FR-GEM-05, -13, -25–31, -34, -37, -38 and [combat-tracker](../specs/combat-tracker.md#6-functional-requirements) FR-CBT-128–135 (#140, #315; OQ-GEM-07 A, -08 A, -13 A, -14 A, -21 B, OQ-CBT-87 A; rulings-a #1, #15, #16). **Built by `build/gems-combat`**. Data side: [data model §105](../data-model/096-gems.md#105-sprint-7-combat-gem-gm2).

**Intents**

| Intent | Who | Errors (one code per case) | Result | Source |
|---|---|---|---|---|
| `gem.spend {characterId, gem: "combat", cardId, dice: [{part: "base" or 0–1, index}] 1–3, known?: [{part, dice: int[]}]}` *(GM2: + `cardId`, `dice`, `known`)* | DM any character (OQ-GEM-14 A); player own | as GM0, plus: `combat` without `cardId` + `dice`, or `cardId` / `dice` / `known` on another gem → `invalid`; a card the sender doesn't receive or unknown → `not_found`; the attacker isn't the character's combatant → `conflict` "Not Brakka's attack"; more dice than the level allows → `invalid` "Level 6 needed for 2 dice" / "Level 12 needed for 3 dice"; then `cards.planMaxDice`: card not pending → `conflict` "Already applied", no damage → `conflict` "No damage on the card yet", `diceMaxed` → `conflict` "Dice already maxed on this card"; `invalid`: "No such damage part", "No such die", "A dropped die can't be maxed", "Already at its max", "Each die once", "Enter each die first" (a physical total without `known`), "Enter N dice", "A die is above its faces", "The dice add up to X, not Y", "This part's dice are known". All checked before the count: a reject writes nothing | `{held, entryId}` | FR-GEM-25–28, -37 |
| `cbt.applyCard` | DM | unchanged, except: a non-null `damageRollId` the card has replaced since (a maxed base part) → `conflict` "The card changed — check and Apply again" (null → still "Damage just arrived") | unchanged | FR-CBT-129 |

**Internal helpers** (`combat-tracker/cards.ts`; no event of their own: the caller's `GemSpent` names the new rows)

| Helper | Contract | Source |
|---|---|---|
| `cards.planMaxDice(env, cardId, picks, known?) → MaxDicePlan` | checks only (above); per touched part the dice with every value known and the picks at their faces; `dice [{part, type, faces, from, to}]`; `from` / `to` = the card's damage (base total incl. mods + every extra part) before / after | FR-CBT-128 |
| `cards.applyMaxDice(env, plan, ids?) → rollIds` | per touched part a new `roll` row (a copy with the picked dice at their faces, `replacesRollId` = the old row, `manual` kept, `total` recomputed, roller = the actor); the card part takes `rollId`, `dice`, `total` (base: old card total − old row + new row, so mods stay) and `maxed` (picked indices, ascending); card `diceMaxed: true`; `updateNotification` (no toast, same `seq`). `ids`: the rows' ids, named by the caller's event first | FR-CBT-128 |
| `cards.maxDice(env, cardId, picks, known?)` | plan + apply | FR-CBT-128 |

**Events and visibility**

| Event | Changes (order) | Player sees |
|---|---|---|
| `GemSpent {characterId, gem: "combat", cost: 1, held, entryId, cardId, rollIds: [new rows]}` | `character-gems`, the `gem.spend` line; then the card's `NotificationUpdated` | the count and the public spend line; the card only its audience (owner + DM, or the DM alone), as before |

- **Spend line** (`gem.spend` payload `target {kind: "card", id, label = attack name, from, to}` + `dice [{part?, faces, from, to}]` ≤ 3; `dmPayload {target, dice}`): the owner's card with a visible attacker → `payload` ("Brakka spends a Combat gem — Flame Tongue greatsword: slashing d6 3 → 6 (rolled 21 → 24)"; `part` = the damage type only when the card has more than one part); a DM-made card or a hidden attacker → `payload.target: null` + `dmPayload` (players: "Brakka spends a Combat gem"). "rolled" because the DM may apply a typed value (OQ-CBT-87 A). FR-GEM-13, -30.
- **Apply** reads the card's (new) roll rows: the maxed totals; `hp_change.rollIds` lists the new rows; the DM's `cbt.attack` line `dmPayload.rolls.damage.maxed` / `rolls.extra[i].maxed` label those chips `max` (`MAX_DIE_LABEL`); the public text is unchanged. Undo reopens the card with `maxed` / `diceMaxed`; End / Dismiss dismiss it; no refund. FR-CBT-131, -133.
- **Gems off** (FR-GEM-05, OQ-GEM-21 B): the attack line's `rolls.*.maxed` are stripped (`gemsAttackTrace`, declared on `cbt.attack`). The card's `maxed` / `diceMaxed` are stripped too (`gemsCardTrace`, declared on the `damage-card` kind through the new notification kind `traces?`); dice and totals stay (the final roll).
- **Client:** `cbt-card-actions` (+ `data-record-id` = card). Gems' `gem.combat`: `gem-combat` (+ `data-record-id`) → `gem-combat-picker`; chips `gem-combat-die` (+ `data-part`, `data-index`, `data-state` = `open` | `picked` | `max` | `dropped`); physical totals `gem-combat-known` (+ `data-part`, `data-index`) and `gem-combat-known-error`; `gem-combat-submit` ("Spend (n/limit)", the one confirm), `gem-combat-cancel`, `gem-error`. Faces come from the roll's log line (the card keeps `[value, kept]`). Maxed dice: `cbt-card-die-max` (+ `data-part`, `data-index`; "max" Badge, Tooltip "Set to max") in the popup's damage cell (extra parts too) and the player's card view (`cbt-card-maxed`).
- **Fixtures:** no new unit (`gems`: Brakka level 5, Combat 2, the Flame Tongue greatsword); e2e alias `gems-combat-e2e` (`e2e/gems-combat.e2e.ts`). `session-sim-11` adds none (gems off).
- **CON-44** (heavy harness, `con44-maxed.test.ts`): 29 B a maxed card (1 die; 33 B with 3), 20 pending maxed cards → DM +580 B (691,159 B of 1.5 MiB); players +87…+116 B for their own 3–4 cards (≤ 289,034 B of 512 KiB). A spend's frame: count + spend line + the card for its audience.

## 150. Sprint 9: dice + gems lines (FX2)

From [dice-roll-log](../specs/dice-roll-log.md#6-functional-requirements) FR-DICE-91–93, [gems](../specs/gems.md#6-functional-requirements) FR-GEM-41–44, [notifications](../specs/notifications.md#6-functional-requirements) FR-NOTE-74 and [dice-extras](../specs/dice-extras.md#6-functional-requirements) FR-DICEX-94–95 (#338, #339; review-b rulings 10–12). **Built by `fix/fx-dice-lines`**. Data side: [data model §120](../data-model/096-gems.md#120-sprint-9-dice--gems-lines-fx2).

| Intent / helper | Change | FR |
|---|---|---|
| `gem.adjust {characterId, gem, delta}` | `delta` −10…+10, ≠ 0 (was ±5; gems' own zod, `GEM_DELTA_MAX`); 11 → `invalid`. A net award writes one line "DM awards Brakka 6 Fortune gems (6 held)" | FR-GEM-43 |
| `dice.reroll(env, {entryId, rollId, manual?, others?})` | `others(item, {items, rollIds, at}) → {items, rollIds}` (the old entry's items, roll ids and rerolled slot), called once the new roll row is written, before the entry: `items` aligned with the old payload (an item replaces, `null` drops it and its `dmPayload.items` names; the rerolled slot is the new item), `rollIds` the new entry's in full. Absent → copied as before | FR-DICE-91 |
| `updateNotification(env, id, patch, {emit: false}) → RecordChange` | no `NotificationUpdated`; the caller puts the change in its own event's `changes`. Default unchanged | FR-NOTE-74 |
| `cards.replaceToHit → {critFlipped, change, payload}`, `cards.applyMaxDice → {rollIds, change}` | write the card with `{emit: false}`; `cards.cardLineItems(env, p, item, old)` = the attack line's items as the card shows them, roll ids swapped (to-hit, maxed part) or left out (a dropped item's, with its part and offered rolls) (FR-DICE-91's `others`) | FR-GEM-41, -42 |

**Events and visibility** (amends [§22](020-combat.md#22-combat-domain-events)'s event order and §130 / §134's `GemSpent` rows)

| Event | Changes (order) | Player sees |
|---|---|---|
| `GemSpent` (Combat gem) | `character-gems`, the `gem.spend` line, **the card's upsert**; no `NotificationUpdated` after | the count and the public spend line; the card only its audience (owner + DM, or the DM alone) |
| `GemSpent` (Inspiration reroll) | `character-gems`, the spend line, the new `roll` entry (its items per the card, FR-GEM-41), the old entry's supersede upsert, **a pending card's upsert**; no `NotificationUpdated` after | as before; the card only its audience |

- **One frame per spend** (FR-SYNC-17, gate I15): each connection gets one `event` frame (cause `GemSpent`) per spend. ~~Known I15 exceptions, recorded not widened (review-b ruling 11): `damage.ts` (×2) and `hit.ts` still emit their own `NotificationUpdated` after the owner's event;~~ *(sprint 10, BL-92, H1: folded; no `updateNotification` caller emits its own event any more)* `cards.ts`' two helpers are called only by `gem.spend` and now fold (the ruling's `cards.ts:112` is `replaceToHit`).
- **Reroll line follows the card** (BL-62): the new line holds the new to-hit + the card's current damage (maxed dice as the card shows them), or the to-hit only after a crit flip; never the old pre-max part. `rollIds` name only final rolls (FR-DICE-67).
- **Client:**
  - Log lines (FR-DICE-92, -93): " + " joins kept dice across dropped ones ("4d6kh3: 5 3̶ + 6 + 6 = 17"). A die chip's number is HTML text over the shape (an `inline-block` `<span data-face>` pulled back over the `<svg>` by a negative margin, centred by padding so the chip stays 18 px with no scroll overflow; the `<svg>` stays `aria-hidden`, no `<text>`); chips, their `dice-log-die` wrappers (`leading-none`) and the line's badges are `inline-block`, so `innerText` and a selection copy read on one line. A whole d100 draws its two faces from `data-face` (CSS) and carries its value as one text node. New test ID `dice-log-entry-text` (the line's text).
  - Gems (FR-GEM-43, -44): the DM's ± clicks per character + gem sum client-side and send one `gem.adjust` 1.5 s after the last click (±10 at once; net 0 → nothing; popover close → now; not live → dropped). The count shows the pending sum at once, muted (`gem-count` / `gem-adjust-count` `data-pending`). The log's reroll confirm reads "Spend Inspiration?".
  - Roll popups (FR-DICEX-94): the 6 s after rest always run; at expiry a popup closes unless held (a `pointermove` with movement on it since it showed and `:hover` now, or focus inside), re-checked 0.3 s after a leave / blur (a card that slides from under a following pointer stays held) and every 1 s; the hold flags clear when the card mounts or unmounts; ✕ always closes.
  - Macro editor (FR-DICEX-95): a field's error shows only after it was touched (changed or blurred) or Save was pressed; Save stays disabled while invalid; a new macro (Save as macro's preset) opens with focus in Name.
- **Fixtures:** bundle `fx-dice-e2e` (= `gems-reroll-e2e`) for `e2e/fx-dice.e2e.ts`; no new unit.
- **CON-44:** 0 B (no new record or field); one frame fewer per Combat / reroll spend with a card.
