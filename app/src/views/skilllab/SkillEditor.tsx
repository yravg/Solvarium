// Skill Lab › a skill (boards CH16 editor and eval, CH17 Jev and promotion; rows CHS-310..319, 326..333). Edit the draft (prompt, steps,
// tools), Try it on the demo, keep golden cases, run the eval for two versions or two models side by side, open a case trace, read the
// changes between versions, and promote through the gate or roll back. The skill never edits a schedule: Try and eval only score the
// proposal the rule path (or a model's pipeline) builds. Logic: agent/skillLab.js, agent/skillEval.js.
import React, { useMemo, useState } from 'react';
import type { DiffRow } from './kit.tsx';
import { Card, Row, Pill, Btn, Toggle, Seg, Select, Input, Table, Tabs, Banner, Empty, Step, Diff, fmtTime } from './kit.tsx';
import type { LabApi, LabDoc, LabStateTuple, LabUpdater, OnOpenPage, TranslateFn } from './state.ts';
import { useLab, useT, sampleProjects, demoProject, wbsOf, chatModels, modelAnswer, openPage } from './state.ts';
import { getSkill, versionOf, latestEval, saveDraft, addCase, removeCase, recordEval, toolRows, proposesEdits, promotionGate, promote, rollback,
  agentFloor, versionChanges, versionText, lineDiff, wordDiff, skillStatus, setSetting, discardDraft } from '../../agent/skillLab.js';
import { fillSkill, caseText, rulesRoute, runSkillEval, compareRuns, suggestEdit, movedCases } from '../../agent/skillEval.js';
import type { SkillStatus } from './statusPill.ts';
import { STATUS_PILL } from './statusPill.ts';
import ratchet from '../../agent/versions/ratchet.json';

interface SkillStep {
  title: string;
  detail: string;
  mode: string;
}

interface SkillVersion {
  n: number;
  at?: number;
  prompt: string;
  steps: SkillStep[];
  tools: string[];
  note?: string;
}

interface CaseExpect {
  route?: string;
  kind?: string;
  value?: unknown;
  ids?: string[];
}

interface GoldenCase {
  id: string;
  name: string;
  text?: string;
  vars: Record<string, string>;
  from: string;
  expect: CaseExpect;
}

interface SkillRecord {
  id: string;
  name: string;
  purpose?: string;
  draft: number | null;
  production: number | null;
  versions: SkillVersion[];
  cases: GoldenCase[];
}

interface TraceStep {
  id: string;
  ms: number;
  input: string;
  output: string;
}

interface CaseCheck {
  id: string;
  pass: boolean;
  why: { key: string; vals?: Record<string, unknown> };
  ev: string[];
}

interface CaseEvalResult {
  caseId: string;
  pass: boolean;
  got: CaseExpect & { summary?: string; steps: TraceStep[] };
  checks: CaseCheck[];
}

interface EvalRunRecord {
  pass: number;
  total: number;
  pct?: number;
  results: CaseEvalResult[];
}

interface CompareRunResult {
  before: { pass: number; total: number; pct: number };
  after: { pass: number; total: number; pct: number };
  delta: number;
  fixed: unknown[];
  newMiss: unknown[];
  msA: number;
  msB: number;
  stripA: string[];
  stripB: string[];
  perCheck: Array<{ id: string; a: number; b: number; total: number }>;
}

interface ToolRow {
  id: string;
  allowed: boolean;
  on: boolean;
  tier: string;
}

interface VersionChange {
  part: string;
  step?: number;
  diff?: DiffRow[];
  removed?: string[];
  added?: string[];
}

interface GateStep {
  id: string;
  ok: boolean;
  n?: number;
  none?: boolean;
  draft?: number | null;
  prod?: number | null;
  floor?: number | null;
  newMiss?: unknown[];
}

interface GateResult {
  ok: boolean;
  steps: GateStep[];
}

interface TraceTarget {
  caseId: string;
  n: number | null;
}

interface TriedResult {
  text: string;
  r: CaseExpect & { route: string; summary?: string };
  ms: number;
  scope: string;
  added?: boolean;
}

interface EditorSubProps {
  t: TranslateFn;
  api?: LabApi | null;
  skill: SkillRecord;
  cur: SkillVersion;
  doc: LabDoc;
  update: LabUpdater;
  onOpen?: OnOpenPage;
}

const expLine = (e: CaseExpect): string => [e.route, e.kind, e.value != null ? 'value ' + e.value : '', e.ids ? 'ids ' + e.ids.join(',') : ''].filter(Boolean).join(' · ');
const gotLine = (g: CaseExpect): string => [g.route, g.kind, g.value != null ? 'value ' + g.value : '', g.ids && g.ids.length ? 'ids ' + g.ids.join(',') : ''].filter(Boolean).join(' · ');

export interface SkillEditorProps {
  api?: LabApi | null;
  skillId: string;
  onBack?: () => void;
  onOpen?: OnOpenPage;
  lab?: LabStateTuple;
  tab?: string;
}

