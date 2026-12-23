// Settings → What's new (FR-UPD-11–15), DM only: the updates since the last session, ticked and
// ready to show to the players or to copy for the group chat. The list is REST (`GET /api/updates`),
// read when the tab opens and after a reconnect; it is on no sync record, so players never get it.
import { copiedText, type UpdateRange } from "@shared/product-updates/ranges";
import {
  SHOW_MAX,
  UPD_SHOW_INTENT,
  type UpdateRow,
  type UpdatesResponse,
  updateDate,
} from "@shared/product-updates/schemas";
import { dayText } from "@shared/session-timeline/days";
import { Button } from "@ui/components/ui/button";
import { Checkbox } from "@ui/components/ui/controls";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Tooltip,
} from "@ui/components/ui/overlays";
import { Badge, Skeleton } from "@ui/components/ui/primitives";
import { KindBadge } from "@ui/features/product-updates/KindBadge";
import { loadChunk } from "@ui/lib/lazy-chunk";
import { useSync } from "@ui/sync/store";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { settingsTab } from "../settings/tab-store";
import { defineSettingsTab } from "../settings/types";
import {
  emptyText,
  type NewsState,
  rowsOf,
  sessionChoice,
  sessionTip,
  withData,
  withRange,
  withTick,
} from "./logic";

/**
 * Reads the list. The DM session module loads on first use, as in `ReferenceFolderSection`: it
 * builds the REST client from `window` when it loads, which static renders don't have.
 */
async function readUpdates(): Promise<UpdatesResponse | null> {
  const { api, dmCall } = await loadChunk(() => import("../campaign-management/session"), {
    notice: true,
  });
  return dmCall<UpdatesResponse>(api.api.updates.$get());
}

/** FR-UPD-14: the clipboard write (injected in tests). */
export async function copyUpdates(
  rows: readonly UpdateRow[],
  write: (text: string) => Promise<void> = (t) => navigator.clipboard.writeText(t),
): Promise<void> {
  try {
    await write(copiedText(rows));
    toast("Copied");
  } catch {
    toast.error("Couldn't copy");
  }
}

const NEWS_TAB = "upd.news";

/** Whether this tab is the one shown: Settings keeps a visited tab mounted behind the others. */
function useTabShown(): boolean {
  const campaignId = useSync((s) => s.store.you?.campaignId ?? null);
  const read = () => settingsTab.get(campaignId) === NEWS_TAB;
  return useSyncExternalStore(settingsTab.state.subscribe, read, read);
}

export function NewsTab() {
  const shown = useTabShown();
  const live = useSync((s) => s.state === "live");
  const connection = useSync((s) => s.connection);
  const [news, setNews] = useState<NewsState | null>(null);
  const [failed, setFailed] = useState(false);
  const [sending, setSending] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);

  const read = useCallback(() => {
    let on = true;
    setFailed(false);
    readUpdates()
      .then((data) => {
        if (on && data) setNews((s) => withData(s, data, Date.now()));
      })
      .catch(() => {
        if (on) setFailed(true);
      });
    return () => {
      on = false;
    };
  }, []);
  // Each time the tab opens, and again when the connection is back (UPD §9).
  useEffect(() => {
    if (live && shown) return read();
  }, [live, shown, read]);

  const change = (next: NewsState) => {
    setRefusal(null);
    setNews(next);
  };

  async function show(ids: string[]) {
    setSending(true);
    setRefusal(null);
    try {
      await connection.sendIntent(UPD_SHOW_INTENT, { ids });
      toast("Shown to players");
    } catch (err) {
      setRefusal(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setSending(false);
    }
  }

  return (
    <NewsBody
      news={news}
      failed={failed}
      live={live}
      sending={sending}
      refusal={refusal}
      onChange={change}
      onRetry={read}
      onCopy={(rows) => void copyUpdates(rows)}
      onShow={(ids) => void show(ids)}
    />
  );
}

