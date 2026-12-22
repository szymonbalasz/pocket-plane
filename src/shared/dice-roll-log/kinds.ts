// Log-entry kind registry (FR-DICE-18, protocol §26). APPEND-ONLY (AGENTS §9.9): a feature adds
// one import and one line in the list for each of its kinds; nothing else changes here.

import { calMoveKind } from "../calendar/log-kind";
import { resourceUseLogKind } from "../character-sheet/resource-use-kind";
import { charRestLogKind } from "../character-sheet/rest-kind";
import { companionLogKind } from "../combat-tracker/companion-kind";
import { attackLogKind, hpLogKind } from "../combat-tracker/log-kinds";
import { savesLogKind } from "../combat-tracker/saves-kind";
import { sideLogKind } from "../combat-tracker/side-kind";
import { gemAwardKind, gemSpendKind } from "../gems/log-kinds";
import { shareLogKind } from "../log-share/kind";
import { outcomeLogKind } from "../traps/outcome-kind";
import type { AnyLogKind } from "./kind-types";
import { rollKind } from "./roll-kind";

const kinds: AnyLogKind[] = [
  rollKind, // roll (dice-roll-log, FR-DICE-20)
  attackLogKind, // cbt.attack (combat-tracker, FR-CBT-24)
  hpLogKind, // cbt.hp (combat-tracker, FR-CBT-24)
  sideLogKind, // cbt.side (combat-tracker, FR-CBT-99)
  companionLogKind, // cbt.companion (combat-tracker, FR-CBT-122)
  gemAwardKind, // gem.award (gems, FR-GEM-09; feature `gems`)
  gemSpendKind, // gem.spend (gems, FR-GEM-12; feature `gems`)
  charRestLogKind, // char.rest (character-sheet-full, FR-CHARX-124)
  shareLogKind, // share.entry (log-share, FR-SHARE-05)
  resourceUseLogKind, // char.resourceUse (class-resources, FR-CRES-12)
  outcomeLogKind, // dicex.outcome (traps, FR-TRAP-09)
  savesLogKind, // cbt.saves (combat-tracker, FR-AREA-21)
  calMoveKind, // cal.move (calendar, FR-CAL-08; feature `calendar`, not play)
];

const byKind = new Map<string, AnyLogKind>();
for (const k of kinds) {
  if (byKind.has(k.kind)) throw new Error(`Log-entry kind "${k.kind}" registered twice`);
  byKind.set(k.kind, k);
}

/** The registered kind, or undefined (server: `internal`; client: "Unsupported entry"). */
export function getLogKind(kind: string): AnyLogKind | undefined {
  return byKind.get(kind);
}

export const logKindNames = (): string[] => [...byKind.keys()];