export function SkillEditor({ api, skillId, onBack, onOpen, lab, tab: tab0 = 'edit' }: SkillEditorProps) {
  const t = useT(api, 'skilllab');
  const own = useLab();
  const [doc, update] = lab || own;
  const [tab, setTab] = useState<string>(tab0);
  const [traceAt, setTraceAt] = useState<TraceTarget | null>(null);
  const skill = getSkill(doc, skillId) as SkillRecord | null;
  if (!skill) return <Banner k="bad">{t('err_missing')}</Banner>;
  const cur = versionOf(skill, skill.draft != null ? skill.draft : skill.production) as SkillVersion;
  const status = skillStatus(skill) as SkillStatus;
  const head = (
    <div className="lq-bar">
      <b style={{ fontSize: 14 }}>{skill.name}</b>
      {skill.draft != null ? <Pill k="acc">{t('draft_v', { n: skill.draft })}</Pill> : null}
      {skill.production != null ? <Pill k="ok">{t('prod_v', { n: skill.production })}</Pill> : null}
      <Pill k={STATUS_PILL[status]}>{t('st_' + status)}</Pill>
      <span className="lq-sp" />{onBack ? <Btn k="sm" onClick={onBack} testid="skilllab-back">{t('back_list')}</Btn> : null}
    </div>
  );
  const props: EditorSubProps = { t, api, skill, cur, doc, update, onOpen };
  return (
    <div data-testid="skilllab-editor">
      {head}
      <Tabs label={skill.name} value={tab} onChange={setTab} items={[['edit', t('tab_edit')], ['eval', t('tab_eval')], ['trace', t('tab_trace')], ['changes', t('tab_changes')], ['promote', t('tab_promote')]]} />
      {tab === 'edit' ? <EditTab {...props} key={skill.id + ':' + cur.n + ':' + cur.at} goEval={() => setTab('eval')} />
        : tab === 'eval' ? <EvalTab {...props} onTrace={(caseId, n) => { setTraceAt({ caseId, n }); setTab('trace'); }} />
          : tab === 'trace' ? <TraceTab {...props} at={traceAt} goEdit={() => setTab('edit')} />
            : tab === 'changes' ? <ChangesTab {...props} />
              : <PromoteTab {...props} />}
    </div>
  );
}

// ------------------------------------------------------------------ Edit and try (CHS-310..313)
function EditTab({ t, api, skill, cur, update, goEval }: EditorSubProps & { goEval: () => void }) {
  const [f, setF] = useState({ name: skill.name, purpose: skill.purpose || '', prompt: cur.prompt, steps: cur.steps, tools: cur.tools });
  const [saved, setSaved] = useState(false);
  const samples = useMemo(() => sampleProjects(api), [api]);
  const [sample, setSample] = useState('demo');
  const proj = (samples.find(s => s[0] === sample) || samples[0])[1];
  const wbs = wbsOf(proj);
  const [scope, setScope] = useState('');
  const [tried, setTried] = useState<TriedResult | null>(null);
  const tools = toolRows(f.tools) as ToolRow[];
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => { setF({ ...f, [k]: v }); setSaved(false); };
  const step = <K extends keyof SkillStep>(i: number, k: K, v: SkillStep[K]) => set('steps', f.steps.map((s, j) => (j === i ? { ...s, [k]: v } : s)));
  const save = () => { update(d => saveDraft(d, skill.id, f) as LabDoc); setSaved(true); };
  const tryIt = () => {
    const text = fillSkill(f.prompt, proj, scope ? { wbs: scope } : {}) as string;
    const t0 = Date.now(), r = rulesRoute(proj, text) as TriedResult['r'];
    setTried({ text, r, ms: Date.now() - t0, scope });
  };
  const addGolden = () => {
    if (!tried) return;
    const r = tried.r;
    update(d => addCase(d, skill.id, { name: tried.scope || t('default_scope'), vars: tried.scope ? { wbs: tried.scope } : {}, from: 'try',
      expect: { route: r.route, ...(r.kind ? { kind: r.kind } : {}), ...(r.value != null ? { value: r.value } : {}), ...(r.route === 'edit' ? { ids: r.ids } : {}) } }).doc as LabDoc);
    setTried({ ...tried, added: true });
  };
  return (
    <>
      <div className="lq-bar"><span className="lq-sp" />{saved ? <span className="lq-mu" role="status">{t('saved')}</span> : null}
        <Btn onClick={save} testid="skilllab-save">{t('save_draft')}</Btn><Btn k="pri" onClick={() => { save(); goEval(); }}>{t('run_eval')}</Btn></div>
      <Card title={t('name_purpose')}>
        <Row title={t('name')} desc={t('name_d')}><Input value={f.name} onChange={(v) => set('name', v)} label={t('name')} width={260} /></Row>
        <Row title={t('purpose')} desc={t('purpose_d')}><Input value={f.purpose} onChange={(v) => set('purpose', v)} label={t('purpose')} width={320} /></Row>
      </Card>
      <Card title={t('prompt_steps')} desc={t('prompt_steps_d')} right={<Btn k="sm" onClick={() => set('steps', [...f.steps, { title: t('new_step'), detail: '', mode: 'read' }])} testid="skilllab-add-step">{t('add_step')}</Btn>}>
        <textarea className="sk-code" value={f.prompt} onChange={(e) => set('prompt', e.target.value)} aria-label={t('prompt')} data-testid="skilllab-prompt" />
        {f.steps.map((s, i) => (
          <div className="sk-step" key={i}><span className="n">{i + 1}</span>
            <input className="lq-in" value={s.title} onChange={(e) => step(i, 'title', e.target.value)} aria-label={t('step_title', { n: i + 1 })} style={{ minWidth: 140 }} />
            <input className="lq-in w" value={s.detail} onChange={(e) => step(i, 'detail', e.target.value)} aria-label={t('step_detail', { n: i + 1 })} />
            <Select value={s.mode} onChange={(v) => step(i, 'mode', v)} options={[['read', t('mode_read')], ['accept', t('mode_accept')]]} label={t('step_mode', { n: i + 1 })} width={130} />
            <Btn k="sm" onClick={() => set('steps', f.steps.filter((_, j) => j !== i))} label={t('remove_step', { n: i + 1 })}>{t('remove')}</Btn>
          </div>))}
      </Card>
      <Card title={t('tools')} desc={t('tools_d')} testid="skilllab-tools">
        <div className="sk-chips">{tools.map(x => (x.allowed
          ? <button type="button" key={x.id} className={'lq-pl' + (x.on ? ' acc' : '')} aria-pressed={x.on} style={{ border: 0 }} onClick={() => set('tools', x.on ? f.tools.filter(y => y !== x.id) : [...f.tools, x.id])}>{t('tool_' + x.id.replace(':', '_'))}</button>
          : <Pill key={x.id} k="bad" title={t('tool_tier', { tier: x.tier })}>{t('tool_not', { name: t('tool_' + x.id.replace(':', '_')) })}</Pill>))}</div>
        <Row title={t('may_propose')} desc={t('may_propose_d')} lock={proposesEdits({ tools: f.tools }) ? t('may_propose_lock') : null}>
          <Toggle on={Boolean(proposesEdits({ tools: f.tools }))} disabled label={t('may_propose')} /></Row>
      </Card>
      <Card title={t('try')} desc={t('try_d')} testid="skilllab-try">
        <Row title={t('sample')} desc={t(sample === 'demo' ? 'sample_demo' : 'sample_open')}>
          <Select value={sample} onChange={(v) => { setSample(v); setScope(''); }} options={samples.map(([k]) => [k, t('sample_' + k)] as const)} label={t('sample')} width={190} />
          <Select value={scope} onChange={setScope} options={[['', t('scope_default')], ...wbs.map(w => [w, w] as const)]} label={t('scope')} width={170} />
          <Btn k="pri" onClick={tryIt} testid="skilllab-try-btn">{t('try_btn')}</Btn>
        </Row>
        {tried ? <div className="sk-chat" data-testid="skilllab-try-result"><div className="u">{tried.text}</div>
          <b>{t('route_' + tried.r.route)}</b>{tried.r.summary ? ' ' + tried.r.summary : ''}
          <div style={{ marginTop: 8, display: 'flex', gap: 8, alignItems: 'center' }}>
            <Btn k="sm" disabled={tried.added} onClick={addGolden} testid="skilllab-add-golden">{t(tried.added ? 'golden_added' : 'add_golden')}</Btn>
            <span className="lq-mu" style={{ marginLeft: 'auto' }}>{t('try_cost', { ms: tried.ms })}</span></div></div> : null}
      </Card>
    </>
  );
}

