// FR-CAMP-55 Reference folder in Campaign options: static renders of the section over list rows
// (none / found / missing), its test IDs, and the status rule. Typing and Save run against the
// server in reference.test.ts (REST) and by hand in the walkthrough.
import { describe, expect, test } from "bun:test";
import type { CampaignListItem } from "@shared/campaign-management/reference";
import { renderToStaticMarkup } from "react-dom/server";
import { ReferenceFolderRow, referenceState } from "./ReferenceFolderSection";

const base: CampaignListItem = { id: "c1", name: "Fixture Campaign", active: true };
const render = (item: CampaignListItem | undefined) =>
  renderToStaticMarkup(<ReferenceFolderRow item={item} onSave={() => Promise.resolve()} />);
const tag = (html: string, id: string) =>
  html.match(new RegExp(`<[a-z]+[^>]*data-testid="${id}"[^>]*>`))?.[0] ?? "";

describe("FR-CAMP-55 reference folder section", () => {
  test("FR-CAMP-55 reference folder section: none → empty field, no Clear; found / missing → the path, Clear, status; no campaign → disabled", () => {
    expect(referenceState(undefined)).toBe("none");
    expect(referenceState(base)).toBe("none");
    expect(referenceState({ ...base, referenceDir: "D:\\q", referenceFound: true })).toBe("found");
    expect(referenceState({ ...base, referenceDir: "D:\\q", referenceFound: false })).toBe(
      "missing",
    );

    const none = render(base);
    expect(none).toContain('data-testid="camp-reference"');
    expect(none).toContain("Reference folder");
    expect(tag(none, "camp-reference-input")).toContain('value=""');
    expect(tag(none, "camp-reference-save")).toContain('disabled=""');
    expect(none).not.toContain('data-testid="camp-reference-clear"');
    expect(tag(none, "camp-reference-status")).toContain('data-state="none"');

    const found = render({ ...base, referenceDir: "D:\\Campaigns\\Quests", referenceFound: true });
    expect(tag(found, "camp-reference-input")).toContain('value="D:\\Campaigns\\Quests"');
    expect(found).toContain('data-testid="camp-reference-clear"');
    expect(tag(found, "camp-reference-status")).toContain('data-state="found"');

    const missing = render({ ...base, referenceDir: "/srv/q", referenceFound: false });
    expect(tag(missing, "camp-reference-status")).toContain('data-state="missing"');
    expect(missing).toContain("Not found");

    const noCampaign = render(undefined);
    expect(tag(noCampaign, "camp-reference-input")).toContain('disabled=""');
  });
});
