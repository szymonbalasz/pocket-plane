// A line that ends in a fight's label, with its session's date in the tooltip (FR-SESS-20). The server
// writes the label ("Fight 2 · Session 37"); a session's name is the only one in its campaign, so the
// page finds the date in the `session` records it already has.
import type { SessionView } from "@shared/sessions/schemas";
import { sessionLabel } from "@shared/stats/session-ref";
import type { ReactNode } from "react";
import { Tooltip } from "../../components/ui/overlays";
import { useSessions } from "../sessions/store";

/** "Session 37 · 20 Oct" of a text that ends in a fight's label; undefined = it names no session. */
export function fightTip(
  text: string,
  sessions: readonly Pick<SessionView, "name" | "date">[],
  thisYear: number,
): string | undefined {
  // A name can end in another one ("The mill" and "Back · The mill"): the longest is meant.
  const hit = sessions
    .filter((s) => text.endsWith(` · ${s.name}`))
    .reduce<(typeof sessions)[number] | null>(
      (a, b) => (a && a.name.length >= b.name.length ? a : b),
      null,
    );
  return hit ? sessionLabel(hit, thisYear) : undefined;
}

export function FightText({
  text,
  children,
  ...props
}: {
  text: string;
  className?: string;
  "data-testid"?: string;
  /** After the text, outside its tooltip's words. */
  children?: ReactNode;
}) {
  const { sessions } = useSessions();
  const tip = fightTip(text, sessions, new Date().getFullYear());
  const line = (
    <span {...props}>
      {text}
      {children}
    </span>
  );
  return tip ? <Tooltip content={tip}>{line}</Tooltip> : line;
}
