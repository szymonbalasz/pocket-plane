// Window `dice.log` body, both clients (FR-DICE-21, 22, 27, 30; DICE §7). Entries from the synced
// store; rolls go out as `dice.roll` intents. DM-only parts (public eye toggle, settings gear)
// render from `you.role` / the `dmTools` slot. Sprint 4: each `die` segment is an inline die-shape
// chip in the roller's look (FR-DICE-35); `focusLogEntry` highlights an entry (FR-DICE-37).
// Sprint 5: a line this client's dice haven't landed yet shows blank chips and "…" (FR-DICE-40);
// a `roll` line's actor name in the roller's player colour (FR-DICE-60, -61). Sprint 7 (GM1): a
// superseded line is struck through with a "rerolled" Badge that jumps to the new line
// (FR-DICE-65); entry actions from the registry at the line end (FR-DICE-68). Kit parity K1
// (§6.4): each entry is a 40-px row (medallion · "Name · action" · time · result boxes · chips ·
// actions, FR-KIT-40–44); the full line with its chips moves into the row's Tooltip (FR-KIT-45);
// screen readers and a copy read the full line as before (FR-KIT-46). FR-DICE-103: a right-click
// on a row opens its menu; a double-click (and the menu) its details window (FR-DICE-106).

import type { PlayerRecord } from "@shared/campaign-management/schemas";
import {
  COMBATANT_TYPE,
  type CombatantRecord,
  ENCOUNTER_TYPE,
  type EncounterRecord,
} from "@shared/combat-tracker/schemas";
import {
  DICE_LOOK_TYPE,
  type DiceLook,
  type DiceLookRecord,
  lookOf,
} from "@shared/dice-extras/looks";
import { getLogKind } from "@shared/dice-roll-log/kinds";
import { formatEntry } from "@shared/dice-roll-log/line";
import {
  copyText,
  entryCopyText,
  ROW_RESULTS_MAX,
  type RowResult,
  rowAction,
  rowBadges,
  rowResults,
  shareOf,
} from "@shared/dice-roll-log/row";
import {
  CATEGORY_LABEL,
  type DiceRollIntent,
  type DmRollActorRef,
  GAME_LOG_ENTRY_TYPE,
  type GameLogEntryView,
  ROLL_CATEGORIES,
  type RollCategory,
  type RollMode,
} from "@shared/dice-roll-log/schemas";
import { ENTITY_TYPE, type EntityRecord } from "@shared/entities/schemas";
import { FOLDED_TEXT } from "@shared/log-share/kind";
import { LOG_KIND_SHARE, type SharePayload } from "@shared/log-share/schemas";
import { SCENE_TYPE, type SceneView, TOKEN_TYPE, type TokenView } from "@shared/scenes-map/schemas";
import { TOKEN_MIRROR_TYPE, type TokenMirrorRecord } from "@shared/token-mirrors/schemas";
import {
  ChevronDownIcon,
  ChevronUpIcon,
  DicesIcon,
  EyeIcon,
  EyeOffIcon,
  HandIcon,
} from "lucide-react";
import {
  type ClipboardEvent,
  type ComponentProps,
  Fragment,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Medallion } from "../../components/kit/medallion";
import { ResultBox } from "../../components/kit/result-box";
import { Button } from "../../components/ui/button";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuTrigger,
} from "../../components/ui/context-menu";
import { Switch, ToggleGroup, ToggleGroupItem } from "../../components/ui/controls";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
  Tooltip,
} from "../../components/ui/overlays";
import { Badge, Input, Skeleton } from "../../components/ui/primitives";
import { cn } from "../../lib/utils";
import { IntentRejected } from "../../sync/connection";
import { useRecords, useSync } from "../../sync/store";
import { colorHex, colorText } from "../campaign-management/colors";
import { useDefinitions } from "../compendium/definitions";
import { MarkdownLite } from "../compendium/MarkdownLite";
import { DieShape } from "../dice-extras/DieShape";
import { useLanded, useLandingFade } from "../dice-extras/landing";
import { stageTray, type TrayRequest } from "../dice-extras/store";
import { DICEX_REQUESTS_KIND } from "../dice-extras/window-kind";
import { useOpenWindow } from "../play-shell/ShellContext";
import { SessionLabelText } from "../sessions/SessionLabelText";
import { useSessions } from "../sessions/store";
import { openRollDetails } from "./details";
import { type LogDivider, logDividers } from "./dividers";
import { EntryActions } from "./entry-action-button";
import { type EntryAction, entryActions } from "./entry-actions";
import { EntryMenuItems, sendEntryHidden } from "./entry-menu";
import { focusLogEntry, scrollToEntry, useLogFocus } from "./focus";
import {
  type ActorCreature,
  actorGroups,
  actorItemValue,
  actorLabel,
  actorOptions,
  actorPortraits,
  actorSelection,
  copiedRows,
  createStickToBottom,
  heldLabel,
  heldSegments,
  keepPinned,
  modeFromKeys,
  optionsDirty,
  repinOn,
  rowTime,
  type ShownSegment,
  sortEntries,
  tallRowTop,
} from "./logic";
import { rollerAttr, rollerColorKey, useColorKeyOf } from "./name-color";
import { usePhysicalDice, useRollBarActor, useRollOptionsOpen } from "./physical";
import { RollButton, type RollKeys, useRollControl } from "./roll-control";
import {
  ROLL_GUARD_HINT,
  type RollBarGuardInput,
  rollBarGuarded,
  rollBarGuardIds,
} from "./roll-guard";

/** K8: the roll bar's Select triggers, as small as the native selects were. */
const SELECT = "h-7 min-w-0 shrink-0 gap-1 px-1.5 py-0 text-xs [&>span]:truncate";

/**
 * FR-DICE-12 / -22: the DM's public eye on the roll bar. Sprint 14 F3: `guarded` (the server's
 * roll guard will force the roll DM-only, FR-DICE-13) shows it off and disabled, the reason in
 * its Tooltip (`aria-disabled`, so the Tooltip still opens).
 */
