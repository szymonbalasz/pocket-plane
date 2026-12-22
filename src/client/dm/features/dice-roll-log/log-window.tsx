// DM `dice.log` window: the shared game log + the public log settings gear (FR-DICE-22, 23).
import { Button } from "@ui/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@ui/components/ui/controls";
import { Tip } from "@ui/components/ui/tip";
import { openSheetFor } from "@ui/features/character-sheet/selection";
import { CHAR_SHEET_KIND } from "@ui/features/character-sheet/window";
import { GameLog } from "@ui/features/dice-roll-log/GameLog";
import type { ActorCreature } from "@ui/features/dice-roll-log/logic";
import { diceLogWindowBase, LOG_USEFUL, logSize } from "@ui/features/dice-roll-log/window";
import { defineWindow } from "@ui/features/play-shell/registry";
import { useOpenWindow } from "@ui/features/play-shell/ShellContext";
import { SettingsIcon } from "lucide-react";
import { useOpenStatBlock } from "../entities/statblock/store";
import { PublicCategories } from "./PublicCategories";

/** FR-DICE-23: the gear's Popover. */
function SettingsPopover() {
  return (
    <Popover>
      <Tip content="Public log settings">
        <PopoverTrigger asChild>
          <Button
            data-testid="dice-settings-open"
            size="icon"
            variant="ghost"
            className="size-7"
            aria-label="Public log settings"
          >
            <SettingsIcon className="size-4" />
          </Button>
        </PopoverTrigger>
      </Tip>
      <PopoverContent align="end" side="top" className="w-60">
        <p className="mb-1 text-sm font-medium">Players see my rolls of</p>
        <p className="mb-3 text-xs text-muted-foreground">
          Applies to new rolls only. Player rolls are always public.
        </p>
        <PublicCategories
          testId="dice-settings-category"
          idPrefix="dice-settings"
          className="flex flex-col gap-2"
        />
      </PopoverContent>
    </Popover>
  );
}

/**
 * FR-DICE-103: a line's creature: a character's sheet, else its stat block with the token menu's
 * opener (bound to its combatant when the name is one).
 */
function useOpenCreature() {
  const openStatBlock = useOpenStatBlock();
  const openWindow = useOpenWindow();
  return (c: ActorCreature) => {
    if (c.kind === "character") {
      openSheetFor(c.id, "character");
      openWindow(CHAR_SHEET_KIND);
    } else {
      openStatBlock({
        definitionId: c.id,
        ...(c.combatantId ? { combatantId: c.combatantId } : {}),
      });
    }
  };
}

function DmLogBody() {
  return <GameLog dmTools={<SettingsPopover />} openCreature={useOpenCreature()} />;
}

export const dmDiceLogWindow = defineWindow({
  ...diceLogWindowBase,
  clients: ["dm"],
  // DM: bottom-left, clear of the tool rail (map-first, #162; protocol §24); 1150×280 wide +
  // tall, 690 / 200 below (FR-DICE-38, OQ-KIT-02 B); the sprint-4 460×240 and the pre-kit
  // 1150×240 / 690×160 take the new default (FR-SHELL-53).
  defaultSize: logSize({ w: 1150, h: 280 }),
  previousDefaults: [
    { w: 460, h: 240 },
    { w: 1150, h: 240 },
    { w: 690, h: 160 },
  ],
  usefulSize: LOG_USEFUL,
  defaultPosition: { anchor: "bottom-left", dx: 56 },
  component: DmLogBody,
});
