// F25 Performance, capacity and determinism monitor: engine timings against their budgets (measured here, one benchmark per slice so the page
// paints), run control (worker vs inline, the optimiser with a time budget, Pause / Resume, Stop keeping the best), UI responsiveness of the open
// project, capacity limits, browser storage, repeated-run determinism (and Monte Carlo on 1 vs 3 workers), money / time precision, the last run.
import React from 'react';
import { tr } from '../../i18n/index.js';
import { BENCHES, runBench, determinism, detRow, spiderHash, capacityRows, storageUsage, moneyCheck, synthDayProject } from '../logic/perfMonitor.ts';
import { BIG, offPage } from '../logic/offPage.js';
import { createRunLog } from '../logic/calcReport.js';
import { startLevel } from '../logic/levelRun.js';
import { runSpiderLevel } from '../../analysis/parity/spiderLevel.js';
import { defaultDragWorkers, levelAsync } from '../../analysis/parity/spiderDragPool.ts';
import { startSimulation } from '../../analysis/risk/mcPool.ts';
import { triInputs } from '../../analysis/risk/benchmark.ts';
import { useAppRev, Chip, Btn, Sec, Kpi, Bar, runKey } from './c04kit.tsx';
import type { WinApi, WinWindowProps } from './winApi.ts';

let lastBench = {}; // results survive closing the window (page session)
const kb = (b: any) => (b == null ? '—' : b > 1048576 ? (b / 1048576).toFixed(2) + ' MB' : (b / 1024).toFixed(1) + ' KB');
const mcPayload = (p: any, iterations?: any, seed?: any) => ({ project: { name: p.name, activities: p.activities, calendars: p.calendars, defaultCal: p.defaultCal, horizon: p.horizon, dataDate: p.dataDate, resources: p.resources || [], dayCost: p.dayCost }, cfg: { inputs: triInputs(p) }, opts: { iterations, seed } });
const mcHash = (r: any) => JSON.stringify(r, (k: any, v?: any) => (k === 'runInfo' ? undefined : ArrayBuffer.isView(v) ? Array.from((v as any)) : v));

