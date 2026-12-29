// Settings › Quality › Accuracy benchmark (board CH22, rows CHS-400..414): run the benchmark on rules or a connected model with an
// estimate first, the four numbers, eval sets from ratchet.json, a per-model table from stored runs, the autoresearch trend; a model's
// pass rate per family; failing cases with expected against got, and Send to Skill Lab. Runs are kept in this browser and, signed in,
// in the organisation's records (analysis/quality/benchRunsSync.js). Logic: analysis/quality/pages.js; runner: ./benchRun.ts.
import type { ReactNode } from 'react';
import React, { useEffect, useMemo, useState } from 'react';
import { Page, Card, Row, Pill, Btn, Toggle, Seg, Select, Table, Banner, Empty, fmtTime, lsStore } from '../skilllab/kit.tsx';
import type { LabApi, LabDoc, OnOpenPage, TranslateFn } from '../skilllab/state.ts';
import { useT, chatModels, useLab, openPage } from '../skilllab/state.ts';
import type { BenchRunRecord, FamilyRow, RatchetData } from '../../analysis/quality/pages.ts';
import { evalSetRows, rulesKpis, parseAutoresearch, trendPoints, estimateRun, benchRunRecord, appendRun, modelRows, readRuns, writeRuns, missRows, editLines, familyRows } from '../../analysis/quality/pages.ts';
import { openOrgRuns, mergeRuns } from '../../analysis/quality/benchRunsSync.ts';
import { allSkills, addCase } from '../../agent/skillLab.js';
import type { BenchmarkRow, BenchmarkRunOutput } from './benchRun.ts';
import { runBenchmark, caseOf, SIZES } from './benchRun.ts';
import ratchet from '../../agent/versions/ratchet.json';
import tsv from '../../../autoresearch/results.tsv?raw';
import { bestEffort } from '../../util/safe.ts';
import './quality.css';

interface StoredBenchRun extends BenchRunRecord {
  fam?: FamilyRow[];
  pipeFam?: FamilyRow[] | null;
}

const ratchetData = ratchet as unknown as RatchetData;

interface OrgRunsHandle {
  runs?: StoredBenchRun[];
  push: (runs: StoredBenchRun[]) => void;
}

type BenchView = { v: 'over' } | { v: 'detail'; model: string } | { v: 'fail' };

const JEV_KEY = 'airl.quality.benchjev.v1';
const JEV_CMD = 'node scripts/bench-jev.mjs';
const pctOf = (r: { pass: number; total: number } | null | undefined): number | null => (r && r.total ? Math.round(100 * r.pass / r.total) : null);

export interface KpiProps {
  lab: ReactNode;
  num: ReactNode;
  small?: ReactNode;
  sub?: ReactNode;
  chip?: ReactNode;
  k?: string;
}

export const Kpi = ({ lab, num, small, sub, chip, k = '' }: KpiProps) => (
  <div className="q-kpi"><span className="lab">{lab}</span><span className="num">{num}<small>{small}</small></span>{sub ? <span className="sub">{sub}</span> : null}{chip ? <span className={'q-chip ' + k}>{chip}</span> : null}</div>
);

export const Pb = ({ pct }: { pct: number }) => <><span className={'q-pb' + (pct < 90 ? ' warn' : '')} aria-hidden="true"><i style={{ width: pct + '%' }} /></span>{pct}%</>;

