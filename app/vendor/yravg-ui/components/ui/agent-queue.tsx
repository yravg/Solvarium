// Agent queue: the work waiting for your agents and how fast it moves – jobs drop into a live queue, glide into free worker slots as growing bars and land in done or failed, while a depth chart shows the backlog build up under a rate limit and drain after it.
import { useEffect, useState } from "react";
import { useCss, useReducedMotion, cx } from "../_shared";

const CSS = `
.yr-agent-queue { width: 100%; max-width: 720px; container-type: inline-size; font-family: var(--font); color: var(--ink); background: var(--surface);
  border: 1px solid var(--line); border-radius: 18px; overflow: hidden; box-shadow: 0 24px 48px -32px rgba(0,0,0,.45); }
.yr-agent-queue__head { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 12px 16px; border-bottom: 1px solid var(--line); }
.yr-agent-queue__title { font-size: 14px; font-weight: 600; flex: 1; min-width: 140px; }
.yr-agent-queue__btn { font: inherit; font-size: 12px; padding: 5px 10px; border-radius: 8px; border: 1px solid var(--line); background: transparent;
  color: var(--ink); cursor: pointer; transition: background 160ms, transform 160ms cubic-bezier(.34,1.56,.64,1); }
.yr-agent-queue__btn:hover:not(:disabled) { background: color-mix(in srgb, var(--ink) 6%, transparent); }
.yr-agent-queue__btn:active:not(:disabled) { transform: scale(.94); }
.yr-agent-queue__btn:disabled { opacity: .4; cursor: not-allowed; }
.yr-agent-queue__btn:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.yr-agent-queue__step { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: var(--ink-dim); }
.yr-agent-queue__stats { display: grid; grid-template-columns: repeat(3, 1fr); border-bottom: 1px solid var(--line); }
.yr-agent-queue__stat { padding: 10px 16px; border-right: 1px solid var(--line); }
.yr-agent-queue__stat:last-child { border-right: 0; }
.yr-agent-queue__k { font-size: 11px; color: var(--ink-faint); text-transform: uppercase; letter-spacing: .06em; }
.yr-agent-queue__v { font-size: 22px; font-weight: 650; font-variant-numeric: tabular-nums; letter-spacing: -.02em; display: flex; align-items: baseline; gap: 4px; }
.yr-agent-queue__v small { font-size: 11px; font-weight: 500; color: var(--ink-faint); letter-spacing: 0; }
.yr-agent-queue__roll { display: inline-flex; height: 1.15em; line-height: 1.15em; overflow: hidden; }
.yr-agent-queue__col { display: flex; flex-direction: column; transition: transform 520ms cubic-bezier(.34,1.56,.64,1); }
.yr-agent-queue__spark { display: block; width: 100%; height: 18px; margin-top: 2px; }
.yr-agent-queue__spark path { fill: none; stroke: var(--accent); stroke-width: 1.5; vector-effect: non-scaling-stroke; }
.yr-agent-queue__body { display: grid; grid-template-columns: minmax(130px, 1fr) minmax(200px, 2fr) minmax(130px, 1fr); }
@container (max-width: 540px) { .yr-agent-queue__body { grid-template-columns: 1fr; } .yr-agent-queue__zone { border-right: 0; border-bottom: 1px solid var(--line); } }
.yr-agent-queue__zone { padding: 12px 14px 14px; border-right: 1px solid var(--line); min-height: 210px; display: flex; flex-direction: column; gap: 6px; }
.yr-agent-queue__zone:last-child { border: 0; }
.yr-agent-queue__label { font-size: 11px; color: var(--ink-faint); text-transform: uppercase; letter-spacing: .06em; margin-bottom: 2px; }
.yr-agent-queue__chip { font-size: 12px; padding: 6px 9px; border-radius: 8px; border: 1px solid var(--line); background: color-mix(in srgb, var(--ink) 3%, var(--surface));
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; animation: yr-agent-queue-drop 560ms cubic-bezier(.34,1.56,.64,1); }
@keyframes yr-agent-queue-drop { from { opacity: 0; transform: translateY(-18px) scale(.94); } }
.yr-agent-queue__more { font-size: 12px; color: var(--ink-faint); padding-left: 2px; }
.yr-agent-queue__slot { position: relative; height: 36px; border-radius: 9px; overflow: hidden; border: 1px dashed var(--line-strong);
  display: flex; align-items: center; padding: 0 10px; font-size: 12px; color: var(--ink-faint); }
.yr-agent-queue__slot[data-busy] { border-style: solid; border-color: color-mix(in srgb, var(--accent) 40%, var(--line)); color: var(--ink); }
.yr-agent-queue__bar { position: absolute; left: 0; top: 0; bottom: 0; background: color-mix(in srgb, var(--accent) 20%, transparent); transition: width 120ms linear; }
.yr-agent-queue__job { position: relative; display: flex; width: 100%; gap: 8px; animation: yr-agent-queue-glide 520ms cubic-bezier(.22,1,.36,1); }
.yr-agent-queue__job span:first-child { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.yr-agent-queue__job span:last-child { font: 11px var(--mono); color: var(--ink-dim); }
@keyframes yr-agent-queue-glide { from { opacity: 0; transform: translateX(-36px); } }
.yr-agent-queue__done { font-size: 12px; display: flex; gap: 6px; align-items: center; animation: yr-agent-queue-land 480ms cubic-bezier(.34,1.56,.64,1); }
.yr-agent-queue__done span:nth-child(2) { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: var(--ink-dim); }
.yr-agent-queue__done span:last-child { font: 11px var(--mono); color: var(--ink-faint); }
.yr-agent-queue__tick { width: 16px; height: 16px; border-radius: 50%; display: grid; place-items: center; background: color-mix(in srgb, var(--ok) 22%, transparent); color: var(--ok); flex: none; }
@keyframes yr-agent-queue-land { from { opacity: 0; transform: translateX(-20px) scale(.9); } }
.yr-agent-queue__limit { font-size: 11.5px; font-weight: 600; padding: 3px 9px; border-radius: 99px; color: var(--ink); background: color-mix(in srgb, var(--warn) 22%, transparent);
  font-variant-numeric: tabular-nums; animation: yr-agent-queue-land 420ms cubic-bezier(.34,1.56,.64,1); }
.yr-agent-queue__depth { padding: 10px 16px 8px; border-bottom: 1px solid var(--line); }
.yr-agent-queue__depth-k { display: flex; gap: 12px; align-items: center; font-size: 11px; color: var(--ink-faint); text-transform: uppercase; letter-spacing: .06em; }
.yr-agent-queue__depth-k span:first-child { flex: 1; }
.yr-agent-queue__key { display: inline-flex; align-items: center; gap: 5px; text-transform: none; letter-spacing: 0; }
.yr-agent-queue__key::before { content: ""; width: 10px; height: 8px; border-radius: 2px; background: var(--c); }
.yr-agent-queue__chart { display: block; width: 100%; height: 56px; margin-top: 6px; overflow: visible; }
.yr-agent-queue__area { fill: color-mix(in srgb, var(--accent) 18%, transparent); }
.yr-agent-queue__line { fill: none; stroke: var(--accent); stroke-width: 1.6; vector-effect: non-scaling-stroke; stroke-linejoin: round; }
.yr-agent-queue__band { fill: color-mix(in srgb, var(--warn) 20%, transparent); }
.yr-agent-queue__slot[data-limited] { border-style: solid; border-color: var(--warn); color: var(--ink-dim);
  background: repeating-linear-gradient(-45deg, color-mix(in srgb, var(--warn) 14%, transparent) 0 6px, transparent 6px 12px); }
.yr-agent-queue__slot[data-limited] .yr-agent-queue__bar { background: color-mix(in srgb, var(--warn) 22%, transparent); }
.yr-agent-queue__sub { font-size: 11px; color: var(--ink-faint); text-transform: uppercase; letter-spacing: .06em; margin: 8px 0 2px; }
.yr-agent-queue__fail { font-size: 12px; display: flex; gap: 6px; align-items: center; animation: yr-agent-queue-land 480ms cubic-bezier(.34,1.56,.64,1); }
.yr-agent-queue__fail > span:nth-child(2) { flex: 1; min-width: 0; display: grid; }
.yr-agent-queue__fail b, .yr-agent-queue__fail small { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.yr-agent-queue__fail b { font-weight: 500; color: var(--ink-dim); }
.yr-agent-queue__fail small { font-size: 11px; color: var(--danger); }
.yr-agent-queue__x { width: 16px; height: 16px; border-radius: 50%; display: grid; place-items: center; background: color-mix(in srgb, var(--danger) 20%, transparent); color: var(--danger); flex: none; }
.yr-agent-queue__btn--sm { font-size: 11px; padding: 2px 7px; }
.yr-agent-queue.is-reduced * { transition: none !important; animation: none !important; }
`;

