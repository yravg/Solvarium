// Agent tree: who started whom – an orchestrator and its sub-agents as a live tree, with status, cost and time per card,
// costs rolling up each branch, and branches that fold to one line (by hand, or on their own once finished).
// Wide containers draw an org chart (first helpers side by side); narrow ones an indented tree.
import { useEffect, useId, useState } from "react";
import { useCss, useReducedMotion, cx } from "../_shared";

const CSS = `
.yr-agent-tree { --rail: color-mix(in srgb, var(--accent) 60%, transparent); container-type: inline-size; width: 100%;
  font-family: var(--font); color: var(--ink); }
.yr-agent-tree__head { display: flex; align-items: center; flex-wrap: wrap; gap: 6px 14px; padding: 2px 2px 16px; font-size: 13px; }
.yr-agent-tree__title { display: flex; align-items: center; gap: 8px; font-size: 14px; font-weight: 600; flex: 1; }
.yr-agent-tree__title svg { color: var(--accent); }
.yr-agent-tree__count { color: var(--ink-faint); }
.yr-agent-tree__run { color: var(--accent); font-weight: 500; }
.yr-agent-tree__failed { font: 600 12px var(--font); display: inline-flex; align-items: center; gap: 3px; padding: 2px 7px; border-radius: 6px; cursor: pointer;
  color: var(--danger); background: color-mix(in srgb, var(--danger) 13%, transparent); border: 1px solid color-mix(in srgb, var(--danger) 35%, transparent); }
.yr-agent-tree__failed:hover { background: color-mix(in srgb, var(--danger) 20%, transparent); }
.yr-agent-tree__sum { font: 600 13px var(--mono); font-variant-numeric: tabular-nums; }
.yr-agent-tree__body { overflow-x: auto; padding: 2px 2px 10px; }
.yr-agent-tree__ul { list-style: none; margin: 0; padding: 0; }
.yr-agent-tree__li { position: relative; }
.yr-agent-tree__card { position: relative; box-sizing: border-box; width: 100%; padding: 10px 12px; border-radius: 12px; border: 1px solid var(--line);
  background: var(--surface); box-shadow: 0 1px 2px rgba(0,0,0,.05); animation: yr-agent-tree-in 460ms cubic-bezier(.22,1,.36,1) both;
  transition: border-color 300ms, box-shadow 300ms; }
@keyframes yr-agent-tree-in { from { opacity: 0; transform: translateY(-6px) scale(.96); } }
.yr-agent-tree__card:focus-visible, .yr-agent-tree__tog:focus-visible, .yr-agent-tree__failed:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.yr-agent-tree__card[data-s="running"] { border-color: color-mix(in srgb, var(--accent) 40%, var(--line)); }
.yr-agent-tree__card[data-s="failed"] { border-color: color-mix(in srgb, var(--danger) 45%, var(--line)); }
/* the dot the branch line leaves from */
.yr-agent-tree__card[data-open]::after { content: ""; position: absolute; left: 9px; bottom: -5px; width: 7px; height: 7px; border-radius: 50%;
  border: 1.5px solid var(--accent); background: var(--canvas, var(--surface)); z-index: 1; }
.yr-agent-tree__top { display: grid; grid-template-columns: auto 1fr auto; gap: 9px; align-items: start; }
.yr-agent-tree__glyph { width: 22px; height: 22px; display: grid; place-items: center; margin-top: 1px; color: var(--ink-dim); }
.yr-agent-tree__glyph[data-g="spark"] { color: var(--warn); }
.yr-agent-tree__glyph[data-g="star"] { color: var(--accent); }
.yr-agent-tree__who { min-width: 0; line-height: 1.25; }
.yr-agent-tree__who b { display: block; font-size: 13.5px; font-weight: 650; }
.yr-agent-tree__who small { display: block; font-size: 11.5px; color: var(--ink-faint); }
.yr-agent-tree__pill { display: inline-flex; align-items: center; gap: 5px; padding: 2px 7px; border-radius: 6px; font-size: 11.5px; font-weight: 600; white-space: nowrap;
  color: var(--ink-dim); background: color-mix(in srgb, var(--ink) 7%, transparent); }
.yr-agent-tree__pill[data-s="running"] { color: var(--accent); background: color-mix(in srgb, var(--accent) 14%, transparent); }
.yr-agent-tree__pill[data-s="done"] { color: var(--ok); background: color-mix(in srgb, var(--ok) 14%, transparent); }
.yr-agent-tree__pill[data-s="failed"] { color: var(--danger); background: color-mix(in srgb, var(--danger) 14%, transparent); }
.yr-agent-tree__pill[data-s="waiting"] { color: var(--warn); background: color-mix(in srgb, var(--warn) 15%, transparent); }
.yr-agent-tree__spin { width: 8px; height: 8px; border-radius: 50%; border: 1.5px solid currentColor; border-right-color: transparent;
  animation: yr-agent-tree-spin 800ms linear infinite; }
@keyframes yr-agent-tree-spin { to { transform: rotate(360deg); } }
.yr-agent-tree__task { display: flex; align-items: flex-start; gap: 7px; margin-top: 8px; font-size: 12.5px; line-height: 1.4; color: var(--ink-dim); }
.yr-agent-tree__tools { display: inline-flex; gap: 2px; flex: none; margin-top: 2px; }
.yr-agent-tree__tool { width: 14px; height: 14px; border-radius: 4px; display: grid; place-items: center; color: var(--ink-dim);
  background: color-mix(in srgb, var(--ink) 8%, transparent); }
.yr-agent-tree__foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 8px; min-height: 20px;
  font: 12px var(--mono); color: var(--ink-faint); font-variant-numeric: tabular-nums; }
.yr-agent-tree__foot b { color: var(--ink); font-weight: 600; }
.yr-agent-tree__tog { font: 600 11.5px var(--font); display: inline-flex; align-items: center; gap: 3px; padding: 2px 5px; border: 0; border-radius: 6px;
  background: transparent; color: var(--ink-dim); cursor: pointer; }
.yr-agent-tree__tog:hover { background: color-mix(in srgb, var(--ink) 8%, transparent); color: var(--ink); }
.yr-agent-tree__tog svg { transition: transform 240ms cubic-bezier(.22,1,.36,1); }
.yr-agent-tree__tog[aria-expanded="false"] svg { transform: rotate(-90deg); }
.yr-agent-tree__roll { display: inline-flex; height: 1.3em; line-height: 1.3em; overflow: hidden; vertical-align: bottom; }
.yr-agent-tree__col { display: flex; flex-direction: column; transition: transform 420ms cubic-bezier(.22,1,.36,1); }

/* indented tree: a rail from the parent's dot, an elbow into each helper */
.yr-agent-tree__ul .yr-agent-tree__ul { margin-left: 13px; padding-left: 20px; }
.yr-agent-tree__ul .yr-agent-tree__ul > .yr-agent-tree__li { padding-top: 12px; }
.yr-agent-tree__ul .yr-agent-tree__ul > .yr-agent-tree__li::before { content: ""; position: absolute; left: -20px; top: 0; width: 15px; height: 32px;
  border-left: 1.5px solid var(--rail); border-bottom: 1.5px solid var(--rail); border-bottom-left-radius: 10px;
  animation: yr-agent-tree-draw 360ms ease-out both; transform-origin: top; }
.yr-agent-tree__ul .yr-agent-tree__ul > .yr-agent-tree__li:not(:last-child)::after { content: ""; position: absolute; left: -20px; top: 0; bottom: 0;
  border-left: 1.5px solid var(--rail); }
@keyframes yr-agent-tree-draw { from { transform: scaleY(0); } }

/* org chart: the first helpers side by side under the root, deeper helpers stacked under their parent */
@container (min-width: 720px) {
  .yr-agent-tree__root { display: flex; flex-direction: column; align-items: center; }
  .yr-agent-tree__root > .yr-agent-tree__card { width: 264px; }
  .yr-agent-tree__root > .yr-agent-tree__card[data-open]::after { left: calc(50% - 5px); }
  .yr-agent-tree .yr-agent-tree__ul.yr-agent-tree__row { display: flex; justify-content: center; margin: 0; padding: 14px 0 0; position: relative; }
  .yr-agent-tree__row::before { content: ""; position: absolute; left: 50%; top: 0; height: 14px; border-left: 1.5px solid var(--rail); }
  .yr-agent-tree .yr-agent-tree__ul.yr-agent-tree__row > .yr-agent-tree__li { flex: none; width: 236px; padding: 14px 9px 0; }
  .yr-agent-tree .yr-agent-tree__ul.yr-agent-tree__row > .yr-agent-tree__li::before { left: 0; right: 50%; width: auto; height: 0; border: 0; border-top: 1.5px solid var(--rail); border-radius: 0; animation: none; }
  .yr-agent-tree .yr-agent-tree__ul.yr-agent-tree__row > .yr-agent-tree__li::after { content: ""; left: 50%; right: 0; top: 0; bottom: auto; height: 14px;
    border-left: 1.5px solid var(--rail); border-top: 1.5px solid var(--rail); }
  .yr-agent-tree .yr-agent-tree__ul.yr-agent-tree__row > .yr-agent-tree__li:first-child::before { border-top: 0; }
  .yr-agent-tree .yr-agent-tree__ul.yr-agent-tree__row > .yr-agent-tree__li:first-child::after { border-top-left-radius: 10px; }
  .yr-agent-tree .yr-agent-tree__ul.yr-agent-tree__row > .yr-agent-tree__li:last-child:not(:first-child)::before { height: 14px; border-right: 1.5px solid var(--rail); border-top-right-radius: 10px; }
  .yr-agent-tree .yr-agent-tree__ul.yr-agent-tree__row > .yr-agent-tree__li:last-child:not(:first-child)::after { content: none; }
}
.yr-agent-tree.is-reduced *, .yr-agent-tree.is-reduced *::before, .yr-agent-tree.is-reduced *::after { transition: none !important; animation: none !important; }
`;

