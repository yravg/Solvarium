// F139 Apply a standard (XLG-197, 200..203; board 69). Apply in one step with a preview: 1 test vectors, 2 bindings, 3 preview (options, CDs and
// checks that change; nothing written), 4 Apply (saves the state before as "before <standard>", stamps every CD). Applied: the record kept on
// the project (api.setExt('F139'), undo snapshot), Unapply restores the saved state and History keeps both. Risk and LD under the standard
// (seeded Monte Carlo, LD at the P-level that counts, a draft cap left out and flagged). Run many: one standard over several sources.
import React from 'react';
import { Sec, Kpi, Btn, Chip } from './c04kit.jsx';
import { useRules, keyOf, labelOf, StdPick, Table, muted } from './F137kit.jsx';
import { effectiveRules } from '../../analysis/xlg/rulesStd.js';
import { fmtDay, unapply, riskRun, ldTotal } from '../../analysis/xlg/rulesApply.js';
import { previewApply, applyNow, runMany } from '../logic/xlgRules.js';
import { TARGETS, SOURCES, FACTS, SCOPE_KM, RUN_SOURCES } from '../../analysis/xlg/rulesDemo.js';
import { PFCC } from '../../analysis/xlg/contractDemo.js';

const now = () => new Date().toISOString().slice(0, 16).replace('T', ' ');
const show = (v) => (v == null ? '-' : typeof v === 'object' ? Object.entries(v).map(([k, x]) => k + ' ' + x).join(' · ') : String(v));
const RES = { pass: 'good', fail: 'bad', warn: 'warn' };

function detailOf(t, c) {
  const d = c.detail || {};
  if (d.hit) return d.hit.map((h) => `${h.key} ${fmtDay(h.date)}`).join(', ');
  if (d.differ) return t('ws.xlgrules.n_differ', { n: d.differ.length });
  if (d.short) return d.short.map((s) => t('ws.xlgrules.float_line', { k: s.key, f: fmtDay(s.forecast), r: fmtDay(s.required), d: s.float })).join('; ');
  if (d.met) return d.met.map((m) => t(m.early >= 0 ? 'ws.xlgrules.met_early' : 'ws.xlgrules.met_late', { k: m.key, a: fmtDay(m.actual), d: Math.abs(m.early) })).join('; ');
  if (d.value != null) return `${d.value} / ${d.limit}`;
  return '';
}

