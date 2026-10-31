// Trace waterfall: every model call, tool call and sub-agent of an agent run as a bar on a live timeline, with tokens and cost per span,
// the slowest call marked, and branches that fold into their parent's bar.
import { useEffect, useRef, useState } from "react";
import { useCss, useReducedMotion, cx } from "../_shared";

const CSS = `
.yr-trace-waterfall { width: 720px; max-width: 100%; box-sizing: border-box; border-radius: 18px; border: 1px solid var(--line); background: var(--surface); color: var(--ink);
  font-family: var(--font); font-size: 12px; overflow: hidden; }
.yr-trace-waterfall__head { display: flex; align-items: center; gap: 18px; padding: 14px 16px; border-bottom: 1px solid var(--line); flex-wrap: wrap; }
.yr-trace-waterfall__title { display: grid; gap: 2px; margin-right: auto; }
.yr-trace-waterfall__title b { font-size: 14px; font-weight: 600; }
.yr-trace-waterfall__state { display: inline-flex; align-items: center; gap: 6px; color: var(--ink-dim); }
.yr-trace-waterfall__state::before { content: ""; width: 7px; height: 7px; border-radius: 50%; background: var(--ok); }
.yr-trace-waterfall__state[data-live]::before { background: var(--accent); animation: yr-trace-waterfall-pulse 1.2s ease-in-out infinite; }
.yr-trace-waterfall__stat { display: grid; gap: 1px; text-align: right; }
.yr-trace-waterfall__stat span { font-size: 10px; color: var(--ink-faint); text-transform: uppercase; letter-spacing: .06em; }
.yr-trace-waterfall__stat b { font-family: var(--mono); font-size: 14px; font-weight: 500; font-variant-numeric: tabular-nums; }
.yr-trace-waterfall__btn { display: inline-grid; place-items: center; width: 30px; height: 30px; border-radius: 9px; border: 1px solid var(--line); background: transparent; color: var(--ink);
  cursor: pointer; transition: transform 250ms cubic-bezier(.34,1.56,.64,1), border-color 160ms; }
.yr-trace-waterfall__btn:hover { border-color: var(--line-strong); }
.yr-trace-waterfall__btn:active { transform: scale(.92); }
.yr-trace-waterfall__btn svg { width: 14px; height: 14px; fill: currentColor; }
.yr-trace-waterfall button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.yr-trace-waterfall__grid { --name: 210px; --num: 64px; display: grid; }
.yr-trace-waterfall__axis, .yr-trace-waterfall__row { display: grid; grid-template-columns: var(--name) 1fr var(--num) var(--num); align-items: center; column-gap: 10px; padding: 0 16px; }
.yr-trace-waterfall__axis { height: 26px; color: var(--ink-faint); font-family: var(--mono); font-size: 10px; border-bottom: 1px solid var(--line); }
.yr-trace-waterfall__axis > span:nth-child(3), .yr-trace-waterfall__axis > span:nth-child(4) { text-align: right; font-family: var(--font); text-transform: uppercase; letter-spacing: .06em; }
.yr-trace-waterfall__ticks { position: relative; height: 100%; }
.yr-trace-waterfall__ticks span { position: absolute; top: 7px; transform: translateX(-50%); }
.yr-trace-waterfall__rows { list-style: none; margin: 0; padding: 4px 0; max-height: 330px; overflow-y: auto; outline: none; }
.yr-trace-waterfall__row { height: 30px; cursor: pointer; transition: background 140ms; animation: yr-trace-waterfall-in 380ms cubic-bezier(.22,1,.36,1) both; }
.yr-trace-waterfall__row:hover { background: color-mix(in srgb, var(--ink) 4%, transparent); }
.yr-trace-waterfall__row[aria-selected="true"] { background: color-mix(in srgb, var(--accent) 10%, transparent); }
.yr-trace-waterfall__rows:focus-visible .yr-trace-waterfall__row[aria-selected="true"] { box-shadow: inset 2px 0 0 var(--accent); }
.yr-trace-waterfall__name { display: flex; align-items: center; gap: 6px; min-width: 0; padding-left: calc(var(--depth) * 14px); }
.yr-trace-waterfall__name span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.yr-trace-waterfall__caret { all: unset; width: 14px; height: 14px; display: grid; place-items: center; flex: none; color: var(--ink-faint); cursor: pointer; border-radius: 4px; }
.yr-trace-waterfall__caret svg { width: 8px; height: 8px; fill: none; stroke: currentColor; stroke-width: 2; transition: transform 300ms cubic-bezier(.34,1.56,.64,1); }
.yr-trace-waterfall__caret[aria-expanded="true"] svg { transform: rotate(90deg); }
.yr-trace-waterfall__kind { flex: none; font-size: 9px; font-weight: 700; letter-spacing: .04em; padding: 1px 5px; border-radius: 5px; color: var(--c); background: color-mix(in srgb, var(--c) 15%, transparent); }
.yr-trace-waterfall__lane { position: relative; height: 100%; }
.yr-trace-waterfall__bar { position: absolute; top: 9px; height: 12px; min-width: 2px; border-radius: 4px; background: var(--c); }
.yr-trace-waterfall__bar[data-agent] { top: 12px; height: 6px; background: color-mix(in srgb, var(--c) 55%, transparent); }
.yr-trace-waterfall__bar[data-live] { background-image: linear-gradient(90deg, transparent, color-mix(in srgb, white 45%, transparent), transparent);
  background-size: 60px 100%; background-repeat: no-repeat; animation: yr-trace-waterfall-shine 1s linear infinite; }
.yr-trace-waterfall__seg { position: absolute; top: 8px; height: 14px; min-width: 2px; border-radius: 3px; background: var(--c); opacity: .9;
  box-shadow: 0 0 0 1.5px var(--surface); transform-origin: left center; animation: yr-trace-waterfall-fold 460ms cubic-bezier(.34,1.56,.64,1) both; animation-delay: calc(var(--i) * 40ms); }
.yr-trace-waterfall__row[data-slow] .yr-trace-waterfall__bar { box-shadow: 0 0 0 2px var(--surface), 0 0 0 3.5px var(--danger); }
.yr-trace-waterfall__slow { flex: none; font-size: 9px; font-weight: 700; letter-spacing: .04em; padding: 1px 5px; border-radius: 5px; color: var(--danger);
  background: color-mix(in srgb, var(--danger) 14%, transparent); animation: yr-trace-waterfall-pop 420ms cubic-bezier(.34,1.56,.64,1) both; }
.yr-trace-waterfall__num { text-align: right; font-family: var(--mono); font-variant-numeric: tabular-nums; color: var(--ink-dim); }
.yr-trace-waterfall__detail { display: grid; grid-template-columns: repeat(4, auto) 1fr; gap: 4px 22px; align-items: end; padding: 12px 16px; border-top: 1px solid var(--line);
  background: color-mix(in srgb, var(--ink) 2%, transparent); }
.yr-trace-waterfall__detail > div { display: grid; gap: 2px; }
.yr-trace-waterfall__detail span { font-size: 10px; color: var(--ink-faint); text-transform: uppercase; letter-spacing: .06em; }
.yr-trace-waterfall__detail b { font-family: var(--mono); font-weight: 500; font-size: 12px; }
.yr-trace-waterfall__share { height: 6px; border-radius: 6px; background: var(--track); overflow: hidden; align-self: center; }
.yr-trace-waterfall__share i { display: block; height: 100%; background: var(--accent); border-radius: inherit; transition: width 500ms cubic-bezier(.22,1,.36,1); }
.yr-trace-waterfall[data-reduced] * { animation: none; transition: none; }
@keyframes yr-trace-waterfall-in { from { opacity: 0; transform: translateY(-4px); } }
@keyframes yr-trace-waterfall-fold { from { opacity: 0; transform: translateY(10px) scaleX(.4); } }
@keyframes yr-trace-waterfall-pop { from { opacity: 0; transform: scale(.4); } }
@keyframes yr-trace-waterfall-pulse { 50% { opacity: .35; } }
@keyframes yr-trace-waterfall-shine { from { background-position: -60px 0; } to { background-position: calc(100% + 60px) 0; } }
@media (max-width: 600px) { .yr-trace-waterfall__grid { --name: 130px; --num: 48px; } .yr-trace-waterfall__detail { grid-template-columns: repeat(2, 1fr); } }
`;

