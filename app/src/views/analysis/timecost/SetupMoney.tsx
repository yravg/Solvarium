import { Select } from '../../../design/ui/index.jsx';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, CSSProperties, ReactElement, ReactNode } from 'react';
import { solveCPM, wdBetween } from '../../../engine/engine.js';
import { demoInputs } from '../../../analysis/timecost/demo.ts';
import { emptyInputs, readTemplate, applyTemplate, priceProject, templateSheets, validateSetup, newCrashOption, patchCrashOption, optionSlope, crashOptionIssues, setupCompleteness, SETUP_SCHEMA, ldRows, setLd, ldRefMissing, ldMissingParts, ldCurves, ldStartOn } from '../../../analysis/timecost/costs.js';
import { writeXlsx, download } from '../../../analysis/forensics/xlsx.ts';
import { baseOf, inputsFor, saveSetup, markSetupReviewed, idxDate, dateIdx, isoDate, contractRowsFromRegister, contractImportPreview } from '../../../analysis/timecost/model.ts';
import { loadRegister, contractCalendar } from '../../../analysis/forensics/eot.ts';
import { projectKey } from '../forensics/useRevisions.js';
import { tr } from '../../../i18n/index.js';
import { validateCrashInputs } from '../../../crash/validate.js';

export interface SetInSetupProps {
  ctx: Record<string, any>;
  field: string;
  label?: string;
}

interface LdSeriesRow {
  id: string;
  values: number[];
  cap: number | null;
  capDay: number | null;
  rate: number;
}

interface LdChartModel {
  days: number;
  combined: number[];
  series: LdSeriesRow[];
  rowsLeftOut: string[];
}

export interface SetupMoneyProps {
  ctx: Record<string, any>;
  left?: ReactNode;
}

const UiSelect = Select as (props: Record<string, any>) => ReactElement;

// Projects · Setup, contract + money half (Setup.dc.html sections B, C, D and the demo banner). F42.
// Values live in the open version's Projects-store record (costs sidecar when opened outside the store); every save writes audit rows (field, old, new, role, time).

/** "‹set in project setup›" link: opens Projects · Setup with the named field focused. */
export function SetInSetup({ ctx, field, label }: SetInSetupProps): ReactElement {
  return (
    <button type="button" className="mono" data-testid="set-in-setup" onClick={() => { ctx.setAn('timecost', { focus: field }); ctx.go('projects', 'setup'); }}
      style={{ border: 0, background: 'none', padding: 0, cursor: 'pointer', color: 'var(--warn-ink)', fontSize: 'inherit', textDecoration: 'underline dotted' }}>
      ‹{label || tr('timecost.set_in_project_setup')}›
    </button>
  );
}

/** T-37-11 · Land on a setup field: scroll it to the middle, focus it, and highlight it for a few seconds.
 *  Returns the element, or null when this screen has no such field. */
export function revealField(field: string, doc: Document | null = typeof document !== 'undefined' ? document : null, ms = 2500): HTMLElement | null {
  const el = doc && field ? doc.getElementById('tc-f-' + field) : null;
  if (!el) return null;
  if (el.scrollIntoView) el.scrollIntoView({ block: 'center' });
  if (el.focus) el.focus({ preventScroll: true });
  el.setAttribute('data-setup-highlight', '1');
  Object.assign(el.style, { outline: '2px solid #E0A43A', outlineOffset: '2px', boxShadow: '0 0 0 5px rgba(224,164,58,.25)' });
  setTimeout(() => { el.removeAttribute('data-setup-highlight'); Object.assign(el.style, { outline: '', outlineOffset: '', boxShadow: '' }); }, ms);
  return el;
}

const MONEY: Array<[string, string, string]> = [
  ['vesselDayRate', 'Vessel day rate', 'vessel day rate'], ['indirectRateWeek', 'Indirect rate · per week', 'indirect rate'],
  ['weatherAllowance', 'Weather allowance', 'weather allowance'],
];
const numOrNull = (s: string | number | null | undefined): number | null => (s === '' || s == null || !isFinite(+s) ? null : +s);
const ROW = 'minmax(0, 1fr) 130px 72px';
const CROW = '50px minmax(0, 1fr) 118px 110px 118px 200px';
const LROW = '50px minmax(0, 1fr) 92px 84px 150px 150px 62px 52px 84px';
const LD_COLORS = ['#2F6B4F', '#C08A1E', '#C2410C', '#636363'];
const kfmt = (v: number): string => (Math.round(v * 10) / 10).toLocaleString('en-GB');
const OROW = '46px 74px minmax(0, 1fr) 72px 52px 74px 64px 48px minmax(0, 1fr) 22px';
const SROW = '50px minmax(0, 1fr) 60px 70px 96px 118px';
const inp: CSSProperties = { width: '100%', height: 20, boxSizing: 'border-box', border: '1px solid var(--line)', borderRadius: 4, background: 'var(--card)', color: 'var(--text)', fontFamily: 'var(--font-mono)', fontSize: 10.5, padding: '0 6px' };

