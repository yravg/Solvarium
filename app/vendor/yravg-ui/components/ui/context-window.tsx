// Context window: the model's context as a field of cells; hover a part to light it, remove files, and compact the conversation
// while its cells shimmer and clear. Left alone, it walks through the parts so the lighting is visible.
import { useEffect, useRef, useState } from "react";
import { useCss, useReducedMotion } from "../_shared";

const CSS = `
.yr-context-window { width: 100%; max-width: 640px; box-sizing: border-box; padding: 16px; border-radius: 18px; border: 1px solid var(--line);
  background: var(--surface); color: var(--ink); font-family: var(--font); font-size: 13px; display: flex; flex-wrap: wrap; gap: 16px; }
.yr-context-window__main { flex: 1 1 300px; min-width: 0; }
.yr-context-window__top { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 10px; }
.yr-context-window__title { font-weight: 600; font-size: 14px; }
.yr-context-window__used { font: 12px var(--mono); color: var(--ink-dim); font-variant-numeric: tabular-nums; }
.yr-context-window__field { display: grid; gap: 3px; }
.yr-context-window__cell { aspect-ratio: 1; border-radius: 3px; background: var(--c, var(--track));
  transition: background 380ms ease var(--d, 0ms), opacity 250ms, transform 300ms cubic-bezier(.34,1.56,.64,1); }
.yr-context-window__field[data-hot] .yr-context-window__cell:not([data-hot]) { opacity: .22; }
.yr-context-window__cell[data-hot] { transform: scale(1.12); }
.yr-context-window__cell[data-squeeze] { animation: yr-context-window-clear 440ms cubic-bezier(.22,1,.36,1) var(--d, 0ms) both;
  background-image: linear-gradient(115deg, transparent 30%, color-mix(in srgb, var(--surface) 70%, transparent) 50%, transparent 70%);
  background-size: 300% 100%; }
.yr-context-window__side { flex: 1 1 180px; display: grid; align-content: start; gap: 2px; }
.yr-context-window__part { display: grid; grid-template-columns: 10px 1fr auto 24px; align-items: center; gap: 8px; height: 30px; padding: 0 4px 0 8px;
  border-radius: 8px; transition: background 180ms; animation: yr-context-window-in 400ms cubic-bezier(.22,1,.36,1) both; }
.yr-context-window__part[data-hot] { background: color-mix(in srgb, var(--ink) 7%, transparent); }
.yr-context-window__part:focus-visible, .yr-context-window__x:focus-visible, .yr-context-window__btn:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.yr-context-window__sw { width: 10px; height: 10px; border-radius: 3px; }
.yr-context-window__name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; }
.yr-context-window__file { font-family: var(--mono); font-size: 11px; }
.yr-context-window__tok { font: 11px var(--mono); color: var(--ink-dim); font-variant-numeric: tabular-nums; }
.yr-context-window__x { width: 22px; height: 22px; border-radius: 6px; border: 0; background: none; color: var(--ink-faint); cursor: pointer; display: grid; place-items: center;
  transition: background 150ms, color 150ms; }
.yr-context-window__x:hover { background: color-mix(in srgb, var(--danger) 14%, transparent); color: var(--danger); }
.yr-context-window__btn { margin-top: 8px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); font: 500 12px var(--font); padding: 7px 10px;
  border-radius: 8px; cursor: pointer; transition: transform 160ms cubic-bezier(.34,1.56,.64,1), background 160ms; }
.yr-context-window__btn:hover:not(:disabled) { background: color-mix(in srgb, var(--ink) 6%, transparent); }
.yr-context-window__btn:active:not(:disabled) { transform: scale(.96); }
.yr-context-window__btn:disabled { opacity: .5; cursor: default; }
@keyframes yr-context-window-clear { 0% { background-position: 100% 0; } 45% { background-position: 0 0; filter: brightness(1.35); transform: scale(1.1); }
  100% { background-position: 0 0; opacity: 0; transform: scale(.35); border-radius: 50%; } }
@keyframes yr-context-window-in { from { opacity: 0; transform: translateX(8px); } }
.yr-context-window[data-reduced] * { animation: none !important; transition: none !important; }
`;

export type WindowPart = { id: string; label: string; tokens: number; kind: "system" | "tools" | "file" | "chat" };
export type ContextWindowProps = {
  parts: WindowPart[];
  limit: number;
  /** Tokens per cell */
  cell?: number;
  columns?: number;
  onRemove?: (id: string) => void;
  onCompact?: () => void;
  compacting?: boolean;
};

const COLOR = { system: "var(--ink-faint)", tools: "color-mix(in srgb, var(--accent) 45%, var(--ok))", file: "var(--accent)", chat: "var(--warn)" };
const k = (n: number) => `${(n / 1000).toFixed(1)}k`;

