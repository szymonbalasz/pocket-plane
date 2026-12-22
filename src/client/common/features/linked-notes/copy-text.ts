// Copy my text (FR-NOTES-20, -21, FR-TLINE-09): a tab's own text to the clipboard, said in a toast.
import { toast } from "sonner";

export function copyMyText(text: string): void {
  void navigator.clipboard
    ?.writeText(text)
    .then(() => toast.success("Copied your text"))
    .catch(() => toast.error("Couldn't copy"));
}