function PublicEye({
  control,
  live,
  guarded,
}: {
  control: Pick<ReturnType<typeof useRollControl>, "publicValue" | "setPublic">;
  live: boolean;
  guarded: boolean;
}) {
  const on = control.publicValue && !guarded;
  const hint = guarded ? ROLL_GUARD_HINT : on ? "Public" : "Hidden";
  return (
    <Tooltip content={hint}>
      <Button
        type="button"
        data-testid="dice-roll-public"
        data-state={on ? "public" : "hidden"}
        data-guarded={guarded || undefined}
        aria-label={hint}
        aria-pressed={on}
        aria-disabled={guarded || undefined}
        size="icon"
        variant="ghost"
        className={cn(
          "size-7 shrink-0 aria-disabled:cursor-not-allowed aria-disabled:opacity-50",
          !on && "text-visibility-hidden",
        )}
        disabled={!live}
        onClick={() => {
          if (!guarded) control.setPublic(!control.publicValue);
        }}
      >
        {on ? <EyeIcon className="size-4" /> : <EyeOffIcon className="size-4" />}
      </Button>
    </Tooltip>
  );
}

/** FR-DICE-22: the eye while a creature is the roll bar's actor (its definition loaded on demand). */
function GuardedPublicEye({
  control,
  live,
  input,
}: {
  control: Pick<ReturnType<typeof useRollControl>, "publicValue" | "setPublic">;
  live: boolean;
  input: Omit<RollBarGuardInput, "definitions">;
}) {
  const definitions = useDefinitions(rollBarGuardIds(input)).byId;
  return (
    <PublicEye control={control} live={live} guarded={rollBarGuarded({ ...input, definitions })} />
  );
}

export function Segment({
  s,
  look,
  nameColor,
}: {
  s: ShownSegment;
  look: DiceLook;
  /** FR-DICE-60: the actor name's colour; null = the default text colour. */
  nameColor: string | null;
}) {
  if (s.die) {
    // FR-DICE-35: a wrapper per chip (review B31); the shape inside keeps `dicex-die`. A dropped
    // die's wrapper is `<s>`, as its text was (struck for assistive tech too). FR-DICE-40: held →
    // blank, no `data-value`; it fades in at the landing (`data-landing`). FR-DICE-93: an
    // `inline-block` wrapper (never `inline-flex`), so the line copies as one line.
    const d = s.die;
    const Wrap = d.kept ? "span" : "s";
    return (
      <Wrap
        data-testid="dice-log-die"
        data-faces={d.faces ?? ""}
        data-value={s.blank ? undefined : d.value}
        data-kept={d.kept}
        data-offered={d.offered === true}
        data-landing
        className="-my-0.5 inline-block align-middle leading-none"
      >
        <DieShape
          faces={d.faces}
          value={d.value}
          kept={d.kept}
          offered={d.offered === true}
          look={look}
          size="sm"
          blank={s.blank === true}
          label={`${d.label ? `${d.label} ` : ""}${d.faces ? `d${d.faces}` : "dice"}: ${s.text}`}
        />
      </Wrap>
    );
  }
  switch (s.style) {
    case "actor":
      return (
        <strong
          data-testid="dice-log-entry-actor"
          className="font-semibold"
          style={nameColor ? { color: nameColor } : undefined}
        >
          {s.text}
        </strong>
      );
    case "total":
      return (
        <strong data-landing className="font-semibold">
          {s.text}
        </strong>
      );
    case "dropped":
      return <s className="text-muted-foreground">{s.text}</s>;
    case "badge":
      return (
        <Badge
          variant="outline"
          // FR-DICE-93: inline-level text in the line, not the Badge's `inline-flex`. The row's
          // chip carries `dice-log-entry-manual` (FR-KIT-44).
          className="inline-block px-1 py-0 text-[10px]"
        >
          {s.text}
        </Badge>
      );
    case "muted":
      // FR-DICE-95: "edited" carries its own Tooltip text (the shared Tooltip, FR-SHELL-30).
      return s.tip ? (
        <Tooltip content={s.tip}>
          <span className="text-muted-foreground italic">{s.text}</span>
        </Tooltip>
      ) : (
        <span className="text-muted-foreground italic">{s.text}</span>
      );
    default:
      return <span>{s.text}</span>;
  }
}

/**
 * FR-KIT-45, FR-DICE-110: the entry Tooltip, built on open: the time (+ "rerolled"), then the full
 * line with its chips (FR-DICE-35). The dice per roll and the category moved to the details
 * window. Held (FR-DICE-40): blank chips, "…".
 */
export function EntryDetails({ e }: { e: GameLogEntryView }) {
  const { segments } = useMemo(() => formatEntry(e), [e]);
  const landed = useLanded(e.id);
  const shown = useMemo(() => (landed ? segments : heldSegments(segments)), [segments, landed]);
  const look = useRollerLooks()(e);
  const color = rollerColorKey(useColorKeyOf(), e);
  const nameColor = color ? colorText(color) : null;
  const line = useLandingFade<HTMLSpanElement>(landed);
  return (
    <div data-testid="dice-log-entry-details" className="flex max-w-96 flex-col gap-0.5">
      <span>
        {new Date(e.at).toLocaleTimeString()}
        {/* FR-DICE-65: the Tooltip keeps the full line + "rerolled". */}
        {e.supersededBy !== null && !e.undone ? " · rerolled" : ""}
      </span>
      <span ref={line} data-testid="dice-log-entry-line" className="break-words">
        {shown.map((s, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: segments are positional and immutable
          <Segment key={i} s={s} look={look} nameColor={nameColor} />
        ))}
      </span>
    </div>
  );
}

/** FR-KIT-44: "+N" for the totals past the first two, listed in its Tooltip once landed. */
function MoreResults({ rest, landed }: { rest: readonly RowResult[]; landed: boolean }) {
  const more = (
    <span
      data-testid="dice-log-entry-more"
      tabIndex={landed ? 0 : undefined}
      data-slot="log-more"
      className="block shrink-0 rounded-sm border bg-card px-0.5 text-[10px] leading-none text-muted-foreground tabular-nums"
    >
      +{rest.length}
    </span>
  );
  if (!landed) return more;
  return (
    <Tooltip
      content={
        <div className="flex flex-col gap-0.5">
          {rest.map((r) => (
            <span key={r.key}>
              {r.label}: {r.total}
            </span>
          ))}
        </div>
      }
    >
      {more}
    </Tooltip>
  );
}