export type QueueJob = { id: number; name: string; size: number; queued: number; start?: number; end?: number; slot?: number; fail?: string };
type Sim = {
  now: number; seq: number; next: number; burst: number; queue: QueueJob[]; running: QueueJob[]; done: QueueJob[]; failed: QueueJob[];
  /** rate limit: workers hold until limitedUntil; the next one hits at limitAt */
  limitedUntil: number; limitAt: number;
  /** queue depth sampled once a second, last minute */
  depth: { d: number; lim: boolean }[];
};

export type AgentQueueProps = { title: string; jobNames: string[]; workerNames: string[] };

const TICK = 120;
const LIMIT = 6500;
const WHY = ["Timed out after 30 s", "Source file missing", "Upstream returned 500"];
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

function addJobs(s: Sim, n: number, names: string[]): Sim {
  const queue = [...s.queue];
  let seq = s.seq;
  for (let i = 0; i < n; i++) {
    seq++;
    queue.push({ id: seq, name: names[seq % names.length], size: rnd(3500, 9000), queued: s.now, fail: Math.random() < 0.12 ? WHY[Math.floor(Math.random() * WHY.length)] : undefined });
  }
  return { ...s, seq, queue };
}

function step(prev: Sim, workers: number, names: string[]): Sim {
  let s = { ...prev, now: prev.now + TICK };
  // Arrivals come in waves so the queue visibly fills and drains.
  if (s.now >= s.next) {
    const burst = (s.burst + 1) % 14;
    s = { ...addJobs(s, 1, names), burst, next: s.now + (burst < 6 ? rnd(500, 1100) : rnd(1600, 3200)) };
  }
  if (s.now >= s.limitAt) s = { ...s, limitedUntil: s.now + LIMIT, limitAt: s.now + rnd(26000, 34000) };
  const { now } = s;
  const limited = now < s.limitedUntil;
  const queue = [...s.queue], done = [...s.done], failed = [...s.failed];
  // under a rate limit running jobs hold their progress and nothing new starts
  const running = s.running.flatMap((j) => {
    if (limited) return [{ ...j, start: j.start! + TICK }];
    if (now - j.start! < j.size) return [j];
    (j.fail ? failed : done).unshift({ ...j, end: now });
    return [];
  });
  if (!limited) for (let slot = 0; slot < workers && queue.length; slot++)
    if (!running.some((j) => j.slot === slot)) running.push({ ...queue.shift()!, start: now, slot });
  const depth = now % 1000 < TICK ? [...s.depth, { d: queue.length, lim: limited }].slice(-60) : s.depth;
  return { ...s, queue, running, done: done.filter((j) => now - j.end! < 60000), failed: failed.slice(0, 3), depth };
}

