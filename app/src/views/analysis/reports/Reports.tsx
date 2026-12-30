import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ChangeEvent, FormEvent, ReactElement, ReactNode } from 'react';
import { Head, Ref, Cite, download } from './bits.tsx';
import { Select, Input, Table, Th, Section, Fold, KpiBand, KpiTile, StatusPill } from '../../../design/ui/index.jsx';
import './reports.css';
import { useReport, useAccount } from './useReport.ts';
import type { ReportModel } from './useReport.ts';
import { draftsOf } from '../risk/Exposure.tsx';
import { PACKS, buildReport, trace as traceOf, svgOf, demoPackInputs } from '../../../analysis/reports/pack.ts';
import { sourceBlock, recentExports, buildPack, parityLabel } from '../../../analysis/reports/manifest.ts';
import { HALFSTEP_KIND } from '../../../analysis/forensics/halfStep.ts';
import { proposalExpired, answerAnalysis } from '../../../agent/analysisTools.ts';
import { scheduleApi } from '../../../agent/scheduleApi.ts';
import { latestCutoff } from '../../../projects/store.ts';
import { narrativeStore, narrativeRecord, toNarrative, narrativeBanners } from '../../../analysis/reports/narrativeStore.ts';
import { LAYOUT_IDS, COLUMNS, COLUMN_LABEL, PAPERS, loadLayout, saveLayout, normalizeLayout } from '../../../analysis/reports/layout.ts';
import { fmtDmyHm } from '../../../analysis/reports/plan.ts';
import { crashSlopes } from '../../../analysis/timecost/model.ts';
import { readRegister } from '../../../analysis/forensics/eot.ts';
import { rewriteNarrative } from '../../../analysis/reports/rewrite.ts';
import { resolveTemplate, templateStore, templateOf, GENERIC_TEMPLATE } from '../../../analysis/reports/cover.ts';
import { auditReport } from '../../../analysis/reports/audit.ts';
import { fmtLd } from '../../../analysis/reports/ldShare.ts';
import { tr } from '../../../i18n/index.js';
import { useUiMode } from '../../../workspace/shell/useUiMode.js';
import { fileStem } from '../../../util/fileStem.ts';
import SiteProgressSheetModal from '../../SiteProgressSheetModal.tsx';
import LiveReportPreview from './LiveReportPreview.tsx';
import { REPORT_CATEGORIES, loadStudio, saveStudio, studioDraft, studioOutline, type StudioDraft } from '../../../analysis/reports/studio.ts';
import { ReportComposition } from './ReportComposition.tsx';

export interface ReportDriverRow {
  id: string;
  name: string;
  checks: number;
  slipWd?: number | null;
  contribWd?: number | null;
  share?: number | null;
  ld?: number | null;
}

interface PackEntry {
  key: string;
  name: string;
  fmt: string;
  desc: string;
}

