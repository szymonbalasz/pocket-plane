// FR-TLINE-19: a session's label as Loot's headings and Inventory's and Stores' rows show it. A day
// is a link: a click opens Party Manager on Sessions at that day. "Since last session", "Before the
// first session" and "Earlier" are plain text.
import type { ReactElement, ReactNode } from "react";
import { Tooltip } from "../../components/ui/overlays";
import type { SessionLabel } from "./labels";
import { useOpenSession } from "./open";

const LINK_CLASS =
  "text-left [overflow-wrap:anywhere] underline decoration-dotted underline-offset-2 hover:text-foreground";

function DayLink({ day, text, tip }: { day: string; text: string; tip?: ReactNode }) {
  const openSession = useOpenSession();
  return withTip(
    tip,
    <button
      type="button"
      data-testid="tline-label"
      data-day={day}
      className={LINK_CLASS}
      onClick={() => openSession(day)}
    >
      {text}
    </button>,
  );
}

const withTip = (tip: ReactNode, trigger: ReactElement) =>
  tip === undefined ? trigger : <Tooltip content={tip}>{trigger}</Tooltip>;

export function SessionLabelText({ label, tip }: { label: SessionLabel; tip?: ReactNode }) {
  if (label.day === null) return withTip(tip, <span>{label.text}</span>);
  return <DayLink day={label.day} text={label.text} tip={tip} />;
}