// ------------------------------------------------------------------ Eval: two versions or two models (CHS-314..317, 332)
function EvalTab({ t, api, skill, update, onTrace }: EditorSubProps & { onTrace: (caseId: string, n: number | null) => void }) {
  const [mode, setMode] = useState('versions');
  const models = useMemo(() => chatModels(api), [api]);
  const [model, setModel] = useState(models[0] ? models[0].id : '');
  const [busy, setBusy] = useState(false);
  const [modelRuns, setModelRuns] = useState<{ a: EvalRunRecord; b: EvalRunRecord } | null>(null);
  const [err, setErr] = useState('');
  const p = demoProject();
  const bN = skill.draft != null ? skill.draft : skill.production, aN = skill.draft != null ? skill.production : null;
  const vRuns = { a: (aN != null ? latestEval(skill, aN) : null) as EvalRunRecord | null, b: latestEval(skill, bN) as EvalRunRecord | null };
  const runs = mode === 'models' ? modelRuns : vRuns;
  const run = async () => {
    setBusy(true); setErr('');
    try {
      if (mode === 'versions') {
        const b = await runSkillEval(skill, bN, p) as EvalRunRecord;
        const a = aN != null ? await runSkillEval(skill, aN, p) as EvalRunRecord : null;
        update(d => { let x = recordEval(d, skill.id, b) as LabDoc; if (a) x = recordEval(x, skill.id, a) as LabDoc; return x; });
      } else {
        const ans = modelAnswer(api, model, p);
        if (!ans) throw new Error(t('no_model_store'));
        const a = await runSkillEval(skill, bN, p, { model: 'rules' }) as EvalRunRecord;
        const b = await runSkillEval(skill, bN, p, { model, answer: ans } as Record<string, unknown>) as EvalRunRecord;
        setModelRuns({ a, b });
      }
    } catch (e) { setErr(String(e instanceof Error ? e.message : e)); }
    setBusy(false);
  };
  const labA = mode === 'models' ? t('rules') : aN != null ? t('ver', { n: aN }) : '';
  const labB = mode === 'models' ? (models.find(m => m.id === model) || { name: model }).name : t('ver', { n: bN });
  const cmp = (runs && runs.a && runs.b ? compareRuns(runs.a, runs.b, skill.cases) : null) as CompareRunResult | null;
  const one = runs && runs.b && !runs.a ? runs.b : null;
  const byCase = (r: EvalRunRecord | null | undefined) => new Map((r ? r.results : []).map(x => [x.caseId, x]));
  const ra = byCase(runs && runs.a), rb = byCase(runs && runs.b);
  const pf = (r: CaseEvalResult | undefined) => (!r ? '-' : <Pill k={r.pass ? 'ok' : 'bad'}>{t(r.pass ? 'pass' : 'miss')}</Pill>);
  const strip = (cells: string[], lab: string) => (
    <div className="sk-sl"><b>{lab}</b><span className="sk-strip" role="img" aria-label={t('strip_aria', { lab, n: cells.filter(c => c === 'p' || c === 'x').length, total: cells.length })}>
      {cells.map((c, i) => <i key={i} className={c === 'p' ? undefined : c} />)}</span></div>);
  return (
    <>
      <div className="lq-bar">
        <Seg label={t('compare')} value={mode} onChange={setMode} items={[['versions', t('two_versions')], ['models', t('two_models')]]} />
        {mode === 'models' ? <Select value={model} onChange={setModel} options={models.length ? models.map(m => [m.id, m.name + (m.model ? ' · ' + m.model : '')] as const) : [['', t('no_models')]]} label={t('model')} width={190} /> : null}
        <span className="lq-sp" />
        <Btn k="pri" onClick={run} disabled={busy || !skill.cases.length || (mode === 'models' && !model)} testid="skilllab-run-eval">{t(busy ? 'running' : 'run_eval')}</Btn>
      </div>
      {!skill.cases.length ? <Banner>{t('needs_cases')}</Banner> : null}
      {err ? <Banner k="bad">{err}</Banner> : null}
      {cmp ? (
        <Card title={t('eval_title', { n: cmp.after.total })} desc={t('eval_d')} testid="skilllab-eval-result">
          <div className="sk-sum">
            <div><h5>{t('pass_rate')}</h5><div className="sk-delta">{cmp.after.pct}%<s>{t('from_pct', { pct: cmp.before.pct })}</s><em className={cmp.delta < 0 ? 'bad' : undefined}>{t('pts', { d: (cmp.delta > 0 ? '+' : '') + cmp.delta })}</em></div>
              <div className="lq-mu" style={{ marginTop: 6 }}>{t('now_before', { a: cmp.after.pass, b: cmp.before.pass, n: cmp.after.total })}</div></div>
            <div><h5>{t('moved')}</h5><div className="sk-delta">{t('n_fixed', { n: cmp.fixed.length })}<s>{t('n_new_miss', { n: cmp.newMiss.length })}</s></div>
              <div className="lq-mu" style={{ marginTop: 6 }}>{t('net', { n: (cmp.fixed.length - cmp.newMiss.length > 0 ? '+' : '') + (cmp.fixed.length - cmp.newMiss.length) })}</div></div>
            <div><h5>{t('time')}</h5><div className="sk-delta">{(cmp.msB / 1000).toFixed(2)}<s>{t('s_case_was', { s: (cmp.msA / 1000).toFixed(2) })}</s></div>
              <div className="lq-mu" style={{ marginTop: 6 }}>{t(mode === 'models' ? 'cost_model' : 'cost_rules')}</div></div>
          </div>
          <div style={{ margin: '0 16px' }}>{strip(cmp.stripA, labA)}{strip(cmp.stripB, labB)}</div>
          <div className="sk-key"><span><i />{t('k_pass')}</span><span><i className="f" />{t('k_miss')}</span><span><i className="x" />{t('k_fixed')}</span><span><i className="n" />{t('k_new')}</span></div>
          {cmp.perCheck.map(c => (
            <div className="sk-ck" key={c.id}><span>{t('chk_' + c.id)}</span>
              <span className="t" role="img" aria-label={t('chk_aria', { name: t('chk_' + c.id), a: c.a, b: c.b, n: c.total })}><i style={{ width: (c.total ? Math.round(100 * c.a / c.total) : 0) + '%' }} /><i style={{ width: (c.total ? Math.round(100 * c.b / c.total) : 0) + '%' }} /></span>
              <span className="v">{c.a} → {c.b}</span></div>))}
          <div className="sk-key" style={{ marginTop: 4 }}><span style={{ color: 'var(--dim)' }}>{t('chk_key', { a: labA, b: labB })}</span></div>
          <div className="sk-two">
            {([[labA, cmp.before, cmp.msA], [labB, cmp.after, cmp.msB]] as const).map(([l, r, ms], i) => (
              <div className="sk-col" key={i}><h5>{l}</h5><div className="sk-big">{r.pass} / {r.total}<small>{r.pct}%</small></div><div className="lq-mu">{t('s_case', { s: (ms / 1000).toFixed(2) })}</div></div>))}
          </div>
        </Card>) : one ? <Banner k="info">{t('one_run', { pass: one.pass, n: one.total })}</Banner> : skill.cases.length ? <Empty>{t('no_run')}</Empty> : null}
      {runs && runs.b ? (
        <Card title={t('cases')} testid="skilllab-case-table">
          <Table label={t('cases')} heads={[t('h_case'), labA || '-', labB, t('h_why'), '']} widths={[210, 70, 70, 300, 70]}
            rows={skill.cases.map(c => {
              const x = ra.get(c.id), y = rb.get(c.id), f = y && y.checks.find(k => !k.pass);
              const moved = x && y && x.pass !== y.pass;
              return { key: c.id, cells: [c.name, pf(x), pf(y), f ? t('why_' + f.why.key, f.why.vals) : moved ? t('now_passes') : t('no_change'),
                <Btn key="tr" k="sm" onClick={() => onTrace(c.id, bN)}>{t('trace')}</Btn>] };
            })} />
        </Card>) : null}
      {aN != null && mode === 'versions' ? (
        <Card title={t('what_changed')} desc={t('what_changed_d')}>
          <Diff label={t('what_changed')} rows={(lineDiff(versionText(versionOf(skill, aN)), versionText(versionOf(skill, bN))) as DiffRow[]).filter(d => d.op !== ' ' || d.text)} />
          <FloorRow t={t} />
        </Card>) : null}
      <GoldenCases t={t} skill={skill} update={update} />
    </>
  );
}

