// What a tab shows that can't say anything true before the details are loaded.
import { Button } from "../../components/ui/button";
import { Skeleton } from "../../components/ui/primitives";
import type { HoldDetails } from "./detail-logic";

export function DetailsPending({ details }: { details: HoldDetails }) {
  if (details.state === "error")
    return (
      <div className="flex flex-col items-start gap-2 text-sm">
        <p className="text-destructive">Couldn't load this.</p>
        <Button
          size="sm"
          variant="outline"
          data-testid="hold-details-retry"
          onClick={details.retry}
        >
          Retry
        </Button>
      </div>
    );
  return (
    <div className="flex flex-col gap-2" data-testid="hold-details-loading">
      <Skeleton className="h-6 w-full" />
      <Skeleton className="h-16 w-full" />
    </div>
  );
}
