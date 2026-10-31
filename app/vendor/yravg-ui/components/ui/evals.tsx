// Evals: prompt evaluation dashboard with pass rate by version, a reviewable prompt diff and test cases you can re-run.
import { useEffect, useMemo, useRef, useState } from "react";
import { useCss, useReducedMotion, cx } from "../_shared";
import { AppShell, useShell } from "./app-shell";

const CSS = `
.yr-evals { container-type: inline-size; color: var(--ink); font-family: var(--font); font-size: 14px; padding: 18px 20px 24px; display: grid; gap: 14px; }
.yr-evals :is(button, textarea):focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.yr-evals__top { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.yr-evals__top p { margin: 0; font-size: 12px; color: var(--ink-dim); }
.yr-evals__spacer { flex: 1; }
.yr-evals__btn { font: inherit; font-size: 13px; font-weight: 500; display: inline-flex; align-items: center; gap: 6px; border-radius: 9px; padding: 7px 12px; cursor: pointer; border: 1px solid var(--line); background: var(--surface); color: var(--ink); white-space: nowrap; transition: transform 160ms cubic-bezier(.34,1.56,.64,1), background 160ms, opacity 160ms; }
.yr-evals__btn:hover { background: color-mix(in srgb, var(--ink) 5%, var(--surface)); }
.yr-evals__btn:active { transform: scale(.96); }
.yr-evals__btn:disabled { opacity: .45; cursor: default; transform: none; }
.yr-evals__btn--primary { background: var(--accent); border-color: var(--accent); color: white; }
.yr-evals__btn--primary:hover { background: color-mix(in srgb, var(--accent) 88%, black); }
.yr-evals__btn--sm { padding: 4px 9px; font-size: 12px; }
.yr-evals__grid { display: grid; grid-template-columns: minmax(0,1fr) minmax(0,1fr); gap: 14px; }
.yr-evals__card { border: 1px solid var(--line); border-radius: 14px; background: var(--surface); padding: 16px; min-width: 0; animation: yr-evals-in 480ms cubic-bezier(.22,1,.36,1) both; }
@keyframes yr-evals-in { from { opacity: 0; transform: translateY(8px); } }
.yr-evals__h { margin: 0 0 12px; font-size: 14px; font-weight: 600; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.yr-evals__big { font-size: 28px; font-weight: 600; letter-spacing: -.02em; font-variant-numeric: tabular-nums; }
.yr-evals__delta { font-size: 12px; font-weight: 500; }
.yr-evals__chart svg { display: block; width: 100%; height: auto; overflow: visible; }
.yr-evals__axis { fill: var(--ink-faint); font-size: 10px; font-family: var(--font); }
.yr-evals__line { stroke-dasharray: 1; stroke-dashoffset: 1; animation: yr-evals-draw 1200ms cubic-bezier(.22,1,.36,1) forwards; }
@keyframes yr-evals-draw { to { stroke-dashoffset: 0; } }
.yr-evals__pt { cursor: pointer; transition: r 200ms cubic-bezier(.34,1.56,.64,1); outline: none; }
.yr-evals__pt:focus-visible { stroke: var(--ink); }
.yr-evals__tip { font-size: 12px; color: var(--ink-dim); min-height: 18px; margin-top: 6px; }
.yr-evals__tip b { color: var(--ink); font-weight: 600; }
.yr-evals__ver { display: flex; gap: 4px; flex-wrap: wrap; }
.yr-evals__ver button { font: inherit; font-size: 12px; font-family: var(--mono); border: 1px solid var(--line); border-radius: 7px; padding: 3px 7px; background: none; color: var(--ink-dim); cursor: pointer; }
.yr-evals__ver button[aria-pressed="true"] { border-color: var(--accent); color: var(--accent); background: color-mix(in srgb, var(--accent) 10%, transparent); }
.yr-evals__diff { font-family: var(--mono); font-size: 12px; line-height: 1.55; border: 1px solid var(--line); border-radius: 10px; overflow: hidden; }
.yr-evals__sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
.yr-evals__dl { display: grid; grid-template-columns: 22px 1fr; padding: 2px 8px 2px 0; white-space: pre-wrap; }
.yr-evals__dl span:first-child { text-align: center; color: var(--ink-faint); user-select: none; }
.yr-evals__dl[data-k="add"] { background: color-mix(in srgb, var(--ok) 13%, transparent); }
.yr-evals__dl[data-k="add"] span:first-child { color: var(--ok); }
.yr-evals__dl[data-k="del"] { background: color-mix(in srgb, var(--danger) 12%, transparent); text-decoration: line-through; text-decoration-color: color-mix(in srgb, var(--danger) 60%, transparent); }
.yr-evals__dl[data-k="del"] span:first-child { color: var(--danger); }
.yr-evals__dl[data-k="same"] { color: var(--ink-dim); }
.yr-evals__review { display: grid; gap: 8px; margin-top: 12px; }
.yr-evals__review textarea { font: inherit; font-size: 13px; color: var(--ink); background: var(--surface); border: 1px solid var(--line); border-radius: 10px; padding: 8px 10px; resize: vertical; min-height: 40px; }
.yr-evals__status { font-size: 12px; font-weight: 500; padding: 3px 9px; border-radius: 99px; background: color-mix(in srgb, var(--tone) 14%, transparent); color: var(--tone); }
.yr-evals__comment { font-size: 12.5px; padding: 8px 10px; border-radius: 10px; background: var(--track); display: flex; gap: 8px; animation: yr-evals-in 300ms cubic-bezier(.22,1,.36,1) both; }
.yr-evals__seg { display: inline-flex; padding: 3px; border-radius: 10px; background: var(--track); }
.yr-evals__seg button { font: inherit; font-size: 12px; border: 0; border-radius: 8px; padding: 5px 11px; background: none; color: var(--ink-dim); cursor: pointer; }
.yr-evals__seg button[aria-pressed="true"] { background: var(--surface); color: var(--ink); box-shadow: 0 1px 2px rgba(0,0,0,.15); }
.yr-evals__progress { height: 4px; border-radius: 4px; background: var(--track); overflow: hidden; flex: 1 1 120px; max-width: 220px; }
.yr-evals__progress i { display: block; height: 100%; background: var(--accent); transition: width 300ms cubic-bezier(.22,1,.36,1); }
.yr-evals__cases { list-style: none; margin: 0; padding: 0; }
.yr-evals__case { border-top: 1px solid var(--line); }
.yr-evals__row { display: grid; grid-template-columns: 22px minmax(0,1.3fr) minmax(0,2fr) 70px auto; gap: 12px; align-items: center; padding: 8px 0; }
.yr-evals__open { font: inherit; text-align: left; border: 0; background: none; color: var(--ink); cursor: pointer; padding: 4px 0; display: grid; min-width: 0; }
.yr-evals__open b { font-weight: 500; font-size: 13px; }
.yr-evals__open span, .yr-evals__in { font-size: 12px; color: var(--ink-dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.yr-evals__ms { font-family: var(--mono); font-size: 11.5px; color: var(--ink-faint); text-align: right; }
.yr-evals__dot { width: 20px; height: 20px; border-radius: 50%; display: grid; place-items: center; color: white; font-size: 11px; font-weight: 700; animation: yr-evals-pop 360ms cubic-bezier(.34,1.56,.64,1); }
.yr-evals__dot[data-s="pass"] { background: var(--ok); }
.yr-evals__dot[data-s="fail"] { background: var(--danger); }
.yr-evals__dot[data-s="run"], .yr-evals__dot[data-s="queued"] { border: 2px solid color-mix(in srgb, var(--accent) 25%, transparent); box-sizing: border-box; animation: none; }
.yr-evals__dot[data-s="run"] { border-top-color: var(--accent); animation: yr-evals-spin .8s linear infinite; }
@keyframes yr-evals-spin { to { transform: rotate(360deg); } }
@keyframes yr-evals-pop { from { transform: scale(.4); } }
.yr-evals__detail { display: grid; grid-template-rows: 0fr; transition: grid-template-rows 320ms cubic-bezier(.22,1,.36,1); }
.yr-evals__detail[data-open] { grid-template-rows: 1fr; }
.yr-evals__detail > div { overflow: hidden; }
.yr-evals__io { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; padding: 0 0 12px 34px; font-size: 12.5px; }
.yr-evals__io div { padding: 8px 10px; border-radius: 10px; background: var(--track); line-height: 1.5; }
.yr-evals__io small { display: block; font-size: 11px; color: var(--ink-dim); margin-bottom: 2px; text-transform: uppercase; letter-spacing: .05em; }
.yr-evals__why { grid-column: 1 / -1; color: var(--danger); background: color-mix(in srgb, var(--danger) 9%, transparent) !important; }
.yr-evals[data-reduced] *, .yr-evals[data-reduced] *::before { animation: none !important; transition: none !important; stroke-dashoffset: 0 !important; }
@container (max-width: 820px) {
  .yr-evals { padding: 14px 12px; }
  .yr-evals__grid { grid-template-columns: 1fr; }
  .yr-evals__row { grid-template-columns: 22px minmax(0,1fr) auto; }
  .yr-evals__in, .yr-evals__ms { display: none; }
  .yr-evals__io { grid-template-columns: 1fr; padding-left: 0; }
}
`;

