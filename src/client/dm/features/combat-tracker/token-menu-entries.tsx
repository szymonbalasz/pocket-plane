// Combat's token menu entries (FR-CBT-30, FR-MAP-29): "Damage / heal…", "Undo move" (FR-CBT-181,
// #457: only while it has a step), "Set as ally / enemy" (FR-CBT-104, #252), "Companion ▸"
// (FR-CBT-118, sprint 6: monsters) and "Remove from combat" on a token bound to an active,
// non-removed combatant. Items render nothing otherwise. "Add to encounter ▸" (FR-CBT-182, #487):
// the token's creature (with the selection's, FR-MAP-152) into a new or a planned encounter;
// order 78, after combat-extras' Add to combat / Link / Unlink (75–77).

import {
  ENCOUNTER_FOLDER_TYPE,
  type EncounterFolderRecord,
} from "@shared/combat-tracker/encounter-list";
import {
  CBT_INTENTS,
  COMBATANT_TYPE,
  type CombatantView,
  ENCOUNTER_ENTRY_TYPE,
  ENCOUNTER_TYPE,
  type EncounterEntryRecord,
  type EncounterRecord,
} from "@shared/combat-tracker/schemas";
import { TOKEN_TYPE, type TokenRecord } from "@shared/scenes-map/schemas";
import { ApiError } from "@ui/api";
import {
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@ui/components/ui/menus";
import { useCbtIntent } from "@ui/features/combat-tracker/store";
import { ENCOUNTERS_KIND } from "@ui/features/combat-tracker/window";
import { useDefinitions } from "@ui/features/compendium/definitions";
import { useOpenWindow } from "@ui/features/play-shell/ShellContext";
import { useRecords, useSync } from "@ui/sync/store";
import { HeartPulseIcon, PlusIcon, SwordsIcon, Undo2Icon, UserMinusIcon } from "lucide-react";
import { Fragment, useMemo } from "react";
import { toast } from "sonner";
import { useActedOnIds } from "../scenes-map/selection";
import type { TokenMenuEntry, TokenMenuItemProps } from "../scenes-map/token-menu";
import { addPicks, picksFromTokens } from "./add-to-encounter";
import { CompanionMenu } from "./companion-menu";
import { draftOf } from "./encounter-draft";
import { plannedGroups } from "./encounter-list-view";
import { setOpenEncounter, useOpenEncounter } from "./open-encounter";
import { useCombatDialogs } from "./popup-store";
import { combatRest } from "./rest";
import { SideMenu } from "./side-menu";

function useBound(tokenId: string): CombatantView | undefined {
  const all = useRecords<CombatantView>(COMBATANT_TYPE);
  return all.find((c) => c.tokenId === tokenId && c.active !== false && !c.removed);
}

export const combatTokenMenu: readonly TokenMenuEntry[] = [
  {
    id: "cbt.hp",
    order: 70,
    Item: function HpItem({ token }: TokenMenuItemProps) {
      const c = useBound(token.id);
      const openHp = useCombatDialogs((s) => s.openHp);
      if (!c) return null;
      return (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuItem data-testid="cbt-token-menu-hp" onSelect={() => openHp(c.id)}>
            <HeartPulseIcon /> Damage / heal…
          </DropdownMenuItem>
        </>
      );
    },
  },
  {
    id: "cbt.undo-move",
    order: 70.2,
    Item: function UndoMoveItem({ token }: TokenMenuItemProps) {
      const c = useBound(token.id);
      const { send, disabled } = useCbtIntent();
      const step = c?.moveSteps?.at(-1);
      if (!c || !step || step.tokenId !== token.id) return null;
      return (
        <DropdownMenuItem
          data-testid="cbt-token-menu-undo-move"
          data-record-id={c.id}
          disabled={disabled}
          onSelect={() =>
            void send(CBT_INTENTS.undoMove, { combatantId: c.id, expectedStepId: step.id })
          }
        >
          <Undo2Icon /> {undoMoveLabel(step.ft)}
        </DropdownMenuItem>
      );
    },
  },
  {
    id: "cbt.side",
    order: 70.5,
    Item: function SideItem({ token }: TokenMenuItemProps) {
      const c = useBound(token.id);
      if (!c) return null;
      return <SideMenu c={c} testId="cbt-token-menu-side" />;
    },
  },
  {
    id: "cbt.companion",
    order: 70.6,
    Item: function CompanionItem({ token }: TokenMenuItemProps) {
      const c = useBound(token.id);
      if (!c) return null;
      return <CompanionMenu c={c} testId="cbt-token-menu-companion" />;
    },
  },
  {
    id: "cbt.remove",
    order: 71,
    Item: function RemoveItem({ token }: TokenMenuItemProps) {
      const c = useBound(token.id);
      const { send, disabled } = useCbtIntent();
      if (!c) return null;
      return (
        <DropdownMenuItem
          data-testid="cbt-token-menu-remove"
          disabled={disabled}
          onSelect={() => void send("cbt.setRemoved", { combatantId: c.id, removed: true })}
        >
          <UserMinusIcon /> Remove from combat
        </DropdownMenuItem>
      );
    },
  },
  { id: "cbt.add-to-encounter", order: 78, Item: AddToEncounterItem },
];

function restError(err: unknown) {
  toast.error(err instanceof ApiError ? err.message : "Something went wrong");
}

const CAPPED = "At most 20 of one creature: the rest were not added";

/** FR-CBT-182: "Add to encounter ▸ New encounter / ‹planned encounters›". */
function AddToEncounterItem({ token }: TokenMenuItemProps) {
  const ids = useActedOnIds(token.id);
  const tokens = useRecords<TokenRecord>(TOKEN_TYPE);
  const acted = useMemo(() => {
    const byId = new Map(tokens.map((t) => [t.id, t]));
    return ids.flatMap((id) => byId.get(id) ?? []);
  }, [ids, tokens]);
  const defIds = useMemo(() => [...new Set(acted.map((t) => t.definitionId))], [acted]);
  const defs = useDefinitions(defIds);
  const picks = picksFromTokens(acted, (id) => defs.byId.get(id));
  const encounters = useRecords<EncounterRecord>(ENCOUNTER_TYPE);
  const folders = useRecords<EncounterFolderRecord>(ENCOUNTER_FOLDER_TYPE);
  const allEntries = useRecords<EncounterEntryRecord>(ENCOUNTER_ENTRY_TYPE);
  const [openId] = useOpenEncounter();
  const campaignId = useSync((s) => s.store.you?.campaignId ?? null);
  const live = useSync((s) => s.state === "live");
  const openWindow = useOpenWindow();
  if (picks.ids.length === 0) return null;
  // FR-CBT-191: the open one first, then by folder in list order.
  const { open, groups } = plannedGroups(folders, encounters, openId);
  const show = (id: string) => {
    setOpenEncounter(campaignId, id);
    openWindow(ENCOUNTERS_KIND);
  };
  const createNew = () => {
    const { entries, capped } = addPicks([], picks.ids);
    combatRest
      // FR-CBT-187: for the scene these tokens are on.
      .createEncounter({
        name: "New encounter",
        partyCharacterIds: null,
        entries,
        sceneId: token.sceneId,
      })
      .then((r) => {
        if (r) show(r.encounter.id);
        if (capped) toast.info(CAPPED);
      }, restError);
  };
  const addTo = (e: EncounterRecord) => {
    const draft = draftOf(e, allEntries);
    const { entries, capped } = addPicks(draft.entries, picks.ids);
    combatRest.updateEncounter(e.id, { ...draft, entries }).then(() => {
      show(e.id);
      if (capped) toast.info(CAPPED);
    }, restError);
  };
  const n = picks.ids.length;
  return (
    <>
      <DropdownMenuSeparator />
      <DropdownMenuSub>
        <DropdownMenuSubTrigger
          data-testid="cbt-token-menu-add-encounter"
          data-count={n}
          disabled={!live}
        >
          <SwordsIcon /> {n > 1 ? `Add ${n} to encounter` : "Add to encounter"}
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent className="max-w-64">
          <DropdownMenuItem data-testid="cbt-token-menu-add-encounter-new" onSelect={createNew}>
            <PlusIcon /> New encounter
          </DropdownMenuItem>
          {open && (
            <>
              <DropdownMenuSeparator />
              <Target e={open} isOpen onSelect={() => addTo(open)} />
            </>
          )}
          {groups.map((g) => (
            <Fragment key={g.path}>
              <DropdownMenuSeparator />
              {g.path && (
                <DropdownMenuLabel
                  data-testid="cbt-token-menu-add-encounter-folder"
                  className="max-w-64 truncate text-xs font-normal text-muted-foreground"
                >
                  {g.path}
                </DropdownMenuLabel>
              )}
              {g.encounters.map((e) => (
                <Target key={e.id} e={e} isOpen={false} onSelect={() => addTo(e)} />
              ))}
            </Fragment>
          ))}
        </DropdownMenuSubContent>
      </DropdownMenuSub>
    </>
  );
}

function Target({
  e,
  isOpen,
  onSelect,
}: {
  e: EncounterRecord;
  isOpen: boolean;
  onSelect(): void;
}) {
  return (
    <DropdownMenuItem
      data-testid="cbt-token-menu-add-encounter-to"
      data-record-id={e.id}
      onSelect={onSelect}
    >
      <span className="min-w-0 flex-1 truncate">{e.name}</span>
      {isOpen && <span className="ml-2 text-xs text-muted-foreground">Open</span>}
    </DropdownMenuItem>
  );
}

/** FR-CBT-181: the item's copy, e.g. "Undo move (10 ft)". */
export function undoMoveLabel(ft: number): string {
  return `Undo move (${ft} ft)`;
}