function FloorRow({ t }: { t: TranslateFn }) {
  const f = agentFloor(ratchet) as { pct: number } | null;
  const ratMap = ratchet as unknown as Record<string, { pass: number; total: number } | undefined>;
  const r = (k: string) => ratMap[k] ? ratMap[k]!.pass + ' / ' + ratMap[k]!.total : '-';
  return <Row title={t('floor')} desc={t('floor_d', { core: r('EVAL_CASES'), broad: r('BROAD_CASES'), real: r('REALWORLD_CASES'), pct: f ? Math.round(f.pct) : '-' })}><Pill k="ok">{t('floor_kept')}</Pill></Row>;
}

function GoldenCases({ t, skill, update }: { t: TranslateFn; skill: SkillRecord; update: LabUpdater }) {
  const wbs = wbsOf(demoProject());
  const [f, setF] = useState({ name: '', wbs: '', route: 'edit', kind: '' });
  const [err, setErr] = useState('');
  const add = () => {
    const e = update(d => addCase(d, skill.id, { name: f.name || f.wbs || t('default_scope'), vars: f.wbs ? { wbs: f.wbs } : {}, from: 'manual', expect: { route: f.route, ...(f.kind.trim() ? { kind: f.kind.trim() } : {}) } }).doc as LabDoc);
    if (e) setErr(e.message); else { setErr(''); setF({ ...f, name: '' }); }
  };
  return (
    <Card title={t('golden')} desc={t('golden_d', { n: skill.cases.length })} testid="skilllab-golden">
      {skill.cases.length ? <Table label={t('golden')} heads={[t('h_case'), t('h_input'), t('h_expected'), t('h_from'), '']} widths={[170, 190, 220, 80, 80]}
        rows={skill.cases.map(c => ({ key: c.id, cells: [c.name, c.text || Object.entries(c.vars).map(([k, v]) => k + ' ' + v).join(', ') || t('scope_default'), expLine(c.expect), t('src_' + c.from),
          <Btn key="x" k="sm" onClick={() => update(d => removeCase(d, skill.id, c.id) as LabDoc)} label={t('remove_case', { name: c.name })}>{t('remove')}</Btn>] }))} /> : <Empty>{t('no_cases')}</Empty>}
      <div className="lq-r" style={{ flexWrap: 'wrap' }}>
        <Input value={f.name} onChange={(name) => setF({ ...f, name })} label={t('case_name')} placeholder={t('case_name')} width={150} />
        <Select value={f.wbs} onChange={(v) => setF({ ...f, wbs: v })} options={[['', t('scope_default')], ...wbs.map(w => [w, w] as const)]} label={t('scope')} width={150} />
        <Select value={f.route} onChange={(route) => setF({ ...f, route })} options={['edit', 'query', 'struct', 'whatif', 'none'].map(r => [r, t('route_' + r)] as const)} label={t('expected_route')} width={150} />
        <Input value={f.kind} onChange={(kind) => setF({ ...f, kind })} label={t('expected_kind')} placeholder={t('expected_kind')} width={130} />
        <Btn onClick={add} testid="skilllab-add-case">{t('add_case')}</Btn>
      </div>
      {err ? <Banner k="bad">{err}</Banner> : null}
    </Card>
  );
}

