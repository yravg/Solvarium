// F138 Rules and bindings (XLG-191..199; boards 67 and 68). Rules: the rules in effect of a standard, by section, each with value, unit, range,
// clause and state (confirmed / draft / out of range); an editor of the tenant edits a value or clause, every test vector re-runs and a failing
// one keeps the rule draft; a value out of range blocks saving the version as confirmed. Bindings: each rule mapped to the core engine setting it
// fixes, resolved against the installed core (an unresolved one blocks Apply), and the evidence stamp of a CD. Tests: the vectors of the chain.
import React, { useState, useEffect, useMemo } from 'react';
import { Tabs, Sec, Kpi, Btn, Chip } from './c04kit.tsx';
import { useRules, keyOf, labelOf, StdPick, UserPick, Table, muted } from './F137kit.tsx';
import { effectiveRules, effectiveBindings, SECTIONS, validate, editRule, canSave, canEdit, runTests, chainTests, ruleState } from '../../analysis/xlg/rulesStd.ts';
import { resolveBindings, fmtDay } from '../../analysis/xlg/rulesApply.ts';
import { applyNow } from '../logic/xlgRules.js';
import { withStd, addMetric } from '../logic/xlgRulesStore.ts';
import { TARGETS, SOURCES, FACTS, SCOPE_KM } from '../../analysis/xlg/rulesDemo.ts';
import { PFCC } from '../../analysis/xlg/contractDemo.ts';

type TranslateFn = (k: string, v?: Record<string, unknown>) => string;
type RulesCtx = ReturnType<typeof useRules>;

interface RuleReading {
  party: string;
  days: number;
  ref: string;
  default?: boolean;
}

interface RuleItem {
  id: string;
  section: string;
  label: string;
  value: unknown;
  unit?: string;
  range?: unknown;
  clause?: string;
  origin: string;
  from?: string;
  readings?: RuleReading[];
}

interface BindingRow {
  id: string;
  rule?: string;
  engine: string;
  value: Record<string, string>;
  source?: string;
  status: string;
  reason?: string;
}

interface StampRow {
  cd: string;
  text: string;
  options?: string;
  dataDate: string;
  runAt: string;
  core: string;
}

interface StdItem {
  id?: string;
  name: string;
  version?: string;
  kind?: string;
  bindings?: { id: string }[];
  [k: string]: unknown;
}

export interface F138Api {
  t: TranslateFn;
  toast: (msg: string) => void;
  [k: string]: unknown;
}

export interface F138WindowProps {
  api: F138Api;
  props?: { cmd?: string };
}

const show = (v: unknown): string => (v == null ? '-' : Array.isArray(v) ? (typeof v[0] === 'number' ? v.join('-') : v.join(' / ')) : typeof v === 'object' ? Object.entries(v as Record<string, unknown>).map(([k, x]) => k + ' ' + x).join(' · ') : String(v));
const STATE_KIND: Record<string, string> = { confirmed: 'good', draft: 'warn', out: 'bad' };

