// FR-CAMP-55 Reference folder in Settings (FR-SET-09): static renders of the section over list rows
// (none / found / missing), its test IDs, and the status rule. Typing and Save run against the
// server in reference.test.ts (REST) and by hand in the walkthrough.
import { describe, expect, test } from "bun:test";
import type { CampaignListItem } from "@shared/campaign-management/reference";
import { renderToStaticMarkup } from "react-dom/server";
import {
  ReferenceFolderRow,
  referenceFolderSection,
  referenceRow,
  referenceState,
} from "./ReferenceFolderSection";

const base: CampaignListItem = { id: "c1", name: "Fixture Campaign", active: true };
const render = (item: CampaignListItem | undefined) =>
  renderToStaticMarkup(<ReferenceFolderRow item={item} onSave={() => Promise.resolve()} />);
const tag = (html: string, id: string) =>
  html.match(new RegExp(`<[a-z]+[^>]*data-testid="${id}"[^>]*>`))?.[0] ?? "";

describe("FR-CAMP-55 reference folder section", () => {
  test("SET §11 a half-typed path is never saved to the other campaign: each campaign has its own row, so a switch drops the draft even when both have the same folder (or none)", () => {
    const save = () => Promise.resolve();
    const key = (item: CampaignListItem | undefined) => referenceRow(item, save).key;
    const other: CampaignListItem = { ...base, id: "c2", name: "Second" };
    // React keeps a row's typed text for as long as its key stays the same.
    expect(key(base)).not.toBe(key(other));
    expect(key({ ...base, referenceDir: "/q" })).not.toBe(key({ ...other, referenceDir: "/q" }));
    // The same campaign's row stays through a save or a reload of the list.
    expect(key(base)).toBe(key({ ...base, referenceDir: "/q", referenceFound: true }));
  });

  test("FR-CAMP-55 reference folder section: none → empty field, no Clear; found / missing → the path, Clear, status; no campaign → disabled", () => {
    expect(referenceState(undefined)).toBe("none");
    expect(referenceState(base)).toBe("none");
    expect(referenceState({ ...base, referenceDir: "D:\\q", referenceFound: true })).toBe("found");
    expect(referenceState({ ...base, referenceDir: "D:\\q", referenceFound: false })).toBe(
      "missing",
    );

    const none = render(base);
    expect(none).toContain('data-testid="camp-reference"');
    // FR-SET-09: the heading, the text and the rule above are the Campaign tab's.
    expect(none).not.toContain("<h3");
    expect(referenceFolderSection).toMatchObject({
      id: "camp.reference",
      title: "Reference folder",
      order: 70,
    });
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
