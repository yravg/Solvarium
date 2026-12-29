import ForensicsNav from './ForensicsNav.tsx';
import React, { useMemo, useState } from 'react';
import type { ChangeEvent, ReactElement } from 'react';
import './forensics.css';
import { fxCaption } from './Compare.tsx';
import { usePrepped, projectKey } from './useRevisions.ts';
import { ldDate, registerTotals, validateRegister, claimStatus, wdBetweenIso, calOf, withCalendar, loadRegister, saveRegisterResult, blankRegister, eotRows, MIP_EOT, withNoticeDefault, noticeDeadlines, contractSelector } from '../../../analysis/forensics/eot.ts';
import { writeXlsx, download, rowsCsv, rowsMd } from '../../../analysis/forensics/xlsx.ts';
import { buildClaimsPackData, claimsPackHtml, claimsPackJson } from '../../../analysis/forensics/claimsPack.ts';
import { printHtml } from '../../../analysis/forensics/print.ts';
import { withBaselineRevision } from '../../../analysis/forensics/baselineRevision.ts';
import { tiaRun } from '../../../analysis/forensics/tia.ts';
import { dmy, dm, fin, wdDiff, finishIso, milestoneIds, dataDateIso, finishActivity } from '../../../analysis/forensics/rev.ts';
import { tiaStoreFor } from './useRevisions.ts';
import { EOT_REGISTER, TIA_EVENT } from '../../../analysis/forensics/demo.ts';
import { tr } from '../../../i18n/index.js';
import { confirmDialog } from '../../../util/appDialog.ts';
import { Input, Select, StatusPill, Table, Th } from '../../../design/ui';
import DateInput from './DateInput.tsx';

export interface EotClaim {
  ev: string;
  claimed?: number | null;
  awarded?: number | null;
  notice?: string;
  noticeDays?: number | null;
  limitDays?: number | null;
  status?: string;
  [key: string]: unknown;
}

export interface EotMilestone {
  id: string;
  name: string;
  act: string;
  contract: string;
  rfd?: string;
  ld?: string;
  location?: string;
  wellhead?: string;
  loadout?: string;
  claims: EotClaim[];
  [key: string]: unknown;
}

export interface EotRegisterData {
  milestones: EotMilestone[];
  governing?: string;
  noticeLimitDays?: number | null;
  forecast?: Record<string, string>;
  [key: string]: unknown;
}

export interface EotPanelProps {
  ctx: Record<string, any>;
  reg: EotRegisterData;
  fc: Record<string, string>;
  last: Record<string, any> | null;
  onEdit: () => void;
  onExport: (fmt: 'xlsx' | 'csv' | 'md') => void;
  onExportClaimsPack?: (fmt: 'html' | 'pdf' | 'json') => void;
}

const G = 'minmax(0,1fr) 80px 54px 58px 52px 92px 44px';
const statusTag = (c: EotClaim): ReactElement => { const s = claimStatus(c); return <StatusPill tone={s === 'in time' ? 'ok' : 'bad'}>{s}</StatusPill>; };

// forecast finish of each linked milestone in the latest revision
function forecasts(reg: EotRegisterData, last: Record<string, any> | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (last) for (const m of reg.milestones) if (m.act && last.byId.has(m.act)) { const iso = finishIso(last, m.act); if (iso) out[m.id] = iso; }
  return out;
}

