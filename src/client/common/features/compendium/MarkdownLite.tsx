// FR-CMP-26 renderer: markdown-lite blocks as React elements with text nodes only (never HTML).
// Text runs go through dice-extras' `DiceText` (the one notation parser): monster text with
// `{creature: definitionId, label: action / trait name, category: attack | damage}` per
// expression (attack when it has a `1d20`); every other kind `{label: entry name}`, no actor.
// An `srd:` reference run (BL-102) is a button when the caller passes `onRef` (the Rules window
// opens that card), else its words; quotes render as a bordered `blockquote`. `#` headings and `1.`
// lists (#478). A caller may wrap a text run's words (`inline`: map notes' `[[Title]]` chips,
// FR-MAPN-16), still handing the words to `DiceText`.
import { splitNotation } from "@shared/dice-extras/notation";
import { Fragment, type ReactNode } from "react";
import { cn } from "../../lib/utils";
import { DiceText, type DiceTextContext } from "../dice-extras/DiceText";
import { diceCategory } from "./logic";
import { type Block, parseMarkdownLite, type Run } from "./markdown";

/** Monster text: the creature and the block's name; the category follows each expression. */
export type TextContext =
  | { kind: "monster"; definitionId: string; label: string }
  | { kind: "plain"; label: string };

/**
 * The `DiceText` calls of one text run: monster text splits at each notation (the one parser,
 * `splitNotation`) so every expression gets its own category; other kinds pass the run whole.
 */
export function diceParts(
  text: string,
  context: TextContext,
): { text: string; context?: DiceTextContext }[] {
  if (context.kind === "plain") return [{ text, context: { label: context.label } }];
  return splitNotation(text).map((p) =>
    p.expression === undefined
      ? { text: p.text }
      : {
          text: p.text,
          context: {
            label: context.label,
            category: diceCategory(p.expression),
            creature: { entityId: context.definitionId },
          },
        },
  );
}

function Dice({ text, context }: { text: string; context: TextContext }) {
  return (
    <>
      {diceParts(text, context).map((p, i) =>
        p.context === undefined ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: parts are positional per text
          <Fragment key={i}>{p.text}</Fragment>
        ) : (
          // biome-ignore lint/suspicious/noArrayIndexKey: parts are positional per text
          <DiceText key={i} text={p.text} context={p.context} />
        ),
      )}
    </>
  );
}

/** Open an `srd:` reference (the slug); absent → the reference is plain words. */
export type OnRef = (slug: string) => void;

/**
 * A text run's words, rendered by the caller: `dice` renders a slice of them as usual (text nodes
 * and `DiceText`). Absent → `dice(text)`.
 */
export type InlineAs = (text: string, dice: (slice: string) => ReactNode) => ReactNode;

interface View {
  context: TextContext;
  onRef?: OnRef;
  inline?: InlineAs;
}

function RefLink({ run, onRef }: { run: Run & { ref: string }; onRef: OnRef }) {
  return (
    <button
      type="button"
      className="text-primary underline underline-offset-2 hover:no-underline"
      data-testid="cmp-rules-link"
      data-value={run.ref}
      onClick={() => onRef(run.ref)}
    >
      {run.text}
    </button>
  );
}

function Runs({ runs, context, onRef, inline }: { runs: readonly Run[] } & View) {
  const dice = (slice: string) => <Dice text={slice} context={context} />;
  return (
    <>
      {runs.map((r, i) => {
        let el: ReactNode =
          r.ref !== undefined && onRef ? (
            <RefLink run={{ ...r, ref: r.ref }} onRef={onRef} />
          ) : inline ? (
            inline(r.text, dice)
          ) : (
            dice(r.text)
          );
        if (r.italic) el = <em>{el}</em>;
        if (r.bold) el = <strong className="font-semibold">{el}</strong>;
        // biome-ignore lint/suspicious/noArrayIndexKey: runs are positional per line
        return <Fragment key={i}>{el}</Fragment>;
      })}
    </>
  );
}

function BlockView({ block, ...view }: { block: Block } & View) {
  switch (block.type) {
    case "h": {
      // Below a window's own title: # / ## / ### as h3 / h4 / h5.
      const Tag = (["h3", "h4", "h5"] as const)[block.level - 1] ?? "h5";
      return (
        <Tag
          className={cn(
            "font-semibold leading-snug",
            block.level === 1
              ? "text-base"
              : block.level === 2
                ? "text-sm"
                : "text-sm text-muted-foreground",
          )}
        >
          <Runs runs={block.runs} {...view} />
        </Tag>
      );
    }
    case "ol":
      return (
        <ol
          className="list-decimal space-y-0.5 pl-5"
          start={block.start === 1 ? undefined : block.start}
        >
          {block.items.map((item, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: items are positional
            <li key={i}>
              <Runs runs={item} {...view} />
            </li>
          ))}
        </ol>
      );
    case "quote":
      return (
        <blockquote className="space-y-1.5 border-l-2 pl-2 text-muted-foreground">
          {block.blocks.map((b, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: blocks are positional
            <BlockView key={i} block={b} {...view} />
          ))}
        </blockquote>
      );
    case "p":
      return (
        <p>
          {block.lines.map((line, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: lines are positional
            <Fragment key={i}>
              {i > 0 && <br />}
              <Runs runs={line} {...view} />
            </Fragment>
          ))}
        </p>
      );
    case "ul":
      return (
        <ul className="list-disc space-y-0.5 pl-5">
          {block.items.map((item, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: items are positional
            <li key={i}>
              <Runs runs={item} {...view} />
            </li>
          ))}
        </ul>
      );
    case "table":
      return (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            {block.head && (
              <thead>
                <tr>
                  {block.head.map((c, i) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: cells are positional
                    <th key={i} className="border-b px-1.5 py-1 text-left font-semibold">
                      <Runs runs={c} {...view} />
                    </th>
                  ))}
                </tr>
              </thead>
            )}
            <tbody>
              {block.rows.map((row, r) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: rows are positional
                <tr key={r} className="even:bg-muted/40">
                  {row.map((c, i) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: cells are positional
                    <td key={i} className="px-1.5 py-0.5 align-top">
                      <Runs runs={c} {...view} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
  }
}

export function MarkdownLite({
  text,
  context,
  className,
  onRef,
  inline,
}: {
  text: string;
  context: TextContext;
  className?: string;
  onRef?: OnRef;
  inline?: InlineAs;
}) {
  const blocks = parseMarkdownLite(text);
  return (
    <div className={cn("space-y-1.5 text-sm leading-snug", className)}>
      {blocks.map((b, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: blocks are positional
        <BlockView key={i} block={b} context={context} onRef={onRef} inline={inline} />
      ))}
    </div>
  );
}