/**
 * FR-SHARE-05: a share's full text under its row's head: its summary, the text as the compendium
 * renders it (a notation in it rolls, FR-CMP-26), or the fold note (FR-SHARE-08).
 */
function ShareBody({ share }: { share: SharePayload }) {
  return (
    <div
      data-testid="share-entry-body"
      data-share-body
      className="col-span-full min-w-0 space-y-1 pb-1.5 pl-1 break-words"
    >
      {share.line && (
        <p data-testid="share-entry-line" className="text-xs text-muted-foreground">
          {share.line}
        </p>
      )}
      {share.folded ? (
        <p data-testid="share-entry-folded" className="text-xs text-muted-foreground italic">
          {FOLDED_TEXT}
        </p>
      ) : (
        share.text && (
          <MarkdownLite text={share.text} context={{ kind: "plain", label: share.title }} />
        )
      )}
      {share.cut && !share.folded && (
        <p data-testid="share-entry-cut" className="text-xs text-muted-foreground italic">
          Cut to fit the log.
        </p>
      )}
    </div>
  );
}

/** What a double-click on a row leaves to itself (the row's controls, an open confirm). */
const ROW_CONTROL = "button, a, input, [role='button'], [data-testid='dice-log-action-confirm']";
const onRowControl = (ev: ReactMouseEvent) =>
  ev.target instanceof Element && ev.target.closest(ROW_CONTROL) !== null;

/** A row's chip ("physical", "undone"): small outline Badge. */
function ChipBadge(props: ComponentProps<typeof Badge>) {
  return <Badge variant="outline" className="shrink-0 px-1 py-0 text-[10px]" {...props} />;
}

/**
 * K12: a slot at least as wide as `ghost` (an invisible copy in the same grid cell, from a 360-px
 * row; below it the row keeps every pixel for the text), so the column after it lines up.
 */
function FixedSlot({
  slot,
  ghost,
  className,
  children,
}: {
  slot: string;
  ghost: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span data-slot={slot} className={cn("inline-grid shrink-0 items-center", className)}>
      <span
        aria-hidden
        data-ghost=""
        className="invisible hidden items-center gap-1.5 [grid-area:1/1] @min-[360px]/log:flex"
      >
        {ghost}
      </span>
      <span className="flex items-center gap-1.5 [grid-area:1/1] [justify-content:inherit]">
        {children}
      </span>
    </span>
  );
}

