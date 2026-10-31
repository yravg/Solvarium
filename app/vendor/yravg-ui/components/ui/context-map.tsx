// Context map: what fills an agent's context window as a living treemap whose tiles grow, shrink and reflow while the agent works,
// with the free space dashed and compaction squeezing the old turns into a short summary tile.
import { useEffect, useRef, useState } from "react";
import { useCss, useReducedMotion } from "../_shared";

const CSS = `
.yr-context-map { width: 100%; max-width: 640px; box-sizing: border-box; padding: 16px; border-radius: 18px; border: 1px solid var(--line);
  background: var(--surface); color: var(--ink); font-family: var(--font); font-size: 13px; }
.yr-context-map__top { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 10px; }
.yr-context-map__title { font-weight: 600; font-size: 14px; }
.yr-context-map__meter { display: flex; align-items: center; gap: 8px; font: 12px var(--mono); color: var(--ink-dim); font-variant-numeric: tabular-nums; }
.yr-context-map__gauge { width: 90px; height: 6px; border-radius: 3px; background: var(--track); overflow: hidden; }
.yr-context-map__gauge span { display: block; height: 100%; border-radius: 3px; transition: width 700ms cubic-bezier(.22,1,.36,1), background 300ms; }
.yr-context-map__map { position: relative; aspect-ratio: 16 / 10; border-radius: 12px; overflow: hidden; }
.yr-context-map__tile { position: absolute; box-sizing: border-box; padding: 2px; border: 0; background: none; font: inherit; color: var(--ink); cursor: pointer;
  transition: left 800ms cubic-bezier(.22,1,.36,1), top 800ms cubic-bezier(.22,1,.36,1), width 800ms cubic-bezier(.22,1,.36,1), height 800ms cubic-bezier(.22,1,.36,1); }
.yr-context-map__face { position: absolute; inset: 2px; border-radius: 7px; overflow: hidden; display: flex; flex-direction: column; justify-content: flex-end;
  padding: 6px 7px; text-align: left; border: 1px solid var(--c); background: color-mix(in srgb, var(--c) 20%, var(--surface));
  transition: background 200ms, transform 200ms cubic-bezier(.34,1.56,.64,1), opacity 300ms; animation: yr-context-map-in 600ms cubic-bezier(.34,1.56,.64,1) both; }
.yr-context-map__tile:hover .yr-context-map__face, .yr-context-map__tile[aria-pressed="true"] .yr-context-map__face { background: color-mix(in srgb, var(--c) 36%, var(--surface)); }
.yr-context-map__tile:active .yr-context-map__face { transform: scale(.97); }
.yr-context-map__tile:focus-visible { outline: none; }
.yr-context-map__tile:focus-visible .yr-context-map__face { outline: 2px solid var(--accent); outline-offset: -2px; }
.yr-context-map__tile[data-free] .yr-context-map__face { border-style: dashed; border-color: var(--line-strong); background: transparent; animation: none; }
.yr-context-map__tile[data-free] { cursor: default; }
.yr-context-map__map[data-dim] .yr-context-map__tile:not([aria-pressed="true"]) .yr-context-map__face { opacity: .45; }
.yr-context-map__name { font-size: 11px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.yr-context-map__tok { font: 10px var(--mono); color: var(--ink-dim); font-variant-numeric: tabular-nums; }
.yr-context-map__grow { position: absolute; top: 5px; right: 6px; width: 6px; height: 6px; border-radius: 50%; background: var(--c); animation: yr-context-map-pulse 1.4s ease-in-out infinite; }
.yr-context-map__foot { display: flex; align-items: center; justify-content: space-between; gap: 10px; min-height: 32px; margin-top: 10px; font-size: 12px; color: var(--ink-dim); }
.yr-context-map__foot strong { color: var(--ink); font-weight: 600; }
.yr-context-map__btn { border: 1px solid var(--line); background: var(--surface); color: var(--ink); font: 500 12px var(--font); padding: 6px 10px; border-radius: 8px;
  cursor: pointer; white-space: nowrap; transition: transform 160ms cubic-bezier(.34,1.56,.64,1), background 160ms; }
.yr-context-map__btn:hover { background: color-mix(in srgb, var(--ink) 6%, transparent); }
.yr-context-map__btn:active { transform: scale(.96); }
.yr-context-map__btn:disabled { opacity: .5; cursor: default; }
.yr-context-map__btn:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.yr-context-map__tile[data-squeeze] .yr-context-map__face { animation: yr-context-map-squeeze 700ms cubic-bezier(.65,0,.35,1) both;
  background: repeating-linear-gradient(90deg, color-mix(in srgb, var(--c) 34%, var(--surface)) 0 6px, color-mix(in srgb, var(--c) 14%, var(--surface)) 6px 9px); }
@keyframes yr-context-map-squeeze { 40% { transform: scale(.82, .94); } 70% { transform: scale(.7, .9); filter: saturate(1.6); } 100% { transform: scale(.6, .86); opacity: .7; } }
.yr-context-map__flash { color: var(--ok); font-weight: 500; animation: yr-context-map-in 500ms cubic-bezier(.22,1,.36,1); }
@keyframes yr-context-map-in { from { opacity: 0; transform: scale(.85); } }
@keyframes yr-context-map-pulse { 50% { opacity: .25; } }
.yr-context-map[data-reduced] * { animation: none !important; transition: none !important; }
`;

