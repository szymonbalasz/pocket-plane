// Joining texts under a heading (FR-SESS-11, -17): two recaps, two DM notes, an old title kept.
const HEADING = "## ";

/**
 * What goes at the end of `text` to add `added` below a heading with the session's `name`. Nothing
 * to add → "".
 */
export function addition(text: string, name: string, added: string): string {
  if (added.trim() === "") return "";
  const gap = text === "" || text.endsWith("\n\n") ? "" : text.endsWith("\n") ? "\n" : "\n\n";
  return `${gap}${HEADING}${name}\n\n${added}`;
}

/** `title` as a heading above `text`: what goes at its start. */
export const headingAbove = (title: string, text: string): string =>
  text === "" ? `${HEADING}${title}` : `${HEADING}${title}\n\n`;