interface RecentExportEntry {
  ok?: boolean;
  name?: string;
  error?: string;
  report?: string;
  revision?: string;
  at: string;
}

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
const DEMO_ROWS: ReportDriverRow[] = [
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
const pctS = (x: number | null | undefined): string => (x == null ? tr('reports.not_run') : Math.round(x * 100) + '%');
const wdS = (x: number | null | undefined): string => (x == null ? '—' : x + ' working days');
const bag = (ctx: Record<string, any>): Record<string, any> => ctx.an.reports || {};
// The model rewrite of the drafted narrative, while it still matches the schedule it was made from; else null.
const rewriteOf = (b: Record<string, any>, R: ReportModel): Record<string, any> | null => (b.rewrite && b.rewrite.cid === (R.cid || null) && R.nar && b.rewrite.src === JSON.stringify(R.nar) ? b.rewrite : null);
const draftNar = (b: Record<string, any>, R: ReportModel): Record<string, any> | null | undefined => { const w = rewriteOf(b, R); return w ? w.nar : R.nar; };

// ---------------------------------------------------------------- report pack
// What each report needs before it can run → the missing-requirement message, or null.
const DEMO_REVS = ['rev 05', 'rev 06', 'rev 07'];
function needOf(key: string, R: ReportModel): string | null {
  if (!R.real) return null;
  if (!R.F) return tr('reports.needs_a_solving_schedule');
  if (key === 'forensic' && !R.F.attr) return tr('reports.needs_a_second_revision');
  if (key === 'risk' && !R.sim) return tr('reports.run_monte_carlo_first');
  return null;
}
// One label and its field. `group` when the row holds several controls, so the row itself is not a label.
const Row = ({ label, group, children }: { label?: ReactNode; group?: boolean; children?: ReactNode }): ReactElement => {
  const T = group ? 'div' : 'label';
  return <T className="rp-row"><span>{label}</span>{children}</T>;
};
// Schedule report layout (F46 default: DWTS P6 schedule). Edits live in the reports bag until Save layout.
function LayoutBox({ L, set, onSave }: { L: Record<string, any>; set: (patch: Record<string, unknown>) => void; onSave: () => void }): ReactElement {
  const up = (patch: Record<string, unknown>): void => set({ layout: normalizeLayout({ ...L, ...patch }) });
  const chk = (label: string, on: boolean, fn: (checked: boolean) => void, id: string): ReactElement => (
    <label key={id} className="rp-check"><input type="checkbox" data-testid={'layout-' + id} checked={on} onChange={e => fn(e.target.checked)} />{label}</label>
  );
  return (
    <Fold title={tr('reports.layout_title')} testid="layout-box">
      <Row label={tr('reports.layout_kind')}><Select data-testid="layout-id" value={L.id} onChange={(e: ChangeEvent<HTMLSelectElement>) => up({ id: e.target.value })} options={LAYOUT_IDS.map(k => ({ value: k, label: tr('reports.layout_' + k) }))} /></Row>
      <Row label={tr('reports.layout_logo_text')}><Input data-testid="layout-logo-text" value={L.logoText} onChange={(e: ChangeEvent<HTMLInputElement>) => up({ logoText: e.target.value })} /></Row>
      <Row label={tr('reports.layout_accent')}><Input data-testid="layout-accent" className="rp-color" type="color" value={L.accent} onChange={(e: ChangeEvent<HTMLInputElement>) => up({ accent: e.target.value })} /></Row>
      <Row label={tr('reports.layout_client')}><Input data-testid="layout-client" value={L.client} onChange={(e: ChangeEvent<HTMLInputElement>) => up({ client: e.target.value, header: { ...L.header, client: !!e.target.value } })} /></Row>
      <Row group label={tr('reports.layout_columns')}><div className="rp-checks">{COLUMNS.map(c => chk(COLUMN_LABEL[c], L.columns.includes(c), on => up({ columns: on ? [...L.columns, c] : L.columns.filter((k: string) => k !== c) }), 'col-' + c))}</div></Row>
      <Row group label={tr('reports.layout_paper')}>
        <div className="rp-pair">
          <Select data-testid="layout-paper" aria-label={tr('reports.layout_paper')} value={L.paper} onChange={(e: ChangeEvent<HTMLSelectElement>) => up({ paper: e.target.value })} options={[...PAPERS]} />
          <Select data-testid="layout-rows" aria-label={tr('reports.layout_rows')} value={L.rowsPerPage} onChange={(e: ChangeEvent<HTMLSelectElement>) => up({ rowsPerPage: +e.target.value })} options={[...new Set([20, 30, 40, 60, 80, L.rowsPerPage])].sort((a, b) => a - b)} />
        </div>
      </Row>
      <Row group>
        <div className="rp-checks">
          {chk(tr('reports.layout_group'), L.groupBy === 'wbs', on => up({ groupBy: on ? 'wbs' : 'none' }), 'group')}
          {chk(tr('reports.layout_crit'), L.critRed, on => up({ critRed: on }), 'crit')}
          {chk(tr('reports.layout_parity'), L.footerParity, on => up({ footerParity: on }), 'parity')}
        </div>
      </Row>
      <Row group>
        <div className="rp-pair">
          <button className="btn sm" type="button" data-testid="layout-save" onClick={onSave}>{tr('reports.layout_save')}</button>
          <button className="btn ghost sm" type="button" data-testid="layout-reset" onClick={() => set({ layout: normalizeLayout(null) })}>{tr('reports.layout_reset')}</button>
        </div>
      </Row>
    </Fold>
  );
}
// Cover page and report template (US-RP01): stored with the project (records of the open version, carried into every new
// version), per project or per recipient; the generic EPCI template applies until one is saved.
function TemplateBox({ ctx, R, b, set, tpl, tplApi, cover, setCover }: { ctx: Record<string, any>; R: ReportModel; b: Record<string, any>; set: (patch: Record<string, unknown>) => void; tpl: Record<string, any>; tplApi: Record<string, any> | null; cover: boolean; setCover: (value: boolean) => void }): ReactElement {
  const [draft, setDraft] = useState<{ client: string; accent: string; coverNote: string; scope: string } | null>(null);
  const recipient = String(b.recipient || '').trim();
  const d = draft || { client: tpl.client, accent: tpl.accent, coverNote: tpl.coverNote, scope: tpl.source === 'recipient' ? 'recipient' : 'project' };
  const upd = (patch: Partial<{ client: string; accent: string; coverNote: string; scope: string }>): void => setDraft({ ...d, ...patch });
  const scope = d.scope === 'recipient' && recipient ? 'recipient' : 'project';
  const onSave = (): void => {
    if (!tplApi) { ctx.toast(tr('reports.template_demo')); return; }
    const r = tplApi.save(templateOf({ ...d, scope, recipient, logo: b.logo || tpl.logo }, { by: R.who && R.who.author }));
    if (r.error) { ctx.toast(r.error); return; }
    setDraft(null); set({ tplRev: (b.tplRev || 0) + 1 });
    ctx.toast(tr('reports.template_saved', { scope: scope === 'recipient' ? tr('reports.template_scope_recipient', { name: recipient }) : tr('reports.template_scope_project') }));
  };
  return (
    <Fold title={tr('reports.template_title')} testid="template-box">
      <Row label={tr('reports.template_cover')}><span className="rp-check"><input type="checkbox" data-testid="template-cover" checked={cover} onChange={e => setCover(e.target.checked)} />{tr('reports.template_cover_on')}</span></Row>
      <Row label={tr('reports.template_scope')}>
        <Select data-testid="template-scope" value={scope} onChange={(e: ChangeEvent<HTMLSelectElement>) => upd({ scope: e.target.value })} options={[{ value: 'project', label: tr('reports.template_scope_project') }, { value: 'recipient', label: tr('reports.template_scope_recipient', { name: recipient || '—' }), disabled: !recipient }]} />
      </Row>
      <Row label={tr('reports.layout_client')}><Input data-testid="template-client" value={d.client} onChange={(e: ChangeEvent<HTMLInputElement>) => upd({ client: e.target.value })} /></Row>
      <Row label={tr('reports.layout_accent')}><Input data-testid="template-accent" className="rp-color" type="color" value={d.accent || GENERIC_TEMPLATE.accent} onChange={(e: ChangeEvent<HTMLInputElement>) => upd({ accent: e.target.value })} /></Row>
      <Row label={tr('reports.template_note')}><Input data-testid="template-note" value={d.coverNote} onChange={(e: ChangeEvent<HTMLInputElement>) => upd({ coverNote: e.target.value })} /></Row>
      <div className="rp-pair rp-tplsave">
        <button className="btn sm" type="button" data-testid="template-save" onClick={onSave}>{tr('reports.template_save')}</button>
        <span data-testid="template-source">{tr('reports.template_source', { source: tr('reports.template_src_' + tpl.source, { name: tpl.recipient }) })}</span>
      </div>
    </Fold>
  );
}
const reportNoteKey = (R: ReportModel, ctx: Record<string, any>): string => String(R.cid ?? ctx.meta?.name ?? 'demo');

type StudioDocs = Record<string, StudioDraft>;
type StudioEdit = (key: string, patch: Partial<StudioDraft>) => void;
function reportInputs(ctx: Record<string, any>, R: ReportModel, b: Record<string, any>, L: Record<string, any>, tpl: Record<string, any>, studioDocs: StudioDocs, coverTemplates?: unknown[]): Record<string, any> {
  const st = R.st;
  const notes = b.reportNotes?.[reportNoteKey(R, ctx)] || {};
  const nearCriticalDays = b.nearCriticalDays;
  if (!R.real) {
    const project = ctx.E.datasets.construction(), meta = { name: 'Riverside · 30', rev: 'rev 07', dataDate: '15/10/2024 08:00', startDate: '2024-07-01' };
    const X = demoPackInputs(ctx.E, project, meta.startDate);
    return { project, meta, ...X, nar: DEMO_NAR, rows: DEMO_ROWS, st, layout: L, logo: b.logo, base: 'demo', notes, studioDocs, nearCriticalDays, template: b.cover === false ? null : tpl, recipient: b.recipient, block: (ids: string[]) => sourceBlock({ projectCode: 'RIV30', meta, parity: { state: 'passed' }, activityIds: ids as any, now: st.at }) };
  }
  const newest = (kind: string): Record<string, any> | null => { try { return ctx.store.api.loadRecords(R.cid, kind).sort((x: { at?: string }, y: { at?: string }) => String(x.at).localeCompare(String(y.at))).pop() || null; } catch { return null; } };
  return { project: ctx.project, meta: R.meta, F: R.F, sim: R.sim, mitigation: R.mitigation, nar: draftNar(b, R), rows: R.rows, st, notes, studioDocs, coverTemplates, nearCriticalDays, recipient: b.recipient, logo: b.logo, layout: L, template: b.cover === false ? null : tpl, register: R.register, thresholds: R.thresholds,
    base: fileStem(ctx.meta.name) + '-' + String(ctx.meta.rev).replace(/\W+/g, ''),
    block: (ids: string[]) => sourceBlock({ projectCode: R.row && R.row.code, meta: R.meta, parity: ctx.parity, activityIds: ids as any, now: st.at }),
    ldDrafts: draftsOf(ctx), halfStep: R.cid ? newest(HALFSTEP_KIND) : null, tia: R.cid ? newest('tia-analysis') : null, windows: R.windows,
    eot: R.eot };
}

function PackPanel({ ctx, R, studioDocs, edit, stored }: { ctx: Record<string, any>; R: ReportModel; studioDocs: StudioDocs; edit: StudioEdit; stored: boolean }): ReactElement {
  const b = bag(ctx);
  const pick: string = b.pack || 'exec';
  const newUi = useUiMode() === 'new';
  const [recent, setRecent] = useState<RecentExportEntry[]>(() => recentExports().list());
  const [query, setQuery] = useState('');
  const draft = studioDocs[pick] || studioDraft({ notes: b.reportNotes?.[reportNoteKey(R, ctx)]?.[pick] });
  const need = needOf(pick, R) || (pick === 'schedule' && draft.from && draft.to && draft.from > draft.to ? 'End date must be on or after the start date.' : null);
  const sel: string[] = b.packSel || [];
  const logoRef = useRef<HTMLInputElement | null>(null);
  const group = useId();
  const set = (patch: Record<string, unknown>): void => ctx.setAn('reports', patch);
  const st = R.st;
  const L = b.layout || loadLayout();
  const tplApi = R.real && R.cid && ctx.store && ctx.store.api && ctx.store.api.loadRecords ? templateStore(ctx.store.api, R.cid) : null;
  const coverTemplates = tplApi?.list() || [];
  const tpl = resolveTemplate(coverTemplates, draft.recipient);
  const acct = useAccount();
  const inputs = (): Record<string, any> => reportInputs(ctx, R, b, L, tpl, studioDocs, coverTemplates);
  const outline = useMemo(() => {
    if (need || pick === 'workbook' || pick === 'schedule') return [];
    const r = buildReport(pick, { ...reportInputs(ctx, R, b, L, tpl, {}), template: null, notes: {} });
    return r.ok && typeof r.data === 'string' ? studioOutline(r.data) : [];
  }, [pick, need, R.F, R.sim, R.mitigation, R.cid, b.rewrite, b.nearCriticalDays]); // eslint-disable-line react-hooks/exhaustive-deps
  const errText = (r: { code?: string }): string => (r.code === 'needs-prev' ? tr('reports.needs_a_second_revision') : r.code === 'needs-sim' ? tr('reports.run_monte_carlo_first') : tr('reports.the_schedule_does_not_solve', { error: R.error || '' }));
  const generate = (): void => {
    if (!R.real) { ctx.toast(tr('reports.demo_open_your_own_project_to_generate')); return; }
    const r: Record<string, any> = buildReport(pick, inputs());
    if (!r.ok) { ctx.toast(errText(r)); return; }
    download(r.name, r.type === 'text/html' ? r.data : new Blob([r.data], { type: r.type }), r.type);
    auditReport({ report: pick, name: r.name, format: r.type === 'text/html' ? 'html' : 'xlsx', project: (R.row && R.row.code) || ctx.meta.name, revision: ctx.meta.rev });
    setRecent(recentExports().add({ report: pick, name: r.name, projectCode: (R.row && R.row.code) || ctx.meta.name, revision: ctx.meta.rev, parity: parityLabel(ctx.parity) }));
    const found = (PACKS as PackEntry[]).find(p => p.key === pick);
    ctx.toast(tr('reports.generated', { name: found ? found.name : pick }));
  };
  const pack = (): void => {
    if (!R.real) { ctx.toast(tr('reports.demo_open_your_own_project_to_generate')); return; }
    if (!sel.length) { ctx.toast(tr('reports.tick_reports_for_the_pack')); return; }
    const keys = (PACKS as PackEntry[]).map(p => p.key).filter(k => sel.includes(k));
    const pk = buildPack(keys, inputs());
    download(pk.name, new Blob([pk.data], { type: 'application/zip' }), 'application/zip');
    auditReport({ report: 'pack', name: pk.name, format: 'zip', project: (R.row && R.row.code) || ctx.meta.name, revision: ctx.meta.rev });
    setRecent(recentExports().add({ report: 'pack', name: pk.name, projectCode: (R.row && R.row.code) || ctx.meta.name, revision: ctx.meta.rev, parity: pk.manifest.parity }));
    ctx.toast(pk.failed.length ? tr('reports.pack_built_with_failures', { n: keys.length - pk.failed.length, failed: pk.failed.map((k: string) => ((PACKS as PackEntry[]).find(p => p.key === k) || { name: k }).name).join(', ') }) : tr('reports.pack_built', { n: keys.length }));
  };
  const preview = (): void => {
    const r: Record<string, any> = buildReport(pick, inputs());
    if (!r.ok) { ctx.toast(errText(r)); return; }
    if (r.type !== 'text/html') { ctx.toast(tr('reports.no_preview_for_workbook')); return; }
    set({ preview: { key: pick, html: r.data } });
  };
  // PDF: rendered on the server (headless Chromium, vector charts kept) when signed in to an organisation; the browser's own
  // print-to-PDF (the preview's Print button) is the fallback when the server cannot, or nobody is signed in.
  const pdf = async (): Promise<void> => {
    if (!R.real) { ctx.toast(tr('reports.demo_open_your_own_project_to_generate')); return; }
    const r: Record<string, any> = buildReport(pick, inputs());
    if (!r.ok) { ctx.toast(errText(r)); return; }
    if (r.type !== 'text/html') { ctx.toast(tr('reports.pdf_xlsx')); return; }
    const info = { report: pick, project: (R.row && R.row.code) || ctx.meta.name, revision: ctx.meta.rev };
    const fall = (why: string): void => { set({ preview: { key: pick, html: r.data } }); ctx.toast(tr('reports.pdf_fallback', { reason: why })); auditReport({ ...info, name: r.name.replace(/\.html$/, '.pdf'), format: 'pdf', via: 'print' }); };
    if (!acct.org) { fall(tr('reports.pdf_signed_out')); return; }
    try {
      const resp = await fetch('/api/orgs/' + encodeURIComponent(acct.org.id) + '/reports/pdf', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ html: r.data, name: r.name }) });
      if (!resp.ok) { const j = await resp.json().catch(() => null); fall((j && j.error) || 'HTTP ' + resp.status); return; }
      const blob = await resp.blob(), name = r.name.replace(/\.html$/, '.pdf');
      download(name, blob, 'application/pdf');
      auditReport({ ...info, name, format: 'pdf', via: 'server' });
      ctx.toast(tr('reports.pdf_server_done', { name }));
    } catch (e) { fall(e instanceof Error ? e.message : String(e)); }
  };
  const chart = (): void => {
    const r = buildReport(pick, inputs());
    const svg = r.ok && typeof r.data === 'string' ? new DOMParser().parseFromString(r.data, 'text/html').querySelector('figure svg') : null;
    const s = svg ? svgOf({ querySelector: () => svg }) : null;
    if (!s) { ctx.toast(tr('reports.no_chart_on_this_screen_open_a_chart')); return; }
    download('chart.svg', s, 'image/svg+xml');
    auditReport({ report: 'chart', name: 'chart.svg', format: 'svg', project: (R.row && R.row.code) || ctx.meta.name, revision: ctx.meta.rev });
  };
  const onLogo = (e: ChangeEvent<HTMLInputElement>): void => {
    const f = e.target.files && e.target.files[0]; e.target.value = '';
    if (!f) return;
    const r = new FileReader();
    r.onload = () => {
      const logo = studioDraft({ logo: String(r.result) }).logo;
      if (logo) edit(pick, { logo, logoName: f.name });
      else ctx.toast('Choose a supported image under 300 KB.');
    };
    r.readAsDataURL(f);
  };
  return (
    <div className="rp-col" data-screen={newUi ? 'S05' : undefined}>
      <Section title="Report Studio" actions={<StatusPill tone={st.parityOk ? 'ok' : 'warn'}>{tr('reports.parity_2', { v0: st.parityOk ? 'passed' : tr('reports.not_passed') })}</StatusPill>}>
        {newUi ? <div className="cs-health-def" data-testid="rpt-health-def" data-feature="CSP17" style={{ margin: '0 0 8px' }}>{tr('ws.cs.health_def')}</div> : null}
        <div className="rp-pad"><Row label={tr('reports.revision')}>
          <Select data-testid="pack-revision" value={R.real ? R.cid || '' : DEMO_REVS[DEMO_REVS.length - 1]} onChange={(e: ChangeEvent<HTMLSelectElement>) => {
            if (!R.real || !R.row) { ctx.toast(tr('reports.demo_revision')); return; }
            const cutoff = R.cuts?.find(c => String(c.id) === e.target.value);
            if (cutoff) ctx.store.open(R.row, cutoff.id);
          }}
            options={R.real ? (R.cuts || []).map(c => ({ value: c.id, label: c.label + ' · ' + c.cutoff_date })) : DEMO_REVS} />
        </Row></div>
        <div className="rp-library-search"><input type="search" aria-label="Find report templates" placeholder="Find a report" data-testid="studio-template-search" value={query} onChange={e => setQuery(e.target.value)} /></div>
        <div className="rp-packlist" role="radiogroup" aria-label="Report templates">
          {Object.entries(REPORT_CATEGORIES).map(([category, keys]) => {
            const templates = (PACKS as PackEntry[]).filter(p => (keys as readonly string[]).includes(p.key) && [category, p.name, p.desc].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
            return templates.length ? <div key={category} role="group" aria-label={category}><h3 className="rp-library-category">{category}</h3>{templates.map(p => {
            const on = p.key === pick, missing = needOf(p.key, R);
            const act = !missing ? null
              : !R.F ? { id: 'data', label: tr('reports.open_data'), fn: () => ctx.go('data') }
              : p.key === 'risk' ? { id: 'risk', label: tr('reports.open_risk'), fn: () => ctx.go('risk') }
              : p.key === 'forensic' ? { id: 'forensic', label: tr('reports.open_versions'), fn: () => ctx.go('projects') }
              : null;
            return (
              <label key={p.key} data-testid={'pack-' + p.key} className={'rp-pack' + (on ? ' on' : '')}>
                <input type="radio" name={group} aria-label={p.name} checked={on} onChange={() => set({ pack: p.key })} onKeyDown={e => e.key === 'Enter' && set({ pack: p.key })} />
                <b>{p.name}</b>
                <span className="rp-small">{p.fmt}</span>
                <input type="checkbox" data-testid={'pack-tick-' + p.key} aria-label={tr('reports.include_in_pack', { name: p.name })} checked={sel.includes(p.key)} onChange={e => set({ packSel: e.target.checked ? [...sel, p.key] : sel.filter(k => k !== p.key) })} />
                <span className="rp-small rp-span">{p.desc}</span>
                {missing ? (
                  <span className="rp-small rp-span rp-bad" data-testid={'pack-need-' + p.key} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <span>{missing}</span>
                    {act ? <button type="button" className="btn ghost sm" data-testid={'pack-action-' + act.id} onClick={e => { e.preventDefault(); e.stopPropagation(); act.fn(); }}>{act.label}</button> : null}
                  </span>
                ) : null}
              </label>
            );
          })}</div> : null;
          })}
          {query.trim() && !(PACKS as PackEntry[]).some(p => Object.entries(REPORT_CATEGORIES).some(([category, keys]) => (keys as readonly string[]).includes(p.key) && [category, p.name, p.desc].join(' ').toLowerCase().includes(query.trim().toLowerCase()))) ? <p className="rp-empty">No matching templates.</p> : null}
        </div>
        <div className="rp-scroll" data-testid="pack-scroll">
          <div className="rp-pad rp-top">
            <Row label={tr('reports.recipient_2')}><Input value={draft.recipient} placeholder={tr('reports.recipient')} onChange={(e: ChangeEvent<HTMLInputElement>) => edit(pick, { recipient: e.target.value })} /></Row>
            <Row group label={tr('reports.logo')}><button type="button" className="btn sm rp-logo" onClick={() => (draft.logo ? edit(pick, { logo: '', logoName: '' }) : logoRef.current && logoRef.current.click())}>{draft.logo ? draft.logoName + ' · remove' : tr('reports.add_logo_generic_template')}</button></Row>
            <input ref={logoRef} type="file" accept="image/*" aria-label={tr('reports.logo')} hidden onChange={onLogo} />
          </div>
          {pick === 'critical' ? <div className="rp-pad"><Row label={tr('timecost.near_critical_threshold')}>
            <Select data-testid="pack-near-critical" value={String(b.nearCriticalDays ?? 10)}
              onChange={(e: ChangeEvent<HTMLSelectElement>) => set({ nearCriticalDays: Number(e.target.value) })}
              options={['5', '10', '20', '30']} />
          </Row></div> : null}
          {pick !== 'workbook' ? <ReportComposition report={pick} draft={draft} parts={outline} update={patch => edit(pick, patch)} stored={stored} /> : null}
          {pick !== 'workbook' ? <Fold title={tr('gs.notes')} defaultOpen={false} testid="pack-authored-notes">
            <label className="rp-pad"><span>{tr('gs.notes')}</span>
              <textarea rows={3} maxLength={4000} data-testid="pack-authored-note" value={draft.notes}
                onChange={e => edit(pick, { notes: e.target.value })} />
            </label>
          </Fold> : null}
          {pick === 'schedule' ? <LayoutBox L={L} set={set} onSave={() => { try { saveLayout(L); ctx.toast(tr('reports.layout_saved')); } catch { /* storage blocked */ } }} /> : null}
          {pick !== 'workbook' ? <TemplateBox key={(tpl.id || 'g') + (b.tplRev || 0) + draft.recipient} ctx={ctx} R={R} b={{ ...b, recipient: draft.recipient, logo: draft.logo }} set={set} tpl={tpl} tplApi={tplApi} cover={draft.cover ?? b.cover !== false} setCover={value => edit(pick, { cover: value })} /> : null}
          {ctx.project ? <Fold title="Site progress worksheet" defaultOpen={false} testid="studio-site-progress"><SiteProgressSheetModal app={ctx.app || ctx} project={ctx.project} cpm={ctx.cpm} startISO={ctx.startDate} onToast={ctx.toast} testidPrefix="rpt-progress-xlsx" /></Fold> : null}
          <Fold title={tr('reports.footer_stamp_every_page')} meta={st.revision} defaultOpen={false}>
            <dl className="rp-stampbox">
              <dt>{tr('reports.revision')}</dt><dd>{st.revision}</dd>
              <dt>{tr('reports.data_date')}</dt><dd>{st.dataDate}</dd>
              <dt>{tr('reports.parity')}</dt><dd className={st.parityOk ? 'rp-ok' : 'rp-bad'}>{st.parity}</dd>
              <dt>{tr('reports.version')}</dt><dd>{st.version}</dd>
              <dt>{tr('reports.generated_2')}</dt><dd>{st.generated}</dd>
              <dt>{tr('reports.prepared_by')}</dt><dd data-testid="stamp-author">{st.author || '—'}</dd>
            </dl>
          </Fold>
          {!newUi ? (
          <Fold title={tr('reports.recent_exports')} meta={recent.length || tr('reports.no_exports_yet')} defaultOpen={false} testid="pack-recent">
            {recent.slice(0, 5).map((e, i) => (
              <div key={i} className={'rp-recent' + (e.ok ? '' : ' rp-bad')}>
                <span title={e.ok ? e.name : e.error}>{e.ok ? e.name : e.report + ' · ' + e.error}</span><span>{e.revision} · {fmtDmyHm(Date.parse(e.at))}</span>
              </div>
            ))}
          </Fold>
          ) : null}
        </div>
        <div className="rp-bar">
          <button className="btn primary sm" type="button" data-testid="pack-generate" disabled={!!need} title={need || undefined} onClick={generate}>{pick === 'workbook' ? 'Export XLSX' : 'Export HTML'}</button>
          <button className="btn sm" type="button" data-testid="pack-build" onClick={pack}>Export ZIP ({sel.length})</button>
          <button className="btn sm" type="button" data-testid="pack-preview" disabled={!!need || pick === 'workbook'} onClick={preview}>{tr('reports.print_preview')}</button>
          <button className="btn sm" type="button" data-testid="pack-pdf" title={tr('reports.pdf_title')} disabled={!!need || pick === 'workbook'} onClick={pdf}>{tr('reports.pdf_button')}</button>
          <details className="rp-more" onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) e.currentTarget.open = false; }} onKeyDown={e => { if (e.key === 'Escape') e.currentTarget.open = false; }}>
            <summary className="btn ghost sm" aria-label={tr('ws.rpt.more')} title={tr('ws.rpt.more')}><svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true"><circle cx="2.5" cy="6" r="1" /><circle cx="6" cy="6" r="1" /><circle cx="9.5" cy="6" r="1" /></svg></summary>
            <div onClick={e => { const p = e.currentTarget.parentElement as HTMLDetailsElement | null; if (p) p.open = false; }}><button className="btn ghost sm" type="button" onClick={chart}>{tr('reports.chart_svg')}</button></div>
          </details>
        </div>
      </Section>
    </div>
  );
}

