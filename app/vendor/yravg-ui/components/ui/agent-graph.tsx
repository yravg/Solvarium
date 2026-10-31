// Agent graph: agents and the tools they call as a living network – a pulse travels each link for every call and its answer, busy links thicken, working agents breathe and turn amber when they need you.
import { useEffect, useRef, useState } from "react";
import { useCss, useReducedMotion, cx } from "../_shared";

const CSS = `
.yr-agent-graph { width: 100%; max-width: 680px; font-family: var(--font); color: var(--ink); background: var(--surface);
  border: 1px solid var(--line); border-radius: 18px; overflow: hidden; box-shadow: 0 24px 48px -32px rgba(0,0,0,.45); }
.yr-agent-graph__head { display: flex; align-items: center; gap: 10px; padding: 12px 16px; border-bottom: 1px solid var(--line); }
.yr-agent-graph__title { font-size: 14px; font-weight: 600; flex: 1; }
.yr-agent-graph__rate { font: 12px var(--mono); color: var(--ink-dim); }
.yr-agent-graph__btn { font: inherit; font-size: 12px; padding: 5px 10px; border-radius: 8px; border: 1px solid var(--line); background: transparent;
  color: var(--ink); cursor: pointer; transition: background 160ms, transform 160ms cubic-bezier(.34,1.56,.64,1); }
.yr-agent-graph__btn:hover { background: color-mix(in srgb, var(--ink) 6%, transparent); }
.yr-agent-graph__btn:active { transform: scale(.96); }
.yr-agent-graph__btn:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.yr-agent-graph svg { display: block; width: 100%; height: auto; }
.yr-agent-graph__link { fill: none; stroke: color-mix(in srgb, var(--ink) 22%, transparent); stroke-linecap: round;
  transition: stroke-width 700ms cubic-bezier(.22,1,.36,1), stroke 300ms, opacity 300ms; }
.yr-agent-graph__link[data-hot] { stroke: color-mix(in srgb, var(--accent) 60%, transparent); }
.yr-agent-graph__link[data-dim] { opacity: .2; }
.yr-agent-graph__pulse { fill: var(--accent); filter: drop-shadow(0 0 4px var(--accent)); }
.yr-agent-graph__pulse--back { fill: var(--ok); filter: drop-shadow(0 0 4px var(--ok)); }
.yr-agent-graph__node { cursor: pointer; outline: none; transition: opacity 300ms; }
.yr-agent-graph__node[data-dim] { opacity: .35; }
.yr-agent-graph__shape { fill: var(--surface); stroke: var(--line-strong); stroke-width: 1.5; transition: stroke 300ms, filter 300ms; }
.yr-agent-graph__node:hover .yr-agent-graph__shape { stroke: var(--ink-dim); }
.yr-agent-graph__node:focus-visible .yr-agent-graph__shape { stroke: var(--accent); stroke-width: 3; }
.yr-agent-graph__node[data-busy] .yr-agent-graph__shape { stroke: var(--accent); filter: drop-shadow(0 0 8px color-mix(in srgb, var(--accent) 70%, transparent)); }
.yr-agent-graph__breath { transform-box: fill-box; transform-origin: center; }
.yr-agent-graph__node[data-busy] .yr-agent-graph__breath { animation: yr-agent-graph-breathe 2.4s ease-in-out infinite; }
@keyframes yr-agent-graph-breathe { 50% { transform: scale(1.045); } }
.yr-agent-graph__node[data-need] .yr-agent-graph__shape { stroke: var(--warn); fill: color-mix(in srgb, var(--warn) 14%, var(--surface));
  filter: drop-shadow(0 0 10px color-mix(in srgb, var(--warn) 60%, transparent)); }
.yr-agent-graph__node[data-need] .yr-agent-graph__badge { fill: var(--warn); }
.yr-agent-graph__node[data-need] .yr-agent-graph__ring { stroke: var(--warn); animation: yr-agent-graph-ring 1.4s cubic-bezier(.22,1,.36,1) infinite; }
.yr-agent-graph__node[data-need] .yr-agent-graph__sub { fill: var(--warn); }
.yr-agent-graph__ask { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; padding: 9px 16px; font-size: 13px; border-bottom: 1px solid var(--line);
  background: color-mix(in srgb, var(--warn) 12%, transparent); animation: yr-agent-graph-in 380ms cubic-bezier(.22,1,.36,1); }
.yr-agent-graph__ask b { font-weight: 600; }
.yr-agent-graph__ask span { flex: 1; min-width: 160px; }
.yr-agent-graph__btn--go { background: var(--accent); border-color: var(--accent); color: var(--on-accent, #fff); }
.yr-agent-graph__btn--go:hover { background: color-mix(in srgb, var(--accent) 85%, var(--ink)); }
.yr-agent-graph__ring { fill: none; stroke: var(--accent); opacity: 0; transform-box: fill-box; transform-origin: center; }
.yr-agent-graph__node[data-busy] .yr-agent-graph__ring { animation: yr-agent-graph-ring 1.4s cubic-bezier(.22,1,.36,1) infinite; }
@keyframes yr-agent-graph-ring { from { opacity: .7; transform: scale(1); } to { opacity: 0; transform: scale(1.35); } }
.yr-agent-graph__badge { fill: color-mix(in srgb, var(--accent) 18%, var(--surface)); }
.yr-agent-graph__label { fill: var(--ink); font: 600 13px var(--font); }
.yr-agent-graph__sub { fill: var(--ink-faint); font: 11px var(--mono); }
.yr-agent-graph__letter { fill: var(--ink); font: 700 12px var(--font); }
.yr-agent-graph__log { border-top: 1px solid var(--line); padding: 10px 16px 12px; display: grid; gap: 4px; min-height: 88px; }
.yr-agent-graph__row { font: 12px var(--mono); color: var(--ink-dim); display: flex; gap: 8px; white-space: nowrap; overflow: hidden; animation: yr-agent-graph-in 420ms cubic-bezier(.22,1,.36,1); }
.yr-agent-graph__row b { color: var(--ink); font-weight: 600; }
.yr-agent-graph__row span:last-child { margin-left: auto; color: var(--ink-faint); }
@keyframes yr-agent-graph-in { from { opacity: 0; transform: translateY(-6px); } }
.yr-agent-graph.is-reduced .yr-agent-graph__pulse { display: none; }
.yr-agent-graph.is-reduced *, .yr-agent-graph.is-reduced { transition: none !important; animation: none !important; }
`;

