// @ts-nocheck
import React, { useMemo, useState } from 'react';
import './quality.css';
import { QUALITY } from '../../../analysis/quality/demo.ts';
import { scheduleOf, dayFmt, minuteCriticalPathTest } from '../../../analysis/quality/schedule.ts';
import { analysisDates } from '../../../analysis/parity/api.ts';
import { runGuards, logicIntegrityMd } from '../../../analysis/quality/integrity.ts';
import { runDcma14, constraintMap, drillRows, longLags, sortDrill, dcmaReportHtml, dcmaMarkdown, dcmaReportCsv, drillCsv, DEFAULT_THRESHOLDS, THRESHOLD_ROWS, THRESHOLD_SET, GAO_GUIDE, gaoRef, gaoTip, parseThreshold, loadAssurance, saveAssurance } from '../../../analysis/quality/dcma14.ts';
import { writeXlsx, download, XLSX_MIME } from '../../../analysis/quality/xlsx.ts';
import { tr } from '../../../i18n/index.js';
import { Input, Select, StatusPill, Tabs } from '../../../design/ui';
import { headerScore } from '../../../analysis/quality/scorecard.ts';
import { activeScheme } from '../../../analysis/quality/schemeStore.ts';
import { healthInput } from '../../../agent/dcma.js';
import { PRESETS, presetScheme } from '../../../analysis/quality/metrics.js';
import { coverage } from '../../../analysis/risk/uncertainty.ts';
import { riskState } from '../risk/common.tsx';
import { sourceKey } from '../../../analysis/quality/cleanse.ts';
import FloatDiagnostics from './FloatDiagnostics.tsx';
import { keyActivate } from '../../../util/keyActivate.ts';
import { fileStem } from '../../../util/fileStem.ts';

const DRILL_PAGE = 25; // drill-down rows shown before "Show all N"

// Assurance · Quality (Quality.dc.html, F05–F07): logic integrity guards, DCMA 14-point with drill-down,
// per-project thresholds and the P6 constraint mapping. Riverside demo = artboard values; a real project is computed.
const COLS = '22px minmax(0, 1fr) 54px 54px 58px 78px 168px 58px 48px';
const DCOLS = '50px minmax(0, 1fr) 84px 130px 84px 84px 96px 60px';
const DRILL_HEADS = [['id', null], ['name', 'quality.name'], ['wbs', null], ['cal', 'quality.calendar'], ['ef', null], ['lf', null]];
const ROW_OF = { logicPct: 1, lagsPct: 3, fsPct: 4, floatWd: 6, floatPct: 6, durWd: 8, durPct: 8, hardPct: 5, missedPct: 11, cpli: 13, bei: 14 };
const TONE = { ok: 'var(--ok-ink)', warn: 'var(--warn-ink)', bad: 'var(--bad-ink)' };

export function assureDemoBand(ctx) {
  if (!ctx.isDemo) return null;
  return (
    <div data-testid="assure-demo-band" className="anq-band warn anq-row" style={{ gridColumn: '1 / -1' }}>
      <span>{tr('quality.demo_not_open')}</span>
      <div style={{ flexGrow: 1 }} />
      <button className="btn sm" type="button" onClick={() => ctx.go && ctx.go('projects')}>{tr('quality.sc_open_projects')}</button>
    </div>
  );
}

export function assureReadError(ctx, testid) {
  const v = ctx.v || {};
  if (!v.importError) return null;
  if (ctx.project && ctx.project.activities && ctx.project.activities.length) return null;
  const importAnother = () => { const r = v.smFileRef && v.smFileRef.current; if (r) r.click(); else if (ctx.go) ctx.go('projects'); };
  return (
    <div className="anq"><div className="panel" role="alert" data-testid={testid} style={{ padding: 14, fontSize: 12, color: 'var(--muted)', display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'flex-start' }}>
      <b style={{ color: 'var(--bad-ink)', fontSize: 13 }}>{tr('quality.sc_read_error')}</b>
      <span>{v.importError}</span>
      <div style={{ display: 'flex', gap: 6 }}>
        <button className="btn primary sm" type="button" onClick={importAnother}>{tr('quality.sc_import_another')}</button>
        <button className="btn ghost sm" type="button" onClick={() => ctx.go && ctx.go('projects')}>{tr('quality.sc_open_projects')}</button>
      </div>
    </div></div>
  );
}
const VALUE_HEAD = { float: 'TF · own cal', neg: 'TF · own cal', dur: 'Remaining', hard: 'Constraint', logic: 'Missing', lags: 'Link', leads: 'Link', fs: 'Link' };

