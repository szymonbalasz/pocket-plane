// Bundle registry. Append-only (AGENTS §9.9): add your own lines.

import type { Bundle } from "@server/features/fixtures-adapters/fixture-types";
import agentApi from "./agent-api";
import alertSounds from "./alert-sounds";
import alertSoundsE2e from "./alert-sounds-e2e";
import animatedTokens from "./animated-tokens";
import areaSpells from "./area-spells";
import assetAccess from "./asset-access";
import assetLibrary from "./asset-library";
import assetsWindowE2e from "./assets-window-e2e";
import base from "./base";
import calendar from "./calendar";
import calendarE2e from "./calendar-e2e";
import campaignSwitch from "./campaign-switch";
import cbPartyE2e from "./cb-party-e2e";
import cbReorderE2e from "./cb-reorder-e2e";
import cbTurnRingE2e from "./cb-turn-ring-e2e";
import characterSheet from "./character-sheet";
import characterSheetFull from "./character-sheet-full";
import classResources from "./class-resources";
import cmpImages from "./cmp-images";
import cmpx5etools from "./cmpx-5etools";
import cmpxArt from "./cmpx-art";
import cmpxCore from "./cmpx-core";
import combat from "./combat";
import combatExtras from "./combat-extras";
import combatPolish from "./combat-polish";
import companions from "./companions";
import companionsAlly from "./companions-ally";
import companionsE2e from "./companions-e2e";
import companionsPrep from "./companions-prep";
import companionsStart from "./companions-start";
import compendium from "./compendium";
import compendiumFull from "./compendium-full";
import cpPetsE2e from "./cp-pets-e2e";
import cpTokens from "./cp-tokens";
import creatureTags from "./creature-tags";
import diceDisplay from "./dice-display";
import diceExtras from "./dice-extras";
import diceLog from "./dice-log";
import diceLogMenuE2e from "./dice-log-menu-e2e";
import dicePolish from "./dice-polish";
import effectModifiers from "./effect-modifiers";
import encounterList from "./encounter-list";
import entities from "./entities";
import f1FitE2e from "./f1-fit-e2e";
import f1Frame from "./f1-frame";
import f1FrameE2e from "./f1-frame-e2e";
import f2ToastsE2e from "./f2-toasts-e2e";
import f3CombatDice from "./f3-combat-dice";
import f3PromptTrayE2e from "./f3-prompt-tray-e2e";
import f3SkipE2e from "./f3-skip-e2e";
import fog from "./fog";
import fogScn from "./fog-scn";
import fuMapE2e from "./fu-map-e2e";
import fuS7 from "./fu-s7";
import fuS7E2e from "./fu-s7-e2e";
import fuSmallCopy from "./fu-small-copy";
import furyLogLine from "./fury-log-line";
import fxDiceE2e from "./fx-dice-e2e";
import fxS9 from "./fx-s9";
import fxStaleChunkE2e from "./fx-stale-chunk-e2e";
import fxToastsE2e from "./fx-toasts-e2e";
import gems from "./gems";
import gemsCombatE2e from "./gems-combat-e2e";
import gemsE2e from "./gems-e2e";
import gemsHidden from "./gems-hidden";
import gemsRerollE2e from "./gems-reroll-e2e";
import gemsUiE2e from "./gems-ui-e2e";
import h1PromptRollE2e from "./h1-prompt-roll-e2e";
import h2FitE2e from "./h2-fit-e2e";
import h2Frame from "./h2-frame";
import h2FrameE2e from "./h2-frame-e2e";
import h3ToastsE2e from "./h3-toasts-e2e";
import h4RecapE2e from "./h4-recap-e2e";
import h4RulesE2e from "./h4-rules-e2e";
import h4StoresE2e from "./h4-stores-e2e";
import holdStoresE2e from "./hold-stores-e2e";
import holdUiE2e from "./hold-ui-e2e";
import hrepE2e from "./hrep-e2e";
import imageManageE2e from "./image-manage-e2e";
import imageSearch from "./image-search";
import initChipsEffect from "./init-chips-effect";
import initRowsE2e from "./init-rows-e2e";
import itemPresent from "./item-present";
import kitInitiative from "./kit-initiative";
import kitLibrary from "./kit-library";
import kitLog from "./kit-log";
import kitNotices from "./kit-notices";
import kitParity from "./kit-parity";
import kitRound3 from "./kit-round3";
import kitRound3Combat from "./kit-round3-combat";
import lateDamage from "./late-damage";
import logNoteColours from "./log-note-colours";
import logShare from "./log-share";
import lootSubtractE2e from "./loot-subtract-e2e";
import mapCrashE2e from "./map-crash-e2e";
import mapNotes from "./map-notes";
import mapNotesCrowd from "./map-notes-crowd";
import mapTools from "./map-tools";
import mapVariants from "./map-variants";
import midCombat from "./mid-combat";
import notes from "./notes";
import notesToken from "./notes-token";
import notifications from "./notifications";
import overviewCrowd from "./overview-crowd";
import overviewScenes from "./overview-scenes";
import overviewVisual from "./overview-visual";
import partyBoard from "./party-board";
import partyCmp from "./party-cmp";
import partyLoot from "./party-loot";
import partyS5 from "./party-s5";
import physicalDiceCombat from "./physical-dice-combat";
import playerColours from "./player-colours";
import pmMemory from "./pm-memory";
import pmMemoryE2e from "./pm-memory-e2e";
import prefsS6 from "./prefs-s6";
import prefsS6E2e from "./prefs-s6-e2e";
import productUpdates from "./product-updates";
import productUpdatesE2e from "./product-updates-e2e";
import propTools from "./prop-tools";
import remUiE2e from "./rem-ui-e2e";
import remindersStrongholds from "./reminders-strongholds";
import restE2e from "./rest-e2e";
import rsE2e from "./rs-e2e";
import ruleTriggers from "./rule-triggers";
import rulesEffects from "./rules-effects";
import s14KitE2e from "./s14-kit-e2e";
import s14ToastsE2e from "./s14-toasts-e2e";
import s15FrameE2e from "./s15-frame-e2e";
import s15ToastsE2e from "./s15-toasts-e2e";
import sceneTools from "./scene-tools";
import sceneToolsProps from "./scene-tools-props";
import scenes from "./scenes";
import scenesList from "./scenes-list";
import sessionSim from "./session-sim";
import sessionSim7 from "./session-sim-7";
import sessionSim8 from "./session-sim-8";
import sessionSim9 from "./session-sim-9";
import sessionSim10 from "./session-sim-10";
import sessionSim11 from "./session-sim-11";
import sessionSim12 from "./session-sim-12";
import sessionSim13 from "./session-sim-13";
import sessionSim17 from "./session-sim-17";
import sessionSim18 from "./session-sim-18";
import sessions from "./sessions";
import sessionsLootE2e from "./sessions-loot-e2e";
import sessionsManaged from "./sessions-managed";
import sessionsOldShape from "./sessions-old-shape";
import settings from "./settings";
import settingsE2e from "./settings-e2e";
import sheetLinks from "./sheet-links";
import spPalette from "./sp-palette";
import spPaletteE2e from "./sp-palette-e2e";
import spRules from "./sp-rules";
import spRulesE2e from "./sp-rules-e2e";
import spS9 from "./sp-s9";
import spS9E2e from "./sp-s9-e2e";
import spS9Shared from "./sp-s9-shared";
import spS9SharedE2e from "./sp-s9-shared-e2e";
import spellFx from "./spell-fx";
import stats from "./stats";
import statsB from "./stats-b";
import statsBE2e from "./stats-b-e2e";
import statsBPast from "./stats-b-past";
import statsBUiE2e from "./stats-b-ui-e2e";
import statsCampaignE2e from "./stats-campaign-e2e";
import statsDiceE2e from "./stats-dice-e2e";
import statsE2e from "./stats-e2e";
import statsPast from "./stats-past";
import statsSessionsE2e from "./stats-sessions-e2e";
import statsWindowE2e from "./stats-window-e2e";
import strongholdReports from "./stronghold-reports";
import syncProbe from "./sync-probe";
import t2AwardsE2e from "./t2-awards-e2e";
import t2PetHiddenE2e from "./t2-pet-hidden-e2e";
import tableTools from "./table-tools";
import tableToolsE2e from "./table-tools-e2e";
import tableToolsPaused from "./table-tools-paused";
import tableToolsPausedE2e from "./table-tools-paused-e2e";
import templateLooks from "./template-looks";
import themeGilt from "./theme-gilt";
import toastHomeE2e from "./toast-home-e2e";
import tokenArtUpdate from "./token-art-update";
import tokenForms from "./token-forms";
import tokenMirrors from "./token-mirrors";
import tplMenu from "./tpl-menu";
import traps from "./traps";
import trapsApply from "./traps-apply";
import trayAttacks from "./tray-attacks";
import undoMoveE2e from "./undo-move-e2e";
import usesNegative from "./uses-negative";
import vision from "./vision";
import visionParty from "./vision-party";
import visualKit from "./visual-kit";
import wallKinds from "./wall-kinds";
import wfFrame from "./wf-frame";
import wfFrameE2e from "./wf-frame-e2e";
import windowsS5 from "./windows-s5";
import x1ToastsE2e from "./x1-toasts-e2e";
import x2SkipE2e from "./x2-skip-e2e";