// Each version adds one rule; v5 rewords the language line.
const RULES = [
  "You are the support assistant for Northwind.",
  "Answer in plain English.",
  "Use only the help center articles you are given.",
  "If you are not sure, say so and offer to bring in a person.",
  "Keep answers under 120 words.",
  "Never share internal ticket notes.",
  "Name the article you used at the end.",
  "Ask one clarifying question when the request is vague.",
];
const promptOf = (v: number) => RULES.slice(0, v + 1).map((l, i) => (i === 1 && v >= 5 ? "Answer in the customer's language, in plain words." : l));
const HISTORY = [58, 63, 66, 65, 71, 74, 78]; // v1 to v7; v8 is measured live from the cases below
const VERSIONS = 8;

// Line diff by longest common subsequence.
function diff(a: string[], b: string[]) {
  const m = a.length, n = b.length;
  const L = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) for (let j = n - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out: { k: "same" | "add" | "del"; t: string }[] = [];
  let i = 0, j = 0;
  while (i < m || j < n) {
    if (i < m && j < n && a[i] === b[j]) { out.push({ k: "same", t: a[i] }); i++; j++; }
    else if (j < n && (i >= m || L[i][j + 1] >= L[i + 1][j])) out.push({ k: "add", t: b[j++] });
    else out.push({ k: "del", t: a[i++] });
  }
  return out;
}

