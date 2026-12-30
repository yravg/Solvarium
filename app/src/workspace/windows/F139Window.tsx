// F139 Apply a standard (XLG-197, 200..203; board 69). Apply in one step with a preview: 1 test vectors, 2 bindings, 3 preview (options, CDs and
// checks that change; nothing written), 4 Apply (saves the state before as "before <standard>", stamps every CD). Applied: the record kept on
// the project (api.setExt('F139'), undo snapshot), Unapply restores the saved state and History keeps both. Risk and LD under the standard
// (seeded Monte Carlo, LD at the P-level that counts, a draft cap left out and flagged). Run many: one standard over several sources.
import React, { useState, useEffect, useMemo } from 'react';
import { Sec, Kpi, Btn, Chip } from './c04kit.tsx';
import { useRules, keyOf, labelOf, StdPick, Table, muted } from './F137kit.tsx';
import { effectiveRules } from '../../analysis/xlg/rulesStd.ts';
import { fmtDay, unapply, riskRun, ldTotal } from '../../analysis/xlg/rulesApply.ts';
import { previewApply, applyNow, runMany } from '../logic/xlgRules.ts';
import { TARGETS, SOURCES, FACTS, SCOPE_KM, RUN_SOURCES } from '../../analysis/xlg/rulesDemo.ts';
import { PFCC } from '../../analysis/xlg/contractDemo.ts';

type TranslateFn = (k: string, v?: Record<string, unknown>) => string;

interface CheckDetail {
  hit?: { key: string; date: string }[];
  differ?: unknown[];
  short?: { key: string; forecast: string; required: string; float: number }[];
  met?: { key: string; actual: string; early: number }[];
  value?: unknown;
  limit?: unknown;
}

interface CheckItem {
  id: string;
  label: string;
  result: string;
  detail?: CheckDetail;
}

interface TargetDef {
  project: string;
  version: string;
  phases: unknown;
  base: unknown;
}

interface AppliedRecord {
  unapplied?: boolean;
  standard?: { name: string; version: string };
  saved?: { label: string };
  state: {
    dataDate: string;
    stamps: unknown[];
    cds: { key: string; forecast?: string; required: string }[];
    options: Record<string, unknown>;
  };
  history?: { at: string; kind: string; label?: string; standard?: { name: string; version: string } }[];
}

interface PreviewState {
  ok: boolean;
  error?: string;
  tests?: { pass: boolean }[];
  bindings?: { ok: boolean; unresolved: number; rows: { id: string; status: string }[] };
  state?: { options: Record<string, unknown> };
  diff?: {
    options: { key: string; now: unknown; after: unknown }[];
    moved: number;
    of: number;
    cds: { key: string; now: string; after: string; delta: number; term: { what: string; effective?: string; stated?: string } }[];
    fail: CheckItem[];
    pass: CheckItem[];
  };
}

interface RunManyRow {
  label: string;
  cds: number | null;
  fail: number | null;
  result: string;
  note?: string;
}

export interface F139Api {
  t: TranslateFn;
  project: () => unknown;
  ext: (id: string) => { records?: Record<string, AppliedRecord> } | null;
  setExt: (id: string, val: unknown, label: string) => { ok?: boolean; error?: string } | void;
  [k: string]: unknown;
}

export interface F139WindowProps {
  api: F139Api;
  props?: { cmd?: string };
}

const now = (): string => new Date().toISOString().slice(0, 16).replace('T', ' ');
const show = (v: unknown): string => (v == null ? '-' : typeof v === 'object' ? Object.entries(v as Record<string, unknown>).map(([k, x]) => k + ' ' + x).join(' · ') : String(v));
const RES: Record<string, string> = { pass: 'good', fail: 'bad', warn: 'warn' };
void RES;

