// Settings → Campaign (FR-SET-06, -07): every campaign-wide option, one section each from
// `campaign-sections.ts`, stacked in `order` with the headings and rules of Preferences. Each
// section draws its controls; the tab draws the heading and the line saying what it does.
import { shownSections } from "@ui/features/play-shell/PreferencesWindow";
import { reportClientError } from "@ui/lib/client-errors";
import { useSync } from "@ui/sync/store";
import { Component, type ReactNode } from "react";
import { type CampaignSection, sectionHeadingId } from "./types";

/** SET §11: a section that throws is left out, with a console warning and a report (protocol §216). */
class SectionBoundary extends Component<{ id: string; children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch(error: Error) {
    console.warn(`campaign section ${this.props.id} failed`, error);
    reportClientError(error, `settings section ${this.props.id}`);
  }
  override render() {
    return this.state.failed ? null : this.props.children;
  }
}

export function CampaignTab({ sections }: { sections: readonly CampaignSection[] }) {
  const store = useSync((s) => s.store);
  return (
    <div className="flex flex-col">
      {shownSections(sections, store).map(({ id, title, line, inline, Component: Body }, i) => (
        <SectionBoundary key={id} id={id}>
          <section
            data-testid="set-section"
            data-record-id={id}
            aria-label={title}
            className={i > 0 ? "mt-3 flex flex-col gap-2 border-t pt-3" : "flex flex-col gap-2"}
          >
            <div className={inline ? "flex items-center justify-between gap-3" : "contents"}>
              <h3 id={sectionHeadingId(id)} className="text-xs font-medium text-muted-foreground">
                {title}
              </h3>
              <Body />
            </div>
            {line && (
              <p data-testid="set-section-line" className="text-xs text-muted-foreground">
                {typeof line === "function" ? line(store) : line}
              </p>
            )}
          </section>
        </SectionBoundary>
      ))}
    </div>
  );
}
