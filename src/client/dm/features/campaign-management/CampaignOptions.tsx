// Campaign options: the Players window's "Options" Button opens a Dialog with the optional features
// (FR-CAMP-42), the alert sounds (FR-CAMP-49) and the reference folder (FR-CAMP-55). DM only.
import { Button } from "@ui/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@ui/components/ui/overlays";
import { Settings2Icon } from "lucide-react";
import { useState } from "react";
import { AlertSoundsSection } from "./AlertSoundsSection";
import { FeatureRows } from "./OptionalFeatures";
import { ReferenceFolderSection } from "./ReferenceFolderSection";
import { useCampaign } from "./use-campaign";

/** FR-CAMP-42: the "Options" Button and its Dialog. */
export function CampaignOptions() {
  const campaign = useCampaign();
  const name = campaign?.name ?? "";
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          size="sm"
          variant="ghost"
          className="h-4 gap-1 px-1 text-xs"
          data-testid="camp-options-open"
        >
          <Settings2Icon className="size-3" /> Options
        </Button>
      </DialogTrigger>
      <DialogContent
        data-testid="camp-options"
        className="max-h-[calc(100vh-2rem)] overflow-y-auto sm:max-w-md"
      >
        <DialogHeader>
          <DialogTitle>Campaign options — {name}</DialogTitle>
          <DialogDescription>Optional features for this campaign only</DialogDescription>
        </DialogHeader>
        <FeatureRows />
        <AlertSoundsSection picks={campaign?.alertSounds} />
        <ReferenceFolderSection />
      </DialogContent>
    </Dialog>
  );
}