// ---------------------------------------------------------------- draft narrative
function NarrativePanel({ ctx, R }: { ctx: Record<string, any>; R: ReportModel }): ReactElement {
  const b = bag(ctx);
  const set = (patch: Record<string, unknown>): void => ctx.setAn('reports', patch);
  const [, bump] = useState(0);
  const rev = ctx.meta.rev;
  // Real project: the narrative row of the open version lives in the Projects store (localStorage), locked once issued.
  const ns = R.real && R.cid && ctx.store && ctx.store.api && ctx.store.api.loadRecords ? narrativeStore(ctx.store.api, R.cid) : null;
  const rec = ns ? ns.read() : null;
  const frozen = !!(rec && (rec.status === 'reviewed' || rec.status === 'issued'));
  const rw = R.real ? rewriteOf(b, R) : b.rewrite && b.rewrite.demo ? b.rewrite : null;
  const nar: Record<string, any> | null | undefined = frozen ? toNarrative(rec) : R.real ? (rw ? rw.nar : R.nar) : rw ? rw.nar : DEMO_NAR;
  const rows: ReportDriverRow[] = (R.real ? (R.rows as ReportDriverRow[] | undefined) : DEMO_ROWS) || [];
  const when = (iso: string | undefined): string => fmtDmyHm(Date.parse(iso || ''));
  const reviewed = ns ? (frozen && rec ? { at: when(rec.reviewedAt || undefined) } : null) : b.reviewed && b.reviewed.rev === rev ? b.reviewed : null;
  const issued = rec && rec.status === 'issued' ? { at: when(rec.issuedAt || undefined) } : null;
  const discarded = ns ? !!rec && rec.status === 'discarded' : b.discarded === rev;
  const draftRec = () => narrativeRecord(draftNar(b, R) as any, { cid: R.cid || undefined, rev, ranAt: R.collected ? R.collected.ranAt : {} });
  const write = (fn: () => void, msg?: string): void => { try { fn(); bump(n => n + 1); if (msg) ctx.toast(msg); } catch (err) { ctx.toast(err instanceof Error ? err.message : String(err)); } };
  const onDiscard = (): void => (ns ? write(() => ns.discard(draftRec())) : set({ discarded: rev, reviewed: null }));
  const onAgain = (): void => (ns ? write(() => ns.remove()) : set({ discarded: null }));
  const onReview = (): void => {
    if (ns) { write(() => ns.review(draftRec()), tr('reports.narrative_marked_reviewed')); return; }
    const d = new Date(); const p2 = (n: number): string => String(n).padStart(2, '0'); set({ reviewed: { rev, at: p2(d.getDate()) + '/' + p2(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes()) } }); ctx.toast(tr('reports.narrative_marked_reviewed'));
  };
  const onIssue = (): void => (ns ? write(() => ns.issue(), tr('reports.narrative_issued')) : set({ issuedDemo: rev }));
  // Demo: mock states — reviewed shows a stale Monte Carlo source, Issue locks the mock narrative.
  const banners: Array<{ kind: string; at?: string | null; by?: string | null; sources?: string[] }> = ns ? narrativeBanners(rec, { ranAt: R.collected ? R.collected.ranAt : {}, live: draftNar(b, R) as any })
    : discarded ? [] : b.issuedDemo === rev ? [{ kind: 'issued', at: reviewed ? reviewed.at : '', by: 'planner' }, { kind: 'stale', sources: ['Monte Carlo'] }]
    : reviewed ? [{ kind: 'stale', sources: ['Monte Carlo'] }] : [{ kind: 'review' }];
  const issuedNow = issued || (!ns && b.issuedDemo === rev ? { at: reviewed ? reviewed.at : '' } : null);
  const [busy, setBusy] = useState(false);
  const mc = ctx.modelChat;
  const onRewrite = async (): Promise<void> => {
    if (!mc) { ctx.toast(tr('reports.rewrite_connect_a_model')); return; }
    setBusy(true);
    try {
      const r = await rewriteNarrative((R.real ? R.nar : DEMO_NAR) as any, mc.chat);
      set({ rewrite: { cid: R.cid || null, src: R.real ? JSON.stringify(R.nar) : 'demo', demo: !R.real, nar: r.nar, model: mc.name, changed: r.changed.length, kept: r.kept.length } });
      ctx.toast(tr('reports.rewrite_done', { changed: r.changed.length, kept: r.kept.length }));
    } catch (err) { ctx.toast(tr('reports.rewrite_failed', { error: err instanceof Error ? err.message : String(err) })); }
    setBusy(false);
  };
  return (
    <div className="rp-col">
      <Section title={tr('reports.draft_narrative')} meta={tr('reports.executive_summary', { rev })} actions={issuedNow ? <StatusPill tone="ok">{tr('reports.issued_at', { at: issuedNow.at })}</StatusPill> : reviewed ? <StatusPill tone="ok">{tr('reports.reviewed', { at: reviewed.at })}</StatusPill> : <StatusPill tone="warn">{tr('reports.review_before_issue')}</StatusPill>}>
        {banners.map(bn => (
          <p key={bn.kind} data-testid={'banner-' + bn.kind} className={'rp-banner ' + bn.kind}>
            {bn.kind === 'review' ? tr('reports.banner_review') : bn.kind === 'issued' ? tr('reports.banner_issued', { at: bn.at && bn.at.includes('T') ? fmtDmyHm(Date.parse(bn.at)) : bn.at, by: bn.by || '' })
              : tr('reports.banner_stale', { sources: (bn.sources || []).map(x => (x === 'schedule' ? tr('reports.the_schedule') : x)).join(', ') })}
          </p>
        ))}
        {discarded || !nar ? (
          <div className="rp-doc">
            <p>{nar ? tr('reports.draft_discarded') : tr('reports.the_schedule_does_not_solve', { error: R.error })}</p>
            {nar ? <button className="btn sm" type="button" onClick={onAgain}>{tr('reports.draft_again')}</button> : null}
          </div>
        ) : (
          <article className="rp-doc" data-testid="narrative">
            <h2>{nar.title}</h2>
            {nar.sections.map((s: { label: string; lines: Array<{ text: string; cite: string; status?: string }> }) => (
              <React.Fragment key={s.label}><h3>{s.label}</h3>
                <p>{s.lines.map((l, i) => <React.Fragment key={i}>{i ? ' ' : ''}{l.text}<Cite>{l.cite}{/ not run$/.test(l.cite) ? '' : ' · ' + (l.status || 'run')}</Cite></React.Fragment>)}</p>
              </React.Fragment>
            ))}
            <h3>{tr('reports.activities_driving_quality_delay_and')}<Cite>{tr('reports.trace', { rev })}</Cite></h3>
            <Drivers ctx={ctx} rows={rows} slip={R.real ? tr('reports.slip') : tr('reports.slip_w6')} ldTestid="narrative-ld" />
          </article>
        )}
        <div className="rp-stamp">
          <span>{R.st.rev}</span><span>DD {R.st.dataDate}</span><span className={R.st.parityOk ? 'rp-ok' : 'rp-bad'}>{tr('reports.parity_2', { v0: R.st.parityOk ? 'passed' : tr('reports.not_passed') })}</span><span>{R.st.version}</span><span>{tr('reports.generated_3', { generated: R.st.generated })}</span><i /><span>p 1/2</span>
        </div>
        <div className="rp-bar">
          <span className="rp-small" data-testid="rewrite-note">{rw ? tr('reports.rewritten_by', { model: rw.model, changed: rw.changed, kept: rw.kept }) : tr('reports.model_rewrite_keeps_every_citation')}</span>
          <i />
          {issuedNow ? <span className="rp-small" data-testid="narrative-locked">{tr('reports.issued_and_locked')}</span> : <>
            <button className="btn ghost sm" type="button" onClick={onDiscard}>{tr('reports.discard')}</button>
            {rw ? <button className="btn ghost sm" type="button" data-testid="rewrite-undo" onClick={() => set({ rewrite: null })}>{tr('reports.use_drafted_text')}</button> : null}
            <button className="btn sm" type="button" data-testid="rewrite-model" disabled={busy || frozen || discarded} title={mc ? mc.name : tr('reports.rewrite_connect_a_model')} onClick={onRewrite}>{busy ? tr('reports.rewriting') : tr('reports.rewrite_with_model')}</button>
            {reviewed ? <button className="btn primary sm" type="button" data-testid="narrative-issue" onClick={onIssue}>{tr('reports.issue')}</button>
              : <button className="btn primary sm" type="button" disabled={discarded} onClick={onReview}>{tr('reports.mark_reviewed')}</button>}
          </>}
        </div>
      </Section>
    </div>
  );
}

