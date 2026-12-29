// A binary heap of order positions, smallest first (sign 1) or largest first (sign -1): the dirty nodes of an incremental CPM pass in (reverse) topological order.
// Shared by the day-grid CPM (engine.js solveCPMFrom) and the Spider minute CPM (analysis/parity/timeCpm.js solveTimeCpmFrom).
export interface PosHeap {
  readonly size: number;
  push(v: number): void;
  pop(): number;
}

export function posHeap(sign: number): PosHeap {
  const h: number[] = [];
  return {
    get size() { return h.length; },
    push(v: number) { v *= sign; let i = h.push(v) - 1; while (i > 0) { const p = (i - 1) >> 1; if (h[p] <= v) break; h[i] = h[p]; i = p; } h[i] = v; },
    pop() {
      const top = h[0], last = h.pop();
      if (h.length && last !== undefined) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= h.length) break; if (c + 1 < h.length && h[c + 1] < h[c]) c++; if (h[c] >= last) break; h[i] = h[c]; i = c; } h[i] = last; }
      return top * sign;
    },
  };
}