/** Delay against cost: LD money per referenced row and combined, each row capped at its own cap (ldCurves). */
function LdChart({ c }: { c: LdChartModel }): ReactElement {
  const X0 = 46, X1 = 444, Y0 = 176, Y1 = 20, max = Math.max(...c.combined) || 1;
  const x = (d: number): number => X0 + (X1 - X0) * d / c.days;
  const y = (v: number): number => Y0 - (Y0 - Y1) * v / max;
  const pts = (vals: number[]): string => vals.map((v, d) => x(d).toFixed(1) + ',' + y(v).toFixed(1)).join(' ');
  return (
    <div style={{ padding: '6px 12px 8px 6px' }}>
      <svg viewBox="0 0 470 208" width="100%" style={{ display: 'block', maxHeight: 260, fontFamily: 'var(--font-mono)' }}>
        {[0, 1, 2, 3, 4, 5].map(i => <g key={i}><line x1={X0} y1={y(max * i / 5)} x2={X1} y2={y(max * i / 5)} stroke={i ? 'var(--card-2)' : 'var(--line-2)'} />{i ? <text x="40" y={y(max * i / 5) + 3} fontSize="9" fill="var(--dim)" textAnchor="end">{kfmt(max * i / 5)}</text> : null}</g>)}
        {c.series.map((r, i) => <g key={r.id}>
          <polyline points={pts(r.values)} fill="none" stroke={LD_COLORS[i % LD_COLORS.length]} strokeWidth="1.5" strokeDasharray={r.cap != null ? '5 3' : undefined} />
          {r.capDay != null && r.capDay <= c.days && r.cap != null ? <circle cx={x(r.capDay)} cy={y(r.cap)} r="3.5" fill="var(--panel)" stroke={LD_COLORS[i % LD_COLORS.length]} strokeWidth="1.5" /> : null}
          <text x={X1} y={y(r.values[c.days]) - 4} fontSize="9" fill={LD_COLORS[i % LD_COLORS.length]} textAnchor="end" data-testid={'tc-ld-chart-label-' + r.id}>{r.capDay != null && r.capDay <= c.days && r.cap != null ? tr('timecost.ld_cap_reached', { id: r.id, cap: kfmt(r.cap), day: Math.round(r.capDay * 10) / 10 }) : tr('timecost.ld_cap_not_reached', { id: r.id, rate: kfmt(r.rate), cap: r.cap != null ? kfmt(r.cap) : '—' })}</text>
        </g>)}
        <polyline points={pts(c.combined)} fill="none" stroke="var(--ink)" strokeWidth="2.4" />
        {Array.from({ length: Math.floor(c.days / 5) + 1 }, (_, i) => <text key={i} x={x(i * 5)} y="192" fontSize="9" fill="var(--dim)" textAnchor="middle">{i * 5}</text>)}
        <text x="444" y="206" fontSize="9" fill="var(--dim)" textAnchor="end">{tr('timecost.ld_chart_x')}</text>
      </svg>
      <div className="mono" style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 14px', padding: '2px 8px 0', fontSize: 10.5, color: 'var(--muted)' }}>
        {c.series.map((r, i) => <span key={r.id}><i style={{ width: 16, height: 0, borderTop: '2px ' + (r.cap != null ? 'dashed ' : 'solid ') + LD_COLORS[i % LD_COLORS.length], display: 'inline-block', verticalAlign: 'middle', marginRight: 5 }} />{r.id}</span>)}
        <span><i style={{ width: 16, height: 3, background: 'var(--ink)', display: 'inline-block', verticalAlign: 'middle', marginRight: 5 }} />{tr('timecost.ld_combined', { at: kfmt(c.combined[c.days]), day: c.days })}</span>
        {c.rowsLeftOut.length > 0 && <span style={{ color: 'var(--bad-ink)' }}>{tr('timecost.ld_drafts_left_out', { ids: c.rowsLeftOut.join(', ') })}</span>}
      </div>
    </div>
  );
}

