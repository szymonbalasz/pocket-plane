// What never reaches a log (#489): player link tokens, asset ids (both are capabilities: whoever
// has one is in), auth headers, and the secrets the caller names. Pure; used by the client before
// it reports, by the server before it logs and by `bun run play` before it writes its log file.

export const HIDDEN = "[hidden]";

/** `/p/<token>` (player page) and `/join/<token>` (REST), any token, encoded or cut short too. */
const LINK_PATH = /(\/|%2F)(p|join)(\/|%2F)[^\s/?#"'`<>)\]},;:]+/gi;
const AUTH = /\b(Bearer|Player)\s+[^\s"'`,;)\]}]{12,}/g;
/**
 * A bare link token or asset id: 22 base64url characters. One with no capital and no digit is a
 * word (`character-sheet-routes`), not a token: a random one is like that once in 10^8. Nor is a
 * script's file name (`canvas-layers-C2GlezrR.js`): a stack is no use without it. `%2F` and the
 * like before it don't count as part of the word. The character before it is captured and put back:
 * Safari before 16.4 can't parse a lookbehind, and the whole page would stay blank.
 */
const TOKEN =
  /(^|%[0-9A-Fa-f]{2}|[^\w-])(?=[a-z_-]*[A-Z0-9])[\w-]{22}(?![\w-]|\.(?:m?js|css|tsx?)\b)/g;

export function redact(text: string, secrets: readonly (string | null | undefined)[] = []): string {
  let out = text;
  for (const s of secrets) if (s) out = out.replaceAll(s, HIDDEN);
  return out
    .replace(LINK_PATH, `$1$2$3${HIDDEN}`)
    .replace(AUTH, `$1 ${HIDDEN}`)
    .replace(TOKEN, `$1${HIDDEN}`);
}