export type ContextKind = "system" | "tools" | "memory" | "file" | "chat" | "summary" | "results";
export type ContextPart = { id: string; label: string; kind: ContextKind; tokens: number };
export type ContextMapProps = {
  parts: ContextPart[];
  limit: number;
  /** Parts that grew in the last tick get a small live dot */
  growing?: string[];
  /** Parts being squeezed by a compaction right now; swap them for a summary part when it ends */
  squeezing?: string[];
  onDrop?: (id: string) => void;
  onCompact?: () => void;
  note?: string;
};

const COLOR: Record<ContextKind, string> = {
  system: "var(--ink-faint)",
  tools: "color-mix(in srgb, var(--accent) 50%, var(--ink-faint))",
  memory: "var(--ok)",
  file: "var(--accent)",
  chat: "var(--warn)",
  summary: "color-mix(in srgb, var(--warn) 50%, var(--ok))",
  results: "color-mix(in srgb, var(--danger) 70%, var(--warn))",
};
const W = 160, H = 100;
const k = (n: number) => `${(n / 1000).toFixed(n < 10000 ? 1 : 0)}k`;
type Box = { id: string; x: number; y: number; w: number; h: number };

// Squarified treemap in a W x H box: rows are packed along the short side while that keeps tiles close to square.
// Items keep their given order (not sorted by size) so tiles grow in place instead of jumping around each tick.
function squarify(items: { id: string; v: number }[]): Box[] {
  const total = items.reduce((a, b) => a + b.v, 0) || 1;
  const rest = items.filter((i) => i.v > 0).map((i) => ({ id: i.id, a: (i.v / total) * W * H }));
  const out: Box[] = [];
  let x = 0, y = 0, w = W, h = H;
  const worst = (row: number[], side: number) => {
    const s = row.reduce((a, b) => a + b, 0);
    return Math.max((side * side * Math.max(...row)) / (s * s), (s * s) / (side * side * Math.min(...row)));
  };
  while (rest.length) {
    const side = Math.min(w, h);
    const row = [rest.shift()!];
    while (rest.length && worst([...row, rest[0]].map((r) => r.a), side) <= worst(row.map((r) => r.a), side)) row.push(rest.shift()!);
    const s = row.reduce((a, b) => a + b.a, 0);
    if (w >= h) {
      const cw = s / h;
      let yy = y;
      for (const r of row) { out.push({ id: r.id, x, y: yy, w: cw, h: r.a / cw }); yy += r.a / cw; }
      x += cw; w -= cw;
    } else {
      const rh = s / w;
      let xx = x;
      for (const r of row) { out.push({ id: r.id, x: xx, y, w: r.a / rh, h: rh }); xx += r.a / rh; }
      y += rh; h -= rh;
    }
  }
  return out;
}