// Right column of the TIA artboard: the register, the excluded-claim note and the LD date cards. Read-only.
export function EotPanel({ ctx, reg, fc, last, onEdit, onExport, onExportClaimsPack }: EotPanelProps): ReactElement {
  const ms = reg.milestones, cal = calOf(reg);
  const excluded = ms.flatMap(m => (m.claims || []).filter(c => claimStatus(c) !== 'in time').map(c => ({ m, c })));
  const withLd = ms.filter(m => m.claims && m.claims.length).sort((a, b) => Number((b.ld || '').includes('whole')) - Number((a.ld || '').includes('whole')));
  const past = (m: EotMilestone): number | null => { const f = fc[m.id], ld = ldDate(m, cal).iso; return f && ld ? (last ? wdDiff(last, ld, f) : wdBetweenIso(ld, f, cal)) : null; };
  const [main, ...rest] = withLd;
  const tot = registerTotals(reg);
  // T-36-04 · governing milestone (register choice, else the one linked to the schedule finish) and the variance of
  // each linked activity's forecast finish against the current contract date (contract + awarded EoT), in wd
  const gov = contractSelector(reg, last ? finishActivity(last) : null).milestone;
  const variance = (m: EotMilestone): ReactElement => { const p = past(m); return p == null ? <span className="num mut">—</span> : <span className={'num ' + (p > 0 ? 'up' : 'dn')}>{(p > 0 ? '+' : '') + p} wd</span>; };
  return (
    <div className="panel t-eot fx-side">
      <div className="ph"><span className="lbl">{tr('forensics.contract_eot_register')}</span><span className="tag sm ink" data-testid="fx-eot-mip">{MIP_EOT}</span><span className="cap">{tr('forensics.read_only_to_schedule_calculations')}</span><div style={{ flexGrow: 1 }} />
        <button className="btn sm" type="button" onClick={onEdit}>{tr('forensics.claim')}</button><button className="btn ghost sm" type="button" onClick={() => onExport('xlsx')}>{tr('forensics.export')}</button><button className="btn ghost sm" type="button" title={tr('forensics.export_csv_title')} onClick={() => onExport('csv')}>{tr('shell.ext_csv')}</button><button className="btn ghost sm" type="button" title={tr('forensics.export_md_title')} onClick={() => onExport('md')}>{tr('shell.ext_md')}</button>
        {onExportClaimsPack ? <>
          <button className="btn ghost sm" type="button" onClick={() => onExportClaimsPack('html')} data-testid="fx-claims-html">{tr('forensics.claims_pack_html')}</button>
          <button className="btn ghost sm" type="button" onClick={() => onExportClaimsPack('pdf')} data-testid="fx-claims-pdf">{tr('forensics.claims_pack_pdf')}</button>
          <button className="btn ghost sm" type="button" onClick={() => onExportClaimsPack('json')} data-testid="fx-claims-json">{tr('forensics.claims_pack_json')}</button>
        </> : null}
      </div>
      <div className="fx-totals" data-testid="fx-eot-totals">
        <span>{tr('forensics.totals_milestones', { n: tot.milestones })}</span>
        <span>{tr('forensics.totals_claimed', { n: tot.claimed })}</span>
        <span><b>{tr('forensics.totals_awarded', { n: tot.awarded })}</b></span>
        <span className="mut">{tr('forensics.totals_pending', { n: tot.pending })}</span>
        {tot.excluded ? <span className="up">{tr('forensics.totals_excluded', { n: tot.excluded })}</span> : null}
        {cal.source === 'project' ? <span className="mut" data-testid="fx-eot-cal">{tr('forensics.totals_calendar', { name: cal.name, n: cal.off.length })}</span> : null}
      </div>
      <div className="fx-scroll">
        <div className="r h" style={{ gridTemplateColumns: G, columnGap: 6 }}><span>{tr('forensics.milestone')}</span><span>{tr('forensics.contract_date')}</span><span style={{ textAlign: 'right' }} title={tr('forensics.eot_claimed')}>{tr('forensics.eot_claimed')}</span><span style={{ textAlign: 'right' }} title={tr('forensics.eot_awarded')}>{tr('forensics.eot_awarded')}</span><span title={tr('forensics.notice_ref')}>{tr('forensics.notice_ref')}</span><span>{tr('forensics.time_bar')}</span><span style={{ textAlign: 'right' }} title={tr('forensics.variance_title')}>{tr('forensics.variance')}</span></div>
        {ms.map(m => (
          <React.Fragment key={m.id}>
            <div className="r" style={{ gridTemplateColumns: G, columnGap: 6, background: 'var(--card)', fontWeight: 600, height: ldDate(m, cal).awarded ? 36 : undefined, lineHeight: 1.2 }}><span>{m.id} {m.name}{gov && gov.id === m.id ? <> <span className="tag sm ink" data-testid="fx-eot-gov-tag">{tr('forensics.governing')}</span></> : null}</span><span className="num" title={tr('forensics.current_contract_date_title')}>{dmy(m.contract)}{ldDate(m, cal).awarded ? <><br /><span className="dn">→ {dmy(ldDate(m, cal).iso)}</span></> : null}</span><span className="num" style={{ textAlign: 'right' }}>{(m.claims || []).reduce((q, c) => q + (Number(c.claimed) || 0), 0) || ''}</span><span className="num" style={{ textAlign: 'right' }}>{ldDate(m, cal).awarded || ''}</span><span /><span className="mut" title={m.ld || ''}>{m.ld || ''}</span><span style={{ textAlign: 'right' }} data-testid="fx-eot-var">{variance(m)}</span></div>
            {(m.claims || []).map((c, k) => {
              const bad = claimStatus(c) !== 'in time';
              return (
                <div key={k} className={'r' + (bad ? ' fx-red' : '')} style={{ gridTemplateColumns: G, columnGap: 6 }}>
                  <span className="num" style={{ paddingLeft: 12 }}>{c.ev}</span><span className="num mut">—</span>
                  <span className={'num' + (bad ? ' mut' : '')} style={{ textAlign: 'right', textDecoration: bad ? 'line-through' : undefined }}>{c.claimed ?? '—'} wd</span>
                  <span className={'num' + (c.awarded == null ? ' mut' : '')} style={{ textAlign: 'right' }}>{bad ? '0 wd' : c.awarded == null ? 'pending' : c.awarded + ' wd'}</span>
                  <span className="num">{c.notice || '—'}</span><span>{statusTag(c)}</span><span />
                </div>
              );
            })}
          </React.Fragment>
        ))}
        {!ms.length ? <div className="foot">{tr('forensics.no_contract_milestones_yet_add_them_in')}</div> : null}
        {excluded.map(({ m, c }, k) => <div key={k} className="fx-err fx-pad">{tr('forensics.notice_excluded_from_the_ld_date', { ev: c.ev, v1: c.notice || '—', v2: c.noticeDays != null ? tr('forensics.served_days_after_the_event_limit_days', { noticeDays: c.noticeDays, limitDays: c.limitDays }) : ' marked ' + claimStatus(c), id: m.id })}</div>)}
      </div>
      <div className="fx-lds">
        {main ? (() => {
          const l = ldDate(main, cal), p = past(main);
          return (
            <div className="fx-ld">
              <span className="cap">{tr('forensics.ld_date', { id: main.id })}</span><b className="fx-ld-v hero">{fin(l.iso)}</b><span className="cap">{tr('forensics.from_register')}</span>
              <span className="cap">{tr('forensics.contract_wd_awarded', { v0: fin(main.contract), awarded: l.awarded, v2: l.counted.length ? ' (' + l.counted.map((c: EotClaim) => c.ev + ' ' + c.awarded).join(' + ') + ')' : '' })}</span>
              {l.excluded.map((c: EotClaim) => <span key={c.ev} className="fx-err">{tr('forensics.marked_ld_date_unchanged_at', { ev: c.ev, v1: claimStatus(c), v2: dmy(l.iso) })}</span>)}
              {l.pending.map((c: EotClaim) => <span key={c.ev} className="cap">{tr('forensics.pending_not_counted_until_awarded', { ev: c.ev })}</span>)}
              {fc[main.id] ? <span>{tr('forensics.forecast', { v0: ctx.isDemo ? 'rev 07' : last ? last.label : '', v1: fin(fc[main.id]) })}{' '}<b className={(p ?? 0) > 0 ? 'up' : 'dn'}>{(p ?? 0) > 0 ? tr('forensics.wd_past_the_ld_date', { p }) : tr('forensics.within_the_ld_date')}</b></span> : null}
            </div>
          );
        })() : null}
        {rest.map(m => { const l = ldDate(m, cal), p = past(m); return (
          <div key={m.id} className="fx-ld">
            <span className="cap">{tr('forensics.ld_date', { id: m.id })}</span><b className="fx-ld-v">{dmy(l.iso)}</b><span className="cap">= {dmy(m.contract)} + {l.awarded} wd</span>
            {fc[m.id] ? <span className={(p ?? 0) > 0 ? 'up' : 'dn'}>{tr('forensics.forecast_wd_past', { v0: dm(fc[m.id]), v1: Math.max(0, p || 0) })}</span> : null}
          </div>
        ); })}
      </div>
      <div className="foot fx-stack">
        <span>{tr('forensics.contract_dates_are_typed_from_the')}</span>
        <span>{tr('forensics.feeds_cpli_time_cost_and_risk_exposure')}{' '}{tr('forensics.ld_rate')}{' '}<span className="tag sm warn">{tr('forensics.placeholder_rate')}</span></span>
        <span>{tr('forensics.set_in_project_setup_by_the_planner')}</span>
      </div>
    </div>
  );
}

