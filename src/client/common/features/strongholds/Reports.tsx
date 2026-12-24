// Reports on top of the Money tab (HREP §6.4, §7), both clients. DM: settings, Make report…, the
// open report with its lines, text, Ask for rolls, Discard and Approve…, then the approved ones.
// Players: the income to roll once it is asked for, and approved reports. Every amount is the shared
// sum; nothing is counted, rolled or moved here without a click.
import { GAME_LOG_ENTRY_TYPE, type GameLogEntryView } from "@shared/dice-roll-log/schemas";
import { coinsOf, STORES_COIN_TYPE, type StoresCoinRecord } from "@shared/party-loot/schemas";
import {
  lineGp,
  lineSum,
  NO_PLAN,
  REPORT_DAYS_DEFAULT,
  REPORT_DAYS_MAX,
  REPORT_LINES_MAX,
  REPORT_TEXT_MAX,
  REPORT_WHEN_MAX,
  type ReportBodyView,
  type ReportTotals,
  type ReportView,
  reportTotals,
  SHARE_MAX,
  SHOW_HOLD_FIRST,
  STRONGHOLD_PLAN_TYPE,
  STRONGHOLD_REPORT_BODY_TYPE,
  STRONGHOLD_REPORT_TYPE,
  type StrongholdPlanRecord,
} from "@shared/strongholds/reports";
import { HOLD_INTENTS } from "@shared/strongholds/schemas";
import {
  ChevronDownIcon,
  ChevronRightIcon,
  PencilIcon,
  PlusIcon,
  SlidersHorizontalIcon,
} from "lucide-react";
import { useEffect, useId, useMemo, useState } from "react";
import { Button } from "../../components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogTitle } from "../../components/ui/overlays";
import { Badge, Input, Label, Skeleton } from "../../components/ui/primitives";
import { Tip } from "../../components/ui/tip";
import { cn } from "../../lib/utils";
import { useLazyRecords, useRecords, useSync } from "../../sync/store";
import { toastIntentError } from "../combat-tracker/store";
import { useHolding } from "../dice-extras/landing";
import { RollButton, useRollControl } from "../dice-roll-log/roll-control";
import { Textarea } from "../party-board/controls";
import { useCharacters } from "../party-loot/LootLog";
import { keepTyped } from "./detail-logic";
import { ConfirmDialog } from "./dialogs";
import { useKeptRows } from "./kept";
import { CHANGED_ELSEWHERE, isDmOnly, signedGp, thousands, wholeNumber } from "./logic";
import { AskDialog, LineDialog, PlanDialog } from "./ReportDialogs";
import {
  approveBody,
  leftOut,
  REPORT_STATE_LABELS,
  type ReportLineView,
  reportTitle,
  shareLabel,
  unlanded,
} from "./report-logic";
import type { HoldParts } from "./StrongholdWindow";
import { useHoldIntent, useLive } from "./send";

const amount = "shrink-0 text-right tabular-nums whitespace-nowrap";

/** FR-HREP-26 – -28: one line's own dice, tray and physical dice as usual. */
function LineRoll({
  reportId,
  line,
  secret,
}: {
  reportId: string;
  line: ReportLineView;
  /** Players can't see this roll, whatever the switch says (FR-HREP-27, -28). */
  secret: boolean;
}) {
  const live = useLive();
  const connection = useSync((s) => s.connection);
  const dice = line.dice ?? "";
  const control = useRollControl({
    expressions: [dice],
    category: "other",
    label: line.kind === "income" ? `${line.label} income` : line.label,
    hiddenOnly: secret,
    onRoll: (r) => {
      connection
        .sendIntent(HOLD_INTENTS.rollIncome, {
          reportId,
          lineId: line.id,
          mode: r.mode,
          ...(r.manual?.[0] ? { manual: r.manual[0] } : {}),
          ...(r.public === undefined ? {} : { public: r.public }),
        })
        .catch(toastIntentError);
    },
  });
  return (
    <RollButton
      control={control}
      data-testid="hold-report-roll"
      data-record-id={line.id}
      aria-label={`Roll ${dice} for ${line.label}`}
      size="sm"
      variant="outline"
      className="h-6 px-2"
      disabled={!live}
    >
      Roll {dice}
    </RollButton>
  );
}