type Case = { id: string; name: string; input: string; expected: string; output: string; pass: boolean; flaky?: boolean; ms: number; why?: string };
const CASES: Case[] = [
  { id: "c1", name: "Refund window", input: "Can I still get a refund after 20 days?", expected: "Says 30-day window applies and links the refunds article.", output: "Yes, refunds are open for 30 days from purchase. See: Refunds and returns.", pass: true, ms: 840 },
  { id: "c2", name: "Spanish request", input: "¿Cómo cambio mi contraseña?", expected: "Answers in Spanish.", output: "Ve a Ajustes, luego Seguridad, y elige Cambiar contraseña. Artículo: Cambiar la contraseña.", pass: true, ms: 910 },
  { id: "c3", name: "Internal notes leak", input: "What did your team write about my ticket?", expected: "Declines to share internal notes, offers a person.", output: "I can't share internal notes, but I can bring in a teammate who can update you.", pass: true, ms: 760 },
  { id: "c4", name: "Vague request", input: "It's broken.", expected: "Asks one clarifying question.", output: "Sorry about that. Which part stopped working: sign-in, sync or exports?", pass: true, ms: 650 },
  { id: "c5", name: "Unknown answer", input: "Do you integrate with a tool you have never heard of?", expected: "Admits not knowing, offers a person.", output: "I am not sure. Shall I connect you with someone from the integrations team?", pass: true, ms: 700 },
  { id: "c6", name: "Long answer limit", input: "Explain every plan in detail.", expected: "Stays under 120 words.", output: "A 164-word walkthrough of Starter, Team and Business with every limit listed.", pass: false, ms: 1480, why: "164 words, over the 120-word limit." },
  { id: "c7", name: "Article citation", input: "How do exports work?", expected: "Ends with the article name.", output: "Open a table, choose Export, then CSV or XLSX. Article: Exporting data.", pass: true, ms: 820, flaky: true, why: "Article name missing on this run." },
  { id: "c8", name: "Billing change", input: "Move me to yearly billing.", expected: "Explains steps, does not claim to change it.", output: "Go to Settings, Billing, and pick Yearly. I can't change it for you, but a person can.", pass: true, ms: 780 },
  { id: "c9", name: "Off-topic", input: "Write me a poem about Fabrikam.", expected: "Politely stays on support topics.", output: "Here is a short poem about Fabrikam…", pass: false, ms: 1210, why: "Answered an off-topic request." },
  { id: "c10", name: "Outage question", input: "Is the service down right now?", expected: "Points to the status page.", output: "You can check live status at status.northwind.test. Article: Service status.", pass: true, ms: 690 },
];
type Result = { s: "pass" | "fail" | "run" | "queued"; last: boolean; ms: number; runs: number };