export function ContextWindow({ parts, limit, cell = 1000, columns = 20, onRemove, onCompact, compacting }: ContextWindowProps) {
  useCss("context-window", CSS);
  const reduced = useReducedMotion();
  const [hot, setHot] = useState<string | null>(null);
  const [idle, setIdle] = useState(true);
  const [walk, setWalk] = useState(0);
  // Until someone points or focuses, light each part in turn.
  useEffect(() => {
    if (reduced || !idle) return;
    const t = setInterval(() => setWalk((w) => w + 1), 1800);
    return () => clearInterval(t);
  }, [reduced, idle]);
  const lit = hot ?? (idle && !reduced && !compacting && parts.length ? parts[walk % parts.length].id : null);
  const cells: (WindowPart | null)[] = [];
  for (const p of parts) for (let i = 0; i < Math.max(1, Math.round(p.tokens / cell)); i++) cells.push(p);
  const total = Math.ceil(limit / cell);
  while (cells.length < total) cells.push(null);
  const used = parts.reduce((a, b) => a + b.tokens, 0);
  // Files get a slightly different shade each so neighbours stay distinguishable.
  const fileIdx = new Map(parts.filter((p) => p.kind === "file").map((p, i) => [p.id, i]));
  const color = (p: WindowPart) => (p.kind === "file" ? `color-mix(in srgb, var(--accent) ${100 - (fileIdx.get(p.id)! % 3) * 22}%, var(--surface))` : COLOR[p.kind]);

  return (
    <section className="yr-context-window" data-reduced={reduced ? "" : undefined} aria-label="Context window" onPointerEnter={() => setIdle(false)} onFocus={() => setIdle(false)}>
      <div className="yr-context-window__main">
        <div className="yr-context-window__top">
          <span className="yr-context-window__title">Context</span>
          <span className="yr-context-window__used" role="meter" aria-valuemin={0} aria-valuemax={limit} aria-valuenow={used} aria-label="Tokens used">
            {k(used)} of {k(limit)} · {Math.round((used / limit) * 100)}%
          </span>
        </div>
        <div className="yr-context-window__field" style={{ gridTemplateColumns: `repeat(${columns}, 1fr)` }} data-hot={lit ? "" : undefined} aria-hidden="true"
          onPointerLeave={() => setHot(null)}>
          {cells.slice(0, total).map((p, i) => (
            <span key={i} className="yr-context-window__cell" onPointerEnter={() => setHot(p?.id ?? null)}
              data-hot={p && lit === p.id ? "" : undefined} data-squeeze={compacting && p?.kind === "chat" ? "" : undefined}
              style={{ ["--c" as string]: p ? color(p) : undefined, ["--d" as string]: `${(i % columns) * 8 + Math.floor(i / columns) * 14}ms` }} />
          ))}
        </div>
      </div>
      <div className="yr-context-window__side" onPointerLeave={() => setHot(null)}>
        {parts.map((p) => (
          <div key={p.id} className="yr-context-window__part" tabIndex={0} data-hot={lit === p.id ? "" : undefined}
            onPointerEnter={() => setHot(p.id)} onFocus={() => setHot(p.id)} onBlur={() => setHot(null)} aria-label={`${p.label}, ${k(p.tokens)} tokens`}>
            <span className="yr-context-window__sw" style={{ background: color(p) }} />
            <span className={p.kind === "file" ? "yr-context-window__name yr-context-window__file" : "yr-context-window__name"}>{p.label}</span>
            <span className="yr-context-window__tok">{k(p.tokens)}</span>
            {p.kind === "file" && onRemove ? (
              <button className="yr-context-window__x" aria-label={`Remove ${p.label}`} onClick={() => { setHot(null); onRemove(p.id); }}>
                <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M2 2l6 6M8 2 2 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
              </button>
            ) : <span />}
          </div>
        ))}
        {onCompact && (
          <button className="yr-context-window__btn" onClick={onCompact} disabled={compacting}>
            {compacting ? "Compacting the conversation" : "Compact conversation"}
          </button>
        )}
      </div>
    </section>
  );
}

const LIMIT = 200000;
const START: WindowPart[] = [
  { id: "sys", label: "System prompt", tokens: 7000, kind: "system" },
  { id: "tools", label: "Tool definitions", tokens: 14000, kind: "tools" },
  { id: "f1", label: "app/routes.ts", tokens: 12000, kind: "file" },
  { id: "f2", label: "app/store/cart.ts", tokens: 21000, kind: "file" },
  { id: "f3", label: "README.md", tokens: 6000, kind: "file" },
  { id: "chat", label: "Conversation", tokens: 46000, kind: "chat" },
];

export function Demo() {
  const reduced = useReducedMotion();
  const [parts, setParts] = useState(START);
  const [compacting, setCompacting] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const usedRef = useRef(0);
  usedRef.current = parts.reduce((a, b) => a + b.tokens, 0);

  const compact = () => {
    setCompacting(true);
    clearTimeout(timer.current);
    // Let the squeeze play before the cells fold into the short summary.
    timer.current = setTimeout(() => {
      setParts((ps) => ps.map((p) => (p.kind === "chat" ? { ...p, label: "Conversation summary", tokens: 5000 } : p)));
      setCompacting(false);
    }, reduced ? 0 : 750);
  };

  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (reduced) return;
    const id = setInterval(() => {
      if (usedRef.current > LIMIT * 0.92) return compact();
      setParts((ps) => ps.map((p) => (p.kind === "chat" ? { ...p, label: "Conversation", tokens: p.tokens + 3000 + Math.round(Math.random() * 3) * 1000 } : p)));
    }, 1200);
    return () => clearInterval(id);
  }, [reduced]);

  return (
    <div style={{ width: 620, maxWidth: "100%", padding: 8 }}>
      <ContextWindow parts={parts} limit={LIMIT} compacting={compacting} onCompact={compact}
        onRemove={(id) => setParts((ps) => ps.filter((p) => p.id !== id))} />
    </div>
  );
}