// ------------------------------------------------------------------ Case trace (CHS-318, 319)
function TraceTab({ t, skill, at, goEdit }: EditorSubProps & { at: TraceTarget | null; goEdit: () => void }) {
  const p = demoProject();
  const [caseId, setCaseId] = useState((at && at.caseId) || (skill.cases[0] && skill.cases[0].id) || '');
  const [n, setN] = useState(String((at && at.n) || skill.draft || skill.production));
  const [res, setRes] = useState<CaseEvalResult | null>(null);
  const c = skill.cases.find(x => x.id === caseId);
  if (!c) return <Banner>{t('needs_cases')}</Banner>;
  const v = versionOf(skill, Number(n));
  const go = async () => { const r = await runSkillEval({ ...skill, cases: [c] }, Number(n), p) as EvalRunRecord; setRes(r.results[0]); };
  const r = res && res.caseId === caseId ? res : null;
  const total = r ? r.got.steps.reduce((s, x) => s + x.ms, 0) || 1 : 1;
  let acc = 0;
  const failIdx = r && !r.pass ? r.got.steps.length - 1 : -1;
  const sug = (r ? suggestEdit(r) : null) as { key: string; vals?: Record<string, unknown> } | null;
  return (
    <>
      <div className="lq-bar">
        <Select value={n} onChange={(x) => { setN(x); setRes(null); }} options={skill.versions.map(x => [String(x.n), t('ver', { n: x.n })] as const)} label={t('version')} width={110} />
        <Select value={caseId} onChange={(x) => { setCaseId(x); setRes(null); }} options={skill.cases.map(x => [x.id, x.name] as const)} label={t('h_case')} width={230} />
        <span className="lq-sp" /><Btn k="pri" onClick={go} testid="skilllab-trace-run">{t('rerun_case')}</Btn>
      </div>
      <Card title={t('tr_ran')} desc={r ? t('tr_ran_d', { v: n, ms: total.toFixed(1) }) : t('tr_press')}>
        <Row title={t('tr_schedule')} desc={t('tr_schedule_d', { n: (p.activities || []).length, w: wbsOf(p).length })}><Pill>{t('read_only')}</Pill></Row>
        <Row title={t('tr_question')} desc={t('tr_question_d')}><span className="lq-mu">{caseText(v, p, c)}</span></Row>
        <Row title={t('tr_expected')} desc={t('tr_expected_d')}><span className="lq-mu">{expLine(c.expect)}</span></Row>
      </Card>
      {r ? <>
        <Card title={t('tr_steps')} desc={t('tr_steps_d')} testid="skilllab-trace-steps">
          <div className="sk-wf">
            <div className="sk-wf-ax"><span /><div><span>0</span><span>{(total / 2).toFixed(1)} ms</span><span>{total.toFixed(1)} ms</span></div><span /></div>
            {r.got.steps.map((s, i) => { const a = acc; acc += s.ms; return (
              <div key={i} className={'sk-wf-r' + (i === failIdx ? ' bad' : '')}><span className="nm">{t('step_' + s.id)}</span>
                <span className="tr"><i className="tool" style={{ left: (100 * a / total).toFixed(1) + '%', width: Math.max(1.2, 100 * s.ms / total).toFixed(1) + '%' }} /></span><span className="du">{s.ms.toFixed(1)} ms</span></div>); })}
          </div>
          {r.got.steps.map((s, i) => (
            <div key={i} className={'sk-sd' + (i === failIdx ? ' bad' : '')}><div className="h"><span className="n">{i + 1}</span><b>{t('step_' + s.id)}</b><Pill>{t('rule_step')}</Pill><span className="lq-sp" /><span className="lq-mu">{s.ms.toFixed(1)} ms</span></div>
              <div className="b"><div><small>{t('input')}</small>{s.input}</div><div><small>{t('output')}</small>{s.output}</div></div>
              {i === failIdx ? <div className="w">{t('tr_wrong')}</div> : null}</div>))}
        </Card>
        <Card title={t('tr_cmp')} desc={t('tr_cmp_d')}>
          <div className="sk-cmp"><div><h5>{t('tr_expected')}</h5>{(wordDiff(expLine(c.expect), gotLine(r.got)) as DiffRow[]).filter(d => d.op !== '+').map((d, i) => (d.op === '-' ? <ins key={i}>{d.text} </ins> : <span key={i}>{d.text} </span>))}</div>
            <div><h5>{t('tr_actual', { v: n })}</h5>{(wordDiff(expLine(c.expect), gotLine(r.got)) as DiffRow[]).filter(d => d.op !== '-').map((d, i) => (d.op === '+' ? <del key={i}>{d.text} </del> : <span key={i}>{d.text} </span>))}</div></div>
        </Card>
        <Card title={t('tr_checks')} desc={t('tr_checks_d', { a: r.checks.filter(k => k.pass).length, n: r.checks.length })} testid="skilllab-trace-checks">
          {r.checks.map(k => (
            <div key={k.id} className={'sk-rs' + (k.pass ? '' : ' f')}><span className="m" aria-hidden="true">{k.pass ? '✓' : '✕'}</span>
              <div className="l"><b>{t('chk_' + k.id)}</b><span><Pill k={k.pass ? 'ok' : 'bad'}>{t(k.pass ? 'pass' : 'fail')}</Pill></span></div>
              <div><p>{t('why_' + k.why.key, k.why.vals)}</p>{k.ev.length ? <div className="ev">{k.ev.map((e, i) => <code key={i}>{e}</code>)}</div> : null}</div></div>))}
        </Card>
        {sug ? <Card title={t('tr_suggest')} desc={t('tr_suggest_d')}><Row title={t('tr_why')} desc={t(sug.key, sug.vals)}><Btn k="pri" onClick={goEdit}>{t('open_editor')}</Btn></Row></Card> : null}
      </> : null}
    </>
  );
}