function Spark({ v, label }: { v: number[]; label: string }) {
  if (v.length < 2) return <span className="lq-mu">{label}</span>;
  const mn = Math.min(...v), mx = Math.max(...v), r = (mx - mn) || 1, pts = v.map((y, i) => [2 + i * (80 / (v.length - 1)), 20 - (y - mn) / r * 18]), e = pts[pts.length - 1];
  return <svg className="q-spark" width="84" height="22" viewBox="0 0 84 22" role="img" aria-label={label}><path d={'M' + pts.map(p => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('L')} /><circle cx={e[0].toFixed(1)} cy={e[1].toFixed(1)} r="2.4" /></svg>;
}

function Trend({ t, runs }: { t: TranslateFn; runs: ReturnType<typeof parseAutoresearch> }) {
  const P = trendPoints(runs);
  if (!P.length) return <Empty>{t('trend_none')}</Empty>;
  const W = 760, H = 168, L = 34, R = 10, Tp = 10, B = 24, lo = Math.min(...P.map(p => p.y)), hi = Math.max(...P.map(p => p.y)), span = (hi - lo) || 1;
  const x = (i: number) => L + (P.length > 1 ? i * (W - L - R) / (P.length - 1) : 0), y = (s: number) => Tp + (hi - s) / span * (H - Tp - B);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map(f => Math.round(lo + f * span));
  const line = P.map((p, i) => [p, i] as const).filter(([p]) => p.kind !== 'discarded').map(([p, i]) => x(i).toFixed(1) + ' ' + y(p.y).toFixed(1)).join('L');
  return (
    <div className="q-chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t('trend_aria', { n: P.length, a: P[0].y, b: P[P.length - 1].y })}>
        {ticks.map((v, i) => <g key={i}><line className="gl" x1={L} x2={W - R} y1={y(v)} y2={y(v)} /><text className="ax" x={L - 6} y={y(v) + 3} textAnchor="end">{v}</text></g>)}
        <path className="ln" d={'M' + line} />
        {P.map((p, i) => <circle key={i} className={p.kind === 'discarded' ? 'dd' : p.kind === 'model' ? 'md' : 'kd'} cx={x(i)} cy={y(p.y)} r="4"><title>{p.desc}</title></circle>)}
        {P.map((p, i) => <text key={'x' + i} className="ax" x={x(i)} y={H - 6} textAnchor="middle">{p.x}</text>)}
      </svg>
      <div className="q-key"><span><i />{t('k_kept')}</span><span><i className="d" />{t('k_discarded')}</span><span><i className="m" />{t('k_model')}</span><span>{t('trend_span', { n: P.length, a: P[0].y, b: P[P.length - 1].y })}</span></div>
    </div>
  );
}

export interface BenchmarkPageProps {
  api?: LabApi | null;
  onOpen?: OnOpenPage;
}

export function BenchmarkPage({ api, onOpen }: BenchmarkPageProps) {
  const t = useT(api, 'quality');
  const models = useMemo(() => chatModels(api), [api]);
  const [view, setView] = useState<BenchView>({ v: 'over' });
  const [model, setModel] = useState('rules');
  const [sets, setSets] = useState('core');
  const [jev, setJev] = useState<boolean>(() => { try { return JSON.parse(lsStore()?.getItem(JEV_KEY) || 'false') === true; } catch { return false; } });
  const [runs, setRuns] = useState<StoredBenchRun[]>(() => readRuns(lsStore()) as StoredBenchRun[]);
  const [org, setOrg] = useState<OrgRunsHandle | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [last, setLast] = useState<BenchmarkRunOutput | null>(null);
  const autoruns = useMemo(() => parseAutoresearch(tsv), []);
  const admin = api && api.role ? api.role() === 'admin' : false;
  useEffect(() => {
    let live = true;
    openOrgRuns(lsStore()).then((o) => {
      const handle = o as OrgRunsHandle | null;
      if (!live || !handle) return;
      setOrg(handle);
      if (handle.runs) {
        const incoming = handle.runs;
        setRuns(r => { const m = mergeRuns(r, incoming) as StoredBenchRun[]; const st = lsStore(); if (st) writeRuns(st, m); return m; });
      }
    }).catch(bestEffort('organisation runs unavailable: the local runs stay'));
    return () => { live = false; };
  }, []);
  const est = estimateRun({ sets: [sets], sizes: SIZES, model: model === 'rules' ? null : model, mode: 'byok' });
  const run = async () => {
    setBusy(true); setErr('');
    try {
      const m = model === 'rules' ? null : model, at = Date.now();
      const r = await runBenchmark({ api, sets: [sets], model: m });
      const rec: StoredBenchRun = { ...benchRunRecord({ at, model: m, modelName: m ? (models.find(x => x.id === m) || { name: m }).name : t('rules_only'), sets: [sets], core: r.core, alone: r.alone, pipeline: r.pipeline, broad: r.broad, realworld: r.realworld, ms: r.ms, credits: 0 }),
        fam: familyRows({ families: r.families }), pipeFam: r.broadPipeline ? familyRows(r.broadPipeline) : null };
      const next = appendRun(runs, rec);
      setRuns(next); const st = lsStore(); if (st) writeRuns(st, next); setLast(r);
      if (org) org.push(next);
    } catch (e) { const msg = e instanceof Error ? e.message : String(e); setErr(msg === 'no-model-store' ? t('no_model_store') : msg); }
    setBusy(false);
  };
  const rows = modelRows(runs);
  const lastRun = runs[runs.length - 1] || null;
  const lastModel = [...runs].reverse().find(r => r.model !== 'rules') || null;
  const k = rulesKpis(ratchetData);
  const body = view.v === 'detail' ? <ModelDetail t={t} runs={runs} model={view.model} onBack={() => setView({ v: 'over' })} onRun={(m) => { setModel(m); setView({ v: 'over' }); }} />
    : view.v === 'fail' ? <Failing t={t} api={api} last={last} onBack={() => setView({ v: 'over' })} onOpen={onOpen} setLast={setLast} />
      : (
        <>
          <Card title={t('run_card')} desc={t('run_card_d')} testid="bench-run">
            <Row title={t('model')} desc={t('model_d')}><Select value={model} onChange={setModel} options={[['rules', t('rules_only')], ...models.map(m => [m.id, m.name + (m.model ? ' · ' + m.model : '')] as const)]} label={t('model')} width={200} testid="bench-model" /></Row>
            <Row title={t('sets')} desc={t('sets_d')}><Seg label={t('sets')} value={sets} onChange={setSets} items={[['core', t('set_core_n', { n: SIZES.core })], ['broad', t('set_broad')], ['realworld', t('set_realworld')], ['all', t('set_all')]]} /></Row>
            <Row title={t('jev_judge')} desc={t('jev_judge_d')} lock={admin ? null : t('admin_only')}><Toggle on={jev} disabled={!admin} onChange={(v) => { setJev(v); try { lsStore()?.setItem(JEV_KEY, JSON.stringify(v)); } catch (e) { bestEffort('blocked storage')(e); } }} label={t('jev_judge')} /></Row>
            <Row title={t('estimate')} desc={t('estimate_d')}><span className="q-num" data-testid="bench-estimate">{t('est_' + est.billing, { cases: est.cases, calls: est.calls })}</span></Row>
            <Row title={t('last_run')} desc={org ? t('last_run_org') : t('last_run_local')}>
              <span className="q-num">{lastRun ? fmtTime(lastRun.at) + ' · ' + lastRun.modelName : t('no_run')}</span>
              <Btn k="pri" onClick={run} disabled={busy} testid="bench-run-btn">{t(busy ? 'running' : 'run_btn')}</Btn></Row>
          </Card>
          {err ? <Banner k="bad">{err}</Banner> : null}
          <div className="q-kpis">
            <Kpi lab={t('kpi_rules')} num={k.pass} small={'/ ' + k.scored} sub={t('kpi_rules_d')} chip={t('kpi_rules_c')} k="ok" />
            <Kpi lab={t('kpi_gaps')} num={k.gaps} small={t('pending')} sub={t('kpi_gaps_d', { a: k.broadGaps, b: k.realGaps })} chip={t('kpi_gaps_c')} k="warn" />
            {k.builder ? <Kpi lab={t('kpi_builder')} num={k.builder.pass} small={'/ ' + k.builder.total} sub={t('kpi_builder_d')} chip={pctOf(k.builder) + ' %'} /> : null}
            <Kpi lab={t('kpi_model')} num={lastModel && lastModel.pipeline ? lastModel.pipeline.pass : '-'} small={lastModel && lastModel.pipeline ? '/ ' + lastModel.pipeline.total : ''} sub={lastModel ? lastModel.modelName + ' · ' + fmtTime(lastModel.at) : t('kpi_model_none')} chip={lastModel ? t('kpi_model_c') : null} k="ok" />
          </div>
          <Card title={t('eval_sets')} desc={t('eval_sets_d')} testid="bench-sets">
            <Table label={t('eval_sets')} heads={[t('h_set'), t('h_on'), t('h_passed'), t('h_pending'), t('h_rate')]} widths={[210, 190, 100, 90, 200]}
              rows={evalSetRows(ratchetData).map(r => ({ key: r.id, cells: [<b key="n">{t('tset_' + r.id)}</b>, t('on_' + r.on), r.pass + ' / ' + r.total, r.pending, <Pb key="p" pct={r.pct} />] }))} />
          </Card>
          <Card title={t('models')} desc={t('models_d')} testid="bench-models" right={<Btn k="sm" onClick={() => setView({ v: 'fail' })} testid="bench-open-fail">{t('open_misses')}</Btn>}>
            {rows.length ? <Table label={t('models')} heads={[t('h_model'), t('h_alone'), t('h_pipeline'), t('h_trend'), t('h_spc'), t('h_credits'), t('h_last')]} widths={[220, 80, 80, 100, 70, 70, 150]}
              rows={rows.map(r => ({ key: r.model, cells: [
                <button key="m" type="button" className="lq-link" onClick={() => setView({ v: 'detail', model: r.model })}>{r.name}</button>,
                r.alone ? r.alone.pass + ' / ' + r.alone.total : '-', r.pipeline ? r.pipeline.pass + ' / ' + r.pipeline.total : '-',
                <Spark key="s" v={r.trend} label={t('runs_n', { n: r.runs })} />, r.sPerCase == null ? '-' : r.sPerCase.toFixed(r.sPerCase < 0.01 ? 3 : 1), r.credits, fmtTime(r.at)] }))} />
              : <Empty>{t('no_runs')}</Empty>}
          </Card>
          <Card title={t('trend')} desc={t('trend_d')}><Trend t={t} runs={autoruns} /></Card>
          <Card title={t('jev_route')} desc={t('jev_route_d')}><Row title={t('jev_cli')} desc={t('jev_cli_d')}><code className="lq-mono">{JEV_CMD}</code></Row></Card>
        </>
      );
  return <div data-testid="models-bench"><Page title={t('bench_title')} desc={t('bench_desc')} wide testid="quality-bench">{body}</Page></div>;
}

interface ModelDetailProps {
  t: TranslateFn;
  runs: StoredBenchRun[];
  model: string;
  onBack: () => void;
  onRun: (model: string) => void;
}

function ModelDetail({ t, runs, model, onBack, onRun }: ModelDetailProps) {
  const list = runs.filter(r => r.model === model), last = list[list.length - 1];
  const rules = [...runs].reverse().find(r => r.model === 'rules' && r.fam && r.fam.length) || null;
  if (!last) return <Banner>{t('no_runs')}</Banner>;
  const month = new Date().toISOString().slice(0, 7), mruns = runs.filter(r => new Date(r.at).toISOString().slice(0, 7) === month);
  const pipe = new Map((last.pipeFam || []).map(f => [f.family, f]));
  const cell = (f: FamilyRow | null | undefined) => (!f ? <span className="c nu">-</span> : f.pct == null ? <span className="c nu" title={t('all_pending')}>{'0/' + f.pending}</span>
    : <span className={'c' + (f.pct >= 60 ? ' hi' : ' lo')} style={{ '--p': f.pct }}>{f.pct}</span>);
  const scoreSummary = last.pipeline || last.core;
  return (
    <>
      <div className="lq-bar"><b>{last.modelName}</b><span className="lq-sp" /><Btn k="sm" onClick={onBack}>{t('back_models')}</Btn><Btn k="pri" onClick={() => onRun(model)}>{t('run_again')}</Btn></div>
      <div className="q-kpis">
        <Kpi lab={t('h_pipeline')} num={scoreSummary ? scoreSummary.pass : '-'} small={scoreSummary ? '/ ' + scoreSummary.total : ''} sub={t('pipeline_d')} chip={pctOf(scoreSummary) + ' %'} k="ok" />
        <Kpi lab={t('h_alone')} num={last.alone ? last.alone.pass : '-'} small={last.alone ? '/ ' + last.alone.total : ''} sub={t('alone_d')} chip={last.alone ? t('n_misses', { n: last.alone.total - last.alone.pass }) : null} k="warn" />
        <Kpi lab={t('latency')} num={last.cases ? (last.ms / 1000 / last.cases).toFixed(2) : '-'} small={t('s_case')} sub={t('latency_d', { n: last.cases, s: (last.ms / 1000).toFixed(1) })} />
        <Kpi lab={t('cost')} num={last.credits} small={t('credits')} sub={t('cost_d')} />
      </div>
      <Card title={t('per_family')} desc={t('per_family_d')} testid="bench-heatmap">
        {rules && rules.fam ? <>
          <div className="q-hm" role="table" aria-label={t('per_family')}>
            <span className="h" role="columnheader">{t('h_family')}</span><span className="h" role="columnheader" style={{ textAlign: 'center' }}>{t('rules')}</span><span className="h" role="columnheader" style={{ textAlign: 'center' }}>{t('h_pipeline')}</span><span className="h" role="columnheader" style={{ textAlign: 'center' }}>{t('h_alone')}</span><span className="h" role="columnheader" style={{ textAlign: 'right' }}>{t('h_cases')}</span>
            {rules.fam.map(f => <React.Fragment key={f.family}><span className="rl">{t('fam_' + f.family.replace('rw:', 'rw_'))}</span>{cell(f)}{cell(pipe.get(f.family))}{cell(null)}<span className="t">{f.total + f.pending}</span></React.Fragment>)}
          </div>
          <div className="q-scale"><span>0 %</span><i /><span>100 %</span><i className="n" /><span>{t('scale_note')}</span></div></> : <Empty>{t('family_run')}</Empty>}
      </Card>
      <Card title={t('cost_month')} desc={t('cost_month_d')}><div className="q-mt"><div className="top"><b>{t('month_runs', { n: mruns.length })}</b><span className="lq-mu">{t('credits_n', { n: mruns.reduce((s, r) => s + (r.credits || 0), 0) })}</span></div></div></Card>
    </>
  );
}

interface FailingProps {
  t: TranslateFn;
  api?: LabApi | null;
  last: BenchmarkRunOutput | null;
  onBack: () => void;
  setLast: (out: BenchmarkRunOutput) => void;
  onOpen?: OnOpenPage;
}

function Failing({ t, api, last, onBack, setLast, onOpen }: FailingProps) {
  const [family, setFamily] = useState('all');
  const [pending, setPending] = useState('all');
  const [sel, setSel] = useState(0);
  const [lab, update] = useLab();
  const skills = allSkills(lab) as Array<{ id: string; name: string }>;
  const [skill, setSkill] = useState(skills[0].id);
  const [sent, setSent] = useState('');
  useEffect(() => { if (!last) runBenchmark({ api, sets: ['all'] }).then(setLast).catch(bestEffort('background benchmark run failed: the Run button runs it again')); }, [last, api, setLast]);
  if (!last) return <Empty>{t('running')}</Empty>;
  const all = missRows(last.rows) as unknown as BenchmarkRow[];
  const fams = [...new Set(all.map(r => r.family))];
  const list = missRows(last.rows, { family, pending }) as unknown as BenchmarkRow[];
  const row = list[Math.min(sel, list.length - 1)] || null;
  const c = row ? caseOf(row) : null;
  const editable = !!(c && c.ids && c.kind && !c.intent && c.kind !== 'clarify');
  const send = () => {
    if (!row || !c) return;
    const e = update(d => addCase(d, skill, { name: row.q.slice(0, 60), text: row.q, from: 'benchmark', expect: { route: 'edit', kind: c.kind, ...(Number.isFinite(c.value) ? { value: c.value } : {}), ids: c.ids } }).doc as LabDoc);
    setSent(e ? e.message : t('sent', { name: (skills.find(s => s.id === skill) || { name: '' }).name }));
  };
  return (
    <>
      <div className="lq-bar">
        <Select value={family} onChange={(v) => { setFamily(v); setSel(0); }} options={[['all', t('all_families')], ...fams.map(f => [f, t('fam_' + f.replace('rw:', 'rw_'))] as const)]} label={t('h_family')} width={170} />
        <Select value={pending} onChange={(v) => { setPending(v); setSel(0); }} options={[['all', t('pf_all')], ['pending', t('pf_pending')], ['failing', t('pf_failing')]]} label={t('pf')} width={130} />
        <span className="lq-sp" /><span className="lq-mu">{t('shown_of', { n: list.length, total: all.length })}</span><Btn k="sm" onClick={onBack}>{t('back_models')}</Btn>
      </div>
      <Card title={t('failing')} desc={t('failing_d')} testid="bench-failing">
        {list.length ? list.slice(0, 40).map((r, i) => (
          <button type="button" key={i} className={'q-fl' + (r === row ? ' sel' : '')} aria-pressed={r === row} onClick={() => { setSel(i); setSent(''); }}>
            <span className={'m' + (r.pending ? '' : ' x')} aria-hidden="true">{r.pending ? '!' : '✕'}</span><span><q>{r.q}</q></span><Pill k="warn">{t('fam_' + r.family.replace('rw:', 'rw_'))}</Pill><p>{r.why}</p></button>)) : <Empty>{t('no_misses')}</Empty>}
      </Card>
      {row ? (
        <Card title={row.q} desc={t('case_d')} testid="bench-case">
          <div className="q-cmp">
            <div className="ok"><h5>{t('expected')}<span className="q-real">{t('measured')}</span></h5><code>{c ? editLines(c) : '-'}</code></div>
            <div className="bad"><h5>{t('rules_gave')}<span className="q-real">{t('measured')}</span></h5><code>{editLines(row.got) || t('no_intent')}</code></div>
            <div><h5>{t('status')}</h5><code>{t(row.pending ? 'is_pending' : 'is_failing')}</code></div>
          </div>
          <div className="lq-res"><small>{t('why_failed')}</small>{row.why}</div>
          <div className="lq-res"><small>{t('suggested')}</small>{t(row.pending ? 'sug_pending' : 'sug_failing')}</div>
          <div className="lq-r">
            <Select value={skill} onChange={setSkill} options={skills.map(s => [s.id, s.name] as const)} label={t('to_skill')} width={200} />
            <Btn k="pri" disabled={!editable} title={editable ? undefined : t('not_skill_case')} onClick={send} testid="bench-send">{t('send_lab')}</Btn>
            <Btn onClick={() => openPage(onOpen, 'lab', { skillId: skill })}>{t('open_lab')}</Btn>
            <Btn onClick={() => { try { navigator.clipboard.writeText(row.q); } catch (e) { bestEffort('clipboard blocked')(e); } }}>{t('copy_case')}</Btn>
          </div>
          {sent ? <Banner k="ok">{sent}</Banner> : null}
        </Card>) : null}
    </>
  );
}