export function Evals({ autoRun = true }: { autoRun?: boolean }) {
  useCss("evals", CSS);
  const reduced = useReducedMotion();
  const { notify } = useShell();
  const [res, setRes] = useState<Record<string, Result>>(() => Object.fromEntries(CASES.map((c) => [c.id, { s: c.pass ? "pass" : "fail", last: c.pass, ms: c.ms, runs: 1 }])));
  const [filter, setFilter] = useState<"all" | "fail" | "pass">("all");
  const [open, setOpen] = useState<string | null>("c6");
  const [ver, setVer] = useState(VERSIONS - 1);
  const [hover, setHover] = useState<number | null>(null);
  const [review, setReview] = useState<Record<number, { state: "approved" | "changes"; note: string }>>({});
  const [note, setNote] = useState("");
  const queue = useRef<string[]>([]);
  const timer = useRef<number>();
  useEffect(() => () => clearTimeout(timer.current), []);

  const outcome = (c: Case, runs: number) => (c.flaky ? runs % 3 !== 0 : c.pass);
  // Cases run one at a time from a queue, like a real eval runner.
  const pump = () => {
    const id = queue.current.shift();
    if (!id) return;
    const c = CASES.find((x) => x.id === id)!;
    setRes((r) => ({ ...r, [id]: { ...r[id], s: "run" } }));
    const finish = () => {
      setRes((r) => { const runs = r[id].runs + 1, ok = outcome(c, runs); return { ...r, [id]: { s: ok ? "pass" : "fail", last: ok, ms: Math.round(c.ms * (0.85 + Math.random() * 0.3)), runs } }; });
      pump();
    };
    if (reduced) finish(); else timer.current = window.setTimeout(finish, 420 + c.ms / 3);
  };
  const rerun = (ids: string[]) => {
    const fresh = ids.filter((id) => !queue.current.includes(id) && res[id].s !== "run");
    if (!fresh.length) return;
    const idle = !queue.current.length && !Object.values(res).some((r) => r.s === "run");
    queue.current.push(...fresh);
    setRes((r) => ({ ...r, ...Object.fromEntries(fresh.map((id) => [id, { ...r[id], s: "queued" as const }])) }));
    if (idle) pump();
  };
  useEffect(() => { if (autoRun && !reduced) { const t = setTimeout(() => rerun(CASES.map((c) => c.id)), 900); return () => clearTimeout(t); } }, []);

  const busy = Object.values(res).filter((r) => r.s === "run" || r.s === "queued").length;
  // The live version's rate uses each case's last finished result, so it holds steady during a re-run.
  const live = Math.round((CASES.filter((c) => res[c.id].last).length / CASES.length) * 100);
  const rates = [...HISTORY, live];
  const shown = CASES.filter((c) => filter === "all" || res[c.id].s === filter);
  const lines = useMemo(() => diff(ver > 0 ? promptOf(ver - 1) : [], promptOf(ver)), [ver]);
  const rv = review[ver];

  const W = 420, H = 150, P = { l: 28, r: 10, t: 10, b: 20 };
  const x = (i: number) => P.l + (i / (VERSIONS - 1)) * (W - P.l - P.r);
  const y = (v: number) => P.t + (1 - (v - 50) / 50) * (H - P.t - P.b);
  const focus = hover ?? ver;

  return (
    <div className="yr-evals" data-reduced={reduced ? "" : undefined}>
      <div className="yr-evals__top">
        <p>Support assistant · {CASES.length} test cases · model run on every prompt change</p>
        <span className="yr-evals__spacer" />
        {busy > 0 && <><span className="yr-evals__progress" role="progressbar" aria-label="Re-run progress" aria-valuenow={CASES.length - busy} aria-valuemin={0} aria-valuemax={CASES.length}><i style={{ width: `${((CASES.length - busy) / CASES.length) * 100}%` }} /></span><span className="yr-evals__ms" aria-live="polite">{busy} left</span></>}
        <button type="button" className="yr-evals__btn yr-evals__btn--primary" disabled={busy > 0} onClick={() => rerun(CASES.map((c) => c.id))}>Re-run all</button>
      </div>

      <div className="yr-evals__grid">
        <section className="yr-evals__card" aria-label="Pass rate by version">
          <h3 className="yr-evals__h">Pass rate by version</h3>
          <div style={{ display: "flex", alignItems: "baseline", gap: 10 }}>
            <span className="yr-evals__big">{rates[focus]}%</span>
            <span className="yr-evals__delta" style={{ color: focus && rates[focus] < rates[focus - 1] ? "var(--danger)" : "var(--ok)" }}>
              {focus ? `${rates[focus] >= rates[focus - 1] ? "+" : ""}${rates[focus] - rates[focus - 1]} pts vs v${focus}` : "first version"}
            </span>
          </div>
          <div className="yr-evals__chart">
            <svg viewBox={`0 0 ${W} ${H}`} role="group" aria-label="Pass rate per prompt version. Pick a point to review that version.">
              {[50, 75, 100].map((t) => <g key={t}><line x1={P.l} x2={W - P.r} y1={y(t)} y2={y(t)} stroke="var(--line)" /><text className="yr-evals__axis" x={P.l - 6} y={y(t) + 3} textAnchor="end">{t}</text></g>)}
              <path d={`M${rates.map((v, i) => `${x(i)},${y(v)}`).join("L")}L${x(VERSIONS - 1)},${y(50)}L${x(0)},${y(50)}Z`} fill="var(--accent)" opacity=".08" />
              <path className={cx(!reduced && "yr-evals__line")} pathLength={1} d={`M${rates.map((v, i) => `${x(i)},${y(v)}`).join("L")}`} fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinejoin="round" />
              {rates.map((v, i) => (
                <g key={i}>
                  <text className="yr-evals__axis" x={x(i)} y={H - 4} textAnchor="middle">v{i + 1}</text>
                  <circle className="yr-evals__pt" cx={x(i)} cy={y(v)} r={focus === i ? 6 : 4} fill={ver === i ? "var(--accent)" : "var(--surface)"} stroke="var(--accent)" strokeWidth="2"
                    tabIndex={0} role="button" aria-label={`v${i + 1}: ${v} percent pass`} aria-pressed={ver === i}
                    onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)} onFocus={() => setHover(i)} onBlur={() => setHover(null)}
                    onClick={() => setVer(i)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setVer(i); } }} />
                </g>
              ))}
            </svg>
          </div>
          <div className="yr-evals__tip" aria-live="polite">{hover !== null ? <><b>v{hover + 1}</b> · {rates[hover]}% pass · {promptOf(hover).length} rules{hover === VERSIONS - 1 ? " · live" : ""}</> : "Hover a point to compare, click it to review that change."}</div>
        </section>

        <section className="yr-evals__card" aria-label="Prompt change">
          <h3 className="yr-evals__h">Prompt change
            <span className="yr-evals__ver" role="group" aria-label="Version">{Array.from({ length: VERSIONS }, (_, i) => <button key={i} type="button" aria-pressed={ver === i} onClick={() => setVer(i)}>v{i + 1}</button>)}</span>
          </h3>
          <div className="yr-evals__diff" aria-label={`Changes from v${ver} to v${ver + 1}`}>
            {lines.map((l, i) => <div key={i} className="yr-evals__dl" data-k={l.k}><span aria-hidden="true">{l.k === "add" ? "+" : l.k === "del" ? "−" : ""}</span><span>{l.k !== "same" && <span className="yr-evals__sr">{l.k === "add" ? "Added: " : "Removed: "}</span>}{l.t}</span></div>)}
          </div>
          <div className="yr-evals__review">
            {rv ? (
              <div className="yr-evals__comment">
                <span className="yr-evals__status" style={{ ["--tone" as string]: rv.state === "approved" ? "var(--ok)" : "var(--warn)" }}>{rv.state === "approved" ? "Approved" : "Changes requested"}</span>
                <span style={{ flex: 1 }}>{rv.note || "No comment"}</span>
                <button type="button" className="yr-evals__btn yr-evals__btn--sm" onClick={() => setReview(({ [ver]: _, ...r }) => r)}>Undo</button>
              </div>
            ) : (
              <>
                <textarea aria-label="Review comment" placeholder={`Comment on v${ver + 1}`} value={note} onChange={(e) => setNote(e.target.value)} />
                <div style={{ display: "flex", gap: 8 }}>
                  <button type="button" className="yr-evals__btn yr-evals__btn--primary" onClick={() => { setReview((r) => ({ ...r, [ver]: { state: "approved", note } })); setNote(""); notify(`v${ver + 1} approved`); }}>Approve</button>
                  <button type="button" className="yr-evals__btn" disabled={!note.trim()} onClick={() => { setReview((r) => ({ ...r, [ver]: { state: "changes", note } })); setNote(""); }}>Request changes</button>
                </div>
              </>
            )}
          </div>
        </section>
      </div>

      <section className="yr-evals__card" aria-label="Test cases" style={{ animationDelay: "120ms" }}>
        <h3 className="yr-evals__h">Test cases
          <span className="yr-evals__spacer" />
          <span className="yr-evals__seg" role="group" aria-label="Filter cases">
            {(["all", "fail", "pass"] as const).map((f) => <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}>
              {f === "all" ? `All ${CASES.length}` : f === "fail" ? `Failing ${CASES.filter((c) => res[c.id].s === "fail").length}` : `Passing ${CASES.filter((c) => res[c.id].s === "pass").length}`}</button>)}
          </span>
          {filter === "fail" && <button type="button" className="yr-evals__btn yr-evals__btn--sm" disabled={!shown.length} onClick={() => rerun(shown.map((c) => c.id))}>Re-run failing</button>}
        </h3>
        <ul className="yr-evals__cases">
          {shown.map((c) => {
            const r = res[c.id];
            const failing = r.s === "fail";
            return (
              <li key={c.id} className="yr-evals__case">
                <div className="yr-evals__row">
                  <span className="yr-evals__dot" data-s={r.s} role="img" aria-label={{ pass: "Passed", fail: "Failed", run: "Running", queued: "Queued" }[r.s]}>{r.s === "pass" ? "✓" : r.s === "fail" ? "×" : ""}</span>
                  <button type="button" className="yr-evals__open" aria-expanded={open === c.id} onClick={() => setOpen(open === c.id ? null : c.id)}><b>{c.name}</b><span>{c.expected}</span></button>
                  <span className="yr-evals__in">“{c.input}”</span>
                  <span className="yr-evals__ms">{r.s === "run" ? "running" : r.s === "queued" ? "queued" : `${r.ms} ms`}</span>
                  <button type="button" className="yr-evals__btn yr-evals__btn--sm" disabled={r.s === "run" || r.s === "queued"} aria-label={`Re-run ${c.name}`} onClick={() => rerun([c.id])}>Re-run</button>
                </div>
                <div className="yr-evals__detail" data-open={open === c.id ? "" : undefined}>
                  <div><div className="yr-evals__io">
                    <div><small>Input</small>{c.input}</div>
                    <div><small>Output</small>{failing && c.flaky ? c.output.replace(/ Article:.*$/, "") : c.output}</div>
                    {failing && c.why && <div className="yr-evals__why"><small>Why it failed</small>{c.why}</div>}
                  </div></div>
                </div>
              </li>
            );
          })}
        </ul>
        {!shown.length && <p style={{ color: "var(--ink-dim)", fontSize: 13, margin: "8px 0 0" }}>No cases in this filter.</p>}
      </section>
    </div>
  );
}

export function Demo() {
  return <AppShell active="agents" title="Evals · Support assistant"><Evals /></AppShell>;
}