export type TreeAgent = {
  id: string;
  parent: string | null;
  name: string;
  task: string;
  status: "running" | "waiting" | "done" | "failed";
  /** Cost in dollars spent by this agent alone */
  cost: number;
  start: number;
  end?: number;
  /** Model name shown under the agent's name */
  model?: string;
  /** Mark beside the name */
  glyph?: "spark" | "star" | "knot";
  /** Tools the agent uses, shown as small marks before its task */
  tools?: ("docs" | "sheet" | "code" | "web" | "mail")[];
};
export type AgentTreeProps = {
  agents: TreeAgent[]; now: number; title?: string;
  /** Fold a branch to one line on its own once it is done; a click still overrides */
  autoFold?: boolean;
};

const usd = (n: number) => `$${n.toFixed(2)}`;
const secs = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`;
};
const LABEL = { running: "Running", waiting: "Waiting", done: "Done", failed: "Failed" };

const svg = (d: string, size = 10) => (
  <svg width={size} height={size} viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);
const GLYPH = {
  spark: <svg width="16" height="16" viewBox="0 0 16 16" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M8 1.5v13M1.5 8h13M3.4 3.4l9.2 9.2M12.6 3.4l-9.2 9.2" /></svg>,
  star: <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 1c.5 3.6 2.4 5.5 7 7-4.6 1.5-6.5 3.4-7 7-.5-3.6-2.4-5.5-7-7 4.6-1.5 6.5-3.4 7-7Z" /></svg>,
  knot: <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M8 1.5 13.6 4.7v6.6L8 14.5l-5.6-3.2V4.7Z" /><circle cx="8" cy="8" r="1.8" /></svg>,
};
const TOOL = {
  docs: svg("M2.5 1.5h3.5l1.5 1.5v5.5h-5zM4 4.5h2M4 6h2"),
  sheet: svg("M1.5 2h7v6h-7zM1.5 4.5h7M4.5 2v6"),
  code: svg("M3.5 2.5 1.5 5l2 2.5M6.5 2.5l2 2.5-2 2.5"),
  web: svg("M5 1.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 1 0 0-7M1.5 5h7M5 1.5c-1.3 1.8-1.3 5.2 0 7M5 1.5c1.3 1.8 1.3 5.2 0 7"),
  mail: svg("M1.5 2.5h7v5h-7zM1.5 2.5 5 5.5l3.5-3"),
};
const PILL = {
  running: <span className="yr-agent-tree__spin" aria-hidden="true" />,
  waiting: svg("M5 2v3l2 1.5"),
  done: svg("M2 5.2 4.2 7.4 8 2.8"),
  failed: svg("M5 1.5 9 8.5H1zM5 4.2v2"),
};
const CHEV = <svg width="9" height="9" viewBox="0 0 10 10" aria-hidden="true"><path d="M2 3.5 5 6.5 8 3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>;

function Roll({ text }: { text: string }) {
  return (
    <span className="yr-agent-tree__roll" aria-hidden="true">
      {[...text].map((c, i) => /\d/.test(c) ? (
        <span key={text.length - i} className="yr-agent-tree__col" style={{ transform: `translateY(${-Number(c) * 1.3}em)` }}>
          {"0123456789".split("").map((x) => <span key={x}>{x}</span>)}
        </span>
      ) : <span key={text.length - i}>{c}</span>)}
    </span>
  );
}

export function AgentTree({ agents, now, title = "Agents", autoFold = false }: AgentTreeProps) {
  useCss("agent-tree", CSS);
  const reduced = useReducedMotion();
  const uid = useId();
  const [pick, setPick] = useState<Record<string, boolean>>({});
  const kids = (id: string) => agents.filter((a) => a.parent === id);
  const branch = (id: string): number => agents.find((a) => a.id === id)!.cost + kids(id).reduce((s, k) => s + branch(k.id), 0);
  const below = (id: string): TreeAgent[] => kids(id).flatMap((k) => [k, ...below(k.id)]);
  // The root stays open: folding it would hide the whole run.
  const isOpen = (a: TreeAgent) => pick[a.id] ?? !(autoFold && a.parent && a.status === "done");
  const failed = agents.filter((a) => a.status === "failed");
  const running = agents.filter((a) => a.status === "running").length;
  const cardId = (id: string) => `${uid}-${id}`;

  // Show the first failed agent: open every branch above it, then move focus to its card.
  const showFailed = () => {
    const f = failed[0];
    const up: Record<string, boolean> = {};
    for (let p = f.parent; p; p = agents.find((a) => a.id === p)?.parent ?? null) up[p] = true;
    setPick((s) => ({ ...s, ...up }));
    requestAnimationFrame(() => document.getElementById(cardId(f.id))?.focus());
  };

  const node = (a: TreeAgent, depth: number) => {
    const ch = kids(a.id);
    const open = isOpen(a);
    const total = branch(a.id);
    const time = secs((a.end ?? now) - a.start);
    return (
      <li key={a.id} className={cx("yr-agent-tree__li", depth === 0 && "yr-agent-tree__root")}>
        <div className="yr-agent-tree__card" id={cardId(a.id)} tabIndex={-1} data-s={a.status} data-open={ch.length && open ? "" : undefined}>
          <div className="yr-agent-tree__top">
            <span className="yr-agent-tree__glyph" data-g={a.glyph ?? "knot"}>{GLYPH[a.glyph ?? "knot"]}</span>
            <span className="yr-agent-tree__who"><b>{a.name}</b>{a.model && <small>{a.model}</small>}</span>
            <span className="yr-agent-tree__pill" data-s={a.status}>{PILL[a.status]}{LABEL[a.status]}</span>
          </div>
          <div className="yr-agent-tree__task">
            {a.tools && a.tools.length > 0 && (
              <span className="yr-agent-tree__tools" aria-label={`Uses ${a.tools.join(", ")}`}>
                {a.tools.map((t) => <span key={t} className="yr-agent-tree__tool">{TOOL[t]}</span>)}
              </span>
            )}
            <span>{a.task}</span>
          </div>
          <div className="yr-agent-tree__foot">
            <span aria-label={`${ch.length ? `Branch ${usd(total)}, own ${usd(a.cost)}` : usd(a.cost)}, ${time}`}>
              <b><Roll text={usd(total)} /></b> · <span aria-hidden="true">{time}</span>
            </span>
            {ch.length > 0 && (
              <button type="button" className="yr-agent-tree__tog" aria-expanded={open}
                aria-label={`${open ? "Fold" : "Unfold"} ${a.name}'s ${below(a.id).length} sub-agents`}
                onClick={() => setPick((p) => ({ ...p, [a.id]: !open }))}>
                {open ? ch.length : `+${below(a.id).length}`}{CHEV}
              </button>
            )}
          </div>
        </div>
        {ch.length > 0 && open && (
          <ul className={cx("yr-agent-tree__ul", depth === 0 && "yr-agent-tree__row")}>{ch.map((k) => node(k, depth + 1))}</ul>
        )}
      </li>
    );
  };

  const roots = agents.filter((a) => !a.parent);
  return (
    <div className={cx("yr-agent-tree", reduced && "is-reduced")}>
      <div className="yr-agent-tree__head">
        <span className="yr-agent-tree__title">
          <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 1c.5 3.6 2.4 5.5 7 7-4.6 1.5-6.5 3.4-7 7-.5-3.6-2.4-5.5-7-7 4.6-1.5 6.5-3.4 7-7Z" /></svg>
          {title}
        </span>
        <span role="status" style={{ display: "contents" }}>
          <span className="yr-agent-tree__count">{agents.length} agents</span>
          {running > 0 && <span className="yr-agent-tree__run">{running} running</span>}
        </span>
        {failed.length > 0 && (
          <button type="button" className="yr-agent-tree__failed" onClick={showFailed} aria-label={`${failed.length} failed, show the first one`}>
            {failed.length} failed{CHEV}
          </button>
        )}
        <span className="yr-agent-tree__sum" aria-label={`Total ${usd(roots.reduce((s, r) => s + branch(r.id), 0))}`}>
          <Roll text={usd(roots.reduce((s, r) => s + branch(r.id), 0))} />
        </span>
      </div>
      <div className="yr-agent-tree__body">
        <ul className="yr-agent-tree__ul">{roots.map((r) => node(r, 0))}</ul>
      </div>
    </div>
  );
}

