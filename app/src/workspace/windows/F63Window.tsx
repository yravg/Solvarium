// F63 Targets, buffers and trends: the critical schedule that ends at the target (apply the target finish dates, or copy it as a new project),
// the buffers against fixed targets with a consumption indicator, and the success-probability trend per data date. The targets are fixed in F43.
import React, { useState, useEffect, useMemo } from 'react';
import { bufferTable, bufferState, criticalSchedule, fixTargets, trendPoint, recreateTrends, DEFAULT_PROB, clampProb } from '../logic/riskTargets.ts';
import { finishTriples } from '../logic/riskScenarios.ts';
import { MODEL_LABELS } from '../logic/riskCurves.ts';
import { useAppRev, Chip, Btn, Sec, Tabs, Radio, Bar, money } from './c09kit.tsx';
import { Num, Lines, saveText, saveXlsx } from './c09kit.tsx';

interface FixedTargets {
  prob: number;
  model: string;
  targets: Record<string, { finish: number; cost: number }>;
}

interface TrendEntry {
  label: string;
  dataDate: number;
  finishProb: number;
  costProb: number;
  model?: string;
  seed?: number | null;
  iterations?: number | null;
  fingerprint?: string;
}

interface BufferMetric {
  buffer0: number;
  remaining: number;
  consumed: number | null;
  state: string;
}

interface BufferState {
  finish: BufferMetric;
  cost: BufferMetric;
}

interface BufferTableRow {
  key: string;
  kind: string;
  id: string;
  name?: string;
  prob: number;
  target: number | null;
  probable: number;
  reserve: number;
  bufferVsOpt: number;
  share: number | null;
  consumed: number | null;
  costProbable: number;
  costTarget: number;
  costReserve: number;
}

interface CritScheduleRow {
  id: string;
  name?: string;
  dur: number;
  finish: number;
  targetFinish: number;
  tf: number;
}

interface CritScheduleResult {
  ok: boolean;
  error?: string;
  target: number;
  day: number;
  rows: CritScheduleRow[];
  applied: { activities: unknown[] };
  copy: { name: string };
}

export interface F63Api {
  t: (k: string, v?: Record<string, unknown>) => string;
  role: () => string;
  ext: (id: string) => Record<string, unknown> | null;
  setExt: (id: string, val: unknown, label: string) => void;
  commit: (proj: unknown, label: string) => { ok?: boolean; error?: string } | void;
  open: (id: string, props?: unknown) => void;
  app: {
    project: { name?: string; currency?: string; activities: unknown[]; [k: string]: unknown };
    state: { startDate?: string };
    _custom?: { proj?: { label?: string } };
    projActive?: () => { project: { cutoffs: { id: string; cutoff_date: string; label: string }[] }; cutoff: { id: string } } | null;
    projApi: {
      createProject: (opts: { project: unknown; name: string; startDate?: string }) => Promise<{ name: string }>;
      loadVersion: (id: string) => Promise<{ project: unknown }>;
    };
    projLoad: () => Promise<void>;
    fmtDate?: (d: number) => string;
    [k: string]: unknown;
  };
  [k: string]: unknown;
}

export interface F63WindowProps {
  api: F63Api;
  props?: { recreate?: boolean; tab?: string };
}