// The activities a report leans on, shared by the narrative and the Trace screen. A row, or its ID button by keyboard, opens the trace.
export function Drivers({ ctx, rows, slip, ldTestid }: { ctx: Record<string, any>; rows: ReportDriverRow[]; slip: string; ldTestid?: string }): ReactElement {
  const pick = (id: string): void => ctx.setAn('reports', { traceId: id });
  return (
    <Table label={tr('reports.activities_driving_quality_delay_and')} className="rp-drivers">
      <colgroup><col style={{ width: 62 }} /><col /><col style={{ width: 92 }} /><col style={{ width: 66 }} /><col style={{ width: 70 }} /><col style={{ width: 100 }} /></colgroup>
      <thead><tr><Th>ID</Th><Th>{tr('reports.activity')}</Th><Th num>{tr('reports.checks_failed')}</Th><Th num title={slip}>{slip}</Th><Th num>{tr('reports.ld_share')}</Th><Th num>{tr('reports.exposure_share')}</Th></tr></thead>
      <tbody>
        {rows.map(r => (
          <tr key={r.id} onClick={() => pick(r.id)}>
            <td><button type="button" className="lnk">{r.id}</button></td><td title={r.name}>{r.name}</td><td className="num">{r.checks}</td><td className="num">{wdS(r.contribWd ?? r.slipWd)}</td><td className="num" data-testid={ldTestid}>{r.ld == null ? '—' : fmtLd(r.ld)}</td><td className="num">{pctS(r.share)}</td>
          </tr>
        ))}
      </tbody>
    </Table>
  );
}