// props.cmd (ribbon Apply menu): 'apply' opens the preview, 'many' puts Run on many first, 'unapply' the applied record and History
export default function F139Window({ api, props }) {
  const cmd = props && props.cmd, t = api.t, rules = useRules(api), { lib, core } = rules;
  const contracts = rules.listed.rows.filter((s) => s.kind === 'contract');
  const [k, setK] = React.useState('pfcc-contract@1.2.0'), [tg, setTg] = React.useState('E'), [open, setOpen] = React.useState(() => cmd === 'apply' && !!api.project()), [msg, setMsg] = React.useState(null), [runs, setRuns] = React.useState(null);
  React.useEffect(() => { if (cmd) setOpen(cmd === 'apply' && !!api.project()); }, [cmd]); // eslint-disable-line react-hooks/exhaustive-deps
  const std = contracts.find((s) => keyOf(s) === k) || contracts[0], target = TARGETS[tg];
  const project = api.project(), ext = (project && api.ext('F139')) || { records: {} }, rec = ext.records[tg] || null;
  const ctx = { contract: PFCC, phases: target.phases, base: target.base, sources: SOURCES, facts: FACTS, core, km: SCOPE_KM };
  const pv = React.useMemo(() => { try { return { ok: true, ...previewApply(lib, std, ctx) }; } catch (e) { return { ok: false, error: e.message }; } }, [lib, std, tg, core]); // eslint-disable-line react-hooks/exhaustive-deps
  const write = (records, label) => { const r = api.setExt('F139', { records }, label); if (r && r.ok === false) { setMsg({ bad: true, text: r.error || t('ws.xlgrules.refused') }); return false; } return true; };
  const doApply = () => {
    const r = applyNow(lib, std, { ...ctx, current: rec ? rec.state : undefined }, now()); // the state on the project now: applied, restored or (first time) the book's
    if (!r.ok) { setMsg({ bad: true, text: t('ws.xlgrules.apply_stopped', { s: r.step, r: r.reason }) }); return; }
    if (write({ ...ext.records, [tg]: { ...r.record, history: [...((rec && rec.history) || []), ...r.record.history] } }, t('ws.xlgrules.applied_label', { s: labelOf(std), p: target.project }))) {
      setOpen(false); setMsg({ text: t('ws.xlgrules.applied_msg', { s: labelOf(std), p: target.project, v: target.version, n: r.record.state.stamps.length }) });
    }
  };
  const doUnapply = () => {
    const u = unapply(rec, now());
    if (write({ ...ext.records, [tg]: { unapplied: true, state: u.state, history: u.history } }, t('ws.xlgrules.unapplied_label', { p: target.project }))) setMsg({ text: t('ws.xlgrules.unapplied_msg', { v: target.version }) });
  };
  const tests = pv.ok ? pv.tests : [], tPass = tests.filter((x) => x.pass).length, b = pv.ok ? pv.bindings : null;
  const steps = pv.ok ? [
    { n: 1, label: t('ws.xlgrules.step_tests', { p: tPass, n: tests.length }), ok: tPass === tests.length },
    { n: 2, label: t('ws.xlgrules.step_bindings', { p: b.rows.length - b.unresolved, n: b.rows.length }), ok: b.ok },
    { n: 3, label: t('ws.xlgrules.step_preview'), ok: true }, { n: 4, label: t('ws.xlgrules.step_apply'), ok: tPass === tests.length && b.ok },
  ] : [];
  const applied = rec && rec.standard && !rec.unapplied ? rec : null;
  const effRules = pv.ok ? effectiveRules(lib, std).rules : [], rr = pv.ok ? pv.state.options['risk.run'] : null;
  const risk = React.useMemo(() => {
    if (!applied || !rr) return null;
    try {
      const open = applied.state.cds.filter((c) => c.forecast), spread = { min: -5, max: 15 };
      const rows = riskRun({ cds: open, dataDate: applied.state.dataDate, iterations: rr.iterations, seed: rr.seed, spread });
      const pk = 'p' + rr.p, lines = rows.map((r) => ({ key: r.key, days: Math.round((Date.parse(r[pk]) - Date.parse(open.find((c) => c.key === r.key).required)) / 864e5) }));
      return { rows, pk, ld: ldTotal({ lines, rate: effRules.find((x) => x.id === 'LD-01'), cap: effRules.find((x) => x.id === 'LD-02') }) };
    } catch (e) { return { error: e.message }; }
  }, [applied, rr]); // eslint-disable-line react-hooks/exhaustive-deps
  const money = (v) => (v == null ? '-' : 'USD ' + v.toLocaleString('en-GB'));
  const appliedEl = (<>
    {applied ? (
      <Sec title={t('ws.xlgrules.applied_on', { p: target.project })} testid="f139-applied">
        <div className="c4-kpis">
          <Kpi label={t('ws.xlgrules.standard')} value={applied.standard.name + ' ' + applied.standard.version} testid="f139-applied-std" />
          <Kpi label={t('ws.xlgrules.saved_before')} value={applied.saved.label} testid="f139-saved" />
          <Kpi label={t('ws.xlgrules.stamped')} value={applied.state.stamps.length} testid="f139-stamps" />
        </div>
        <Btn disabled={rules.viewer} onClick={doUnapply} title={t('ws.xlgrules.unapply_tip')} data-testid="f139-unapply">{t('ws.xlgrules.unapply', { v: target.version })}</Btn>
        {risk && !risk.error ? (<>
          <Table testid="f139-risk" caption={t('ws.xlgrules.risk_caption', { p: rr.p, n: rr.iterations.toLocaleString('en-GB'), s: rr.seed })} cols={[['key', t('ws.xlgrules.cd')], ['p50', 'P50'], ['p80', 'P80'], ['p90', 'P90'], ['meet', t('ws.xlgrules.meet')]]}
            rows={risk.rows.map((r) => ({ key: r.key, p50: fmtDay(r.p50), p80: fmtDay(r.p80), p90: fmtDay(r.p90), meet: Math.round(r.meet * 100) + ' %' }))} />
          <Table testid="f139-ld" caption={t('ws.xlgrules.ld_caption', { p: risk.pk.toUpperCase() })} cols={[['key', t('ws.xlgrules.cd')], ['days', t('ws.xlgrules.days_late')], ['amount', t('ws.xlgrules.amount')]]}
            rows={risk.ld.lines.map((l) => ({ key: l.key, days: l.days, amount: money(l.amount) }))} />
          <div className={'c4-note' + (risk.ld.flagged ? ' c4-bad' : '')} data-testid="f139-ld-total">{t('ws.xlgrules.ld_total', { v: money(risk.ld.total) })}{risk.ld.reason ? ' · ' + risk.ld.reason : ''}</div>
        </>) : risk && risk.error ? <div className="c4-note c4-bad" role="alert">{risk.error}</div> : null}
      </Sec>) : null}
    {rec && rec.history ? (
      <Sec title={t('ws.xlgrules.history')} testid="f139-history">
        <Table testid="f139-hist" cols={[['at', t('ws.xlgrules.at')], ['kind', t('ws.xlgrules.event')], ['what', t('ws.xlgrules.what')]]}
          rows={rec.history.map((h) => ({ at: h.at, kind: t('ws.xlgrules.h_' + h.kind), what: h.label || (h.standard ? h.standard.name + ' ' + h.standard.version : '') }))} />
      </Sec>) : null}
  </>);
  const manyEl = (
    <Sec title={t('ws.xlgrules.run_many', { s: labelOf(std) })} testid="f139-runmany" right={<Btn onClick={() => { const t0 = performance.now(); setRuns({ rows: runMany(lib, std, RUN_SOURCES, ctx), ms: Math.round(performance.now() - t0) }); }} data-testid="f139-run">{t('ws.xlgrules.run')}</Btn>}>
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
            {Object.entries(TARGETS).map(([id, x]) => <option key={id} value={id}>{x.project} · {x.version}</option>)}</select></label>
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
        {open && pv.ok ? (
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