// ------------------------------------------------------------------ Changes between versions (CHS-317, 333)
function ChangesTab({ t, skill, update }: EditorSubProps) {
  const ns = skill.versions.map(v => v.n);
  const [a, setA] = useState(String(skill.production != null && skill.draft != null ? skill.production : ns[Math.max(0, ns.length - 2)]));
  const [b, setB] = useState(String(skill.draft != null ? skill.draft : ns[ns.length - 1]));
  const va = versionOf(skill, Number(a)) as SkillVersion | null, vb = versionOf(skill, Number(b)) as SkillVersion | null;
  const ch = (va && vb ? versionChanges(va, vb) : []) as VersionChange[];
  const ra = latestEval(skill, Number(a)) as EvalRunRecord | null, rb = latestEval(skill, Number(b)) as EvalRunRecord | null;
  const cmp = (ra && rb ? compareRuns(ra, rb, skill.cases) : null) as CompareRunResult | null;
  const moved = (cmp ? movedCases(cmp, skill.cases) : []) as Array<{ id: string; name: string; fixed: boolean }>;
  const [note, setNote] = useState(vb && skill.draft === vb.n ? vb.note || '' : '');
  const opts = ns.map(n => [String(n), t('ver', { n })] as const);
  return (
    <>
      <div className="lq-bar"><Select value={a} onChange={setA} options={opts} label={t('from_v')} width={110} /><span aria-hidden="true">→</span><Select value={b} onChange={setB} options={opts} label={t('to_v')} width={110} /></div>
      {cmp ? <Card title={t('rerun_result', { a: t('ver', { n: b }), b: t('ver', { n: a }) })}>
        <div className="sk-cs">
          <div><b>{t('pass_rate')}</b><span className="lq-mu">{cmp.before.pct}%</span><span aria-hidden="true">→</span><b style={{ width: 'auto' }}>{cmp.after.pct}%</b><span className="lq-sp" /><span className={cmp.delta < 0 ? 'dn' : 'up'}>{t('pts', { d: (cmp.delta > 0 ? '+' : '') + cmp.delta })}</span></div>
          <div><b>{t('moved')}</b><span className="lq-mu">{t('n_fixed', { n: cmp.fixed.length })}</span><span className="lq-sp" /><span className={cmp.newMiss.length ? 'dn' : 'up'}>{t('n_new_miss', { n: cmp.newMiss.length })}</span></div>
          <div><b>{t('time')}</b><span className="lq-mu">{(cmp.msA / 1000).toFixed(2)} s</span><span aria-hidden="true">→</span><b style={{ width: 'auto' }}>{(cmp.msB / 1000).toFixed(2)} s</b></div>
        </div></Card> : <Banner k="info">{t('changes_run_first')}</Banner>}
      <Card title={t('changes')} desc={t('changes_d')} testid="skilllab-changes">
        {!ch.length ? <Empty>{t('no_changes')}</Empty> : ch.map((c, i) => (
          <div className="sk-chg" key={i}><div className="h"><span className="n">{i + 1}</span><b>{c.part === 'step' ? t('part_step', { n: c.step }) : t('part_' + c.part)}</b><span className="lq-sp" /><Pill k="acc">{t('new_in', { n: b })}</Pill></div>
            {c.diff ? <Diff rows={c.diff} label={t('part_' + c.part)} /> : <Diff label={t('part_tools')} rows={[...(c.removed || []).map(x => ({ op: '-', text: x })), ...(c.added || []).map(x => ({ op: '+', text: x }))]} />}
          </div>))}
        {skill.draft != null && Number(b) === skill.draft ? <Row title={t('why_note')} desc={t('why_note_d')}>
          <Input value={note} onChange={setNote} label={t('why_note')} width={280} /><Btn k="sm" onClick={() => update(d => saveDraft(d, skill.id, { note }) as LabDoc)}>{t('save')}</Btn></Row> : vb && vb.note ? <Row title={t('why_note')} desc={vb.note} /> : null}
        {cmp ? <div className="sk-chg" style={{ marginTop: 8 }}><div className="mv" style={{ paddingTop: 10 }}>{t('moved_label')} {moved.length ? moved.map(m => <Pill key={m.id} k={m.fixed ? 'ok' : 'bad'}>{t(m.fixed ? 'moved_fixed' : 'moved_new', { name: m.name })}</Pill>) : <Pill>{t('no_case')}</Pill>}</div></div> : null}
      </Card>
    </>
  );
}

