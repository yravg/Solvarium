// Agent gallery: slim gradient panels around one open product screen; pick a panel and it glides open.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useCss, useReducedMotion } from "../_shared";

const CSS = `
.yr-agent-gallery { font-family: var(--font); color: var(--ink); background: var(--canvas); border: 1px solid var(--line); border-radius: 20px; max-width: 1180px; padding: 28px; display: grid; gap: 20px; }
.yr-agent-gallery__intro { display: flex; justify-content: space-between; align-items: flex-end; gap: 16px; flex-wrap: wrap; }
.yr-agent-gallery__title { margin: 0; font-size: 26px; font-weight: 700; letter-spacing: -.02em; }
.yr-agent-gallery__sub { font-size: 14px; color: var(--ink-dim); margin-top: 4px; }
.yr-agent-gallery__auto { all: unset; cursor: pointer; font-size: 12px; color: var(--ink-dim); display: inline-flex; gap: 8px; align-items: center; padding: 6px 10px; border-radius: 99px; border: 1px solid var(--line); }
.yr-agent-gallery__auto:focus-visible, .yr-agent-gallery__panel:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }
.yr-agent-gallery__row { display: flex; gap: 10px; height: 520px; }
.yr-agent-gallery__panel { all: unset; box-sizing: border-box; cursor: pointer; position: relative; flex: 0 0 64px; border-radius: 18px; overflow: hidden; background: var(--g);
  transition: flex 760ms cubic-bezier(.22,1,.36,1), box-shadow 400ms ease, filter 300ms ease; box-shadow: inset 0 0 0 1px rgba(255,255,255,.12); }
.yr-agent-gallery__panel:hover:not([aria-selected="true"]) { filter: brightness(1.08) saturate(1.1); }
.yr-agent-gallery__panel[aria-selected="true"] { flex: 1 1 auto; cursor: default; box-shadow: inset 0 0 0 1px rgba(255,255,255,.18), 0 30px 60px -30px rgba(0,0,0,.5); }
.yr-agent-gallery__spine { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: space-between; padding: 16px 0; color: #fff; transition: opacity 300ms ease; }
.yr-agent-gallery__panel[aria-selected="true"] .yr-agent-gallery__spine { opacity: 0; pointer-events: none; }
.yr-agent-gallery__vert { writing-mode: vertical-rl; transform: rotate(180deg); font-size: 14px; font-weight: 600; letter-spacing: .02em; white-space: nowrap; }
.yr-agent-gallery__badge { width: 30px; height: 30px; border-radius: 10px; background: rgba(255,255,255,.22); display: grid; place-items: center; font-weight: 700; font-size: 13px; color: #fff; backdrop-filter: blur(4px); }
.yr-agent-gallery__open { position: absolute; inset: 0; padding: 22px; display: grid; grid-template-rows: auto 1fr; gap: 16px; color: #fff; opacity: 0; transform: translateX(24px);
  transition: opacity 360ms ease, transform 620ms cubic-bezier(.22,1,.36,1); pointer-events: none; min-width: 520px; }
.yr-agent-gallery__panel[aria-selected="true"] .yr-agent-gallery__open { opacity: 1; transform: none; transition-delay: 260ms; pointer-events: auto; }
.yr-agent-gallery__name { font-size: 20px; font-weight: 650; display: flex; align-items: center; gap: 10px; }
.yr-agent-gallery__tag { font-size: 13px; opacity: .85; margin-top: 4px; max-width: 420px; }
.yr-agent-gallery__screen { background: var(--surface); color: var(--ink); border-radius: 14px; box-shadow: 0 24px 50px -20px rgba(0,0,0,.55); overflow: hidden; display: grid; grid-template-rows: auto 1fr; min-height: 0; }
.yr-agent-gallery__chrome { display: flex; align-items: center; gap: 8px; padding: 10px 14px; border-bottom: 1px solid var(--line); font-size: 12px; color: var(--ink-dim); }
.yr-agent-gallery__chrome i { width: 9px; height: 9px; border-radius: 50%; background: var(--line-strong); }
.yr-agent-gallery__live { margin-left: auto; display: inline-flex; align-items: center; gap: 6px; color: var(--ok); font-weight: 550; }
.yr-agent-gallery__live::before { content: ""; width: 6px; height: 6px; border-radius: 50%; background: var(--ok); animation: yr-agent-gallery-pulse 1.6s ease-in-out infinite; }
.yr-agent-gallery__body { padding: 16px; display: grid; gap: 10px; align-content: start; overflow: hidden; font-size: 13px; }
.yr-agent-gallery__item { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: 10px; border: 1px solid var(--line); animation: yr-agent-gallery-in 520ms cubic-bezier(.22,1,.36,1) both; }
.yr-agent-gallery__item small { color: var(--ink-faint); margin-left: auto; white-space: nowrap; }
.yr-agent-gallery__line { height: 8px; border-radius: 99px; background: color-mix(in srgb, var(--ink) 10%, transparent); transform-origin: left; animation: yr-agent-gallery-grow 900ms cubic-bezier(.22,1,.36,1) both; }
.yr-agent-gallery__code { font-family: var(--mono); font-size: 12px; line-height: 1.7; padding: 0; }
.yr-agent-gallery__code span { padding: 0 12px; animation: yr-agent-gallery-in 400ms ease both; white-space: pre; overflow: hidden; text-overflow: ellipsis; }
.yr-agent-gallery__add { background: color-mix(in srgb, var(--ok) 13%, transparent); }
.yr-agent-gallery__del { background: color-mix(in srgb, var(--danger) 12%, transparent); text-decoration: line-through; color: var(--ink-dim); }
.yr-agent-gallery__bars { display: flex; align-items: flex-end; gap: 8px; height: 150px; padding-top: 8px; }
.yr-agent-gallery__bars i { flex: 1; border-radius: 6px 6px 2px 2px; background: var(--accent); transform-origin: bottom; animation: yr-agent-gallery-rise 800ms cubic-bezier(.34,1.3,.64,1) both; }
.yr-agent-gallery__dots { display: flex; gap: 6px; justify-content: center; }
.yr-agent-gallery__dots span { width: 6px; height: 6px; border-radius: 99px; background: var(--line-strong); transition: width 400ms cubic-bezier(.22,1,.36,1), background 300ms ease; }
.yr-agent-gallery__dots span[data-on] { width: 22px; background: var(--accent); }
@keyframes yr-agent-gallery-in { from { opacity: 0; transform: translateY(8px); } }
@keyframes yr-agent-gallery-grow { from { transform: scaleX(0); } }
@keyframes yr-agent-gallery-rise { from { transform: scaleY(0); } }
@keyframes yr-agent-gallery-pulse { 50% { opacity: .3; } }
.yr-agent-gallery[data-reduced] * { animation: none !important; transition: none !important; }
@media (max-width: 760px) {
  .yr-agent-gallery { padding: 16px; }
  .yr-agent-gallery__row { flex-direction: column; height: auto; }
  .yr-agent-gallery__panel { flex: 0 0 52px; transition: flex-basis 700ms cubic-bezier(.22,1,.36,1); }
  .yr-agent-gallery__panel[aria-selected="true"] { flex: 0 0 460px; }
  .yr-agent-gallery__spine { flex-direction: row; padding: 0 14px; }
  .yr-agent-gallery__vert { writing-mode: horizontal-tb; transform: none; }
  .yr-agent-gallery__open { min-width: 0; padding: 14px; }
}
`;

