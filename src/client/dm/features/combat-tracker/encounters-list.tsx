// The Encounters window's list (FR-CBT-183–190): the started encounter pinned on top, then nested
// folders and encounters in one arranged order (the Scenes list's tree, drag and menus,
// FR-MAP-116–118), Show ended and This scene switches (browser-local), search over names and
// creatures, and rows with difficulty, creature count and scene. Row menus on "…" and
// right-click: Open, Duplicate, Scene ▸, Move to… / up / down, Delete…. REST, not optimistic.

import { CREATURE_SHEET_TYPE, type CreatureSheetRecord } from "@shared/character-sheet/sheet";
import { difficultyMethods, rateEncounter } from "@shared/combat-tracker/difficulty";
import {
  ENCOUNTER_FOLDER_TYPE,
  type EncounterFolderRecord,
} from "@shared/combat-tracker/encounter-list";
import {
  ENCOUNTER_ENTRY_TYPE,
  ENCOUNTER_TYPE,
  type EncounterEntryRecord,
  type EncounterRecord,
} from "@shared/combat-tracker/schemas";
import {
  canMoveFolder,
  canNestIn,
  folderSubtree,
  moveSteps,
  sceneTree,
} from "@shared/scenes-map/list-tree";
import { FolderName, SCENE_TYPE, type SceneRecord } from "@shared/scenes-map/schemas";
import { ApiError } from "@ui/api";
import { Button } from "@ui/components/ui/button";
import { ContextMenu, ContextMenuTrigger } from "@ui/components/ui/context-menu";
import { Switch } from "@ui/components/ui/controls";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  DropdownMenu,
  DropdownMenuTrigger,
} from "@ui/components/ui/menus";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  Tooltip,
} from "@ui/components/ui/overlays";
import { Badge, Skeleton } from "@ui/components/ui/primitives";
import { SearchInput } from "@ui/components/ui/search-input";
import { Tip } from "@ui/components/ui/tip";
import { cn } from "@ui/lib/utils";
import { useRecords, useSync } from "@ui/sync/store";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  ChevronRightIcon,
  CopyIcon,
  FolderIcon,
  FolderInputIcon,
  FolderPlusIcon,
  MapIcon,
  MoreHorizontalIcon,
  PencilIcon,
  PlusIcon,
  SquareArrowOutUpRightIcon,
  SwordsIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";
