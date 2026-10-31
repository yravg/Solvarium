import React, { useEffect, useRef, useState } from 'react';
import { Th, Mark, Tag, Head, Ref, Cite, download } from './bits.jsx';
import { useReport, useAccount } from './useReport.js';
import { draftsOf } from '../risk/Exposure.jsx';
import { PACKS, buildReport, facts, trace as traceOf, svgOf, demoPackInputs } from '../../../analysis/reports/pack.js';
import { windowList } from '../../../analysis/forensics/windows.js';
import { loadRevisions } from '../forensics/useRevisions.js';
import { sourceBlock, recentExports, buildPack } from '../../../analysis/reports/manifest.js';
import { HALFSTEP_KIND } from '../../../analysis/forensics/halfStep.js';
import { proposalExpired, answerAnalysis } from '../../../agent/analysisTools.js';
import { scheduleApi } from '../../../agent/scheduleApi.js';
import { latestCutoff } from '../../../projects/store.js';
import { narrativeStore, narrativeRecord, toNarrative, narrativeBanners } from '../../../analysis/reports/narrativeStore.js';
import { LAYOUT_IDS, COLUMNS, COLUMN_LABEL, PAPERS, loadLayout, saveLayout, normalizeLayout } from '../../../analysis/reports/layout.js';
import { fmtDmyHm } from '../../../analysis/reports/plan.js';
import { crashSlopes } from '../../../analysis/timecost/model.js';
import { readRegister } from '../../../analysis/forensics/eot.js';
import { rewriteNarrative } from '../../../analysis/reports/rewrite.js';
import { resolveTemplate, templateStore, templateOf, GENERIC_TEMPLATE } from '../../../analysis/reports/cover.js';
import { auditReport } from '../../../analysis/reports/audit.js';
import { fmtLd } from '../../../analysis/reports/ldShare.js';
import { tr } from '../../../i18n/index.js';

// Reports · Reports (Reports.dc.html, F37–F39): report pack, draft narrative, activity trace, agent.
const DEMO_NAR = {
  get title() { return tr('reports.riverside_30_update_rev_07_data_date_15'); },
  sections: [
    { get label() { return tr('reports.quality'); }, lines: [
      { get text() { return tr('reports.schedule_quality_scores_78_0_l3_9_of_14'); }, cite: 'Quality · rev 07' },
      { get text() { return tr('reports.high_float_affects_6_7_of_incomplete'); }, cite: 'DCMA · rev 07' },
      { get text() { return tr('reports.four_hard_constraints_remain_a1270'); }, cite: 'Quality · rev 07' }] },
    { get label() { return tr('reports.progress_and_slip'); }, lines: [
      { get text() { return tr('reports.m060_handover_is_forecast_for_06_12'); }, cite: 'Compare · MIP 3.3 · rev 01→07' },
      { get text() { return tr('reports.in_the_last_window_it_moved_5_wd_2_from'); }, cite: 'Windows · MIP 3.4 · rev 06→07' }] },
    { get label() { return tr('reports.risk'); }, lines: [
      { get text() { return tr('reports.the_p80_finish_is_12_12_2024_p50_09_12'); }, cite: 'Risk · rev 07' },
      { get text() { return tr('reports.a1220_mep_second_fix_ranks_first_by'); }, cite: 'Risk · rev 07' },
      { get text() { return tr('reports.at_p80_the_finish_is_5_wd_past_the_ld'); }, cite: 'Exposure · rev 07' }] },
    { get label() { return tr('reports.benchmark'); }, lines: [{ get text() { return tr('reports.3_of_9_metrics_sit_in_the_bottom'); }, cite: 'Benchmark · rev 07' }] },
  ],
};
const DEMO_ROWS = [
  { id: 'A1220', name: 'MEP second fix', checks: 1, slipWd: 1, share: 0.38, ld: 12000 },
  { id: 'A1260', name: 'Commissioning', checks: 0, slipWd: 0, share: 0.24, ld: 0 },
  { id: 'A1200', name: 'Cladding', checks: 2, slipWd: 0, share: 0.17, ld: 0 },
];
// demo LD rate: a placeholder, never a contract figure
const DEMO_LD = { rate: 12000, status: 'placeholder', placeholder: true, text: 'M060 · LD rate 12,000 per day · placeholder rate' };
const DEMO_TRACE = {
  id: 'A1220', name: 'MEP second fix', checks: 1, slipWd: 1, projSlipWd: 5, share: 0.38, ld: 12000, ldInfo: DEMO_LD,
  cites: ['DCMA · rev 07', 'MIP 3.3 · rev 06→07', 'at P80 · rev 07'],
  lines: [
    { get label() { return tr('reports.quality'); }, get text() { return tr('reports.lag_fs_3_d_from_a1160_mep_first_fix'); }, cite: 'DCMA 3 · rev 07' },
    { get label() { return tr('reports.delay'); }, get text() { return tr('reports.finish_08_11_14_11_2024_17_00_entered'); }, cite: 'Windows · MIP 3.3' },
    { get label() { return tr('reports.risk'); }, get text() { return tr('reports.criticality_index_0_81_cruciality_rank'); }, cite: 'Risk · 5,000 it · seed 42 · rev 07' },
  ],
};
const DEMO_CHAT = [{ get q() { return tr('reports.what_is_the_p80_finish'); } }, { get q() { return tr('reports.crash_to_least_cost'); } }];
const pctS = (x) => (x == null ? tr('reports.not_run') : Math.round(x * 100) + '%');
const wdS = (x) => (x == null ? '—' : x + ' wd');
const bag = (ctx) => ctx.an.reports || {};
// The model rewrite of the drafted narrative, while it still matches the schedule it was made from; else null.
const rewriteOf = (b, R) => (b.rewrite && b.rewrite.cid === (R.cid || null) && R.nar && b.rewrite.src === JSON.stringify(R.nar) ? b.rewrite : null);
const draftNar = (b, R) => { const w = rewriteOf(b, R); return w ? w.nar : R.nar; };

