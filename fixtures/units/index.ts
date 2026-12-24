// Fixture unit registry. Append-only (AGENTS §9.9): add your own lines.

import type { Fixture } from "@server/features/fixtures-adapters/fixture-types";
import areaCombat from "./area-spells/area-combat";
import areaHall from "./area-spells/area-hall";
import areaMira from "./area-spells/area-mira";
import areaQuasit from "./area-spells/area-quasit";
import areaSpellTexts from "./area-spells/area-spell-texts";
import animatedToken from "./assets-pipeline/animated-token";
import audioChime from "./assets-pipeline/audio-chime";
import imageLarge from "./assets-pipeline/image-large";
import imageTags from "./assets-pipeline/image-tags";
import images from "./assets-pipeline/images";
import imagesSecond from "./assets-pipeline/images-second";
import calEvents from "./calendar/cal-events";
import calSetUp from "./calendar/cal-set-up";
import campAlertSounds from "./campaign-management/camp-alert-sounds";
import campPaused from "./campaign-management/camp-paused";
import campaign from "./campaign-management/campaign";
import campaignSecond from "./campaign-management/campaign-second";
import pcColourFree from "./campaign-management/pc-colour-free";
import pcColours from "./campaign-management/pc-colours";
import player1 from "./campaign-management/player-1";
import player2 from "./campaign-management/player-2";
import charPip from "./character-sheet/char-pip";
import charWounds from "./character-sheet/char-wounds";
import visionSenses from "./character-sheet/vision-senses";
import charMiraFull from "./character-sheet-full/char-mira-full";
import charMiraLocked from "./character-sheet-full/char-mira-locked";
import charSela from "./character-sheet-full/char-sela";
import kitMiraSpells from "./character-sheet-full/kit-mira-spells";
import npcEliteSheet from "./character-sheet-full/npc-elite-sheet";
import restSpent from "./character-sheet-full/rest-spent";
import charVex from "./class-resources/char-vex";
import cbFogGoblin from "./combat-extras/cb-fog-goblin";
import cbParty from "./combat-extras/cb-party";
import cbPartySix from "./combat-extras/cb-party-six";
import cbTies from "./combat-extras/cb-ties";
import cbtxEffects from "./combat-extras/cbtx-effects";
import cbtxReinforcement from "./combat-extras/cbtx-reinforcement";
import cbtxTemp from "./combat-extras/cbtx-temp";
import fxMiraBless from "./combat-extras/fx-mira-bless";
import combat1 from "./combat-tracker/combat-1";
import combatHit from "./combat-tracker/combat-hit";
import combatPending from "./combat-tracker/combat-pending";
import cpAlly from "./combat-tracker/cp-ally";
import cpCombat from "./combat-tracker/cp-combat";
import cpSrd from "./combat-tracker/cp-srd";
import encFriendly from "./combat-tracker/enc-friendly";
import encList from "./combat-tracker/enc-list";
import encounter1 from "./combat-tracker/encounter-1";
import f3DownCompanions from "./combat-tracker/f3-down-companions";
import fuHurtGoblins from "./combat-tracker/fu-hurt-goblins";
import goblin2 from "./combat-tracker/goblin-2";
import kitGroups from "./combat-tracker/kit-groups";
import lateHitRuled from "./combat-tracker/late-hit-ruled";
import thornBattlemap from "./combat-tracker/thorn-battlemap";
import trailMoves from "./combat-tracker/trail-moves";
import trayLogRolls from "./combat-tracker/tray-log-rolls";
import cmpGoblinUntyped from "./compendium/cmp-goblin-untyped";
import cmpHomebrew from "./compendium/cmp-homebrew";
import cmpHomebrewSecond from "./compendium/cmp-homebrew-second";
import cmpImages from "./compendium/cmp-images";
import cmpRuleHouse from "./compendium/cmp-rule-house";
import cmpRulesMini from "./compendium/cmp-rules-mini";
import cmpSearchHomebrew from "./compendium/cmp-search-homebrew";
import cmpSrdFull from "./compendium/cmp-srd-full";
import cmpSrdMini from "./compendium/cmp-srd-mini";
import cmpSrdMiniS3 from "./compendium/cmp-srd-mini-s3";
import cmpxArtBatch from "./compendium/cmpx-art";
import cmpxBooks from "./compendium/cmpx-books";
import entryPresent1 from "./compendium/entry-present-1";
import sheetLinksRows from "./compendium/sheet-links-rows";
import dicexLooks from "./dice-extras/dicex-looks";
import dicexMacros from "./dice-extras/dicex-macros";
import dicexNotationText from "./dice-extras/dicex-notation-text";
import dicexRequestOpen from "./dice-extras/dicex-request-open";
import f3RequestPerception from "./dice-extras/f3-request-perception";
import h1RequestInsight from "./dice-extras/h1-request-insight";
import diceSettings from "./dice-roll-log/dice-settings";
import kitLogRolls from "./dice-roll-log/kit-log-rolls";
import logColours from "./dice-roll-log/log-colours";
import rolls1 from "./dice-roll-log/rolls-1";
import charBrakka from "./effect-modifiers/char-brakka";
import modBane from "./effect-modifiers/mod-bane";
import modBless from "./effect-modifiers/mod-bless";
import modFireWard from "./effect-modifiers/mod-fire-ward";
import modPresets from "./effect-modifiers/mod-presets";
import modRage from "./effect-modifiers/mod-rage";
import modTier2 from "./effect-modifiers/mod-tier2";
import trgBrakka from "./effect-modifiers/trg-brakka";
import trgCombat from "./effect-modifiers/trg-combat";
import trgMiraUses from "./effect-modifiers/trg-mira-uses";
import trgMonsters from "./effect-modifiers/trg-monsters";
import trgThorn from "./effect-modifiers/trg-thorn";
import usesRageSpent from "./effect-modifiers/uses-rage-spent";
import weaponFlameTongue from "./effect-modifiers/weapon-flame-tongue";
import artUpdateTokens from "./entities/art-update-tokens";
import charMira from "./entities/char-mira";
import charThorn from "./entities/char-thorn";
import cpPetThorn from "./entities/cp-pet-thorn";
import enemy1 from "./entities/enemy-1";
import enemy2 from "./entities/enemy-2";
import enemyCustom from "./entities/enemy-custom";
import enemyCustomSecond from "./entities/enemy-custom-second";
import entArtTokens from "./entities/ent-art-tokens";
import npcTagged from "./entities/npc-tagged";
import petDrake from "./entities/pet-drake";
import petOwlbear from "./entities/pet-owlbear";
import fogAmbush from "./fog-of-war/fog-ambush";
import fogAmbushPartial from "./fog-of-war/fog-ambush-partial";
import fogScn from "./fog-of-war/fog-scn";
import visionBrakka from "./fog-of-war/vision-brakka";
import visionCrypt from "./fog-of-war/vision-crypt";
import visionInvisible from "./fog-of-war/vision-invisible";
import visionLegacy from "./fog-of-war/vision-legacy";
import gemsAwarded from "./gems/gems-awarded";
import gemsHidden from "./gems/gems-hidden";
import gemsOn from "./gems/gems-on";
import gemsRolls from "./gems/gems-rolls";
import notesBinned from "./linked-notes/notes-binned";
import notesSecondCampaign from "./linked-notes/notes-second-campaign";
import notesShared from "./linked-notes/notes-shared";
import notesTokens from "./linked-notes/notes-tokens";
import syncProbes from "./live-sync/sync-probes";
import shareMiraRows from "./log-share/share-mira-rows";
import mapnCrowd from "./map-notes/mapn-crowd";
import mapnMill from "./map-notes/mapn-mill";
import mapnPlayer from "./map-notes/mapn-player";
import mapnTrap from "./map-notes/mapn-trap";
import harbour from "./map-variants/harbour";
import kitNotices from "./notifications/kit-notices";
import kitNoticesApplied from "./notifications/kit-notices-applied";
import noteColours from "./notifications/note-colours";
import notificationsTest from "./notifications/notifications-test";
import ovwCrowd from "./overview-scenes/ovw-crowd";
import ovwPhandalin from "./overview-scenes/ovw-phandalin";
import ovwSwordCoast from "./overview-scenes/ovw-sword-coast";
import handoutAttachment from "./party-board/handout-attachment";
import handoutImages from "./party-board/handout-images";
import handoutPresent1 from "./party-board/handout-present-1";
import handouts1 from "./party-board/handouts-1";
import partyItems1 from "./party-board/party-items-1";
import partySecond from "./party-board/party-second";
import loot1 from "./party-loot/loot-1";
import lootSecond from "./party-loot/loot-second";
import lootWallets from "./party-loot/loot-wallets";
import winLayout from "./play-shell/win-layout";
import updPrep from "./product-updates/upd-prep";
import updRunsOlder from "./product-updates/upd-runs-older";
import updRunsOldest from "./product-updates/upd-runs-oldest";
import updSessionClose from "./product-updates/upd-session-close";
import updSessionOpen from "./product-updates/upd-session-open";
import propxCanopy from "./prop-tools/canopy";
import remMiraCharm from "./reminders/rem-mira-charm";
import remParty from "./reminders/rem-party";
import remThornOwn from "./reminders/rem-thorn-own";
import remThornSecret from "./reminders/rem-thorn-secret";
import mtTemplates from "./scene-tools/mt-templates";
import scnPropImages from "./scene-tools/scn-prop-images";
import scnProps from "./scene-tools/scn-props";
import scnTemplates from "./scene-tools/scn-templates";
import scnWalls from "./scene-tools/scn-walls";
import templateLooks from "./scene-tools/template-looks";
import animatedTown from "./scenes-map/animated-town";
import battlemap from "./scenes-map/battlemap";
import mtCrowd from "./scenes-map/mt-crowd";
import scenesExtras from "./scenes-map/scenes-extras";
import thornTown from "./scenes-map/thorn-town";
import town from "./scenes-map/town";
import recapLootHaul from "./session-recap/recap-loot-haul";
import recapShareNote from "./session-recap/recap-share-note";
import tlineFirstClose from "./session-timeline/tline-first-close";
import tlineFirstJob from "./session-timeline/tline-first-job";
import tlineFirstOpen from "./session-timeline/tline-first-open";
import tlineFirstSession from "./session-timeline/tline-first-session";
import tlineLastClose from "./session-timeline/tline-last-close";
import tlineLastOpen from "./session-timeline/tline-last-open";
import tlineLastSession from "./session-timeline/tline-last-session";
import tlineLedgerClose from "./session-timeline/tline-ledger-close";
import tlineLedgerOld from "./session-timeline/tline-ledger-old";
import tlineLedgerOpen from "./session-timeline/tline-ledger-open";
import tlineLedgerSession from "./session-timeline/tline-ledger-session";
import tlineOldShape from "./session-timeline/tline-old-shape";
import tlinePrep from "./session-timeline/tline-prep";
import sessNext from "./sessions/sess-next";
import sessOne from "./sessions/sess-one";
import sessPrep from "./sessions/sess-prep";
import sessThree from "./sessions/sess-three";
import sessTwo from "./sessions/sess-two";
import settingsSecondGems from "./settings/settings-second-gems";
import fireCard from "./spell-fx/fire-card";
import moilRow from "./spell-fx/moil-row";
import sgRow from "./spell-fx/sg-row";
import tentaclesRow from "./spell-fx/tentacles-row";
import vfxFight from "./spell-fx/vfx-fight";
import vfxVisualAuras from "./spell-fx/vfx-visual-auras";
import sbFightFacts from "./stats/sb-fight-facts";
import sbLuckReroll from "./stats/sb-luck-reroll";
import sbLuckRolls from "./stats/sb-luck-rolls";
import sbPastBandits from "./stats/sb-past-bandits";
import stAmbushFacts from "./stats/st-ambush-facts";
import stPastCrypt from "./stats/st-past-crypt";
import stSession from "./stats/st-session";
import holdGreystone from "./strongholds/hold-greystone";
import holdGreystoneDefences from "./strongholds/hold-greystone-defences";
import holdGreystoneDetails from "./strongholds/hold-greystone-details";
import holdGreystoneReminders from "./strongholds/hold-greystone-reminders";
import holdGreystoneReports from "./strongholds/hold-greystone-reports";
import holdGreystoneStores from "./strongholds/hold-greystone-stores";
import holdGreystoneUpgrade from "./strongholds/hold-greystone-upgrade";
import holdTowerMove from "./strongholds/hold-tower-move";
import holdTowerSecret from "./strongholds/hold-tower-secret";
import themeRound3 from "./theme-system/theme-round-3";
import miraForms from "./token-forms/mira-forms";
import mirGoblin from "./token-mirrors/mir-goblin";
import trapsBrakka from "./traps/traps-brakka";
import trapsHall from "./traps/traps-hall";
import trapsMira from "./traps/traps-mira";
import trapsNotes from "./traps/traps-notes";
import trapsRequestClosed from "./traps/traps-request-closed";