// Demo: one scripted run that replays. Times in ms from the start, rate in dollars per second.
type Step = Omit<TreeAgent, "status" | "cost" | "start" | "end"> & { at: number; until: number; rate: number; fails?: boolean };
const RUN: Step[] = [
  { id: "o", parent: null, name: "Orchestrator", model: "Opus 5.5", glyph: "spark", tools: ["mail", "docs"], task: "Answer the Northwind audit request", at: 0, until: 29000, rate: 0.012 },
  { id: "r", parent: "o", name: "Reader", model: "Sonnet 5.5", glyph: "spark", tools: ["docs", "sheet"], task: "Pull every vendor contract signed in Q3", at: 1200, until: 14000, rate: 0.006 },
  { id: "a", parent: "o", name: "Analyst", model: "Sonnet 5.5", glyph: "spark", tools: ["sheet"], task: "Reconcile Q3 invoices against the ledger", at: 2600, until: 19000, rate: 0.007 },
  { id: "c", parent: "o", name: "Coder", model: "Haiku 5.5", glyph: "star", tools: ["code", "web"], task: "Patch the export script for the auditors", at: 4000, until: 25000, rate: 0.004 },
  { id: "s1", parent: "r", name: "Scout", model: "Haiku 5.5", glyph: "star", tools: ["web", "docs"], task: "Search the contract archive", at: 5000, until: 10500, rate: 0.003 },
  { id: "s2", parent: "r", name: "Scout", model: "Haiku 5.5", glyph: "star", tools: ["docs"], task: "Find the signed amendments", at: 6400, until: 12500, rate: 0.003 },
  { id: "t1", parent: "c", name: "Tester", model: "Haiku 5.5", glyph: "knot", tools: ["code"], task: "Run the export tests", at: 9000, until: 15500, rate: 0.002, fails: true },
  { id: "t2", parent: "c", name: "Tester", model: "Haiku 5.5", glyph: "knot", tools: ["code"], task: "Rerun them with the fixed fixture", at: 16500, until: 23000, rate: 0.002 },
  { id: "w", parent: "o", name: "Writer", model: "Sonnet 5.5", glyph: "spark", tools: ["mail", "docs"], task: "Draft the reply to the auditors", at: 23500, until: 28000, rate: 0.005 },
];
const LOOP = 34000;

function at(t: number, base: number): TreeAgent[] {
  return RUN.filter((s) => s.at <= t).map(({ at: from, until, rate, fails, ...s }) => {
    const over = t >= until;
    return { ...s, status: over ? (fails ? "failed" : "done") : "running", cost: (rate * (Math.min(t, until) - from)) / 1000,
      start: base + from, end: over ? base + until : undefined };
  });
}

export function Demo() {
  const reduced = useReducedMotion();
  const [clock, setClock] = useState(() => ({ base: Date.now() - 2500, now: Date.now() }));
  useEffect(() => {
    if (reduced) return;
    const t = setInterval(() => setClock((c) => {
      const now = Date.now();
      return now - c.base > LOOP ? { base: now, now } : { ...c, now };
    }), 250);
    return () => clearInterval(t);
  }, [reduced]);
  // Reduced motion: one still frame mid-run, with a folded branch and a failed test.
  const t = reduced ? 16000 : clock.now - clock.base;
  const base = reduced ? 0 : clock.base;
  return <AgentTree key={reduced ? "still" : String(clock.base)} agents={at(t, base)} now={base + t} autoFold />;
}