function Roll({ n }: { n: number }) {
  const s = String(n);
  return (
    <span className="yr-agent-queue__roll" aria-hidden="true">
      {[...s].map((d, i) => (
        <span key={s.length - i} className="yr-agent-queue__col" style={{ transform: `translateY(${-Number(d) * 1.15}em)` }}>
          {"0123456789".split("").map((x) => <span key={x}>{x}</span>)}
        </span>
      ))}
    </span>
  );
}

export function AgentQueue({ title, jobNames, workerNames }: AgentQueueProps) {
  useCss("agent-queue", CSS);
  const reduced = useReducedMotion();
  const [workers, setWorkers] = useState(3);
  const [paused, setPaused] = useState(false);
  const [sim, setSim] = useState<Sim>(() => {
    let s: Sim = { now: 0, seq: 0, next: 0, burst: 0, queue: [], running: [], done: [], failed: [], limitedUntil: 0, limitAt: 30000, depth: [] };
    for (let i = 0; i < 500; i++) s = step(s, 3, jobNames); // warm up 60 s, through one rate limit, so the chart starts filled
    return s;
  });

  useEffect(() => {
    if (paused || reduced) return;
    const t = setInterval(() => setSim((s) => step(s, workers, jobNames)), TICK);
    return () => clearInterval(t);
  }, [paused, reduced, workers]);

  const perMin = sim.done.length;
  const started = [...sim.running, ...sim.done].filter((j) => j.start! > sim.now - 30000);
  const wait = started.length ? started.reduce((a, j) => a + (j.start! - j.queued), 0) / started.length / 1000 : 0;
  // Finished jobs per 5 s over the last minute, oldest first.
  const buckets = Array.from({ length: 12 }, (_, i) => sim.done.filter((j) => Math.floor((sim.now - j.end!) / 5000) === 11 - i).length);
  const top = Math.max(2, ...buckets);
  const spark = buckets.map((b, i) => `${i ? "L" : "M"}${(i / 11) * 100} ${18 - (b / top) * 16}`).join(" ");
  const pending = sim.queue.length;
  const limited = sim.now < sim.limitedUntil;
  const deepest = Math.max(4, ...sim.depth.map((p) => p.d));
  const dx = (i: number) => (i / 59) * 100;
  const dy = (d: number) => 40 - (d / deepest) * 36;
  const line = sim.depth.map((p, i) => `${i ? "L" : "M"}${dx(i)} ${dy(p.d)}`).join(" ");
  const retry = (j: QueueJob) => setSim((s) => ({ ...s, failed: s.failed.filter((x) => x.id !== j.id),
    queue: [...s.queue, { id: j.id, name: j.name, size: j.size, queued: s.now }] }));

  return (
    <div className={cx("yr-agent-queue", reduced && "is-reduced")}>
      <div className="yr-agent-queue__head">
        <span className="yr-agent-queue__title">{title}</span>
        <span className="yr-agent-queue__step" role="group" aria-label="Workers">
          <button type="button" className="yr-agent-queue__btn" aria-label="Remove a worker" disabled={workers <= 1} onClick={() => setWorkers((w) => w - 1)}>−</button>
          <span aria-live="polite">{workers} workers</span>
          <button type="button" className="yr-agent-queue__btn" aria-label="Add a worker" disabled={workers >= workerNames.length} onClick={() => setWorkers((w) => w + 1)}>+</button>
        </span>
        {limited && <span className="yr-agent-queue__limit" role="status">Rate limited, resumes in {Math.ceil((sim.limitedUntil - sim.now) / 1000)}s</span>}
        <button type="button" className="yr-agent-queue__btn" onClick={() => setSim((s) => addJobs(s, 5, jobNames))}>Add 5 jobs</button>
        <button type="button" className="yr-agent-queue__btn" disabled={limited} onClick={() => setSim((s) => ({ ...s, limitedUntil: s.now + LIMIT }))}>Hit rate limit</button>
        <button type="button" className="yr-agent-queue__btn" aria-pressed={paused} onClick={() => setPaused((p) => !p)}>{paused ? "Resume" : "Pause"}</button>
      </div>
      <div className="yr-agent-queue__stats">
        <div className="yr-agent-queue__stat" aria-label={`${pending} waiting`}>
          <div className="yr-agent-queue__k">Waiting</div><div className="yr-agent-queue__v"><Roll n={pending} /><small>jobs</small></div>
        </div>
        <div className="yr-agent-queue__stat" aria-label={`${perMin} jobs finished in the last minute`}>
          <div className="yr-agent-queue__k">Throughput</div><div className="yr-agent-queue__v"><Roll n={perMin} /><small>per min</small></div>
          <svg className="yr-agent-queue__spark" viewBox="0 0 100 18" preserveAspectRatio="none" aria-hidden="true"><path d={spark} /></svg>
        </div>
        <div className="yr-agent-queue__stat" aria-label={`Average wait ${wait.toFixed(1)} seconds`}>
          <div className="yr-agent-queue__k">Avg wait</div><div className="yr-agent-queue__v">{wait.toFixed(1)}<small>s</small></div>
        </div>
      </div>
      <div className="yr-agent-queue__depth">
        <div className="yr-agent-queue__depth-k">
          <span>Backlog, last minute</span>
          <span className="yr-agent-queue__key" style={{ ["--c" as string]: "var(--accent)" }}>Waiting jobs</span>
          <span className="yr-agent-queue__key" style={{ ["--c" as string]: "color-mix(in srgb, var(--warn) 45%, transparent)" }}>Rate limited</span>
        </div>
        <svg className="yr-agent-queue__chart" viewBox="0 0 100 40" preserveAspectRatio="none" role="img"
          aria-label={`Queue depth over the last minute, now ${pending}, peak ${Math.max(0, ...sim.depth.map((p) => p.d))}`}>
          {sim.depth.map((p, i) => p.lim && <rect key={i} className="yr-agent-queue__band" x={dx(i) - 50 / 59} y="0" width={100 / 59} height="40" />)}
          {line && <path className="yr-agent-queue__area" d={`${line} L${dx(sim.depth.length - 1)} 40 L0 40 Z`} />}
          {line && <path className="yr-agent-queue__line" d={line} />}
        </svg>
      </div>
      <div className="yr-agent-queue__body">
        <div className="yr-agent-queue__zone" aria-label="Queue">
          <div className="yr-agent-queue__label">Queue</div>
          {sim.queue.slice(0, 5).map((j) => <div key={j.id} className="yr-agent-queue__chip">{j.name}</div>)}
          {sim.queue.length > 5 && <div className="yr-agent-queue__more">+{sim.queue.length - 5} more</div>}
          {!sim.queue.length && <div className="yr-agent-queue__more">Empty, workers are keeping up</div>}
        </div>
        <div className="yr-agent-queue__zone" aria-label="Workers">
          <div className="yr-agent-queue__label">Workers</div>
          {workerNames.slice(0, workers).map((w, slot) => {
            const j = sim.running.find((x) => x.slot === slot);
            const p = j ? Math.min(1, (sim.now - j.start!) / j.size) : 0;
            return (
              <div key={w} className="yr-agent-queue__slot" data-busy={j ? "" : undefined} data-limited={limited || undefined}
                role="progressbar" aria-label={`${w}: ${j ? j.name : "free"}${limited ? ", held by rate limit" : ""}`} aria-valuenow={Math.round(p * 100)} aria-valuemin={0} aria-valuemax={100}>
                {j ? (
                  <>
                    <div className="yr-agent-queue__bar" style={{ width: `${p * 100}%` }} />
                    <div key={j.id} className="yr-agent-queue__job"><span>{w} · {j.name}</span><span>{Math.round(p * 100)}%</span></div>
                  </>
                ) : limited ? `${w} is held` : `${w} is free`}
              </div>
            );
          })}
        </div>
        <div className="yr-agent-queue__zone" aria-label="Done">
          <div className="yr-agent-queue__label">Done</div>
          {sim.done.slice(0, 4).map((j) => (
            <div key={j.id} className="yr-agent-queue__done">
              <span className="yr-agent-queue__tick" aria-hidden="true"><svg width="9" height="9" viewBox="0 0 10 10"><path d="M2 5.5 4.2 7.5 8 3" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg></span>
              <span>{j.name}</span><span>{((j.end! - j.queued) / 1000).toFixed(0)}s</span>
            </div>
          ))}
          <div className="yr-agent-queue__sub">Failed</div>
          {!sim.failed.length && <div className="yr-agent-queue__more">Nothing failed</div>}
          {sim.failed.map((j) => (
            <div key={j.id} className="yr-agent-queue__fail">
              <span className="yr-agent-queue__x" aria-hidden="true"><svg width="8" height="8" viewBox="0 0 8 8"><path d="M1.5 1.5l5 5M6.5 1.5l-5 5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg></span>
              <span><b>{j.name}</b><small>{j.fail}</small></span>
              <button type="button" className="yr-agent-queue__btn yr-agent-queue__btn--sm" aria-label={`Retry ${j.name}`} onClick={() => retry(j)}>Retry</button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function Demo() {
  return (
    <AgentQueue
      title="Fabrikam back office queue"
      workerNames={["Atlas", "Scout", "Forge", "Relay", "Pilot"]}
      jobNames={["Tag support ticket", "Match bank payment", "Resize product photos", "Summarise call notes", "Check VAT number",
        "Translate FAQ entry", "Merge duplicate contact", "Draft follow-up email", "Classify receipt", "Update stock count"]}
    />
  );
}
