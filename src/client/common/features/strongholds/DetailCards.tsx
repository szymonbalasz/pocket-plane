// The room card and the staff card (FR-HREP-01, -02): opened by a click on the name, inside the
// window's tab, with Back. Everything here came through the viewer's own redaction; the creature
// button is the DM's (the ID never reaches a player).
import { ENTITY_TYPE, type EntityRecord } from "@shared/entities/schemas";
import type { FacilityDetailView, StaffDetailView } from "@shared/strongholds/details";
import { ArrowLeftIcon, PencilIcon, ScrollTextIcon } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Button } from "../../components/ui/button";
import { Tip } from "../../components/ui/tip";
import { useRecords } from "../../sync/store";
import { AssetImg } from "../assets-pipeline/AssetImg";
import { openSheetFor } from "../character-sheet/selection";
import { CHAR_SHEET_KIND } from "../character-sheet/window";
import { useOpenWindow } from "../play-shell/ShellContext";
import { useLive } from "./send";

function CardFrame({
  id,
  back,
  onBack,
  onEdit,
  actions,
  children,
}: {
  id: string;
  back: string;
  onBack(): void;
  onEdit?(): void;
  /** Beside Edit. */
  actions?: ReactNode;
  children: ReactNode;
}) {
  const live = useLive();
  return (
    <article className="flex flex-col gap-2" data-testid="hold-card" data-record-id={id}>
      <div className="flex items-center gap-1.5">
        <Button
          size="sm"
          variant="ghost"
          className="h-7 px-2"
          data-testid="hold-card-back"
          // The name that opened the card is gone: focus lands here, and Back returns to the list.
          autoFocus
          onClick={onBack}
        >
          <ArrowLeftIcon className="size-3.5" /> {back}
        </Button>
        <span className="ml-auto" />
        {actions}
        {onEdit && (
          <Button
            size="sm"
            variant="outline"
            className="h-7 px-2"
            data-testid="hold-card-edit"
            disabled={!live}
            onClick={onEdit}
          >
            <PencilIcon className="size-3.5" /> Edit
          </Button>
        )}
      </div>
      {children}
    </article>
  );
}

function Section({ title, text, testId }: { title?: string; text: string; testId: string }) {
  if (text === "") return null;
  return (
    <section>
      {title && <h5 className="text-xs font-semibold text-muted-foreground">{title}</h5>}
      <p className="text-sm [overflow-wrap:anywhere] whitespace-pre-wrap" data-testid={testId}>
        {text}
      </p>
    </section>
  );
}

/** The whole picture (DM, 2026-12-23); a click folds it to a band, so the text comes into sight. */
function CardImage({ id, name }: { id: string; name: string }) {
  const [whole, setWhole] = useState(true);
  const label = whole ? "Show less of the picture" : "Show the whole picture";
  return (
    <Tip content={label}>
      <button
        type="button"
        data-testid="hold-card-image"
        data-record-id={id}
        data-zoom={whole ? "whole" : "band"}
        aria-label={label}
        className="block w-full shrink-0 overflow-hidden rounded-md"
        onClick={() => setWhole((w) => !w)}
      >
        <AssetImg
          id={id}
          file="display"
          alt={name}
          className={whole ? "h-auto min-h-24 w-full" : "h-44 w-full object-cover"}
        />
      </button>
    </Tip>
  );
}

export function RoomCard({
  id,
  name,
  badge,
  lines,
  effect,
  detail,
  onBack,
  onEdit,
  actions,
}: {
  id: string;
  name: string;
  badge: ReactNode;
  /** The figures, income, bonus and staff lines that apply. */
  lines: readonly string[];
  effect: string;
  detail: FacilityDetailView;
  onBack(): void;
  onEdit?(): void;
  actions?: ReactNode;
}) {
  return (
    <CardFrame id={id} back="All rooms" onBack={onBack} onEdit={onEdit} actions={actions}>
      <div className="flex flex-wrap items-center gap-1.5">
        <h4 className="font-semibold [overflow-wrap:anywhere]" data-testid="hold-card-name">
          {name}
        </h4>
        {badge}
      </div>
      {detail.imageAssetId !== null && (
        <CardImage key={detail.imageAssetId} id={detail.imageAssetId} name={name} />
      )}
      <Section text={detail.description} testId="hold-card-description" />
      {lines.length > 0 && (
        <ul className="text-xs text-muted-foreground" data-testid="hold-card-lines">
          {lines.map((l) => (
            <li key={l} className="[overflow-wrap:anywhere]">
              {l}
            </li>
          ))}
        </ul>
      )}
      <Section title="In short" text={effect} testId="hold-card-effect" />
      <Section title="Rules" text={detail.rules} testId="hold-card-rules" />
      <Section title="Requirements" text={detail.requirements} testId="hold-card-requirements" />
      <Section title="Staffing" text={detail.staffing} testId="hold-card-staffing" />
    </CardFrame>
  );
}

export function StaffCard({
  id,
  name,
  lines,
  detail,
  onBack,
  onEdit,
}: {
  id: string;
  name: string;
  lines: readonly string[];
  detail: StaffDetailView;
  onBack(): void;
  onEdit?(): void;
}) {
  const creatureId = "creatureId" in detail ? detail.creatureId : null;
  const creature = useRecords<EntityRecord>(ENTITY_TYPE).find((e) => e.id === creatureId);
  const open = useOpenWindow();
  return (
    <CardFrame id={id} back="All staff" onBack={onBack} onEdit={onEdit}>
      <h4 className="font-semibold [overflow-wrap:anywhere]" data-testid="hold-card-name">
        {name}
      </h4>
      {lines.length > 0 && (
        <p className="text-xs [overflow-wrap:anywhere] text-muted-foreground">
          {lines.join(" · ")}
        </p>
      )}
      <Section text={detail.about} testId="hold-card-about" />
      {creature && (
        <Button
          size="sm"
          variant="outline"
          className="h-7 self-start px-2"
          data-testid="hold-card-creature"
          data-record-id={creature.id}
          onClick={() => {
            openSheetFor(creature.id, "monster");
            open(CHAR_SHEET_KIND, undefined, { by: "user" });
          }}
        >
          <ScrollTextIcon className="size-3.5" /> {creature.name} (DM only)
        </Button>
      )}
    </CardFrame>
  );
}