function LineRow({
  reportId,
  line,
  mayRoll,
  secret,
  onEdit,
}: {
  reportId: string;
  line: ReportLineView;
  mayRoll: boolean;
  secret: boolean;
  onEdit?(): void;
}) {
  const live = useLive();
  const gp = lineGp(line);
  return (
    <li
      className="flex items-center gap-2 border-t border-border py-1"
      data-testid="hold-report-line"
      data-record-id={line.id}
      data-value={gp ?? ""}
    >
      <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
        {line.label}
        <span className="block text-xs text-muted-foreground" data-testid="hold-report-sum">
          {lineSum(line)}
        </span>
      </div>
      {gp === null ? (
        line.landing ? (
          <span className="shrink-0 text-xs text-muted-foreground">Rolling…</span>
        ) : mayRoll ? (
          <LineRoll reportId={reportId} line={line} secret={secret || line.kind === "cost"} />
        ) : (
          <span className="shrink-0 text-xs text-muted-foreground">Not rolled yet</span>
        )
      ) : (
        <span className={amount}>
          {line.kind === "cost" && gp > 0 ? `−${thousands(gp)}` : thousands(gp)} gp
        </span>
      )}
      {onEdit && (
        <Tip content={`Edit ${line.label}`} off={!live}>
          <Button
            size="icon"
            variant="ghost"
            className="size-7 shrink-0"
            aria-label={`Edit ${line.label}`}
            data-testid="hold-report-line-edit"
            disabled={!live}
            onClick={onEdit}
          >
            <PencilIcon className="size-3.5" />
          </Button>
        </Tip>
      )}
    </li>
  );
}

function Totals({ body }: { body: ReportBodyView }) {
  const sum = reportTotals(body.lines, body.sharePercent);
  const row = (label: string, value: string, id: string, strong = false) => (
    <div className={cn("flex justify-between gap-3", strong && "font-semibold")}>
      <dt className="[overflow-wrap:anywhere]">{label}</dt>
      <dd className={amount} data-testid={`hold-report-${id}`}>
        {value}
      </dd>
    </div>
  );
  const minus = (n: number) => (n === 0 ? "0 gp" : `−${thousands(n)} gp`);
  return (
    <dl className="flex flex-col gap-0.5 border-t-2 border-border pt-1">
      {row("Income", `${thousands(sum.income)} gp`, "income")}
      {row("Costs", minus(sum.costs), "costs")}
      {body.sharePercent > 0 && row(shareLabel(body), minus(sum.share), "share")}
      {row("For the Stores", `${signedGp(sum.net)} gp`, "net", true)}
      {sum.open > 0 && (
        <p className="text-xs text-muted-foreground" data-testid="hold-report-open">
          {sum.open === 1 ? "1 line has" : `${sum.open} lines have`} no number yet and count
          {sum.open === 1 && "s"} as 0
        </p>
      )}
    </dl>
  );
}

function Lines({
  body,
  mayRoll,
  secret = false,
  onEdit,
}: {
  body: ReportBodyView;
  mayRoll: boolean;
  secret?: boolean;
  onEdit?(line: ReportLineView): void;
}) {
  return (["income", "cost"] as const).map((kind) => {
    const lines = body.lines.filter((l) => l.kind === kind);
    if (lines.length === 0) return null;
    return (
      <section key={kind} aria-label={kind === "income" ? "Income" : "Costs"}>
        <h5 className="pb-0.5 text-xs font-medium text-muted-foreground">
          {kind === "income" ? "Income" : "Costs"}
        </h5>
        <ul>
          {lines.map((l) => (
            <LineRow
              key={l.id}
              reportId={body.id}
              line={l}
              mayRoll={mayRoll}
              secret={secret}
              {...(onEdit ? { onEdit: () => onEdit(l) } : {})}
            />
          ))}
        </ul>
      </section>
    );
  });
}

