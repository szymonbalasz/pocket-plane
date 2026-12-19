// FR-DICEX-77: a roll request's results, as two icon buttons side by side. The eye: public ↔
// hidden (from blind → public). Blind: on → only the DM sees the answer, not even its roller;
// off → hidden. Shared by the Requests window composer and a note's trap form (FR-TRAP-15).
import type { RequestResults } from "@shared/dice-extras/requests";
import { EyeClosedIcon, EyeIcon, EyeOffIcon } from "lucide-react";
import { Button } from "../../components/ui/button";
import { Tip } from "../../components/ui/tip";
import { cn } from "../../lib/utils";

export const RESULTS_TIPS: Record<RequestResults, string> = {
  public: "Everyone sees the results",
  hidden: "Only you and the PC's player see the results",
  blind: "Blind: only you see the results, not even the player who rolls",
};

/** The eye's next value: public ↔ hidden; blind → public. */
export const nextEye = (r: RequestResults): RequestResults =>
  r === "public" ? "hidden" : "public";

/** The blind button's next value: on → blind; off → hidden. */
export const nextBlind = (r: RequestResults): RequestResults =>
  r === "blind" ? "hidden" : "blind";

export function ResultsButtons({
  value,
  onChange,
  testId,
  disabled = false,
}: {
  value: RequestResults;
  onChange: (r: RequestResults) => void;
  /** Test-ID stem: `<testId>` = the eye, `<testId>-blind` = the blind button. */
  testId: string;
  disabled?: boolean;
}) {
  return (
    <>
      <Tip content={value === "blind" ? RESULTS_TIPS.hidden : RESULTS_TIPS[value]} off={disabled}>
        <Button
          type="button"
          data-testid={testId}
          data-state={value}
          aria-label={value === "public" ? "Results public" : "Results hidden"}
          size="icon"
          variant="ghost"
          disabled={disabled}
          className={cn("size-7", value !== "public" && "text-visibility-hidden")}
          onClick={() => onChange(nextEye(value))}
        >
          {value === "public" ? <EyeIcon className="size-4" /> : <EyeOffIcon className="size-4" />}
        </Button>
      </Tip>
      <Tip content={RESULTS_TIPS.blind} off={disabled}>
        <Button
          type="button"
          data-testid={`${testId}-blind`}
          data-state={value === "blind" ? "on" : "off"}
          aria-label="Blind roll"
          aria-pressed={value === "blind"}
          size="icon"
          variant={value === "blind" ? "secondary" : "ghost"}
          disabled={disabled}
          className={cn("size-7", value !== "blind" && "text-muted-foreground")}
          onClick={() => onChange(nextBlind(value))}
        >
          <EyeClosedIcon className="size-4" />
        </Button>
      </Tip>
    </>
  );
}