function Entry({
  e,
  isDm,
  color,
  portrait,
  focused,
  actions,
  onGuarded,
  openCreature,
}: {
  e: GameLogEntryView;
  isDm: boolean;
  openCreature: ((creature: ActorCreature) => void) | undefined;
  /** FR-DICE-100: a reveal the server refused as guarded: ask the DM. */
  onGuarded: (entryId: string) => void;
  color: string | null;
  /** The actor's portrait (`actorPortraits`); null = the initial. */
  portrait: string | null;
  focused: boolean;
  actions: readonly EntryAction[];
}) {
  const { segments } = useMemo(() => formatEntry(e), [e]);
  const row = useMemo(() => rowAction(e), [e]);
  const results = useMemo(() => rowResults(e), [e]);
  // FR-SHARE-05: taller than the 40-px row; no Tooltip or details: the row shows it all.
  const share = useMemo(() => shareOf(e), [e]);
  // FR-CAL-08: this kind's line wraps too, over the boxes' and chips' room it never uses.
  const wraps = getLogKind(e.kind)?.wraps === true;
  // FR-DICE-40: only entries this client's live-throw path holds (FR-DICEX-49) wait.
  const landed = useLanded(e.id);
  const shown = useMemo(() => (landed ? segments : heldSegments(segments)), [segments, landed]);
  // The boxes' numbers fade in at the landing (`data-landing`), as the line's did.
  const li = useLandingFade<HTMLLIElement>(landed);
  const hidden = isDm && !e.public;
  const nameColor = color ? colorText(color) : null;
  // FR-DICE-65: an undone line that is also superseded reads "undone" (its badge) only.
  const rerolled = e.supersededBy !== null && !e.undone ? e.supersededBy : null;
  // FR-DICE-65: struck through, and dimmed when rerolled.
  const struck = cn((e.undone || rerolled) && "line-through", rerolled && "opacity-60");
  // An element only: the Tooltip renders it on open (kit-parity §12).
  const details = <EntryDetails e={e} />;
  // FR-DICE-105: a registry action picked in the menu reaches the row's own Button only after the
  // menu closed, so its confirm opens on the row and the menu's focus return can't touch it.
  const pendingAction = useRef<string | null>(null);
  const [actionRequest, setActionRequest] = useState<string | null>(null);
  // FR-KIT-42: "Name · action" on one line; screen readers read the full line (`data-line`). A
  // share's head wraps, and is read here: its `data-line` is for copying.
  const what = (
    <span
      data-testid="dice-log-entry-text"
      data-slot="log-what"
      aria-hidden={share ? undefined : true}
      // The kit's 15 px (`.what`) in the 40-px row (K12).
      className={cn(
        "min-w-0 flex-1 text-[15px]",
        share || wraps ? "break-words" : "truncate",
        struck,
      )}
    >
      {row.actor !== null && (
        <>
          <strong
            data-testid="dice-log-entry-actor"
            className="font-semibold"
            style={nameColor ? { color: nameColor } : undefined}
          >
            {row.actor}
          </strong>
          <span className="text-muted-foreground"> · </span>
        </>
      )}
      <span className="text-muted-foreground">{landed ? row.text : heldLabel(row.text)}</span>
    </span>
  );
  const rowEl = (
    // biome-ignore lint/a11y/useKeyWithClickEvents: only drops a mouse click's focus; nothing for a keyboard to do
    <li
      ref={li}
      data-testid="dice-log-entry"
      data-slot="log-row"
      data-record-id={e.id}
      data-color={color ?? undefined}
      data-roller={rollerAttr(e)}
      data-public={e.public}
      data-undone={e.undone}
      data-superseded={e.supersededBy !== null}
      data-focused={focused}
      data-landed={landed}
      aria-busy={landed ? undefined : true}
      // FR-DICE-106: a double-click opens the details and selects no text.
      // FR-SHARE-07: not on a share: a double-click selects a word of its text.
      onMouseDown={(ev) => {
        if (!share && ev.detail > 1 && !onRowControl(ev)) ev.preventDefault();
      }}
      onDoubleClick={(ev) => {
        if (!share && !onRowControl(ev)) openRollDetails(e.id);
      }}
      // FR-DICE-106: a mouse click leaves no focus on the row's text (its ring would stay, or come
      // back with the browser window); a keyboard's focus never gets here (`detail` 0).
      onClick={(ev) => {
        const focused = document.activeElement;
        if (!share && ev.detail > 0 && !onRowControl(ev) && focused instanceof HTMLElement) {
          if (ev.currentTarget.contains(focused)) focused.blur();
        }
      }}
      // FR-KIT-40: one 40-px line, `medallion · what · time · boxes · chips · actions`.
      // visibility.hidden token (visual-direction): hidden entries muted with an eye-off marker.
      // FR-DICE-37: a focused entry gets the accent ring for 2 s.
      className={cn(
        "group/entry relative grid shrink-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2.5 rounded-sm border-b border-border/60 px-1 text-sm transition-shadow",
        share ? "min-h-10 pt-1.5" : wraps ? "min-h-10 py-1.5" : "h-10",
        hidden && "text-visibility-hidden",
        focused && "ring-2 ring-ring",
      )}
    >
      {/* FR-KIT-46: the full line (held: as shown), read aloud first and copied per row; out of
          the grid (absolute), first so the row's text reads it whole. */}
      {/* FR-SHARE-05: a share's text is real text below, so this copy of it is for copying only. */}
      {/* FR-CAL-09: a line whose copy leaves out the DM's part carries the copied text beside it. */}
      <span
        data-line
        data-copy={getLogKind(e.kind)?.copyPublic ? entryCopyText(e) : undefined}
        aria-hidden={share ? true : undefined}
        className="sr-only"
      >
        {copyText(shown)}
      </span>
      {/* FR-KIT-41: the actor's portrait, else its initial on its name colour (FR-DICE-60),
          else neutral. */}
      {row.actor !== null ? (
        <Medallion
          name={row.actor}
          imageAssetId={portrait}
          colour={color ? colorHex(color) : null}
          size="md"
        />
      ) : (
        <span aria-hidden className="size-7" />
      )}
      <div className="flex min-w-0 items-center gap-1.5">
        {hidden && (
          <EyeOffIcon
            aria-label="Hidden from players"
            data-testid="dice-log-entry-hidden"
            className="size-3.5 shrink-0 text-visibility-hidden"
          />
        )}
        {share ? what : <Tooltip content={details}>{what}</Tooltip>}
      </div>
      {/* K12 (round-2 gap 1): time, boxes and chips sit in one fixed right column on every row.
          The actions lead the group (they show on some rows only); the box and chip slots keep
          a ghost's width (two boxes, the "physical" chip, in the theme's own type) from 360 px,
          so rows with and without a chip or a second box align. */}
      <div className="flex shrink-0 items-center gap-1.5">
        <EntryActions
          e={e}
          actions={actions}
          request={actionRequest}
          onRequestDone={() => setActionRequest(null)}
        />
        {/* FR-KIT-43: hidden while the row is < 360 px wide (the list is the container). */}
        <time
          data-testid="dice-log-entry-time"
          data-slot="log-time"
          dateTime={e.at}
          aria-hidden
          className="hidden text-xs text-muted-foreground tabular-nums @min-[360px]/log:inline"
        >
          {rowTime(e.at)}
        </time>
        <FixedSlot
          slot="log-results"
          ghost={
            <>
              <ResultBox value="00" data-testid="dice-log-ghost" />
              <ResultBox value="00" data-testid="dice-log-ghost" />
            </>
          }
          className={cn("justify-end", wraps && "hidden")}
        >
          {results.slice(0, ROW_RESULTS_MAX).map((r, i) => {
            const box = (
              <ResultBox
                key={r.key}
                data-testid="dice-log-entry-total"
                // K8: a combat line's numbers have no roll record.
                data-record-id={r.rollId ?? undefined}
                data-landing
                value={r.total}
                outcome={r.outcome}
                held={!landed}
                tip={details}
                // BL-141 (K6c gap 3): a to-hit that hit is the kit's green number, as on the card.
                data-hit={r.hit && landed ? "true" : undefined}
                className={cn(r.hit && landed && "text-hp-full", struck)}
              />
            );
            // K12 re-test (walkthrough 1): "+N" rides on the last box's corner, inside its slot,
            // so a 3+ result row keeps the column (was 19 px left).
            if (i < ROW_RESULTS_MAX - 1 || results.length <= ROW_RESULTS_MAX) return box;
            return (
              <span key={r.key} className="relative flex shrink-0">
                {box}
                <span className="absolute -top-1.5 -right-1.5">
                  <MoreResults rest={results.slice(ROW_RESULTS_MAX)} landed={landed} />
                </span>
              </span>
            );
          })}
        </FixedSlot>
        {/* FR-KIT-44: "physical" (and "undone") after the boxes. An open entry-action confirm
            takes their room (FR-GEM-44: it stays inside the row at the 300-px minimum); the
            words stay in the Tooltip's line. */}
        <FixedSlot
          slot="log-chips"
          ghost={<ChipBadge>physical</ChipBadge>}
          className={cn(
            "group-has-[[data-testid=dice-log-action-confirm]]/entry:hidden",
            wraps && "hidden",
          )}
        >
          {rowBadges(segments).map((b) => (
            <ChipBadge
              key={b}
              aria-hidden
              data-testid={b === "physical" ? "dice-log-entry-manual" : undefined}
            >
              {b}
            </ChipBadge>
          ))}
          {rerolled && (
            <Tooltip content="Rerolled: show the new roll">
              <button
                type="button"
                data-testid="dice-log-rerolled"
                data-record-id={rerolled}
                aria-label="Rerolled: show the new roll"
                className="shrink-0 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                onClick={() => focusLogEntry(rerolled)}
              >
                <Badge variant="outline" className="px-1 py-0 text-[10px] text-muted-foreground">
                  rerolled
                </Badge>
              </button>
            </Tooltip>
          )}
        </FixedSlot>
      </div>
      {share && <ShareBody share={share} />}
    </li>
  );
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>{rowEl}</ContextMenuTrigger>
      <ContextMenuContent
        data-testid="dice-log-menu"
        data-record-id={e.id}
        onCloseAutoFocus={(ev) => {
          const action = pendingAction.current;
          if (action === null) return;
          pendingAction.current = null;
          ev.preventDefault();
          setActionRequest(action);
        }}
      >
        <EntryMenuItems
          e={e}
          isDm={isDm}
          landed={landed}
          actions={actions}
          onAction={(id) => {
            pendingAction.current = id;
          }}
          onGuarded={onGuarded}
          openCreature={openCreature}
        />
      </ContextMenuContent>
    </ContextMenu>
  );
}