export type Span = {
  id: string;
  parent?: string;
  kind: "llm" | "tool" | "agent";
  name: string;
  /** Milliseconds from the start of the run */
  start: number;
  end: number;
  model?: string;
  tokensIn?: number;
  tokensOut?: number;
  cost?: number;
};

export type TraceWaterfallProps = {
  title: string;
  spans: Span[];
  /** Current run clock in ms; spans after it are not drawn yet, running ones grow */
  now: number;
  /** Rendered at the right of the header, for example playback buttons */
  controls?: React.ReactNode;
  /** Branch ids to fold from outside; applied whenever the list changes, and the user can still toggle */
  fold?: string[];
  className?: string;
};

const KIND = { llm: { label: "LLM", c: "var(--accent)" }, tool: { label: "TOOL", c: "var(--ink-dim)" }, agent: { label: "AGENT", c: "var(--ok)" } };
const secs = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
const money = (n: number) => `$${n.toFixed(n < 0.1 ? 4 : 3)}`;

export function TraceWaterfall({ title, spans, now, controls, fold, className }: TraceWaterfallProps) {
  useCss("trace-waterfall", CSS);
  const reduced = useReducedMotion();
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const [sel, setSel] = useState<string | null>(null);
  const list = useRef<HTMLUListElement>(null);
  const foldKey = fold?.join();
  useEffect(() => { if (fold) setClosed(new Set(fold)); }, [foldKey]);

  const kids = (id?: string) => spans.filter((s) => s.parent === id);
  const depthOf = (s: Span): number => (s.parent ? 1 + depthOf(spans.find((p) => p.id === s.parent)!) : 0);
  // Tokens stream in over a running model call; a sub-agent adds up everything under it.
  const progress = (s: Span) => Math.max(0, Math.min(1, (now - s.start) / (s.end - s.start)));
  const usage = (s: Span): { tokens: number; cost: number } => {
    if (s.kind === "agent") return kids(s.id).reduce((a, k) => { const u = usage(k); return { tokens: a.tokens + u.tokens, cost: a.cost + u.cost }; }, { tokens: 0, cost: 0 });
    const p = progress(s);
    return { tokens: Math.round(((s.tokensIn ?? 0) + (s.tokensOut ?? 0)) * (p > 0 ? 0.3 + 0.7 * p : 0)), cost: (s.cost ?? 0) * p };
  };

  const end = Math.max(...spans.map((s) => s.end));
  const live = now < end;
  const scale = Math.max(3000, Math.min(end, now * 1.15)); // the axis grows with the run and settles on its full length
  const pct = (ms: number) => `${(Math.min(ms, scale) / scale) * 100}%`;

  const visible: Span[] = [];
  const walk = (parent?: string) => kids(parent).filter((s) => s.start <= now).sort((a, b) => a.start - b.start).forEach((s) => {
    visible.push(s);
    if (!closed.has(s.id)) walk(s.id);
  });
  walk();

  const leaves = (id: string): Span[] => kids(id).flatMap((k) => (k.kind === "agent" ? [k, ...leaves(k.id)] : [k]));
  // The slowest finished model or tool call gets a marker.
  const slowest = spans.filter((s) => s.kind !== "agent" && s.end <= now).sort((a, b) => (b.end - b.start) - (a.end - a.start))[0];

  const roots = kids(undefined);
  const total = roots.reduce((a, s) => { const u = usage(s); return { tokens: a.tokens + u.tokens, cost: a.cost + u.cost }; }, { tokens: 0, cost: 0 });
  const picked = visible.find((s) => s.id === sel) ?? visible[0];
  const toggle = (id: string, open?: boolean) => setClosed((c) => {
    const n = new Set(c);
    if (open ?? n.has(id)) n.delete(id); else n.add(id);
    return n;
  });
  const tickStep = scale > 8000 ? 2000 : 1000;

  const onKey = (e: React.KeyboardEvent) => {
    if (!picked) return;
    const i = visible.indexOf(picked);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setSel(visible[Math.max(0, Math.min(visible.length - 1, i + (e.key === "ArrowDown" ? 1 : -1)))].id); }
    else if (e.key === "ArrowRight" && kids(picked.id).length) toggle(picked.id, true);
    else if (e.key === "ArrowLeft") { if (kids(picked.id).length && !closed.has(picked.id)) toggle(picked.id, false); else if (picked.parent) setSel(picked.parent); }
  };
  useEffect(() => {
    if (typeof window !== "undefined" && window.self === window.top) {
      list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
    }
  }, [sel]);

  const pu = picked ? usage(picked) : null;
  return (
    <div className={cx("yr-trace-waterfall", className)} data-reduced={reduced ? "" : undefined}>
      <div className="yr-trace-waterfall__head">
        <div className="yr-trace-waterfall__title">
          <b>{title}</b>
          <span className="yr-trace-waterfall__state" data-live={live ? "" : undefined}>{live ? "Running" : "Finished"}</span>
        </div>
        <div className="yr-trace-waterfall__stat"><span>Elapsed</span><b>{secs(Math.min(now, end))}</b></div>
        <div className="yr-trace-waterfall__stat"><span>Tokens</span><b>{total.tokens.toLocaleString("en-US")}</b></div>
        <div className="yr-trace-waterfall__stat"><span>Cost</span><b>{money(total.cost)}</b></div>
        {controls}
      </div>
      <div className="yr-trace-waterfall__grid">
        <div className="yr-trace-waterfall__axis" aria-hidden="true">
          <span>Span</span>
          <span className="yr-trace-waterfall__ticks">
            {Array.from({ length: Math.floor(scale / tickStep) + 1 }, (_, i) => i * tickStep).filter((t) => t > 0).map((t) => <span key={t} style={{ left: pct(t) }}>{t / 1000}s</span>)}
          </span>
          <span>Tokens</span><span>Cost</span>
        </div>
        <ul ref={list} className="yr-trace-waterfall__rows" role="tree" aria-label="Spans of the run" tabIndex={0} onKeyDown={onKey}
          aria-activedescendant={picked ? `yr-trace-waterfall-${picked.id}` : undefined}>
          {visible.map((s) => {
            const u = usage(s), running = now < s.end, hasKids = kids(s.id).length > 0, folded = hasKids && closed.has(s.id);
            return (
              <li key={s.id} id={`yr-trace-waterfall-${s.id}`} role="treeitem" aria-selected={s === picked} aria-expanded={hasKids ? !closed.has(s.id) : undefined}
                aria-level={depthOf(s) + 1} data-slow={s === slowest ? "" : undefined} className="yr-trace-waterfall__row" onClick={() => setSel(s.id)} style={{ "--c": KIND[s.kind].c } as React.CSSProperties}>
                <span className="yr-trace-waterfall__name" style={{ "--depth": depthOf(s) } as React.CSSProperties}>
                  {hasKids ? (
                    <button type="button" className="yr-trace-waterfall__caret" tabIndex={-1} aria-expanded={!closed.has(s.id)} aria-label={`Show or hide spans under ${s.name}`}
                      onClick={(e) => { e.stopPropagation(); toggle(s.id); }}><svg viewBox="0 0 8 8"><path d="M2.5 1l3 3-3 3" /></svg></button>
                  ) : <span style={{ width: 14, flex: "none" }} />}
                  <span className="yr-trace-waterfall__kind">{KIND[s.kind].label}</span>
                  <span>{s.name}</span>
                  {s === slowest && <span className="yr-trace-waterfall__slow" title="Slowest call in this run">SLOWEST</span>}
                </span>
                <span className="yr-trace-waterfall__lane">
                  <span className="yr-trace-waterfall__bar" data-agent={s.kind === "agent" ? "" : undefined} data-live={running ? "" : undefined}
                    style={{ left: pct(s.start), width: `calc(${pct(Math.min(now, s.end))} - ${pct(s.start)})` }} title={`${s.name}, ${secs(s.end - s.start)}`} />
                  {folded && leaves(s.id).filter((k) => k.start <= now).map((k, i) => (
                    <span key={k.id} className="yr-trace-waterfall__seg" aria-hidden="true"
                      style={{ "--c": KIND[k.kind].c, "--i": i, left: pct(k.start), width: `calc(${pct(Math.min(now, k.end))} - ${pct(k.start)})` } as React.CSSProperties} />
                  ))}
                </span>
                <span className="yr-trace-waterfall__num">{u.tokens ? u.tokens.toLocaleString("en-US") : "–"}</span>
                <span className="yr-trace-waterfall__num">{u.cost ? money(u.cost) : "–"}</span>
              </li>
            );
          })}
        </ul>
      </div>
      {picked && pu && (
        <div className="yr-trace-waterfall__detail" aria-live="polite">
          <div><span>{KIND[picked.kind].label.toLowerCase()} span</span><b>{picked.model ?? picked.name}</b></div>
          <div><span>Duration</span><b>{now < picked.end ? `${secs(now - picked.start)} so far` : secs(picked.end - picked.start)}</b></div>
          <div><span>Tokens in / out</span><b>{picked.kind === "llm" ? `${picked.tokensIn?.toLocaleString("en-US")} / ${picked.tokensOut?.toLocaleString("en-US")}` : pu.tokens ? pu.tokens.toLocaleString("en-US") : "none"}</b></div>
          <div><span>Share of cost</span><b>{total.cost ? Math.round((pu.cost / total.cost) * 100) : 0}%</b></div>
          <div className="yr-trace-waterfall__share" aria-hidden="true"><i style={{ width: `${total.cost ? (pu.cost / total.cost) * 100 : 0}%` }} /></div>
        </div>
      )}
    </div>
  );
}

