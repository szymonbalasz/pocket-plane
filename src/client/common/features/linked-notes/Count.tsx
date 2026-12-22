// A count after a heading (Notes fold-outs, Linked from).
/** r1: a count in lining figures (Gilt's label face draws old-style "1" as "ı"). */
export function Count({ n }: { n: number }) {
  return (
    <span className="tabular-nums" data-slot="notes-count">
      ({n})
    </span>
  );
}