function detailOf(t: TranslateFn, c: CheckItem): string {
  const d = c.detail || {};
  if (d.hit) return d.hit.map((h) => `${h.key} ${fmtDay(h.date)}`).join(', ');
  if (d.differ) return t('ws.xlgrules.n_differ', { n: d.differ.length });
  if (d.short) return d.short.map((s) => t('ws.xlgrules.float_line', { k: s.key, f: fmtDay(s.forecast), r: fmtDay(s.required), d: s.float })).join('; ');
  if (d.met) return d.met.map((m) => t(m.early >= 0 ? 'ws.xlgrules.met_early' : 'ws.xlgrules.met_late', { k: m.key, a: fmtDay(m.actual), d: Math.abs(m.early) })).join('; ');
  if (d.value != null) return `${d.value} / ${d.limit}`;
  return '';
}

// props.cmd (ribbon Apply menu): 'apply' opens the preview, 'many' puts Run on many first, 'unapply' the applied record and History
export default function F139Window({ api, props }: F139WindowProps) {
  const cmd = props && props.cmd, t = api.t, rules = useRules(api as never), { lib, core } = rules;
  const contracts = (rules.listed.rows as Array<{ id: string; name: string; version: string; kind?: string }>).filter((s) => s.kind === 'contract');
  const [k, setK] = useState<string>('pfcc-contract@1.2.0');
  const [tg, setTg] = useState<string>('E');
  const [open, setOpen] = useState<boolean>(() => cmd === 'apply' && !!api.project());
  const [msg, setMsg] = useState<{ bad?: boolean; text: string } | null>(null);
  const [runs, setRuns] = useState<{ rows: RunManyRow[]; ms: number } | null>(null);
  useEffect(() => { if (cmd) setOpen(cmd === 'apply' && !!api.project()); }, [cmd]); // eslint-disable-line react-hooks/exhaustive-deps
  const std = contracts.find((s) => keyOf(s) === k) || contracts[0];
  const targets = TARGETS as Record<string, TargetDef>;
  const target = targets[tg];
  const project = api.project(), ext = ((project && api.ext('F139')) || { records: {} }) as { records?: Record<string, AppliedRecord> }, rec = (ext.records && ext.records[tg]) || null;
  const ctx = { contract: PFCC, phases: target.phases, base: target.base, sources: SOURCES, facts: FACTS, core, km: SCOPE_KM };
  const pv = useMemo<PreviewState>(() => { try { return { ok: true, ...previewApply(lib, std, ctx) } as unknown as PreviewState; } catch (e) { return { ok: false, error: (e as Error).message }; } }, [lib, std, tg, core]); // eslint-disable-line react-hooks/exhaustive-deps
  const write = (records: Record<string, AppliedRecord>, label: string): boolean => { const r = api.setExt('F139', { records }, label); if (r && r.ok === false) { setMsg({ bad: true, text: r.error || t('ws.xlgrules.refused') }); return false; } return true; };
  const doApply = () => {
    const r = applyNow(lib as never, std as never, { ...ctx, current: rec ? rec.state : undefined } as never, now()); // the state on the project now: applied, restored or (first time) the book's
    if (!r.ok) { setMsg({ bad: true, text: t('ws.xlgrules.apply_stopped', { s: r.step, r: r.reason }) }); return; }
    if (write({ ...(ext.records || {}), [tg]: { ...r.record, history: [...((rec && rec.history) || []), ...r.record.history] } as unknown as AppliedRecord }, t('ws.xlgrules.applied_label', { s: labelOf(std), p: target.project }))) {
      setOpen(false); setMsg({ text: t('ws.xlgrules.applied_msg', { s: labelOf(std), p: target.project, v: target.version, n: (r.record.state.stamps || []).length }) });
    }
  };
  const doUnapply = () => {
    const u = unapply(rec as never, now());
    if (write({ ...(ext.records || {}), [tg]: { unapplied: true, state: u.state, history: u.history } as unknown as AppliedRecord }, t('ws.xlgrules.unapplied_label', { p: target.project }))) setMsg({ text: t('ws.xlgrules.unapplied_msg', { v: target.version }) });
  };
  const tests = pv.ok && pv.tests ? pv.tests : [], tPass = tests.filter((x) => x.pass).length, b = pv.ok ? pv.bindings || null : null;
  const steps = pv.ok && b ? [
    { n: 1, label: t('ws.xlgrules.step_tests', { p: tPass, n: tests.length }), ok: tPass === tests.length },
    { n: 2, label: t('ws.xlgrules.step_bindings', { p: b.rows.length - b.unresolved, n: b.rows.length }), ok: b.ok },
    { n: 3, label: t('ws.xlgrules.step_preview'), ok: true }, { n: 4, label: t('ws.xlgrules.step_apply'), ok: tPass === tests.length && b.ok },
  ] : [];
  const applied = rec && rec.standard && !rec.unapplied ? rec : null;
  const effRules = pv.ok ? effectiveRules(lib as never, std as never).rules : [];
  const rr = pv.ok && pv.state ? (pv.state.options['risk.run'] as { p: number; iterations: number; seed: number } | undefined) || null : null;
  const risk = useMemo<{ rows?: Record<string, unknown>[]; pk?: string; ld?: { lines: { key: string; days: number; amount: number | null }[]; total: number | null; flagged?: boolean; reason?: string }; error?: string } | null>(() => {
    if (!applied || !rr) return null;
    try {
      const openCds = (applied.state.cds as Array<{ key: string; forecast?: string; required: string }>).filter((c): c is { key: string; forecast: string; required: string } => Boolean(c.forecast)), spread = { min: -5, max: 15 };
      const rows = riskRun({ cds: openCds, dataDate: applied.state.dataDate, iterations: rr.iterations, seed: rr.seed, spread }) as unknown as Record<string, unknown>[];
      const pk = 'p' + rr.p, lines = rows.map((r) => ({ key: String(r.key), days: Math.round((Date.parse(String(r[pk])) - Date.parse(openCds.find((c) => c.key === r.key)!.required)) / 864e5) }));
      return { rows, pk, ld: ldTotal({ lines, rate: effRules.find((x) => x.id === 'LD-01')!, cap: effRules.find((x) => x.id === 'LD-02') }) };
    } catch (e) { return { error: (e as Error).message }; }
  }, [applied, rr]); // eslint-disable-line react-hooks/exhaustive-deps
  const money = (v: number | null | undefined): string => (v == null ? '-' : 'USD ' + v.toLocaleString('en-GB'));
  const appliedEl = (<>
    {applied && applied.standard && applied.saved ? (
      <Sec title={t('ws.xlgrules.applied_on', { p: target.project })} testid="f139-applied">
        <div className="c4-kpis">
          <Kpi label={t('ws.xlgrules.standard')} value={applied.standard.name + ' ' + applied.standard.version} testid="f139-applied-std" />
          <Kpi label={t('ws.xlgrules.saved_before')} value={applied.saved.label} testid="f139-saved" />
          <Kpi label={t('ws.xlgrules.stamped')} value={applied.state.stamps.length} testid="f139-stamps" />
        </div>
        <Btn disabled={rules.viewer} onClick={doUnapply} title={t('ws.xlgrules.unapply_tip')} data-testid="f139-unapply">{t('ws.xlgrules.unapply', { v: target.version })}</Btn>
        {risk && !risk.error && risk.rows && risk.ld && risk.pk && rr ? (<>
          <Table testid="f139-risk" caption={t('ws.xlgrules.risk_caption', { p: rr.p, n: rr.iterations.toLocaleString('en-GB'), s: rr.seed })} cols={[['key', t('ws.xlgrules.cd')], ['p50', 'P50'], ['p80', 'P80'], ['p90', 'P90'], ['meet', t('ws.xlgrules.meet')]]}
            rows={risk.rows.map((r) => ({ key: r.key, p50: fmtDay(r.p50 as string | null | undefined), p80: fmtDay(r.p80 as string | null | undefined), p90: fmtDay(r.p90 as string | null | undefined), meet: Math.round(Number(r.meet) * 100) + ' %' }))} />
          <Table testid="f139-ld" caption={t('ws.xlgrules.ld_caption', { p: risk.pk.toUpperCase() })} cols={[['key', t('ws.xlgrules.cd')], ['days', t('ws.xlgrules.days_late')], ['amount', t('ws.xlgrules.amount')]]}
            rows={risk.ld.lines.map((l) => ({ key: l.key, days: l.days, amount: money(l.amount) }))} />
          <div className={'c4-note' + (risk.ld.flagged ? ' c4-bad' : '')} data-testid="f139-ld-total">{t('ws.xlgrules.ld_total', { v: money(risk.ld.total) })}{risk.ld.reason ? ' · ' + risk.ld.reason : ''}</div>
        </>) : risk && risk.error ? <div className="c4-note c4-bad" role="alert">{risk.error}</div> : null}
      </Sec>) : null}
    {rec && rec.history ? (
      <Sec title={t('ws.xlgrules.history')} testid="f139-history">
        <Table testid="f139-hist" cols={[['at', t('ws.xlgrules.at')], ['kind', t('ws.xlgrules.event')], ['what', t('ws.xlgrules.what')]]}
          rows={(rec.history as Array<{ at: string; kind: string; label?: string; standard?: { name: string; version: string } }>).map((h) => ({ at: h.at, kind: t('ws.xlgrules.h_' + h.kind), what: h.label || (h.standard ? h.standard.name + ' ' + h.standard.version : '') }))} />
      </Sec>) : null}
  </>);
  const manyEl = (
    <Sec title={t('ws.xlgrules.run_many', { s: labelOf(std) })} testid="f139-runmany" right={<Btn onClick={() => { const t0 = performance.now(); setRuns({ rows: runMany(lib, std, RUN_SOURCES, ctx) as RunManyRow[], ms: Math.round(performance.now() - t0) }); }} data-testid="f139-run">{t('ws.xlgrules.run')}</Btn>}>
      {runs ? (<>
        <Table testid="f139-run-rows" cols={[['label', t('ws.xlgrules.source')], ['cds', t('ws.xlgrules.cds')], ['fail', t('ws.xlgrules.fail')], ['result', t('ws.xlgrules.result')], ['note', t('ws.xlgrules.note')]]}
          rows={runs.rows.map((r) => ({ ...r, cds: r.cds == null ? '-' : r.cds, fail: r.fail == null ? '-' : r.fail, result: t('ws.xlgrules.r_' + r.result) }))} />
        <div style={muted} data-testid="f139-run-total">{t('ws.xlgrules.run_total', { ok: runs.rows.filter((r) => r.result === 'ok').length, e: runs.rows.filter((r) => r.result !== 'ok').length, ms: runs.ms })}</div>
      </>) : <div style={muted}>{t('ws.xlgrules.run_note', { n: RUN_SOURCES.length })}</div>}
    </Sec>
  );
  return (
    <div className="c4" data-testid="f139" data-help="F139">
      <div className="c4-head">
        <span className="c4-title">{t('ws.xlgrules.apply_title')}</span>
        <StdPick t={t} rows={contracts} value={keyOf(std)} onChange={(v) => { setK(v); setOpen(false); }} testid="f139-std" />
        <label className="c4-field">{t('ws.xlgrules.target')}
          <select value={tg} onChange={(e) => { setTg(e.target.value); setOpen(false); setMsg(null); }} data-testid="f139-target">
            {Object.entries(targets).map(([id, x]) => <option key={id} value={id}>{x.project} · {x.version}</option>)}</select></label>
        <span className="c4-grow" />
        <Btn kind="primary" disabled={!project || !pv.ok} onClick={() => { setOpen(true); setMsg(null); }} title={t('ws.xlgrules.apply_tip')} data-testid="f139-open">{t('ws.xlgrules.apply_btn')}</Btn>
      </div>
      <div className="c4-body" style={{ display: 'grid', gap: 8, alignContent: 'start', overflow: 'auto' }}>
        {!project ? <div className="c4-note" data-testid="f139-no-project">{t('ws.xlgrules.no_project')}</div> : null}
        {!pv.ok ? <div className="c4-note c4-bad" role="alert" data-testid="f139-error">{pv.error}</div> : null}
        {msg ? <div className={'c4-note' + (msg.bad ? ' c4-bad' : '')} role={msg.bad ? 'alert' : 'status'} data-testid="f139-msg">{msg.text}</div> : null}
        {cmd === 'many' ? manyEl : null}
        {cmd === 'unapply' ? appliedEl : null}
        {cmd === 'unapply' && !applied ? <div className="c4-note" role="status" data-testid="f139-nothing-applied">{t('ws.xlgrules.nothing_applied', { p: target.project })}</div> : null}
        {open && pv.ok && pv.state && pv.diff && b ? (
          <Sec title={t('ws.xlgrules.dialog_title', { s: labelOf(std), p: target.project, v: target.version, d: pv.state.options['register.driver'] || '-' })} testid="f139-dialog">
            <ol className="c4-row" style={{ gap: 10, listStyle: 'none', padding: 0, margin: 0, flexWrap: 'wrap' }} data-testid="f139-steps">
              {steps.map((s) => <li key={s.n} data-testid={'f139-step-' + s.n}><Chip kind={s.ok ? 'good' : 'bad'}>{s.n}</Chip> {s.label}</li>)}
            </ol>
            {!b.ok ? <div className="c4-note c4-bad" role="alert" data-testid="f139-blocked">{t('ws.xlgrules.blocked', { ids: b.rows.filter((x) => x.status === 'unresolved').map((x) => x.id).join(', ') })}</div> : null}
            <Table testid="f139-options" caption={t('ws.xlgrules.options_changed', { n: pv.diff.options.length })} cols={[['key', t('ws.xlgrules.setting')], ['now', t('ws.xlgrules.now')], ['after', t('ws.xlgrules.after')]]}
              rows={pv.diff.options.map((o) => ({ key: o.key, now: show(o.now), after: show(o.after) }))} empty={t('ws.xlgrules.none')} />
            <Table testid="f139-cds" caption={t('ws.xlgrules.cds_moved', { n: pv.diff.moved, of: pv.diff.of })} cols={[['key', t('ws.xlgrules.cd')], ['now', t('ws.xlgrules.now')], ['after', t('ws.xlgrules.after')], ['delta', t('ws.xlgrules.delta')], ['term', t('ws.xlgrules.term')]]}
              rows={pv.diff.cds.map((c) => ({ key: c.key, now: fmtDay(c.now), after: fmtDay(c.after), delta: (c.delta > 0 ? '+' : '') + c.delta + ' d', term: c.term.what === 'chain' ? t('ws.xlgrules.term_chain', { e: fmtDay(c.term.effective), s: fmtDay(c.term.stated) }) : t('ws.xlgrules.term_adj') }))} empty={t('ws.xlgrules.none')} />
            <Table testid="f139-checks" caption={t('ws.xlgrules.checks_moved', { f: pv.diff.fail.length, p: pv.diff.pass.length })} cols={[['id', t('ws.xlgrules.check')], ['label', t('ws.xlgrules.rule')], ['res', t('ws.xlgrules.result')], ['detail', t('ws.xlgrules.detail')]]}
              rows={[...pv.diff.fail, ...pv.diff.pass].map((c) => ({ id: c.id, label: c.label, res: t('ws.xlgrules.res_' + c.result.replace('/', '')), detail: detailOf(t, c) }))} empty={t('ws.xlgrules.none')} />
            <div style={muted}>{t('ws.xlgrules.apply_saves', { v: target.version, s: labelOf(std) })}</div>
            <div className="c4-row" style={{ gap: 6 }}>
              <Btn onClick={() => setOpen(false)} data-testid="f139-cancel">{t('ws.xlgrules.cancel')}</Btn>
              <Btn kind="primary" disabled={!steps[3].ok || rules.viewer} onClick={doApply} data-testid="f139-apply">{t('ws.xlgrules.apply_btn')}</Btn>
            </div>
          </Sec>) : null}
        {cmd === 'unapply' ? null : appliedEl}
        {cmd === 'many' ? null : manyEl}
      </div>
    </div>
  );
}
