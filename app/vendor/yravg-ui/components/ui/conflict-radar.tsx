// Conflict radar: parallel agents on their own branches, a row per file and a column per agent, with a line wherever two agents collide,
// each agent's way through a clash in one sentence to pick from, and Merge once every clash is settled.
import { useEffect, useRef, useState } from "react";
import { useCss, useReducedMotion } from "../_shared";

const CSS = `
.yr-conflict-radar { width: 100%; max-width: 620px; box-sizing: border-box; padding: 16px; border-radius: 18px; border: 1px solid var(--line);
  background: var(--surface); color: var(--ink); font-family: var(--font); font-size: 13px; }
.yr-conflict-radar__top { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; margin-bottom: 12px; }
.yr-conflict-radar__title { font-weight: 600; font-size: 14px; }
.yr-conflict-radar__sum { font-size: 12px; color: var(--ink-dim); font-variant-numeric: tabular-nums; }
.yr-conflict-radar__sum b { color: var(--warn); font-weight: 600; }
.yr-conflict-radar__grid { display: grid; grid-template-columns: minmax(110px, 1.3fr) 3fr; }
.yr-conflict-radar__cols { display: grid; }
.yr-conflict-radar__agent { display: grid; justify-items: center; gap: 3px; padding-bottom: 8px; font-size: 11px; color: var(--ink-dim); text-align: center; }
.yr-conflict-radar__mark { width: 24px; height: 24px; border-radius: 7px; display: grid; place-items: center; font: 600 12px var(--font); color: var(--surface); }
.yr-conflict-radar__branch { font: 10px var(--mono); color: var(--ink-faint); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }
.yr-conflict-radar__row { display: contents; }
.yr-conflict-radar__file { display: flex; align-items: center; gap: 6px; height: 36px; padding: 0 8px; border: 0; background: none; color: var(--ink);
  font: 12px var(--mono); text-align: left; border-radius: 8px 0 0 8px; min-width: 0; cursor: default; }
.yr-conflict-radar__file span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.yr-conflict-radar__file[data-clash] { cursor: pointer; }
.yr-conflict-radar__file:focus-visible, .yr-conflict-radar__btn:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.yr-conflict-radar__lane { position: relative; display: grid; height: 36px; border-radius: 0 8px 8px 0; }
.yr-conflict-radar__file, .yr-conflict-radar__lane { transition: background 300ms; }
.yr-conflict-radar__row[data-clash] > * { background: color-mix(in srgb, var(--warn) 9%, transparent); }
.yr-conflict-radar__row[data-sel] > * { background: color-mix(in srgb, var(--warn) 18%, transparent); }
.yr-conflict-radar__cell { display: grid; place-items: center; position: relative; z-index: 1; }
.yr-conflict-radar__cell::before { content: ""; position: absolute; left: 50%; top: 0; bottom: 0; width: 1px; background: var(--line); z-index: -1; }
.yr-conflict-radar__dot { border-radius: 50%; transition: width 500ms cubic-bezier(.34,1.56,.64,1), height 500ms cubic-bezier(.34,1.56,.64,1), opacity 300ms; }
.yr-conflict-radar__dot[data-fresh] { animation: yr-conflict-radar-ping 900ms cubic-bezier(.22,1,.36,1); }
.yr-conflict-radar__lock { width: 12px; height: 12px; color: var(--ink-faint); }
.yr-conflict-radar__line { position: absolute; top: 50%; height: 2px; margin-top: -1px; border-radius: 2px; background: var(--warn); transform-origin: left;
  animation: yr-conflict-radar-draw 520ms cubic-bezier(.22,1,.36,1) both; transition: left 400ms, width 400ms; }
.yr-conflict-radar__line[data-hard] { background: var(--danger); box-shadow: 0 0 0 3px color-mix(in srgb, var(--danger) 18%, transparent); }
.yr-conflict-radar__warn { color: var(--warn); flex: none; }
.yr-conflict-radar__panel { margin-top: 12px; padding: 12px; border-radius: 12px; border: 1px solid color-mix(in srgb, var(--warn) 40%, var(--line));
  display: grid; gap: 10px; animation: yr-conflict-radar-in 360ms cubic-bezier(.22,1,.36,1); }
.yr-conflict-radar__panel p { margin: 0; color: var(--ink-dim); line-height: 1.45; }
.yr-conflict-radar__panel strong { color: var(--ink); font-weight: 600; }
.yr-conflict-radar__actions { display: flex; flex-wrap: wrap; gap: 6px; }
.yr-conflict-radar__btn { border: 1px solid var(--line); background: var(--surface); color: var(--ink); font: 500 12px var(--font); padding: 6px 10px;
  border-radius: 8px; cursor: pointer; transition: transform 160ms cubic-bezier(.34,1.56,.64,1), background 160ms; }
.yr-conflict-radar__btn:hover { background: color-mix(in srgb, var(--ink) 6%, transparent); }
.yr-conflict-radar__btn:active { transform: scale(.96); }
.yr-conflict-radar__ways { display: grid; gap: 6px; }
.yr-conflict-radar__way { display: grid; grid-template-columns: auto 1fr; gap: 2px 10px; align-items: start; text-align: left; padding: 9px 10px; border-radius: 10px;
  border: 1px solid var(--line); background: var(--surface); color: var(--ink); font: 12.5px/1.4 var(--font); cursor: pointer;
  transition: border-color 200ms, transform 220ms cubic-bezier(.34,1.56,.64,1), box-shadow 220ms; animation: yr-conflict-radar-in 380ms cubic-bezier(.22,1,.36,1) both; }
.yr-conflict-radar__way:hover { border-color: var(--accent); transform: translateY(-1px); box-shadow: 0 8px 18px -14px var(--accent); }
.yr-conflict-radar__way:active { transform: scale(.98); }
.yr-conflict-radar__way:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.yr-conflict-radar__way .yr-conflict-radar__mark { grid-row: span 2; width: 20px; height: 20px; font-size: 11px; border-radius: 6px; }
.yr-conflict-radar__way b { font-weight: 600; }
.yr-conflict-radar__way span:last-child { color: var(--ink-dim); }
.yr-conflict-radar__foot { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--line); }
.yr-conflict-radar__hint { font-size: 11.5px; color: var(--ink-faint); }
.yr-conflict-radar__merge { border: 0; border-radius: 9px; padding: 8px 14px; font: 600 12.5px var(--font); cursor: pointer; background: var(--accent); color: var(--on-accent, #fff);
  transition: opacity 260ms, transform 260ms cubic-bezier(.34,1.56,.64,1); }
.yr-conflict-radar__merge:not(:disabled) { animation: yr-conflict-radar-ready 1.6s ease-out infinite; }
.yr-conflict-radar__merge:not(:disabled):hover { transform: translateY(-1px); }
.yr-conflict-radar__merge:disabled { opacity: .4; cursor: not-allowed; }
.yr-conflict-radar__merge:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.yr-conflict-radar[data-merged] .yr-conflict-radar__dot { opacity: .25; }
.yr-conflict-radar__done { display: flex; align-items: center; gap: 8px; font-size: 12.5px; color: var(--ok); font-weight: 600; animation: yr-conflict-radar-in 380ms cubic-bezier(.22,1,.36,1); }
@keyframes yr-conflict-radar-ready { 0% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--accent) 45%, transparent); } 70%, 100% { box-shadow: 0 0 0 8px transparent; } }
@keyframes yr-conflict-radar-draw { from { transform: scaleX(0); } }
@keyframes yr-conflict-radar-ping { 0% { box-shadow: 0 0 0 0 color-mix(in srgb, currentColor 50%, transparent); } 100% { box-shadow: 0 0 0 10px transparent; } }
@keyframes yr-conflict-radar-in { from { opacity: 0; transform: translateY(-6px); } }
.yr-conflict-radar[data-reduced] * { animation: none !important; transition: none !important; }
`;

