// `stats.board` "Stats" body, both clients (FR-STATS-18, -19, -24; FR-SHELL-93): *(sprint 10 T3)*
// Campaign first (FR-STATS-81–85: campaign-wide totals, records, awards won), Fight = a live
// leaderboard over the fight picker, with Highlights above it (FR-STATS-36), Session = the recap's
// Fights, Party and Loot and the award cards under the session picker (DM: Show awards; FR-SESS-21–23), Luck = the luck table (FR-STATS-41). Renders
// only what the ack holds (rows in server order, no client aggregation); the DM's extra fields are
// in the DM schema only. Only the shown tab queries.
import type { You } from "@shared/protocol/frames";
import { DmRecapResult, PlayerRecapResult, SECTION_TITLE } from "@shared/session-recap/schemas";
import type { SessionView } from "@shared/sessions/schemas";
import {
  AWARD_TITLE,
  type Award,
  type DmFightResult,
  type DmFightRow,
  DmFightResult as DmFightSchema,
  type PlayerFightResult,
  type PlayerFightRow,
  PlayerFightResult as PlayerFightSchema,
  type SessionResult,
  SessionResult as SessionSchema,
  STATS_SHOW_AWARDS_INTENT,
} from "@shared/stats/schemas";
import { refInput } from "@shared/stats/session-ref";
import { EyeOffIcon } from "lucide-react";
import { useCallback, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { Button } from "../../components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Tooltip,
} from "../../components/ui/overlays";
import {
  Card,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../../components/ui/primitives";
import { Tabs, TabsList, TabsTrigger } from "../../components/ui/tabs";
import { cn } from "../../lib/utils";
import { useSync } from "../../sync/store";
import { type ColorPerson, useTextColorOf } from "../campaign-management/colors";
import { type Recap, refreshes as recapRefreshes } from "../session-recap/logic";
import { useRecapOpener } from "../session-recap/open";
import { RecapSections, SectionHeading } from "../session-recap/RecapWindow";
import { useRecapQuery } from "../session-recap/use-recap";
import { useSessions } from "../sessions/store";
import { CampaignPanel } from "./Campaign";
import { FightText, fightTip } from "./FightText";
import { Highlights } from "./Highlights";
import { LuckPanel } from "./Luck";
import {
  awardDetailText,
  awardValueText,
  highlightsOpenByDefault,
  noDamageYet,
  refreshes,
  STATS_TABS,
  type StatsTab,
  winnerText,
} from "./logic";
import { useDropMissing, useStatsQuery } from "./query";
import type { QueryState } from "./refresh";
import { SessionSelect, usePickableSessions } from "./SessionSelect";
import { Empty, LoadError, SkeletonRows } from "./states";
import { type StatsView, statsViews, viewKey } from "./view";

type Role = "dm" | "player";
type FightResult = DmFightResult | PlayerFightResult;
type AnyRow = DmFightRow | PlayerFightRow;

const TAB_LABEL: Record<StatsTab, string> = {
  campaign: "Campaign",
  fight: "Fight",
  session: "Session",
  luck: "Luck",
};

function useView(you: You | null): [StatsView, (patch: Partial<StatsView>) => void] {
  const key = you ? viewKey(you) : null;
  const views = statsViews();
  const read = () => views.get(key);
  // Not zustand's `useStore`: its server snapshot is the initial state (static render tests).
  const view = useSyncExternalStore(views.state.subscribe, read, read);
  const set = useCallback((patch: Partial<StatsView>) => views.set(key, patch), [views, key]);
  return [view, set];
}

export function StatsWindow() {
  const you = useSync((s) => s.store.you);
  const [view, setView] = useView(you);
  const role: Role = you?.role === "dm" ? "dm" : "player";
  return (
    <div data-testid="stats-board" className="@container flex h-full flex-col gap-2">
      <Tabs value={view.tab} onValueChange={(t) => setView({ tab: t as StatsTab })}>
        <TabsList data-testid="stats-tabs">
          {STATS_TABS.map((t) => (
            <TabsTrigger key={t} value={t} data-testid="stats-tab" data-value={t}>
              {TAB_LABEL[t]}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      {view.tab === "campaign" ? (
        <CampaignPanel role={role} />
      ) : view.tab === "fight" ? (
        <FightPanel role={role} view={view} setView={setView} />
      ) : view.tab === "session" ? (
        <SessionPanel role={role} view={view} setView={setView} />
      ) : (
        <LuckPanel role={role} view={view} setView={setView} />
      )}
    </div>
  );
}

interface PanelProps {
  role: Role;
  view: StatsView;
  setView(patch: Partial<StatsView>): void;
}

// ---------- Fight (FR-STATS-15, -18) ----------

function FightPanel({ role, view, setView }: PanelProps) {
  const live = useSync((s) => s.state === "live");
  const parse = role === "dm" ? DmFightSchema.parse : PlayerFightSchema.parse;
  const { state, retry } = useStatsQuery<FightResult>(
    view.fightKey ? { scope: "fight", encounterId: view.fightKey } : { scope: "fight" },
    parse,
    (f) => refreshes(f, { tab: "fight", pickedFight: view.fightKey }),
  );
  const drop = useCallback(() => setView({ fightKey: null }), [setView]);
  useDropMissing(state, view.fightKey !== null, drop);
  return (
    <FightView
      role={role}
      state={state}
      live={live}
      highlightsOpen={view.highlightsOpen}
      onHighlights={(highlightsOpen) => setView({ highlightsOpen })}
      onPick={(fightKey) => setView({ fightKey, highlightsOpen: null })}
      retry={retry}
    />
  );
}

export function FightView({
  role,
  state,
  live,
  highlightsOpen = null,
  onHighlights = () => {},
  onPick,
  retry,
}: {
  role: Role;
  state: Pick<QueryState<unknown, FightResult>, "status" | "result">;
  live: boolean;
  /** FR-STATS-36: null = open on an ended fight, closed on a started one. */
  highlightsOpen?: boolean | null;
  onHighlights?(open: boolean): void;
  onPick(key: string): void;
  retry(): void;
}) {
  const r = state.result;
  const fight = r?.fight ?? null;
  const { sessions } = useSessions();
  const picked = r?.fights.find((f) => f.key === fight?.key)?.label;
  return (
    <div
      data-testid="stats-fight"
      data-state={live ? state.status : "offline"}
      className="flex min-h-0 flex-1 flex-col gap-2"
    >
      <Select
        value={fight?.key ?? ""}
        onValueChange={onPick}
        disabled={!live || !r || r.fights.length === 0}
      >
        <SelectTrigger
          data-testid="stats-fight-picker"
          className="h-8 w-full min-w-0"
          aria-label="Fight"
          title={
            picked &&
            [picked, fightTip(picked, sessions, new Date().getFullYear())]
              .filter(Boolean)
              .join("\n")
          }
        >
          {/* A session's name can be long: one line, cut with "…". */}
          <span className="min-w-0 truncate">
            <SelectValue placeholder="No fight" />
          </span>
        </SelectTrigger>
        <SelectContent className="max-w-[min(24rem,calc(100vw-1rem))]">
          {(r?.fights ?? []).map((f) => (
            <SelectItem
              key={f.key}
              value={f.key}
              className="wrap-anywhere"
              data-testid="stats-fight-option"
              data-record-id={f.key}
            >
              {f.label}
              {f.status === "started" ? " · live" : ""}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {state.status === "error" && live ? <LoadError retry={retry} /> : null}
      {!r ? (
        state.status === "error" && live ? null : (
          <SkeletonRows />
        )
      ) : !fight ? (
        <Empty text="No fight yet" />
      ) : (
        <div className={cn("flex min-h-0 flex-col gap-1", !live && "opacity-60")}>
          <p data-testid="stats-fight-status" className="text-xs text-muted-foreground">
            {fight.status === "started" ? `Round ${fight.round}` : "Ended"}
          </p>
          <Highlights
            highlights={fight.highlights}
            open={highlightsOpen ?? highlightsOpenByDefault(fight.status)}
            onOpenChange={onHighlights}
          />
          {noDamageYet(fight.rows, fight.highlights) ? (
            <Empty text="No damage yet this fight" />
          ) : null}
          {fight.rows.length > 0 ? <FightTable role={role} rows={fight.rows} /> : null}
        </div>
      )}
    </div>
  );
}

const NUM = "px-1.5 py-1 text-right tabular-nums";

function FightTable({ role, rows }: { role: Role; rows: readonly AnyRow[] }) {
  return (
    <Table data-testid="stats-fight-table" className="text-xs">
      <TableHeader>
        <TableRow>
          <TableHead className="h-7 px-1.5">Name</TableHead>
          <TableHead className="h-7 px-1.5 text-right">Dealt</TableHead>
          <TableHead className="h-7 px-1.5 text-right">Taken</TableHead>
          <TableHead className="h-7 px-1.5 text-right">Healed</TableHead>
          <TableHead className="h-7 px-1.5 text-right">Kills</TableHead>
          {role === "dm" ? <TableHead className="h-7 px-1.5 text-right">Eff.</TableHead> : null}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => {
          const dm = role === "dm" && "effective" in row ? row : null;
          return (
            <TableRow
              key={row.key}
              data-testid="stats-fight-row"
              data-record-id={row.key}
              data-kind={row.kind}
              data-hidden={dm?.hidden || undefined}
            >
              <TableCell
                data-testid="stats-fight-name"
                // FR-STATS-66: names whole (they wrap), never cut.
                className={cn("wrap-anywhere px-1.5 py-1", row.ownerKey && "pl-4")}
              >
                {row.ownerKey ? "↳ " : ""}
                {row.name}
                {dm?.hidden ? (
                  <EyeOffIcon
                    data-testid="stats-fight-hidden"
                    aria-label="Hidden"
                    className="ml-1 inline size-3 text-muted-foreground"
                  />
                ) : null}
              </TableCell>
              <TableCell data-testid="stats-fight-dealt" className={NUM}>
                {row.dealt}
              </TableCell>
              <TableCell data-testid="stats-fight-taken" className={NUM}>
                {row.taken}
              </TableCell>
              <TableCell data-testid="stats-fight-healed" className={NUM}>
                {row.healed}
              </TableCell>
              <TableCell data-testid="stats-fight-kills" className={NUM}>
                {row.kills}
              </TableCell>
              {dm ? (
                <TableCell className={NUM}>
                  <Tooltip
                    content={`Effective (HP actually lost or gained): dealt ${dm.effective.dealt} · taken ${dm.effective.taken} · healed ${dm.effective.healed} · downs ${dm.downs}`}
                  >
                    <span data-testid="stats-fight-effective">{dm.effective.dealt}</span>
                  </Tooltip>
                </TableCell>
              ) : null}
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

// ---------- Session (FR-STATS-12, -20; FR-SESS-21–23) ----------

function SessionPanel({ role, view, setView }: PanelProps) {
  const live = useSync((s) => s.state === "live");
  const connection = useSync((s) => s.connection);
  const sessions = usePickableSessions();
  const ref = refInput(view.session);
  const one = useStatsQuery<SessionResult>({ scope: "session", ...ref }, SessionSchema.parse, (f) =>
    refreshes(f, { tab: "session", pickedFight: null }),
  );
  // Fights, Party and Loot are the recap's, as in the Sessions tab, so both always agree.
  const recap = useRecapQuery<{ recap: Recap | null }>(
    ref,
    role === "dm" ? DmRecapResult.parse : PlayerRecapResult.parse,
    (f) => recapRefreshes(f, true),
  );
  const drop = useCallback(() => setView({ session: null }), [setView]);
  useDropMissing(one.state, view.session !== null, drop);
  // FR-STATS-79: set while the Recap window is registered here (its companion is mounted).
  const openRecap = useRecapOpener();
  const [sending, setSending] = useState(false);
  const showAwards = (sessionId: string) => {
    setSending(true);
    connection
      .sendIntent(STATS_SHOW_AWARDS_INTENT, { sessionId })
      .catch((err: unknown) =>
        toast.error(`Couldn't show awards: ${(err as Error)?.message ?? "request failed"}`),
      )
      .finally(() => setSending(false));
  };
  return (
    <SessionTab
      role={role}
      sessions={sessions}
      session={one.state}
      recap={recap.state}
      live={live}
      sending={sending}
      onPick={(sessionId) => setView({ session: { sessionId } })}
      onShowAwards={showAwards}
      onRecap={openRecap ? (sessionId) => openRecap({ sessionId }, "user") : undefined}
      retry={() => {
        one.retry();
        recap.retry();
      }}
    />
  );
}

const TAB_SECTIONS = ["fights", "party", "loot"] as const;

export function SessionTab({
  role,
  sessions,
  session,
  recap,
  live,
  sending = false,
  onPick,
  onShowAwards,
  onRecap,
  retry,
  year,
}: {
  role: Role;
  sessions: readonly SessionView[];
  session: Pick<QueryState<unknown, SessionResult>, "status" | "result">;
  recap: Pick<QueryState<unknown, { recap: Recap | null }>, "status" | "result">;
  live: boolean;
  sending?: boolean;
  onPick(sessionId: string): void;
  onShowAwards(sessionId: string): void;
  /** FR-STATS-79: opens the Recap on the picked session; absent = no Recap window on this client. */
  onRecap?(sessionId: string): void;
  retry(): void;
  /** This year (tests pin it). */
  year?: number;
}) {
  const s = session.result?.session ?? null;
  const r = recap.result?.recap ?? null;
  // The two answers arrive apart: a recap of the session picked before isn't this one's.
  const sections = s && r?.sessionId === s.sessionId ? r : null;
  const awards = s?.awards.filter((a) => a.value !== null) ?? [];
  const failed = live && (session.status === "error" || recap.status === "error");
  return (
    <div
      data-testid="stats-session"
      data-state={live ? session.status : "offline"}
      className="flex min-h-0 flex-1 flex-col gap-2"
    >
      {/* FR-SESS-21: the buttons wrap below the picker when the three don't fit on a line. */}
      <div className="flex flex-wrap items-center gap-2">
        <SessionSelect
          testId="stats-session-picker"
          optionTestId="stats-session-option"
          className="min-w-40 max-w-full flex-1 basis-40"
          sessions={sessions}
          value={s?.sessionId ?? ""}
          disabled={!live || sessions.length === 0}
          onPick={onPick}
          year={year}
        />
        {role === "dm" ? (
          <Button
            size="sm"
            className="h-8"
            data-testid="stats-show-awards"
            disabled={!live || !s || sending}
            onClick={() => s && onShowAwards(s.sessionId)}
          >
            Show awards
          </Button>
        ) : null}
        {onRecap ? (
          <Button
            size="sm"
            variant="outline"
            className="h-8"
            data-testid="stats-session-recap"
            disabled={!s}
            onClick={() => s && onRecap(s.sessionId)}
          >
            Recap
          </Button>
        ) : null}
      </div>
      {failed ? <LoadError retry={retry} /> : null}
      {!session.result ? (
        failed ? null : (
          <SkeletonRows />
        )
      ) : !s ? (
        <Empty text="No sessions yet" />
      ) : (
        <>
          {sections ? (
            <RecapSections role={role} recap={sections} muted={!live} only={TAB_SECTIONS} />
          ) : failed ? null : (
            <SkeletonRows />
          )}
          {s.played ? (
            <section className="flex flex-col gap-1">
              <SectionHeading>{SECTION_TITLE.awards}</SectionHeading>
              {awards.length === 0 ? (
                <Empty text="No awards this session" />
              ) : (
                <div
                  data-testid="stats-awards"
                  data-record-id={s.sessionId}
                  // FR-STATS-67 (amends FR-STATS-19): columns follow the window body's width (the
                  // board is the body less its 2 × 12 px padding): 3 ≥ 600 px, 2 ≥ 380 px, else 1.
                  className={cn(
                    "grid grid-cols-1 gap-1.5 @min-[356px]:grid-cols-2 @min-[576px]:grid-cols-3",
                    !live && "opacity-60",
                  )}
                >
                  {awards.map((a) => (
                    <AwardCard key={a.key} award={a} />
                  ))}
                </div>
              )}
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}

function AwardCard({ award: a }: { award: Award }) {
  const colorOf = useTextColorOf();
  const role = useSync((s) => (s.store.you?.role === "dm" ? "dm" : "player"));
  const detail = awardDetailText(a);
  return (
    // FR-STATS-67: one line per part (title, value, winners, detail); names and values wrap
    // inside the card, never into the next one.
    <Card
      data-testid="stats-award"
      data-record-id={a.key}
      className="flex min-w-0 flex-col gap-0.5 wrap-anywhere p-2 text-xs"
    >
      <span className="font-medium text-muted-foreground">{AWARD_TITLE[a.key]}</span>
      <span data-testid="stats-award-value" className="text-sm font-semibold tabular-nums">
        {awardValueText(a, role)}
      </span>
      <span data-testid="stats-award-winners" className="flex flex-col">
        {a.winners.map((w) => {
          const person: ColorPerson = w.playerId
            ? { role: "player", playerId: w.playerId }
            : { role: "dm" };
          return (
            <span
              key={w.characterId}
              data-testid="stats-award-winner"
              data-record-id={w.characterId}
              style={{ color: colorOf(person) ?? undefined }}
            >
              {winnerText(w)}
            </span>
          );
        })}
        {a.more ? <span className="text-muted-foreground">+{a.more} more</span> : null}
      </span>
      {detail ? (
        <FightText
          data-testid="stats-award-detail"
          className="text-muted-foreground"
          text={detail}
        />
      ) : null}
    </Card>
  );
}