export type Agent = { id: string; name: string; tagline: string; gradient: string; screen: ReactNode };
export type AgentGalleryProps = { agents: Agent[]; title?: string; subtitle?: string; autoplay?: boolean; interval?: number };

export function AgentGallery({ agents, title = "Meet the agents", subtitle = "Each one handles a slice of your work end to end.", autoplay = true, interval = 4500 }: AgentGalleryProps) {
  useCss("agent-gallery", CSS);
  const reduced = useReducedMotion();
  const [open, setOpen] = useState(Math.floor(agents.length / 2));
  const [playing, setPlaying] = useState(autoplay);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  // Cycle politely through the agents until someone picks one themselves.
  useEffect(() => {
    if (!playing || reduced) return;
    const t = setInterval(() => setOpen((o) => (o + 1) % agents.length), interval);
    return () => clearInterval(t);
  }, [playing, reduced, agents.length, interval]);

  const pick = (i: number) => { setOpen(i); setPlaying(false); };
  const onKey = (e: React.KeyboardEvent, i: number) => {
    const d = ["ArrowRight", "ArrowDown"].includes(e.key) ? 1 : ["ArrowLeft", "ArrowUp"].includes(e.key) ? -1 : 0;
    const n = e.key === "Home" ? 0 : e.key === "End" ? agents.length - 1 : d ? (i + d + agents.length) % agents.length : -1;
    if (n < 0) return;
    e.preventDefault();
    pick(n); refs.current[n]?.focus();
  };

  return (
    <section className="yr-agent-gallery" data-reduced={reduced ? "" : undefined} aria-label={title}>
      <div className="yr-agent-gallery__intro">
        <div><h2 className="yr-agent-gallery__title">{title}</h2><div className="yr-agent-gallery__sub">{subtitle}</div></div>
        {!reduced && (
          <button className="yr-agent-gallery__auto" aria-pressed={playing} onClick={() => setPlaying((p) => !p)}>
            <svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true">{playing ? <path d="M2 1h3v10H2zM7 1h3v10H7z" /> : <path d="M2 1l9 5-9 5z" />}</svg>
            {playing ? "Pause tour" : "Play tour"}
          </button>
        )}
      </div>

      <div className="yr-agent-gallery__row" role="tablist" aria-label="Agents">
        {agents.map((a, i) => {
          const on = i === open;
          return (
            <button key={a.id} ref={(el) => { refs.current[i] = el; }} role="tab" aria-selected={on} tabIndex={on ? 0 : -1} aria-label={a.name}
              className="yr-agent-gallery__panel" style={{ "--g": a.gradient } as React.CSSProperties} onClick={() => pick(i)} onKeyDown={(e) => onKey(e, i)}>
              <span className="yr-agent-gallery__spine" aria-hidden="true">
                <span className="yr-agent-gallery__badge">{a.name[0]}</span>
                <span className="yr-agent-gallery__vert">{a.name}</span>
              </span>
              <span className="yr-agent-gallery__open" aria-hidden={!on}>
                <span>
                  <span className="yr-agent-gallery__name"><span className="yr-agent-gallery__badge">{a.name[0]}</span>{a.name}</span>
                  <span className="yr-agent-gallery__tag" style={{ display: "block" }}>{a.tagline}</span>
                </span>
                {/* Remount the screen when it opens so its entrance plays each time. */}
                <span className="yr-agent-gallery__screen" key={on ? "on" : "off"}>
                  <span className="yr-agent-gallery__chrome"><i /><i /><i /><span style={{ marginLeft: 6 }}>{a.name.toLowerCase().replace(/\s+/g, "-")}.app</span><span className="yr-agent-gallery__live">Running</span></span>
                  {on && a.screen}
                </span>
              </span>
            </button>
          );
        })}
      </div>
      <div className="yr-agent-gallery__dots" aria-hidden="true">{agents.map((a, i) => <span key={a.id} data-on={i === open ? "" : undefined} />)}</div>
    </section>
  );
}