// ---------------------------------------------------------------- activity trace
export function TracePanel({ ctx, R }: { ctx: Record<string, any>; R: ReportModel }): ReactElement {
  const b = bag(ctx);
  const id = b.traceId || (R.real ? R.rows && R.rows[0] && R.rows[0].id : 'A1220');
  const t: Record<string, any> | null = R.real ? (R.F && id ? traceOf(ctx.project, R.meta, R.F, R.sim, id) : null) : DEMO_TRACE;
  const cites: string[] = R.real ? ['DCMA · ' + ctx.meta.rev, R.F && R.F.prevLabel ? 'CPM · ' + R.F.prevLabel + '→' + ctx.meta.rev.replace(/^rev /, '') : tr('reports.cpm_no_earlier_revision'), R.sim ? tr('reports.criticality', { rev: ctx.meta.rev }) : tr('reports.risk_not_run')] : t!.cites;
  const opens: ReadonlyArray<readonly [string, () => void]> = [[tr('reports.gantt'), () => ctx.go('gantt')], [tr('reports.dcma_list'), () => ctx.go('assurance', 'quality')], [tr('reports.diff'), () => ctx.go('forensics', 'compare')], [tr('reports.risk'), () => ctx.go('risk', 'results')]];
  return (
    <Section testid="trace-panel" title={tr('reports.activity_trace')} meta={t ? <><b>{t.id}</b> {t.name}</> : null} actions={R.real && ctx.project ? (
      <Select quiet className="rp-pick" aria-label={tr('reports.activity_trace')} value={id || ''} onChange={(e: ChangeEvent<HTMLSelectElement>) => ctx.setAn('reports', { traceId: e.target.value })} options={ctx.project.activities.filter((a: { dur: number }) => a.dur > 0).map((a: { id: string; name: string }) => ({ value: a.id, label: a.id + ' ' + a.name }))} />
    ) : <button className="btn ghost sm" type="button" aria-label={tr('ws.rpt.clear_trace')} onClick={() => ctx.setAn('reports', { traceId: null })}>×</button>}>
      {!t ? <p className="rp-empty">{R.real ? tr('reports.pick_an_activity_to_trace') : ''}</p> : <>
        <div className="rp-opens">
          <span>{tr('reports.opens_from')}</span>
          {opens.map(([l, go]) => <button key={l} type="button" className="lnk" onClick={go}>{l}</button>)}
        </div>
        <KpiBand cols={3} label={tr('reports.activity_trace')}>
          <KpiTile label={tr('reports.checks_failed')} value={t.checks} tone={t.checks ? 'bad' : undefined} note={cites[0]} />
          <KpiTile label={tr('reports.days_to_slip')} value={t.contribWd ?? t.slipWd ?? '—'} unit={t.projSlipWd != null ? tr('reports.of_wd', { projSlipWd: t.projSlipWd }) : null} tone={(t.contribWd ?? t.slipWd) > 0 ? 'warn' : undefined} note={cites[1]} />
          <KpiTile testid="trace-ld" label={tr('reports.ld_share')} value={t.ld == null ? '—' : fmtLd(t.ld)} note={t.ldInfo && t.ldInfo.placeholder ? <span className="rp-warn">{tr('reports.ld_placeholder')}</span> : null} />
        </KpiBand>
        <p className="rp-ld">{t.ldInfo ? t.ldInfo.text : tr('reports.ld_none')} · <span data-testid="trace-exposure" title={cites[2]}>{tr('reports.exposure_share')} {t.share == null ? '—' : Math.round(t.share * 100) + '%'}</span></p>
        <dl className="rp-lines">
          {t.lines.map((l: { label: string; text: string; cite: string }) => <React.Fragment key={l.label}><dt>{l.label}</dt><dd>{l.text}<br /><Cite>{l.cite}</Cite></dd></React.Fragment>)}
        </dl>
      </>}
    </Section>
  );
}


