// What the DM shows opens by itself on a player's screen: What's new (FR-UPD-17), a shared recap
// (FR-RECAP-21), awards and the fight summary (FR-STATS-53, -34), a shown handout or Compendium entry (FR-PARTY-36, FR-CMP-80). Never while this
// person is typing: the window would take the focus or put the one they type in away, and the rest
// of the sentence would press shortcuts. It then waits behind its Toast's Open. A feature whose
// window the DM opens for others goes through `openShown`.
import { isTypingTarget } from "./keys";

/** Focus is in a text field or an editor, anywhere on the page. */
export const isTypingNow = (): boolean =>
  typeof document !== "undefined" && isTypingTarget(document.activeElement);

/** Runs `open` unless this person is typing; false = it waits for its Toast or notification. */
export function openShown(open: () => void, typing: () => boolean = isTypingNow): boolean {
  if (typing()) return false;
  open();
  return true;
}