// Model calls priced at $3 per million input tokens and $15 per million output tokens.
const llm = (id: string, parent: string, name: string, start: number, end: number, tokensIn: number, tokensOut: number, model = "model-large"): Span =>
  ({ id, parent, kind: "llm", name, start, end, model, tokensIn, tokensOut, cost: (tokensIn * 3 + tokensOut * 15) / 1e6 });
const tool = (id: string, parent: string, name: string, start: number, end: number): Span => ({ id, parent, kind: "tool", name, start, end });
const RUN: Span[] = [
  { id: "root", kind: "agent", name: "Atlas: answer ticket 4821", start: 0, end: 9400 },
  llm("plan", "root", "Plan the steps", 0, 1300, 1820, 240),
  tool("tickets", "root", "search_tickets", 1300, 2100),
  tool("order", "root", "read_order", 1350, 1900),
  { id: "research", parent: "root", kind: "agent", name: "Researcher", start: 2100, end: 6200 },
  llm("queries", "research", "Draft search queries", 2150, 2900, 960, 120, "model-small"),
  tool("web", "research", "web_search", 2900, 4300),
  llm("summary", "research", "Summarize findings", 4300, 6100, 6400, 520),
  llm("reply", "root", "Write the reply", 6200, 8800, 8900, 610),
  tool("draft", "root", "save_draft", 8800, 9300),
];

