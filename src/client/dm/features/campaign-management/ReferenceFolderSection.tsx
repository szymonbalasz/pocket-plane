// Settings → Campaign, "Reference folder" (FR-CAMP-55, FR-SET-09): one path field, Save / Clear, and whether the
// server sees the folder. REST (`PUT /api/campaigns/:id/reference-dir`), not WS: the path is on no
// sync record, so it never reaches a player. Typed or pasted: a browser can't hand over a real
// folder path. DM only.
import {
  type CampaignListItem,
  ReferenceDir,
  type SetReferenceDirBody,
} from "@shared/campaign-management/reference";
import { ApiError } from "@ui/api";
import { Button } from "@ui/components/ui/button";
import { Input } from "@ui/components/ui/primitives";
import { loadChunk } from "@ui/lib/lazy-chunk";
import { useSync } from "@ui/sync/store";
import { useEffect, useState } from "react";
import { defineCampaignSection } from "../settings/types";

export type ReferenceState = "none" | "found" | "missing";

/** FR-CAMP-55: the status line's state from a list row. */
export const referenceState = (item: CampaignListItem | undefined): ReferenceState =>
  item?.referenceDir === undefined ? "none" : item.referenceFound ? "found" : "missing";

const STATUS: Record<ReferenceState, string> = {
  none: "No folder set.",
  found: "Found on the server's computer.",
  missing: "Not found on the server's computer. Saved anyway; agents will skip it.",
};

interface RowProps {
  item: CampaignListItem | undefined;
  onSave(dir: string | null): Promise<void>;
}

/** The controls over a list row; `onSave(null)` clears. Exported for static renders. */
export function ReferenceFolderRow({ item, onSave }: RowProps) {
  const saved = item?.referenceDir ?? "";
  const [draft, setDraft] = useState(saved);
  const [wasSaved, setWasSaved] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (saved !== wasSaved) {
    setWasSaved(saved);
    setDraft(saved);
  }
  const state = referenceState(item);
  const disabled = busy || !item;

  async function save(dir: string | null) {
    setError(null);
    let value = dir;
    if (value !== null) {
      const parsed = ReferenceDir.safeParse(value);
      if (!parsed.success) {
        setError(parsed.error.issues[0]?.message ?? "Invalid folder");
        return;
      }
      value = parsed.data;
    }
    setBusy(true);
    try {
      await onSave(value);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div data-testid="camp-reference" className="flex flex-col gap-2">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void save(draft);
        }}
      >
        <Input
          data-testid="camp-reference-input"
          aria-label="Reference folder path"
          placeholder="D:\Campaigns\My campaign"
          value={draft}
          disabled={disabled}
          aria-invalid={error !== null}
          onChange={(e) => setDraft(e.target.value)}
          className="h-8 text-sm"
        />
        <Button
          type="submit"
          size="sm"
          className="h-8"
          data-testid="camp-reference-save"
          disabled={disabled || draft.trim() === saved}
        >
          Save
        </Button>
        {saved !== "" && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-8"
            data-testid="camp-reference-clear"
            disabled={disabled}
            onClick={() => void save(null)}
          >
            Clear
          </Button>
        )}
      </form>
      <p
        data-testid="camp-reference-status"
        data-state={state}
        className={state === "missing" ? "text-xs text-warning" : "text-xs text-muted-foreground"}
      >
        {STATUS[state]}
      </p>
      {error && (
        <p data-testid="camp-reference-error" role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

/**
 * The row of one campaign, keyed by it: a campaign switch drops a half-typed path, which must never
 * be saved to the other campaign (SET §11).
 */
export const referenceRow = (item: CampaignListItem | undefined, onSave: RowProps["onSave"]) => (
  <ReferenceFolderRow key={item?.id ?? "none"} item={item} onSave={onSave} />
);

type Session = typeof import("./session");

/**
 * FR-CAMP-55: the shown campaign's row from the DM session (by the synced campaign: the list may
 * still mark the one before a switch as active); Save replaces it in the list.
 */
function Connected({ session }: { session: Session }) {
  const { api, dmCall, useDmSession } = session;
  const campaignId = useSync((s) => s.store.you?.campaignId);
  const item = useDmSession((s) => s.campaigns?.find((c) => c.id === campaignId));
  // The list loads once per page: re-read it on open so Found / Not found is current.
  useEffect(() => {
    void useDmSession
      .getState()
      .loadCampaigns()
      .catch(() => {});
  }, [useDmSession]);
  return referenceRow(item, async (dir) => {
    if (!item) return;
    const body: SetReferenceDirBody = { dir };
    const r = await dmCall<{ campaign: CampaignListItem }>(
      api.api.campaigns[":id"]["reference-dir"].$put({ param: { id: item.id }, json: body }),
    );
    if (!r) return;
    useDmSession.setState((s) => ({
      campaigns: s.campaigns?.map((c) => (c.id === r.campaign.id ? r.campaign : c)) ?? null,
    }));
  });
}

/**
 * The section's body. The DM session module loads on open, as in `AlertSoundsSection`: it
 * builds the REST client from `window` when it loads, which static renders don't have.
 */
export function ReferenceFolderSection() {
  const [session, setSession] = useState<Session | null>(null);
  useEffect(() => {
    let on = true;
    void loadChunk(() => import("./session"), { notice: true }).then((m) => {
      if (on) setSession(m);
    });
    return () => {
      on = false;
    };
  }, []);
  return session ? (
    <Connected session={session} />
  ) : (
    <ReferenceFolderRow item={undefined} onSave={() => Promise.resolve()} />
  );
}

export const referenceFolderSection = defineCampaignSection({
  id: "camp.reference",
  title: "Reference folder",
  order: 70,
  line: "A folder on the game's computer with this campaign's notes. Your assistant reads it; players never see it.",
  keywords: ["path", "agents", "assistant", "notes folder"],
  Component: ReferenceFolderSection,
});