export type RadarAgent = {
  id: string; name: string; branch: string; color: string;
  /** Text colour on the agent's mark, e.g. var(--on-accent, #fff) when color is var(--accent) */
  on?: string;
  /** The agent's way through a clash in one sentence, used when a file has no sentence of its own */
  way: string;
};
/** lines[file][agentIndex]: changed lines, 0 when untouched; overlap marks edits on the same lines; ways[agentIndex] overrides the agent's sentence */
export type RadarFile = { path: string; lines: number[]; overlap?: boolean; owner?: number; ways?: string[] };

export type ConflictRadarProps = {
  agents: RadarAgent[];
  files: RadarFile[];
  /** Give the file to one agent; the others wait until it lands */
  onResolve?: (path: string, agentIndex: number) => void;
  /** Called by Merge, which is enabled once no clash is left */
  onMerge?: () => void;
  /** Show the branches as landed */
  merged?: boolean;
  fresh?: string;
};

const Warn = () => (
  <svg className="yr-conflict-radar__warn" width="13" height="13" viewBox="0 0 16 16" aria-hidden="true">
    <path d="M8 2 15 14H1Z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" /><path d="M8 7v3M8 12v.01" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
  </svg>
);

export function ConflictRadar({ agents, files, onResolve, onMerge, merged, fresh }: ConflictRadarProps) {
  useCss("conflict-radar", CSS);
  const reduced = useReducedMotion();
  const [sel, setSel] = useState<string | null>(null);
  const rowsRef = useRef<HTMLDivElement>(null);
  const n = agents.length;
  const clashes = files.filter((f) => f.lines.filter(Boolean).length > 1);
  const selFile = clashes.find((f) => f.path === sel);

  useEffect(() => { if (sel && !selFile) setSel(null); }, [sel, selFile]);

  const nav = (e: React.KeyboardEvent, i: number) => {
    if (e.key === "Escape") return setSel(null);
    const d = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const btns = rowsRef.current?.querySelectorAll<HTMLButtonElement>(".yr-conflict-radar__file");
    btns?.[Math.max(0, Math.min(files.length - 1, i + d))]?.focus();
  };

  return (
    <section className="yr-conflict-radar" data-reduced={reduced ? "" : undefined} data-merged={merged ? "" : undefined} aria-label="Conflict radar">
      <div className="yr-conflict-radar__top">
        <span className="yr-conflict-radar__title">Parallel branches</span>
        <span className="yr-conflict-radar__sum" aria-live="polite">
          {clashes.length ? <><b>{clashes.length} {clashes.length === 1 ? "clash" : "clashes"}</b> across {files.length} files</> : <>No clashes across {files.length} files</>}
        </span>
      </div>
      <div className="yr-conflict-radar__grid" ref={rowsRef}>
        <span style={{ fontSize: 11, color: "var(--ink-faint)", alignSelf: "end", padding: "0 8px 8px" }}>File</span>
        <div className="yr-conflict-radar__cols" style={{ gridTemplateColumns: `repeat(${n}, 1fr)` }}>
          {agents.map((a) => (
            <div key={a.id} className="yr-conflict-radar__agent">
              <span className="yr-conflict-radar__mark" style={{ background: a.color, color: a.on }} aria-hidden="true">{a.name[0]}</span>
              <span>{a.name}</span>
              <span className="yr-conflict-radar__branch">{a.branch}</span>
            </div>
          ))}
        </div>
        {files.map((f, i) => {
          const on = f.lines.map((l, j) => (l ? j : -1)).filter((j) => j >= 0);
          const clash = on.length > 1;
          const lo = Math.min(...on), hi = Math.max(...on);
          const who = on.map((j) => agents[j].name).join(" and ");
          return (
            <div key={f.path} className="yr-conflict-radar__row" data-clash={clash ? "" : undefined} data-sel={sel === f.path ? "" : undefined}>
              <button className="yr-conflict-radar__file" data-clash={clash ? "" : undefined} onKeyDown={(e) => nav(e, i)}
                aria-label={clash ? `${f.path}, clash between ${who}` : `${f.path}${on.length ? `, edited by ${who}` : ", untouched"}`}
                aria-expanded={clash ? sel === f.path : undefined} onClick={() => clash && setSel(sel === f.path ? null : f.path)}>
                {clash && <Warn />}<span>{f.path}</span>
              </button>
              <div className="yr-conflict-radar__lane" style={{ gridTemplateColumns: `repeat(${n}, 1fr)` }}>
                {clash && (
                  <span key={on.join()} className="yr-conflict-radar__line" data-hard={f.overlap ? "" : undefined}
                    style={{ left: `${((lo + 0.5) / n) * 100}%`, width: `${((hi - lo) / n) * 100}%` }} />
                )}
                {f.lines.map((l, j) => {
                  const s = l ? 7 + Math.min(9, l / 12) : 5;
                  return (
                    <span key={j} className="yr-conflict-radar__cell" aria-hidden="true">
                      {f.owner !== undefined && f.owner !== j && !l ? (
                        <svg className="yr-conflict-radar__lock" viewBox="0 0 16 16" aria-hidden="true"><rect x="3" y="7" width="10" height="7" rx="2" fill="none" stroke="currentColor" strokeWidth="1.5" /><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>
                      ) : (
                        <span key={l && fresh === `${f.path}:${j}` ? fresh + l : "s"} className="yr-conflict-radar__dot" data-fresh={l && fresh === `${f.path}:${j}` ? "" : undefined}
                          style={{ width: s, height: s, background: l ? agents[j].color : "var(--track)", color: agents[j].color, boxShadow: l ? `0 0 0 3px var(--surface)` : undefined }} />
                      )}
                    </span>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      {selFile && onResolve && (
        <div className="yr-conflict-radar__panel" role="region" aria-label={`Resolve ${selFile.path}`} onKeyDown={(e) => e.key === "Escape" && setSel(null)}>
          <p>
            <strong>{selFile.path}</strong> is changed on{" "}
            {selFile.lines.map((l, j) => (l ? `${agents[j].branch} (${l} lines)` : "")).filter(Boolean).join(", ")}.{" "}
            {selFile.overlap ? "The edits overlap, so a merge will need a person." : "Different hunks, so it should merge, but it is worth a look."}
          </p>
          <div className="yr-conflict-radar__ways" role="group" aria-label="Pick one way">
            {selFile.lines.map((l, j) => l ? (
              <button key={j} className="yr-conflict-radar__way" style={{ animationDelay: `${j * 60}ms` }} onClick={() => { onResolve(selFile.path, j); setSel(null); }}>
                <span className="yr-conflict-radar__mark" style={{ background: agents[j].color, color: agents[j].on }} aria-hidden="true">{agents[j].name[0]}</span>
                <b>Take {agents[j].name}'s way</b>
                <span>{selFile.ways?.[j] ?? agents[j].way}</span>
              </button>
            ) : null)}
          </div>
          <div className="yr-conflict-radar__actions">
            <button className="yr-conflict-radar__btn" onClick={() => setSel(null)}>Not now</button>
          </div>
        </div>
      )}
      <div className="yr-conflict-radar__foot">
        {merged ? (
          <span className="yr-conflict-radar__done" role="status">
            <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5 6.5 12 13 4.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
            {agents.length} branches merged into main
          </span>
        ) : (
          <span className="yr-conflict-radar__hint">{clashes.length ? `Pick a highlighted file and choose one way. ${clashes.length} left to settle.` : "Every clash is settled."}</span>
        )}
        {onMerge && !merged && (
          <button className="yr-conflict-radar__merge" disabled={clashes.length > 0} onClick={onMerge}
            aria-label={clashes.length ? `Merge, settle ${clashes.length} clashes first` : `Merge ${agents.length} branches`}>
            Merge {agents.length} branches
          </button>
        )}
      </div>
    </section>
  );
}

const AGENTS: RadarAgent[] = [
  { id: "a", name: "Atlas", branch: "feat/sso-login", color: "var(--accent)", on: "var(--on-accent, #fff)", way: "Keeps the sign-in rewrite and replays the other change on top of it." },
  { id: "b", name: "Birch", branch: "fix/session-ttl", color: "var(--ok)", way: "Keeps the small session fix and leaves the rest for a follow-up." },
  { id: "c", name: "Cove", branch: "chore/deps", color: "var(--ink-dim)", way: "Keeps the version bumps and rebuilds the lockfile after the others land." },
  { id: "d", name: "Dune", branch: "feat/audit-log", color: "var(--warn)", way: "Keeps the audit hooks and wraps the other edit instead of replacing it." },
];
const START: RadarFile[] = [
  { path: "src/auth/session.ts", lines: [42, 18, 0, 0], overlap: true, ways: [
    "Replaces the token check with single sign-on and sets the timeout in one place.",
    "Keeps the old token check and only shortens the timeout to 30 minutes.",
  ] },
  { path: "src/auth/sso.ts", lines: [96, 0, 0, 0] },
  { path: "src/api/router.ts", lines: [0, 0, 0, 24] },
  { path: "package.json", lines: [4, 0, 12, 0] },
  { path: "src/db/schema.sql", lines: [0, 0, 0, 0] },
  { path: "src/ui/Login.tsx", lines: [30, 0, 0, 0] },
  { path: "src/lib/log.ts", lines: [0, 0, 6, 0] },
];

export function Demo() {
  const reduced = useReducedMotion();
  const [files, setFiles] = useState(START);
  const [fresh, setFresh] = useState<string>();
  const [merged, setMerged] = useState(false);
  const [touched, setTouched] = useState(false);
  const step = useRef(0);
  const resolve = (path: string, j: number) =>
    setFiles((fs) => fs.map((f) => (f.path === path ? { ...f, lines: f.lines.map((l, k) => (k === j ? l : 0)), overlap: false, owner: j } : f)));
  const merge = () => setMerged(true);
  // After a merge, start a new round with fresh branches.
  useEffect(() => {
    if (!merged) return;
    const id = setTimeout(() => { setMerged(false); setFiles(START); step.current = 0; }, 3200);
    return () => clearTimeout(id);
  }, [merged]);
  // Untouched, the demo settles its own clashes one by one and then merges.
  const latest = useRef(files);
  latest.current = files;
  useEffect(() => {
    if (reduced || touched || merged) return;
    const id = setInterval(() => {
      const c = latest.current.find((f) => f.lines.filter(Boolean).length > 1);
      if (c) resolve(c.path, c.lines.findIndex(Boolean));
      else merge();
    }, 3600);
    return () => clearInterval(id);
  }, [reduced, touched, merged]);
  useEffect(() => {
    if (reduced || merged) return;
    const id = setInterval(() => {
      // Work thins out late in a round so the merge can come.
      if (++step.current > 10 && Math.random() < 0.7) return;
      const fi = Math.floor(Math.random() * START.length), aj = Math.floor(Math.random() * AGENTS.length);
      // Most ticks add work; some land a branch's change on a file and clear it.
      const land = Math.random() < 0.28, add = 4 + Math.floor(Math.random() * 20), hard = Math.random() < 0.4;
      setFresh(`${START[fi].path}:${aj}`);
      setFiles((fs) => {
        const f = fs[fi];
        if (f.owner !== undefined && f.owner !== aj) return fs;
        const lines = f.lines.slice();
        lines[aj] = land ? 0 : lines[aj] + add;
        const busy = lines.filter(Boolean).length;
        const next = { ...f, lines, overlap: busy > 1 && (f.overlap || hard), owner: busy ? f.owner : undefined };
        return fs.map((x, i) => (i === fi ? next : x));
      });
    }, 1500);
    return () => clearInterval(id);
  }, [reduced, merged]);
  return (
    <div style={{ width: 600, maxWidth: "100%", padding: 8 }} onPointerDown={() => setTouched(true)} onKeyDown={() => setTouched(true)}>
      <ConflictRadar agents={AGENTS} files={files} onResolve={resolve} onMerge={merge} merged={merged} fresh={fresh} />
    </div>
  );
}