/** FR-DICE-100: the DM's yes to revealing a roll made as a hidden or renamed creature. */
function RevealGuardDialog({ entryId, onClose }: { entryId: string | null; onClose: () => void }) {
  const connection = useSync((s) => s.connection);
  const live = useSync((s) => s.state === "live");
  return (
    <Dialog
      open={entryId !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent data-testid="dice-log-reveal-dialog">
        <DialogHeader>
          <DialogTitle>Reveal this roll?</DialogTitle>
          <DialogDescription>
            It was made as a creature that is hidden from players or renamed. Players will see its
            name and dice.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button data-testid="dice-log-reveal-cancel" variant="ghost" onClick={onClose}>
            Keep hidden
          </Button>
          <Button
            data-testid="dice-log-reveal-confirm"
            disabled={!live}
            onClick={() => {
              if (entryId !== null) void sendEntryHidden(connection, entryId, false, onClose, true);
              onClose();
            }}
          >
            Reveal
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** FR-SESS-20: "Session 38 · 6 Dec" above its first line; a stretch in no session: the date alone. */
function SessionDivider({ label }: { label: LogDivider }) {
  return (
    <li
      data-testid="sess-log-divider"
      data-record-id={label.sessionId ?? undefined}
      // Not part of a copy (FR-KIT-46): only the lines are.
      className="flex items-center gap-2 py-1 text-xs text-muted-foreground select-none before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border"
    >
      <span className="min-w-0 text-center">
        <SessionLabelText label={label} tip={null} />
        {label.date !== null && ` · ${label.date}`}
      </span>
    </li>
  );
}

/**
 * FR-DICE-21: oldest at the top; sticks to the bottom unless scrolled up, then "N new". The
 * roll bar's height changes (Options row, Physical strip; FR-DICE-30) and the rows' own (a theme
 * switch, late fonts) keep a pinned list pinned.
 */
function EntryList({
  entries,
  arrived,
  isDm,
  actions,
  openCreature,
}: {
  entries: GameLogEntryView[];
  /** The log was seen empty while live: these entries came in just now. */
  arrived: boolean;
  isDm: boolean;
  actions: readonly EntryAction[];
  openCreature: ((creature: ActorCreature) => void) | undefined;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const keyOf = useColorKeyOf();
  const entities = useRecords<EntityRecord>(ENTITY_TYPE);
  const combatants = useRecords<CombatantRecord>(COMBATANT_TYPE);
  const tokens = useRecords<TokenView>(TOKEN_TYPE);
  const portraits = useMemo(
    () => actorPortraits({ entities, combatants, tokens }),
    [entities, combatants, tokens],
  );
  const { status, ofLine } = useSessions();
  // Null until the sessions are here: no date first that turns into a name.
  const dividers = useMemo(
    () => (status === "ready" ? logDividers(entries, ofLine, new Date().getFullYear()) : null),
    [status, ofLine, entries],
  );
  const focusedId = useLogFocus((s) => s.entryId);
  const focusSeq = useLogFocus((s) => s.seq);
  const [stick] = useState(createStickToBottom);
  const seen = useRef<number>(0);
  const [unseen, setUnseen] = useState(0);
  const [guarded, setGuarded] = useState<string | null>(null);
  const lastN = entries.at(-1)?.n ?? 0;
  // FR-SHARE-12: starts at the log's newest line: a reload or a reopened window stays pinned. A
  // list that appears for the log's first entry, live (`arrived`), lands on it like any other.
  const landedN = useRef(arrived ? 0 : lastN);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (stick.atBottom) {
      el.scrollTop = el.scrollHeight;
      seen.current = lastN;
      setUnseen(0);
      // FR-SHARE-12: a new share taller than the list lands at its head and unpins, so what follows
      // shows as "N new" while the reader reads.
      const last = listRef.current?.lastElementChild;
      const isShare = entries.at(-1)?.kind === LOG_KIND_SHARE;
      if (isShare && lastN !== landedN.current && last instanceof HTMLElement) {
        const top = tallRowTop(last.offsetTop, last.offsetHeight, el.clientHeight);
        if (top !== null) {
          el.scrollTop = top;
          stick.scrolled(el);
        }
      }
      landedN.current = lastN;
    } else {
      setUnseen(entries.filter((x) => x.n > seen.current).length);
    }
  }, [lastN, entries, stick]);

  useLayoutEffect(() => {
    const el = ref.current;
    const content = listRef.current;
    if (!el || !content || typeof ResizeObserver === "undefined") return;
    return keepPinned(el, content, stick, ResizeObserver);
  }, [stick]);

  // FR-KIT-47: a theme switch (an `<html>` attribute) or late web fonts re-pin a pinned list.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof MutationObserver === "undefined") return;
    return repinOn(el, stick, document.documentElement, MutationObserver, document.fonts);
  }, [stick]);

  // FR-DICE-37: scroll the focused entry into view (on a new focus, and when the log mounts).
  // biome-ignore lint/correctness/useExhaustiveDependencies: once per focus request (`focusSeq`)
  useLayoutEffect(() => {
    if (scrollToEntry(ref.current, focusedId)) stick.scrolled(ref.current as HTMLDivElement);
  }, [focusSeq]);

  // FR-KIT-46 (OQ-KIT-06 A): a selection over rows copies each row's full line, one per line.
  const copyLines = (ev: ClipboardEvent<HTMLDivElement>) => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed) return;
    // FR-SHARE-07: a selection inside one share's text copies just those words.
    const body = (n: Node | null) =>
      (n instanceof Element ? n : n?.parentElement)?.closest("[data-share-body]") ?? null;
    const inBody = body(sel.anchorNode);
    if (inBody && inBody === body(sel.focusNode)) return;
    const rows = ev.currentTarget.querySelectorAll<HTMLElement>('[data-testid="dice-log-entry"]');
    const ranges = Array.from({ length: sel.rangeCount }, (_, i) => sel.getRangeAt(i));
    // A row the selection overlaps (its end after the row's start, its start before the row's
    // end): a selection only touching the row's edge doesn't count.
    const touched = (li: HTMLElement) => {
      const row = document.createRange();
      row.selectNodeContents(li);
      return ranges.some(
        (s) =>
          s.compareBoundaryPoints(Range.START_TO_END, row) > 0 &&
          s.compareBoundaryPoints(Range.END_TO_START, row) < 0,
      );
    };
    const text = copiedRows(rows, touched, (li) => {
      const line = li.querySelector<HTMLElement>("[data-line]");
      return line?.dataset.copy ?? line?.textContent ?? "";
    });
    if (text === null) return;
    ev.clipboardData.setData("text/plain", text);
    ev.preventDefault();
  };

  const toBottom = () => {
    const el = ref.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
    stick.pin();
    seen.current = lastN;
    setUnseen(0);
  };

  return (
    // The list takes the space above the pinned roll bar and scrolls on its own; the scroller
    // fills the box absolutely so long entries never push the roll bar out. FR-SHELL-35: with
    // the one-row bar, ≥ 6 single-line entries at the default size, ≥ 4 with Physical dice on (e2e).
    <div className="relative min-h-10 flex-1">
      <div
        ref={ref}
        data-testid="dice-log-list"
        className="absolute inset-0 overflow-y-auto pr-1 [overflow-anchor:none]"
        onScroll={(ev) => {
          if (stick.scrolled(ev.currentTarget)) {
            seen.current = lastN;
            setUnseen(0);
          }
        }}
        onCopy={copyLines}
      >
        <ul ref={listRef} className="@container/log flex flex-col">
          {entries.map((e) => {
            const divider = dividers?.get(e.id);
            return (
              <Fragment key={e.id}>
                {divider && <SessionDivider label={divider} />}
                <Entry
                  e={e}
                  isDm={isDm}
                  color={rollerColorKey(keyOf, e)}
                  portrait={portraits.get(e.actorName.toLowerCase()) ?? null}
                  focused={focusedId === e.id}
                  actions={actions}
                  onGuarded={setGuarded}
                  openCreature={openCreature}
                />
              </Fragment>
            );
          })}
        </ul>
      </div>
      {unseen > 0 && (
        <button
          type="button"
          data-testid="dice-log-new"
          onClick={toBottom}
          className="absolute bottom-1 left-1/2 -translate-x-1/2 rounded-full bg-primary px-2.5 py-0.5 text-xs font-medium text-primary-foreground shadow"
        >
          {unseen} new
        </button>
      )}
      {isDm && <RevealGuardDialog entryId={guarded} onClose={() => setGuarded(null)} />}
    </div>
  );
}