function Rules({ t, rules, std }: { api: F138Api; t: TranslateFn; rules: RulesCtx; std: StdItem }) {
  const { lib, state } = rules, eff = effectiveRules(lib as never, std as never).rules as unknown as RuleItem[], val = validate(eff as never), save = canSave(lib as never, std as never);
  const [sel, setSel] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ value?: unknown; clause?: string }>({});
  const [msg, setMsg] = useState<{ bad?: boolean; text: string } | null>(null);
  const rule = eff.find((r) => r.id === sel), mine = canEdit(std as never, state.user) && !rules.viewer;
  const pick = (r: Record<string, unknown>) => { setSel(String(r.id)); setDraft({ value: r.value, clause: String(r.clause || '') }); setMsg(null); };
  const apply = () => {
    if (!rule) return;
    const v = typeof rule.value === 'number' ? Number(draft.value) : draft.value;
    if (typeof rule.value === 'number' && !Number.isFinite(v)) { setMsg({ bad: true, text: t('ws.xlgrules.not_number') }); return; }
    let res: { ok: boolean; error?: string; std?: unknown; tests?: { id: string; pass: boolean }[] };
    try { res = editRule(lib as never, std as never, rule.id, { value: v, clause: draft.clause } as never, state.user) as unknown as typeof res; } catch (e) { setMsg({ bad: true, text: (e as Error).message }); return; }
    if (!res.ok) { setMsg({ bad: true, text: res.error || '' }); return; }
    rules.save(withStd(state, res.std));
    const tests = res.tests || [];
    const failing = tests.filter((x) => !x.pass).map((x) => x.id);
    setMsg(failing.length ? { bad: true, text: t('ws.xlgrules.edit_fails', { id: rule.id, v: failing.join(', ') }) } : { text: t('ws.xlgrules.edit_ok', { id: rule.id, n: tests.length }) });
  };
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 400px), 1fr))', gap: 10, minHeight: 0, overflow: 'auto' }} data-testid="f138-rules">
      <div style={{ display: 'grid', gap: 6, alignContent: 'start', minWidth: 0, overflowX: 'auto' }}>
        <div data-testid="f138-summary" style={{ fontSize: 12 }}>{t('ws.xlgrules.rules_summary', { s: labelOf(std as never), n: eff.length, c: val.confirmed, d: val.draft, o: val.out })}</div>
        {(SECTIONS as string[]).map((sec) => { const rows = eff.filter((r) => r.section === sec); return rows.length ? (
          <Table key={sec} testid={'f138-sec-' + sec} caption={t('ws.xlgrules.sec_' + sec) + ' · ' + rows.length} onRow={pick} sel={rows.findIndex((r) => r.id === sel)}
            cols={[['id', t('ws.xlgrules.id')], ['label', t('ws.xlgrules.rule')], ['value', t('ws.xlgrules.value')], ['unit', t('ws.xlgrules.unit')], ['range', t('ws.xlgrules.range')], ['clause', t('ws.xlgrules.clause')], ['st', t('ws.xlgrules.state')], ['org', t('ws.xlgrules.origin')]]}
            rows={rows.map((r) => { const s = ruleState(r as never); return { ...r, value: show(r.value), range: show(r.range), clause: r.clause || '-', st: t('ws.xlgrules.st_' + s.state) + (s.reason ? ' · ' + s.reason : ''), org: t('ws.xlgrules.org_' + r.origin) }; })} />) : null; })}
      </div>
      <div style={{ display: 'grid', gap: 8, alignContent: 'start', minWidth: 0, overflowX: 'auto' }}>
        <Sec title={t('ws.xlgrules.validation_of', { n: eff.length })} testid="f138-validation">
          <div className="c4-kpis">
            <Kpi label={t('ws.xlgrules.st_confirmed')} value={val.confirmed} testid="f138-confirmed" />
            <Kpi label={t('ws.xlgrules.st_draft')} value={val.draft} testid="f138-draft" />
            <Kpi label={t('ws.xlgrules.st_out')} value={val.out} testid="f138-out" />
          </div>
          <div className={'c4-note' + (save.ok ? '' : ' c4-bad')} data-testid="f138-cansave">{save.ok ? t('ws.xlgrules.can_save') : t('ws.xlgrules.cannot_save', { o: save.out.join(', ') || '-', f: save.failing.join(', ') || '-' })}</div>
          <div style={muted}>{t('ws.xlgrules.draft_note')}</div>
        </Sec>
        {rule ? (
          <Sec title={t('ws.xlgrules.edit_title', { id: rule.id, l: rule.label, s: t('ws.xlgrules.sec_' + rule.section) })} testid="f138-editor" right={<Chip kind={STATE_KIND[ruleState(rule as never).state]}>{t('ws.xlgrules.st_' + ruleState(rule as never).state)}</Chip>}>
            <div style={muted}>{t('ws.xlgrules.edit_meta', { u: rule.unit || '-', r: show(rule.range), o: t('ws.xlgrules.org_' + rule.origin), f: rule.from })}</div>
            <label className="c4-field">{t('ws.xlgrules.value')}
              {Array.isArray(rule.range) && typeof rule.range[0] === 'string'
                ? <select value={String(draft.value ?? '')} disabled={!mine} onChange={(e) => setDraft({ ...draft, value: e.target.value })} data-testid="f138-value">{(rule.range as string[]).map((o) => <option key={o} value={o}>{o}</option>)}</select>
                : <input value={String(draft.value ?? '')} disabled={!mine} onChange={(e) => setDraft({ ...draft, value: e.target.value })} data-testid="f138-value" style={{ width: 110 }} />}</label>
            <label className="c4-field">{t('ws.xlgrules.clause')}<input value={draft.clause ?? ''} disabled={!mine} onChange={(e) => setDraft({ ...draft, clause: e.target.value })} data-testid="f138-clause" style={{ width: 220 }} /></label>
            {rule.readings ? <Table testid="f138-readings" caption={t('ws.xlgrules.readings')} cols={[['party', t('ws.xlgrules.reading')], ['days', t('ws.xlgrules.days')], ['ref', t('ws.xlgrules.ref')]]}
              rows={rule.readings.map((r) => ({ ...r, party: r.party + (r.default ? ' · ' + t('ws.xlgrules.default') : '') }))} /> : null}
            <div className="c4-row" style={{ gap: 6 }}>
              <Btn kind="primary" disabled={!mine} onClick={apply} title={mine ? t('ws.xlgrules.save_rule_tip') : t('ws.xlgrules.viewer_tip')} data-testid="f138-save">{t('ws.xlgrules.save_rule')}</Btn>
            </div>
            {!mine ? <div className="c4-note" data-testid="f138-viewer">{t('ws.xlgrules.viewer_note', { u: state.user, s: std.name })}</div> : null}
            {msg ? <div className={'c4-note' + (msg.bad ? ' c4-bad' : '')} role={msg.bad ? 'alert' : 'status'} data-testid="f138-msg">{msg.text}</div> : null}
          </Sec>
        ) : <div style={muted}>{t('ws.xlgrules.pick_rule')}</div>}
      </div>
    </div>
  );
}