export default function F25Window({ api }: WinWindowProps) {
  const t = api.t, app = api.app;
  useAppRev(api);
  const [bench, setBench] = React.useState(lastBench);
  const [busy, setBusy] = React.useState<any>(null);
  const [det, setDet] = React.useState<any>(null);
  const [ui, setUi] = React.useState<any>(null);
  const [opt, setOpt] = React.useState<any>(null);
  const [budget, setBudget] = React.useState(10);
  const [quota, setQuota] = React.useState<any>(null);
  const optH = React.useRef<any>(null);
  const [mcIters, setMcIters] = React.useState(5000);
  const [mc, setMc] = React.useState<any>(null); // { pct, running, result }
  const mcH = React.useRef<any>(null);
  React.useEffect(() => { try { navigator.storage.estimate().then((q: any) => setQuota(q)).catch(() => {}); } catch { /* no storage API */ } }, []);
  React.useEffect(() => () => { if (optH.current) optH.current.cancel(); if (mcH.current) mcH.current.cancel(); }, []);
  const startMc = () => {
    setMc({ pct: 0, running: true });
    mcH.current = startSimulation(mcPayload(app.project, Math.max(100, Math.min(100000, mcIters | 0 || 5000)), 7), {
      onProgress: (done: any, total?: any) => setMc((m: any) => ({ ...m, pct: Math.round((done / Math.max(1, total)) * 100) })),
      onDone: (r: any) => { mcH.current = null; setMc({ pct: 100, running: false, result: r && r.ok !== false ? { iterations: r.iterations, cancelled: r.cancelled || null, mode: (r.runInfo || {}).mode } : { error: (r && r.error) || 'error' } }); },
      onError: (e: any) => { mcH.current = null; setMc({ pct: 0, running: false, result: { error: String(e) } }); },
    });
  };
  const runSet = (ids: any) => {
    let i = 0;
    const next = () => {
      if (i >= ids.length) { setBusy(null); return; }
      const id = ids[i++]; setBusy({ id, done: i - 1, total: ids.length });
      // NFR-003: a benchmark of BIG activities or more (its levellings and CPMs) is timed in the offPage worker; the small one on the page, as before
      const here = () => runBench(app.E, id), b = BENCHES.find((x: any) => x.id === id);
      setTimeout(() => (b && b.n >= BIG ? offPage('bench', [id], here) : Promise.resolve(here())).then((r: any) => { lastBench = { ...lastBench, [id]: r }; setBench(lastBench); setTimeout(next, 30); }, next), 30);
    };
    next();
  };
  const runDet = () => {
    const p = app.project, run = app.spiderRunOf && app.spiderRunOf(app.leveled), o = { runs: 5, seed: (app.tw && app.tw().seed) ?? 12, iters: 300 }, big = p!.activities.length >= BIG;
    setDet({ running: true, big });
    // NFR-003: from BIG activities the day-grid rows (5 CPMs, 5 levellings, 5 searches) are made in the offPage worker and the Spider row by 5 runs in
    // Spider workers (levelAsync), one after the other; under BIG everything runs on the page, as before. A schedule that changed drops the rows.
    const day = big ? offPage('determinism', [p, o], () => determinism(app.E, p, o)) : new Promise((res: any) => setTimeout(() => res(determinism(app.E, p, { ...o, spiderRun: run ? () => runSpiderLevel(p, run.options) : null })), 30));
    const spider = big && run ? (async () => { const hs = []; for (let k = 0; k < o.runs; k++) hs.push(spiderHash(await levelAsync(p, run.options))); return detRow('spider', hs); })() : Promise.resolve(null);
    Promise.all([day, spider]).then(([rows, sp]: any) => {
      if (app.project !== p) { setDet({ dropped: true }); return; }
      setDet({ rows: sp ? [...rows, sp] : rows });
      // Monte Carlo on 1 and 3 workers: the pool merges the blocks in order, so the result must not depend on the worker count
      const payload = mcPayload(p, 750, 7);
      const out = {};
      const one = (w: any) => new Promise((res: any) => startSimulation(payload, { onDone: (r: any) => res(r), onError: (e: any) => res({ ok: false, error: e }) }, { workers: w }));
      one(1).then((a: any) => { (out as any).a = a; return one(3); }).then((b: any) => {
        const ok = (out as any).a && b && (out as any).a.ok !== false && b.ok !== false;
        setDet((d: any) => ({ ...d, mc: { identical: ok && mcHash((out as any).a) === mcHash(b), mode: [((out as any).a.runInfo || {}).mode, (b.runInfo || {}).mode].join(' / '), workers: [((out as any).a.runInfo || {}).workers, (b.runInfo || {}).workers].join(' / ') } }));
      });
    }, (e: any) => setDet({ error: String((e && e.message) || e) }));
  };
  const measureUi = () => {
    if ((app as any)!.state.tab !== 'gantt') api.goTab('gantt'); // the Gantt rows are what the readout counts
    const frames: any = []; let last = performance.now(), n = 0;
    const tick = (now: any) => { frames.push(now - last); last = now; if (++n < 60) requestAnimationFrame(tick); else finish(); };
    const finish = () => {
      const s = frames.slice(1).sort((a: any, b?: any) => a - b), med = s[Math.floor(s.length / 2)], max = s[s.length - 1];
      const t0 = performance.now();
      app.forceUpdate();
      requestAnimationFrame(() => requestAnimationFrame(() => {
        const echo = performance.now() - t0;
        setUi({ trace: frames.slice(1).map((x: any) => Math.round(x * 10) / 10), med: Math.round(med * 10) / 10, max: Math.round(max * 10) / 10, fps: Math.round(1000 / med), echo: Math.round(echo * 10) / 10, dom: document.querySelectorAll('[data-testid^="gt-row-"]').length, n: (app as any)!.project.activities.length });
      }));
    };
    requestAnimationFrame(tick);
  };
  const open10k = () => { const p = synthDayProject(app.E, 10000); app.finishImport('SYN', 'synthetic-10000', p, { warnings: [] }, null, {}); };
  const startOpt = () => {
    setOpt({ pct: 0, done: 0, total: 0, label: '' });
    optH.current = startLevel(api, { method: 'optimization', budgetMs: budget * 1000 }, {
      onProgress: (p: any) => setOpt((o: any) => ({ ...o, ...p })),
      onDone: (r: any) => { optH.current = null; setOpt((o: any) => ({ ...o, done: o.done, result: r })); },
    }, { log: createRunLog(api.prefs('F10'), runKey(api)) });
  };
  const searching = (app as any)!.state.anim && (app as any)!.state.anim.phase === 'searching';
  const paused = searching && !(app as any)!.state.anim.playing;
  const spider = app.calcProfile && app.calcProfile() === 'spider';
  const workers = defaultDragWorkers();
  const caps = capacityRows(app, { cpm100k: (bench as any).cpm100k && (bench as any).cpm100k.status === 'within' });
  let su = { bytes: 0, groups: [] }; try { (su as any) = storageUsage(localStorage); } catch { /* blocked */ }
  const plan = app.leveled || app.baseline;
  let money = null; try { money = moneyCheck(app.E, app.project, plan); } catch { money = null; }
  const runs = createRunLog(api.prefs('F10'), runKey(api)).list(), lastRun = runs[runs.length - 1];
  const kpi = (id: any) => { const b = (bench as any)[id]; return b ? b.ms.min + '–' + b.ms.max + ' ms' : t('ws.perf.not_run'); };
  const detOk = det && det.rows ? det.rows.filter((r: any) => r.identical).length + '/' + det.rows.length : '—';
  return (
    <div className="c4" data-testid="f25">
      <div className="c4-head">
        <span className="c4-title">{t('ws.perf.title')}</span><span className="c4-sub">{t('ws.perf.sub')}</span><span className="c4-grow" />
        <Btn kind="primary" disabled={!!busy} onClick={() => runSet(BENCHES.filter((b: any) => !b.heavy).map((b: any) => b.id))} data-testid="f25-quick">{t('ws.perf.run_quick')}</Btn>
        <Btn disabled={!!busy} onClick={() => runSet(BENCHES.map((b: any) => b.id))} data-testid="f25-all">{t('ws.perf.run_all')}</Btn>
        <Btn kind="link" onClick={() => app.downloadText && app.downloadText('engine-benchmarks.csv', 'id,activities,links,min_ms,max_ms,budget_ms,used_pct,status\n' + Object.values(bench).map((b: any) => [b.id, b.n, b.links, b.ms.min, b.ms.max, b.budgetMs, b.pct, b.status].join(',')).join('\n') + '\n', 'text/csv')}>{t('ws.perf.csv')}</Btn>
      </div>
      <div className="c4-body">
        <div className="c4-kpis">
          <Kpi label="CPM · 10,000" value={kpi('cpm10k')} sub="1 s" testid="f25-k-cpm10k" />
          <Kpi label="CPM · 100,000" value={kpi('cpm100k')} sub="10 s" />
          <Kpi label={t('ws.perf.b_edit5k')} value={kpi('edit5k')} sub="50 ms" />
          <Kpi label="AIRL · 5,000 x 6" value={kpi('rcs5k6')} sub="5 s" />
          <Kpi label={t('ws.perf.det')} value={detOk} sub={det && det.mc ? 'MC 1 / 3: ' + t(det.mc.identical ? 'ws.perf.identical' : 'ws.perf.differs') : ''} />
        </div>
        <Sec title={t('ws.perf.benches')} testid="f25-benches">
          {busy ? <div style={{ marginBottom: 6 }}><span className="c4-sub">{t('ws.perf.running')}: {t('ws.perf.b_' + busy.id)}</span><Bar pct={(busy.done / busy.total) * 100} /></div> : null}
          <table className="c4-tbl"><thead><tr><th>{t('ws.perf.c_bench')}</th><th>{t('ws.perf.c_size')}</th><th className="n">{t('ws.perf.c_result')}</th><th className="n">{t('ws.perf.c_budget')}</th><th>{t('ws.perf.c_used')}</th><th>{t('ws.perf.c_status')}</th><th aria-label={tr('ws.au.col_actions')} /></tr></thead>
            <tbody>{BENCHES.map((b: any) => { const r = (bench as any)[b.id]; return (
              <tr key={b.id} data-testid={'f25-b-' + b.id}><td><b>{t('ws.perf.b_' + b.id)}</b></td>
                <td className="c4-mono">{r ? r.n.toLocaleString('en-GB') + ' act · ' + r.links.toLocaleString('en-GB') + ' links' + (b.resources ? ' · ' + b.resources + ' res' : '') : b.n.toLocaleString('en-GB') + ' act'}</td>
                <td className="n"><b>{r ? r.ms.min + '–' + r.ms.max + ' ms' : '—'}</b></td><td className="n">{b.budgetMs >= 1000 ? b.budgetMs / 1000 + ' s' : b.budgetMs + ' ms'}</td>
                <td style={{ width: 110 }}>{r ? <Bar pct={r.pct} /> : null}</td>
                <td>{r ? <Chip kind={r.status === 'within' ? 'good' : 'bad'}>{t('ws.perf.st_' + r.status)}</Chip> : <Chip kind="na">{t('ws.perf.not_run')}</Chip>}</td>
                <td><Btn kind="link" disabled={!!busy} onClick={() => runSet([b.id])}>{t('ws.c4.run')}</Btn><span className="c4-key">{b.story}</span></td></tr>); })}</tbody></table>
        </Sec>
        <div className="c4-grid">
          <Sec title={t('ws.perf.control')} testid="f25-control">
            <Chip kind="good" testid="f25-mode">{t('ws.perf.mode', { mode: typeof Worker !== 'undefined' ? t('ws.perf.workers', { n: workers }) : t('ws.perf.inline') })}</Chip>
            <div className="c4-note" style={{ margin: '6px 0' }}>{t('ws.perf.mode_note')}</div>
            <div className="c4-field">{t('ws.perf.optimiser')}</div>
            {spider ? <div className="c4-note">{t('ws.perf.opt_day_only')}</div> : (
              <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', marginTop: 4 }}>
                <input type="number" min="1" value={budget} onChange={(e: any) => setBudget(Math.max(1, +e.target.value || 10))} style={{ width: 60 }} aria-label={tr('ws.au.budget_s')} data-testid="f25-budget" /> s
                {!searching ? <Btn kind="primary" onClick={startOpt} data-testid="f25-opt-start">{t('ws.perf.start')}</Btn>
                  : <><Btn onClick={() => app.runOptimize()} data-testid="f25-opt-pause">{paused ? t('ws.perf.resume') : t('ws.perf.pause')}</Btn><Btn onClick={() => optH.current && optH.current.cancel()} data-testid="f25-opt-stop">{t('ws.perf.stop_keep')}</Btn></>}
              </div>)}
            {opt ? <div style={{ marginTop: 6 }} data-testid="f25-opt-state"><span className="c4-mono">{t('ws.perf.opt_state', { done: opt.done || 0, total: opt.total || '…', best: opt.label || '—' })}</span><Bar pct={opt.pct} />
              {opt.result ? <div className="c4-note">{opt.result.finishWd} wd · {opt.result.ms} ms{opt.result.cancelled ? ' · stopped' : opt.result.timedOut ? ' · budget' : ''}</div> : null}</div> : null}
          </Sec>
          <Sec title={t('ws.perf.mc')} testid="f25-mc">
            <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
              <input type="number" min="100" max="100000" step="100" value={mcIters} onChange={(e: any) => setMcIters(Math.max(100, Math.min(100000, parseInt(e.target.value, 10) || 5000)))} style={{ width: 90 }} aria-label={tr('ws.au.mc_iters')} data-testid="f25-mc-iters" /> {t('ws.perf.mc_iters')}
              {!(mc && mc.running) ? <Btn kind="primary" onClick={startMc} data-testid="f25-mc-start">{t('ws.perf.start')}</Btn> : <Btn onClick={() => mcH.current && mcH.current.cancel()} data-testid="f25-mc-cancel">{t('ws.perf.mc_cancel')}</Btn>}
            </div>
            {mc ? <div style={{ marginTop: 6 }} data-testid="f25-mc-state"><Bar pct={mc.pct} />
              {mc.result ? <div className="c4-note" data-testid="f25-mc-result">{mc.result.error ? mc.result.error : mc.result.cancelled ? t('ws.perf.mc_kept', { n: mc.result.cancelled.at, of: mc.result.cancelled.of }) : t('ws.perf.mc_done', { n: mc.result.iterations })}</div> : null}</div> : null}
            <div className="c4-note" style={{ marginTop: 6 }}>{t('ws.perf.mc_note')}</div>
          </Sec>
          <Sec title={t('ws.perf.ui')} testid="f25-ui" right={<Btn onClick={measureUi} data-testid="f25-measure">{t('ws.perf.measure')}</Btn>}>
            {ui ? (<>
              <div>{t('ws.perf.frames', ui)}</div>
              {ui.trace && ui.trace.length ? (() => { const mx = Math.max(33.4, ...ui.trace), W = 3 * ui.trace.length; return (
                <svg width={W} height="44" viewBox={'0 0 ' + W + ' 44'} data-testid="f25-trace" role="img" aria-label={t('ws.perf.trace')} style={{ display: 'block', margin: '4px 0', background: 'var(--panel)', border: '1px solid var(--line)' }}>
                  {ui.trace.map((x: any, i?: any) => <rect key={i} x={i * 3} y={44 - (x / mx) * 40} width="2" height={(x / mx) * 40} fill={x > 16.8 ? 'var(--bad)' : 'var(--ok)'} />)}
                  <line x1="0" x2={W} y1={44 - (16.7 / mx) * 40} y2={44 - (16.7 / mx) * 40} stroke="var(--dim)" strokeDasharray="3 2" />
                </svg>); })() : null}
              <div><Chip kind={ui.echo <= 50 ? 'good' : 'bad'}>{t('ws.perf.echo', { ms: ui.echo })}</Chip></div>
              <div className="c4-mono" data-testid="f25-rows">{t('ws.perf.gantt_rows', { dom: ui.dom, n: ui.n })}</div>
            </>) : <div className="c4-note">—</div>}
            <div style={{ marginTop: 8 }}><Btn kind="link" onClick={open10k} data-testid="f25-open10k">{t('ws.perf.open10k')}</Btn></div>
            <div className="c4-note">{t('ws.perf.open10k_note')}</div>
          </Sec>
        </div>
        <div className="c4-grid">
          <Sec title={t('ws.perf.capacity')} testid="f25-capacity">
            <table className="c4-tbl"><thead><tr><th>{t('ws.perf.c_limit')}</th><th className="n">{t('ws.perf.c_max')}</th><th className="n">{t('ws.perf.c_now')}</th><th>{t('ws.perf.c_state')}</th></tr></thead>
              <tbody>{caps.map((c: any) => <tr key={c.id}><td>{t('ws.perf.l_' + c.id.toLowerCase())}</td><td className="n">{c.id === 'record' ? kb(c.max) : c.max.toLocaleString('en-GB')}</td><td className="n">{c.now == null ? '—' : c.id === 'record' ? kb(c.now) : c.now.toLocaleString('en-GB')}</td><td><Chip kind={c.state === 'tested' ? 'good' : 'na'}>{t('ws.perf.s_' + c.state.replace('-', '_'))}</Chip></td></tr>)}</tbody></table>
          </Sec>
          <Sec title={t('ws.perf.storage')} testid="f25-storage">
            <div>{t('ws.perf.storage_of', { used: kb(su.bytes), quota: quota && quota.quota ? kb(quota.quota) : '—' })}</div>
            <Bar pct={quota && quota.quota ? (su.bytes / quota.quota) * 100 : su.bytes / (5 * 1048576) * 100} />
            {su.groups.slice(0, 6).map((g: any) => <div key={g.prefix} className="c4-row"><span className="c4-mono">{g.prefix}</span><span className="c4-grow" /><span className="c4-mono">{kb(g.bytes)}</span></div>)}
          </Sec>
        </div>
        <Sec title={t('ws.perf.det')} testid="f25-det" right={<Btn onClick={runDet} data-testid="f25-det-run">{t('ws.perf.det_run')}</Btn>}>
          {det && det.rows ? (<>
            {det.rows.map((r: any) => <div key={r.id} className="c4-row" data-testid={'f25-det-' + r.id}><Chip kind={r.identical ? 'good' : 'bad'}>{t(r.identical ? 'ws.perf.identical' : 'ws.perf.differs')}</Chip><span>{t('ws.perf.d_' + r.id, { seed: (app.tw && app.tw().seed) ?? 12 })} x{r.runs}</span><span className="c4-grow" /><span className="c4-key">{r.hashes.join(' ')}</span></div>)}
            <div className="c4-row" data-testid="f25-det-mc">{det.mc ? <Chip kind={det.mc.identical ? 'good' : 'bad'}>{t(det.mc.identical ? 'ws.perf.identical' : 'ws.perf.differs')}</Chip> : <Chip kind="na">…</Chip>}<span>{t('ws.perf.d_workers')}</span><span className="c4-grow" /><span className="c4-key">{det.mc ? det.mc.mode + ' · ' + det.mc.workers : ''}</span></div>
            <div className="c4-row"><Chip kind="na">—</Chip><span>{t('ws.perf.d_os')}</span></div>
          </>) : <div className="c4-note" data-testid="f25-det-note">{det && det.running ? (det.big ? t('ws.perf.det_wait', { n: (app as any)!.project.activities.length }) : t('ws.perf.running')) : det && det.dropped ? t('ws.perf.det_dropped') : det && det.error ? det.error : '—'}</div>}
        </Sec>
        <Sec title={t('ws.perf.money')} testid="f25-money">
          {money ? <div><Chip kind={money.exact ? 'good' : 'bad'}>{t('ws.perf.money_line', { sum: money.sum.toFixed(2), total: money.total.toFixed(2), ok: money.exact ? 'exact' : 'differs' })}</Chip></div> : null}
          <div className="c4-note" style={{ marginTop: 6 }}>{t('ws.perf.money_note')}</div>
        </Sec>
        <div className="c4-stamp" data-testid="f25-footer">{t('ws.perf.footer')}: {lastRun ? t('ws.calc.run_n', { n: lastRun.n }) + ' · ' + (lastRun.engine || '') + ' · ' + (lastRun.ms != null ? lastRun.ms + ' ms' : '—') + ' · ' + new Date(lastRun.at).toLocaleTimeString() : '—'} · {t('ws.perf.auto')}</div>
      </div>
    </div>
  );
}