const MODE_LABEL: Record<RollMode, string> = {
  disadvantage: "Dis",
  normal: "Normal",
  advantage: "Adv",
};

function errorText(err: unknown): string {
  if (err instanceof IntentRejected) {
    const issue = (err.issues as { message?: string }[] | undefined)?.[0]?.message;
    return issue ?? err.message;
  }
  return err instanceof Error ? err.message : "Roll failed";
}

/** FR-DICEX-51 (§6.1 table G): the roll bar Roll's tooltip; `RollButton` adds the Alt hint. */
export const ROLL_BAR_HINT = "Shift: advantage · Ctrl: disadvantage";

/**
 * FR-DICEX-06: what the tray Button stages — and Alt+click on Roll (FR-DICEX-51, OQ-DICEX-45 A),
 * Shift / Ctrl picking the mode as a roll would: the bar's expression, `free`.
 */
export function rollBarStage(
  bar: {
    expression: string;
    mode: RollMode;
    label: string;
    category: RollCategory;
    actor?: DmRollActorRef | undefined;
  },
  keys?: RollKeys,
): TrayRequest {
  return {
    kind: "free",
    expression: bar.expression.trim(),
    mode: modeFromKeys(keys, bar.mode),
    category: bar.category,
    ...(bar.label.trim() ? { label: bar.label.trim() } : {}),
    ...(bar.actor ? { actor: bar.actor } : {}),
  };
}