const ENGINE_ORDER = ['spider-cpm', 'spider-rsc', 'p6', 'register', 'airl', 'fuse', 'custom', 'risk', 'ld', 'report'];
function Bindings({ api, t, rules, std }: { api: F138Api; t: TranslateFn; rules: RulesCtx; std: StdItem }) {
  const { lib, state } = rules;
  const core = rules.core as { version: string; schemes: Record<string, unknown> };
  const eff = effectiveRules(lib as never, std as never).rules, res = resolveBindings(effectiveBindings(lib as never, std as never), eff, core as never) as unknown as { rows: BindingRow[]; resolved: number; draft: number; unresolved: number };
  const [cd, setCd] = useState<string>('E#5/CD2');
  const run = useMemo<{ ok: boolean; reason?: string; record?: { state: { stamps?: StampRow[] } } }>(() => { try { return applyNow(lib as never, std as never, { contract: PFCC, phases: TARGETS.E.phases, base: TARGETS.E.base, sources: SOURCES, facts: FACTS, core, km: SCOPE_KM } as never, '2026-09-15 08:12') as unknown as { ok: boolean; reason?: string; record?: { state: { stamps?: StampRow[] } } }; } catch (e) { return { ok: false, reason: (e as Error).message }; } }, [lib, std, core]);
  const stamp = run.ok && run.record ? (run.record.state.stamps || []).find((s) => s.cd === cd) || null : null;
  const own = (id: string) => (std.bindings || []).some((b) => b.id === id), mine = canEdit(std as never, state.user) && !rules.viewer;
  const rows = [...res.rows].sort((a, b) => ENGINE_ORDER.indexOf(a.engine) - ENGINE_ORDER.indexOf(b.engine));
  const engines = ENGINE_ORDER.map((e) => ({ e, bs: res.rows.filter((b) => b.engine === e) })).filter((x) => x.bs.length);
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 400px), 1fr))', gap: 10, minHeight: 0, overflow: 'auto' }} data-testid="f138-bindings">
      <div style={{ display: 'grid', gap: 6, alignContent: 'start', minWidth: 0, overflowX: 'auto' }}>
        <div data-testid="f138-bind-summary" style={{ fontSize: 12 }}>{t('ws.xlgrules.bind_summary', { n: res.rows.length, r: res.resolved, d: res.draft, u: res.unresolved, c: core.version })}</div>
        <Table testid="f138-bind" cols={[['id', t('ws.xlgrules.id')], ['rule', t('ws.xlgrules.rule')], ['eng', t('ws.xlgrules.engine')], ['set', t('ws.xlgrules.setting')], ['source', t('ws.xlgrules.source')], ['st', t('ws.xlgrules.status')]]}
          rows={rows.map((b) => ({ id: b.id, rule: b.rule || '-', eng: t('ws.xlgrules.eng_' + b.engine.replace('-', '_')), set: show(b.value), source: b.source || '-', st: t('ws.xlgrules.bst_' + b.status) + (b.reason ? ' · ' + b.reason : '') }))} />
      </div>
      <div style={{ display: 'grid', gap: 8, alignContent: 'start', minWidth: 0, overflowX: 'auto' }}>
        <Sec title={t('ws.xlgrules.engines_title')} testid="f138-engines">
          <Table testid="f138-eng" cols={[['eng', t('ws.xlgrules.engine')], ['n', t('ws.xlgrules.bindings')], ['st', t('ws.xlgrules.state')]]}
            rows={engines.map(({ e, bs }) => ({ eng: t('ws.xlgrules.eng_' + e.replace('-', '_')), n: bs.length, st: bs.some((b) => b.status === 'unresolved') ? t('ws.xlgrules.n_open', { n: bs.filter((b) => b.status === 'unresolved').length }) : bs.some((b) => b.status === 'draft') ? t('ws.xlgrules.st_draft') : t('ws.xlgrules.ok') }))} />
        </Sec>
        {res.rows.filter((b) => b.status === 'unresolved').map((b) => (
          <Sec key={b.id} kind="bad" title={t('ws.xlgrules.unresolved_title', { id: b.id })} testid={'f138-unresolved-' + b.id}>
            <div className="c4-note" role="alert">{t('ws.xlgrules.unresolved_note', { id: b.id, r: b.reason })}</div>
            <div className="c4-row" style={{ gap: 6 }}>
              {b.engine === 'fuse' && b.value.metric && core.schemes[b.value.scheme] ? <Btn disabled={rules.viewer} onClick={() => { rules.save(addMetric(state, b.value.scheme, b.value.metric)); api.toast(t('ws.xlgrules.metric_added', { m: b.value.metric, s: b.value.scheme })); }} data-testid={'f138-addmetric-' + b.id}>{t('ws.xlgrules.add_metric')}</Btn> : null}
              <Btn disabled={!mine || !own(b.id)} title={own(b.id) ? t('ws.xlgrules.remove_binding_tip') : t('ws.xlgrules.inherited_binding')} onClick={() => rules.save(withStd(state, { ...std, bindings: (std.bindings || []).filter((x) => x.id !== b.id) }))} data-testid={'f138-dropbind-' + b.id}>{t('ws.xlgrules.remove_binding')}</Btn>
            </div>
          </Sec>))}
        <Sec title={t('ws.xlgrules.stamp_title')} testid="f138-stamp" right={run.ok && run.record ? <select value={cd} onChange={(e) => setCd(e.target.value)} aria-label={t('ws.xlgrules.cd')} data-testid="f138-stamp-cd">{(run.record.state.stamps || []).map((s) => <option key={s.cd} value={s.cd}>{s.cd}</option>)}</select> : null}>
          {stamp ? (<>
            <div className="c4-mono" style={{ fontSize: 12 }} data-testid="f138-stamp-text">{stamp.text}</div>
            <div style={muted}>{t('ws.xlgrules.stamp_meta', { o: stamp.options || '-', d: fmtDay(stamp.dataDate), r: stamp.runAt, c: stamp.core })}</div>
            <div style={muted}>{t('ws.xlgrules.stamp_note')}</div>
          </>) : <div className="c4-note" data-testid="f138-stamp-none">{t('ws.xlgrules.stamp_none', { r: run.reason || '-' })}</div>}
        </Sec>
      </div>
    </div>
  );
}

