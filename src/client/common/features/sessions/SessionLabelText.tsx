// FR-SESS-20: a session's name as Loot's headings, Inventory's and Stores' rows and the Game log show
// it: a link to its row in the Sessions tab. "Earlier" is plain text.
import type { ReactNode } from "react";
import { Tooltip } from "../../components/ui/overlays";
import type { SessionLabel } from "./labels";
import { useOpenSession } from "./open";

const LINK_CLASS =
  "text-left [overflow-wrap:anywhere] underline decoration-dotted underline-offset-2 hover:text-foreground";

/** `tip`: the tooltip, by default the session's date; null = none (the date is shown beside it). */
export function SessionLabelText({ label, tip }: { label: SessionLabel; tip?: ReactNode }) {
  const content = tip === undefined ? label.date : tip;
  const shown =
    label.sessionId === null ? (
      <span>{label.text}</span>
    ) : (
      <SessionLink sessionId={label.sessionId} text={label.text} />
    );
  return content === null ? shown : <Tooltip content={content}>{shown}</Tooltip>;
}

function SessionLink({
  sessionId,
  text,
  ...props
}: { sessionId: string; text: string } & React.ComponentProps<"button">) {
  const openSession = useOpenSession();
  return (
    <button
      {...props}
      type="button"
      data-testid="tline-label"
      data-record-id={sessionId}
      className={LINK_CLASS}
      onClick={(e) => {
        props.onClick?.(e);
        openSession(sessionId);
      }}
    >
      {text}
    </button>
  );
}