const f2 = (x: number | null | undefined): string => (x == null || !Number.isFinite(x) ? '—' : (Math.round(x * 100) / 100).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const COLS = ['key', 'kind', 'finishTarget', 'finishBuffer', 'finishRemaining', 'finishConsumed', 'finishState', 'costTarget', 'costBuffer', 'costRemaining', 'costConsumed', 'costState', 'model', 'prob'] as const;

export default function F63Window({ api, props }: F63WindowProps) {
  const t = api.t, app = api.app;
  useAppRev(api);
  const project = app.project;
  const x = (api.ext('F63') || {}) as { fixed?: FixedTargets | null; trends?: TrendEntry[] };
  const fixed = x.fixed || null, trends = x.trends || [], ro = api.role() === 'viewer';
  const e43 = (api.ext('F43') || {}) as { prob?: number; probs?: Record<string, number>; model?: string; base?: string };
  const [tab, setTab] = useState<string>(props && props.recreate ? 'trends' : (props && props.tab) || 'critical');
  const [msg, setMsg] = useState<string>('');
  const [bad, setBad] = useState<boolean>(false);
  const [dur, setDur] = useState<string>('exp');
  const [prob, setProb] = useState<number>(() => clampProb(fixed ? fixed.prob : e43.prob == null ? DEFAULT_PROB : e43.prob));
  const say = (m: string, b?: boolean) => { setMsg(m); setBad(!!b); };
  const model = (fixed && fixed.model) || e43.model || 'spider';
  const cs = useMemo<CritScheduleResult>(() => criticalSchedule(project, { prob, model, durations: dur }) as CritScheduleResult, [project, prob, model, dur]);
  const tri = useMemo(() => finishTriples(project), [project]);
  const keys = fixed ? Object.keys(fixed.targets) : [];
  const state = (k: string): BufferState | null => (fixed ? bufferState(fixed, project, k, tri) as BufferState | null : null);
  const active = app.projActive ? app.projActive() : null;
  const write = (patch: Record<string, unknown>, label: string) => api.setExt('F63', { fixed, trends, ...patch }, label);
  const modelLabels = MODEL_LABELS as Record<string, string>;

  const fix = () => { const f = fixTargets(project, { prob, probs: e43.probs || {}, model, base: e43.base || 'ml' }) as unknown as FixedTargets; write({ fixed: f, trends: [] }, t('ws.tgt.fix')); say(t('ws.tgt.fixed', { n: Object.keys(f.targets).length })); };
  const apply = () => {
    if (!cs.ok) return;
    const r = api.commit(cs.applied, t('ws.tgt.apply'));
    if (r && r.ok === false) say(String(r.error), true); else say(t('ws.tgt.applied', { n: cs.applied.activities.length }));
  };
  const copy = async () => {
    if (!cs.ok) return;
    try {
      const p = await app.projApi.createProject({ project: cs.copy, name: cs.copy.name, startDate: app.state.startDate });
      await app.projLoad(); say(t('ws.tgt.copied', { name: p.name }));
    } catch (e) { say(String((e && (e as Error).message) || e), true); }
  };
  const label = (): string => (app._custom && app._custom.proj && app._custom.proj.label ? app._custom.proj.label : project.name || '');
  const addPoint = () => {
    if (!fixed) return;
    const pt = trendPoint(project, fixed, { label: label() }) as TrendEntry;
    write({ trends: [...trends.filter(p => !(p.dataDate === pt.dataDate && p.label === pt.label)), pt].sort((a, b) => a.dataDate - b.dataDate) }, t('ws.tgt.add_point'));
    say(t('ws.tgt.point_added', { l: pt.label }));
  };
  const recreate = async () => {
    if (!fixed) { say(t('ws.tgt.need_fixed'), true); return; }
    try {
      const cuts = active ? [...active.project.cutoffs].sort((a, b) => a.cutoff_date.localeCompare(b.cutoff_date)) : [], list: { label: string; project: unknown }[] = [];
      for (const c of cuts) list.push({ label: c.label, project: active && active.cutoff.id === c.id ? project : (await app.projApi.loadVersion(c.id)).project });
      if (!list.length) list.push({ label: label(), project });
      write({ trends: recreateTrends(list, fixed) }, t('ws.tgt.recreate'));
      say(t('ws.tgt.recreated', { n: list.length }));
    } catch (e) { say(String((e && (e as Error).message) || e), true); }
  };
  useEffect(() => { if (props && props.recreate && fixed && !ro) recreate(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const exportRowsOf = (): Record<string, string | number>[] => keys.map((k) => { const s = state(k), f = fixed!.targets[k]; return { key: k, kind: k === 'project' ? 'project' : 'wbs', finishTarget: f2(f.finish), finishBuffer: s ? f2(s.finish.buffer0) : '', finishRemaining: s ? f2(s.finish.remaining) : '', finishConsumed: s && s.finish.consumed != null ? f2(s.finish.consumed) : '', finishState: s ? s.finish.state : '', costTarget: f2(f.cost), costBuffer: s ? f2(s.cost.buffer0) : '', costRemaining: s ? f2(s.cost.remaining) : '', costConsumed: s && s.cost.consumed != null ? f2(s.cost.consumed) : '', costState: s ? s.cost.state : '', model: fixed!.model, prob: fixed!.prob }; });
  const base0 = (project.name || 'project').replace(/[^\w.-]+/g, '_');
  const ok = trends.filter(p => Number.isFinite(p.finishProb) && Number.isFinite(p.costProb));
  const dd = (p: TrendEntry) => (app.fmtDate ? app.fmtDate(p.dataDate) : p.dataDate);
  const btab = useMemo<BufferTableRow[]>(() => bufferTable(project, { prob: fixed ? fixed.prob : e43.prob == null ? DEFAULT_PROB : e43.prob, probs: e43.probs || {}, model, base: e43.base || 'ml', fixed: fixed as never, triples: tri } as never) as BufferTableRow[], [project, fixed, e43.prob, JSON.stringify(e43.probs || {}), model, e43.base, tri]); // eslint-disable-line react-hooks/exhaustive-deps
  const tabs = [{ v: 'critical', label: t('ws.tgt.tab_critical') }, { v: 'buffers', label: t('ws.tgt.tab_buffers') }, { v: 'table', label: t('ws.tgt.tab_table') }, { v: 'trends', label: t('ws.tgt.tab_trends') }, { v: 'export', label: t('ws.tgt.tab_export') }];
  const P = state('project');

  return (
    <div className="c4" data-testid="f63">
      <div className="c4-head">
        <span className="c4-title">{t('ws.tgt.title')}</span>
        <Chip kind={fixed ? 'good' : 'warn'} testid="f63-fixed-chip">{fixed ? t('ws.tgt.fixed_chip', { p: fixed.prob, m: modelLabels[fixed.model] }) : t('ws.tgt.not_fixed')}</Chip>
        <span className="c4-grow" />
        <Btn kind="primary" onClick={fix} disabled={ro} data-testid="f63-fix">{t('ws.tgt.fix')}</Btn>
      </div>
      {msg ? <div className={'c4-note ' + (bad ? 'c4-bad' : '')} style={{ padding: '6px 14px 0' }} data-testid="f63-msg">{msg}</div> : null}
      <Tabs tabs={tabs} value={tab} onChange={setTab} />
      <div className="c4-body">
        {tab === 'critical' ? (
          <Sec title={t('ws.tgt.crit_title')} testid="f63-critical">
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', fontSize: 12 }}>
              <Radio value={dur} onChange={setDur} testid="f63-dur" options={[{ v: 'opt', label: t('ws.tgt.d_opt') }, { v: 'exp', label: t('ws.tgt.d_ml') }]} />
              {t('ws.tgt.prob')}<Num label={t('ws.tgt.prob')} value={prob} min={0} max={100} width={60} onChange={v => setProb(clampProb(v))} testid="f63-prob" />%
            </div>
            {cs.ok ? (<>
              <div className="c4-stamp" style={{ marginTop: 6 }} data-testid="f63-target">{t('ws.tgt.target', { t: f2(cs.target), d: cs.day })}</div>
              {tri.project.finish.o != null ? <div className="c4-note" data-testid="f63-backward">{t('ws.tgt.backward', { o: f2(tri.project.finish.o), s: f2(cs.target - tri.project.finish.o), b: f2(cs.target - tri.project.finish.o) })}</div> : null}
              <table className="c4-tbl" style={{ marginTop: 6 }}><thead><tr><th>ID</th><th className="n">{t('ws.tgt.dur')}</th><th className="n">{t('ws.tgt.finish')}</th><th className="n">{t('ws.tgt.target_finish')}</th><th className="n">{t('ws.tgt.tf')}</th></tr></thead>
                <tbody>{cs.rows.map(r => <tr key={r.id} data-testid={'f63-cs-' + r.id}><td><b>{r.id}</b> <span className="c4-muted">{r.name}</span></td><td className="n">{r.dur}</td><td className="n">{r.finish}</td><td className="n" data-testid={'f63-tf-' + r.id}>{r.targetFinish}</td><td className="n">{r.tf}</td></tr>)}</tbody></table>
              <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                <Btn onClick={apply} disabled={ro} data-testid="f63-apply">{t('ws.tgt.apply')}</Btn>
                <Btn onClick={copy} disabled={ro} data-testid="f63-copy">{t('ws.tgt.copy')}</Btn></div>
              <div className="c4-note" style={{ marginTop: 6 }}>{t('ws.tgt.crit_note')}</div>
            </>) : <div className="c4-note c4-bad" data-testid="f63-crit-err">{t('ws.tgt.err_' + cs.error) !== 'ws.tgt.err_' + cs.error ? t('ws.tgt.err_' + cs.error) : String(cs.error)}</div>}
          </Sec>
        ) : null}

        {tab === 'buffers' ? (!fixed ? <div className="c4-note" data-testid="f63-nofixed">{t('ws.tgt.need_fixed')}</div> : (<>
          {P ? (
            <Sec title={t('ws.tgt.buffers')} testid="f63-buffers">
              <div className="c4-kpis">
                <div className="c4-kpi" data-testid="f63-tbuf"><span>{t('ws.tgt.time_buffer')}</span><b>{f2(P.finish.buffer0)} wd</b><span>{t('ws.tgt.remaining', { r: f2(P.finish.remaining) })}</span></div>
                <div className="c4-kpi" data-testid="f63-cbuf"><span>{t('ws.tgt.cost_buffer')}</span><b>{money(project.currency, P.cost.buffer0)}</b><span>{t('ws.tgt.remaining', { r: money(project.currency, P.cost.remaining) })}</span></div>
              </div>
            </Sec>) : null}
          <Sec title={t('ws.tgt.consumption')} testid="f63-consumption">
            <table className="c4-tbl"><thead><tr><th>{t('ws.tgt.param')}</th><th className="n">{t('ws.tgt.target')}</th><th>{t('ws.tgt.f_used')}</th><th>{t('ws.tgt.c_used')}</th></tr></thead>
              <tbody>{keys.map(k => { const s = state(k), f = fixed.targets[k]; if (!s) return null;
                const cell = (c: BufferMetric) => <div style={{ minWidth: 120 }}><Bar pct={c.consumed || 0} /><Chip kind={c.state === 'ok' ? 'good' : c.state === 'watch' ? 'warn' : 'bad'} testid={'f63-st-' + k}>{c.consumed == null ? '—' : f2(c.consumed) + ' %'} {t('ws.tgt.st_' + c.state)}</Chip></div>;
                return <tr key={k} data-testid={'f63-b-' + k}><td><b>{k === 'project' ? t('ws.tgt.project') : k.slice(4)}</b></td><td className="n">{f2(f.finish)} wd<br />{money(project.currency, f.cost)}</td><td>{cell(s.finish)}</td><td>{cell(s.cost)}</td></tr>; })}</tbody></table>
            <div className="c4-note" style={{ marginTop: 6 }}>{t('ws.tgt.consumption_note')}</div>
          </Sec>
        </>)) : null}

        {tab === 'table' ? (
          <Sec title={t('ws.tgt.table_title') + ' · ' + btab.length} testid="f63-table">
            <table className="c4-tbl"><thead><tr><th>{t('ws.tgt.item')}</th><th className="n">%</th><th className="n">{t('ws.tgt.probable')}</th><th className="n">{t('ws.tgt.target')}</th><th className="n">{t('ws.tgt.reserve')}</th><th className="n">{t('ws.tgt.vs_opt')}</th><th className="n">{t('ws.tgt.share')}</th><th className="n">{t('ws.tgt.consumed')}</th><th className="n">{t('ws.tgt.cost_probable')}</th><th className="n">{t('ws.tgt.cost_target')}</th><th className="n">{t('ws.tgt.cost_reserve')}</th></tr></thead>
              <tbody>{btab.map(r => (
                <tr key={r.key} data-testid={'f63-tb-' + r.key}><td><b>{r.kind === 'project' ? t('ws.tgt.project') : r.id}</b> <span className="c4-muted">{r.kind === 'act' ? r.name : ''}</span></td><td className="n">{f2(r.prob)}</td>
                  {r.target == null ? <td colSpan={9} className="c4-muted">{t('ws.tgt.no_three')}</td> : <>
                    <td className="n">{f2(r.probable)}</td><td className="n">{f2(r.target)}</td><td className="n" data-testid={'f63-tb-res-' + r.key}>{f2(r.reserve)}</td><td className="n">{f2(r.bufferVsOpt)}</td>
                    <td className="n" data-testid={'f63-tb-share-' + r.key}>{r.share == null ? '—' : f2(r.share)}</td><td className="n">{r.consumed == null ? '—' : f2(r.consumed) + ' %'}</td>
                    <td className="n">{money(project.currency, r.costProbable)}</td><td className="n">{money(project.currency, r.costTarget)}</td><td className="n">{money(project.currency, r.costReserve)}</td></>}</tr>))}</tbody></table>
            <div className="c4-note" style={{ marginTop: 6 }}>{t('ws.tgt.table_note')}</div>
          </Sec>
        ) : null}

        {tab === 'trends' ? (
          <Sec title={t('ws.tgt.trend_title')} testid="f63-trends" right={<><Btn onClick={() => api.open('F43', { tab: 'targets' })} data-testid="f63-set-targets">{t('ws.tgt.set_targets')}</Btn><Btn onClick={addPoint} disabled={ro || !fixed} data-testid="f63-addpoint">{t('ws.tgt.add_point')}</Btn><Btn onClick={recreate} disabled={ro || !fixed} data-testid="f63-recreate">{t('ws.tgt.recreate')}</Btn></>}>
            {!fixed ? <div className="c4-note">{t('ws.tgt.need_fixed')}</div> : ok.length ? (<>
              <div style={{ display: 'flex', gap: 12, fontSize: 11, marginBottom: 4 }}><span style={{ color: '#2457C5' }}>&#9632; {t('ws.tgt.s_days')}</span><span style={{ color: '#C2188C' }}>&#9632; {t('ws.tgt.s_cost')}</span></div>
              <Lines testid="f63-chart" series={[{ name: 'days', color: '#2457C5', pts: ok.map((p, i) => [i, p.finishProb] as [number, number]) }, { name: 'cost', color: '#C2188C', pts: ok.map((p, i) => [i, p.costProb] as [number, number]) }]} xLabels={ok.map((p, i) => [i, p.label] as [number, string])} />
              <div data-testid="f63-readouts">{ok.slice(-2).map(p => <div key={p.label + p.dataDate} className="c4-row"><b>{p.label}</b><span className="c4-mono" data-testid="f63-ro">{t('ws.tgt.readout', { f: f2(p.finishProb), c: f2(p.costProb), d: dd(p) })}</span></div>)}</div>
              <table className="c4-tbl" style={{ marginTop: 6 }}><thead><tr><th>{t('ws.tgt.version')}</th><th className="n">{t('ws.tgt.s_days')} %</th><th className="n">{t('ws.tgt.s_cost')} %</th><th>seed</th><th>n</th><th>{t('ws.tgt.fingerprint')}</th></tr></thead>
                <tbody>{trends.map((p, i) => <tr key={i} data-testid={'f63-pt-' + i}><td><b>{p.label}</b> <span className="c4-muted">{dd(p)}</span></td><td className="n">{f2(p.finishProb)}</td><td className="n">{f2(p.costProb)}</td><td>{p.seed == null ? '—' : p.seed}</td><td>{p.iterations == null ? '—' : p.iterations}</td><td className="c4-mono">{p.fingerprint}</td></tr>)}</tbody></table>
              <div className="c4-note" style={{ marginTop: 6 }}>{t('ws.tgt.trend_note')}</div>
            </>) : <div className="c4-note" data-testid="f63-notrend">{t('ws.tgt.no_trend')}</div>}
          </Sec>
        ) : null}

        {tab === 'export' ? (
          <Sec title={t('ws.tgt.export_title')} testid="f63-export">
            {!fixed ? <div className="c4-note">{t('ws.tgt.need_fixed')}</div> : (<div style={{ display: 'flex', gap: 8 }}>
              <Btn onClick={() => saveText(api as never, base0 + '-buffers.csv', [COLS.join(','), ...exportRowsOf().map(r => COLS.map(c => r[c]).join(','))].join('\n'))} data-testid="f63-csv">CSV</Btn>
              <Btn onClick={() => saveXlsx(base0 + '-buffers.xlsx', [{ name: 'Targets and buffers', rows: [[...COLS], ...exportRowsOf().map(r => COLS.map(c => r[c]))] }, { name: 'Trend', rows: [['version', 'dataDate', 'finishProb', 'costProb', 'model', 'seed', 'iterations', 'fingerprint'], ...trends.map(p => [p.label, p.dataDate, p.finishProb, p.costProb, p.model, p.seed, p.iterations, p.fingerprint])] }])} data-testid="f63-xlsx">XLSX</Btn></div>)}
          </Sec>
        ) : null}
      </div>
    </div>
  );
}