export function thresholdsOf(project) {
  return (project && project.assurance && project.assurance.thresholds) || {};
}

export function qualityModel(ctx, saved) {
  if (ctx.isDemo) return { ...QUALITY, demo: true };
  const p = ctx.project;
  const g = runGuards(p);
  const first = (xs, f) => (xs.length ? f(xs[0]) : null);
  const oe = g.openEnds;
  const guards = {
    blocked: g.blocked,
    cards: [
      { lbl: tr('quality.loops'), n: g.loops.length, note: first(g.loops, l => l.join(' → ')) || tr('quality.no_circular_logic'), tone: g.loops.length ? 'bad' : 'ok', id: first(g.loops, l => l[0]), ids: [...new Set(g.loops.flat())] },
      { lbl: tr('quality.reverse_logic'), n: g.reverse.length, note: first(g.reverse, r => r.note) || 'none', tone: g.reverse.length ? 'warn' : 'ok', id: first(g.reverse, r => r.to), ids: g.reverse.flatMap(r => [r.from, r.to]) },
      { lbl: tr('quality.redundant_links'), n: g.redundant.length, note: first(g.redundant, r => r.note) || 'none', tone: g.redundant.length ? 'warn' : 'ok', id: first(g.redundant, r => r.to), ids: g.redundant.flatMap(r => [r.from, r.to]) },
      { lbl: tr('quality.out_of_sequence'), n: g.oos.length, note: first(g.oos, r => r.note) || 'none', tone: g.oos.length ? 'warn' : 'ok', id: first(g.oos, r => r.to), ids: g.oos.flatMap(r => [r.from, r.to]) },
      { lbl: tr('quality.open_ends'), n: oe.n, note: `start ${[oe.start, ...oe.noPred].filter(Boolean).slice(0, 2).join(', ') || '—'} · finish ${[...oe.noSucc, oe.finish].filter(Boolean).slice(-2).join(', ') || '—'}`, tone: oe.n ? 'warn' : '', id: oe.noPred[0] || oe.noSucc[0], ids: [...oe.noPred, ...oe.noSucc] },
    ],
  };
  const m = ctx.meta;
  const history = [];
  if (g.blocked) history.push({ rev: m.rev, bold: 'Not scored: circular logic', rest: tr('quality.fix_the_loop_and_re_import', { v0: g.blocked.ids.concat(g.blocked.ids[0]).join(' → ') }), hint: true });
  if (ctx.parity && ctx.parity.state === 'failed') history.push({ rev: ctx.parity.rev, bold: `Parity failed · ${ctx.parity.mismatches} mismatches`, rest: ' · every score keeps the stamp' });
  const base = { guards, history, title: tr('quality.dcma_14_point', { rev: m.rev }), thresholds: saved, thrNote: [tr('quality.saved_with_this_project_s_version_other')] };
  if (g.blocked) return { ...base, rows: [], counts: null, denomNote: '', cmap: [], cmapCap: '', cmapNote: '' };
  const vc = ctx.healthCpm || ctx.p6Cpm || ctx.cpm, s = scheduleOf(p, vc); // the dates and floats of the Validation tab (P6 or Spider profile)
  const res = runDcma14(s, saved, { cpt: minuteCriticalPathTest(analysisDates(ctx)) });
  const cm = constraintMap(s);
  const hardN = cm.filter(c => c.cls === 'hard').reduce((a, c) => a + c.n, 0);
  const softN = cm.filter(c => c.cls === 'soft').reduce((a, c) => a + c.n, 0);
  const d = v => dayFmt(ctx.startDate, v);
  const rows = res.rows.map(r => {
    const dr = r.result === 'n/c' || !(r.ids.length || (r.links && r.links.length)) ? null : drillRows(s, r);
    return { ...r, sheet: String(r.no).padStart(2, '0') + ' ' + r.name.split(' · ')[0], valueHead: VALUE_HEAD[r.key] || tr('quality.value'),
      drill: dr && dr.map(x => ({ ...x, efN: x.ef, lfN: x.lf, ef: d(x.ef), lf: d(x.lf) })) };
  });
  const over = Object.keys(saved).filter(k => saved[k] !== DEFAULT_THRESHOLDS[k]);
  let thrNote = [tr('quality.saved_with_this_project_s_version_other')];
  const k0 = over.find(k => ROW_OF[k]);
  if (k0) {
    const def = runDcma14(s).rows.find(r => r.no === ROW_OF[k0]);
    thrNote = [`Saved with this project's version. Other projects keep the defaults. On the default (${def.thr}), #${def.no} would `, def.result];
  }
  const hardRow = res.rows.find(r => r.key === 'hard');
  // PRD US-DG01: excessive lags (longer than the lagWd threshold, default 5 wd) beside the other logic findings.
  const ll = longLags(s, { ...DEFAULT_THRESHOLDS, ...saved }.lagWd);
  guards.cards.push({ lbl: tr('quality.long_lags'), key: 'long-lags', n: ll.n, note: tr('quality.long_lags_note', { wd: ll.wd, n: ll.n }), tone: ll.n ? 'warn' : 'ok', id: ll.ids[0], ids: ll.ids });
  return {
    ...base, rows, counts: res.counts, denomNote: res.denomNote, thrNote,
    // a P6 file: name this table's definition next to Acumen Fuse's DCMA 14 Point (Assurance › Fuse)
    defNote: ctx.source && ctx.source.xer ? tr('ws.fuse.dcma14_def', { set: res.set.text, floats: tr(!vc || !vc.minuteView ? 'ws.fuse.def_fl_day' : vc.p6Stored ? 'ws.fuse.def_fl_stored' : 'ws.fuse.def_fl_minute') }) : null,
    cmap: cm.map(c => ({ label: c.label + (c.n ? ' · ' + c.ids.slice(0, 3).join(', ') + (c.n > 3 ? ' …' : '') : ''), cls: c.cls, n: c.n })),
    cmapCap: `both slots checked · ${hardN} hard`,
    cmapNote: tr('quality.only_hard_constraints_count_in_5_of', { num: hardRow.num, den: hardRow.den, v2: softN ? ` ${softN} soft constraint${softN === 1 ? '' : 's'} (On or After, As Late As Possible) not counted.` : '' }),
    xlsx: res.rows.map(r => ({ name: String(r.no).padStart(2, '0') + ' ' + r.key, rows: [['ID', tr('quality.name'), 'WBS', tr('quality.calendar'), 'ES', 'EF', 'LF', VALUE_HEAD[r.key] || tr('quality.value')], ...(r.result === 'n/c' ? [] : drillRows(s, r)).map(x => [x.id, x.name, x.wbs, x.cal, d(x.es), d(x.ef), d(x.lf), x.value])] })),
    report: res,
  };
}