// ---------------------------------------------------------------- agent
const Parts = ({ parts }: { parts: Array<string | { b: string }> }): ReactElement => (
  <>{parts.map((p, i) => (typeof p === 'string' ? <React.Fragment key={i}>{p}</React.Fragment> : <b key={i}>{p.b}</b>))}</>
);
export function AgentPanel({ ctx, R }: { ctx: Record<string, any>; R: ReportModel }): ReactElement {
  const b = bag(ctx);
  const [q, setQ] = useState<string>(b.draft || ''); // a question handed over by another screen (Portfolio › Ask the agent)
  useEffect(() => { if (b.draft) ctx.setAn('reports', { draft: null }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const env = { schedule: scheduleApi({ E: ctx.E, project: ctx.project }), project: ctx.project, meta: R.meta || ctx.meta, parity: ctx.parity, F: R.F, sim: R.sim, findings: R.collected || null, eot: R.cid ? (() => { try { return readRegister(ctx.store.api, R.cid); } catch { return null; } })() : null, crash: R.real ? crashSlopes(ctx) : [], isDemo: !R.real, demo: ctx.demo };
  const chat: Array<{ q: string; a: Record<string, any>; verdict?: string }> = b.chat || (R.real ? [] : DEMO_CHAT.map(c => ({ ...c, a: answerAnalysis(c.q, env) })));
  const setChat = (c: Array<{ q: string; a: Record<string, any>; verdict?: string }>): void => ctx.setAn('reports', { chat: c });
  const ask = (e: FormEvent): void => {
    e.preventDefault();
    const text = q.trim(); if (!text) return;
    const a = answerAnalysis(text, env) || { text: [tr('reports.i_answer_questions_on_p_dates_quality')] };
    if (a.traceId) ctx.setAn('reports', { traceId: a.traceId });
    setChat([...chat, { q: text, a }].slice(-12)); setQ('');
  };
  const decide = (i: number, verdict: string): void => setChat(chat.map((c, k) => (k === i ? { ...c, verdict } : c)));
  const accept = async (i: number): Promise<void> => {
    const p = chat[i].a.proposal;
    const gone = proposalExpired(p, env);
    if (gone) { decide(i, tr('reports.proposal_expired')); ctx.toast(gone); return; }
    if (p.review || (!p.project && R.real)) { decide(i, tr('reports.open_label', { label: chat[i].a.ref.label })); ctx.go(...chat[i].a.ref.to); return; }
    if (p.demo || !R.real) { decide(i, 'accepted (demo · nothing written)'); ctx.toast(tr('reports.demo_accepting_writes_a_new_revision_on')); return; }
    const row = ctx.store && (ctx.store.rows || []).find((r: { id: string }) => r.id === ctx.store.openId); const c = row && latestCutoff(row);
    if (!c) { ctx.toast(tr('reports.open_a_saved_project_to_accept_the')); return; }
    try {
      const nv = await ctx.store.api.saveVersion(c.id, { project: p.project, startDate: ctx.startDate, notes: p.title + ' accepted: ' + (p.cuts ? p.cuts.map((x: { id: string; wd: number }) => `${x.id} −${x.wd}`) : p.rows.map((x: { id: string; what: string }) => x.id + ' ' + x.what)).join(', ') });
      decide(i, tr('reports.accepted_into', { label: nv.label })); await ctx.store.reload(); ctx.toast(tr('reports.crash_accepted_into', { label: nv.label }));
    } catch (err) { ctx.toast(err instanceof Error ? err.message : String(err)); }
  };
  return (
    <Section testid="agent-panel" title={tr('reports.agent')} meta={tr('reports.answers_cite_their_source_edits_come')}>
      <div className="rp-chat">
        {chat.map((c, i) => { const exp = c.a.proposal && !c.verdict ? proposalExpired(c.a.proposal, env) : null; return (
          <React.Fragment key={i}>
            <p className="rp-q">{c.q}</p>
            {c.a.proposal ? (
              <div className="rp-prop">
                <div className="rp-prophead"><span className="rp-small">{tr('reports.proposal')}</span><b>{c.a.proposal.title}</b><StatusPill tone={c.verdict && !exp ? 'ok' : 'warn'}>{c.verdict || (exp ? tr('reports.proposal_expired') : tr('reports.nothing_changed_yet'))}</StatusPill></div>
                <div className="rp-cuts">
                  {(c.a.proposal.cuts || c.a.proposal.rows).map((x: { id: string; name: string; wd?: number | null; after?: string }, k: number) => <React.Fragment key={x.id + k}><b>{x.id}</b><span>{x.name}</span><span>{x.wd != null ? '−' + x.wd + ' wd' : x.after}</span></React.Fragment>)}
                </div>
                <p className="rp-small"><Parts parts={c.a.proposal.summary} />{c.a.proposal.placeholder ? <> <span className="rp-warn">{c.a.proposal.placeholder}</span></> : null}</p>
                {exp ? <p className="rp-small rp-bad" data-state="expired">{exp}</p> : null}
                <div className="rp-bar flush">
                  {c.a.ref ? <Ref ctx={ctx as any} to={c.a.ref.to}>{c.a.ref.label}</Ref> : null}<i />
                  {c.verdict || exp ? null : <><button className="btn ghost sm" type="button" onClick={() => decide(i, 'rejected')}>{tr('reports.reject')}</button><button className="btn primary sm" type="button" onClick={() => accept(i)}>{tr('reports.accept')}</button></>}
                </div>
              </div>
            ) : (
              <div className="rp-a" data-state={c.a.state}>
                <p><Parts parts={c.a.text} /></p>
                {c.a.warn ? <p className="rp-small rp-bad">{c.a.warn}</p> : null}
                {c.a.meta ? <p className="rp-small">{c.a.meta}</p> : null}
                {c.a.ref ? <Ref ctx={ctx as any} to={c.a.ref.to}>{c.a.ref.label}</Ref> : null}
              </div>
            )}
          </React.Fragment>
        ); })}
      </div>
      <form onSubmit={ask} className="rp-ask">
        <Input value={q} onChange={(e: ChangeEvent<HTMLInputElement>) => setQ(e.target.value)} aria-label={tr('reports.ask')} placeholder={tr('reports.ask_about_p80_quality_trace_a1220_crash')} data-testid="agent-ask" />
        <button className="btn sm" type="submit">{tr('reports.ask')}</button>
      </form>
    </Section>
  );
}

// Print preview of one report page (sandboxed iframe); Print opens the browser dialog for Save as PDF.
function Preview({ ctx }: { ctx: Record<string, any> }): ReactElement | null {
  const p = bag(ctx).preview;
  const ref = useRef<HTMLIFrameElement | null>(null);
  const dialog = useRef<HTMLDialogElement | null>(null);
  useEffect(() => {
    const element = dialog.current;
    if (p && element && !element.open) element.showModal();
  }, [p]);
  if (!p) return null;
  const close = (): void => ctx.setAn('reports', { preview: null });
  const content = (
    <dialog ref={dialog} aria-label={tr('reports.print_preview')} data-testid="report-preview"
      onCancel={(e: React.SyntheticEvent<HTMLDialogElement>) => { e.preventDefault(); close(); }}
      style={{ width: 'min(860px, 96vw)', maxWidth: '96vw', padding: 0, border: 0, background: 'transparent' }}>
      <div className="panel" style={{ width: '100%', height: 'min(92vh, 1100px)', display: 'flex', flexDirection: 'column' }}>
        <Head label={tr('reports.print_preview')} cap={((PACKS as PackEntry[]).find(x => x.key === p.key) || { name: '' }).name}>
          <button className="btn sm" type="button" onClick={() => ref.current && ref.current.contentWindow && ref.current.contentWindow.print()}>{tr('reports.print')}</button>
          <button className="btn ghost sm" type="button" autoFocus title={tr('ws.ph.fric_close')} aria-label={tr('ws.ph.fric_close')} onClick={close}>×</button>
        </Head>
        <iframe ref={ref} title={tr('reports.print_preview')} srcDoc={p.html} sandbox="allow-modals allow-same-origin" className="solv-keep-colours" style={{ flexGrow: 1, border: 0, background: '#fff', borderRadius: '0 0 8px 8px' }} />
      </div>
    </dialog>
  );
  return typeof document === 'undefined' ? content : createPortal(content, document.body);
}

function RecentExportsCard(): ReactElement {
  const recent: RecentExportEntry[] = recentExports().list();
  return (
    <div className="cs-rpt-recent-card" data-testid="rpt-recent-above-fold" data-feature="CSP16">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
        <b>{tr('reports.recent_exports')}</b>
        <span className="rp-small">{recent.length || tr('reports.no_exports_yet')}</span>
      </div>
      {recent.length === 0 ? (
        <div className="rp-small">{tr('reports.no_exports_yet')}</div>
      ) : recent.slice(0, 6).map((e, i) => (
        <div key={i} className={'rp-recent' + (e.ok ? '' : ' rp-bad')}>
          <span title={e.ok ? e.name : e.error}>{e.ok ? e.name : e.report + ' · ' + e.error}</span><span>{e.revision} · {fmtDmyHm(Date.parse(e.at))}</span>
        </div>
      ))}
    </div>
  );
}

function LivePackPreviewCol({ ctx, R, studioDocs, edit }: { ctx: Record<string, any>; R: ReportModel; studioDocs: StudioDocs; edit: StudioEdit }): ReactElement {
  const b = bag(ctx);
  const pick: string = b.pack || 'exec';
  const L = b.layout || loadLayout();
  const tplApi = R.real && R.cid && ctx.store && ctx.store.api && ctx.store.api.loadRecords ? templateStore(ctx.store.api, R.cid) : null;
  const coverTemplates = tplApi?.list() || [];
  const tpl = resolveTemplate(coverTemplates, studioDocs[pick]?.recipient ?? b.recipient);
  const packMeta = (PACKS as PackEntry[]).find(p => p.key === pick) || (PACKS as PackEntry[])[0];
  const need = needOf(pick, R);

  const built = useMemo(() => {
    if (need) return { html: '', reason: need, project: null as Record<string, any> | null, cpm: null as Record<string, any> | null, startISO: ctx.startDate || '2026-06-15', name: packMeta.name };
    if (pick === 'workbook') {
      const proj = R.real ? ctx.project : ctx.E.datasets.construction();
      const cpm = R.real ? (R.F && R.F.cpm) || ctx.cpm : ctx.E.solveCPM(proj);
      return { html: '', reason: 'The scheduler workbook contains 12 worksheets. Export XLSX to open the workbook.', project: proj, cpm, startISO: R.real ? (R.meta && R.meta.startDate) || ctx.startDate : '2024-07-01', name: packMeta.name };
    }
    const inp = reportInputs(ctx, R, b, L, tpl, studioDocs, coverTemplates);
    const res: Record<string, any> = buildReport(pick, inp);
    const cpm = (inp.F && inp.F.cpm) || ctx.cpm || null;
    if (!res.ok) return { html: '', reason: res.error || R.error || 'Report unavailable', project: inp.project, cpm, startISO: inp.meta.startDate, name: packMeta.name };
    return { html: res.type === 'text/html' ? res.data : '', reason: null as string | null, project: inp.project, cpm, startISO: inp.meta.startDate, name: packMeta.name };
  }, [pick, need, R.real, R.cid, R.F, R.sim, R.mitigation, R.windows, R.meta, R.rows, R.eot, R.thresholds, b.rewrite, b.reportNotes, b.nearCriticalDays, b.recipient, b.logo, b.cover, b.tplRev, L, ctx.project, ctx.cpm, ctx.startDate, packMeta.name, studioDocs]); // eslint-disable-line react-hooks/exhaustive-deps
  const draft = studioDocs[pick];
  const paper = draft?.paper || (pick === 'schedule' ? L.paper : /@page\{size:A3/.test(built.html) ? 'A3 landscape' : 'A4 portrait');

  return (
    <LiveReportPreview
      key={pick + paper}
      reportTitle={built.name}
      html={built.html}
      exactDocument
      initialPaper={paper.startsWith('A1') ? 'A1' : paper.startsWith('A2') ? 'A2' : paper.startsWith('A3') ? 'A3' : 'A4'}
      initialOrientation={paper.includes('landscape') ? 'landscape' : 'portrait'}
      onPaperChange={(size, orientation) => edit(pick, { paper: `${size} ${orientation}` })}
      scopeSettings={pick === 'schedule' ? { filterMode: draft?.scope ?? 'all', dateFrom: draft?.from ?? '', dateTo: draft?.to ?? '', showBaseline: draft?.baseline ?? false, groupBy: L.groupBy ?? 'wbs' } : undefined}
      onScopeChange={patch => {
        if (patch.groupBy) ctx.setAn('reports', { layout: normalizeLayout({ ...L, groupBy: patch.groupBy }) });
        else if (patch.filterMode) edit(pick, { scope: patch.filterMode });
        else if (patch.showBaseline != null) edit(pick, { baseline: patch.showBaseline });
        else if (patch.dateFrom != null) edit(pick, { from: patch.dateFrom });
        else if (patch.dateTo != null) edit(pick, { to: patch.dateTo });
      }}
      testidPrefix="rpt-live-preview"
      unavailableReason={built.reason}
    />
  );
}

export default function Reports({ ctx }: { ctx: Record<string, any> }): ReactElement {
  const R = useReport(ctx);
  const scope = JSON.stringify([R.who.org?.id ?? '', R.who.me?.user?.id ?? '', R.row?.id ?? ctx.project?.id ?? ctx.project?.code ?? 'demo', reportNoteKey(R, ctx)]);
  return <ReportWorkspace key={scope} ctx={ctx} R={R} scope={scope} />;
}

function ReportWorkspace({ ctx, R, scope }: { ctx: Record<string, any>; R: ReportModel; scope: string }): ReactElement {
  const newUi = useUiMode() === 'new';
  const [studioDocs, setStudioDocs] = useState<StudioDocs>(() => loadStudio(scope));
  const [stored, setStored] = useState(true);
  const [centerTab, setCenterTab] = useState<'preview' | 'narrative'>('preview');
  const edit: StudioEdit = (key, patch) => {
    const current = studioDocs[key] || { notes: bag(ctx).reportNotes?.[reportNoteKey(R, ctx)]?.[key] };
    const next = { ...studioDocs, [key]: studioDraft({ ...current, ...patch }) };
    setStudioDocs(next);
    setStored(saveStudio(scope, { [key]: next[key] }));
  };
  return (
    <div className="rp">
      <div className={newUi ? 'rp-g cs-rpt-grid rp-with-preview' : 'rp-g rp-with-preview'} data-testid="reports" data-screen={newUi ? 'S05' : undefined}>
        <PackPanel ctx={ctx} R={R} studioDocs={studioDocs} edit={edit} stored={stored} />
        <div className="rp-col rp-center-col">
          {!newUi ? (
            <div className="rp-center-tabs" role="tablist" aria-label={tr('reports.center_view')}>
              <button type="button" role="tab" aria-selected={centerTab === 'preview'} className={'rp-center-tab' + (centerTab === 'preview' ? ' on' : '')} data-testid="rpt-tab-live-preview" onClick={() => setCenterTab('preview')}>{tr('reports.live_pdf_preview')}</button>
              <button type="button" role="tab" aria-selected={centerTab === 'narrative'} className={'rp-center-tab' + (centerTab === 'narrative' ? ' on' : '')} data-testid="rpt-tab-narrative" onClick={() => setCenterTab('narrative')}>{tr('reports.draft_narrative')}</button>
            </div>
          ) : null}
          {newUi || centerTab === 'preview' ? <LivePackPreviewCol ctx={ctx} R={R} studioDocs={studioDocs} edit={edit} /> : <NarrativePanel ctx={ctx} R={R} />}
        </div>
        <div className="rp-col rp-side">
          {newUi ? <RecentExportsCard /> : null}
          {newUi ? <NarrativePanel ctx={ctx} R={R} /> : null}
          <TracePanel ctx={ctx} R={R} />
          <AgentPanel ctx={ctx} R={R} />
        </div>
        <Preview ctx={ctx} />
      </div>
    </div>
  );
}
Reports.caption = (): ReactElement => <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>{tr('reports.generate_review_and_issue_every_finding')}</span>;
