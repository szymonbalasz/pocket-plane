// Temporary: candidate calibration loops.
interface Box { x: number; y: number; w: number; h: number }
function boxes(n: number, seed: number): Box[] {
  let s = seed;
  const next = (m: number) => { s = (s * 48_271) % 2_147_483_647; return s % m; };
  return Array.from({ length: n }, () => ({ x: next(1500), y: next(800), w: 30 + next(60), h: 30 + next(60) }));
}
const hits = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const area = (a: Box, b: Box) =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
const lex = (a: readonly number[], b: readonly number[]) => {
  for (let i = 0; i < a.length; i++) { const d = (a[i] as number) - (b[i] as number); if (d !== 0) return d < 0; }
  return false;
};
/** A small search shaped like the app's: column filter, overlap tests, cuts by spread, rank arrays, a Set. */
export function search(): number {
  let sum = 0;
  for (let round = 0; round < 6; round++) {
    const walls = boxes(40, 11 + round); const pcs = boxes(80, 97 + round);
    const seen = new Set<number>(); let best: { r: Box; rank: number[] } | null = null;
    for (let x = 68; x < 1200; x += 24) {
      const across = (list: readonly Box[]) => { const out: Box[] = []; for (const o of list) if (o.x < x + 320 && x < o.x + o.w) out.push(o); return out; };
      const cw = across(walls); const cp = across(pcs);
      const consider = (r: Box, cut: boolean) => {
        if (cut) { const key = ((r.x * 8192 + r.y) * 8192 + r.w) * 8192 + r.h; if (seen.has(key)) return; seen.add(key); }
        let over = 0; let pc = 0;
        for (const o of cw) over += area(r, o);
        for (const o of cp) if (hits(r, o)) pc++;
        const rank = [over > 0 ? 1 : 0, pc > 0 ? 1 : 0, over, pc, Math.abs(r.x - 68) + Math.abs(r.y - 60), -r.h, r.y, r.x];
        if (!best || lex(rank, best.rank)) best = { r, rank };
        if (pc === 0) return;
        let left = Number.POSITIVE_INFINITY; let right = 0; let top = Number.POSITIVE_INFINITY; let bottom = 0;
        for (const p of cp) { if (!hits(r, p)) continue; left = Math.min(left, p.x); right = Math.max(right, p.x + p.w); top = Math.min(top, p.y); bottom = Math.max(bottom, p.y + p.h); }
        const out: Box[] = [];
        if (left - r.x >= 120) out.push({ ...r, w: left - r.x });
        if (r.x + r.w - right >= 120) out.push({ ...r, x: right, w: r.x + r.w - right });
        if (top - r.y >= 120) out.push({ ...r, h: top - r.y });
        if (r.y + r.h - bottom >= 120) out.push({ ...r, y: bottom, h: r.y + r.h - bottom });
        for (const s of out) consider(s, true);
      };
      for (let y = 60; y < 500; y += 20) { consider({ x, y, w: 320, h: 400 }, false); consider({ x, y, w: 320, h: 240 }, false); }
    }
    sum += (best as { rank: number[] } | null)?.rank[4] ?? 0;
  }
  return sum;
}
export function alloc(): number {
  let sum = 0; const src = boxes(300, 5);
  for (let round = 0; round < 120; round++) {
    const c = src.map((b) => ({ ...b, w: b.w + round })).filter((b) => b.w > 40);
    const s = new Set(c.map((b) => b.x + b.w)); const m = new Map(c.map((b) => [`${b.x},${b.y}`, b]));
    sum += [...s, ...c.flatMap((b) => [b.x, b.y])].length + m.size;
  }
  return sum;
}
export function overlap(): number {
  let sum = 0; const a = boxes(700, 5); const b = boxes(700, 9);
  for (let round = 0; round < 6; round++) for (const p of a) for (const q of b) if (hits(p, q)) sum += area(p, q);
  return sum;
}