function Tests({ t, rules, std }: { t: TranslateFn; rules: RulesCtx; std: StdItem }) {
  const res = runTests(effectiveRules(rules.lib as never, std as never).rules, chainTests(rules.lib as never, std as never)) as unknown as { id: string; note: string; expected: unknown; got: unknown; error?: string; pass: boolean }[], pass = res.filter((x) => x.pass).length;
  return (
    <div style={{ display: 'grid', gap: 6, alignContent: 'start', overflow: 'auto' }} data-testid="f138-tests">
      <div data-testid="f138-tests-summary" style={{ fontSize: 12 }}>{t('ws.xlgrules.tests_summary', { p: pass, n: res.length })}</div>
      <Table testid="f138-test" cols={[['id', t('ws.xlgrules.id')], ['note', t('ws.xlgrules.input')], ['exp', t('ws.xlgrules.expected')], ['got', t('ws.xlgrules.got')], ['res', t('ws.xlgrules.result')]]}
        rows={res.map((x) => ({ id: x.id, note: x.note, exp: show(x.expected), got: x.error || show(x.got), res: x.pass ? t('ws.xlgrules.pass') : t('ws.xlgrules.fail') }))} />
      <div style={muted}>{t('ws.xlgrules.tests_note')}</div>
    </div>
  );
}