// ------------------------------------------------------------------ Jev and promotion (CHS-326..331)
function PromoteTab({ t, api, skill, doc, update, onOpen }: EditorSubProps) {
  const [reviewed, setReviewed] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [back, setBack] = useState('');
  const floor = agentFloor(ratchet);
  const draftRun = (skill.draft != null ? latestEval(skill, skill.draft) : null) as EvalRunRecord | null;
  const prodRun = (skill.production != null ? latestEval(skill, skill.production) : null) as EvalRunRecord | null;
  const gate = promotionGate({ skill, draftRun, prodRun, floor, reviewed }) as GateResult;
  const admin = api && api.role ? api.role() === 'admin' : false;
  const jev = useMemo(() => {
    try {
      const ps = (api && api.app && api.app.modelPresets ? api.app.modelPresets() : []).filter(x => x.kind === 'systemone');
      return ps[0] || null;
    } catch { return null; }
  }, [api]);
  const cmp = (draftRun && prodRun ? compareRuns(prodRun, draftRun, skill.cases) : null) as CompareRunResult | null;
  const S = doc.settings;
  const stepPill = (s: GateStep) => <Pill k={s.ok ? 'ok' : s.id === 'review' ? 'warn' : 'bad'}>{t(s.ok ? 'g_ok' : 'g_no_' + s.id)}</Pill>;
  const fmt = (x: number | null | undefined) => (x == null ? '-' : Math.round(x) + '%');
  const detail = (s: GateStep) => (s.id === 'cases' ? t('g_cases_d', { n: s.n }) : s.id === 'prod' ? (s.none ? t('g_prod_none') : t('g_prod_d', { d: fmt(s.draft), p: fmt(s.prod) }))
    : s.id === 'floor' ? t('g_floor_d', { d: fmt(s.draft), f: fmt(s.floor) }) : s.id === 'misses' ? t('g_misses_d', { n: (s.newMiss || []).length }) : '');
  const others = skill.versions.filter(v => v.n !== skill.production);
  return (
    <>
      <Card title={t('jev')} desc={t('jev_d')} testid="skilllab-jev">
        <Row title={t('jev_use')} desc={t('jev_use_d')}><Toggle on={S.jev} onChange={(v) => update(d => setSetting(d, 'jev', v) as LabDoc)} label={t('jev_use')} /></Row>
        <Row title={t('jev_key')} desc={t('jev_key_d')}>{jev && jev.keySet ? <Pill k="ok">{t('key_set', { hint: jev.keyHint || '' })}</Pill> : <Pill>{t('key_none')}</Pill>}
          <Btn k="sm" onClick={() => openPage(onOpen, 'accounts')}>{t('open_accounts')}</Btn></Row>
        <Row title={t('jev_share')} desc={t('jev_share_d')} lock={admin ? null : t('admin_only')}><Toggle on={S.shareText} disabled={!admin} onChange={(v) => update(d => setSetting(d, 'shareText', v) as LabDoc)} label={t('jev_share')} /></Row>
        <Row title={t('jev_cost')} desc={t('jev_cost_d')}><Pill k="acc">{t('jev_calls', { n: S.jev && S.shareText ? skill.cases.length : 0 })}</Pill></Row>
      </Card>
      <Card title={t('rubric')} desc={t('rubric_d')}>
        {cmp || draftRun ? <Table label={t('rubric')} heads={[t('h_line'), t('h_bar'), t('ver', { n: skill.draft })]} widths={[380, 100, 100]} num={[1, 2]}
          rows={(cmp ? cmp.perCheck : (compareRuns(draftRun, draftRun, skill.cases) as CompareRunResult).perCheck).map(c => { const v = c.total ? c.b / c.total : 0; return { key: c.id, cells: [t('chk_' + c.id), '1.00', <Pill key="v" k={v >= 1 ? 'ok' : 'bad'}>{v.toFixed(2)}</Pill>] }; })} />
          : <Empty>{t('rubric_run')}</Empty>}
      </Card>
      <Card title={t('gate')} desc={t('gate_d', { v: skill.production != null ? t('ver', { n: skill.production }) : '-' })} testid="skilllab-gate"
        right={<Btn k="pri" disabled={!gate.ok} title={gate.ok ? undefined : t('gate_dim')} onClick={() => setConfirm(true)} testid="skilllab-promote">{t('promote_v', { n: skill.draft != null ? skill.draft : '-' })}</Btn>}>
        {gate.steps.map((s, i) => <Step key={s.id} n={i + 1} title={t('g_' + s.id)} detail={detail(s)} right={s.id === 'review'
          ? <><label className="lq-check"><input type="checkbox" checked={reviewed} onChange={(e) => setReviewed(e.target.checked)} data-testid="skilllab-reviewed" />{t('g_reviewed')}</label>{stepPill(s)}</> : stepPill(s)} />)}
        {confirm ? <div className="lq-confirm" role="alertdialog" aria-label={t('promote_q', { n: skill.draft })}>{t('promote_q', { n: skill.draft })}<span className="lq-sp" />
          <Btn k="sm pri" onClick={() => { update(d => promote(d, skill.id, gate) as LabDoc); setConfirm(false); setReviewed(false); }} testid="skilllab-promote-yes">{t('promote_v', { n: skill.draft })}</Btn>
          <Btn k="sm" onClick={() => setConfirm(false)}>{t('cancel')}</Btn></div> : null}
        {skill.draft != null && skill.production != null ? <Row title={t('discard')} desc={t('discard_d')}><Btn k="sm bad" onClick={() => update(d => discardDraft(d, skill.id) as LabDoc)}>{t('discard')}</Btn></Row> : null}
        <Row title={t('rollback')} desc={t('rollback_d')}>
          <Select value={back} onChange={setBack} options={[['', t('pick_version')], ...others.map(v => [String(v.n), t('ver', { n: v.n }) + (v.at ? ' · ' + fmtTime(v.at) : '')] as const)]} label={t('rollback')} width={170} />
          <Btn disabled={!back} onClick={() => { update(d => rollback(d, skill.id, Number(back)) as LabDoc); setBack(''); }} testid="skilllab-rollback">{t('rollback_btn')}</Btn></Row>
      </Card>
    </>
  );
}