/** FR-DICE-22 / FR-DICE-30: the roll bar (window footer). */
function RollBar({ dmTools }: { dmTools?: ReactNode }) {
  const you = useSync((s) => s.store.you);
  const live = useSync((s) => s.state === "live");
  const connection = useSync((s) => s.connection);
  const entities = useRecords<EntityRecord>(ENTITY_TYPE);
  const [expression, setExpression] = useState("");
  const [label, setLabel] = useState("");
  const [category, setCategory] = useState<RollCategory>("other");
  const [mode, setMode] = useState<RollMode>("normal");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const uid = useId();
  const scenes = useRecords<SceneView>(SCENE_TYPE);
  const tokens = useRecords<TokenView>(TOKEN_TYPE);
  const encounters = useRecords<EncounterRecord>(ENCOUNTER_TYPE);
  const combatants = useRecords<CombatantRecord>(COMBATANT_TYPE);
  const mirrors = useRecords<TokenMirrorRecord>(TOKEN_MIRROR_TYPE);
  const actors = useMemo(
    () => actorOptions(you, entities, scenes, tokens, encounters, combatants),
    [you, entities, scenes, tokens, encounters, combatants],
  );
  // FR-DICE-77: a player's default is the sheet's PC; their pick is kept per browser.
  const [actor, setActor] = useRollBarActor(actors);
  // A token that left the active scene, a removed character or an ended / removed combatant
  // (FR-DICE-34) falls back to the roller.
  const { options: actorList, selected } = actorSelection(actors, actor);
  const actorRef = selected?.ref;
  // FR-DICE-22 (sprint 14 F3): the inputs of the server's roll guard (FR-DICE-13), for the eye.
  const guardInput = { ref: actorRef, tokens, combatants, encounters, scenes, mirrors };

  const control = useRollControl({
    expressions: [expression],
    category,
    label: `${selected?.label ?? "Roll"} — ${label.trim() || CATEGORY_LABEL[category]}`,
    mode,
    onRoll(r) {
      const intent: DiceRollIntent = { expression, mode: r.mode, category };
      if (label.trim()) intent.label = label;
      if (actorRef) intent.actor = actorRef;
      if (r.manual?.[0]) intent.manual = r.manual[0];
      if (r.public !== undefined) intent.public = r.public;
      setBusy(true);
      setError(null);
      connection
        .sendIntent("dice.roll", intent)
        .then(() => {
          setExpression("");
          setLabel("");
        })
        .catch((err: unknown) => {
          setError(errorText(err));
          // FR-DICE-34: the answer to a pick that left the list (not_found) drops it.
          if (selected?.stale) setActor(null);
        })
        .finally(() => setBusy(false));
    },
  });
  const disabled = !live || busy;
  const shownError = error ?? control.error;
  const stage = (keys?: RollKeys) =>
    stageTray(rollBarStage({ expression, mode, label, category, actor: actorRef }, keys));
  const [optionsOpen, setOptionsOpen] = useRollOptionsOpen();
  const [physical, setPhysical] = usePhysicalDice();
  const dirty = optionsDirty({
    category,
    actor: selected?.value ?? "",
    label,
    isDm: control.isDm,
    publicValue: control.publicValue,
    publicPreset: control.publicPreset,
  });

  // FR-DICE-30: a one-row pinned footer (expression, mode, DM eye, Roll, Options chevron), so
  // the entry list keeps the window's height (FR-SHELL-35). Options open a second row; the
  // "Physical dice on" strip shows below the first row whenever the mode is on (FR-DICE-07).
  // FR-DICE-39: in the wide log the controls stay left at their narrow widths (input ≤ 320 px).
  return (
    <div className="flex shrink-0 flex-col gap-1 border-t pt-1">
      <form
        className="flex items-center gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
        }}
      >
        <Input
          data-testid="dice-roll-expression"
          aria-label="Dice expression"
          placeholder="1d20+4"
          className="h-7 w-16 min-w-0 max-w-80 flex-1 font-mono text-sm"
          value={expression}
          disabled={!live}
          onChange={(e) => setExpression(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || disabled || e.nativeEvent.isComposing) return;
            e.preventDefault();
            control.roll({ shiftKey: e.shiftKey, ctrlKey: e.ctrlKey }); // Enter rolls at once
          }}
        />
        <ToggleGroup
          type="single"
          data-testid="dice-roll-mode"
          data-value={mode}
          aria-label="Roll mode"
          className="shrink-0"
          value={mode}
          disabled={!live}
          onValueChange={(v) => {
            if (v) setMode(v as RollMode);
          }}
        >
          {(["disadvantage", "normal", "advantage"] as const).map((m) => (
            <ToggleGroupItem
              key={m}
              value={m}
              data-testid="dice-roll-mode-option"
              data-value={m}
              aria-label={m}
              className="h-7 px-2"
            >
              {MODE_LABEL[m]}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        {control.isDm &&
          (actorRef ? (
            <GuardedPublicEye control={control} live={live} input={guardInput} />
          ) : (
            <PublicEye control={control} live={live} guarded={false} />
          ))}
        <RollButton
          control={control}
          hint={ROLL_BAR_HINT}
          data-testid="dice-roll-submit"
          type="button"
          size="sm"
          className="h-7"
          disabled={disabled || expression.trim() === ""}
          onClick={(e) => {
            if (!e.altKey) return;
            e.preventDefault();
            stage(e);
          }}
        >
          Roll
        </RollButton>
        <Tooltip content="Adjust in dice tray">
          <Button
            type="button"
            data-testid="dicex-tray-open"
            aria-label="Adjust in dice tray"
            size="icon"
            variant="ghost"
            className="size-7 shrink-0"
            onClick={() => stage()}
          >
            <DicesIcon className="size-4" />
          </Button>
        </Tooltip>
        <Tooltip content={optionsOpen ? "Hide roll options" : "Roll options"}>
          <Button
            type="button"
            data-testid="dice-roll-options"
            data-state={optionsOpen ? "open" : "closed"}
            data-dirty={dirty}
            aria-label="Roll options"
            aria-expanded={optionsOpen}
            aria-controls={`${uid}-options`}
            size="icon"
            variant="ghost"
            className="relative size-7 shrink-0"
            onClick={() => setOptionsOpen(!optionsOpen)}
          >
            {optionsOpen ? (
              <ChevronUpIcon className="size-4" />
            ) : (
              <ChevronDownIcon className="size-4" />
            )}
            {dirty && (
              <span
                aria-hidden
                className="absolute top-0.5 right-0.5 size-1.5 rounded-full bg-primary"
              />
            )}
          </Button>
        </Tooltip>
      </form>
      {physical && <PhysicalStrip onOff={() => setPhysical(false)} />}
      {optionsOpen && (
        <div id={`${uid}-options`} className="flex flex-wrap items-center gap-1.5">
          {/* K8 (K6 gap 8): the shared Select, not a native one; the trigger keeps the test ID
              and carries the value (`data-value`), each item `…-option` + `data-value`. */}
          <Select
            value={category}
            disabled={!live}
            onValueChange={(v) => setCategory(v as RollCategory)}
          >
            <SelectTrigger
              data-testid="dice-roll-category"
              data-value={category}
              aria-label="Category"
              className={cn(SELECT, "max-w-28")}
            >
              <SelectValue>{CATEGORY_LABEL[category]}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {ROLL_CATEGORIES.map((c) => (
                <SelectItem
                  key={c}
                  value={c}
                  data-testid="dice-roll-category-option"
                  data-value={c}
                >
                  {CATEGORY_LABEL[c]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={actorItemValue(selected?.value ?? "")}
            disabled={!live}
            onValueChange={(v) =>
              setActor(actors.find((a) => actorItemValue(a.value) === v) ?? null)
            }
          >
            <SelectTrigger
              data-testid="dice-roll-actor"
              data-value={selected?.value ?? ""}
              aria-label="Roll as"
              className={cn(SELECT, "max-w-24")}
            >
              <SelectValue>{selected ? actorLabel(selected) : ""}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {actorGroups(actorList).map(({ group, options }) => {
                const items = options.map((a) => (
                  <SelectItem
                    key={a.value}
                    value={actorItemValue(a.value)}
                    disabled={a.stale}
                    data-testid="dice-roll-actor-option"
                    data-value={a.value}
                  >
                    {actorLabel(a)}
                  </SelectItem>
                ));
                return group === null ? (
                  items
                ) : (
                  <SelectGroup key={group}>
                    <SelectLabel>{group}</SelectLabel>
                    {items}
                  </SelectGroup>
                );
              })}
            </SelectContent>
          </Select>
          <Input
            data-testid="dice-roll-label"
            aria-label="Label"
            placeholder="Label"
            maxLength={60}
            className="h-7 w-12 min-w-0 max-w-60 flex-1 text-xs"
            value={label}
            disabled={!live}
            onChange={(e) => setLabel(e.target.value)}
          />
          {dmTools && <div className="shrink-0">{dmTools}</div>}
          {dmTools && <RequestButton />}
          <Tooltip content="Physical dice: type in my own rolls">
            <span className="flex shrink-0 items-center gap-1 text-muted-foreground">
              <Switch
                id={`${uid}-physical`}
                data-testid="dice-roll-physical"
                aria-label="Physical dice"
                checked={physical}
                onCheckedChange={setPhysical}
              />
              <label htmlFor={`${uid}-physical`}>
                <HandIcon className="size-3.5" aria-hidden />
              </label>
            </span>
          </Tooltip>
        </div>
      )}
      {shownError && (
        <p data-testid="dice-roll-error" role="alert" className="text-xs text-destructive">
          {shownError}
        </p>
      )}
    </div>
  );
}

/** FR-DICE-84 (sprint 8): the DM's "Request…" opens the Requests window (`dicex.requests`). */
function RequestButton() {
  const open = useOpenWindow();
  return (
    <Button
      type="button"
      data-testid="dicex-request-open"
      size="sm"
      variant="outline"
      className="h-7 shrink-0 px-2 text-xs"
      onClick={() => open(DICEX_REQUESTS_KIND)}
    >
      Request…
    </Button>
  );
}

/**
 * FR-DICE-07 / FR-DICE-30: while physical-dice mode is on, a "Physical dice on" strip with
 * "Turn off" sits below the first row, Options open or not, so the mode is never a surprise.
 */
function PhysicalStrip({ onOff }: { onOff: () => void }) {
  return (
    <div
      data-testid="dice-log-physical"
      role="status"
      className="flex h-7 shrink-0 items-center gap-1.5 rounded-md border border-warning/50 bg-warning/10 px-1.5 text-xs"
    >
      <HandIcon className="size-3.5 shrink-0 text-warning" />
      <span className="flex-1 truncate">Physical dice on</span>
      <button
        type="button"
        data-testid="dice-log-physical-off"
        className="rounded-sm font-medium underline-offset-2 hover:underline"
        onClick={onOff}
      >
        Turn off
      </button>
    </div>
  );
}

/** FR-DICE-35: chips in the roller's look (FR-DICEX-20): their `dice-look` row, else the default. */
export function useRollerLooks(): (e: GameLogEntryView) => DiceLook {
  const rows = useRecords<DiceLookRecord>(DICE_LOOK_TYPE);
  const players = useRecords<PlayerRecord>("player");
  return useMemo(() => {
    const ids = players.map((p) => p.id);
    const cache = new Map<string, DiceLook>();
    return (e) => {
      const owner = e.rollerRole === "dm" ? null : e.rollerPlayerId;
      const key = owner ?? "";
      let look = cache.get(key);
      if (!look) {
        look = lookOf(owner, rows, ids);
        cache.set(key, look);
      }
      return look;
    };
  }, [rows, players]);
}

/**
 * The `dice.log` window body. `dmTools`: the DM's settings gear (FR-DICE-22). `actions`: the
 * entry-action registry (FR-DICE-68; tests pass their own). `openCreature`: the DM's sheet or stat
 * block opener for the row menu (FR-DICE-103).
 */
export function GameLog({
  dmTools,
  actions = entryActions,
  openCreature,
}: {
  dmTools?: ReactNode;
  actions?: readonly EntryAction[];
  openCreature?: (creature: ActorCreature) => void;
}) {
  const records = useRecords<GameLogEntryView>(GAME_LOG_ENTRY_TYPE);
  const everLive = useSync((s) => s.everLive);
  const isDm = useSync((s) => s.store.you?.role === "dm");
  const entries = useMemo(() => sortEntries(records), [records]);
  const emptyWhileLive = useRef(false);
  if (everLive && entries.length === 0) emptyWhileLive.current = true;
  return (
    <section
      data-testid="dice-log"
      aria-label="Game log"
      // h-full: the roll bar is a pinned footer and only the entry list scrolls. Below the roll
      // bar's own height (a window resized near its minimum) the body scrolls as a last resort.
      // FR-DICE-38: it reaches into the body's vertical padding (6 px each side) and keeps its
      // gaps tight, so the 160-high log shows ≥ 3 entries (≥ 2 with Physical dice on).
      className="-my-1.5 flex h-[calc(100%+0.75rem)] min-h-fit flex-col gap-1"
    >
      {!everLive ? (
        <div className="flex flex-1 flex-col gap-1.5">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-5" />
          ))}
        </div>
      ) : entries.length === 0 ? (
        <p
          data-testid="dice-log-empty"
          className="flex flex-1 items-center justify-center text-sm text-muted-foreground"
        >
          No rolls yet
        </p>
      ) : (
        <EntryList
          entries={entries}
          arrived={emptyWhileLive.current}
          isDm={isDm}
          actions={actions}
          openCreature={openCreature}
        />
      )}
      <RollBar dmTools={isDm ? dmTools : undefined} />
    </section>
  );
}