const loadReg = (ctx: Record<string, any>, key: string): EotRegisterData => withCalendar(loadRegister(key, ctx.project, ctx.startDate) || blankRegister(), ctx.project, ctx.startDate);
export function useRegister(ctx: Record<string, any>): [EotRegisterData, (r: EotRegisterData) => void] {
  const key = projectKey(ctx as any);
  const [reg, setReg] = useState<EotRegisterData>(() => (ctx.isDemo ? (EOT_REGISTER as unknown as EotRegisterData) : loadReg(ctx, key)));
  // T-36-08 · saves go to the open Projects-store version (eot.js); a refused save (storage full, read-only
  // project) keeps the stored register and says why, and the screen shows what is stored.
  const save = (r: EotRegisterData): void => {
    if (ctx.isDemo) { setReg(r); return; }
    const res = saveRegisterResult(key, r);
    if (res.ok) { setReg(r); return; }
    setReg(loadReg(ctx, key));
    ctx.toast(tr('forensics.register_save_failed', { msg: res.error }));
  };
  return [reg, save];
}
export const exportRegister = (reg: EotRegisterData, fmt: 'xlsx' | 'csv' | 'md' = 'xlsx', name = 'eot-register'): void => {
  const rows = eotRows(reg);
  if (fmt === 'csv') { download(name + '.csv', rowsCsv(rows), 'text/csv'); return; }
  if (fmt === 'md') { download(name + '.md', `# ${tr('forensics.contract_eot_register')} · ${MIP_EOT}\n\n` + rowsMd(rows), 'text/markdown'); return; }
  download(name + '.xlsx', writeXlsx([{ name: 'EoT register', rows }]), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
};

// One table: claim rows use the milestone columns, so they nest under it. Location, wellhead and load-out date come from the scenario book (SCN-001).
const EDIT_COLS: Array<number | null> = [54, null, 100, 100, 100, 80, 68, 68, 100, 26];
export default function EotRegister({ ctx }: { ctx: Record<string, any> }): ReactElement {
  const [reg, save] = useRegister(ctx);
  const { revs, loading } = usePrepped(ctx as any);
  const last = revs[revs.length - 1] || null;
  const fc = useMemo<Record<string, string>>(() => (ctx.isDemo ? ((EOT_REGISTER.forecast as Record<string, string>) || {}) : forecasts(reg, last)), [reg, last, ctx.isDemo]);
  const acts: Array<{ id: string; name: string }> = last ? last.project.activities : [];
  const msIds = last ? new Set<string>(milestoneIds(last)) : new Set<string>();
  const demo = !!ctx.isDemo;
  const setMs = (i: number, patch: Partial<EotMilestone>): void => save({ ...reg, milestones: reg.milestones.map((m, k) => (k === i ? { ...m, ...patch } : m)) });
  const setClaim = (i: number, j: number, patch: Partial<EotClaim>): void => setMs(i, { claims: reg.milestones[i].claims.map((c, k) => (k === j ? { ...c, ...patch } : c)) });
  const num = (v: string): number | null => (v === '' ? null : Number(v));
  // notice deadlines against the latest data date (event dates from the TIA event library)
  const events = demo ? [TIA_EVENT] : tiaStoreFor(ctx as any).events();
  const due: Array<{ ms: string; ev: string; due: string; left: number }> = noticeDeadlines(reg, events, last ? dataDateIso(last) : new Date().toISOString().slice(0, 10));
  // form validation: red border on the field, messages under its milestone or claim row
  const issues: Array<{ m: number; c: number | null; field: string; code: string }> = demo ? [] : validateRegister(reg);
  const bad = (i: number, j: number | null, f: string): boolean => issues.some(v => v.m === i && v.c === j && v.field === f);
  const msgs = (i: number, j: number | null): ReactElement | null => { const l = issues.filter(v => v.m === i && v.c === j); return l.length ? <tr><td colSpan={EDIT_COLS.length} role="alert" data-testid="fx-eot-invalid" className="fx-err">{l.map(v => tr('forensics.v_' + v.code, { field: tr('forensics.vf_' + v.field) })).join(' · ')}</td></tr> : null; };
  const removeMs = async (i: number): Promise<void> => { const m = reg.milestones[i]; if ((m.claims || []).length && !(await confirmDialog({ title: tr('ws.dlg.remove_title'), message: tr('forensics.confirm_remove_milestone', { id: m.id || '—', n: m.claims.length }), confirmLabel: tr('ws.dlg.remove'), tone: 'danger', testid: 'eot-ms-remove' }))) return; save({ ...reg, governing: reg.governing === m.id ? undefined : reg.governing, milestones: reg.milestones.filter((_, k) => k !== i) }); };
  const autoGov = contractSelector({ ...reg, governing: undefined }, last ? finishActivity(last) : null).milestone;
  if (!demo && loading) return <div className="fx fx-b1"><div className="panel fx-pad"><span className="cap">{tr('forensics.loading_revisions')}</span></div></div>;
  return (
    <div className="fx fx-b1" data-testid="fx-eot">
      <ForensicsNav go={ctx.go} current="eot" />
      {due.length > 0 && <div className="fx-band" role="alert" data-testid="fx-eot-deadlines">
        {due.map(d => <div key={d.ms + d.ev} className={d.left < 0 ? 'up' : undefined}>{tr(d.left < 0 ? 'forensics.notice_overdue' : 'forensics.notice_due_in', { ev: d.ev, ms: d.ms, due: d.due, n: Math.abs(d.left) })}</div>)}
      </div>}
      <div className="fx-2col fx-eot-cols">
        <div className="panel fx-col">
          <div className="ph"><span className="lbl">{tr('forensics.edit_register')}</span><span className="cap">{tr('forensics.contract_milestones_and_claims_typed')}</span><div style={{ flexGrow: 1 }} />
            {demo ? <span className="tag sm warn">{tr('forensics.demo_read_only')}</span> : null}
            <label className="cap fx-row" title={tr('forensics.notice_period_hint')}>{tr('forensics.notice_period_wd')}<Input type="number" min="0" data-testid="fx-eot-notice-period" style={{ width: 56 }} value={reg.noticeLimitDays ?? ''} disabled={demo} onChange={(e: ChangeEvent<HTMLInputElement>) => save({ ...reg, noticeLimitDays: num(e.target.value) })} /></label>
            {demo ? null : <button className="btn sm" type="button" onClick={() => save({ ...reg, milestones: [...reg.milestones, { id: 'M' + String((reg.milestones.length + 1) * 10).padStart(3, '0'), name: '', act: '', contract: '', ld: '', claims: [] }] })}>{tr('forensics.milestone_2')}</button>}
          </div>
          {reg.milestones.length > 0 && <div className="ph">
            <label className="cap" htmlFor="fx-eot-governing">{tr('forensics.governing_milestone')}</label>
            <Select id="fx-eot-governing" data-testid="fx-eot-governing" value={reg.governing || ''} disabled={demo} onChange={(e: ChangeEvent<HTMLSelectElement>) => save({ ...reg, governing: e.target.value || undefined })}>
              <option value="">{autoGov ? tr('forensics.governing_auto', { id: autoGov.id }) : tr('forensics.governing_none')}</option>
              {reg.milestones.filter(m => m.id).map(m => <option key={m.id} value={m.id}>{m.id} {m.name}</option>)}
            </Select>
            <span className="cap">{tr('forensics.governing_hint')}</span>
          </div>}
          <Table sheet label={tr('forensics.edit_register')} className="fx-eot-edit">
            <colgroup>{EDIT_COLS.map((w, i) => <col key={i} style={w ? { width: w } : undefined} />)}</colgroup>
            <thead><tr><Th>ID</Th><Th>{tr('forensics.name')}</Th><Th>{tr('forensics.schedule_activity')}</Th><Th>{tr('forensics.contract_date')}</Th><Th title={tr('forensics.rfd_date_tip')}>{tr('forensics.rfd_date')}</Th><Th>{tr('forensics.ld_type')}</Th><Th title={tr('forensics.place_tip')}>{tr('forensics.location')}</Th><Th title={tr('forensics.place_tip')}>{tr('forensics.wellhead')}</Th><Th title={tr('forensics.loadout_tip')}>{tr('forensics.loadout')}</Th><Th /></tr></thead>
            {reg.milestones.map((m, i) => (
              <tbody key={i}>
                <tr className="fx-ms">
                  <td><Input invalid={bad(i, null, 'id')} aria-label={tr('forensics.milestone_id')} value={m.id} disabled={demo} onChange={(e: ChangeEvent<HTMLInputElement>) => setMs(i, { id: e.target.value })} /></td>
                  <td><Input invalid={bad(i, null, 'name')} aria-label={tr('forensics.milestone_name')} title={m.name} value={m.name} disabled={demo} onChange={(e: ChangeEvent<HTMLInputElement>) => setMs(i, { name: e.target.value })} /></td>
                  <td><Select aria-label={tr('forensics.linked_activity')} value={m.act} disabled={demo} onChange={(e: ChangeEvent<HTMLSelectElement>) => setMs(i, { act: e.target.value })}>
                    <option value="">{tr('forensics.not_linked')}</option>
                    {acts.filter(a => msIds.has(a.id)).map(a => <option key={a.id} value={a.id}>{a.id} {a.name}</option>)}
                    <optgroup label={tr('forensics.all_activities')}>{acts.filter(a => !msIds.has(a.id)).map(a => <option key={a.id} value={a.id}>{a.id} {a.name}</option>)}</optgroup>
                  </Select></td>
                  <td><DateInput invalid={bad(i, null, 'contract')} aria-label={tr('forensics.contract_date')} value={m.contract} disabled={demo} onChange={d => setMs(i, { contract: d })} /></td>
                  <td><DateInput aria-label={tr('forensics.rfd_date')} title={tr('forensics.rfd_date_tip')} value={m.rfd || ''} disabled={demo} onChange={d => setMs(i, { rfd: d })} testid={'fx-eot-rfd-' + i} /></td>
                  <td><Input aria-label={tr('forensics.ld_type')} title={m.ld || ''} value={m.ld || ''} disabled={demo} onChange={(e: ChangeEvent<HTMLInputElement>) => setMs(i, { ld: e.target.value })} placeholder={tr('forensics.whole_works_ld')} /></td>
                  <td><Input aria-label={tr('forensics.location')} title={tr('forensics.place_tip')} value={m.location || ''} disabled={demo} onChange={(e: ChangeEvent<HTMLInputElement>) => setMs(i, { location: e.target.value })} data-testid={'fx-eot-location-' + i} /></td>
                  <td><Input aria-label={tr('forensics.wellhead')} title={tr('forensics.place_tip')} value={m.wellhead || ''} disabled={demo} onChange={(e: ChangeEvent<HTMLInputElement>) => setMs(i, { wellhead: e.target.value })} data-testid={'fx-eot-wellhead-' + i} /></td>
                  <td><DateInput aria-label={tr('forensics.loadout')} title={tr('forensics.loadout_tip')} value={m.loadout || ''} disabled={demo} onChange={d => setMs(i, { loadout: d })} testid={'fx-eot-loadout-' + i} /></td>
                  <td>{demo ? null : <button className="btn ghost sm" type="button" title={tr('forensics.remove_milestone')} aria-label={tr('forensics.remove_milestone')} onClick={() => removeMs(i)}>×</button>}</td>
                </tr>
                {msgs(i, null)}
                <tr className="fx-subh"><td /><td>{tr('forensics.event')}</td><td>{tr('forensics.claimed_wd')}</td><td>{tr('forensics.awarded_wd')}</td><td>{tr('forensics.notice')}</td><td>{tr('forensics.notice_d')}</td><td>{tr('forensics.limit_d')}</td><td colSpan={2}>{tr('forensics.status')}</td><td /></tr>
                {(m.claims || []).map((c, j) => (
                  <React.Fragment key={j}>
                    <tr>
                      <td />
                      <td><Input invalid={bad(i, j, 'ev')} aria-label={tr('forensics.event')} value={c.ev} disabled={demo} onChange={(e: ChangeEvent<HTMLInputElement>) => setClaim(i, j, { ev: e.target.value })} /></td>
                      <td><Input invalid={bad(i, j, 'claimed')} type="number" min="0" aria-label={tr('forensics.eot_claimed')} value={c.claimed ?? ''} disabled={demo} onChange={(e: ChangeEvent<HTMLInputElement>) => setClaim(i, j, { claimed: num(e.target.value) })} /></td>
                      <td><Input invalid={bad(i, j, 'awarded')} type="number" min="0" aria-label={tr('forensics.eot_awarded')} placeholder={tr('forensics.pending')} value={c.awarded ?? ''} disabled={demo} onChange={(e: ChangeEvent<HTMLInputElement>) => setClaim(i, j, { awarded: num(e.target.value) })} /></td>
                      <td><Input aria-label={tr('forensics.notice_ref')} value={c.notice || ''} disabled={demo} onChange={(e: ChangeEvent<HTMLInputElement>) => setClaim(i, j, { notice: e.target.value })} /></td>
                      <td><Input invalid={bad(i, j, 'noticeDays')} type="number" min="0" aria-label={tr('forensics.notice_served_after_days')} value={c.noticeDays ?? ''} disabled={demo} onChange={(e: ChangeEvent<HTMLInputElement>) => setClaim(i, j, { noticeDays: num(e.target.value) })} /></td>
                      <td><Input invalid={bad(i, j, 'limitDays')} type="number" min="0" aria-label={tr('forensics.time_bar_limit_days')} value={c.limitDays ?? ''} disabled={demo} onChange={(e: ChangeEvent<HTMLInputElement>) => setClaim(i, j, { limitDays: num(e.target.value) })} /></td>
                      <td colSpan={2}><Select aria-label={tr('forensics.status')} value={c.status || ''} disabled={demo} onChange={(e: ChangeEvent<HTMLSelectElement>) => setClaim(i, j, { status: e.target.value || undefined })}>
                        <option value="">{tr('forensics.from_dates', { v0: claimStatus({ ...c, status: undefined }) })}</option><option value="time-barred">{tr('forensics.time_barred')}</option><option value="non-compliant">{tr('forensics.non_compliant')}</option>
                      </Select></td>
                      <td>{demo ? null : <button className="btn ghost sm" type="button" title={tr('forensics.remove_claim')} aria-label={tr('forensics.remove_claim')} onClick={() => setMs(i, { claims: m.claims.filter((_, k) => k !== j) })}>×</button>}</td>
                    </tr>
                    {msgs(i, j)}
                  </React.Fragment>
                ))}
                {!demo ? <tr><td /><td colSpan={EDIT_COLS.length - 1}><button className="btn ghost sm" type="button" onClick={() => setMs(i, { claims: [...(m.claims || []), { ev: 'EV-' + String((m.claims || []).length + 1).padStart(2, '0'), claimed: null, awarded: null, notice: '' }] })}>{tr('forensics.claim_on', { id: m.id })}</button></td></tr> : null}
              </tbody>
            ))}
          </Table>
          {!reg.milestones.length ? <div className="foot">{tr('forensics.add_the_contract_milestones_with_the')}</div> : null}
        </div>
        <EotPanel
          ctx={ctx}
          reg={withNoticeDefault(reg)}
          fc={fc}
          last={demo ? null : last}
          onEdit={() => { if (!demo && reg.milestones.length) setMs(reg.milestones.length - 1, { claims: [...(reg.milestones[reg.milestones.length - 1].claims || []), { ev: 'EV-new', claimed: null, awarded: null, notice: '' }] }); }}
          onExport={(f) => exportRegister(reg, f)}
          onExportClaimsPack={(fmt) => {
            const packRevs = demo ? [] : withBaselineRevision(revs as any, ctx.project, ctx.startDate);
            const runObj = !demo && packRevs.length && events.length ? (() => { try { return tiaRun(packRevs, events, tiaStoreFor(ctx as any).milestones() || milestoneIds(packRevs[packRevs.length - 1]), 'sequential'); } catch { return null; } })() : null;
            const pack = buildClaimsPackData({
              projectName: demo ? 'Riverside · 30 (Demo)' : (ctx.meta?.name || ctx.project?.name || 'Schedule'),
              project: ctx.project,
              revisions: packRevs,
              events,
              tiaRun: runObj,
              register: reg,
            });
            if (fmt === 'json') { download('eot-claims-pack.json', claimsPackJson(pack), 'application/json'); return; }
            const html = claimsPackHtml(pack);
            if (fmt === 'pdf') { if (!printHtml(html)) download('eot-claims-pack.html', html, 'text/html'); return; }
            download('eot-claims-pack.html', html, 'text/html');
          }}
        />
      </div>
    </div>
  );
}
EotRegister.caption = fxCaption;