const focus = (ctx, ids, label) => { const list = [].concat(ids || []).filter(Boolean); if (list.length && ctx.showInGantt) ctx.showInGantt(list, label || list.join(', ')); };

// Export menu state (T-25-03, T-25-10): 'disabled' when nothing was scored, 'stale' when the schedule changed
// since the last run (fingerprint of logic, durations, progress and constraints), else 'ready'.
export const exportState = (model, curFp) => (!model.counts ? 'disabled' : model.fp && curFp !== model.fp ? 'stale' : 'ready');

// T-46-10: uncertainty coverage for the DCMA report (Risk > Inputs ranges of the open version), null without a schedule.
const uncertaintyOf = ctx => { if (!ctx.project) return null; try { return coverage(ctx.project, riskState(ctx).inputs, ctx.cpm && ctx.cpm.critical, ctx.cpm && ctx.cpm.ES); } catch { return null; } };

export default function Quality({ ctx }: Record<string, any>) {
  const api = ctx.store && ctx.store.api, openRow = ctx.store && (ctx.store.rows || []).find(r => r.id === ctx.store.openId);
  const sess = api && api.session ? api.session() : null, cid = !ctx.isDemo && sess && openRow && sess.project_id === openRow.id ? sess.cutoff_id : null;
  const rec = cid ? loadAssurance(api, cid) : null; // version schema wins over the in-memory project
  const saved = rec ? rec.thresholds : thresholdsOf(ctx.project);
  const persist = next => { if (!cid) return; try { saveAssurance(api, cid, next); } catch (e) { ctx.toast(e.message); } };
  const [runN, setRunN] = useState(0);
  const model = useMemo(() => ({ ...qualityModel(ctx, saved), fp: ctx.isDemo || !ctx.project ? null : sourceKey(ctx.project, ctx.meta.rev) }), [ctx.isDemo, ctx.project, ctx.cpm, ctx.p6Cpm, JSON.stringify(saved), runN, ctx.parity && ctx.parity.state]);
  const eff = { ...DEFAULT_THRESHOLDS, ...model.thresholds };
  const [open, setOpen] = useState(((ctx.an && ctx.an.quality) || {}).openRow ?? (model.demo ? model.open : null));
  const [draft, setDraft] = useState(null);
  const [allOf, setAllOf] = useState(null); // DCMA row number whose drill-down shows every item
  const [rail, setRail] = useState('thresholds'); // both rail tabs stay mounted
  const [dsort, setDsort] = useState({ no: null, key: null, dir: 1 }); // drill-down sort: check number, column, 1 asc / -1 desc
  const drillOf = r => (dsort.no === r.no && dsort.key ? sortDrill(r.drill, dsort.key, dsort.dir) : r.drill);
  const sortBy = (r, key) => setDsort(p => (p.no === r.no && p.key === key ? { no: r.no, key, dir: -p.dir } : { no: r.no, key, dir: 1 }));
  const val = k => (draft && draft[k] != null ? draft[k] : THRESHOLD_ROWS.find(t => t.key === k).fmt(eff[k]));
  const nOver = Object.keys(model.thresholds).filter(k => model.thresholds[k] !== DEFAULT_THRESHOLDS[k]).length;

  const save = () => {
    if (model.demo) return ctx.toast(tr('quality.demo_project_thresholds_save_on_your'));
    const next = { ...saved };
    for (const t of THRESHOLD_ROWS) {
      if (!draft || draft[t.key] == null) continue;
      const v = parseThreshold(draft[t.key]);
      if (v == null || v < 0) return ctx.toast(tr('quality.not_a_number', { label: t.label }));
      if (v === DEFAULT_THRESHOLDS[t.key]) delete next[t.key]; else next[t.key] = v;
    }
    ctx.project.assurance = { ...(ctx.project.assurance || {}), thresholds: next };
    persist(next);
    ctx.setAn('quality', { thresholds: next });
    setDraft(null);
    ctx.toast(tr('quality.thresholds_saved_with_this_project'));
  };
  const reset = () => {
    setDraft(null);
    if (model.demo) return ctx.toast(tr('quality.demo_project_thresholds_save_on_your'));
    if (ctx.project.assurance) ctx.project.assurance = { ...ctx.project.assurance, thresholds: {} };
    persist({});
    ctx.setAn('quality', { thresholds: {} });
    ctx.toast(tr('quality.thresholds_reset_to_default'));
  };
  const excel = () => {
    const sheets = model.xlsx || model.rows.map(r => ({ name: String(r.no).padStart(2, '0') + ' ' + r.name.split(' · ')[0], rows: [['ID', tr('quality.name'), tr('quality.calendar'), 'EF', 'LF', tr('quality.value')], ...(r.drill || []).map(x => [x.id, x.name, x.cal, x.ef, x.lf, x.value])] }));
    download('dcma-14-' + fileStem(ctx.meta.name) + '.xlsx', writeXlsx(sheets), XLSX_MIME);
  };
  const printable = () => {
    const html = dcmaReportHtml(reportMeta(), model.report || { rows: model.rows, counts: model.counts, thresholds: model.thresholds });
    const w = typeof window !== 'undefined' && window.open('', '_blank');
    if (w) { w.document.write(html); w.document.close(); w.focus(); w.print(); } else download('dcma-14.html', html, 'text/html');
  };
  const slug = fileStem(ctx.meta.name);
  const reportMeta = () => { const h = model.demo ? { score: ctx.demo.quality.score } : (({ cpm, scheme }) => headerScore(ctx.project, cpm, scheme))(healthInput(ctx, activeScheme(ctx))); return { ...ctx.meta, score: h ? h.score : null, uncertainty: uncertaintyOf(ctx) }; };
  const reportCsv = () => download('dcma-14-report-' + slug + '.csv', dcmaReportCsv(reportMeta(), model.report || { rows: model.rows, counts: model.counts, thresholds: model.thresholds }), 'text/csv');
  const issueReport = () => {
    const res = model.report || { rows: model.rows, counts: model.counts };
    download('dcma-14-issues-' + slug + '.md', dcmaMarkdown(reportMeta(), res, undefined, model.demo ? '' : logicIntegrityMd(runGuards(ctx.project))), 'text/markdown');
    if (ctx.pushUpdate) ctx.pushUpdate('export', tr('quality.issue_report_feed', { name: ctx.meta.name }), res.counts ? res.counts.fail + ' fail · ' + res.counts.warn + ' warn · ' + res.counts.pass + ' pass' : '');
  };
  const drillCsvOf = r => download('dcma-' + String(r.no).padStart(2, '0') + '-' + r.key + '-' + slug + '.csv', drillCsv(drillOf(r)), 'text/csv');
  // Scheme selector: DCMA 14-point runs in this table; any other preset becomes the active metric set and opens Metrics.
  const pickScheme = key => { if (key === 'DCMA14') return; ctx.setAn('quality', { scheme: presetScheme(key) }); ctx.go('assurance', 'metrics'); };
  const rerun = () => { setRunN(n => n + 1); ctx.toast(model.demo ? tr('quality.re_run_demo_values') : tr('quality.re_run_guards_and_14_checks_recomputed')); };

  const g = model.guards;
  const c = model.counts;
  const xs = exportState(model, model.fp && sourceKey(ctx.project, ctx.meta.rev)), xoff = xs !== 'ready';
  const readErr = assureReadError(ctx, 'quality-read-error');
  if (readErr) return readErr;
  return (
    <div className="anq" data-testid="quality-screen">
      {assureDemoBand(ctx)}
      <div className="anq-cards" style={{ '--n': g.cards.length + 1 }}>
        {g.cards.map(k => {
          const cls = 'card' + (k.id && k.n ? ' click' : '') + (k.tone === 'bad' ? ' bad' : '');
          const body = <><span className="cap">{k.lbl}</span><b style={{ fontSize: 16, lineHeight: '22px', color: TONE[k.tone] }}>{k.n}</b><span className="cap anq-1l">{k.note}</span></>;
          if (!k.n) return <div key={k.lbl} data-testid={k.key ? 'guard-' + k.key : undefined} className={cls}>{body}</div>;
          return <button key={k.lbl} type="button" data-testid={k.key ? 'guard-' + k.key : undefined} className={cls} title={k.id ? tr('quality.select_in_the_gantt', { id: k.id }) : undefined} onClick={() => focus(ctx, k.ids || k.id, k.lbl)}>{body}</button>;
        })}
        <div className="card" style={{ gridColumn: 'span 2' }}>
          <span className="cap">{tr('quality.logic_integrity_guards')} · {tr('quality.run_before_every_metric_diff_and')}</span>
          {g.blocked ? <span><StatusPill tone="bad">{tr('quality.circular_logic_scoring_blocked')}</StatusPill></span> : <span><StatusPill tone="ok">{tr('quality.no_loops_scoring_allowed')}</StatusPill></span>}
        </div>
      </div>
      <div className="anq-row anq-hist" data-testid="quality-history">
        {model.history.length ? model.history.map((h, i) => (
          <span key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            {h.rev ? <><span className="res fail">{h.rev}</span><span><b style={{ color: 'var(--bad-ink)' }}>{h.bold}</b>{h.rest}</span></> : null}
            {h.hint && !h.rev ? <span className="cap">{tr('quality.click_a_finding_to_select_it_in_the')}</span> : null}
          </span>
        )) : <span className="cap">{tr('quality.click_a_finding_to_select_it_in_the')}</span>}
      </div>
      <div className="anq-split">
      <div className="anq-main">
        <div className="panel" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden', flexGrow: 1, minHeight: 0 }}>
          <div className="ph"><span className="lbl">{model.title}</span>
            {c ? <span className="cap"><span style={{ color: 'var(--ok-ink)' }}>{tr('quality.pass_2', { pass: c.pass })}</span> · <span style={{ color: 'var(--warn-ink)' }}>{tr('quality.warn_2', { warn: c.warn })}</span> · <span style={{ color: 'var(--bad-ink)' }}>{tr('quality.fail_2', { fail: c.fail })}</span>{c['n/c'] ? <>{' '}{tr('quality.not_computable_3', { v0: c['n/c'] })}</> : null}</span> : <span className="cap" style={{ color: 'var(--bad-ink)' }}>{tr('quality.not_scored')}</span>}
            <div style={{ flexGrow: 1 }} />
            <span className="cap">{tr('quality.scheme_label')}</span>
            <Select data-testid="quality-scheme" aria-label={tr('quality.scheme_label')} value="DCMA14" onChange={e => pickScheme(e.target.value)}>
              <option value="DCMA14">{tr('quality.scheme_dcma14')}</option>
              {Object.keys(PRESETS).filter(k => k !== 'DCMA').map(k => <option key={k} value={k}>{tr('quality.scheme_other', { name: PRESETS[k].label })}</option>)}
            </Select>
            <button className="btn sm" type="button" data-testid="quality-run" onClick={rerun}>{tr('quality.scheme_run')}</button>
            <details data-testid="dcma-export-menu" data-state={xs} onToggle={e => { const d = e.currentTarget; d.dataset.side = d.getBoundingClientRect().right - d.closest('.anq-main').getBoundingClientRect().left < 260 ? 'start' : 'end'; }} style={{ position: 'relative' }}>
              <summary className="btn sm" style={{ listStyle: 'none', cursor: 'pointer' }}>{tr('quality.export_report')}{xs === 'stale' ? ' · ' + tr('quality.export_out_of_date') : ''} ▾</summary>
              <div className="panel anq-pop anq-menu">
                {xs === 'disabled' ? <span data-testid="dcma-export-disabled" style={{ fontSize: 11, color: 'var(--bad-ink)' }}>{tr('quality.export_disabled')}</span> : null}
                {xs === 'stale' ? <span data-testid="dcma-export-stale" style={{ fontSize: 11, color: 'var(--warn-ink)', display: 'flex', gap: 6, alignItems: 'center' }}>{tr('quality.export_stale')}<button className="btn ink sm" type="button" onClick={rerun}>{tr('quality.re_run')}</button></span> : null}
                <button className="btn ghost sm" type="button" data-testid="dcma-issue-report" onClick={issueReport} disabled={xoff}>{tr('quality.issue_report')}</button>
                <button className="btn ghost sm" type="button" data-testid="dcma-report-csv" onClick={reportCsv} disabled={xoff}>{tr('quality.report_csv')}</button>
                <button className="btn ghost sm" type="button" onClick={printable} disabled={xoff}>{tr('quality.printable_report')}</button>
                <button className="btn ghost sm" type="button" onClick={excel} disabled={xoff}>{tr('quality.excel_one_sheet_per_check')}</button>
              </div>
            </details>
            <button className="btn ink sm" type="button" onClick={rerun}>{tr('quality.re_run')}</button>
          </div>
          {g.blocked ? (
            <div style={{ padding: '14px', fontSize: 12, color: 'var(--muted)' }} data-testid="quality-blocked">
              <b style={{ color: 'var(--bad-ink)' }}>{tr('quality.not_scored_circular_logic')}</b>{' '}{tr('quality.no_metric_diff_or_simulation_runs_on_a', { v0: g.blocked.ids.join(' → '), v1: g.blocked.ids[0] })}</div>
          ) : <>
            <div className="cap anq-note">{model.denomNote}</div>
            {model.defNote && <div data-testid="dcma14-def" className="cap anq-note">{model.defNote}{' '}<button className="btn ghost sm" type="button" onClick={() => ctx.go('assurance', 'fuse')}>{tr('ws.fuse.open_dcma')}</button></div>}
            <div data-testid="dcma-ribbon" role="group" aria-label={tr('quality.results_ribbon')} className="anq-nums" style={{ '--n': model.rows.length }}>
              {model.rows.map(r => (
                <button key={r.no} type="button" data-testid={'dcma-chip-' + r.no} disabled={!r.drill} className={'anq-num ' + r.result.replace('/', '')} onClick={() => { setOpen(r.no); ctx.setAn('quality', { openRow: r.no }); }}
                  title={r.name.split(' · ')[0] + ' · ' + r.result + ' · ' + (r.num ?? '—') + ' / ' + (r.den ?? '—') + ' = ' + r.fmt + ' · ' + r.thr}>#{r.no}</button>
              ))}
            </div>
            <div style={{ overflow: 'auto', minHeight: 0 }}>
              <div className="tr h" style={{ gridTemplateColumns: COLS }}><span>#</span><span>{tr('quality.check')}</span><span className="n">{tr('quality.num')}</span><span className="n">{tr('quality.denom')}</span><span className="n">{tr('quality.value')}</span><span>{tr('quality.threshold')}</span><span>{tr('quality.counted_over')}</span><span title={GAO_GUIDE}>{tr('quality.gao_col')}</span><span>{tr('quality.result')}</span></div>
              {model.rows.map((r, i) => {
                const isOpen = open === r.no && r.drill;
                const last = i === model.rows.length - 1;
                return (
                  <React.Fragment key={r.no}>
                    <div className={'tr' + (r.drill ? ' click' : '')} data-testid={'dcma-' + r.no} onClick={() => { if (!r.drill) return; setOpen(isOpen ? null : r.no); ctx.setAn('quality', { openRow: isOpen ? null : r.no }); }}
                      style={{ gridTemplateColumns: COLS, ...(isOpen ? { background: 'var(--bad-soft)', borderBottomColor: 'var(--bad-line)' } : last ? { borderBottom: 0 } : null) }} role="button" tabIndex={0} onKeyDown={keyActivate(() => { if (!r.drill) return; setOpen(isOpen ? null : r.no); ctx.setAn('quality', { openRow: isOpen ? null : r.no }); })}>
                      <span className="m" style={isOpen ? { color: 'var(--bad-ink)' } : undefined}>{r.no}</span>
                      {isOpen ? <b>{r.name} ▾</b> : <span>{r.name}{r.drill ? ' ▸' : ''}</span>}
                      <span className="n">{r.num ?? '—'}</span><span className="n">{r.den ?? '—'}</span><span className="n">{r.fmt}</span>
                      <span className="m" style={r.overridden ? { color: 'var(--bad-ink)' } : undefined}>{r.thr}{r.overridden ? ' ●' : ''}</span>
                      <span style={{ color: 'var(--muted)' }}>{r.over}</span>
                      <span className="m" data-testid={'dcma-gao-' + r.no} title={gaoTip(r.no)} style={{ color: 'var(--muted)' }}>{gaoRef(r.no)}</span>
                      <span>{r.result === 'n/c' || r.result === 'info' ? <span className="res" style={{ background: 'var(--card)', color: 'var(--muted)' }}>{r.result}</span> : <span className={'res ' + r.result}>{r.result}</span>}</span>
                    </div>
                    {isOpen ? (
                      <div className="anq-drill" data-testid="dcma-drill">
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '5px 10px' }}><span className="cap">{tr('quality.drill_down_2', { length: r.drill.length, v1: r.links ? 'link' : 'activit', v2: r.links ? (r.drill.length === 1 ? '' : 's') : (r.drill.length === 1 ? 'y' : 'ies'), v3: r.key === 'fs' ? tr('quality.not_fs') : ' = numerator' })}</span><div style={{ flexGrow: 1 }} /><button type="button" className="btn ghost sm" data-testid="dcma-drill-gantt" onClick={() => focus(ctx, r.drill.map(x => x.id), String(r.no).padStart(2, '0') + ' ' + r.name)}>{tr('forensics.show_in_gantt')}</button><button type="button" className="btn ghost sm" data-testid="dcma-drill-csv" onClick={() => drillCsvOf(r)}>{tr('quality.csv_export')}</button><span className="mono" style={{ fontSize: 11, color: 'var(--muted)' }}>{tr('quality.sheet_row', { sheet: r.sheet, length: r.drill.length, v2: r.drill.length === 1 ? '' : 's' })}</span></div>
                        <div className="tr h" style={{ gridTemplateColumns: DCOLS, padding: '0 10px' }} data-testid="dcma-drill-head">
                          {[...DRILL_HEADS.map(([k, tk]) => [k, tk ? tr(tk) : k === 'ef' ? 'EF' : k === 'lf' ? 'LF' : k === 'id' ? 'ID' : 'WBS']), ['value', r.valueHead || tr('quality.tf_own_cal')]].map(([k, lbl]) => {
                            const on = dsort.no === r.no && dsort.key === k;
                            return <button key={k} type="button" className={'lnk' + (k === 'value' ? ' n' : '')} data-testid={'dcma-drill-sort-' + k} aria-sort={on ? (dsort.dir > 0 ? 'ascending' : 'descending') : 'none'} title={tr('quality.sort_by', { col: lbl })} onClick={() => sortBy(r, k)} style={{ font: 'inherit', textTransform: 'inherit', letterSpacing: 'inherit', color: on ? 'var(--bad-ink)' : 'inherit', textAlign: k === 'value' ? 'right' : 'left', fontWeight: on ? 700 : 'inherit' }}>{lbl}{on ? (dsort.dir > 0 ? ' ▲' : ' ▼') : ''}</button>;
                          })}<span></span>
                        </div>
                        <div style={{ maxHeight: 220, overflow: 'auto' }}>
                          {(allOf === r.no ? drillOf(r) : drillOf(r).slice(0, DRILL_PAGE)).map((x, j, shown) => (
                            <div key={x.id + j} className="tr" style={{ gridTemplateColumns: DCOLS, padding: '0 10px', ...(j === shown.length - 1 ? { borderBottom: 0 } : null) }}>
                              <span className="m">{x.id}</span><span>{x.name}</span><span className="m" style={{ color: 'var(--muted)' }}>{x.wbs}</span><span style={{ color: 'var(--muted)' }}>{x.cal}</span><span className="m">{x.ef}</span><span className="m">{x.lf}</span>
                              <span className="n" style={{ color: 'var(--bad-ink)' }}>{x.value}</span>
                              <button type="button" className="lnk m" style={{ color: 'var(--ok-ink)', textAlign: 'left' }} onClick={() => focus(ctx, x.id)}>{tr('quality.gantt')}</button>
                            </div>
                          ))}
                        </div>
                        {r.drill.length > DRILL_PAGE ? (
                          <div style={{ padding: '5px 10px', borderTop: '1px solid var(--line)' }}>
                            <button type="button" className="lnk m" data-testid="dcma-drill-all" style={{ color: 'var(--ok-ink)' }} onClick={() => setAllOf(allOf === r.no ? null : r.no)}>
                              {allOf === r.no ? tr('quality.show_first_n', { n: DRILL_PAGE }) : tr('quality.show_all_n', { n: r.drill.length })}</button>
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </React.Fragment>
                );
              })}
            </div>
          </>}
        </div>
      </div>

      <aside className="anq-rail">
        <Tabs label={tr('quality.thresholds')} value={rail} onChange={setRail} items={[{ value: 'thresholds', label: tr('quality.thresholds'), testid: 'quality-rail-thresholds' }, { value: 'constraints', label: tr('quality.constraint_mapping'), testid: 'quality-rail-constraints' }]} />
        <div hidden={rail !== 'thresholds'}>
        <div className="panel" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          <div className="ph"><span className="cap">{tr('quality.this_project')}</span><div style={{ flexGrow: 1 }} />
            <span className="tag"><span className="dot" style={{ background: nOver ? 'var(--bad)' : 'var(--ok)' }} /><span data-testid="dcma-thr-set">{nOver ? tr('quality.thr_set_over', { set: THRESHOLD_SET, n: nOver }) : tr('quality.thr_set_defaults', { set: THRESHOLD_SET })}</span></span>
          </div>
          <div className="tr h" style={{ gridTemplateColumns: 'minmax(0, 1fr) 56px 76px' }}><span>{tr('quality.check')}</span><span>{tr('quality.default')}</span><span>{tr('quality.this_project_2')}</span></div>
          {THRESHOLD_ROWS.map((t, i) => {
            const isOver = model.thresholds[t.key] != null && model.thresholds[t.key] !== DEFAULT_THRESHOLDS[t.key];
            return (
              <div key={t.key} className="tr" style={{ gridTemplateColumns: 'minmax(0, 1fr) 56px 76px', height: 28, ...(i === THRESHOLD_ROWS.length - 1 ? { borderBottom: 0 } : null) }}>
                <span>{t.label}</span><span className="m" style={{ color: 'var(--muted)' }}>{t.fmt(DEFAULT_THRESHOLDS[t.key])}</span>
                <Input aria-label={t.label} invalid={isOver} value={val(t.key)} onChange={e => setDraft({ ...(draft || {}), [t.key]: e.target.value })} />
              </div>
            );
          })}
          <div className="cap anq-pad">
            {model.thrNote[0]}{model.thrNote[1] ? <span className={'res ' + model.thrNote[1]}>{model.thrNote[1]}</span> : null}
          </div>
          <div className="anq-row anq-pad">
            <button className="btn primary sm" type="button" onClick={save}>{tr('quality.save_thresholds')}</button>
            <button className="btn sm" type="button" onClick={reset}>{tr('quality.reset_to_default')}</button>
          </div>
        </div>
        </div>
        <div hidden={rail !== 'constraints'}>
        <div className="panel" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden', flexGrow: 1, minHeight: 0 }}>
          <div className="ph"><span className="cap">{model.cmapCap}</span><div style={{ flexGrow: 1 }} /></div>
          <div className="tr h" style={{ gridTemplateColumns: 'minmax(0, 1fr) 50px 40px' }}><span>{tr('quality.p6_constraint')}</span><span>{tr('quality.class')}</span><span className="n">{tr('quality.in_file')}</span></div>
          {model.cmap.map((r, i) => (
            <div key={i} className="tr" style={{ gridTemplateColumns: 'minmax(0, 1fr) 50px 40px', ...(r.hi ? { background: 'var(--bad-soft)' } : null), ...(i === model.cmap.length - 1 ? { borderBottom: 0 } : null) }}>
              <span>{r.label}</span>
              {r.cls === 'hard' ? <b className="m" style={{ color: 'var(--bad-ink)' }}>{tr('quality.hard')}</b> : <span className="m" style={{ color: 'var(--ok-ink)' }}>{tr('quality.soft')}</span>}
              <span className="n">{r.n}</span>
            </div>
          ))}
          <div className="cap anq-pad">{model.cmapNote}</div>
        </div>
        {!model.demo && !g.blocked && ctx.project ? <FloatDiagnostics ctx={ctx} /> : null}
        </div>
      </aside>
      </div>
    </div>
  );
}
