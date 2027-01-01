// F41 Levelling benchmark vs Spider: SchedMate's levelling against stored Spider results with tolerances (synthetic RSC exports and the open project
// through spiderParity.js, House A from the user's own file, the PSPLIB invariants), the goal meter of G2, the days strip, CSV and Markdown.
import React, { useState, useMemo } from 'react';
import { tr } from '../../i18n/index.js';
import { pressable } from '../logic/gridA11y.ts';
import { benchSynthetic, benchOpenProject, benchHouseA, benchPsplib, goalMeter, benchCsv, benchMarkdown, SYNTHETIC_RSC, runBenchSearch, suiteChips } from '../logic/levelBench.ts';
import { replayJ12051 } from '../logic/levelResults.ts';
import { calcCommand } from './F10Window.tsx';
import { spiderToProject } from '../../io/spider.js';
import { useAppRev, useJ227, j227Sources, Chip, Btn, Sec, signed } from './c04kit.tsx';

interface BenchRow {
  id: string;
  set: string;
  method: string;
  note?: string;
  tol: string;
  result: string;
  spider: { date?: string | null; days?: number | null; cost?: number | null };
  ours: { date?: string | null; days?: number | null };
}

interface GoalMeter {
  met: boolean;
  pass: number;
  within: number;
  evaluated: number;
  pct: number;
  skip: number;
  worst?: { pct: number; id: string } | null;
}

interface SuiteChip {
  id: string;
  pass: number;
  total: number;
  skip: number;
}

interface BenchSearchRes {
  mk: number;
  ms: number;
  evals: number;
  total: number;
  stoppedAtBound: boolean;
}

interface ReplayRes {
  mk: number | null;
  ok: boolean;
  error?: unknown;
}

interface F41Ext {
  effort?: string;
  seed?: number;
  stopAtBound?: boolean;
}

interface F41Api {
  t: (k: string, v?: Record<string, unknown>) => string;
  ext: (id: string) => F41Ext | null | undefined;
  setExt: (id: string, val: F41Ext, label: string) => void;
  goTab: (tab: string) => void;
  on?: (ev: string, fn: () => void) => () => void;
  app: {
    project?: { name: string; spiderSource?: unknown; [k: string]: unknown };
    state: { tests?: unknown[] };
    E: { buildJ30: () => unknown; buildFromSMText: (text: string, name: string) => unknown };
    tw?: () => { seed?: number };
    leveled?: unknown;
    gtSet: (k: string, v: unknown) => void;
    downloadText?: (name: string, text: string, mime: string) => void;
    [k: string]: unknown;
  };
}

const lc = (s: string) => String(s).toLowerCase();
const RCS = ['standard', 'advanced', 'optimization', 'optimizationplus'];
const BENCH = ['cpm', 'alapstart', 'asapstartdesc', 'hammockcost', 'hammockcostopt'];
const RES_KIND: Record<string, string> = { pass: 'good', within: 'good', fail: 'bad', skip: 'na' };