import { useId, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { flatRows } from "../scenes-map/list-drop";
import { ContextActions, DropdownActions, type MenuAction } from "../scenes-map/list-menu";
import { NameFormDialog } from "../scenes-map/NameFormDialog";
import { useListDrag } from "../scenes-map/use-list-drag";
import { useViewedScene } from "../scenes-map/view-state";
import { useDefinitions } from "./data";
import { useListPrefs } from "./encounter-list-prefs";
import {
  creatureCount,
  creatureNamesOf,
  type EncounterNode,
  encounterTree,
  folderPath,
  type ListEncounter,
  type ListFilters,
  searchEncounters,
} from "./encounter-list-view";
import { partyMembers } from "./party";
import { combatRest } from "./rest";

/** Indent per nesting level, shared by the nested list and the drop line. */
const NEST_STEP_REM = 1.25;

type Kind = "encounter" | "folder";

const fail = (err: unknown) => {
  toast.error(
    err instanceof ApiError || err instanceof Error ? err.message : "Something went wrong",
  );
};

/** What a row needs beyond its record. */
interface ListApi {
  live: boolean;
  folders: readonly EncounterFolderRecord[];
  folderOptions: readonly { id: string; name: string; depth: number }[];
  scenes: readonly SceneRecord[];
  siblings(parentId: string | null): readonly string[];
  move(kind: Kind, id: string, parentId: string | null, beforeId: string | null): void;
  dragId: string | null;
  dropInto: string | null;
  startDrag(
    e: React.PointerEvent<HTMLElement>,
    row: { kind: Kind; id: string; parentId: string | null; depth: number; open: boolean },
  ): void;
  isClosed(id: string): boolean;
  setOpen(id: string, open: boolean): void;
  open(id: string): void;
  meta(e: EncounterRecord): RowMeta;
  newEncounter(folderId: string | null): void;
  newFolder(parentId: string | null): void;
  renameFolder(f: EncounterFolderRecord): void;
  askDelete(e: EncounterRecord): void;
}

/** FR-CBT-190: the second line of a row. */
interface RowMeta {
  rating: string | null;
  creatures: number;
  sceneName: string | null;
}

// ---------- menus ----------

function moveActions(
  api: ListApi,
  prefix: string,
  { kind, id, parentId }: { kind: Kind; id: string; parentId: string | null },
  folders = api.folderOptions,
): MenuAction[] {
  const { up, down } = moveSteps(api.siblings(parentId), id);
  return [
    {
      type: "sub",
      testId: `${prefix}-menu-move`,
      icon: <FolderInputIcon />,
      label: "Move to…",
      items: [
        ...folders.map(
          (f): MenuAction => ({
            type: "item",
            testId: `${prefix}-move-target`,
            recordId: f.id,
            icon: <FolderIcon />,
            label: f.name,
            indent: f.depth,
            disabled: parentId === f.id,
            onSelect: () => api.move(kind, id, f.id, null),
          }),
        ),
        {
          type: "item",
          testId: `${prefix}-move-target`,
          recordId: "",
          label: "Root",
          disabled: parentId === null,
          onSelect: () => api.move(kind, id, null, null),
        },
      ],
    },
    {
      type: "item",
      testId: `${prefix}-menu-move-up`,
      icon: <ArrowUpIcon />,
      label: "Move up",
      disabled: !up,
      onSelect: () => up && api.move(kind, id, parentId, up.beforeId),
    },
    {
      type: "item",
      testId: `${prefix}-menu-move-down`,
      icon: <ArrowDownIcon />,
      label: "Move down",
      disabled: !down,
      onSelect: () => down && api.move(kind, id, parentId, down.beforeId),
    },
  ];
}

/** FR-CBT-187: Scene ▸ on a planned encounter: every scene, then None. */
function sceneActions(api: ListApi, e: EncounterRecord): MenuAction[] {
  if (e.status !== "planned") return [];
  const set = (sceneId: string | null) => combatRest.setEncounterScene(e.id, sceneId).catch(fail);
  return [
    {
      type: "sub",
      testId: "cbt-enc-row-menu-scene",
      icon: <MapIcon />,
      label: "Scene",
      items: [
        ...api.scenes.map(
          (s): MenuAction => ({
            type: "item",
            testId: "cbt-enc-row-scene-target",
            recordId: s.id,
            label: s.id === e.sceneId ? `✓ ${s.name}` : s.name,
            disabled: s.id === e.sceneId,
            onSelect: () => set(s.id),
          }),
        ),
        { type: "separator" },
        {
          type: "item",
          testId: "cbt-enc-row-scene-target",
          recordId: "",
          icon: <XIcon />,
          label: "None",
          disabled: e.sceneId === null,
          onSelect: () => set(null),
        },
      ],
    },
  ];
}

function encounterActions(api: ListApi, e: EncounterRecord, parentId: string | null): MenuAction[] {
  return [
    {
      type: "item",
      testId: "cbt-enc-row-menu-open",
      icon: <SquareArrowOutUpRightIcon />,
      label: "Open",
      onSelect: () => api.open(e.id),
    },
    {
      type: "item",
      testId: "cbt-enc-row-menu-duplicate",
      icon: <CopyIcon />,
      label: "Duplicate",
      onSelect: () => combatRest.duplicateEncounter(e.id).catch(fail),
    },
    ...sceneActions(api, e),
    ...(e.status === "started"
      ? []
      : moveActions(api, "cbt-enc-row", { kind: "encounter", id: e.id, parentId }).filter(
          // An ended one only changes folder: it trails its level, newest first (FR-CBT-184).
          (a) => e.status !== "ended" || (a.type === "sub" && a.testId === "cbt-enc-row-menu-move"),
        )),
    ...(e.status === "planned"
      ? [
          { type: "separator" } as const,
          {
            type: "item" as const,
            testId: "cbt-enc-row-menu-delete",
            icon: <Trash2Icon />,
            label: "Delete…",
            destructive: true,
            onSelect: () => api.askDelete(e),
          },
        ]
      : []),
  ];
}

function folderActions(
  api: ListApi,
  folder: EncounterFolderRecord,
  parentId: string | null,
): MenuAction[] {
  return [
    {
      type: "item",
      testId: "cbt-enc-folder-menu-new-encounter",
      icon: <SwordsIcon />,
      label: "New encounter",
      onSelect: () => api.newEncounter(folder.id),
    },
    {
      type: "item",
      testId: "cbt-enc-folder-menu-new-folder",
      icon: <FolderPlusIcon />,
      label: "New subfolder…",
      disabled: !canNestIn(api.folders, folder.id),
      onSelect: () => api.newFolder(folder.id),
    },
    { type: "separator" },
    {
      type: "item",
      testId: "cbt-enc-folder-menu-rename",
      icon: <PencilIcon />,
      label: "Rename…",
      onSelect: () => api.renameFolder(folder),
    },
    ...moveActions(
      api,
      "cbt-enc-folder",
      { kind: "folder", id: folder.id, parentId },
      api.folderOptions.filter((f) => canMoveFolder(api.folders, folder.id, f.id)),
    ),
    { type: "separator" },
    {
      type: "item",
      testId: "cbt-enc-folder-menu-delete",
      icon: <Trash2Icon />,
      label: "Delete folder",
      destructive: true,
      // A folder delete loses nothing: its contents move up a level (FR-CBT-183).
      onSelect: () => combatRest.deleteEncounterFolder(folder.id).catch(fail),
    },
  ];
}

// ---------- rows ----------

const STATUS_LABEL = { planned: "Planned", started: "Live", ended: "Ended" } as const;

function MenuButton({
  name,
  live,
  actions,
  testId,
}: {
  name: string;
  live: boolean;
  actions: MenuAction[];
  testId: string;
}) {
  return (
    <DropdownMenu>
      <Tip content={`Actions for ${name}`} off={!live}>
        <DropdownMenuTrigger asChild disabled={!live}>
          <Button
            size="icon"
            variant="ghost"
            className="size-7"
            aria-label={`Actions for ${name}`}
            data-testid={testId}
            disabled={!live}
          >
            <MoreHorizontalIcon className="size-4" />
          </Button>
        </DropdownMenuTrigger>
      </Tip>
      <DropdownActions actions={actions} />
    </DropdownMenu>
  );
}

function EncounterRow({
  api,
  encounter: e,
  parentId,
  depth,
  path,
  draggable = true,
}: {
  api: ListApi;
  encounter: EncounterRecord;
  parentId: string | null;
  depth: number;
  /** Search results: the folder it sits in. */
  path?: string;
  draggable?: boolean;
}) {
  const { live } = api;
  const actions = encounterActions(api, e, parentId);
  const meta = api.meta(e);
  return (
    <li
      data-testid="cbt-enc-item"
      data-record-id={e.id}
      className={cn(api.dragId === e.id && "opacity-40")}
    >
      <ContextMenu>
        <ContextMenuTrigger asChild disabled={!live}>
          <div
            data-list-row={e.id}
            className="group flex select-none items-center gap-1 rounded-md pr-1 hover:bg-accent"
            onPointerDown={
              draggable && e.status !== "started"
                ? (ev) =>
                    api.startDrag(ev, { kind: "encounter", id: e.id, parentId, depth, open: false })
                : undefined
            }
          >
            <button
              type="button"
              data-testid="cbt-enc-row"
              data-record-id={e.id}
              data-status={e.status}
              className={cn(
                "flex min-w-0 flex-1 flex-col gap-0.5 px-2 py-1.5 text-left text-sm",
                e.status === "ended" && "text-muted-foreground",
              )}
              onClick={() => api.open(e.id)}
            >
              <span className="flex w-full min-w-0 items-center gap-2">
                <SwordsIcon className="size-4 shrink-0 text-muted-foreground" />
                <span
                  className="min-w-0 flex-1 truncate"
                  title={e.name}
                  data-testid="cbt-enc-row-name"
                >
                  {e.name}
                </span>
                {e.status !== "planned" && (
                  <Badge
                    variant={e.status === "started" ? "default" : "outline"}
                    className="shrink-0"
                    data-testid="cbt-enc-row-status"
                  >
                    {STATUS_LABEL[e.status]}
                  </Badge>
                )}
              </span>
              <span
                className="flex min-w-0 flex-wrap items-center gap-x-2 pl-6 text-xs text-muted-foreground"
                data-testid="cbt-enc-row-meta"
              >
                {meta.rating && (
                  <span data-testid="cbt-enc-row-rating" data-value={meta.rating}>
                    {meta.rating}
                  </span>
                )}
                <span data-testid="cbt-enc-row-count" data-value={meta.creatures}>
                  {meta.creatures === 1 ? "1 creature" : `${meta.creatures} creatures`}
                </span>
                {meta.sceneName && (
                  <span className="flex min-w-0 items-center gap-1" data-testid="cbt-enc-row-scene">
                    <MapIcon className="size-3 shrink-0" />
                    <span className="truncate">{meta.sceneName}</span>
                  </span>
                )}
                {path && (
                  <span className="flex min-w-0 items-center gap-1" data-testid="cbt-enc-row-path">
                    <FolderIcon className="size-3 shrink-0" />
                    <span className="truncate">{path}</span>
                  </span>
                )}
              </span>
            </button>
            <span data-no-drag className="flex shrink-0 items-center">
              <MenuButton name={e.name} live={live} actions={actions} testId="cbt-enc-row-menu" />
            </span>
          </div>
        </ContextMenuTrigger>
        <ContextActions actions={actions} />
      </ContextMenu>
    </li>
  );
}

function FolderRow({
  api,
  folder,
  nodes,
  parentId,
  depth,
}: {
  api: ListApi;
  folder: EncounterFolderRecord;
  nodes: readonly EncounterNode[];
  parentId: string | null;
  depth: number;
}) {
  const { live } = api;
  const actions = folderActions(api, folder, parentId);
  const into = api.dropInto === folder.id;
  const open = !api.isClosed(folder.id);
  return (
    <li
      data-testid="cbt-enc-folder-row"
      data-record-id={folder.id}
      className={cn(api.dragId === folder.id && "opacity-40")}
    >
      <Collapsible open={open} onOpenChange={(o) => api.setOpen(folder.id, o)}>
        <ContextMenu>
          <ContextMenuTrigger asChild disabled={!live}>
            <div
              data-list-row={folder.id}
              data-drop-into={into || undefined}
              className={cn(
                "group flex select-none items-center gap-1 rounded-md pr-1 hover:bg-accent",
                into && "bg-accent ring-2 ring-primary ring-inset",
              )}
              onPointerDown={(e) =>
                api.startDrag(e, { kind: "folder", id: folder.id, parentId, depth, open })
              }
            >
              <CollapsibleTrigger
                data-testid="cbt-enc-folder-toggle"
                className="flex min-w-0 flex-1 items-center gap-1.5 px-1 py-1.5 text-left text-sm font-medium [&[data-state=open]>svg:first-child]:rotate-90"
              >
                <ChevronRightIcon className="size-4 shrink-0 transition-transform" />
                <FolderIcon className="size-4 shrink-0 text-muted-foreground" />
                <span
                  className="truncate"
                  title={folder.name}
                  data-testid="cbt-enc-folder-row-name"
                >
                  {folder.name}
                </span>
              </CollapsibleTrigger>
              <span data-no-drag className="flex shrink-0 items-center">
                <MenuButton
                  name={folder.name}
                  live={live}
                  actions={actions}
                  testId="cbt-enc-folder-menu"
                />
              </span>
            </div>
          </ContextMenuTrigger>
          <ContextActions actions={actions} />
        </ContextMenu>
        <CollapsibleContent>
          <ul className="flex flex-col gap-0.5" style={{ marginLeft: `${NEST_STEP_REM}rem` }}>
            <Nodes api={api} nodes={nodes} parentId={folder.id} depth={depth + 1} />
          </ul>
        </CollapsibleContent>
      </Collapsible>
    </li>
  );
}

function Nodes({
  api,
  nodes,
  parentId,
  depth,
}: {
  api: ListApi;
  nodes: readonly EncounterNode[];
  parentId: string | null;
  depth: number;
}) {
  return nodes.map((n) =>
    n.item ? (
      <EncounterRow
        key={n.item.id}
        api={api}
        encounter={n.item.encounter}
        parentId={parentId}
        depth={depth}
      />
    ) : (
      <FolderRow
        key={n.folder.id}
        api={api}
        folder={n.folder}
        nodes={n.children}
        parentId={parentId}
        depth={depth}
      />
    ),
  );
}

// ---------- row data ----------

/** FR-CBT-190: rating (enemy entries vs the planned party), creatures, scene name. */
function useRowMeta(
  entries: readonly EncounterEntryRecord[],
  scenes: readonly SceneRecord[],
): { meta(e: EncounterRecord): RowMeta; nameOf(id: string): string | undefined } {
  const defs = useDefinitions();
  const sheets = useRecords<CreatureSheetRecord>(CREATURE_SHEET_TYPE);
  return useMemo(() => {
    const drafts = new Set(sheets.filter((s) => s.status === "draft").map((s) => s.entityId));
    const characters = [...defs.values()].filter((d) => d.kind === "character");
    const method = difficultyMethods[0];
    const sceneNames = new Map(scenes.map((s) => [s.id, s.name]));
    const meta = (e: EncounterRecord): RowMeta => {
      const own = entries.filter((x) => x.encounterId === e.id);
      let rating: string | null = null;
      if (method && own.length > 0) {
        const party = partyMembers(characters, e.partyCharacterIds, drafts);
        const levels = party.map((c) => (c.kind === "character" ? c.statBlock.level : 1));
        const rated = own.flatMap((x) => {
          const d = defs.get(x.definitionId);
          return d?.kind === "monster"
            ? [{ name: d.name, cr: d.statBlock.cr, quantity: x.quantity, side: x.side }]
            : [];
        });
        // Creatures still loading: no rating yet, rather than a wrong one.
        if (rated.length === own.length) rating = rateEncounter(method, levels, rated).rating;
      }
      return {
        rating,
        creatures: creatureCount(e, entries),
        sceneName: e.sceneId ? (sceneNames.get(e.sceneId) ?? null) : null,
      };
    };
    return { meta, nameOf: (id: string) => defs.get(id)?.name };
  }, [defs, sheets, entries, scenes]);
}

// ---------- the list ----------

type FolderDialog =
  | { mode: "new"; parentId: string | null }
  | { mode: "rename"; folder: EncounterFolderRecord }
  | null;

export function EncountersList({ onOpen }: { onOpen(id: string): void }) {
  const encounters = useRecords<EncounterRecord>(ENCOUNTER_TYPE);
  const folders = useRecords<EncounterFolderRecord>(ENCOUNTER_FOLDER_TYPE);
  const entries = useRecords<EncounterEntryRecord>(ENCOUNTER_ENTRY_TYPE);
  const scenes = useRecords<SceneRecord>(SCENE_TYPE);
  const everLive = useSync((s) => s.everLive);
  const live = useSync((s) => s.state === "live");
  const { viewed } = useViewedScene();
  const [prefs, setPrefs] = useListPrefs();
  const [q, setQ] = useState("");
  const [folderDialog, setFolderDialog] = useState<FolderDialog>(null);
  const [deleting, setDeleting] = useState<EncounterRecord | null>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const showEndedId = useId();
  const thisSceneId = useId();

  const filterScene = prefs.thisScene && viewed ? viewed.id : null;
  const filters = useMemo<ListFilters>(
    () => ({ showEnded: prefs.showEnded, sceneId: filterScene }),
    [prefs.showEnded, filterScene],
  );
  const sortedScenes = useMemo(
    () => [...scenes].sort((a, b) => a.name.localeCompare(b.name) || a.seq - b.seq),
    [scenes],
  );
  const { meta, nameOf } = useRowMeta(entries, scenes);
  const { tree, pinned, hiddenEnded } = useMemo(
    () => encounterTree(folders, encounters, filters),
    [folders, encounters, filters],
  );
  const results = useMemo(
    () =>
      searchEncounters(folders, encounters, q, filters, (e) => creatureNamesOf(e, entries, nameOf)),
    [folders, encounters, q, entries, nameOf, filters],
  );
  const searching = q.trim() !== "";

  // Move to…'s folders (every folder, filters or not) and each level as shown (Move up / down:
  // one step is one visible row).
  const folderOptions = useMemo(() => {
    const options: { id: string; name: string; depth: number }[] = [];
    const walk = (nodes: readonly EncounterNode[], depth: number) => {
      for (const n of nodes) {
        if (!n.folder) continue;
        options.push({ id: n.folder.id, name: n.folder.name, depth });
        walk(n.children, depth + 1);
      }
    };
    walk(sceneTree(folders, []), 0);
    return options;
  }, [folders]);
  const levels = useMemo(() => {
    const shown = new Map<string | null, string[]>();
    const walk = (nodes: readonly EncounterNode[], parent: string | null) => {
      shown.set(
        parent,
        // Move up / down step among arranged entries; ended ones trail unnumbered (FR-CBT-184).
        nodes.flatMap((n) =>
          n.folder ? [n.folder.id] : n.item?.encounter.status === "ended" ? [] : [n.item?.id ?? ""],
        ),
      );
      for (const n of nodes) if (n.folder) walk(n.children, n.folder.id);
    };
    walk(tree, null);
    return shown;
  }, [tree]);

  const closed = useMemo(() => new Set(prefs.closed), [prefs.closed]);
  const setOpen = (id: string, open: boolean) => {
    const next = new Set(closed);
    if (open) next.delete(id);
    else next.add(id);
    setPrefs({ closed: [...next] });
  };
  const move = (kind: Kind, id: string, parentId: string | null, beforeId: string | null) => {
    combatRest.moveEncounterListEntry({ kind, id, parentId, beforeId }).catch(fail);
  };
  const rows = useMemo(
    () => flatRows<EncounterFolderRecord, ListEncounter, Kind>(tree, (id) => closed.has(id)),
    [tree, closed],
  );
  const drag = useListDrag<Kind>({
    listRef,
    rows,
    disabled: !live || searching,
    subtreeOf: (row) =>
      row.kind === "folder" ? folderSubtree(folders, row.id) : new Set([row.id]),
    fits: (row, parentId) => row.kind !== "folder" || canMoveFolder(folders, row.id, parentId),
    onDrop: (row, drop) => {
      if (drop.into) setOpen(drop.into, true);
      move(row.kind, row.id, drop.parentId, drop.beforeId);
    },
  });
  const newEncounter = (folderId: string | null) =>
    combatRest
      .createEncounter({
        name: "New encounter",
        partyCharacterIds: null,
        entries: [],
        folderId,
        // FR-CBT-188: made while This scene is on → linked to that scene.
        sceneId: filters.sceneId,
      })
      .then((r) => r && onOpen(r.encounter.id), fail);

  const api: ListApi = {
    live,
    folders,
    folderOptions,
    scenes: sortedScenes,
    siblings: (parentId) => levels.get(parentId) ?? [],
    move,
    dragId: drag.dragging?.id ?? null,
    dropInto: drag.dragging?.drop?.into ?? null,
    startDrag: drag.start,
    isClosed: (id) => closed.has(id),
    setOpen,
    open: onOpen,
    meta,
    newEncounter: (folderId) => {
      if (folderId) setOpen(folderId, true);
      void newEncounter(folderId);
    },
    newFolder: (parentId) => setFolderDialog({ mode: "new", parentId }),
    renameFolder: (folder) => setFolderDialog({ mode: "rename", folder }),
    askDelete: setDeleting,
  };
  const rootActions: MenuAction[] = [
    {
      type: "item",
      testId: "cbt-enc-list-menu-new-encounter",
      icon: <SwordsIcon />,
      label: "New encounter",
      onSelect: () => void newEncounter(null),
    },
    {
      type: "item",
      testId: "cbt-enc-list-menu-new-folder",
      icon: <FolderPlusIcon />,
      label: "New folder…",
      onSelect: () => setFolderDialog({ mode: "new", parentId: null }),
    },
  ];
  const line = drag.dragging?.drop && !drag.dragging.drop.into ? drag.dragging.drop : null;
  const nothing = tree.length === 0 && !pinned;

  if (!everLive) return <Skeleton className="h-24" />;
  return (
    <section
      data-testid="cbt-enc-list"
      aria-label="Encounters"
      className="flex h-full min-h-0 flex-col gap-2"
    >
      <div className="flex items-center gap-1">
        <Button
          data-testid="cbt-enc-new"
          size="sm"
          disabled={!live}
          onClick={() => void newEncounter(null)}
        >
          <PlusIcon className="size-4" /> New encounter
        </Button>
        <Button
          data-testid="cbt-enc-folder-new"
          size="sm"
          variant="secondary"
          disabled={!live}
          onClick={() => setFolderDialog({ mode: "new", parentId: null })}
        >
          <FolderPlusIcon className="size-4" /> New folder
        </Button>
      </div>
      <SearchInput
        data-testid="cbt-enc-search"
        aria-label="Search encounters"
        placeholder="Search encounters or creatures…"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onClear={() => setQ("")}
      />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
        <Tooltip content="List ended encounters too">
          <span className="flex items-center gap-1.5">
            <Switch
              id={showEndedId}
              data-testid="cbt-enc-show-ended"
              checked={prefs.showEnded}
              onCheckedChange={(v) => setPrefs({ showEnded: v })}
            />
            <label htmlFor={showEndedId}>Show ended</label>
          </span>
        </Tooltip>
        <Tooltip
          content={viewed ? `Only encounters for ${viewed.name}` : "View a scene to filter by it"}
        >
          <span className="flex items-center gap-1.5">
            <Switch
              id={thisSceneId}
              data-testid="cbt-enc-this-scene"
              checked={prefs.thisScene}
              disabled={!viewed && !prefs.thisScene}
              onCheckedChange={(v) => setPrefs({ thisScene: v })}
            />
            <label htmlFor={thisSceneId}>This scene</label>
          </span>
        </Tooltip>
      </div>
      {searching ? (
        results.length === 0 ? (
          <p
            data-testid="cbt-enc-search-empty"
            className="py-6 text-center text-sm text-muted-foreground"
          >
            No encounter matches “{q.trim()}”
          </p>
        ) : (
          <ul
            className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-auto"
            data-testid="cbt-enc-search-results"
          >
            {results.map((e) => (
              <EncounterRow
                key={e.id}
                api={api}
                encounter={e}
                parentId={e.folderId}
                depth={0}
                path={folderPath(folders, e.folderId) || undefined}
                draggable={false}
              />
            ))}
          </ul>
        )
      ) : (
        <>
          {pinned && (
            <ul className="flex flex-col" data-testid="cbt-enc-pinned">
              <EncounterRow
                api={api}
                encounter={pinned}
                parentId={pinned.folderId}
                depth={0}
                path={folderPath(folders, pinned.folderId) || undefined}
                draggable={false}
              />
            </ul>
          )}
          {nothing ? (
            <p
              data-testid="cbt-enc-empty"
              className="py-6 text-center text-sm text-muted-foreground"
            >
              {encounters.length === 0 && folders.length === 0
                ? "No encounters yet"
                : filters.sceneId
                  ? "No encounters for this scene"
                  : "No planned encounters"}
            </p>
          ) : (
            <ContextMenu>
              <ContextMenuTrigger asChild disabled={!live}>
                <ul
                  ref={listRef}
                  className="relative flex min-h-0 flex-1 flex-col gap-0.5 overflow-auto"
                  aria-label="Encounter list"
                  data-testid="cbt-enc-tree"
                >
                  <Nodes api={api} nodes={tree} parentId={null} depth={0} />
                  {line && (
                    <li
                      aria-hidden
                      data-testid="cbt-enc-list-drop"
                      data-parent={line.parentId ?? ""}
                      data-before={line.beforeId ?? ""}
                      className="pointer-events-none absolute right-0 z-30 h-0.5 -translate-y-1/2 rounded bg-primary"
                      style={{ top: line.y, left: `${line.depth * NEST_STEP_REM}rem` }}
                    />
                  )}
                </ul>
              </ContextMenuTrigger>
              <ContextActions actions={rootActions} />
            </ContextMenu>
          )}
        </>
      )}
      {hiddenEnded > 0 && !searching && (
        <button
          type="button"
          data-testid="cbt-enc-hidden-ended"
          data-count={hiddenEnded}
          className="self-start text-xs text-muted-foreground underline-offset-2 hover:underline"
          onClick={() => setPrefs({ showEnded: true })}
        >
          {hiddenEnded === 1
            ? "1 ended encounter hidden"
            : `${hiddenEnded} ended encounters hidden`}
        </button>
      )}
      <NameFormDialog
        open={folderDialog !== null}
        onOpenChange={(o) => !o && setFolderDialog(null)}
        title={
          folderDialog?.mode === "rename"
            ? "Rename folder"
            : folderDialog?.parentId
              ? "New subfolder"
              : "New folder"
        }
        initial={folderDialog?.mode === "rename" ? folderDialog.folder.name : undefined}
        schema={FolderName}
        testId="cbt-enc-folder-form"
        submitLabel={folderDialog?.mode === "rename" ? undefined : "Create"}
        onSubmit={(name) => {
          if (folderDialog?.mode === "rename") {
            return combatRest.renameEncounterFolder(folderDialog.folder.id, name);
          }
          const parentId = folderDialog?.parentId ?? null;
          if (parentId) setOpen(parentId, true);
          return combatRest.createEncounterFolder(name, parentId);
        }}
      />
      <DeleteDialog encounter={deleting} live={live} onClose={() => setDeleting(null)} />
    </section>
  );
}

/** A planned encounter's delete from the list asks first (the editor's Delete stays one click). */
function DeleteDialog({
  encounter,
  live,
  onClose,
}: {
  encounter: EncounterRecord | null;
  live: boolean;
  onClose(): void;
}) {
  const shown = useRef(encounter);
  if (encounter) shown.current = encounter;
  const e = shown.current;
  return (
    <Dialog open={encounter !== null} onOpenChange={(o) => !o && onClose()}>
      {e && (
        <DialogContent role="alertdialog" className="max-w-sm" data-testid="cbt-enc-delete-dialog">
          <DialogTitle>Delete {e.name}?</DialogTitle>
          <DialogDescription>
            Its creatures and settings go with it. This can't be undone.
          </DialogDescription>
          <DialogFooter>
            <Button
              variant="outline"
              autoFocus
              data-testid="cbt-enc-delete-cancel"
              onClick={onClose}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              data-testid="cbt-enc-delete-confirm"
              disabled={!live}
              onClick={() => {
                onClose();
                combatRest.deleteEncounter(e.id).catch(fail);
              }}
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      )}
    </Dialog>
  );
}