// ---------------------------------------------------------------- report pack
// What each report needs before it can run → the missing-requirement message, or null.
const DEMO_REVS = ['rev 05', 'rev 06', 'rev 07'];
function needOf(key, R) {
  if (!R.real) return null;
  if (!R.F) return tr('reports.needs_a_solving_schedule');
  if (key === 'forensic' && !R.F.attr) return tr('reports.needs_a_second_revision');
  if (key === 'risk' && !R.sim) return tr('reports.run_monte_carlo_first');
  return null;
}
// Schedule report layout (F46 default: DWTS P6 schedule). Edits live in the reports bag until Save layout.
function LayoutBox({ L, set, onSave }) {
  const up = (patch) => set({ layout: normalizeLayout({ ...L, ...patch }) });
  const inp = { height: 24, padding: '0 6px', borderRadius: 6, border: '1px solid var(--line-2)', background: 'var(--surface)', font: 'inherit', fontSize: 11.5, color: 'var(--ink)', minWidth: 0 };
  const chk = (label, on, fn, id) => <label key={id} style={{ display: 'flex', gap: 4, alignItems: 'center', fontSize: 11 }}><input type="checkbox" data-testid={'layout-' + id} checked={on} onChange={e => fn(e.target.checked)} />{label}</label>;
  return (
    <div data-testid="layout-box" style={{ margin: '12px 12px 0', padding: '8px 10px', border: '1px solid var(--line)', borderRadius: 8, background: 'var(--panel)', display: 'grid', gridTemplateColumns: '84px minmax(0, 1fr)', gap: '6px 8px', alignItems: 'center' }}>
      <span className="lbl" style={{ gridColumn: '1 / 3' }}>{tr('reports.layout_title')}</span>
      <span className="lbl">{tr('reports.layout_kind')}</span>
      <select data-testid="layout-id" value={L.id} onChange={e => up({ id: e.target.value })} style={inp}>{LAYOUT_IDS.map(k => <option key={k} value={k}>{tr('reports.layout_' + k)}</option>)}</select>
      <span className="lbl">{tr('reports.layout_logo_text')}</span>
      <input data-testid="layout-logo-text" value={L.logoText} onChange={e => up({ logoText: e.target.value })} style={inp} />
      <span className="lbl">{tr('reports.layout_accent')}</span>
      <input data-testid="layout-accent" type="color" value={L.accent} onChange={e => up({ accent: e.target.value })} style={{ ...inp, width: 44, padding: 0 }} />
      <span className="lbl">{tr('reports.layout_client')}</span>
      <input data-testid="layout-client" value={L.client} onChange={e => up({ client: e.target.value, header: { ...L.header, client: !!e.target.value } })} style={inp} />
      <span className="lbl">{tr('reports.layout_columns')}</span>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '2px 10px' }}>{COLUMNS.map(c => chk(COLUMN_LABEL[c], L.columns.includes(c), on => up({ columns: on ? [...L.columns, c] : L.columns.filter(k => k !== c) }), 'col-' + c))}</div>
      <span className="lbl">{tr('reports.layout_paper')}</span>
      <div style={{ display: 'flex', gap: 8 }}>
        <select data-testid="layout-paper" value={L.paper} onChange={e => up({ paper: e.target.value })} style={inp}>{PAPERS.map(k => <option key={k} value={k}>{k}</option>)}</select>
        <select data-testid="layout-rows" aria-label={tr('reports.layout_rows')} value={L.rowsPerPage} onChange={e => up({ rowsPerPage: +e.target.value })} style={inp}>{[...new Set([20, 30, 40, 60, 80, L.rowsPerPage])].sort((a, b) => a - b).map(k => <option key={k} value={k}>{k}</option>)}</select>
      </div>
      <span />
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '2px 12px' }}>
        {chk(tr('reports.layout_group'), L.groupBy === 'wbs', on => up({ groupBy: on ? 'wbs' : 'none' }), 'group')}
        {chk(tr('reports.layout_crit'), L.critRed, on => up({ critRed: on }), 'crit')}
        {chk(tr('reports.layout_parity'), L.footerParity, on => up({ footerParity: on }), 'parity')}
      </div>
      <span />
      <div style={{ display: 'flex', gap: 6 }}>
        <button className="btn sm" type="button" data-testid="layout-save" onClick={onSave}>{tr('reports.layout_save')}</button>
        <button className="btn ghost sm" type="button" data-testid="layout-reset" onClick={() => set({ layout: normalizeLayout(null) })}>{tr('reports.layout_reset')}</button>
      </div>
    </div>
  );
}
// Cover page and report template (US-RP01): stored with the project (records of the open version, carried into every new
// version), per project or per recipient; the generic EPCI template applies until one is saved.
function TemplateBox({ ctx, R, b, set, tpl, tplApi }) {
  const [draft, setDraft] = useState(null);
  const recipient = (b.recipient || '').trim();
  const d = draft || { client: tpl.client, accent: tpl.accent, coverNote: tpl.coverNote, scope: tpl.source === 'recipient' ? 'recipient' : 'project' };
  const upd = (patch) => setDraft({ ...d, ...patch });
  const inp = { height: 24, padding: '0 6px', borderRadius: 6, border: '1px solid var(--line-2)', background: 'var(--surface)', font: 'inherit', fontSize: 11.5, color: 'var(--ink)', minWidth: 0 };
  const scope = d.scope === 'recipient' && recipient ? 'recipient' : 'project';
  const onSave = () => {
    if (!tplApi) return ctx.toast(tr('reports.template_demo'));
    const r = tplApi.save(templateOf({ ...d, scope, recipient, logo: b.logo || tpl.logo }, { by: R.who && R.who.author }));
    if (r.error) return ctx.toast(r.error);
    setDraft(null); set({ tplRev: (b.tplRev || 0) + 1 });
    ctx.toast(tr('reports.template_saved', { scope: scope === 'recipient' ? tr('reports.template_scope_recipient', { name: recipient }) : tr('reports.template_scope_project') }));
  };
  return (
    <div data-testid="template-box" style={{ margin: '12px 12px 0', padding: '8px 10px', border: '1px solid var(--line)', borderRadius: 8, background: 'var(--panel)', display: 'grid', gridTemplateColumns: '84px minmax(0, 1fr)', gap: '6px 8px', alignItems: 'center' }}>
      <span className="lbl" style={{ gridColumn: '1 / 3' }}>{tr('reports.template_title')}</span>
      <span className="lbl">{tr('reports.template_cover')}</span>
      <label style={{ display: 'flex', gap: 4, alignItems: 'center', fontSize: 11 }}><input type="checkbox" data-testid="template-cover" checked={b.cover !== false} onChange={e => set({ cover: e.target.checked })} />{tr('reports.template_cover_on')}</label>
      <span className="lbl">{tr('reports.template_scope')}</span>
      <select aria-label={tr('reports.template_scope')} data-testid="template-scope" value={scope} onChange={e => upd({ scope: e.target.value })} style={inp}>
        <option value="project">{tr('reports.template_scope_project')}</option>
        <option value="recipient" disabled={!recipient}>{tr('reports.template_scope_recipient', { name: recipient || '—' })}</option>
      </select>
      <span className="lbl">{tr('reports.layout_client')}</span>
      <input aria-label={tr('reports.layout_client')} data-testid="template-client" value={d.client} onChange={e => upd({ client: e.target.value })} style={inp} />
      <span className="lbl">{tr('reports.layout_accent')}</span>
      <input aria-label={tr('reports.layout_accent')} data-testid="template-accent" type="color" value={d.accent || GENERIC_TEMPLATE.accent} onChange={e => upd({ accent: e.target.value })} style={{ ...inp, width: 44, padding: 0 }} />
      <span className="lbl">{tr('reports.template_note')}</span>
      <input aria-label={tr('reports.template_note')} data-testid="template-note" value={d.coverNote} onChange={e => upd({ coverNote: e.target.value })} style={inp} />
      <span />
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <button className="btn sm" type="button" data-testid="template-save" onClick={onSave}>{tr('reports.template_save')}</button>
        <span className="mono" data-testid="template-source" style={{ fontSize: 9.5, color: 'var(--muted)' }}>{tr('reports.template_source', { source: tr('reports.template_src_' + tpl.source, { name: tpl.recipient }) })}</span>
      </div>
    </div>
  );
}
function PackPanel({ ctx, R }) {
  const b = bag(ctx);
  const pick = b.pack || 'exec';
  const [recent, setRecent] = useState(() => recentExports().list());
  const need = needOf(pick, R);
  const sel = b.packSel || [];
  const logoRef = useRef(null);
  const set = (patch) => ctx.setAn('reports', patch);
  const st = R.st;
  const L = b.layout || loadLayout();
  const tplApi = R.real && R.cid && ctx.store && ctx.store.api && ctx.store.api.loadRecords ? templateStore(ctx.store.api, R.cid) : null;
  const tpl = resolveTemplate(tplApi ? tplApi.list() : [], b.recipient);
  const acct = useAccount();
  // Update windows of the open project up to the open version, for the forensic package (T-59-03)
  const [wins, setWins] = useState(null);
  useEffect(() => {
    if (!R.real || !R.F || !R.F.attr) return undefined;
    let live = true;
    loadRevisions(ctx).then(revs => {
      if (!live) return;
      try {
        const upto = revs.findIndex(r => r.cid === R.cid);
        setWins(windowList((upto >= 0 ? revs.slice(0, upto + 1) : revs).filter(r => !r.tia)).map(w => ({ label: w.label, pair: w.A.label + ' → ' + w.B.label + ' · ' + w.dd, dF: w.dF })));
      } catch { setWins(null); }
    }, () => live && setWins(null));
    return () => { live = false; };
  }, [R.real, R.cid, R.F]); // eslint-disable-line react-hooks/exhaustive-deps
  // Inputs of buildReport for the open revision; the demo previews against the construction fixture, with fixture
  // diff, windows, half-step, TIA and Monte Carlo results so every package has a preview (T-59-03).
  const inputs = () => {
    if (!R.real) {
      const project = ctx.E.datasets.construction(), meta = { name: 'Riverside · 30', rev: 'rev 07', dataDate: '15/10/2024 08:00', startDate: '2024-07-01' };
      const X = demoPackInputs(ctx.E, project, meta.startDate);
      return { project, meta, ...X, nar: DEMO_NAR, rows: DEMO_ROWS, st, layout: L, logo: b.logo, base: 'demo', template: b.cover === false ? null : tpl, recipient: b.recipient, block: (ids) => sourceBlock({ projectCode: 'RIV30', meta, parity: { state: 'passed' }, activityIds: ids }) };
    }
    const newest = (kind) => { try { return ctx.store.api.loadRecords(R.cid, kind).sort((x, y) => String(x.at).localeCompare(String(y.at))).pop() || null; } catch { return null; } };
    return { project: ctx.project, meta: R.meta, F: R.F, sim: R.sim, nar: draftNar(b, R), rows: R.rows, st, recipient: b.recipient, logo: b.logo, layout: L, template: b.cover === false ? null : tpl, register: R.register, thresholds: R.thresholds,
      base: (ctx.meta.name || 'project').replace(/\W+/g, '-') + '-' + String(ctx.meta.rev).replace(/\W+/g, ''),
      block: (ids) => sourceBlock({ projectCode: R.row && R.row.code, meta: R.meta, parity: ctx.parity, activityIds: ids }),
      ldDrafts: draftsOf(ctx), halfStep: R.cid ? newest(HALFSTEP_KIND) : null, tia: R.cid ? newest('tia-analysis') : null, windows: wins,
      eot: R.cid ? (() => { try { return readRegister(ctx.store.api, R.cid); } catch { return null; } })() : null };
  };
  const errText = (r) => (r.code === 'needs-prev' ? tr('reports.needs_a_second_revision') : r.code === 'needs-sim' ? tr('reports.run_monte_carlo_first') : tr('reports.the_schedule_does_not_solve', { error: R.error || '' }));
  const generate = () => {
    if (!R.real) return ctx.toast(tr('reports.demo_open_your_own_project_to_generate'));
    const r = buildReport(pick, inputs());
    if (!r.ok) return ctx.toast(errText(r));
    download(r.name, r.type === 'text/html' ? r.data : new Blob([r.data], { type: r.type }), r.type);
    auditReport({ report: pick, name: r.name, format: r.type === 'text/html' ? 'html' : 'xlsx', project: (R.row && R.row.code) || ctx.meta.name, revision: ctx.meta.rev });
    setRecent(recentExports().add({ report: pick, name: r.name, projectCode: (R.row && R.row.code) || ctx.meta.name, revision: ctx.meta.rev, parity: st.parityOk ? 'Passed' : ctx.parity && ctx.parity.state && ctx.parity.state !== 'idle' ? 'Failed' : 'Not run' }));
    ctx.toast(tr('reports.generated', { name: PACKS.find(p => p.key === pick).name }));
  };
  const pack = () => {
    if (!R.real) return ctx.toast(tr('reports.demo_open_your_own_project_to_generate'));
    if (!sel.length) return ctx.toast(tr('reports.tick_reports_for_the_pack'));
    const keys = PACKS.map(p => p.key).filter(k => sel.includes(k));
    const pk = buildPack(keys, inputs());
    download(pk.name, new Blob([pk.data], { type: 'application/zip' }), 'application/zip');
    auditReport({ report: 'pack', name: pk.name, format: 'zip', project: (R.row && R.row.code) || ctx.meta.name, revision: ctx.meta.rev });
    setRecent(recentExports().add({ report: 'pack', name: pk.name, projectCode: (R.row && R.row.code) || ctx.meta.name, revision: ctx.meta.rev, parity: pk.manifest.parity }));
    ctx.toast(pk.failed.length ? tr('reports.pack_built_with_failures', { n: keys.length - pk.failed.length, failed: pk.failed.map(k => PACKS.find(p => p.key === k).name).join(', ') }) : tr('reports.pack_built', { n: keys.length }));
  };
  const preview = () => {
    const r = buildReport(pick, inputs());
    if (!r.ok) return ctx.toast(errText(r));
    if (r.type !== 'text/html') return ctx.toast(tr('reports.no_preview_for_workbook'));
    set({ preview: { key: pick, html: r.data } });
  };
  // PDF: rendered on the server (headless Chromium, vector charts kept) when signed in to an organisation; the browser's own
  // print-to-PDF (the preview's Print button) is the fallback when the server cannot, or nobody is signed in.
  const pdf = async () => {
    if (!R.real) return ctx.toast(tr('reports.demo_open_your_own_project_to_generate'));
    const r = buildReport(pick, inputs());
    if (!r.ok) return ctx.toast(errText(r));
    if (r.type !== 'text/html') return ctx.toast(tr('reports.pdf_xlsx'));
    const info = { report: pick, project: (R.row && R.row.code) || ctx.meta.name, revision: ctx.meta.rev };
    const fall = (why) => { set({ preview: { key: pick, html: r.data } }); ctx.toast(tr('reports.pdf_fallback', { reason: why })); auditReport({ ...info, name: r.name.replace(/\.html$/, '.pdf'), format: 'pdf', via: 'print' }); };
    if (!acct.org) return fall(tr('reports.pdf_signed_out'));
    try {
      const resp = await fetch('/api/orgs/' + encodeURIComponent(acct.org.id) + '/reports/pdf', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ html: r.data, name: r.name }) });
      if (!resp.ok) { const j = await resp.json().catch(() => null); return fall((j && j.error) || 'HTTP ' + resp.status); }
      const blob = await resp.blob(), name = r.name.replace(/\.html$/, '.pdf');
      download(name, blob, 'application/pdf');
      auditReport({ ...info, name, format: 'pdf', via: 'server' });
      ctx.toast(tr('reports.pdf_server_done', { name }));
    } catch (e) { fall(e.message); }
  };
  const chart = () => {
    const svgs = [...document.querySelectorAll('svg')].filter(s => s.getBoundingClientRect().width > 200);
    const s = svgs.length ? svgOf({ querySelector: () => svgs[0] }) : null;
    if (!s) return ctx.toast(tr('reports.no_chart_on_this_screen_open_a_chart'));
    download('chart.svg', s, 'image/svg+xml');
    auditReport({ report: 'chart', name: 'chart.svg', format: 'svg', project: (R.row && R.row.code) || ctx.meta.name, revision: ctx.meta.rev });
  };
  const onLogo = (e) => {
    const f = e.target.files && e.target.files[0]; e.target.value = '';
    if (!f) return;
    const r = new FileReader(); r.onload = () => set({ logo: r.result, logoName: f.name }); r.readAsDataURL(f);
  };
  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <Head label={tr('reports.report_pack')} cap={tr('reports.pick_one')} />
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }} data-testid="pack-scroll">
      <div style={{ padding: '10px 12px 0', display: 'grid', gridTemplateColumns: '72px minmax(0, 1fr) auto', gap: 8, alignItems: 'center' }}>
        <span className="lbl">{tr('reports.revision')}</span>
        <select aria-label={tr('reports.revision')} data-testid="pack-revision" value={R.real ? R.cid || '' : DEMO_REVS[DEMO_REVS.length - 1]} onChange={e => (R.real && R.row ? ctx.store.open(R.row, e.target.value) : ctx.toast(tr('reports.demo_revision')))}
          className="mono" style={{ height: 26, fontSize: 11, borderRadius: 6, border: '1px solid var(--line-2)', background: 'var(--surface)', minWidth: 0 }}>
          {R.real ? (R.cuts || []).map(c => <option key={c.id} value={c.id}>{c.label} · {c.cutoff_date}</option>) : DEMO_REVS.map(r => <option key={r} value={r}>{r}</option>)}
        </select>
        <Tag kind={st.parityOk ? 'ok' : 'warn'} style={{ height: 20, fontSize: 9.5 }}>{tr('reports.parity_2', { v0: st.parityOk ? 'passed' : tr('reports.not_passed') })}</Tag>
      </div>
      <div style={{ padding: '10px 12px 0', display: 'flex', flexDirection: 'column', gap: 6 }}>
        {PACKS.map(p => {
          const on = p.key === pick;
          return (
            <div key={p.key} role="radio" aria-checked={on} tabIndex={0} data-testid={'pack-' + p.key} onClick={() => set({ pack: p.key })} onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && set({ pack: p.key })}
              style={{ border: on ? '1.5px solid var(--ink)' : '1px solid #E5E5E5', background: on ? 'var(--card)' : 'var(--panel)', borderRadius: 8, padding: '7px 10px', display: 'grid', gridTemplateColumns: '14px minmax(0, 1fr) auto', gap: '1px 8px', alignItems: 'center', cursor: 'pointer' }}>
              <span style={{ width: 12, height: 12, borderRadius: '50%', border: on ? '4px solid var(--ink)' : '1px solid #A3A3A3', boxSizing: 'border-box', background: on ? 'var(--panel)' : undefined }} />
              <b style={{ fontSize: 12.5, fontWeight: on ? 700 : 600 }}>{p.name}</b>
              <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><span className="mono" style={{ fontSize: 9.5, color: 'var(--muted)' }}>{p.fmt}</span>
                <input type="checkbox" data-testid={'pack-tick-' + p.key} aria-label={tr('reports.include_in_pack', { name: p.name })} checked={sel.includes(p.key)} onClick={e => e.stopPropagation()} onKeyDown={e => e.stopPropagation()}
                  onChange={e => set({ packSel: e.target.checked ? [...sel, p.key] : sel.filter(k => k !== p.key) })} /></span>
              <span /><span style={{ fontSize: 10.5, color: 'var(--muted)' }}>{p.desc}</span><span />
              {needOf(p.key, R) ? <><span /><span data-testid={'pack-need-' + p.key} style={{ fontSize: 10.5, color: 'var(--bad-ink)' }}>{needOf(p.key, R)}</span><span /></> : null}
            </div>
          );
        })}
      </div>
      <div style={{ padding: '12px 12px 0', display: 'grid', gridTemplateColumns: '72px minmax(0, 1fr)', gap: '6px 10px', alignItems: 'center' }}>
        <span className="lbl">{tr('reports.recipient_2')}</span>
        <input value={b.recipient || ''} placeholder={tr('reports.recipient')} onChange={e => set({ recipient: e.target.value })} style={{ height: 26, padding: '0 8px', borderRadius: 6, border: '1px solid var(--line-2)', background: 'var(--surface)', font: 'inherit', fontSize: 12, color: 'var(--ink)', minWidth: 0 }} />
        <span className="lbl">{tr('reports.logo')}</span>
        <button type="button" onClick={() => (b.logo ? set({ logo: null, logoName: null }) : logoRef.current && logoRef.current.click())} style={{ height: 26, display: 'flex', alignItems: 'center', padding: '0 8px', borderRadius: 6, border: '1px dashed #C9BCA3', background: 'transparent', font: 'inherit', fontSize: 11.5, color: 'var(--muted)', cursor: 'pointer', textAlign: 'left' }}>{b.logo ? b.logoName + ' · remove' : tr('reports.add_logo_generic_template')}</button>
        <input ref={logoRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={onLogo} />
      </div>
      {pick === 'schedule' ? <LayoutBox L={L} set={set} onSave={() => { try { saveLayout(L); ctx.toast(tr('reports.layout_saved')); } catch { /* storage blocked */ } }} /> : null}
      {pick !== 'workbook' ? <TemplateBox key={(tpl.id || 'g') + (b.tplRev || 0) + (b.recipient || '')} ctx={ctx} R={R} b={b} set={set} tpl={tpl} tplApi={tplApi} /> : null}
      <div style={{ padding: '12px 12px 0' }}>
        <div className="lbl" style={{ marginBottom: 5 }}>{tr('reports.footer_stamp_every_page')}</div>
        <div className="mono" style={{ borderTop: '2px solid var(--ink)', background: 'var(--card)', borderRadius: '0 0 8px 8px', padding: '8px 10px', display: 'grid', gridTemplateColumns: '84px minmax(0, 1fr)', gap: '3px 8px', fontSize: 10.5, color: 'var(--text-2)' }}>
          <span style={{ color: 'var(--muted)' }}>{tr('reports.revision')}</span><span>{st.revision}</span>
          <span style={{ color: 'var(--muted)' }}>{tr('reports.data_date')}</span><span>{st.dataDate}</span>
          <span style={{ color: 'var(--muted)' }}>{tr('reports.parity')}</span><span style={{ color: st.parityOk ? 'var(--ok-ink)' : 'var(--bad-ink)' }}>{st.parity}</span>
          <span style={{ color: 'var(--muted)' }}>{tr('reports.version')}</span><span>{st.version}</span>
          <span style={{ color: 'var(--muted)' }}>{tr('reports.generated_2')}</span><span>{st.generated}</span>
          <span style={{ color: 'var(--muted)' }}>{tr('reports.prepared_by')}</span><span data-testid="stamp-author">{st.author || '—'}</span>
        </div>
      </div>
      <div style={{ padding: '12px 12px 0' }} data-testid="pack-recent">
        <div className="lbl" style={{ marginBottom: 5 }}>{tr('reports.recent_exports')}</div>
        {recent.length ? recent.slice(0, 5).map((e, i) => (
          <div key={i} className="mono" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', gap: 8, fontSize: 10.5, color: e.ok ? 'var(--text-2)' : 'var(--bad-ink)', padding: '2px 0', borderBottom: '1px solid var(--line)' }}>
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{e.ok ? e.name : e.report + ' · ' + e.error}</span><span style={{ color: 'var(--muted)' }}>{e.revision} · {fmtDmyHm(Date.parse(e.at))}</span>
          </div>
        )) : <span className="cap">{tr('reports.no_exports_yet')}</span>}
      </div>
      </div>
      <div style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', padding: '10px 12px 12px', borderTop: '1px solid var(--line)' }}>
        <button className="btn ink sm" type="button" data-testid="pack-generate" disabled={!!need} title={need || undefined} onClick={generate}>{tr('reports.generate')}</button>
        <button className="btn sm" type="button" data-testid="pack-build" onClick={pack}>{tr('reports.build_pack', { n: sel.length })}</button>
        <button className="btn sm" type="button" data-testid="pack-preview" disabled={!!need || pick === 'workbook'} onClick={preview}>{tr('reports.print_preview')}</button>
        <button className="btn sm" type="button" data-testid="pack-pdf" title={tr('reports.pdf_title')} disabled={!!need || pick === 'workbook'} onClick={pdf}>{tr('reports.pdf_button')}</button>
        <div style={{ flexGrow: 1 }} />
        <button className="btn ghost sm" type="button" onClick={chart}>{tr('reports.chart_svg')}</button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- draft narrative
function NarrativePanel({ ctx, R }) {
  const b = bag(ctx);
  const set = (patch) => ctx.setAn('reports', patch);
  const [, bump] = useState(0);
  const rev = ctx.meta.rev;
  // Real project: the narrative row of the open version lives in the Projects store (localStorage), locked once issued.
  const ns = R.real && R.cid && ctx.store && ctx.store.api && ctx.store.api.loadRecords ? narrativeStore(ctx.store.api, R.cid) : null;
  const rec = ns ? ns.read() : null;
  const frozen = rec && (rec.status === 'reviewed' || rec.status === 'issued');
  const rw = R.real ? rewriteOf(b, R) : b.rewrite && b.rewrite.demo ? b.rewrite : null;
  const nar = frozen ? toNarrative(rec) : R.real ? (rw ? rw.nar : R.nar) : rw ? rw.nar : DEMO_NAR;
  const rows = R.real ? R.rows : DEMO_ROWS;
  const when = (iso) => fmtDmyHm(Date.parse(iso));
  const reviewed = ns ? (frozen ? { at: when(rec.reviewedAt) } : null) : b.reviewed && b.reviewed.rev === rev ? b.reviewed : null;
  const issued = rec && rec.status === 'issued' ? { at: when(rec.issuedAt) } : null;
  const discarded = ns ? !!rec && rec.status === 'discarded' : b.discarded === rev;
  const draftRec = () => narrativeRecord(draftNar(b, R), { cid: R.cid, rev, ranAt: R.collected ? R.collected.ranAt : {} });
  const write = (fn, msg) => { try { fn(); bump(n => n + 1); if (msg) ctx.toast(msg); } catch (err) { ctx.toast(err.message); } };
  const onDiscard = () => (ns ? write(() => ns.discard(draftRec())) : set({ discarded: rev, reviewed: null }));
  const onAgain = () => (ns ? write(() => ns.remove()) : set({ discarded: null }));
  const onReview = () => {
    if (ns) return write(() => ns.review(draftRec()), tr('reports.narrative_marked_reviewed'));
    const d = new Date(); const p2 = n => String(n).padStart(2, '0'); set({ reviewed: { rev, at: p2(d.getDate()) + '/' + p2(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes()) } }); ctx.toast(tr('reports.narrative_marked_reviewed'));
  };
  const onIssue = () => (ns ? write(() => ns.issue(), tr('reports.narrative_issued')) : set({ issuedDemo: rev }));
  // Demo: mock states — reviewed shows a stale Monte Carlo source, Issue locks the mock narrative.
  const banners = ns ? narrativeBanners(rec, { ranAt: R.collected ? R.collected.ranAt : {}, live: draftNar(b, R) })
    : discarded ? [] : b.issuedDemo === rev ? [{ kind: 'issued', at: reviewed ? reviewed.at : '', by: 'planner' }, { kind: 'stale', sources: ['Monte Carlo'] }]
    : reviewed ? [{ kind: 'stale', sources: ['Monte Carlo'] }] : [{ kind: 'review' }];
  const issuedNow = issued || (!ns && b.issuedDemo === rev ? { at: reviewed ? reviewed.at : '' } : null);
  const openTrace = (id) => { set({ traceId: id }); };
  const [busy, setBusy] = useState(false);
  const mc = ctx.modelChat;
  const onRewrite = async () => {
    if (!mc) return ctx.toast(tr('reports.rewrite_connect_a_model'));
    setBusy(true);
    try {
      const r = await rewriteNarrative(R.real ? R.nar : DEMO_NAR, mc.chat);
      set({ rewrite: { cid: R.cid || null, src: R.real ? JSON.stringify(R.nar) : 'demo', demo: !R.real, nar: r.nar, model: mc.name, changed: r.changed.length, kept: r.kept.length } });
      ctx.toast(tr('reports.rewrite_done', { changed: r.changed.length, kept: r.kept.length }));
    } catch (err) { ctx.toast(tr('reports.rewrite_failed', { error: err.message })); }
    setBusy(false);
  };
  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <Head label={tr('reports.draft_narrative')} cap={tr('reports.executive_summary', { rev })}>
        {issuedNow ? <Tag kind="ok">{tr('reports.issued_at', { at: issuedNow.at })}</Tag> : reviewed ? <Tag kind="ok">{tr('reports.reviewed', { at: reviewed.at })}</Tag> : <Tag kind="warn">{tr('reports.review_before_issue')}</Tag>}
      </Head>
      {banners.map(bn => (
        <div key={bn.kind} data-testid={'banner-' + bn.kind} style={{ margin: '8px 16px 0', padding: '6px 10px', borderRadius: 6, fontSize: 11.5, lineHeight: 1.45,
          border: '1px solid ' + (bn.kind === 'issued' ? '#B9D7C4' : bn.kind === 'stale' ? '#EDB9A9' : '#E4CD98'), background: bn.kind === 'issued' ? '#E6F2EA' : bn.kind === 'stale' ? '#FBE9E2' : '#FBF1DA', color: '#404040' }}>
          {bn.kind === 'review' ? tr('reports.banner_review') : bn.kind === 'issued' ? tr('reports.banner_issued', { at: bn.at && bn.at.includes('T') ? fmtDmyHm(Date.parse(bn.at)) : bn.at, by: bn.by || '' })
            : tr('reports.banner_stale', { sources: bn.sources.map(x => (x === 'schedule' ? tr('reports.the_schedule') : x)).join(', ') })}
        </div>
      ))}
      {discarded || !nar ? (
        <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'flex-start' }}>
          <span className="cap">{nar ? tr('reports.draft_discarded') : tr('reports.the_schedule_does_not_solve', { error: R.error })}</span>
          {nar ? <button className="btn sm" type="button" onClick={onAgain}>{tr('reports.draft_again')}</button> : null}
        </div>
      ) : (
        <div style={{ padding: '10px 16px 0', display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12, lineHeight: 1.6, color: 'var(--text-2)', overflow: 'auto', minHeight: 0 }} data-testid="narrative">
          <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--ink)', letterSpacing: '-.2px' }}>{nar.title}</div>
          {nar.sections.map(s => (
            <div key={s.label}><div className="lbl" style={{ color: 'var(--ink)', marginBottom: 1 }}>{s.label}</div>
              {s.lines.map((l, i) => <React.Fragment key={i}>{i ? ' ' : ''}{l.text}<Cite>{l.cite}{/ not run$/.test(l.cite) ? '' : ' · ' + (l.status || 'run')}</Cite></React.Fragment>)}
            </div>
          ))}
          <div>
            <div className="lbl" style={{ color: 'var(--ink)', marginBottom: 3 }}>{tr('reports.activities_driving_quality_delay_and')}{' '}<Cite>{tr('reports.trace', { rev })}</Cite></div>
            <div style={{ display: 'grid', gridTemplateColumns: '56px minmax(0, 1fr) 96px 80px 84px 96px', gap: 8, alignItems: 'center', height: 22, borderBottom: '1px solid var(--line)' }}><Th>ID</Th><Th>{tr('reports.activity')}</Th><Th>{tr('reports.checks_failed')}</Th><Th>{R.real ? tr('reports.slip') : tr('reports.slip_w6')}</Th><Th>{tr('reports.ld_share')}</Th><Th>{tr('reports.exposure_share')}</Th></div>
            {rows.map((r, i) => (
              <div key={r.id} className="mono" onClick={() => openTrace(r.id)} style={{ display: 'grid', gridTemplateColumns: '56px minmax(0, 1fr) 96px 80px 84px 96px', gap: 8, alignItems: 'center', height: 24, borderBottom: i < rows.length - 1 ? '1px solid var(--line)' : 0, fontSize: 11, cursor: 'pointer' }}>
                <b>{r.id}</b><span style={{ fontFamily: 'var(--font-sans, inherit)', fontSize: 12, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.name}</span><span>{r.checks}</span><span>{wdS(r.contribWd ?? r.slipWd)}</span><span data-testid="narrative-ld">{r.ld == null ? '—' : fmtLd(r.ld)}</span><span>{pctS(r.share)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      <div style={{ flexGrow: 1 }} />
      <div className="mono" style={{ margin: '0 16px', padding: '6px 0', borderTop: '1px solid var(--line-2)', fontSize: 9.5, color: 'var(--muted)', display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <span>{R.st.rev}</span><span>DD {R.st.dataDate}</span><span style={{ color: R.st.parityOk ? 'var(--ok-ink)' : 'var(--bad-ink)' }}>{tr('reports.parity_2', { v0: R.st.parityOk ? 'passed' : tr('reports.not_passed') })}</span><span>{R.st.version}</span><span>{tr('reports.generated_3', { generated: R.st.generated })}</span><div style={{ flexGrow: 1 }} /><span>p 1/2</span>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 16px 12px' }}>
        <span style={{ fontSize: 10.5, color: 'var(--muted)' }} data-testid="rewrite-note">{rw ? tr('reports.rewritten_by', { model: rw.model, changed: rw.changed, kept: rw.kept }) : tr('reports.model_rewrite_keeps_every_citation')}</span>
        <div style={{ flexGrow: 1 }} />
        {issuedNow ? <span className="mono" style={{ fontSize: 10.5, color: 'var(--muted)' }} data-testid="narrative-locked">{tr('reports.issued_and_locked')}</span> : <>
          <button className="btn ghost sm" type="button" onClick={onDiscard}>{tr('reports.discard')}</button>
          {rw ? <button className="btn ghost sm" type="button" data-testid="rewrite-undo" onClick={() => set({ rewrite: null })}>{tr('reports.use_drafted_text')}</button> : null}
          <button className="btn sm" type="button" data-testid="rewrite-model" disabled={busy || frozen || discarded} title={mc ? mc.name : tr('reports.rewrite_connect_a_model')} onClick={onRewrite}>{busy ? tr('reports.rewriting') : tr('reports.rewrite_with_model')}</button>
          {reviewed ? <button className="btn primary sm" type="button" data-testid="narrative-issue" onClick={onIssue}>{tr('reports.issue')}</button>
            : <button className="btn primary sm" type="button" disabled={discarded} onClick={onReview}>{tr('reports.mark_reviewed')}</button>}
        </>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- activity trace
export function TracePanel({ ctx, R, grow }) {
  const b = bag(ctx);
  const id = b.traceId || (R.real ? R.rows && R.rows[0] && R.rows[0].id : 'A1220');
  const t = R.real ? (R.F && id ? traceOf(ctx.project, R.meta, R.F, R.sim, id) : null) : DEMO_TRACE;
  const cites = R.real ? ['DCMA · ' + ctx.meta.rev, R.F && R.F.prevLabel ? 'CPM · ' + R.F.prevLabel + '→' + ctx.meta.rev.replace(/^rev /, '') : tr('reports.cpm_no_earlier_revision'), R.sim ? tr('reports.criticality', { rev: ctx.meta.rev }) : tr('reports.risk_not_run')] : t.cites;
  const opens = [[tr('reports.gantt'), () => ctx.go('gantt')], [tr('reports.dcma_list'), () => ctx.go('assurance', 'quality')], [tr('reports.diff'), () => ctx.go('forensics', 'compare')], [tr('reports.risk'), () => ctx.go('risk', 'results')]];
  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'column', flexGrow: grow ? 1 : 0 }} data-testid="trace-panel">
      <Head label={tr('reports.activity_trace')} cap={null}>
        {t ? <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--ink)', marginRight: 'auto' }}><span className="mono" style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 500 }}>{t.id}</span> {t.name}</span> : null}
        {R.real && ctx.project ? (
          <select aria-label={tr('reports.activity_trace')} value={id || ''} onChange={e => ctx.setAn('reports', { traceId: e.target.value })} className="mono" style={{ height: 24, fontSize: 11, maxWidth: 130, borderRadius: 6, border: '1px solid var(--line-2)', background: 'var(--surface)' }}>
            {ctx.project.activities.filter(a => a.dur > 0).map(a => <option key={a.id} value={a.id}>{a.id} {a.name}</option>)}
          </select>
        ) : <button className="btn ghost sm" type="button" onClick={() => ctx.setAn('reports', { traceId: null })}>×</button>}
      </Head>
      {!t ? <div className="cap" style={{ padding: 14 }}>{R.real ? tr('reports.pick_an_activity_to_trace') : ''}</div> : <>
        <div style={{ padding: '8px 14px 0', display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
          <span className="mono" style={{ fontSize: 9.5, color: 'var(--muted)' }}>{tr('reports.opens_from')}</span>
          {opens.map(([l, go]) => <button key={l} type="button" className="cite" style={{ marginLeft: 0, cursor: 'pointer' }} onClick={go}>{l}</button>)}
        </div>
        <div style={{ padding: '8px 14px 0', display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6 }}>
          <div style={{ border: '1px solid ' + (t.checks ? '#EDB9A9' : '#E5E5E5'), borderRadius: 8, padding: '6px 9px', background: t.checks ? '#FBE9E2' : 'var(--card)' }}><span className="lbl">{tr('reports.checks_failed')}</span><br /><b style={{ fontSize: 18 }}>{t.checks}</b><br /><span className="mono" style={{ fontSize: 9, color: 'var(--muted)' }}>{cites[0]}</span></div>
          <div style={{ border: '1px solid ' + ((t.contribWd ?? t.slipWd) > 0 ? '#E4CD98' : '#E5E5E5'), borderRadius: 8, padding: '6px 9px', background: (t.contribWd ?? t.slipWd) > 0 ? 'var(--card)' : '#F7F7F7' }}><span className="lbl">{tr('reports.days_to_slip')}</span><br /><b style={{ fontSize: 18 }}>{t.contribWd ?? t.slipWd ?? '—'}</b>{t.projSlipWd != null ? <span style={{ fontSize: 11, color: 'var(--muted)' }}>{' '}{tr('reports.of_wd', { projSlipWd: t.projSlipWd })}</span> : null}<br /><span className="mono" style={{ fontSize: 9, color: 'var(--muted)' }}>{cites[1]}</span></div>
          <div data-testid="trace-ld" style={{ border: '1px solid ' + (t.ld > 0 ? 'var(--line)' : '#E5E5E5'), borderRadius: 8, padding: '6px 9px', background: t.ld > 0 ? 'var(--card)' : 'var(--card)' }}><span className="lbl">{tr('reports.ld_share')}</span><br /><b style={{ fontSize: 18 }}>{t.ld == null ? '—' : fmtLd(t.ld)}</b>{t.ldInfo && t.ldInfo.placeholder ? <> <Mark>{tr('reports.ld_placeholder')}</Mark></> : null}<br /><span className="mono" style={{ fontSize: 9, color: 'var(--muted)' }}>{t.ldInfo ? t.ldInfo.text : tr('reports.ld_none')}</span><br /><span className="mono" data-testid="trace-exposure" title={cites[2]} style={{ fontSize: 9, color: 'var(--muted)' }}>{tr('reports.exposure_share')} {t.share == null ? '—' : Math.round(t.share * 100) + '%'}</span></div>
        </div>
        <div style={{ padding: '6px 14px 10px', display: 'flex', flexDirection: 'column', fontSize: 11.5, color: 'var(--text-2)' }}>
          {t.lines.map((l, i) => (
            <div key={l.label} style={{ display: 'grid', gridTemplateColumns: '58px minmax(0, 1fr)', gap: 8, alignItems: 'baseline', padding: '4px 0', borderBottom: i < t.lines.length - 1 ? '1px solid #F0E8D8' : 0 }}><span className="lbl">{l.label}</span><span>{l.text}<Cite>{l.cite}</Cite></span></div>
          ))}
        </div>
      </>}
    </div>
  );
}

// ---------------------------------------------------------------- agent
const Parts = ({ parts }) => <>{parts.map((p, i) => (typeof p === 'string' ? <React.Fragment key={i}>{p}</React.Fragment> : <b key={i}>{p.b}</b>))}</>;
export function AgentPanel({ ctx, R }) {
  const b = bag(ctx);
  const [q, setQ] = useState(b.draft || ''); // a question handed over by another screen (Portfolio › Ask the agent)
  useEffect(() => { if (b.draft) ctx.setAn('reports', { draft: null }); }, []);
  const env = { schedule: scheduleApi({ E: ctx.E, project: ctx.project }), project: ctx.project, meta: R.meta || ctx.meta, parity: ctx.parity, F: R.F, sim: R.sim, findings: R.collected || null, eot: R.cid ? (() => { try { return readRegister(ctx.store.api, R.cid); } catch { return null; } })() : null, crash: R.real ? crashSlopes(ctx) : [], isDemo: !R.real, demo: ctx.demo };
  const chat = b.chat || (R.real ? [] : DEMO_CHAT.map(c => ({ ...c, a: answerAnalysis(c.q, env) })));
  const setChat = (c) => ctx.setAn('reports', { chat: c });
  const ask = (e) => {
    e.preventDefault();
    const text = q.trim(); if (!text) return;
    const a = answerAnalysis(text, env) || { text: [tr('reports.i_answer_questions_on_p_dates_quality')] };
    if (a.traceId) ctx.setAn('reports', { traceId: a.traceId });
    setChat([...chat, { q: text, a }].slice(-12)); setQ('');
  };
  const decide = (i, verdict) => setChat(chat.map((c, k) => (k === i ? { ...c, verdict } : c)));
  const accept = async (i) => {
    const p = chat[i].a.proposal;
    const gone = proposalExpired(p, env);
    if (gone) { decide(i, tr('reports.proposal_expired')); return ctx.toast(gone); }
    if (p.review || (!p.project && R.real)) { decide(i, tr('reports.open_label', { label: chat[i].a.ref.label })); return ctx.go(...chat[i].a.ref.to); }
    if (p.demo || !R.real) { decide(i, 'accepted (demo · nothing written)'); return ctx.toast(tr('reports.demo_accepting_writes_a_new_revision_on')); }
    const row = ctx.store && (ctx.store.rows || []).find(r => r.id === ctx.store.openId); const c = row && latestCutoff(row);
    if (!c) return ctx.toast(tr('reports.open_a_saved_project_to_accept_the'));
    try {
      const nv = await ctx.store.api.saveVersion(c.id, { project: p.project, startDate: ctx.startDate, notes: p.title + ' accepted: ' + (p.cuts ? p.cuts.map(x => `${x.id} −${x.wd}`) : p.rows.map(x => x.id + ' ' + x.what)).join(', ') });
      decide(i, tr('reports.accepted_into', { label: nv.label })); await ctx.store.reload(); ctx.toast(tr('reports.crash_accepted_into', { label: nv.label }));
    } catch (err) { ctx.toast(err.message); }
  };
  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'column', flexGrow: 1, minHeight: 0 }} data-testid="agent-panel">
      <Head label={tr('reports.agent')} cap={tr('reports.answers_cite_their_source_edits_come')} />
      <div style={{ padding: '10px 14px 8px', display: 'flex', flexDirection: 'column', gap: 8, overflow: 'auto', minHeight: 0, flexGrow: 1 }}>
        {chat.map((c, i) => { const exp = c.a.proposal && !c.verdict ? proposalExpired(c.a.proposal, env) : null; return (
          <React.Fragment key={i}>
            <div style={{ alignSelf: 'flex-end', padding: '6px 11px', borderRadius: '10px 10px 2px 10px', background: 'var(--ink)', color: 'var(--on-ink, #F2F2F2)', fontSize: 12 }}>{c.q}</div>
            {c.a.proposal ? (
              <div style={{ border: '1.5px dashed var(--bad)', borderRadius: 10, background: 'var(--panel)', padding: '8px 11px', display: 'flex', flexDirection: 'column', gap: 5 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><span className="lbl" style={{ color: 'var(--bad-ink)' }}>{tr('reports.proposal')}</span><b style={{ fontSize: 12.5 }}>{c.a.proposal.title}</b><div style={{ flexGrow: 1 }} /><Tag kind={c.verdict && !exp ? 'ok' : 'warn'} style={{ height: 18, fontSize: 9.5 }}>{c.verdict || (exp ? tr('reports.proposal_expired') : tr('reports.nothing_changed_yet'))}</Tag></div>
                <div className="mono" style={{ display: 'grid', gridTemplateColumns: '50px minmax(0, 1fr) 44px', gap: '2px 8px', fontSize: 10.5, color: 'var(--text-2)' }}>
                  {(c.a.proposal.cuts || c.a.proposal.rows).map((x, k) => <React.Fragment key={x.id + k}><b>{x.id}</b><span style={{ fontFamily: 'inherit', fontSize: 11.5 }}>{x.name}</span><span style={{ textAlign: 'right' }}>{x.wd != null ? '−' + x.wd + ' wd' : x.after}</span></React.Fragment>)}
                </div>
                <span style={{ fontSize: 11.5, color: 'var(--text-2)' }}><Parts parts={c.a.proposal.summary} />{c.a.proposal.placeholder ? <Mark>{c.a.proposal.placeholder}</Mark> : null}</span>
                {exp ? <span data-state="expired" style={{ fontSize: 11.5, color: 'var(--bad-ink)' }}>{exp}</span> : null}
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  {c.a.ref ? <Ref ctx={ctx} to={c.a.ref.to}>{c.a.ref.label}</Ref> : null}<div style={{ flexGrow: 1 }} />
                  {c.verdict || exp ? null : <><button className="btn ghost sm" type="button" onClick={() => decide(i, 'rejected')}>{tr('reports.reject')}</button><button className="btn primary sm" type="button" onClick={() => accept(i)}>{tr('reports.accept')}</button></>}
                </div>
              </div>
            ) : (
              <div data-state={c.a.state} style={{ border: '1px solid ' + (c.a.state === 'parity-fail' ? '#C2410C' : '#E5E5E5'), borderRadius: '10px 10px 10px 2px', background: '#F7F7F7', padding: '8px 11px', display: 'flex', flexDirection: 'column', gap: 5 }}>
                <span style={{ fontSize: 12.5 }}><Parts parts={c.a.text} /></span>
                {c.a.warn ? <span style={{ fontSize: 11.5, color: 'var(--bad-ink)' }}>{c.a.warn}</span> : null}
                {c.a.meta ? <span className="mono" style={{ fontSize: 9.5, color: 'var(--muted)' }}>{c.a.meta}</span> : null}
                {c.a.ref ? <Ref ctx={ctx} to={c.a.ref.to}>{c.a.ref.label}</Ref> : null}
              </div>
            )}
          </React.Fragment>
        ); })}
      </div>
      <form onSubmit={ask} style={{ display: 'flex', gap: 6, padding: '0 14px 12px' }}>
        <input value={q} onChange={e => setQ(e.target.value)} aria-label={tr('reports.ask')} placeholder={tr('reports.ask_about_p80_quality_trace_a1220_crash')} data-testid="agent-ask" style={{ flexGrow: 1, minWidth: 0, height: 28, padding: '0 8px', borderRadius: 6, border: '1px solid var(--line-2)', background: 'var(--surface)', font: 'inherit', fontSize: 12 }} />
        <button className="btn ink sm" type="submit">{tr('reports.ask')}</button>
      </form>
    </div>
  );
}

// Print preview of one report page (sandboxed iframe); Print opens the browser dialog for Save as PDF.
function Preview({ ctx }) {
  const p = bag(ctx).preview;
  const ref = useRef(null);
  if (!p) return null;
  const close = () => ctx.setAn('reports', { preview: null });
  return (
    <div role="dialog" aria-modal="true" aria-label={tr('reports.print_preview')} data-testid="report-preview" onKeyDown={e => e.key === 'Escape' && close()}
      style={{ position: 'fixed', inset: 0, background: 'rgba(20,51,44,.45)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div className="panel" style={{ width: 'min(860px, 100%)', height: 'min(92vh, 1100px)', display: 'flex', flexDirection: 'column' }}>
        <Head label={tr('reports.print_preview')} cap={(PACKS.find(x => x.key === p.key) || {}).name}>
          <button className="btn sm" type="button" onClick={() => ref.current && ref.current.contentWindow && ref.current.contentWindow.print()}>{tr('reports.print')}</button>
          <button className="btn ghost sm" type="button" autoFocus onClick={close}>×</button>
        </Head>
        <iframe ref={ref} title={tr('reports.print_preview')} srcDoc={p.html} sandbox="allow-modals allow-same-origin" style={{ flexGrow: 1, border: 0, background: '#fff', borderRadius: '0 0 8px 8px' }} />
      </div>
    </div>
  );
}

export default function Reports({ ctx }) {
  const R = useReport(ctx);
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '330px minmax(0, 1fr) 430px', gap: 10, padding: '10px 14px 12px', height: '100%', minHeight: 640, boxSizing: 'border-box' }} data-testid="reports">
      <PackPanel ctx={ctx} R={R} />
      <NarrativePanel ctx={ctx} R={R} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minHeight: 0 }}>
        <TracePanel ctx={ctx} R={R} />
        <AgentPanel ctx={ctx} R={R} />
      </div>
      <Preview ctx={ctx} />
    </div>
  );
}
Reports.caption = () => <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>{tr('reports.generate_review_and_issue_every_finding')}</span>;