const Play = () => <svg viewBox="0 0 14 14" aria-hidden="true"><path d="M4 2.5v9l7.5-4.5z" /></svg>;
const Pause = () => <svg viewBox="0 0 14 14" aria-hidden="true"><path d="M3.5 2.5h2.5v9H3.5zM8 2.5h2.5v9H8z" /></svg>;
const Again = () => <svg viewBox="0 0 14 14" aria-hidden="true" style={{ fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round" }}><path d="M11.5 7A4.5 4.5 0 1 1 7 2.5h2.5M8 .8l1.7 1.7L8 4.2" /></svg>;

export function Demo() {
  const reduced = useReducedMotion();
  const END = 9400;
  const [now, setNow] = useState(reduced ? END : 0);
  const [playing, setPlaying] = useState(!reduced);

  // Replays the run in real time, rests on the finished trace, then starts over.
  useEffect(() => {
    if (!playing || reduced) return;
    let raf = 0, last = performance.now();
    const tick = (t: number) => {
      const dt = t - last;
      last = t;
      setNow((n) => (n >= END + 3500 ? 0 : n + dt));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, reduced]);

  return (
    <TraceWaterfall title="Support run, Contoso" spans={RUN} now={Math.min(now, END)} fold={now > END + 900 ? ["research"] : []}
      controls={
        <div style={{ display: "flex", gap: 6 }}>
          <button type="button" className="yr-trace-waterfall__btn" aria-label={playing ? "Pause" : "Play"} onClick={() => setPlaying(!playing)} disabled={reduced}>{playing ? <Pause /> : <Play />}</button>
          <button type="button" className="yr-trace-waterfall__btn" aria-label="Replay from the start" onClick={() => setNow(reduced ? END : 0)}><Again /></button>
        </div>
      } />
  );
}