const stagger = (i: number) => ({ animationDelay: `${300 + i * 110}ms` });

const SCREENS = {
  inbox: (
    <span className="yr-agent-gallery__body">
      {[["Contoso renewal", "Drafted reply", "2m"], ["Invoice question", "Answered from docs", "6m"], ["Partner intro", "Booked a call", "14m"], ["Newsletter", "Archived", "21m"]].map(([t, s, w], i) => (
        <span key={t} className="yr-agent-gallery__item" style={stagger(i)}><b>{t}</b><span style={{ color: "var(--ink-dim)" }}>{s}</span><small>{w}</small></span>
      ))}
    </span>
  ),
  research: (
    <span className="yr-agent-gallery__body">
      <b style={stagger(0)}>Market scan: field service software</b>
      {[92, 78, 85, 60, 88, 70, 46].map((w, i) => <span key={i} className="yr-agent-gallery__line" style={{ width: `${w}%`, ...stagger(i + 1) }} />)}
      <span className="yr-agent-gallery__item" style={stagger(8)}>12 sources read<small>3 flagged for review</small></span>
    </span>
  ),
  code: (
    <span className="yr-agent-gallery__body yr-agent-gallery__code">
      {[["", "export function total(lines) {"], ["del", "  return lines.reduce((s, l) => s + l.qty * l.unit);"], ["add", "  return lines.reduce((s, l) => s + l.qty * l.unit, 0);"], ["", "}"], ["", ""], ["add", "test(\"empty invoice totals zero\", () => {"], ["add", "  expect(total([])).toBe(0);"], ["add", "});"]].map(([k, t], i) => (
        <span key={i} className={k ? `yr-agent-gallery__${k}` : undefined} style={stagger(i)}>{k === "add" ? "+ " : k === "del" ? "- " : "  "}{t}</span>
      ))}
    </span>
  ),
  data: (
    <span className="yr-agent-gallery__body">
      <b style={stagger(0)}>Weekly active teams</b>
      <span className="yr-agent-gallery__bars">{[38, 52, 47, 64, 58, 76, 88].map((h, i) => <i key={i} style={{ height: `${h}%`, ...stagger(i) }} />)}</span>
      <span style={{ color: "var(--ink-dim)", ...stagger(8) }} className="yr-agent-gallery__item">Up 16 percent week on week<small>Report sent</small></span>
    </span>
  ),
  support: (
    <span className="yr-agent-gallery__body">
      {[["Password reset loop", "Resolved"], ["Export to CSV", "Resolved"], ["Billing address change", "Waiting on customer"]].map(([t, s], i) => (
        <span key={t} className="yr-agent-gallery__item" style={stagger(i)}><b>{t}</b><small style={{ color: s === "Resolved" ? "var(--ok)" : "var(--warn)" }}>{s}</small></span>
      ))}
      <span className="yr-agent-gallery__item" style={stagger(4)}>Median first reply<small>48 seconds</small></span>
    </span>
  ),
};

const AGENTS: Agent[] = [
  { id: "inbox", name: "Inbox", tagline: "Sorts mail, drafts replies and books meetings for you to approve.", gradient: "linear-gradient(160deg, #6b5bd6, #3b2f8f)", screen: SCREENS.inbox },
  { id: "research", name: "Research", tagline: "Reads sources, compares claims and writes a cited brief.", gradient: "linear-gradient(160deg, #3a8fb7, #1d4f6e)", screen: SCREENS.research },
  { id: "code", name: "Code review", tagline: "Finds the bug, writes the fix and adds a test that proves it.", gradient: "linear-gradient(160deg, #2f3b4c, #121821)", screen: SCREENS.code },
  { id: "data", name: "Data", tagline: "Turns raw tables into a weekly chart and a short summary.", gradient: "linear-gradient(160deg, #d9783b, #8f3b1d)", screen: SCREENS.data },
  { id: "support", name: "Support", tagline: "Answers common tickets from your docs and hands off the rest.", gradient: "linear-gradient(160deg, #16a37f, #0b5a46)", screen: SCREENS.support },
];

export function Demo() {
  return <AgentGallery agents={AGENTS} />;
}