const TABS = ['rules', 'bindings', 'tests'] as const;
// props.cmd (ribbon Rules menu): 'rules' | 'bindings'; 'tests' too
const tabOf = (cmd?: string): string => (cmd && (TABS as readonly string[]).includes(cmd) ? cmd : 'rules');
export default function F138Window({ api, props }: F138WindowProps) {
  const cmd = props && props.cmd, t = api.t, rules = useRules(api as never);
  const [tab, setTab] = useState<string>(() => tabOf(cmd));
  useEffect(() => { if (cmd) setTab(tabOf(cmd)); }, [cmd]);
  const rows = rules.listed.rows as StdItem[], [k, setK] = useState<string>('pfcc-contract@1.2.0'), std = rows.find((s) => keyOf(s as never) === k) || rows[0];
  return (
    <div className="c4" data-testid="f138" data-help="F138">
      <div className="c4-head">
        <span className="c4-title">{t('ws.xlgrules.rules_title')}</span>
        <StdPick t={t} rows={rows as never} value={keyOf(std as never)} onChange={setK} testid="f138-std" />
        <span className="c4-grow" />
        <UserPick t={t} rules={rules} testid="f138-user" />
      </div>
      <Tabs tabs={TABS.map((v) => ({ v, label: t('ws.xlgrules.tab_' + v) }))} value={tab} onChange={setTab} />
      <div className="c4-body">
        {tab === 'rules' ? <Rules key={keyOf(std as never)} api={api} t={t} rules={rules} std={std} /> : tab === 'bindings' ? <Bindings api={api} t={t} rules={rules} std={std} /> : <Tests t={t} rules={rules} std={std} />}
      </div>
    </div>
  );
}
