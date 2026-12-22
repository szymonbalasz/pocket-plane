// The rules for one product update file, `updates/<date>-<slug>.json` (product-updates
// FR-UPD-01–03): its name, its fields and the plain-words check. One check for the test over the
// repo's files (`scripts/lib/updates.test.ts`) and for the server, which reads them at start.
import { z } from "zod";
import {
  UPDATE_BYTES_MAX,
  UPDATE_TEXT_MAX,
  UPDATE_TITLE_MAX,
  UpdateAudience,
  UpdateId,
  UpdateKind,
} from "./schemas";

/** FR-UPD-03: what players shouldn't have to read, and how to say so. */
const NOT_PLAIN: readonly { re: RegExp; why: string }[] = [
  { re: /\b(?:N?FR|OQ|ADR|BL|CON)(?:-[A-Z]+)?-\d+/, why: "a requirement or document number" },
  { re: /#\d+/, why: "a decision number" },
  { re: /[`_{}<>\\]|\(\)|--/, why: "a code mark" },
  // Two characters on each side: "e.g." and "a.m." are words, "play.ts" isn't.
  { re: /[\p{L}\d]{2,}\.\p{L}[\p{L}\d]+/u, why: "a dotted name" },
  {
    re: /(?<![\p{L}\d])(?!(?:macOS|iPads?|iPhones?)(?![\p{L}\d]))\p{Ll}[\p{Ll}\d]*\p{Lu}[\p{L}\d]*/u,
    why: "a code name",
  },
  { re: /\b(?:API|CI|DB|MCP|REST|WS)s?\b/, why: "a technical short form" },
  {
    re: /\b(?:endpoint|fixture|intent|payload|refactor|schema|slice|snapshot|websocket)s?\b/i,
    why: "a developers' word",
  },
];

/** The first thing in `text` that isn't plain words ("a dotted name: play.ts"), or null. */
export function notPlain(text: string): string | null {
  for (const { re, why } of NOT_PLAIN) {
    const hit = re.exec(text);
    if (hit) return `${why}: ${hit[0]}`;
  }
  return null;
}

/** Ends of sentences: a stop before a space and a capital, or at the end. */
const sentences = (text: string) => text.match(/[.!?…]+(?=\s+\p{Lu}|$)/gu)?.length ?? 0;

const storedBytes = (s: string) => new TextEncoder().encode(JSON.stringify(s)).length - 2;

const line = (name: string, max: number) =>
  z
    .string({ message: `${name} is missing` })
    .min(1, { message: `${name} is empty` })
    .max(max, { message: `${name} is over ${max} characters` })
    .refine((s) => s === s.trim() && !/[\p{Cc}\u2028\u2029]/u.test(s), {
      message: `${name} must be one line, with no space around it`,
    })
    .superRefine((s, ctx) => {
      const bad = notPlain(s);
      if (bad) ctx.addIssue({ code: "custom", message: `${name} has ${bad}` });
    });

/** FR-UPD-02: the file's content, nothing else in it. */
export const UpdateFile = z
  .strictObject({
    title: line("title", UPDATE_TITLE_MAX).refine((s) => !s.endsWith("."), {
      message: "title ends with a full stop",
    }),
    text: line("text", UPDATE_TEXT_MAX).refine((s) => sentences(s) <= 2, {
      message: "text has more than two sentences",
    }),
    kind: UpdateKind,
    audience: UpdateAudience,
  })
  .refine((u) => storedBytes(u.title) + storedBytes(u.text) <= UPDATE_BYTES_MAX, {
    message: `title and text are over ${UPDATE_BYTES_MAX} bytes together`,
  });
export type UpdateFile = z.infer<typeof UpdateFile>;

export interface ProductUpdate extends UpdateFile {
  /** The file name without `.json`. */
  id: string;
}

export type ParsedUpdate = { ok: true; update: ProductUpdate } | { ok: false; reason: string };

/** One file of the updates folder, from its name and content. */
export function parseUpdateFile(fileName: string, content: string): ParsedUpdate {
  const fail = (reason: string): ParsedUpdate => ({ ok: false, reason });
  if (!fileName.endsWith(".json")) return fail("not a .json file");
  const id = UpdateId.safeParse(fileName.slice(0, -".json".length));
  if (!id.success) return fail(id.error.issues[0]!.message);
  let json: unknown;
  try {
    json = JSON.parse(content);
  } catch {
    return fail("not valid JSON");
  }
  const file = UpdateFile.safeParse(json);
  if (!file.success) return fail(file.error.issues.map((i) => i.message).join("; "));
  return { ok: true, update: { id: id.data, ...file.data } };
}