export default function F41Window({ api }: { api: F41Api }) {
  const t = api.t, app = api.app, rev = useAppRev(api);
  const j = useJ227(api) as ReplayRes | null;
  const [casa, setCasa] = useState<{ name: string; project: unknown; scen: string } | null>(null); // { name, project, scen }
  const [scen, setScen] = useState('s2');
  const [stamp, setStamp] = useState<number | null>(null);
  const [msg, setMsg] = useState('');
  const ext: F41Ext = api.ext('F41') || {};
  const ctl = {
    effort: ext.effort && ['quick', 'standard', 'deep'].includes(ext.effort) ? ext.effort : 'standard',
    seed: typeof ext.seed === 'number' && Number.isFinite(ext.seed) ? ext.seed : ((app.tw ? app.tw().seed : null) ?? 12),
    stopAtBound: ext.stopAtBound !== false,
  };
  const setCtl = (patch: Partial<F41Ext>) => api.setExt('F41', { ...ctl, ...patch }, t('ws.bench.title'));
  const [runs, setRuns] = useState<Record<string, BenchSearchRes>>({});
  const [busyRow, setBusyRow] = useState<string | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [last, setLast] = useState<{ at: number; ms: number | null; what: string } | null>(null); // { at, ms, what }
  const [replayed, setReplayed] = useState<ReplayRes | null>(null);
  const rows = useMemo<BenchRow[]>(() => {
    const open = benchOpenProject(app.project);
    return [...benchSynthetic(), ...(open ? [open] : []), ...benchHouseA(casa && casa.project, casa && casa.scen), ...benchPsplib({ tests: (app.state.tests || []) as never, j227: (replayed || j) as never, runs })] as unknown as BenchRow[];
  }, [rev, casa, j, stamp, app.state.tests, runs, replayed]); // eslint-disable-line react-hooks/exhaustive-deps
  const m: GoalMeter = goalMeter(rows);
  const label = (r: BenchRow) => (RCS.includes(lc(r.method)) ? t('ws.rcs.m_' + lc(r.method)) : BENCH.includes(lc(r.method)) ? t('ws.bench.m_' + lc(r.method)) : r.method);
  const noteTxt = (r: BenchRow) => (r.note === 'fixture' ? t('ws.bench.n_fixture') : r.note === 'cost' ? t('ws.bench.n_cost') : r.note || '');
  const load = (file: File | null | undefined) => {
    if (!file) return;
    file.text().then(text => {
      const { project } = spiderToProject(text);
      setCasa({ name: file.name, project, scen }); setMsg('');
    }).catch((e: unknown) => {
      const err = e as { message?: string } | null | undefined;
      setMsg(String((err && err.message) || e));
    });
  };
  const stamp0 = (what: string, ms: number | null) => setLast({ at: Date.now(), ms, what });
  // Run selected row: the two search rows run the app's own seeded search with the effort, seed and stop-at-bound above; any other row is recomputed
  const runRow = () => {
    const id = sel || 'j30';
    if (id !== 'j30' && id !== 'j120w') { setStamp(Date.now()); stamp0(id, null); setMsg(t('ws.bench.recomputed', { id })); return; }
    setBusyRow(id); setMsg('');
    setTimeout(async () => {
      try {
        let res: BenchSearchRes;
        if (id === 'j30') res = runBenchSearch(app.E, app.E.buildJ30(), { seed: ctl.seed, effort: ctl.effort, stopAt: (ctl.stopAtBound ? 43 : null) as never });
        else {
          const src = await j227Sources(api);
          if (!src) throw new Error(t('ws.bench.no_j227'));
          res = runBenchSearch(app.E, app.E.buildFromSMText(src.text, 'j12051_2.sm'), { seed: ctl.seed, effort: ctl.effort, stopAt: (ctl.stopAtBound ? 227 : null) as never, warm: src.order as never });
        }
        setRuns(r => ({ ...r, [id]: res }));
        stamp0(id, res.ms);
        setMsg(t('ws.bench.ran', { id, mk: res.mk, n: res.evals, total: res.total, stop: res.stoppedAtBound ? t('ws.bench.at_bound') : '' }));
      } catch (e: unknown) {
        const err = e as { message?: string } | null | undefined;
        setMsg(String((err && err.message) || e));
      }
      setBusyRow(null);
    }, 20);
  };
  const replay = async () => {
    try {
      const src = await j227Sources(api);
      if (!src) throw new Error(t('ws.bench.no_j227'));
      const t0 = performance.now(), r: ReplayRes = replayJ12051(app.E, src.text, src.order);
      setReplayed(r); stamp0('replay', Math.round((performance.now() - t0) * 10) / 10);
      setMsg(t('ws.bench.replayed', { mk: r.mk, ok: r.ok ? t('ws.bench.audit_ok') : t('ws.bench.audit_bad') }));
    } catch (e: unknown) {
      const err = e as { message?: string } | null | undefined;
      setMsg(String((err && err.message) || e));
    }
  };
  const overlay = () => {
    const go = () => { app.gtSet('showCompared', true); app.gtSet('compareKey', 'baseline'); api.goTab('gantt'); };
    if (app.leveled) go(); else calcCommand(api, 'level', null, go);
  };
  const useOpen = () => { if (app.project && app.project.spiderSource) setCasa({ name: app.project.name, project: app.project, scen }); };
  const copy = (text: string) => { try { navigator.clipboard.writeText(text).then(() => setMsg(t('ws.bench.copied')), () => setMsg(t('ws.bench.copied'))); } catch { setMsg(text.slice(0, 80)); } };
  const maxDays = Math.max(1, ...rows.flatMap(r => [r.spider.days || 0, r.ours.days || 0]));
  const barRows = rows.filter((r): r is BenchRow & { spider: { days: number }; ours: { days: number } } => !!r.spider.days && r.ours.days != null);
  const jcur = replayed || j;
  return (
    <div className="c4" data-testid="f41">
      <div className="c4-head">
        <span className="c4-title">{t('ws.bench.title')}</span>
        <Chip kind={m.met ? 'good' : 'bad'} testid="f41-goal">{t(m.met ? 'ws.bench.goal_met' : 'ws.bench.goal_not')}</Chip>
        <span className="c4-grow" />
        {msg ? <span className="c4-sub">{msg}</span> : null}
        <Btn kind="primary" onClick={() => { setStamp(Date.now()); stamp0('all', null); }} data-testid="f41-run">{t('ws.bench.run')}</Btn>
        <Btn onClick={replay} data-testid="f41-replay">{t('ws.bench.replay')}</Btn>
        <Btn onClick={runRow} disabled={!!busyRow} data-testid="f41-run-row">{busyRow ? t('ws.bench.running') : t('ws.bench.run_row')}</Btn>
        <Btn onClick={() => copy(benchMarkdown(rows, m))} data-testid="f41-md">{t('ws.bench.md')}</Btn>
        <Btn kind="link" onClick={() => app.downloadText && app.downloadText('levelling-vs-spider.csv', benchCsv(rows), 'text/csv')}>{t('ws.bench.csv')}</Btn>
      </div>
      <div className="c4-body">
        <div className="c4-grid">
          <Sec title={t('ws.bench.goal')} kind={m.met ? 'good' : 'bad'} testid="f41-meter">
            <div style={{ fontSize: 26, fontWeight: 700, fontFamily: 'var(--font-mono)' }} data-testid="f41-score">{m.pass + m.within} / {m.evaluated} <span style={{ fontSize: 14 }}>{m.pct} %</span></div>
            <div className="c4-note">{t('ws.bench.within', { n: m.pass + m.within, m: m.evaluated, pct: m.pct, skip: m.skip })}</div>
            {m.worst ? <div className="c4-note">{t('ws.bench.worst', { pct: signed(m.worst.pct, 1), id: m.worst.id })}</div> : null}
            <div className="c4-note"><b>{t('ws.bench.rule')}</b></div>
          </Sec>
          <Sec title={t('ws.bench.fixtures')} testid="f41-fixtures">
            <div className="c4-row"><Chip kind="good">ok</Chip>{t('ws.bench.fx_syn', { n: SYNTHETIC_RSC.length })}</div>
            <div className="c4-row"><Chip kind={j ? 'good' : 'na'}>{j ? 'ok' : '…'}</Chip>{t('ws.bench.fx_psplib')}</div>
            <div className="c4-row" style={{ flexWrap: 'wrap' }}><Chip kind={casa ? 'good' : 'na'}>{casa ? 'ok' : t('ws.c4.skip')}</Chip>{casa ? t('ws.bench.fx_loaded', { name: casa.name, scen: casa.scen }) : t('ws.bench.fx_casa')}</div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginTop: 4 }}>
              <label className="c4-field" style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>{t('ws.bench.scenario')}
                <select style={{ minWidth: '4rem' }} value={scen} onChange={(e) => { setScen(e.target.value); if (casa) setCasa({ ...casa, scen: e.target.value }); }} data-testid="f41-scen">{['s1', 's2', 's3'].map(s => <option key={s} value={s}>{s}</option>)}</select></label>
              <input type="file" accept=".json" onChange={(e) => load(e.target.files && e.target.files[0])} aria-label={tr('ws.au.bench_file')} data-testid="f41-file" style={{ fontSize: 11 }} />
              {app.project && app.project.spiderSource ? <Btn kind="link" onClick={useOpen}>{t('ws.bench.fx_open')}</Btn> : null}
            </div>
          </Sec>
        </div>
        <Sec title={t('ws.bench.ctl')} testid="f41-controls">
          <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center' }}>
            <label className="c4-field" style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>{t('ws.opts.effort')}
              <select value={ctl.effort} onChange={(e) => setCtl({ effort: e.target.value })} data-testid="f41-effort">{['quick', 'standard', 'deep'].map(v => <option key={v} value={v}>{v}</option>)}</select></label>
            <label className="c4-field" style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>{t('ws.opts.seed')}
              <input type="number" min="1" max="99999999" style={{ width: 110 }} value={ctl.seed} onChange={(e) => setCtl({ seed: Math.max(1, Math.min(99999999, parseInt(e.target.value, 10) || 12)) })} data-testid="f41-seed" /></label>
            <label className="c4-field" style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>{t('ws.bench.stop_bound')}
              <select value={ctl.stopAtBound ? 'on' : 'off'} onChange={(e) => setCtl({ stopAtBound: e.target.value === 'on' })} data-testid="f41-stop">{['on', 'off'].map(v => <option key={v} value={v}>{t('ws.c4.' + v)}</option>)}</select></label>
            {last ? <span className="c4-key" data-testid="f41-last">{t('ws.bench.last', { time: new Date(last.at).toISOString().slice(0, 19).replace('T', ' '), what: last.what, ms: last.ms == null ? '' : ' · ' + last.ms + ' ms' })}</span> : null}
          </div>
          <div className="c4-note" style={{ marginTop: 6 }}>{t('ws.bench.ctl_note')}</div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }} data-testid="f41-chips">
            {(suiteChips(rows) as SuiteChip[]).map(c => <Chip key={c.id} kind={c.skip === c.total ? 'na' : c.pass === c.total ? 'good' : 'bad'} testid={'f41-chip-' + c.id}>{t('ws.bench.s_' + c.id)} {c.pass}/{c.total}{c.skip ? ' · ' + t('ws.bench.skipped', { n: c.skip }) : ''}</Chip>)}
          </div>
        </Sec>
        <Sec title={t('ws.bench.cmp') + ' · ' + rows.length} testid="f41-table">
          <table className="c4-tbl">
            <thead>
              <tr><th>#</th><th>{t('ws.bench.c_set')}</th><th>{t('ws.bench.c_method')}</th><th colSpan={3}>{t('ws.bench.c_spider')}</th><th colSpan={2}>{t('ws.bench.c_ours')}</th><th className="n">{t('ws.bench.c_delta')}</th><th>{t('ws.bench.c_tol')}</th><th>{t('ws.bench.c_res')}</th></tr>
              <tr><th aria-label={tr('ws.au.col_actions')} /><th aria-label={tr('ws.au.col_actions')} /><th aria-label={tr('ws.au.col_actions')} /><th>{t('ws.bench.c_date')}</th><th className="n">{t('ws.bench.c_days')}</th><th className="n">{t('ws.bench.c_cost')}</th><th>{t('ws.bench.c_date')}</th><th className="n">{t('ws.bench.c_days')}</th><th aria-label={tr('ws.au.col_actions')} /><th aria-label={tr('ws.au.col_actions')} /><th aria-label={tr('ws.au.col_actions')} /></tr>
            </thead>
            <tbody>{rows.map((r, i) => {
              const d = r.spider.days && r.ours.days != null ? Math.round((r.ours.days - r.spider.days) * 100) / 100 : null;
              return (
                <tr key={r.id} data-testid={'f41-row-' + r.id} {...pressable(() => setSel(r.id))} style={{ cursor: 'pointer', background: sel === r.id ? '#F3E5C3' : undefined }} aria-selected={sel === r.id}>
                  <td className="n">{i + 1}</td><td>{r.set}</td><td><b>{label(r)}</b>{noteTxt(r) ? <div className="c4-key">{noteTxt(r)}</div> : null}</td>
                  <td className="c4-mono">{r.spider.date || '—'}</td><td className="n">{r.spider.days ?? '—'}</td><td className="n">{r.spider.cost != null ? 'R$' + r.spider.cost.toLocaleString('en-GB', { minimumFractionDigits: 2 }) : '—'}</td>
                  <td className="c4-mono">{r.ours.date || '—'}</td><td className="n"><b>{r.ours.days ?? '—'}</b></td>
                  <td className={'n ' + (d != null && d > 0 ? 'c4-bad' : d != null && d < 0 ? 'c4-good' : '')}>{d == null ? '—' : signed(d, 2)}</td>
                  <td className="c4-note">{t('ws.bench.t_' + lc(r.tol))}</td>
                  <td><Chip kind={RES_KIND[r.result]} testid={'f41-res-' + r.id}>{t('ws.bench.r_' + r.result)}</Chip></td>
                </tr>
              );
            })}</tbody>
          </table>
        </Sec>
        <div className="c4-grid">
          <Sec title={t('ws.bench.bars')} testid="f41-bars">
            {barRows.length ? barRows.map(r => (
              <div key={r.id} style={{ margin: '5px 0' }}>
                <div className="c4-key">{r.set} · {label(r)}</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}><span className="c4-key" style={{ width: 70 }}>Spider</span><div style={{ height: 8, width: (r.spider.days / maxDays * 70) + '%', background: 'var(--warn)', borderRadius: 3 }} /><span className="c4-key">{r.spider.days}</span></div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}><span className="c4-key" style={{ width: 70 }}>Solvarium</span><div style={{ height: 8, width: (r.ours.days / maxDays * 70) + '%', background: 'var(--ink)', borderRadius: 3 }} /><span className="c4-key">{r.ours.days}</span></div>
              </div>
            )) : <div className="c4-note">—</div>}
          </Sec>
          <Sec title={t('ws.bench.rules')}>
            {['parity', 'bound', 'pct5', 'cost2', 'replay227'].map(k => <div key={k} className="c4-row"><b className="c4-mono" style={{ width: 80 }}>{k}</b><span>{t('ws.bench.t_' + k)}</span></div>)}
            <div className="c4-note" style={{ marginTop: 6 }}>{t('ws.bench.rules_note')}</div>
          </Sec>
        </div>
        <div className="c4-grid">
          <Sec title={t('ws.bench.overlay')} testid="f41-overlay">
            <div className="c4-note">{t('ws.bench.overlay_note')}</div>
            <div style={{ marginTop: 6 }}><Btn onClick={overlay} data-testid="f41-overlay-open">{t('ws.bench.overlay_open')}</Btn></div>
          </Sec>
          <Sec title={t('ws.bench.j120_hd')} testid="f41-j120">
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <Chip>PlanLab 227 d</Chip>
              <Chip kind={jcur && jcur.mk === 227 ? 'good' : 'na'} testid="f41-j120-ours">Solvarium {jcur ? jcur.mk : '…'} d{runs.j120w ? ' (' + runs.j120w.mk + ' warm)' : ''}</Chip>
            </div>
            <div className="c4-note" style={{ marginTop: 6 }}>{t('ws.bench.j120_note')}</div>
          </Sec>
        </div>
      </div>
    </div>
  );
}