export function ContextMap({ parts, limit, growing = [], squeezing = [], onDrop, onCompact, note }: ContextMapProps) {
  useCss("context-map", CSS);
  const reduced = useReducedMotion();
  const [sel, setSel] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const mapRef = useRef<HTMLDivElement>(null);
  const used = parts.reduce((a, b) => a + b.tokens, 0);
  const free = Math.max(0, limit - used);
  const boxes = squarify([...parts.map((p) => ({ id: p.id, v: p.tokens })), { id: "free", v: free }]);
  const byId = new Map(parts.map((p) => [p.id, p]));
  const focus = byId.get(hover ?? sel ?? "");
  const pct = used / limit;

  useEffect(() => { if (sel && !byId.has(sel)) setSel(null); });

  const keys = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") return setSel(null);
    const d = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const tiles = [...(mapRef.current?.querySelectorAll<HTMLButtonElement>("button") ?? [])];
    tiles[(tiles.indexOf(e.target as HTMLButtonElement) + d + tiles.length) % tiles.length]?.focus();
  };

  return (
    <section className="yr-context-map" data-reduced={reduced ? "" : undefined} aria-label="Context window map">
      <div className="yr-context-map__top">
        <span className="yr-context-map__title">Context window</span>
        <span className="yr-context-map__meter">
          <span className="yr-context-map__gauge" aria-hidden="true">
            <span style={{ width: `${Math.min(100, pct * 100)}%`, background: pct > 0.85 ? "var(--warn)" : "var(--accent)" }} />
          </span>
          <span role="meter" aria-valuemin={0} aria-valuemax={limit} aria-valuenow={used} aria-label="Tokens used">{k(used)} / {k(limit)}</span>
        </span>
      </div>
      <div className="yr-context-map__map" ref={mapRef} data-dim={sel ? "" : undefined} onKeyDown={keys} role="group" aria-label="Context parts">
        {boxes.map((b) => {
          const p = byId.get(b.id);
          const big = b.w > 22 && b.h > 15;
          const style = { left: `${(b.x / W) * 100}%`, top: `${(b.y / H) * 100}%`, width: `${(b.w / W) * 100}%`, height: `${(b.h / H) * 100}%`, ["--c" as string]: p ? COLOR[p.kind] : "var(--line)" };
          if (!p) return (
            <div key="free" className="yr-context-map__tile" data-free="" style={style} aria-label={`Free, ${k(free)}`}>
              <div className="yr-context-map__face">{big && <><span className="yr-context-map__name" style={{ color: "var(--ink-dim)" }}>Free</span><span className="yr-context-map__tok">{k(free)}</span></>}</div>
            </div>
          );
          return (
            <button key={p.id} className="yr-context-map__tile" style={style} aria-pressed={sel === p.id} data-squeeze={squeezing.includes(p.id) ? "" : undefined} aria-label={`${p.label}, ${k(p.tokens)} tokens, ${((p.tokens / limit) * 100).toFixed(1)} percent`}
              onClick={() => setSel(sel === p.id ? null : p.id)} onPointerEnter={() => setHover(p.id)} onPointerLeave={() => setHover(null)}>
              <span className="yr-context-map__face">
                {growing.includes(p.id) && !reduced && <span className="yr-context-map__grow" aria-hidden="true" />}
                {big && <><span className="yr-context-map__name">{p.label}</span><span className="yr-context-map__tok">{k(p.tokens)}</span></>}
              </span>
            </button>
          );
        })}
      </div>
      <div className="yr-context-map__foot" aria-live="polite">
        {focus ? (
          <span><strong>{focus.label}</strong> · {focus.tokens.toLocaleString("en-US")} tokens · {((focus.tokens / limit) * 100).toFixed(1)}% of the window</span>
        ) : note ? <span className="yr-context-map__flash" key={note}>{note}</span> : (
          <span>{parts.length} parts, {k(free)} left. Pick a tile to inspect it.</span>
        )}
        {sel && byId.get(sel)?.kind === "file" && onDrop ? (
          <button className="yr-context-map__btn" onClick={() => { onDrop(sel); setSel(null); }}>Drop from context</button>
        ) : onCompact && (
          <button className="yr-context-map__btn" onClick={onCompact} disabled={squeezing.length > 0}>Compact chat</button>
        )}
      </div>
    </section>
  );
}

