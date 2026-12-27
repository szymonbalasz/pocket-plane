// Domain event registry. Append-only (AGENTS §9.9): add your feature's events below.
import * as assetsPipeline from "./assets-pipeline";
import * as calendar from "./calendar";
import * as campaignManagement from "./campaign-management";
import * as characterSheet from "./character-sheet";
import * as combatExtras from "./combat-extras";
import * as combatTracker from "./combat-tracker";
import * as compendium from "./compendium";
import * as diceExtras from "./dice-extras";
import * as diceRollLog from "./dice-roll-log";
import * as effectModifiers from "./effect-modifiers";
import * as entities from "./entities";
import * as fogOfWar from "./fog-of-war";
import * as gems from "./gems";
import * as liveSync from "./live-sync";
import * as mapNotes from "./map-notes";
import * as notifications from "./notifications";
import * as overviewScenes from "./overview-scenes";
import * as partyBoard from "./party-board";
import * as partyLoot from "./party-loot";
import * as playerSwitches from "./player-switches";
import * as reminders from "./reminders";
import * as sceneTools from "./scene-tools";
import * as scenesMap from "./scenes-map";
import * as spellFx from "./spell-fx";
import * as strongholds from "./strongholds";
import * as tokenForms from "./token-forms";
import * as tokenMirrors from "./token-mirrors";
import { type DomainEventDef, isDomainEventDef } from "./types";
import * as walks from "./walks";

export type { DomainEventDef } from "./types";
export { defineEvent } from "./types";

export const domainEvents: readonly DomainEventDef[] = [
  ...Object.values(campaignManagement),
  ...Object.values(liveSync),
  ...Object.values(assetsPipeline),
  ...Object.values(entities),
  ...Object.values(scenesMap),
  // Combat (fix/combat-core). These modules also export enums and payload schemas: keep events only.
  ...[diceRollLog, characterSheet, notifications, combatTracker].flatMap((m) =>
    Object.values(m).filter(isDomainEventDef),
  ),
  // Reward (build/party-loot): the module also exports the endpoint schema.
  ...Object.values<unknown>(partyLoot).filter(isDomainEventDef),
  // combat-extras (fix/cbtx-core).
  ...Object.values<unknown>(combatExtras).filter(isDomainEventDef),
  // effect-modifiers (fix/mod-core).
  ...Object.values<unknown>(effectModifiers).filter(isDomainEventDef),
  // fog-of-war (fix/fog-core).
  ...Object.values<unknown>(fogOfWar).filter(isDomainEventDef),
  // scene-tools (fix/scn-core).
  ...Object.values<unknown>(sceneTools).filter(isDomainEventDef),
  // party-board (build/party-core).
  ...Object.values<unknown>(partyBoard).filter(isDomainEventDef),
  // compendium (fix/cmp-core).
  ...Object.values<unknown>(compendium).filter(isDomainEventDef),
  // dice-extras (fix/dicex-look-core).
  ...Object.values<unknown>(diceExtras).filter(isDomainEventDef),
  // gems (fix/gems-core).
  ...Object.values<unknown>(gems).filter(isDomainEventDef),
  // reminders + strongholds (fix/rs-core).
  ...Object.values<unknown>(reminders).filter(isDomainEventDef),
  ...Object.values<unknown>(strongholds).filter(isDomainEventDef),
  // token-mirrors (build/token-mirrors).
  ...Object.values<unknown>(tokenMirrors).filter(isDomainEventDef),
  // spell-fx (fix/vfx-core).
  ...Object.values<unknown>(spellFx).filter(isDomainEventDef),
  // overview scenes (fix/ovw-core).
  ...Object.values<unknown>(overviewScenes).filter(isDomainEventDef),
  // token forms (build/token-forms, ADR-0081).
  ...Object.values<unknown>(tokenForms).filter(isDomainEventDef),
  // player switches (build/player-switches, ADR-0082).
  ...Object.values<unknown>(playerSwitches).filter(isDomainEventDef),
  // map notes (fix/mapn-core).
  ...Object.values<unknown>(mapNotes).filter(isDomainEventDef),
  // in-game calendar (build/calendar).
  ...Object.values<unknown>(calendar).filter(isDomainEventDef),
  // walks (build/token-walk).
  ...Object.values<unknown>(walks).filter(isDomainEventDef),
];

/** `cause.name` of presence changes (not a domain event, CON-07). */
export const PRESENCE_CAUSE = "presence";