// `left` = panel A (time units), stacked over D in the left column; B over C on the right.
export default function SetupMoney({ ctx, left = null }: SetupMoneyProps): ReactElement {
  const base = baseOf(ctx);
  const key = base.projectId + '|' + base.rev;
  const [draft, setDraft] = useState<Record<string, any>>(() => inputsFor(base));
  const [role, setRole] = useState('Planner');
  const [note, setNote] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [preview, setPreview] = useState<Record<string, any> | null>(null); // T-37-09: register import waiting for Apply
  const [newLd, setNewLd] = useState('');
  const loaded = useRef(key);
  useEffect(() => { if (loaded.current !== key) { loaded.current = key; setDraft(inputsFor(base)); setDirty(false); } }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const focus = ctx.an.timecost && ctx.an.timecost.focus;
  useEffect(() => { if (focus) { revealField(focus); ctx.setAn('timecost', { focus: null }); } }, [focus]); // eslint-disable-line react-hooks/exhaustive-deps

  const cpm = useMemo(() => solveCPM(base.project), [base.project]);
  const check = useMemo(() => validateCrashInputs(base.project, draft), [base.project, draft]);
  const optBad = useMemo<Record<number, Record<string, boolean>>>(() => crashOptionIssues(draft, base.project) as Record<number, Record<string, boolean>>, [base.project, draft]);
  const [newOptAct, setNewOptAct] = useState('');
  const bad = useMemo<Record<string, string>>(() => validateSetup(draft) as Record<string, string>, [draft]); // T-37-05: field -> rule broken; Save waits until empty
  const done = useMemo(() => setupCompleteness(draft), [draft]);
  const errRow = (k: string, label: string): ReactElement | null => (bad[k] ? <div className="tr" data-testid="tc-field-error" style={{ gridTemplateColumns: '1fr', padding: '2px 14px', fontSize: 11, color: 'var(--bad-ink)', borderBottom: 0 }}><span>{tr('timecost.v_' + bad[k], { field: label })}</span></div> : null);
  const price = useMemo(() => (cpm.ok ? priceProject(base.project, cpm, draft, null) : null), [base.project, cpm, draft]);
  const edit = (fn: (d: Record<string, any>) => Record<string, any>): void => { setDraft(d => fn(structuredClone(d))); setDirty(true); };
  const demoVals = draft.demo;
  const cal = useMemo(() => contractCalendar(base.project, base.day0), [base.project, base.day0]);
  const ld: Array<Record<string, any>> = ldRows(draft), noRef: unknown[] = ldRefMissing(draft), curves = useMemo<LdChartModel | null>(() => ldCurves(draft), [draft]);
  const ldAudit = ((draft.audit || []) as Array<{ field?: string; text?: string; when?: string; role?: string }>).filter(r => /LD/.test(r.field || r.text || '')).slice(0, 4);
  const editOpt = (i: number, patch: Record<string, unknown>): void => edit(d => { d.crashOptions[i] = patchCrashOption(d.crashOptions[i], patch); d.demo = false; return d; });
  const editLd = (ldKey: string, patch: Record<string, unknown>): void => edit(d => ({ ...setLd(d, ldKey, patch), demo: false }));
  const tagCell = (v: unknown): ReactElement => <span><span className="cite">{demoVals ? tr('timecost.demo_value') : v == null ? 'empty' : 'entered'}</span></span>;

  const getMoney = (f: string): string | number | null | undefined => (f.startsWith('sec:') ? draft.money.sectional?.[f.slice(4)] : draft.money[f]);
  const setMoney = (f: string, s: string): void => edit(d => {
    const v = f === 'weatherAllowance' ? (s || null) : numOrNull(s);
    if (f.startsWith('sec:')) d.money.sectional = { ...(d.money.sectional || {}), [f.slice(4)]: v }; else d.money[f] = v;
    d.demo = false; return d;
  });
  const save = (): void => {
    let saved: Record<string, any>;
    try { saved = saveSetup(base, draft, { role, note }); } catch (e) { const err = e as Error & { code?: string }; ctx.toast && ctx.toast(err.code === 'library_required' ? tr('timecost.library_required') : err.message); return; }
    setDraft(saved); setDirty(false); setNote(null);
    ctx.toast && ctx.toast(tr('timecost.setup_saved_audit_rows', { v0: saved.audit.length - (draft.audit || []).length }));
  };
  const review = (): void => {
    try { setDraft(markSetupReviewed(base, role)); } catch (e) { const err = e as Error & { code?: string }; ctx.toast && ctx.toast(err.code === 'library_required' ? tr('timecost.library_required') : err.message); return; }
    ctx.toast && ctx.toast(tr('timecost.marked_reviewed', { by: role }));
  };
  const onFile = async (e: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const f = e.target.files && e.target.files[0]; e.target.value = '';
    if (!f) return;
    try {
      const r = applyTemplate(draft, readTemplate(new Uint8Array(await f.arrayBuffer())), base.project);
      const n = r.counts;
      setDraft({ ...r.inputs, demo: false }); setDirty(true);
      setNote(tr('timecost.imported_cost_template_rates_spreads', { Rates: n.Rates, Spreads: n.Spreads, LumpSums: n.LumpSums, WBSEstimate: n.WBSEstimate, Crash_Options: n.Crash_Options }));
      ctx.toast && ctx.toast(r.errors.length ? tr('timecost.template_rows_refused', { length: r.errors.length, v1: r.errors[0] }) : tr('timecost.cost_template_read_review_and_save'));
    } catch (err) { ctx.toast && ctx.toast(tr('timecost.not_a_cost_template', { message: (err as Error).message })); }
  };
  const fileRef = useRef<HTMLInputElement | null>(null);

  // contract dates + forecast of the main milestone
  const main = ((draft.contract || []) as Array<Record<string, any>>).find(c => c.main);
  const defCal = base.project.calendars[base.project.defaultCal];
  let foot: ReactElement | null = null;
  if (main && main.act && cpm.ok && cpm.F[main.act] != null) {
    const F = cpm.F[main.act], ldIdx = (dateIdx(base.day0, main.ldDate) ?? 0) + 1;
    const late = F > ldIdx ? wdBetween(defCal, ldIdx, F) : -wdBetween(defCal, F, ldIdx);
    foot = <span>{tr('timecost.deterministic', { rev: base.rev, id: main.id })}{' '}<b className="mono" style={{ fontSize: 11, color: 'var(--text)' }}>{idxDate(base.day0, F, { finish: true })}</b>{' '}{tr('timecost.the_ld_date', { v0: late > 0 ? tr('timecost.wd_past', { late }) : late === 0 ? 'on' : tr('timecost.wd_before', { v0: -late }) })}</span>;
  }

  const pct: number = draft.crashLimitPct ?? 20;
  const remaining: Array<Record<string, any>> = base.project.activities.filter((a: Record<string, any>) => a.status !== 'Complete' && a.kind !== 'LOE' && (a.status === 'Active' ? a.remain : a.dur) > 0);
  const cov = price && price.coverage;

  return (
    <div className="an" style={{ gap: 10, minHeight: 0, overflow: 'auto', display: 'contents' }} data-testid="setup-money">
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 8px 7px 14px', border: '1px dashed ' + (base.demo ? 'var(--bad)' : 'var(--line-2)'), borderRadius: 10, background: base.demo ? '#FBEFE9' : 'var(--card)', flex: 'none', flexWrap: 'wrap', gridArea: 'banner' }}>
        <span className="mono" style={{ fontSize: 10, fontWeight: 600, letterSpacing: '.08em', color: base.demo ? 'var(--bad-ink)' : 'var(--muted)' }}>{base.demo ? tr('timecost.demo_project') : tr('timecost.project_setup')}</span>
        <span style={{ fontSize: 12, color: base.demo ? '#5C3A2E' : 'var(--muted)' }}>{base.demo ? <>{tr('timecost.sample_values_generated_by_schedmate')}{' '}<b className="mono" style={{ fontSize: 11 }}>{tr('timecost.set_in_project_setup_2')}</b></> : <>{base.name} · {base.rev}{draft.inherited ? tr('timecost.inputs_carried_from', { inherited: draft.inherited }) : ''}</>}</span>
        {!base.demo && !base.cid && <span className="tag warn" data-testid="tc-setup-library" title={tr('timecost.library_required')}><span className="dot" />{tr('timecost.library_required_tag')}</span>}
        <div style={{ flexGrow: 1 }} />
        {base.demo
          ? <button className="btn ghost sm" type="button" onClick={() => { setDraft({ ...demoInputs(), audit: draft.audit }); setDirty(true); setNote(tr('timecost.reset_to_demo_values')); }}>{tr('timecost.reset_to_demo_values')}</button>
          : <button className="btn ghost sm" type="button" onClick={() => { setDraft({ ...emptyInputs(), audit: draft.audit }); setDirty(true); setNote(tr('timecost.cleared_all_inputs')); }}>{tr('timecost.clear')}</button>}
        <button className="btn sm" type="button" onClick={() => {
          if (base.demo) { edit(d => { d.contract = demoInputs().contract; return d; }); setNote(tr('timecost.imported_m040_m050_m060_eot_4_wd')); return; }
          const F = (cpm && cpm.F) || {}, fin = Object.keys(F).reduce<string | null>((a, k) => (a == null || F[k] > F[a] ? k : a), null);
          let rows: unknown[] = [];
          try { rows = contractRowsFromRegister(loadRegister(projectKey(ctx), ctx.project, ctx.startDate), fin); } catch { /* unreadable register: same as empty */ }
          if (rows.length) setPreview(contractImportPreview(draft.contract, rows));
          else ctx.toast && ctx.toast(tr('timecost.the_contract_register_has_no_rows_yet'));
        }} data-testid="tc-import-register">{tr('timecost.import_from_contract_register')}</button>
        <button className="btn ghost sm" type="button" title={tr('timecost.download_template_title')} data-testid="tc-template-download"
          onClick={() => download('cost-crash-template' + (base.name ? '-' + base.name : '') + '.xlsx', writeXlsx(templateSheets(draft, base.project)), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')}>{tr('timecost.download_template')}</button>
        <button className="btn sm" type="button" onClick={() => fileRef.current && fileRef.current.click()} data-testid="tc-import-template">{tr('timecost.cost_template')}</button>
        <input ref={fileRef} type="file" accept=".xlsx" style={{ display: 'none' }} onChange={onFile} />
        <span className={'tag ' + (done.filled === done.total ? 'ok' : 'warn')} data-testid="tc-completeness" title={done.missing.length ? tr('timecost.setup_missing', { v0: (SETUP_SCHEMA as Array<{ key: string; label: string; unit: string }>).filter(f => done.missing.includes(f.key)).map(f => f.label + ' (' + f.unit + ')').join(', ') }) : undefined}><span className="dot" />{tr('timecost.setup_complete', { filled: done.filled, total: done.total })}</span>
        <button className="btn primary sm" type="button" onClick={save} disabled={!dirty || Object.keys(bad).length > 0 || Object.keys(optBad).length > 0} data-testid="tc-save">{tr('timecost.save')}</button>
        {preview && <div data-testid="tc-import-preview" style={{ flexBasis: '100%', display: 'flex', flexDirection: 'column', gap: 4, borderTop: '1px solid var(--line)', paddingTop: 6 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <b style={{ fontSize: 12 }}>{tr('timecost.import_preview')}</b>
            <span className="cap">{tr('timecost.import_preview_counts', preview.counts)}</span>
            <div style={{ flexGrow: 1 }} />
            <button className="btn ghost sm" type="button" onClick={() => setPreview(null)} data-testid="tc-import-cancel">{tr('timecost.cancel')}</button>
            <button className="btn primary sm" type="button" data-testid="tc-import-apply" disabled={!preview.counts.new && !preview.counts.changed && !preview.counts.removed} onClick={() => {
              const rows = (preview.rows as Array<{ status: string; row: Record<string, any> }>).filter(r => r.status !== 'removed').map(r => r.row);
              edit(d => { d.contract = rows; return d; }); setPreview(null);
              setNote(tr('timecost.imported_from_the_contract_register', { v0: rows.map(r => r.id).join(' · ') }));
            }}>{tr('timecost.apply_import')}</button>
          </div>
          {(preview.rows as Array<{ status: string; id: string; row: Record<string, any>; was: Record<string, any>; fields: string[] }>).map(r => <div key={r.status + r.id} className="tr" style={{ gridTemplateColumns: '84px 50px minmax(0, 1fr) minmax(0, 1.4fr)', fontSize: 11 }}>
            <span><span className="cite" style={{ color: r.status === 'new' ? 'var(--ok-ink)' : r.status === 'changed' ? 'var(--bad-ink)' : r.status === 'removed' ? 'var(--bad)' : 'var(--muted)' }}>{tr('timecost.import_' + r.status)}</span></span>
            <span className="m">{r.id}</span><span title={r.row.name}>{r.row.name}</span>
            <span className="m" style={{ color: 'var(--muted)' }}>{r.status === 'changed' ? r.fields.map(f => f + ': ' + String(r.was[f] ?? 'n/a') + ' > ' + String(r.row[f] ?? 'n/a')).join(' · ') : ''}</span>
          </div>)}
        </div>}
      </div>

      <div style={{ gridArea: 'r', display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
      <div className="panel" id="tc-f-contract" tabIndex={-1} style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden', flex: 'none' }}>
        <div className="ph"><span className="lbl">{tr('timecost.b_contract_dates')}</span><span className="cap">{tr('timecost.from_the_contract_eot_register_read')}</span><div style={{ flexGrow: 1 }} /><span className="cite">{tr('timecost.register', { rev: base.rev })}</span></div>
        <div className="tr h" style={{ gridTemplateColumns: CROW }}><span>ID</span><span>{tr('timecost.milestone')}</span><span>{tr('timecost.contract_date_2')}</span><span>EoT</span><span>{tr('timecost.ld_date')}</span><span>{tr('timecost.note')}</span></div>
        {(draft.contract || []).length === 0 && <div className="tr" style={{ gridTemplateColumns: '1fr', borderBottom: 0 }}><span className="cap">{tr('timecost.no_contract_dates_import_them_from_the')}</span></div>}
        {((draft.contract || []) as Array<Record<string, any>>).map((c, i, arr) => (
          <div key={c.id} className="tr" style={{ gridTemplateColumns: CROW, borderBottom: i === arr.length - 1 ? 0 : undefined }}>
            <span className="m">{c.id}</span>
            {c.main ? <b style={{ fontSize: 11.5 }}>{c.name}</b> : <span>{c.name}</span>}
            <span className="m" style={c.contractDate ? undefined : { color: 'var(--muted)' }}>{c.contractDate ? isoDate(c.contractDate) + ' 17:00' : 'n/a'}</span>
            {c.timeBarred ? <span><span className="res fail">{tr('timecost.time_barred')}</span></span>
              : <span className="m" style={{ color: c.eotWd ? 'var(--ok-ink)' : 'var(--muted)' }}>{c.eotWd ? tr('timecost.wd_awarded', { eotWd: c.eotWd }) : 'none'}</span>}
            {c.main ? <b className="m" style={{ color: 'var(--bad-ink)' }}>{isoDate(c.ldDate)} 17:00</b>
              : <span className="m" style={c.ldDate ? undefined : { color: 'var(--muted)' }}>{c.ldDate ? isoDate(c.ldDate) + ' 17:00' : tr('timecost.no_change')}</span>}
            <span>{c.note}</span>
          </div>
        ))}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 14px 8px', borderTop: '1px solid var(--line)', background: 'var(--card)', fontSize: 11, color: 'var(--muted)' }}>
          {foot || <span>{tr('timecost.no_main_milestone_linked_to_an_activity')}</span>}<div style={{ flexGrow: 1 }} /><span className="cap">{tr('timecost.risk_time_cost_and_forensics_read_these')}</span>
        </div>
      </div>

      <div className="panel" id="tc-f-ld" tabIndex={-1} style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden', flex: 'none' }} data-testid="tc-ld-rates">
        <div className="ph"><span className="lbl">{tr('timecost.ld_rates_title')}</span><span className="cap">{tr('timecost.ld_rates_cap')}</span><div style={{ flexGrow: 1 }} />
          {noRef.length > 0 && <span className="tag warn" data-testid="tc-ld-ref-missing"><span className="dot" />{tr('timecost.ld_ref_missing', { n: noRef.length })}</span>}</div>
        <div className="tr h" style={{ gridTemplateColumns: LROW }}><span>ID</span><span>{tr('timecost.milestone')}</span><span>{tr('timecost.ld_hd_rate')}</span><span>{tr('timecost.ld_hd_cap')}</span><span>{tr('timecost.ld_col_start')}</span><span>{tr('timecost.ld_col_exhibit')}</span><span>{tr('timecost.ld_col_clause')}</span><span>{tr('timecost.ld_col_page')}</span><span>{tr('timecost.ld_col_source')}</span></div>
        {ld.map(r => {
          const bk = r.whole ? 'money.ldRate' : 'sec:' + r.id, fid = r.whole ? 'ldRate' : 'sec:' + r.id, ck = r.whole ? 'money.ldCap' : 'seccap:' + r.id, cid = r.whole ? 'ldCap' : 'seccap:' + r.id, ref = r.ref || {};
          const isDraft = r.status === 'draft', miss: string[] = ldMissingParts(r.ref);
          const cell = (f: string): ReactElement => <input style={isDraft && !(ref[f] || '').trim() ? { ...inp, borderColor: 'var(--bad)' } : inp} aria-label={tr('timecost.ld_col_' + f) + ' ' + r.id} data-testid={'tc-ld-' + f + '-' + r.id} value={ref[f] ?? ''} onChange={e => editLd(r.key, { [f]: e.target.value })} />;
          return (
            <React.Fragment key={r.key}>
              <div className="tr" data-testid={'tc-ld-row-' + r.id} style={{ gridTemplateColumns: LROW, borderBottom: bad[bk] || bad[ck] || isDraft ? 0 : undefined, ...(isDraft ? { background: 'var(--bad-soft)' } : null) }}>
                <span className="m">{r.id}</span><span>{r.name || (r.whole ? tr('timecost.ld_whole_works') : tr('timecost.ld_sectional'))}{r.name && <span className="cap"> · {r.whole ? tr('timecost.ld_whole_works') : tr('timecost.ld_sectional')}</span>}</span>
                <span><input id={'tc-f-' + fid} style={bad[bk] ? { ...inp, borderColor: 'var(--bad)' } : inp} type="number" step="0.1" min="0" placeholder={'‹' + tr('timecost.ld_col_rate') + '›'} aria-label={tr('timecost.ld_col_rate') + ' ' + r.id} data-testid={'tc-ld-rate-' + r.id} value={r.rate ?? ''} onChange={e => editLd(r.key, { rate: numOrNull(e.target.value) })} /></span>
                <span><input id={'tc-f-' + cid} style={bad[ck] ? { ...inp, borderColor: 'var(--bad)' } : inp} type="number" step="0.1" min="0" placeholder={'‹' + tr('timecost.ld_col_cap') + '›'} aria-label={tr('timecost.ld_col_cap') + ' ' + r.id} data-testid={'tc-ld-cap-' + r.id} value={r.cap ?? ''} onChange={e => editLd(r.key, { cap: numOrNull(e.target.value) })} /></span>
                <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <input style={{ ...inp, width: 36 }} type="number" step="1" min="0" placeholder="0" aria-label={tr('timecost.ld_col_start') + ' ' + r.id} data-testid={'tc-ld-start-' + r.id} value={r.start || ''} onChange={e => editLd(r.key, { start: e.target.value })} />
                  <span className="m" data-testid={'tc-ld-starts-' + r.id} style={r.ldDate ? undefined : { color: 'var(--muted)' }}>{r.ldDate ? isoDate(ldStartOn(r, cal)) + ' 17:00' : '—'}</span></span>
                <span>{cell('exhibit')}</span><span>{cell('clause')}</span><span>{cell('page')}</span>
                <span><span className="cite" data-testid={'tc-ld-source-' + r.id} style={r.source === 'manual' ? { background: 'var(--warn-soft)', borderColor: 'var(--warn-line)', color: 'var(--warn-ink)' } : undefined}>{r.source === 'demo' ? tr('timecost.demo_value') : r.source === 'manual' ? tr('timecost.ld_manual') : '—'}</span></span>
              </div>
              {errRow(bk, tr('timecost.ld_col_rate') + (r.whole ? '' : ' ' + r.id))}
              {errRow(ck, tr('timecost.ld_col_cap') + (r.whole ? '' : ' ' + r.id))}
              {isDraft && <div data-testid={'tc-ld-draft-' + r.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 14px 5px 64px', background: 'var(--bad-soft)', borderBottom: '1px solid var(--bad-line)' }}>
                <span className="res fail">{tr('timecost.ld_draft_missing', { parts: miss.map(f => tr('timecost.ld_col_' + f)).join(', ') })}</span>
                <span className="mono" style={{ fontSize: 10, color: 'var(--bad-ink)' }}>{tr('timecost.ld_draft_note')}</span></div>}
            </React.Fragment>);
        })}
        <div className="cap" data-testid="tc-ld-start-note" style={{ padding: '4px 14px 0' }}>{tr('timecost.ld_start_note')}</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 14px 8px', borderTop: '1px solid var(--line)' }}>
          <input style={{ ...inp, width: 110 }} aria-label={tr('timecost.ld_add_id')} placeholder={tr('timecost.ld_add_id')} value={newLd} onChange={e => setNewLd(e.target.value)} data-testid="tc-ld-add-id" />
          <button className="btn sm" type="button" disabled={!newLd.trim() || ld.some(r => r.id === newLd.trim())} data-testid="tc-ld-add" onClick={() => { editLd(newLd.trim(), { rate: null }); setNewLd(''); }}>{tr('timecost.ld_add')}</button>
        </div>
      </div>

      <div className="panel" data-testid="tc-ld-audit" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden', flex: 'none' }}>
        <div className="ph"><span className="lbl">{tr('timecost.ld_audit_title')}</span><span className="cap">{tr('timecost.ld_audit_cap')}</span></div>
        {ldAudit.length === 0 ? <div className="cap" style={{ padding: '8px 14px' }}>{tr('timecost.ld_audit_empty')}</div>
          : <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8, padding: '10px 14px 12px' }}>
            {ldAudit.map((r, i) => <div key={i} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 3 }}><span className="mono" style={{ fontSize: 9.5, color: 'var(--muted)' }}>{fmtWhen(r.when)} · {r.role}</span><span style={{ fontSize: 11, lineHeight: 1.4 }}>{r.text}</span></div>)}
          </div>}
      </div>

      <div className="panel" data-testid="tc-ld-chart" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden', flex: 'none' }}>
        <div className="ph"><span className="lbl">{tr('timecost.ld_chart_title')}</span><span className="cap">{tr('timecost.ld_chart_cap')}</span></div>
        {curves ? <LdChart c={curves} /> : <div className="cap" style={{ padding: '8px 14px' }}>{tr('timecost.ld_chart_none')}</div>}
      </div>

      <div className="panel" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden', flex: 'none' }}>
        <div className="ph"><span className="lbl">{tr('timecost.c_money_inputs')}</span><span className="cap">{tr('timecost.set_in_project_setup_by_the_planner')}</span><div style={{ flexGrow: 1 }} />
          {demoVals ? <span className="tag"><span className="dot" style={{ background: 'var(--dim)' }} />{tr('timecost.all_demo_values')}</span>
            : cov && <span className={'tag ' + (cov.state === 'full' ? 'ok' : cov.state === 'partial' ? 'warn' : 'bad')} data-testid="tc-coverage"><span className="dot" />{tr('timecost.driving_path', { v0: cov.state === 'none' ? tr('timecost.no_cost') : cov.state, priced: cov.priced, of: cov.of })}</span>}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 420px) minmax(0, 1fr)' }}>
          <div style={{ display: 'flex', flexDirection: 'column', borderRight: '1px solid var(--line)' }}>
            <div className="tr h" style={{ gridTemplateColumns: ROW }}><span>{tr('timecost.input')}</span><span>{tr('timecost.value_k')}</span><span>{tr('timecost.tag')}</span></div>
            {MONEY.map(([f, label, ph]) => (
              <React.Fragment key={f}>
              <div className="tr" style={{ gridTemplateColumns: ROW, borderBottom: bad[f.startsWith('sec:') ? f : 'money.' + f] ? 0 : undefined }}>
                <span>{label}</span>
                <span><input id={'tc-f-' + f} style={bad[f.startsWith('sec:') ? f : 'money.' + f] ? { ...inp, borderColor: 'var(--bad-ink)' } : inp} type={f === 'weatherAllowance' ? 'text' : 'number'} step="0.1" placeholder={'‹' + ph + '›'} aria-label={label} value={getMoney(f) ?? ''} onChange={e => setMoney(f, e.target.value)} /></span>
                {tagCell(getMoney(f))}
              </div>
              {errRow(f.startsWith('sec:') ? f : 'money.' + f, label)}
              </React.Fragment>
            ))}
            <div className="tr" style={{ gridTemplateColumns: ROW }}><span>{tr('timecost.indirect_end_milestone')}</span>
              <span><UiSelect id="tc-f-indirectEndMilestone" style={inp} aria-label={tr('timecost.indirect_end_milestone')} value={draft.indirectEndMilestone || ''} onChange={(e: ChangeEvent<HTMLSelectElement>) => edit(d => { d.indirectEndMilestone = e.target.value || null; d.demo = false; return d; })}>
                <option value="">{tr('timecost.indirect_end_milestone_2')}</option>
                {(base.project.activities as Array<{ id: string; name: string; dur: number }>).filter(a => a.dur === 0 || (draft.contract || []).some((c: { act?: string }) => c.act === a.id)).map(a => <option key={a.id} value={a.id}>{a.id} {a.name}</option>)}
              </UiSelect></span>{tagCell(draft.indirectEndMilestone)}</div>
            <div style={{ padding: '9px 14px 4px', display: 'flex', alignItems: 'center', gap: 8 }}><span className="lbl">{tr('timecost.indirect_cost_split')}</span><div style={{ flexGrow: 1 }} />
              <input id="tc-f-tdShare" type="number" min="0" max="100" style={{ ...inp, width: 54 }} value={draft.money.tdShare == null ? '' : Math.round(draft.money.tdShare * 100)} placeholder="%" aria-label={tr('timecost.indirect_cost_split')} onChange={e => edit(d => { const v = numOrNull(e.target.value); d.money.tdShare = v == null ? null : v / 100; d.demo = false; return d; })} />
              <span className="cite">{demoVals ? tr('timecost.demo_value') : 'entered'}</span></div>
            {errRow('money.tdShare', tr('timecost.indirect_cost_split') + ' %')}
            {draft.money.tdShare != null && !bad['money.tdShare'] ? (
              <div style={{ display: 'flex', height: 18, margin: '0 14px', borderRadius: 4, overflow: 'hidden', fontFamily: 'var(--font-mono)', fontSize: 9.5 }}>
                <div style={{ width: draft.money.tdShare * 100 + '%', background: 'var(--ink)', color: 'var(--on-ink)', display: 'flex', alignItems: 'center', paddingLeft: 7, whiteSpace: 'nowrap' }}>{tr('timecost.time_dependent', { v0: Math.round(draft.money.tdShare * 100) })}</div>
                <div style={{ flexGrow: 1, background: 'var(--card-2)', color: 'var(--muted)', display: 'flex', alignItems: 'center', paddingLeft: 7, border: '1px solid var(--line)', whiteSpace: 'nowrap' }}>{tr('timecost.fixed', { v0: 100 - Math.round(draft.money.tdShare * 100) })}</div>
              </div>) : <div className="cap mono" style={{ margin: '0 14px', fontSize: 10.5 }}>{tr('timecost.set_in_project_setup_2')}</div>}
            <div style={{ padding: '5px 14px 8px', fontSize: 10.5, color: 'var(--muted)' }}>{tr('timecost.time_dependent_cost_scales_with_each')}</div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '7px 14px', borderBottom: '1px solid var(--line)' }}><span className="lbl">{tr('timecost.crash_limit')}</span>
              <input id="tc-f-crashLimitPct" type="number" min="0" max="100" style={{ ...inp, width: 54 }} aria-label={tr('timecost.crash_limit')} value={pct} onChange={e => edit(d => { d.crashLimitPct = numOrNull(e.target.value) ?? 0; d.demo = false; return d; })} />
              <span className="cap">{tr('timecost.of_remaining_duration_remaining', { rev: base.rev })}</span></div>
            {errRow('crashLimitPct', tr('timecost.crash_limit'))}
            <div className="tr h" style={{ gridTemplateColumns: SROW }}><span>ID</span><span>{tr('timecost.activity')}</span><span className="n">{tr('timecost.rem')}</span><span className="n">{tr('timecost.crash_max')}</span><span>{tr('timecost.normal_cost')}</span><span>{tr('timecost.cost_slope_day')}</span></div>
            <div id="tc-f-costs" tabIndex={-1} style={{ maxHeight: 260, overflow: 'auto' }}>
              {remaining.map(a => {
                const rem = a.status === 'Active' ? a.remain : a.dur, max = Math.floor(rem * pct / 100 + 1e-9), s = draft.activities?.[a.id]?.slope, nc = draft.activities?.[a.id]?.normal;
                return (
                  <div key={a.id} className="tr" style={{ gridTemplateColumns: SROW }}>
                    <span className="m">{a.id}</span><span>{a.name}</span><span className="n">{rem}d</span>
                    <span className="n" style={max ? undefined : { color: 'var(--muted)' }}>{max ? max + 'd' : 'none'}</span>
                    <span><input style={inp} type="number" min="0" step="0.1" aria-label={tr('timecost.normal_cost') + ' ' + a.id} value={nc ?? ''}
                      onChange={e => edit(d => { d.activities = d.activities || {}; d.activities[a.id] = { ...(d.activities[a.id] || {}), normal: numOrNull(e.target.value) }; d.demo = false; return d; })} /></span>
                    <span><input style={inp} type="number" step="0.1" placeholder={max ? tr('timecost.slope_2', { id: a.id }) : tr('timecost.not_crashable')} aria-label={tr('timecost.cost_slope_day') + ' ' + a.id} disabled={!max} value={s ?? ''}
                      onChange={e => edit(d => { d.activities = d.activities || {}; d.activities[a.id] = { ...(d.activities[a.id] || {}), slope: numOrNull(e.target.value) }; d.demo = false; return d; })} /></span>
                  </div>);
              })}
            </div>
            {[...check.errors.map((m: { msg: string }) => [m, 'var(--bad-ink)'] as const), ...check.warnings.map((m: { msg: string }) => [m, 'var(--warn-ink)'] as const)].map(([m, col], i) => (
              <div key={i} data-testid="tc-crash-check" style={{ padding: '3px 14px', fontSize: 11, color: col }}>{m.msg}</div>))}
            <div style={{ padding: '6px 14px 8px', fontSize: 10.5, color: 'var(--muted)' }}>{tr('timecost.only_remaining_activities_are', { v0: (draft.crashOptions || []).length ? tr('timecost.crash_options_from_the_template', { length: draft.crashOptions.length }) : '' })}</div>
          </div>
        </div>
      </div>

      <div className="panel" data-testid="tc-crash-options" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden', flex: 'none' }}>
        <div className="ph"><span className="lbl">{tr('timecost.co_title')}</span><span className="cap">{tr('timecost.co_cap')}</span><div style={{ flexGrow: 1 }} />
          <span className="cite">{(draft.crashOptions || []).length}</span></div>
        <div className="tr h" style={{ gridTemplateColumns: OROW, gap: 6 }}><span>{tr('timecost.co_col_id')}</span><span>{tr('timecost.co_col_act')}</span><span>{tr('timecost.co_col_measure')}</span><span>{tr('timecost.co_col_mode')}</span><span>{tr('timecost.co_col_days')}</span><span>{tr('timecost.co_col_cost')}</span><span>{tr('timecost.co_col_group')}</span><span>{tr('timecost.co_col_floor')}</span><span>{tr('timecost.co_col_risk')}</span><span /></div>
        {(draft.crashOptions || []).length === 0 && <div className="tr" style={{ gridTemplateColumns: '1fr', borderBottom: 0 }}><span className="cap" data-testid="tc-co-empty">{tr('timecost.co_empty')}</span></div>}
        {((draft.crashOptions || []) as Array<Record<string, any>>).map((o, i) => {
          const b = optBad[i] || {}, f = (k: string): CSSProperties => (b[k] ? { ...inp, borderColor: 'var(--bad-ink)' } : inp), step = o.mode === 'STEP', row = 'tc-co-' + i;
          return (
            <React.Fragment key={i}>
              <div className="tr" data-testid={row} style={{ gridTemplateColumns: OROW, gap: 6, borderBottom: Object.keys(b).length ? 0 : undefined }}>
                <span><input style={f('dup')} aria-label={tr('timecost.co_col_id') + ' ' + (i + 1)} value={o.optionId} onChange={e => editOpt(i, { optionId: e.target.value.trim(), label: o.label === o.optionId ? e.target.value.trim() : o.label })} data-testid={row + '-id'} /></span>
                <span><UiSelect style={f('act')} aria-label={tr('timecost.co_col_act') + ' ' + o.optionId} value={o.act} onChange={(e: ChangeEvent<HTMLSelectElement>) => editOpt(i, { act: e.target.value })} data-testid={row + '-act'}>
                  {!remaining.some(a => a.id === o.act) && <option value={o.act}>{o.act || '—'}</option>}
                  {remaining.map(a => <option key={a.id} value={a.id}>{a.id} {a.name}</option>)}</UiSelect></span>
                <span><input style={inp} aria-label={tr('timecost.co_col_measure') + ' ' + o.optionId} value={o.measure || ''} onChange={e => editOpt(i, { measure: e.target.value || undefined })} data-testid={row + '-measure'} /></span>
                <span><UiSelect style={f('mode')} aria-label={tr('timecost.co_col_mode') + ' ' + o.optionId} value={o.mode} onChange={(e: ChangeEvent<HTMLSelectElement>) => editOpt(i, { mode: e.target.value })} data-testid={row + '-mode'}>
                  <option value="LINEAR">{tr('timecost.co_mode_linear')}</option><option value="STEP">{tr('timecost.co_mode_step')}</option></UiSelect></span>
                <span><input style={f('days')} type="number" min="1" step="1" aria-label={tr('timecost.co_col_days') + ' ' + o.optionId} value={o.daysSaved ?? ''} onChange={e => editOpt(i, { daysSaved: numOrNull(e.target.value) })} data-testid={row + '-days'} /></span>
                <span><input style={f('cost')} type="number" min="0" step="0.1" placeholder={'‹' + tr(step ? 'timecost.co_cost_total' : 'timecost.co_cost_day') + '›'} aria-label={tr('timecost.co_col_cost') + ' ' + o.optionId}
                  value={(step ? o.totalCost : optionSlope(o)) ?? ''} onChange={e => editOpt(i, step ? { totalCost: numOrNull(e.target.value) } : { slope: numOrNull(e.target.value) })} data-testid={row + '-cost'} /></span>
                <span><input style={inp} aria-label={tr('timecost.co_col_group') + ' ' + o.optionId} value={o.group || ''} onChange={e => editOpt(i, { group: e.target.value.trim() || null })} data-testid={row + '-group'} /></span>
                <span><input style={f('floor')} type="number" min="1" step="1" aria-label={tr('timecost.co_col_floor') + ' ' + o.optionId} value={o.minRem ?? ''} onChange={e => editOpt(i, { minRem: numOrNull(e.target.value) })} data-testid={row + '-floor'} /></span>
                <span><input style={inp} aria-label={tr('timecost.co_col_risk') + ' ' + o.optionId} value={o.risk || ''} onChange={e => editOpt(i, { risk: e.target.value || undefined })} data-testid={row + '-risk'} /></span>
                <span><button type="button" className="btn ghost sm" style={{ padding: '0 4px' }} title={tr('timecost.co_remove')} aria-label={tr('timecost.co_remove') + ' ' + o.optionId} data-testid={row + '-remove'}
                  onClick={() => edit(d => { d.crashOptions.splice(i, 1); d.demo = false; return d; })}>×</button></span>
              </div>
              {Object.keys(b).length > 0 && <div data-testid={row + '-error'} style={{ padding: '2px 14px 4px', fontSize: 11, color: 'var(--bad-ink)', borderBottom: '1px solid var(--line)' }}>{Object.keys(b).map(k => tr('timecost.co_v_' + k, { id: o.optionId || (i + 1) })).join(' ')}</div>}
            </React.Fragment>);
        })}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 14px 8px', borderTop: '1px solid var(--line)' }}>
          <UiSelect style={{ ...inp, width: 240 }} aria-label={tr('timecost.co_pick')} value={newOptAct} onChange={(e: ChangeEvent<HTMLSelectElement>) => setNewOptAct(e.target.value)} data-testid="tc-co-pick">
            <option value="">{tr('timecost.co_pick')}</option>{remaining.map(a => <option key={a.id} value={a.id}>{a.id} {a.name}</option>)}</UiSelect>
          <button className="btn sm" type="button" disabled={!newOptAct} data-testid="tc-co-add" onClick={() => edit(d => { d.crashOptions = [...(d.crashOptions || []), newCrashOption(d, newOptAct)]; d.demo = false; return d; })}>{tr('timecost.co_add')}</button>
        </div>
        <div style={{ padding: '0 14px 8px', fontSize: 10.5, color: 'var(--muted)' }}>{tr('timecost.co_note')}</div>
      </div>
      </div>

      <div style={{ gridArea: 'l', display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
      {left}
      <div className="panel" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden', flex: 'none' }}>
        <div className="ph"><span className="lbl">{tr('timecost.d_who_and_when')}</span><div style={{ flexGrow: 1 }} />
          <div className="seg">{['Planner', 'Contract engineer'].map(r => <button key={r} type="button" className={'pill' + (role === r ? ' on' : '')} onClick={() => setRole(r)}>{r}</button>)}</div>
          {!draft.reviewed && !dirty && !base.demo && draft.entered ? <button className="btn ghost sm" type="button" onClick={review} data-testid="tc-mark-reviewed">{tr('timecost.mark_reviewed')}</button> : null}
          {draft.reviewed ? <span className="tag ok"><span className="dot" />{tr('timecost.reviewed')}</span> : <span className="tag warn"><span className="dot" />{tr('timecost.not_reviewed')}</span>}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '110px 1fr', rowGap: 5, padding: '9px 14px 8px', fontSize: 11.5 }}>
          <span className="lbl">{tr('timecost.entered_by')}</span><b>{draft.entered?.by || '—'}</b>
          <span className="lbl">{tr('timecost.reviewed_by')}</span><b>{draft.reviewed ? draft.reviewed.by + ' · ' + fmtWhen(draft.reviewed.when) : '—'}</b>
          <span className="lbl">{tr('timecost.last_change')}</span><span className="mono" style={{ fontSize: 11 }}>{fmtWhen(draft.audit?.[0]?.when)}</span>
        </div>
        <div className="tr h" style={{ gridTemplateColumns: '104px 104px minmax(0, 1fr)' }}><span>{tr('timecost.when')}</span><span>{tr('timecost.role')}</span><span>{tr('timecost.change')}</span></div>
        <div style={{ maxHeight: 150, overflow: 'auto' }}>
          {((draft.audit || []) as Array<{ when?: string; role?: string; text?: string }>).map((r, i) => <div key={i} className="tr" style={{ gridTemplateColumns: '104px 104px minmax(0, 1fr)' }}><span className="m">{fmtWhen(r.when)}</span><span>{r.role === 'Contract engineer' ? tr('timecost.contract_eng') : r.role}</span><span title={r.text}>{r.text}</span></div>)}
        </div>
        <div style={{ padding: '6px 14px 8px', fontSize: 11, color: 'var(--muted)' }}>{dirty ? tr('timecost.unsaved_changes_save_writes_one_audit', { role }) : tr('timecost.every_save_writes_one_audit_line_field')}</div>
      </div>
      </div>
    </div>
  );
}
const fmtWhen = (w?: string): string => (w ? w.slice(8, 10) + '/' + w.slice(5, 7) + '/' + w.slice(0, 4) + ' ' + w.slice(11, 16) : '—');