/** ask: a call that needs a person's approval first; the agent turns amber and waits */
export type GraphAgent = { id: string; name: string; tools: string[]; ask?: { tool: string; text: string } };
export type GraphTool = { id: string; name: string; sample: string };
export type AgentGraphProps = { title: string; agents: GraphAgent[]; tools: GraphTool[] };

type Pulse = { id: number; a: string; t: string; back: boolean };
type Call = { id: number; a: string; t: string; at: number; ms: number };

const W = 600, H = 330, AX = 120, TX = 470, FLIGHT = 650;

export function AgentGraph({ title, agents, tools }: AgentGraphProps) {
  useCss("agent-graph", CSS);
  const reduced = useReducedMotion();
  const [paused, setPaused] = useState(false);
  const [pulses, setPulses] = useState<Pulse[]>([]);
  const [busy, setBusy] = useState<Record<string, number>>({});
  const [calls, setCalls] = useState<Call[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const [sel, setSel] = useState<string | null>(null);
  const [need, setNeed] = useState<string | null>(null);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const seq = useRef(0);

  const ay = (i: number) => (H / (agents.length + 1)) * (i + 1);
  const ty = (i: number) => (H / (tools.length + 1)) * (i + 1);
  const ap = Object.fromEntries(agents.map((a, i) => [a.id, ay(i)]));
  const tp = Object.fromEntries(tools.map((t, i) => [t.id, ty(i)]));
  const path = (a: string, t: string, back = false) => {
    const [x1, y1, x2, y2] = back ? [TX - 14, tp[t], AX + 54, ap[a]] : [AX + 54, ap[a], TX - 14, tp[t]];
    const mx = (x1 + x2) / 2;
    return `M${x1} ${y1} C${mx} ${y1} ${mx} ${y2} ${x2} ${y2}`;
  };

  const later = (fn: () => void, ms: number) => {
    const t = setTimeout(() => { timers.current.delete(t); fn(); }, ms);
    timers.current.add(t);
  };
  const bump = (keys: string[], d: number) => setBusy((b) => {
    const n = { ...b };
    for (const k of keys) n[k] = (n[k] ?? 0) + d;
    return n;
  });

  const fire = (a: string, t?: string) => {
    const agent = agents.find((x) => x.id === a)!;
    const tool = t ?? agent.tools[Math.floor(Math.random() * agent.tools.length)];
    const id = ++seq.current, work = 250 + Math.random() * 700;
    bump([a, tool], 1);
    setPulses((p) => [...p, { id, a, t: tool, back: false }]);
    later(() => setPulses((p) => p.map((x) => (x.id === id ? { ...x, back: true } : x))), FLIGHT + work);
    later(() => {
      setPulses((p) => p.filter((x) => x.id !== id));
      bump([a, tool], -1);
      setCalls((c) => [{ id, a, t: tool, at: Date.now(), ms: Math.round(work + FLIGHT * 2) }, ...c].slice(0, 60));
    }, FLIGHT * 2 + work);
  };

  const needRef = useRef(need);
  needRef.current = need;
  const askers = agents.filter((a) => a.ask);
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 1000);
    if (paused || reduced) return () => clearInterval(tick);
    const loop = setInterval(() => {
      // Bursty traffic: one agent is usually busier than the rest; an agent waiting for you makes no calls.
      const r = Math.random();
      const a = agents[r < 0.5 ? 0 : Math.floor(Math.random() * agents.length)].id;
      if (a !== needRef.current) fire(a);
    }, 520);
    // every few seconds an agent stops to ask before a sensitive call
    const asking = setInterval(() => { if (!needRef.current && askers.length) setNeed(askers[Math.floor(Math.random() * askers.length)].id); }, 7000);
    return () => { clearInterval(tick); clearInterval(loop); clearInterval(asking); };
  }, [paused, reduced]);

  // reduced motion: no traffic, but show the waiting state once so it can be answered
  useEffect(() => { if (reduced && askers[0]) setNeed(askers[0].id); }, [reduced]);

  // the demo answers for you after a while so the loop keeps moving
  useEffect(() => {
    if (!need || paused || reduced) return;
    const t = setTimeout(() => answer(true), 4800);
    return () => clearTimeout(t);
  }, [need, paused, reduced]);

  const answer = (ok: boolean) => {
    const a = agents.find((x) => x.id === needRef.current);
    setNeed(null);
    if (ok && a?.ask) fire(a.id, a.ask.tool);
  };
  const asker = agents.find((a) => a.id === need);

  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const recent = calls.filter((c) => now - c.at < 8000);
  const weight = (a: string, t: string) => recent.filter((c) => c.a === a && c.t === t).length;
  const related = (a: string, t: string) => !sel || sel === a || sel === t;
  const nodeOn = (id: string) => !sel || id === sel || agents.some((a) => (a.id === sel && a.tools.includes(id)) || (a.id === id && a.tools.includes(sel)));
  const name = (id: string) => [...agents, ...tools].find((x) => x.id === id)?.name ?? id;
  const log = calls.filter((c) => !sel || c.a === sel || c.t === sel).slice(0, 3);
  const pick = (id: string) => setSel((s) => (s === id ? null : id));
  const key = (id: string) => (e: React.KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(id); }
    if (e.key === "Escape") setSel(null);
  };

  return (
    <div className={cx("yr-agent-graph", reduced && "is-reduced")}>
      <div className="yr-agent-graph__head">
        <span className="yr-agent-graph__title">{title}</span>
        <span className="yr-agent-graph__rate" aria-live="off">{Math.round((recent.length / 8) * 60)} calls/min</span>
        {sel && agents.some((a) => a.id === sel) && (
          <button type="button" className="yr-agent-graph__btn" onClick={() => fire(sel)}>Send a test call</button>
        )}
        <button type="button" className="yr-agent-graph__btn" aria-pressed={paused} onClick={() => setPaused((p) => !p)}>{paused ? "Resume" : "Pause"}</button>
      </div>
      {asker?.ask && (
        <div className="yr-agent-graph__ask" role="alert">
          <span><b>{asker.name} needs you:</b> {asker.ask.text}</span>
          <button type="button" className="yr-agent-graph__btn yr-agent-graph__btn--go" onClick={() => answer(true)}>Approve</button>
          <button type="button" className="yr-agent-graph__btn" onClick={() => answer(false)}>Deny</button>
        </div>
      )}
      <svg viewBox={`0 0 ${W} ${H}`} role="group" aria-label="Agents and their tools. Select a node to focus its links.">
        {agents.flatMap((a) => a.tools.map((t) => {
          const w = weight(a.id, t);
          return <path key={a.id + t} className="yr-agent-graph__link" d={path(a.id, t)} style={{ strokeWidth: Math.min(1.5 + w * 1.3, 8) }}
            data-hot={w > 0 || undefined} data-dim={!related(a.id, t) || undefined} />;
        }))}
        {pulses.map((p) => (
          <circle key={`${p.id}${p.back}`} r={p.back ? 4 : 5} className={cx("yr-agent-graph__pulse", p.back && "yr-agent-graph__pulse--back")}>
            <animateMotion ref={(el) => { el?.beginElement(); }} begin="indefinite" dur={`${FLIGHT}ms`} fill="freeze"
              keyPoints="0;1" keyTimes="0;1" calcMode="spline" keySplines=".45 0 .25 1" path={path(p.a, p.t, p.back)} />
          </circle>
        ))}
        {agents.map((a) => (
          <g key={a.id} className="yr-agent-graph__node" tabIndex={0} role="button" aria-pressed={sel === a.id}
            aria-label={`${a.name}, ${need === a.id ? "needs your approval" : busy[a.id] ? `${busy[a.id]} calls running` : "idle"}`}
            data-busy={busy[a.id] ? "" : undefined} data-need={need === a.id || undefined} data-dim={!nodeOn(a.id) || undefined} onClick={() => pick(a.id)} onKeyDown={key(a.id)}>
            <rect className="yr-agent-graph__ring" x={AX - 62} y={ap[a.id] - 22} width="124" height="44" rx="14" />
            <g className="yr-agent-graph__breath">
              <rect className="yr-agent-graph__shape" x={AX - 62} y={ap[a.id] - 22} width="124" height="44" rx="14" />
              <circle className="yr-agent-graph__badge" cx={AX - 38} cy={ap[a.id]} r="13" />
              <text className="yr-agent-graph__letter" x={AX - 38} y={ap[a.id] + 4} textAnchor="middle">{a.name[0]}</text>
              <text className="yr-agent-graph__label" x={AX - 18} y={ap[a.id] - 2}>{a.name}</text>
              <text className="yr-agent-graph__sub" x={AX - 18} y={ap[a.id] + 13}>{need === a.id ? "needs you" : busy[a.id] ? `${busy[a.id]} running` : "idle"}</text>
            </g>
          </g>
        ))}
        {tools.map((t) => (
          <g key={t.id} className="yr-agent-graph__node" tabIndex={0} role="button" aria-pressed={sel === t.id}
            aria-label={`${t.name} tool, ${recent.filter((c) => c.t === t.id).length} calls in the last 8 seconds`}
            data-busy={busy[t.id] ? "" : undefined} data-dim={!nodeOn(t.id) || undefined} onClick={() => pick(t.id)} onKeyDown={key(t.id)}>
            <circle className="yr-agent-graph__ring" cx={TX} cy={tp[t.id]} r="13" />
            <circle className="yr-agent-graph__shape" cx={TX} cy={tp[t.id]} r="13" />
            <text className="yr-agent-graph__letter" x={TX} y={tp[t.id] + 4} textAnchor="middle">{t.name[0].toUpperCase()}</text>
            <text className="yr-agent-graph__label" x={TX + 22} y={tp[t.id] - 1}>{t.name}</text>
            <text className="yr-agent-graph__sub" x={TX + 22} y={tp[t.id] + 13}>{recent.filter((c) => c.t === t.id).length} recent</text>
          </g>
        ))}
      </svg>
      <div className="yr-agent-graph__log" aria-label={sel ? `Latest calls for ${name(sel)}` : "Latest calls"}>
        {log.map((c) => (
          <div key={c.id} className="yr-agent-graph__row">
            <b>{name(c.a)}</b><span>{name(c.t)}</span><span>{tools.find((t) => t.id === c.t)?.sample}</span><span>{c.ms} ms</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function Demo() {
  return (
    <AgentGraph
      title="Contoso support agents"
      agents={[
        { id: "atlas", name: "Atlas", tools: ["search", "crm", "mail"], ask: { tool: "mail", text: "send the renewal reply to Fabrikam" } },
        { id: "scout", name: "Scout", tools: ["search", "docs", "sheets"] },
        { id: "relay", name: "Relay", tools: ["crm", "billing", "mail"], ask: { tool: "billing", text: "issue a 120 USD credit on invoice 4127" } },
      ]}
      tools={[
        { id: "search", name: "search", sample: "\"renewal dates 2026\"" },
        { id: "docs", name: "docs", sample: "read Onboarding.md" },
        { id: "crm", name: "crm", sample: "get account 4127" },
        { id: "billing", name: "billing", sample: "list open invoices" },
        { id: "mail", name: "mail", sample: "draft reply to Fabrikam" },
        { id: "sheets", name: "sheets", sample: "update Q4 tracker" },
      ]}
    />
  );
}