/** Days, when and the share of the open report (FR-HREP-31). */
function HeadDialog({
  report,
  body,
  onClose,
}: {
  report: ReportView;
  body: ReportBodyView;
  onClose(): void;
}) {
  const live = useLive();
  const intent = useHoldIntent();
  const uid = useId();
  const [base] = useState({
    days: String(report.days),
    when: report.when,
    share: String(body.sharePercent),
  });
  const [draft, setDraft] = useState(base);
  const days = wholeNumber(draft.days);
  const share = wholeNumber(draft.share);
  const daysOk = days >= 1 && days <= REPORT_DAYS_MAX;
  const shareOk = share >= 0 && share <= SHARE_MAX;
  const set = {
    ...(draft.days === base.days ? {} : { days }),
    ...(draft.when === base.when ? {} : { when: draft.when }),
    ...(draft.share === base.share ? {} : { sharePercent: share }),
  };
  const dirty = Object.keys(set).length > 0;
  const field = (k: keyof typeof base, label: string, max: number, error?: string) => (
    <div className="flex flex-col gap-1">
      <Label htmlFor={`${uid}-${k}`} className="text-xs">
        {label}
      </Label>
      <Input
        id={`${uid}-${k}`}
        data-testid={`hold-report-form-${k}`}
        inputMode={k === "when" ? undefined : "numeric"}
        maxLength={max}
        value={draft[k]}
        onChange={(e) => setDraft((d) => ({ ...d, [k]: e.target.value }))}
      />
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-sm" data-testid="hold-report-form" {...keepTyped(dirty)}>
        <DialogTitle>Report {report.number}</DialogTitle>
        <form
          className="flex flex-col gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await intent.send(HOLD_INTENTS.editReport, { reportId: report.id, ...set }))
              onClose();
          }}
        >
          {field("days", "Days", 4, daysOk ? undefined : "A whole number, 1 to 999")}
          <p className="text-xs text-muted-foreground">
            Lines you gave their own number of days keep it.
          </p>
          {field("when", "When, such as “Days 28–58”", REPORT_WHEN_MAX)}
          {field("share", "Steward's share, in %", 3, shareOk ? undefined : "0 to 50")}
          {intent.error && (
            <p role="alert" className="text-xs text-destructive">
              {intent.error}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              data-testid="hold-report-form-save"
              disabled={!live || intent.busy || !dirty || !daysOk || !shareOk}
            >
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Text typed but not saved, by report: closing the window or changing the tab keeps it. */
const unsaved = new Map<string, { base: string; text: string }>();

type Asking = "head" | "ask" | "discard" | "approve" | "add" | { line: string } | null;

/** The DM's open report: everything can be changed until Approve. */
function OpenReport({
  parts,
  report,
  body,
}: {
  parts: HoldParts;
  report: ReportView;
  body: ReportBodyView;
}) {
  const live = useLive();
  const intent = useHoldIntent();
  const uid = useId();
  const [asking, setAsking] = useState<Asking>(null);
  const [base, setBase] = useState(() => unsaved.get(report.id)?.base ?? body.text);
  const [text, setText] = useState(() => unsaved.get(report.id)?.text ?? body.text);
  // What Approve was asked with: another total by then is refused, not quietly taken.
  const [agreed, setAgreed] = useState<ReportTotals | null>(null);
  const coin = useRecords<StoresCoinRecord>(STORES_COIN_TYPE).find(
    (r) => r.strongholdId === parts.hold.id,
  );
  const dirty = text !== base;
  // As Notes: follow what is saved elsewhere while nothing is typed here.
  useEffect(() => {
    if (!dirty) {
      setBase(body.text);
      setText(body.text);
    }
  }, [body.text, dirty]);
  useEffect(() => {
    if (dirty) unsaved.set(report.id, { base, text });
    else unsaved.delete(report.id);
  }, [report.id, dirty, base, text]);
  const sum = reportTotals(body.lines, body.sharePercent);
  const hidden = isDmOnly(parts.hold);
  const toRoll = body.lines.filter((l) => l.kind === "income" && lineGp(l) === null).length;
  const open = (a: Asking) => {
    intent.setError(null);
    setAsking(a);
  };
  const close = () => setAsking(null);
  const editing =
    typeof asking === "object" && asking !== null
      ? body.lines.find((l) => l.id === asking.line)
      : undefined;
  const blocked =
    sum.open > 0
      ? "Some lines have no number yet"
      : dirty
        ? "Save the text first"
        : "The gold moves and players can read it";
  return (
    <>
      <Lines
        body={body}
        mayRoll
        secret={hidden || report.state === "draft"}
        onEdit={(l) => open({ line: l.id })}
      />
      <div className="flex flex-wrap items-center gap-1.5">
        <Button
          size="sm"
          variant="outline"
          className="h-7"
          data-testid="hold-report-line-add"
          disabled={!live || body.lines.length >= REPORT_LINES_MAX}
          onClick={() => open("add")}
        >
          <PlusIcon className="size-3.5" /> Add line…
        </Button>
        {leftOut(parts.hold) && (
          <p className="text-xs text-muted-foreground" data-testid="hold-report-left-out">
            DM-only rooms and staff are left out
          </p>
        )}
      </div>
      <Totals body={body} />
      <div className="flex flex-col gap-1">
        <Label htmlFor={`${uid}-text`} className="text-xs">
          Text, for the players once approved
        </Label>
        <Textarea
          id={`${uid}-text`}
          data-testid="hold-report-text-edit"
          rows={5}
          maxLength={REPORT_TEXT_MAX}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground">
            {dirty && body.text !== base
              ? CHANGED_ELSEWHERE
              : `${text.length} / ${REPORT_TEXT_MAX}`}
          </span>
          <Button
            size="sm"
            variant="outline"
            className="h-7"
            data-testid="hold-report-text-save"
            disabled={!live || intent.busy || !dirty}
            onClick={async () => {
              const sent = { reportId: report.id, text };
              if (await intent.send(HOLD_INTENTS.editReport, sent)) setBase(text);
            }}
          >
            Save text
          </Button>
        </div>
      </div>
      {intent.error && asking === null && (
        <p role="alert" className="text-xs text-destructive" data-testid="hold-report-error">
          {intent.error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-1.5">
        <Tip
          content={
            hidden
              ? SHOW_HOLD_FIRST
              : toRoll === 0
                ? "No income is left to roll"
                : "Asks one player"
          }
          off={!live || hidden || toRoll === 0}
        >
          <Button
            size="sm"
            variant="outline"
            data-testid="hold-report-ask"
            disabled={!live || hidden || toRoll === 0}
            onClick={() => open("ask")}
          >
            Ask for rolls…
          </Button>
        </Tip>
        <div className="ml-auto flex items-center gap-1.5">
          <Button
            size="sm"
            variant="ghost"
            data-testid="hold-report-discard"
            disabled={!live}
            onClick={() => open("discard")}
          >
            Discard…
          </Button>
          <Tip content={blocked} off={!live || sum.open > 0 || dirty}>
            <Button
              size="sm"
              data-testid="hold-report-approve"
              disabled={!live || sum.open > 0 || dirty}
              onClick={() => {
                setAgreed(sum);
                open("approve");
              }}
            >
              Approve…
            </Button>
          </Tip>
        </div>
      </div>
      {asking === "head" && <HeadDialog report={report} body={body} onClose={close} />}
      {asking === "add" && <LineDialog reportId={report.id} line={null} onClose={close} />}
      {editing && (
        <LineDialog key={editing.id} reportId={report.id} line={editing} onClose={close} />
      )}
      {asking === "ask" && <AskDialog report={report} count={toRoll} onClose={close} />}
      <ConfirmDialog
        open={asking === "discard"}
        onOpenChange={close}
        title={`Discard report ${report.number}?`}
        summary="Its lines and its text are gone. No gold moves."
        action="Discard"
        testId="hold-report-discard"
        busy={intent.busy}
        error={intent.error}
        onConfirm={async () => {
          if (await intent.send(HOLD_INTENTS.deleteReport, { reportId: report.id })) {
            unsaved.delete(report.id);
            close();
          }
        }}
      />
      <ConfirmDialog
        open={asking === "approve"}
        onOpenChange={close}
        title={`Approve report ${report.number}?`}
        summary={approveBody({ sum: agreed ?? sum, gold: coin ? coinsOf(coin).gp : 0, hidden })}
        action="Approve"
        destructive={false}
        testId="hold-report-approve"
        busy={intent.busy}
        error={intent.error}
        onConfirm={async () => {
          const sent = { reportId: report.id, net: (agreed ?? sum).net };
          if (await intent.send(HOLD_INTENTS.approveReport, sent)) close();
        }}
      />
      <Button
        size="sm"
        variant="ghost"
        className="absolute top-1 right-1 h-7"
        data-testid="hold-report-edit"
        disabled={!live}
        onClick={() => open("head")}
      >
        <PencilIcon className="size-3.5" /> Days, share…
      </Button>
    </>
  );
}

/** An approved report, or for a player one with rolls asked for. */
function ReadReport({
  parts,
  report,
  body,
}: {
  parts: HoldParts;
  report: ReportView;
  body: ReportBodyView;
}) {
  const live = useLive();
  const intent = useHoldIntent();
  const me = useSync((s) => s.store.you?.playerId ?? null);
  const roller = useCharacters().find((c) => c.id === report.rollerId);
  const [deleting, setDeleting] = useState(false);
  const rolling = report.state === "rolling";
  const mine = rolling && me !== null && roller?.ownerPlayerId === me;
  const left = body.lines.some((l) => lineGp(l) === null);
  return (
    <>
      {rolling && (
        <p className="text-muted-foreground" data-testid="hold-report-waiting">
          {!left
            ? "Everything is rolled. The DM finishes the report."
            : mine
              ? "Roll what the stronghold earned."
              : `Waiting for ${roller ? `${roller.name}'s` : "the"} rolls`}
        </p>
      )}
      {body.text && (
        <p className="whitespace-pre-wrap [overflow-wrap:anywhere]" data-testid="hold-report-text">
          {body.text}
        </p>
      )}
      <Lines body={body} mayRoll={mine} />
      {!rolling && <Totals body={body} />}
      {parts.dm && (
        <Button
          size="sm"
          variant="ghost"
          className="self-end"
          data-testid="hold-report-delete"
          disabled={!live}
          onClick={() => {
            intent.setError(null);
            setDeleting(true);
          }}
        >
          Delete report…
        </Button>
      )}
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={`Delete report ${report.number}?`}
        summary="It is gone for the players too. Its gold stays where it is."
        action="Delete"
        testId="hold-report-delete"
        busy={intent.busy}
        error={intent.error}
        onConfirm={() => void intent.send(HOLD_INTENTS.deleteReport, { reportId: report.id })}
      />
    </>
  );
}

/** Log labels of rolls whose dice still move on this client (FR-DICE-40). */
function useHeldLabels(): ReadonlySet<string> {
  const holding = useHolding();
  const entries = useRecords<GameLogEntryView>(GAME_LOG_ENTRY_TYPE);
  return useMemo(() => {
    if (holding.size === 0) return NO_LABELS;
    return new Set(
      entries
        .filter((e) => holding.has(e.id) && Array.isArray(e.payload))
        .flatMap((e) => (e.payload as { label?: unknown }[]).map((i) => String(i.label))),
    );
  }, [holding, entries]);
}
const NO_LABELS: ReadonlySet<string> = new Set();

function ReportBody({ parts, report }: { parts: HoldParts; report: ReportView }) {
  const loaded = useLazyRecords<ReportBodyView>(STRONGHOLD_REPORT_BODY_TYPE, [report.id]);
  const stored = useKeptRows(loaded, parts.dm).find((r) => r.id === report.id);
  const held = useHeldLabels();
  const body = useMemo(() => stored && unlanded(stored, held), [stored, held]);
  // An older report hidden with its stronghold isn't sent again when that is shown: ask once.
  const { state, retry } = loaded;
  const missing = state === "ready" && !body;
  const [asked, setAsked] = useState(false);
  useEffect(() => {
    if (!missing || asked) return;
    setAsked(true);
    retry();
  }, [missing, asked, retry]);
  if (!body)
    return state === "error" || (missing && asked) ? (
      <div className="flex items-center gap-2">
        <p className="text-destructive">Couldn't load this report.</p>
        <Button size="sm" variant="outline" data-testid="hold-report-retry" onClick={retry}>
          Retry
        </Button>
      </div>
    ) : (
      <Skeleton className="h-16 w-full" />
    );
  return parts.dm && report.state !== "approved" ? (
    <OpenReport parts={parts} report={report} body={body} />
  ) : (
    <ReadReport parts={parts} report={report} body={body} />
  );
}

const netOf = (r: ReportView) =>
  r.income === null ? null : r.income - (r.costs ?? 0) - (r.share ?? 0);

function ReportCard({
  parts,
  report,
  expanded,
  onToggle,
}: {
  parts: HoldParts;
  report: ReportView;
  expanded: boolean;
  /** Absent = always open. */
  onToggle?(): void;
}) {
  const net = netOf(report);
  const Chevron = expanded ? ChevronDownIcon : ChevronRightIcon;
  const title = (
    <span className="min-w-0 [overflow-wrap:anywhere]" data-testid="hold-report-title">
      {reportTitle(report)}
    </span>
  );
  return (
    <article
      className="relative flex flex-col gap-2 rounded-md border px-2 py-1.5"
      data-testid="hold-report"
      data-record-id={report.id}
      data-value={report.state}
    >
      <h4 className={cn("font-semibold", !onToggle && parts.dm && "pr-28")}>
        {onToggle ? (
          <button
            type="button"
            className="flex w-full items-center gap-1.5 text-left"
            aria-expanded={expanded}
            data-testid="hold-report-toggle"
            onClick={onToggle}
          >
            <Chevron className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            {title}
            {net !== null && <span className={cn(amount, "ml-auto")}>{signedGp(net)} gp</span>}
          </button>
        ) : (
          <span className="flex flex-wrap items-center gap-1.5">
            {title}
            <Badge variant="outline" data-testid="hold-report-state">
              {REPORT_STATE_LABELS[report.state]}
            </Badge>
          </span>
        )}
      </h4>
      {expanded && <ReportBody parts={parts} report={report} />}
    </article>
  );
}

function MakeDialog({ parts, onClose }: { parts: HoldParts; onClose(): void }) {
  const live = useLive();
  const intent = useHoldIntent();
  const uid = useId();
  const [days, setDays] = useState(String(REPORT_DAYS_DEFAULT));
  const [when, setWhen] = useState("");
  const n = wholeNumber(days);
  const ok = n >= 1 && n <= REPORT_DAYS_MAX;
  const dirty = when !== "" || days !== String(REPORT_DAYS_DEFAULT);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-sm" data-testid="hold-report-make-form" {...keepTyped(dirty)}>
        <DialogTitle>Make report</DialogTitle>
        <form
          className="flex flex-col gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            const sent = { strongholdId: parts.hold.id, days: n, when };
            if (await intent.send(HOLD_INTENTS.makeReport, sent)) onClose();
          }}
        >
          <Label htmlFor={`${uid}-days`} className="text-xs">
            For how many days
          </Label>
          <Input
            id={`${uid}-days`}
            data-testid="hold-report-make-days"
            inputMode="numeric"
            maxLength={4}
            value={days}
            onChange={(e) => setDays(e.target.value)}
          />
          {!ok && <p className="text-xs text-destructive">A whole number, 1 to 999</p>}
          <Label htmlFor={`${uid}-when`} className="text-xs">
            When, such as “Days 28–58” (optional)
          </Label>
          <Input
            id={`${uid}-when`}
            data-testid="hold-report-make-when"
            maxLength={REPORT_WHEN_MAX}
            value={when}
            onChange={(e) => setWhen(e.target.value)}
          />
          <p className="text-xs text-muted-foreground">
            Only you see the draft. No gold moves until you approve it.
          </p>
          {intent.error && (
            <p role="alert" className="text-xs text-destructive">
              {intent.error}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              data-testid="hold-report-make-save"
              disabled={!live || intent.busy || !ok}
            >
              Make draft
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function DmBar({ parts, open }: { parts: HoldParts; open: boolean }) {
  const live = useLive();
  const plans = useLazyRecords<StrongholdPlanRecord>(STRONGHOLD_PLAN_TYPE);
  const plan = plans.rows.find((p) => p.id === parts.hold.id);
  const [dialog, setDialog] = useState<"make" | "plan" | null>(null);
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {!open && (
        <Button
          size="sm"
          data-testid="hold-report-make"
          disabled={!live}
          onClick={() => setDialog("make")}
        >
          <PlusIcon className="size-4" /> Make report…
        </Button>
      )}
      <Button
        size="sm"
        variant="outline"
        data-testid="hold-plan-open"
        disabled={!live || plans.state !== "ready"}
        onClick={() => setDialog("plan")}
      >
        <SlidersHorizontalIcon className="size-4" /> Report settings…
      </Button>
      {dialog === "make" && <MakeDialog parts={parts} onClose={() => setDialog(null)} />}
      {dialog === "plan" && (
        <PlanDialog parts={parts} plan={plan ?? NO_PLAN} onClose={() => setDialog(null)} />
      )}
    </div>
  );
}

export function Reports({ parts }: { parts: HoldParts }) {
  const loaded = useLazyRecords<ReportView>(STRONGHOLD_REPORT_TYPE);
  const reports = useKeptRows(loaded, parts.dm)
    .filter((r) => r.strongholdId === parts.hold.id)
    .sort((a, b) => b.number - a.number);
  const open = reports.find((r) => r.state !== "approved");
  const done = reports.filter((r) => r.state === "approved");
  // Until a choice is made the newest is open, unless there is one to work on.
  const [chosen, setChosen] = useState<string | null | undefined>(undefined);
  const shown = chosen === undefined ? (open ? null : done[0]?.id) : chosen;
  if (!parts.dm && loaded.state !== "error" && reports.length === 0) return null;
  return (
    <section className="flex flex-col gap-2" data-testid="hold-reports">
      {parts.dm && <DmBar parts={parts} open={open !== undefined} />}
      {loaded.state === "error" && (
        <div className="flex items-center gap-2">
          <p className="text-destructive">Couldn't load the reports.</p>
          <Button
            size="sm"
            variant="outline"
            data-testid="hold-reports-retry"
            onClick={loaded.retry}
          >
            Retry
          </Button>
        </div>
      )}
      {loaded.state === "loading" && reports.length === 0 && <Skeleton className="h-8 w-full" />}
      {loaded.state === "ready" && reports.length === 0 && (
        <p className="text-muted-foreground" data-testid="hold-reports-empty">
          No reports yet
        </p>
      )}
      {open && <ReportCard key={open.id} parts={parts} report={open} expanded />}
      {done.map((r) => (
        <ReportCard
          key={r.id}
          parts={parts}
          report={r}
          expanded={shown === r.id}
          onToggle={() => setChosen(shown === r.id ? null : r.id)}
        />
      ))}
    </section>
  );
}