export const units: readonly Fixture[] = [
  campaign,
  player1,
  player2,
  campaignSecond,
  syncProbes,
  images,
  imageLarge,
  imagesSecond,
  enemy1,
  enemy2,
  enemyCustom,
  charMira,
  charThorn,
  enemyCustomSecond,
  town,
  battlemap,
  scenesExtras,
  notificationsTest,
  diceSettings,
  rolls1,
  charPip,
  charWounds,
  encounter1,
  goblin2,
  thornBattlemap,
  combat1,
  combatHit,
  combatPending,
  loot1,
  lootWallets,
  lootSecond,
  thornTown,
  charMiraFull,
  charMiraLocked,
  charSela,
  npcEliteSheet,
  cbtxEffects,
  cbtxTemp,
  cbtxReinforcement,
  modPresets,
  modBless,
  modBane,
  modRage,
  modTier2,
  fogAmbush,
  fogAmbushPartial,
  scnWalls,
  scnPropImages,
  scnProps,
  scnTemplates,
  fogScn,
  dicexNotationText,
  visionSenses,
  charBrakka,
  trgBrakka,
  trgCombat,
  trgThorn,
  trgMonsters,
  handoutImages,
  handouts1,
  partyItems1,
  partySecond,
  cmpSrdMini,
  cmpHomebrew,
  cmpHomebrewSecond,
  visionCrypt,
  dicexLooks,
  cmpSrdFull,
  cmpSearchHomebrew,
  visionLegacy,
  visionInvisible,
  visionBrakka,
  weaponFlameTongue,
  modFireWard,
  usesRageSpent,
  trgMiraUses,
  mtTemplates,
  mtCrowd,
  entArtTokens,
  cmpSrdMiniS3,
  artUpdateTokens,
  winLayout,
  handoutAttachment,
  handoutPresent1,
  lateHitRuled,
  cmpImages,
  pcColours,
  trailMoves,
  encFriendly,
  logColours,
  noteColours,
  pcColourFree,
  // Sprint 6 track CP (fix/cp-core): companions
  cpSrd,
  petOwlbear,
  petDrake,
  cpPetThorn,
  cpAlly,
  imageTags,
  // Sprint 6 track CP (build/cp-summon): pets + summons in the running fight
  cpCombat,
  // Sprint 7 track FU (fix/fu-small-copy): a type-less fixture Goblin (FR-CMP-58)
  cmpGoblinUntyped,
  // Sprint 7 track FU (fix/fu-combat): kept HP on rebind
  fuHurtGoblins,
  // Sprint 7 track GM (fix/gems-core): gems switch + counts
  gemsOn,
  gemsAwarded,
  gemsHidden,
  // Sprint 7 track GM (build/gems-reroll): Mira's lines for the Inspiration reroll
  gemsRolls,
  // Sprint 7 track ST (fix/st-core): stats facts
  stPastCrypt,
  stSession,
  stAmbushFacts,
  // Sprint 8 track SB (build/sb-core): tier-B stats facts
  sbFightFacts,
  sbLuckRolls,
  sbLuckReroll,
  sbPastBandits,
  // Sprint 8 track TT (build/tt-sounds): the Chime sound + the DM's picks
  audioChime,
  campAlertSounds,
  // Sprint 8 track CB (fix/cb-core): ties, a fog-hidden Goblin, party values
  cbTies,
  cbFogGoblin,
  cbParty,
  // Sprint 8 track TT (build/tt-dice): macros + the open Perception request
  dicexMacros,
  dicexRequestOpen,
  // Sprint 8 track CB (build/cb-party): a 6-PC party with worst-width figures
  cbPartySix,
  // Sprint 8 track TT (build/tt-pause): the table paused
  campPaused,
  // Sprint 9 track RS (fix/rs-core): reminders + strongholds
  remParty,
  remMiraCharm,
  remThornOwn,
  remThornSecret,
  holdGreystone,
  holdGreystoneReminders,
  holdGreystoneStores,
  holdTowerSecret,
  holdTowerMove,
  // Sprint 9 track FX (fix/fx-sync-shell): Mira's Bless beside Thorn's summon concentration
  fxMiraBless,
  // Sprint 9 track SP (build/sp-rules): rules quick reference
  cmpRulesMini,
  cmpRuleHouse,
  // Sprint 9 track SP (build/sp-recap): the recap's loot haul + a share
  recapLootHaul,
  recapShareNote,
  // Sprint 10 track H1 (fix/h1-combat-dice): an open hidden request to Mira (BL-105)
  h1RequestInsight,
  // Sprint 11 track F3 (fix/f3-combat-dice): down companions (BL-110), a second prompt (BL-112)
  f3DownCompanions,
  f3RequestPerception,
  // Sprint 12 T2 (build/theme-gilt): combat-1 stepped to round 3 for the Gilt & Stone walkthrough
  themeRound3,
  // Sprint 13 K1 (build/kit-log): the kit's Game log rows (crit attack, damage, heal) as Mira
  kitLogRolls,
  // Sprint 13 K3 (build/kit-notices): the kit's DM stack (a player's request, a pending card) and
  // the player's applied card
  kitNoticesApplied,
  kitNotices,
  // Sprint 13 K13 (build/kit-round3-sheet): Mira's spell slots + Hunter's Mark for the wide sheet
  kitMiraSpells,
  // Sprint 13 K12 (build/kit-round3-combat): Mira's in-turn and Thorn's after-owner Fire Elementals
  kitGroups,
  // Spell FX core (fix/vfx-core): the fight, Mira's and Thorn's FX spell rows, Mira's fire card
  vfxFight,
  // Token mirrors (build/token-mirrors)
  mirGoblin,
  sgRow,
  moilRow,
  fireCard,
  // Spell FX build (build/vfx): both auras on existing effects for the visual baselines
  vfxVisualAuras,
  // Rest buttons (fix/rest-buttons): Mira's spent slot, uses, hit die and HP
  restSpent,
  // Tray attacks (fix/tray-core, #385): three unused plain log lines for Use as attack / damage
  trayLogRolls,
  // Compendium expansion core (fix/cmpx-core): two hand-made books
  cmpxBooks,
  // Compendium expansion token art (build/cmpx-art): a small book with art paths
  cmpxArtBatch,
  // Overview scenes core (fix/ovw-core)
  ovwSwordCoast,
  ovwPhandalin,
  ovwCrowd,
  // Send to game log (build/log-share)
  shareMiraRows,
  // Sheet names linking to compendium entries (build/sheet-compendium-links)
  sheetLinksRows,
  // Linked notes records (build/notes-core)
  notesShared,
  notesBinned,
  notesSecondCampaign,
  // Class resources (build/cres-pact): pact slots, pact weapon
  charVex,
  // Spell FX template anchor: Black Tentacles (build/vfx-tentacles)
  tentaclesRow,
  // Compendium entry on players' screens (build/item-present, #458)
  entryPresent1,
  // Linked notes N9 token notes (build/notes-token)
  notesTokens,
  // Animated tokens (build/animated-tokens)
  animatedToken,
  animatedTown,
  // Token forms (build/token-forms)
  miraForms,
  // Template looks (build/zone-looks, #466)
  templateLooks,
  // Map variants and player switches (build/map-variants)
  harbour,
  // Creature tags (fix/creature-tags, FR-ENT-45)
  npcTagged,
  // Prop tools (build/prop-tools)
  propxCanopy,
  // Map notes core (fix/mapn-core)
  mapnTrap,
  mapnMill,
  mapnPlayer,
  // Map notes UI (build/map-notes-ui): walkthrough step 9
  mapnCrowd,
  // Traps core (build/traps)
  trapsBrakka,
  trapsMira,
  trapsHall,
  trapsNotes,
  trapsRequestClosed,
  // Encounters list organisation (fix/encounters-organise)
  encList,
  // Settings (build/settings)
  settingsSecondGems,
  // Session timeline (build/session-timeline)
  tlineFirstOpen,
  tlineFirstClose,
  tlineLedgerOpen,
  tlineLedgerClose,
  tlinePrep,
  tlineLastOpen,
  tlineLastClose,
  tlineFirstJob,
  tlineFirstSession,
  tlineLedgerSession,
  tlineLedgerOld,
  tlineLastSession,
  tlineOldShape,
  // Product updates (build/product-updates)
  updRunsOldest,
  updRunsOlder,
  updSessionOpen,
  updSessionClose,
  updPrep,
  // Area spells (build/area-spells)
  areaSpellTexts,
  areaQuasit,
  areaMira,
  areaHall,
  areaCombat,
  // In-game calendar (build/calendar)
  calSetUp,
  calEvents,
  // Sessions (build/sessions)
  sessOne,
  sessTwo,
  sessPrep,
  sessThree,
  sessNext,
  // Stronghold reports (build/stronghold-details): room and staff details
  holdGreystoneDetails,
  holdGreystoneUpgrade,
  holdGreystoneDefences,
  holdGreystoneReports,
];