/** The tab over its state; pure props (render tests). */
export function NewsBody({
  news,
  failed,
  live,
  sending,
  refusal,
  onChange,
  onRetry,
  onCopy,
  onShow,
}: {
  news: NewsState | null;
  /** The last read failed; a list already loaded stays. */
  failed: boolean;
  live: boolean;
  sending: boolean;
  refusal: string | null;
  onChange(next: NewsState): void;
  onRetry(): void;
  onCopy(rows: UpdateRow[]): void;
  onShow(ids: string[]): void;
}) {
  if (!news) {
    return (
      <div data-testid="upd-tab" className="flex flex-col gap-2">
        {failed ? (
          <div
            data-testid="upd-error"
            role="alert"
            className="flex items-center gap-2 text-sm text-destructive"
          >
            Couldn't load the updates
            <Button size="sm" variant="outline" data-testid="upd-retry" onClick={onRetry}>
              Retry
            </Button>
          </div>
        ) : (
          [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-10 w-full" />)
        )}
      </div>
    );
  }
  const rows = rowsOf(news);
  const ticked = rows.filter((r) => news.ticked.has(r.id));
  const full = ticked.length >= SHOW_MAX;
  const year = new Date(news.now).getFullYear();
  return (
    <div data-testid="upd-tab" className="flex h-full min-h-0 flex-col gap-2">
      <Select
        value={news.range}
        onValueChange={(range) => onChange(withRange(news, range as UpdateRange))}
      >
        <SelectTrigger
          data-testid="upd-range"
          aria-label="Which updates"
          title={sessionTip(news)}
          className="shrink-0"
        >
          <span className="min-w-0 truncate">
            <SelectValue />
          </span>
        </SelectTrigger>
        <SelectContent className="max-w-[min(24rem,calc(100vw-1rem))]">
          <SelectItem value="session" className="wrap-anywhere">
            {sessionChoice(news)}
          </SelectItem>
          <SelectItem value="month">Last 30 days</SelectItem>
          <SelectItem value="all">All</SelectItem>
        </SelectContent>
      </Select>
      {rows.length === 0 ? (
        <div data-testid="upd-empty" className="flex flex-1 flex-col items-start gap-2 text-sm">
          <p className="text-muted-foreground">{emptyText(news)}</p>
          {news.range === "session" && news.data.lastSession ? (
            <Button
              size="sm"
              variant="outline"
              data-testid="upd-last-30"
              onClick={() => onChange(withRange(news, "month"))}
            >
              Last 30 days
            </Button>
          ) : null}
        </div>
      ) : (
        <ul className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto">
          {rows.map((r) => (
            <Row
              key={r.id}
              row={r}
              year={year}
              ticked={news.ticked.has(r.id)}
              full={full}
              onTick={(on) => onChange(withTick(news, r.id, on))}
            />
          ))}
        </ul>
      )}
      {refusal ? (
        <p role="alert" className="shrink-0 text-xs text-destructive">
          {refusal}
        </p>
      ) : null}
      <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t pt-2">
        <span className="mr-auto text-xs text-muted-foreground">
          {ticked.length} ticked{full ? " · 20 at most" : ""}
        </span>
        <Button
          size="sm"
          variant="outline"
          data-testid="upd-copy"
          disabled={ticked.length === 0}
          onClick={() => onCopy(ticked)}
        >
          Copy as text
        </Button>
        <Button
          size="sm"
          data-testid="upd-show"
          disabled={ticked.length === 0 || !live || sending}
          onClick={() => onShow(ticked.map((r) => r.id))}
        >
          Show to players
        </Button>
      </div>
    </div>
  );
}

function Row({
  row,
  year,
  ticked,
  full,
  onTick,
}: {
  row: UpdateRow;
  year: number;
  ticked: boolean;
  full: boolean;
  onTick(on: boolean): void;
}) {
  const own = updateDate(row.id);
  const day = (
    <span className="shrink-0 text-xs leading-5 text-muted-foreground">
      {dayText(row.firstRunDay, year)}
    </span>
  );
  const box = `upd-tick-${row.id}`;
  return (
    <li
      data-testid="upd-row"
      data-record-id={row.id}
      data-value={row.audience}
      className="flex items-start gap-2"
    >
      {/* A DM-only update has no checkbox; its text still lines up with the others. */}
      <span className="flex size-4 shrink-0 translate-y-0.5">
        {row.audience === "all" ? (
          <Checkbox
            id={box}
            data-testid="upd-tick"
            checked={ticked}
            disabled={!ticked && full}
            onCheckedChange={(on) => onTick(on === true)}
          />
        ) : null}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex flex-wrap items-start justify-end gap-x-2 gap-y-1">
          <label
            htmlFor={row.audience === "all" ? box : undefined}
            className="min-w-32 flex-1 text-sm font-medium break-words"
          >
            {row.title}
          </label>
          <KindBadge kind={row.kind} />
          {row.audience === "dm" ? <Badge variant="outline">DM only</Badge> : null}
          {own === row.firstRunDay ? (
            day
          ) : (
            <Tooltip content={`Made on ${dayText(own, year)}`}>{day}</Tooltip>
          )}
        </div>
        <p className="text-sm break-words text-muted-foreground">{row.text}</p>
      </div>
    </li>
  );
}

export const newsTab = defineSettingsTab({
  id: NEWS_TAB,
  title: "What's new",
  order: 30,
  Component: NewsTab,
});