export const bundles: readonly Bundle[] = [
  base,
  sessionSim,
  campaignSwitch,
  syncProbe,
  assetLibrary,
  assetAccess,
  entities,
  scenes,
  notifications,
  diceLog,
  characterSheet,
  combat,
  midCombat,
  partyLoot,
  characterSheetFull,
  combatExtras,
  effectModifiers,
  fog,
  sceneToolsProps,
  sceneTools,
  fogScn,
  diceExtras,
  partyBoard,
  compendium,
  ruleTriggers,
  vision,
  sessionSim7,
  compendiumFull,
  visionParty,
  diceDisplay,
  rulesEffects,
  mapTools,
  furyLogLine,
  physicalDiceCombat,
  tokenArtUpdate,
  usesNegative,
  sessionSim8,
  sessionSim9,
  windowsS5,
  lateDamage,
  partyS5,
  dicePolish,
  cmpImages,
  tplMenu,
  initChipsEffect,
  partyCmp,
  playerColours,
  logNoteColours,
  prefsS6,
  prefsS6E2e,
  // Sprint 6 track CP (fix/cp-core)
  companionsPrep,
  companions,
  companionsE2e,
  companionsStart,
  companionsAlly,
  imageSearch,
  sessionSim10,
  sessionSim11,
  toastHomeE2e,
  initRowsE2e,
  lootSubtractE2e,
  // Sprint 6 track CP (build/cp-pets)
  cpPetsE2e,
  cpTokens,
  // Sprint 7 track FU (fix/fu-small-copy)
  fuSmallCopy,
  // Sprint 7 track FU (fix/fu-combat)
  fuS7,
  fuS7E2e,
  // Sprint 7 track FU (fix/fu-map)
  fuMapE2e,
  // Sprint 7 track GM (fix/gems-core)
  gems,
  gemsHidden,
  gemsE2e,
  // Sprint 7 track GM (build/gems-reroll)
  gemsRerollE2e,
  // Sprint 7 track ST (fix/st-core)
  statsPast,
  stats,
  statsE2e,
  // Sprint 7 track GM (build/gems-sheet)
  gemsUiE2e,
  // Sprint 7 track GM (build/gems-combat)
  gemsCombatE2e,
  // Sprint 7 track ST (build/st-window)
  statsWindowE2e,
  // Sprint 8 track WF (fix/placer-core)
  wfFrame,
  wfFrameE2e,
  // Sprint 8 track TT (fix/tt-core): the sprint-8 gate bundle, each track appends its units
  sessionSim12,
  // Sprint 8 track SB (build/sb-core)
  statsB,
  statsBE2e,
  statsBPast,
  // Sprint 8 track TT (build/tt-sounds): alert sounds
  alertSounds,
  alertSoundsE2e,
  // Sprint 8 track CB (fix/cb-core)
  combatPolish,
  cbReorderE2e,
  cbTurnRingE2e,
  cbPartyE2e,
  // Sprint 8 track TT (build/tt-dice): macros + roll requests
  tableTools,
  tableToolsE2e,
  // Sprint 8 track SB (build/sb-stats-ui)
  statsBUiE2e,
  // Sprint 8 track TT (build/tt-pause): the pause screen
  tableToolsPaused,
  tableToolsPausedE2e,
  // Sprint 9 track PM (fix/window-memory): aliases of session-sim-12
  pmMemory,
  pmMemoryE2e,
  // Sprint 9 track RS (fix/rs-core): the sprint-9 gate bundle (each track appends its units)
  sessionSim13,
  remindersStrongholds,
  rsE2e,
  // Sprint 9 track RS (build/rem-ui): the reminders UI e2e
  remUiE2e,
  // Sprint 9 track RS (build/hold-ui): Strongholds tab + window E2E
  holdUiE2e,
  // Sprint 9 track FX (fix/fx-dice-lines): dice + gems lines
  fxDiceE2e,
  // Sprint 9 track FX (fix/fx-toasts-feed): toast stack + kill feed
  fxToastsE2e,
  // Sprint 9 track SP (build/sp-palette): aliases of session-sim-12 for the palette
  spPalette,
  spPaletteE2e,
  // Sprint 9 track FX (fix/fx-sync-shell): stale-chunk reload e2e alias, FX3's bundle
  fxStaleChunkE2e,
  fxS9,
  // Sprint 9 track SP (build/sp-rules): rules quick reference
  spRules,
  spRulesE2e,
  // Sprint 9 track RS (build/hold-stores): Stores tab E2E
  holdStoresE2e,
  // Sprint 9 track SP (build/sp-recap): the SP walkthrough bundle + the shared recap
  spS9,
  spS9Shared,
  spS9E2e,
  spS9SharedE2e,
  // Sprint 10 track H3 (fix/h3-toasts): toast stack e2e alias of session-sim-13
  h3ToastsE2e,
  // Sprint 10 H2 (fix/h2-frame): window frame + Party Manager walkthrough and e2e aliases
  h2Frame,
  h2FrameE2e,
  h2FitE2e,
  // Sprint 10 track H1 (fix/h1-combat-dice): the prompt Roll e2e (BL-105)
  h1PromptRollE2e,
  // Sprint 10 track H (fix/h4-rules-misc): rules, recap, strongholds and small fixes
  h4RulesE2e,
  h4RecapE2e,
  h4StoresE2e,
  // Sprint 10 T2 (fix/s10-dm-calls): DM calls BL-111 / BL-114 e2e aliases
  t2AwardsE2e,
  t2PetHiddenE2e,
  // Sprint 10 T3 (fix/stats-campaign): the Stats Campaign tab e2e alias of stats-b
  statsCampaignE2e,
  // Sprint 11 F2 (fix/f2-toasts): toast keep-outs e2e alias of session-sim-13 (BL-108)
  f2ToastsE2e,
  // Sprint 11 F1 (fix/f1-frame): frame + camera fixes walkthrough and e2e aliases
  f1Frame,
  f1FrameE2e,
  f1FitE2e,
  // Sprint 11 track F3 (fix/f3-combat-dice): combat + dice fixes walkthrough and e2e bundles
  f3CombatDice,
  f3SkipE2e,
  f3PromptTrayE2e,
  // Sprint 12 X1 (fix/x1-toasts): toast fixes e2e alias of session-sim-13 (BL-118–120)
  x1ToastsE2e,
  // Sprint 12 X2 (fix/x2-stats-combat): stats awards, skip toast e2e bundles
  x2SkipE2e,
  // Sprint 12 T2 (build/theme-gilt): Gilt & Stone walkthrough + theme-geometry e2e
  themeGilt,
  // Sprint 13 K2 (build/kit-initiative): Initiative rows walkthrough + kit-initiative e2e
  kitInitiative,
  // Sprint 13 K1 (build/kit-log): Game log rows walkthrough + kit-log e2e
  kitLog,
  // Sprint 13 K3 (build/kit-notices): notices + damage card walkthrough + kit-notices e2e
  kitNotices,
  // Sprint 13 K4 (build/kit-library): compendium, Party status, Creatures, sheet header walkthrough
  // + kit-library e2e
  kitLibrary,
  // Sprint 13 K7 (build/kit-statblock): the kit-parity world (K6 parity walkthrough, K7
  // walkthrough + kit-statblock e2e)
  kitParity,
  // Sprint 13 K13 (build/kit-round3-sheet): wide sheet, compendium rows, top bar walkthrough +
  // kit-round3 e2e
  kitRound3,
  // Sprint 13 K12 (build/kit-round3-combat): kit-parity + companion groups (K12 walkthrough)
  kitRound3Combat,
  // Sprint 14 F2 (fix/s14-toasts): toasts / popups / notifications e2e alias of session-sim-13
  s14ToastsE2e,
  // Sprint 14 F3 (fix/s14-kit): kit nits e2e alias of session-sim-13
  s14KitE2e,
  // Test infra (fix/test-infra, #368): screenshot baselines (e2e `visual`)
  visualKit,
  // Spell FX core (fix/vfx-core): Cast, hit cues and auras walkthrough + spell-fx e2e
  spellFx,
  // Token mirrors (build/token-mirrors)
  tokenMirrors,
  // Agent / MCP API (build/agent-core): read tools, plan_check, mcp:call walkthroughs
  agentApi,
  // Rest buttons (fix/rest-buttons): char.rest e2e
  restE2e,
  // Rename / delete an image (fix/image-manage, #386): image-manage e2e
  imageManageE2e,
  // Tray attacks (fix/tray-core, #385): staged parts, rowless cards, Use as attack / damage
  trayAttacks,
  // Assets window (fix/assets-window, #394): assets-window e2e
  assetsWindowE2e,
  // Compendium expansion core (fix/cmpx-core): replaced entries, preset inheritance
  cmpxCore,
  // Compendium expansion token art (build/cmpx-art): imported batch with art paths
  cmpxArt,
  // Overview scenes core (fix/ovw-core): overviews, items, one shown
  overviewScenes,
  // Overview scenes miniatures (build/ovw-minis): the 300-item crowd, walkthrough step 12
  overviewCrowd,
  // Overview screenshots (build/ovw-minis): `overview-scenes` in its own server
  overviewVisual,
  // Compendium expansion panel (build/cmpx-panel): 5etools import walkthrough + e2e
  cmpx5etools,
  // Scenes window list (fix/scenes-window-qol): `scenes` in its own server
  scenesList,
  // Game log menu and details (build/log-menu)
  diceLogMenuE2e,
  // Full session simulation after sim-16 (fix/housekeeping-sim)
  sessionSim17,
  // Sprint 15 frame (fix/s15-frame): its e2e on a server of its own
  s15FrameE2e,
  // Send to game log (build/log-share)
  logShare,
  // Sprint 15 (fix/s15-toasts): toasts off the PCs and sheet buttons e2e alias of session-sim-13
  s15ToastsE2e,
  // Windows and one-way walls (build/wall-kinds): `vision` in its own server
  wallKinds,
  // The Luck tab's d20 chart e2e alias of stats-b (build/luck-d20-chart)
  statsDiceE2e,
  // Sheet names linking to compendium entries (build/sheet-compendium-links)
  sheetLinks,
  // Linked notes records (build/notes-core)
  notes,
  // Linked notes N7 (fix/notes-sim): the full session simulation with notes
  sessionSim18,
  // Class resources (build/cres-pact): pact slots, pact weapon
  classResources,
  // Undo a counted move (build/undo-move): late-damage's moves in their own server
  undoMoveE2e,
  // Compendium entry on players' screens (build/item-present, #458)
  itemPresent,
  // Linked notes N9 token notes (build/notes-token)
  notesToken,
  // Animated tokens (build/animated-tokens)
  animatedTokens,
  // Token forms (build/token-forms)
  tokenForms,
  // Template looks (build/zone-looks, #466)
  templateLooks,
  // Map variants and player switches (build/map-variants)
  mapVariants,
  // Creature tags (fix/creature-tags, FR-ENT-45)
  creatureTags,
  // Prop tools (build/prop-tools)
  propTools,
  // Map notes core (fix/mapn-core)
  mapNotes,
  // Map notes UI (build/map-notes-ui): walkthrough step 9
  mapNotesCrowd,
  // Traps core (build/traps)
  traps,
  trapsApply,
  // Encounters list organisation (fix/encounters-organise)
  encounterList,
  // Settings (build/settings)
  settings,
  settingsE2e,
  // Map error card (fix/play-safety, #489)
  mapCrashE2e,
  // Session timeline (build/session-timeline)
  sessions,
  // Product updates (build/product-updates)
  productUpdates,
  productUpdatesE2e,
  // Loot by session (build/loot-sessions)
  sessionsLootE2e,
  // Area spells (build/area-spells)
  areaSpells,
  // In-game calendar (build/calendar)
  calendar,
  calendarE2e,
  // Sessions (build/sessions)
  sessionsManaged,
  statsSessionsE2e,
  sessionsOldShape,
  // Stronghold reports (build/stronghold-details)
  strongholdReports,
  hrepE2e,
];