const LIMIT = 128000;
const POOL = ["src/billing/invoice.ts", "src/billing/tax.ts", "tests/invoice.test.ts", "docs/pricing.md", "src/db/orders.sql", "src/api/checkout.ts"];
const START: ContextPart[] = [
  { id: "sys", label: "System prompt", kind: "system", tokens: 6200 },
  { id: "tools", label: "Tools (14)", kind: "tools", tokens: 11800 },
  { id: "mem", label: "Memory", kind: "memory", tokens: 4300 },
  { id: "f0", label: "src/billing/invoice.ts", kind: "file", tokens: 9400 },
  { id: "old", label: "Earlier turns (18)", kind: "chat", tokens: 21000 },
  { id: "chat", label: "Recent turns", kind: "chat", tokens: 9000 },
  { id: "res", label: "Tool results", kind: "results", tokens: 12500 },
];

export function Demo() {
  const reduced = useReducedMotion();
  const [parts, setParts] = useState(START);
  const [growing, setGrowing] = useState<string[]>([]);
  const [note, setNote] = useState<string>();
  const [squeezing, setSqueezing] = useState<string[]>([]);
  const nextFile = useRef(1);
  const turns = useRef(18);

  // Compaction: the old turns (and the stale tool results) squeeze, then the old-turns tile becomes a small summary in place,
  // so it glides down to its new size while the files no longer needed drop out.
  const compact = () => {
    if (squeezing.length) return;
    const go = () => {
      setParts((ps) => ps.filter((p) => p.kind !== "file" || p.id === ps.filter((q) => q.kind === "file").at(-1)?.id)
        .map((p) => (p.id === "old" ? { ...p, kind: "summary" as const, label: `Summary of ${turns.current} turns`, tokens: 3200 }
          : p.id === "chat" ? { ...p, tokens: 2000 } : p.kind === "results" ? { ...p, tokens: 2400 } : p)));
      setSqueezing([]);
      setNote(`Compacted: ${turns.current} turns squeezed into a short summary`);
    };
    if (reduced) return go();
    setSqueezing(["old", "chat", "res"]);
    setTimeout(go, 700);
  };

  useEffect(() => {
    if (reduced) return;
    const id = setInterval(() => {
      if (squeezing.length) return;
      const used = parts.reduce((a, b) => a + b.tokens, 0);
      if (used > LIMIT * 0.9) return compact();
      const readFile = Math.random() < 0.3;
      const grow = readFile ? [`f${nextFile.current}`] : ["chat", Math.random() < 0.6 ? "res" : "mem"];
      if (readFile) {
        const n = nextFile.current++;
        const path = POOL[n % POOL.length];
        setParts((ps) => [...ps.filter((p) => p.label !== path), { id: `f${n}`, label: path, kind: "file", tokens: 3000 + Math.round(Math.random() * 9000) }]);
      } else {
        const add = { chat: 1200 + Math.round(Math.random() * 3000), res: 800 + Math.round(Math.random() * 6000), mem: 300 };
        if (grow.includes("chat")) turns.current += 2;
        setParts((ps) => ps.map((p) => (grow.includes(p.id) ? { ...p, tokens: p.tokens + add[p.id as keyof typeof add] } : p)));
      }
      setGrowing(grow);
      setNote(undefined);
    }, 1400);
    return () => clearInterval(id);
  }, [reduced, parts, squeezing]);

  return (
    <div style={{ width: 600, maxWidth: "100%", padding: 8 }}>
      <ContextMap parts={parts} limit={LIMIT} growing={growing} squeezing={squeezing} note={note} onCompact={compact}
        onDrop={(id) => setParts((ps) => ps.filter((p) => p.id !== id))} />
    </div>
  );
}
