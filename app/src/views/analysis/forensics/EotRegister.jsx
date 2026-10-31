import React, { useMemo, useState } from 'react';
import './forensics.css';
import { fxCaption } from './Compare.jsx';
import { usePrepped, projectKey } from './useRevisions.js';
import { ldDate, registerTotals, validateRegister, claimStatus, wdBetweenIso, calOf, withCalendar, loadRegister, saveRegisterResult, blankRegister, eotRows, MIP_EOT, withNoticeDefault, noticeDeadlines, contractSelector } from '../../../analysis/forensics/eot.js';
import { writeXlsx, download, rowsCsv, rowsMd } from '../../../analysis/forensics/xlsx.js';
import { dmy, dm, fin, wdDiff, finishIso, milestoneIds, dataDateIso, finishActivity } from '../../../analysis/forensics/rev.js';
import { loadEvents } from '../../../analysis/forensics/tia.js';
import { EOT_REGISTER, TIA_EVENT } from '../../../analysis/forensics/demo.js';
import { tr } from '../../../i18n/index.js';

const G = 'minmax(0,1fr) 64px 48px 58px 44px 76px 44px';
const statusTag = (c) => { const s = claimStatus(c); return <span className={'tag sm ' + (s === 'in time' ? 'ok' : 'bad')}>{s}</span>; };

// forecast finish of each linked milestone in the latest revision
function forecasts(reg, last) {
  const out = {};
  if (last) for (const m of reg.milestones) if (m.act && last.byId.has(m.act)) out[m.id] = finishIso(last, m.act);
  return out;
}

// Right column of the TIA artboard: the register, the excluded-claim note and the LD date cards. Read-only.
export function EotPanel({ ctx, reg, fc, last, onEdit, onExport }) {
  const ms = reg.milestones, cal = calOf(reg);
  const excluded = ms.flatMap(m => (m.claims || []).filter(c => claimStatus(c) !== 'in time').map(c => ({ m, c })));
  const withLd = ms.filter(m => m.claims && m.claims.length).sort((a, b) => (b.ld || '').includes('whole') - (a.ld || '').includes('whole'));
  const past = (m) => { const f = fc[m.id], ld = ldDate(m, cal).iso; return f && ld ? (last ? wdDiff(last, ld, f) : wdBetweenIso(ld, f, cal)) : null; };
  const [main, ...rest] = withLd;
  const tot = registerTotals(reg);
  // T-36-04 · governing milestone (register choice, else the one linked to the schedule finish) and the variance of
  // each linked activity's forecast finish against the current contract date (contract + awarded EoT), in wd
  const gov = contractSelector(reg, last ? finishActivity(last) : null).milestone;
  const variance = (m) => { const p = past(m); return p == null ? <span className="num mut">—</span> : <span className={'num ' + (p > 0 ? 'up' : 'dn')}>{(p > 0 ? '+' : '') + p} wd</span>; };
  return (
    <div className="panel t-eot" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }}>
      <div className="ph"><span className="lbl">{tr('forensics.contract_eot_register')}</span><span className="tag sm ink" data-testid="fx-eot-mip">{MIP_EOT}</span><span className="cap">{tr('forensics.read_only_to_schedule_calculations')}</span><div style={{ flexGrow: 1 }} />
        <button className="btn sm" type="button" onClick={onEdit}>{tr('forensics.claim')}</button><button className="btn ghost sm" type="button" onClick={() => onExport('xlsx')}>{tr('forensics.export')}</button><button className="btn ghost sm" type="button" title={tr('forensics.export_csv_title')} onClick={() => onExport('csv')}>{tr('shell.ext_csv')}</button><button className="btn ghost sm" type="button" title={tr('forensics.export_md_title')} onClick={() => onExport('md')}>{tr('shell.ext_md')}</button>
      </div>
      <div className="mono" data-testid="fx-eot-totals" style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 14px', padding: '6px 12px', borderBottom: '1px solid var(--line)', fontSize: 10.5, color: 'var(--text-2)' }}>
        <span>{tr('forensics.totals_milestones', { n: tot.milestones })}</span>
        <span>{tr('forensics.totals_claimed', { n: tot.claimed })}</span>
        <span><b>{tr('forensics.totals_awarded', { n: tot.awarded })}</b></span>
        <span className="mut">{tr('forensics.totals_pending', { n: tot.pending })}</span>
        {tot.excluded ? <span className="up">{tr('forensics.totals_excluded', { n: tot.excluded })}</span> : null}
        {cal.source === 'project' ? <span className="mut" data-testid="fx-eot-cal">{tr('forensics.totals_calendar', { name: cal.name, n: cal.off.length })}</span> : null}
      </div>
      <div style={{ overflow: 'auto', minHeight: 0, flexShrink: 1 }}>
        <div className="r h" style={{ gridTemplateColumns: G, columnGap: 6, padding: '0 10px', letterSpacing: '.05em' }}><span>{tr('forensics.milestone')}</span><span>{tr('forensics.contract_date')}</span><span style={{ textAlign: 'right' }}>{tr('forensics.eot_claimed')}</span><span style={{ textAlign: 'right' }}>{tr('forensics.eot_awarded')}</span><span>{tr('forensics.notice_ref')}</span><span>{tr('forensics.time_bar')}</span><span style={{ textAlign: 'right' }} title={tr('forensics.variance_title')}>{tr('forensics.variance')}</span></div>
        {ms.map(m => (
          <React.Fragment key={m.id}>
            <div className="r" style={{ gridTemplateColumns: G, columnGap: 6, padding: '0 10px', background: '#F6F0E2', fontWeight: 600, height: ldDate(m, cal).awarded ? 34 : undefined, lineHeight: 1.15 }}><span>{m.id} {m.name}{gov && gov.id === m.id ? <> <span className="tag sm ink" data-testid="fx-eot-gov-tag">{tr('forensics.governing')}</span></> : null}</span><span className="num" title={tr('forensics.current_contract_date_title')}>{dmy(m.contract)}{ldDate(m, cal).awarded ? <><br /><span className="dn" style={{ fontSize: 9.5 }}>→ {dmy(ldDate(m, cal).iso)}</span></> : null}</span><span className="num" style={{ textAlign: 'right' }}>{(m.claims || []).reduce((q, c) => q + (Number(c.claimed) || 0), 0) || ''}</span><span className="num" style={{ textAlign: 'right' }}>{ldDate(m, cal).awarded || ''}</span><span /><span className="mono mut" style={{ fontSize: 9.5 }}>{m.ld || ''}</span><span style={{ textAlign: 'right' }} data-testid="fx-eot-var">{variance(m)}</span></div>
            {(m.claims || []).map((c, k) => {
              const bad = claimStatus(c) !== 'in time';
              return (
                <div key={k} className="r" style={{ gridTemplateColumns: G, columnGap: 6, padding: '0 10px', background: bad ? 'var(--bad-soft)' : undefined, boxShadow: bad ? 'inset 3px 0 0 #D9482B' : undefined }}>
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
        {excluded.map(({ m, c }, k) => <div key={k} style={{ padding: '6px 12px 0', fontSize: 10.5, color: 'var(--bad-ink)' }}>{tr('forensics.notice_excluded_from_the_ld_date', { ev: c.ev, v1: c.notice || '—', v2: c.noticeDays != null ? tr('forensics.served_days_after_the_event_limit_days', { noticeDays: c.noticeDays, limitDays: c.limitDays }) : ' marked ' + claimStatus(c), id: m.id })}</div>)}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '10px 12px 12px', flexGrow: 1, minHeight: 0 }}>
        {main ? (() => {
          const l = ldDate(main, cal), p = past(main);
          return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5, padding: '10px 12px', border: '1px solid var(--ink)', borderRadius: 9, background: 'var(--surface)' }}>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}><span className="lbl">{tr('forensics.ld_date', { id: main.id })}</span><b style={{ fontSize: 20, letterSpacing: '-.3px' }} className="mono">{fin(l.iso)}</b><div style={{ flexGrow: 1 }} /><span className="tag sm">{tr('forensics.from_register')}</span></div>
              <span className="mono" style={{ fontSize: 11, color: 'var(--text-2)' }}>{tr('forensics.contract_wd_awarded', { v0: fin(main.contract), awarded: l.awarded, v2: l.counted.length ? ' (' + l.counted.map(c => c.ev + ' ' + c.awarded).join(' + ') + ')' : '' })}</span>
              {l.excluded.map(c => <span key={c.ev} style={{ fontSize: 11, color: 'var(--bad-ink)' }}>{tr('forensics.marked_ld_date_unchanged_at', { ev: c.ev, v1: claimStatus(c), v2: dmy(l.iso) })}</span>)}
              {l.pending.map(c => <span key={c.ev} style={{ fontSize: 11, color: 'var(--muted)' }}>{tr('forensics.pending_not_counted_until_awarded', { ev: c.ev })}</span>)}
              {fc[main.id] ? <span style={{ fontSize: 11, color: 'var(--text-2)' }}>{tr('forensics.forecast', { v0: ctx.isDemo ? 'rev 07' : last ? last.label : '', v1: fin(fc[main.id]) })}{' '}<b className={p > 0 ? 'up' : 'dn'}>{p > 0 ? tr('forensics.wd_past_the_ld_date', { p }) : tr('forensics.within_the_ld_date')}</b></span> : null}
            </div>
          );
        })() : null}
        {rest.map(m => { const l = ldDate(m, cal), p = past(m); return (
          <div key={m.id} style={{ display: 'flex', alignItems: 'baseline', gap: 10, padding: '8px 12px', border: '1px solid var(--line)', borderRadius: 9, background: 'var(--surface)' }}>
            <span className="lbl">{tr('forensics.ld_date', { id: m.id })}</span><b className="mono" style={{ fontSize: 14 }}>{dmy(l.iso)}</b><span className="mono" style={{ fontSize: 10.5, color: 'var(--muted)' }}>= {dmy(m.contract)} + {l.awarded} wd</span><div style={{ flexGrow: 1 }} />
            {fc[m.id] ? <span style={{ fontSize: 11, color: p > 0 ? 'var(--bad-ink)' : 'var(--ok-ink)' }}>{tr('forensics.forecast_wd_past', { v0: dm(fc[m.id]), v1: Math.max(0, p || 0) })}</span> : null}
          </div>
        ); })}
        <div style={{ flexGrow: 1 }} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 5, padding: '8px 12px', borderRadius: 8, background: 'var(--card)', fontSize: 10.5, lineHeight: 1.5, color: 'var(--muted)' }}>
          <span>{tr('forensics.contract_dates_are_typed_from_the')}</span>
          <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>{tr('forensics.feeds_cpli_time_cost_and_risk_exposure')}{' '}<span className="mono" style={{ color: 'var(--text)' }}>{tr('forensics.ld_rate')}</span><span className="tag sm warn">{tr('forensics.placeholder_rate')}</span></span>
          <span className="mono" style={{ fontSize: 10, color: 'var(--muted)' }}>{tr('forensics.set_in_project_setup_by_the_planner')}</span>
        </div>
      </div>
    </div>
  );
}

const loadReg = (ctx, key) => withCalendar(loadRegister(key, ctx.project, ctx.startDate) || blankRegister(), ctx.project, ctx.startDate);
export function useRegister(ctx) {
  const key = projectKey(ctx);
  const [reg, setReg] = useState(() => (ctx.isDemo ? EOT_REGISTER : loadReg(ctx, key)));
  // T-36-08 · saves go to the open Projects-store version (eot.js); a refused save (storage full, read-only
  // project) keeps the stored register and says why, and the screen shows what is stored.
  const save = (r) => {
    if (ctx.isDemo) { setReg(r); return; }
    const res = saveRegisterResult(key, r);
    if (res.ok) { setReg(r); return; }
    setReg(loadReg(ctx, key));
    ctx.toast(tr('forensics.register_save_failed', { msg: res.error }));
  };
  return [reg, save];
}
export const exportRegister = (reg, fmt = 'xlsx', name = 'eot-register') => {
  const rows = eotRows(reg);
  if (fmt === 'csv') return download(name + '.csv', rowsCsv(rows), 'text/csv');
  if (fmt === 'md') return download(name + '.md', `# ${tr('forensics.contract_eot_register')} · ${MIP_EOT}\n\n` + rowsMd(rows), 'text/markdown');
  download(name + '.xlsx', writeXlsx([{ name: 'EoT register', rows }]), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
};

const EG = '70px minmax(0,1fr) 120px 128px 128px 110px 86px 86px 128px 30px'; // + location, wellhead, load-out date (scenario book, SCN-001)
const CG = '28px 70px 70px 80px 80px 64px 64px 150px 30px';
export default function EotRegister({ ctx }) {
  const [reg, save] = useRegister(ctx);
  const { revs, loading } = usePrepped(ctx);
  const last = revs[revs.length - 1] || null;
  const fc = useMemo(() => (ctx.isDemo ? EOT_REGISTER.forecast : forecasts(reg, last)), [reg, last, ctx.isDemo]);
  const acts = last ? last.project.activities : [];
  const msIds = last ? new Set(milestoneIds(last)) : new Set();
  const demo = ctx.isDemo;
  const setMs = (i, patch) => save({ ...reg, milestones: reg.milestones.map((m, k) => (k === i ? { ...m, ...patch } : m)) });
  const setClaim = (i, j, patch) => setMs(i, { claims: reg.milestones[i].claims.map((c, k) => (k === j ? { ...c, ...patch } : c)) });
  const num = (v) => (v === '' ? null : Number(v));
  // notice deadlines against the latest data date (event dates from the TIA event library)
  const events = demo ? [TIA_EVENT] : loadEvents(projectKey(ctx)) || [];
  const due = noticeDeadlines(reg, events, last ? dataDateIso(last) : new Date().toISOString().slice(0, 10));
  // form validation: red border on the field, messages under its milestone or claim row
  const issues = demo ? [] : validateRegister(reg);
  const bad = (i, j, f) => issues.some(v => v.m === i && v.c === j && v.field === f);
  const red = (i, j, f) => (bad(i, j, f) ? { borderColor: 'var(--bad)', background: '#FFF6F2' } : undefined);
  const Msgs = ({ i, j }) => { const l = issues.filter(v => v.m === i && v.c === j); return l.length ? <div role="alert" data-testid="fx-eot-invalid" style={{ padding: '2px 12px 4px ' + (j == null ? 12 : 40) + 'px', fontSize: 10.5, color: '#B23A20' }}>{l.map(v => tr('forensics.v_' + v.code, { field: tr('forensics.vf_' + v.field) })).join(' · ')}</div> : null; };
  const removeMs = (i) => { const m = reg.milestones[i]; if ((m.claims || []).length && !window.confirm(tr('forensics.confirm_remove_milestone', { id: m.id || '—', n: m.claims.length }))) return; save({ ...reg, governing: reg.governing === m.id ? undefined : reg.governing, milestones: reg.milestones.filter((_, k) => k !== i) }); };
  const autoGov = contractSelector({ ...reg, governing: undefined }, last ? finishActivity(last) : null).milestone;
  if (!demo && loading) return <div className="fx"><div className="panel" style={{ padding: 14 }}><span className="cap">{tr('forensics.loading_revisions')}</span></div></div>;
  return (
    <div className="fx" data-testid="fx-eot">
      {due.length > 0 && <div className="panel" role="alert" data-testid="fx-eot-deadlines" style={{ padding: '6px 12px', marginBottom: 10, borderColor: '#E3B7A8', background: '#FBEDE7' }}>
        {due.map(d => <div key={d.ms + d.ev} style={{ fontSize: 11.5, color: d.left < 0 ? 'var(--bad-ink)' : 'var(--warn-ink)' }}>{tr(d.left < 0 ? 'forensics.notice_overdue' : 'forensics.notice_due_in', { ev: d.ev, ms: d.ms, due: d.due, n: Math.abs(d.left) })}</div>)}
      </div>}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 500px', gap: 10, flexGrow: 1, minHeight: 0 }}>
        <div className="panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }}>
          <div className="ph"><span className="lbl">{tr('forensics.edit_register')}</span><span className="cap">{tr('forensics.contract_milestones_and_claims_typed')}</span><div style={{ flexGrow: 1 }} />
            <label className="cap" title={tr('forensics.notice_period_hint')} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, marginRight: 8 }}>{tr('forensics.notice_period_wd')}<input className="inp cellin" type="number" min="0" data-testid="fx-eot-notice-period" style={{ width: 50 }} value={reg.noticeLimitDays ?? ''} disabled={demo} onChange={e => save({ ...reg, noticeLimitDays: num(e.target.value) })} /></label>
            {demo ? <span className="tag sm warn">{tr('forensics.demo_read_only')}</span> : <button className="btn sm" type="button" onClick={() => save({ ...reg, milestones: [...reg.milestones, { id: 'M' + String((reg.milestones.length + 1) * 10).padStart(3, '0'), name: '', act: '', contract: '', ld: '', claims: [] }] })}>{tr('forensics.milestone_2')}</button>}
          </div>
          {reg.milestones.length > 0 && <div className="ph" style={{ gap: 8 }}>
            <label className="lbl" htmlFor="fx-eot-governing">{tr('forensics.governing_milestone')}</label>
            <select id="fx-eot-governing" className="inp cellin" style={{ width: 'auto' }} data-testid="fx-eot-governing" value={reg.governing || ''} disabled={demo} onChange={e => save({ ...reg, governing: e.target.value || undefined })}>
              <option value="">{autoGov ? tr('forensics.governing_auto', { id: autoGov.id }) : tr('forensics.governing_none')}</option>
              {reg.milestones.filter(m => m.id).map(m => <option key={m.id} value={m.id}>{m.id} {m.name}</option>)}
            </select>
            <span className="cap">{tr('forensics.governing_hint')}</span>
          </div>}
          <div style={{ overflow: 'auto', minHeight: 0 }}>
            <div className="r h" style={{ gridTemplateColumns: EG }}><span>ID</span><span>{tr('forensics.name')}</span><span>{tr('forensics.schedule_activity')}</span><span>{tr('forensics.contract_date')}</span><span title={tr('forensics.rfd_date_tip')}>{tr('forensics.rfd_date')}</span><span>{tr('forensics.ld_type')}</span><span title={tr('forensics.place_tip')}>{tr('forensics.location')}</span><span title={tr('forensics.place_tip')}>{tr('forensics.wellhead')}</span><span title={tr('forensics.loadout_tip')}>{tr('forensics.loadout')}</span><span /></div>
            {reg.milestones.map((m, i) => (
              <React.Fragment key={i}>
                <div className="r" style={{ gridTemplateColumns: EG, height: 30, background: 'var(--card)' }}>
                  <input className="inp cellin" style={red(i, null, 'id')} aria-label={tr('forensics.milestone_id')} value={m.id} disabled={demo} onChange={e => setMs(i, { id: e.target.value })} />
                  <input className="inp cellin" style={red(i, null, 'name')} aria-label={tr('forensics.milestone_name')} value={m.name} disabled={demo} onChange={e => setMs(i, { name: e.target.value })} />
                  <select className="inp cellin" aria-label={tr('forensics.linked_activity')} value={m.act} disabled={demo} onChange={e => setMs(i, { act: e.target.value })}>
                    <option value="">{tr('forensics.not_linked')}</option>
                    {acts.filter(a => msIds.has(a.id)).map(a => <option key={a.id} value={a.id}>{a.id} {a.name}</option>)}
                    <optgroup label={tr('forensics.all_activities')}>{acts.filter(a => !msIds.has(a.id)).map(a => <option key={a.id} value={a.id}>{a.id} {a.name}</option>)}</optgroup>
                  </select>
                  <input className="inp cellin" style={red(i, null, 'contract')} type="date" aria-label={tr('forensics.contract_date')} value={m.contract} disabled={demo} onChange={e => setMs(i, { contract: e.target.value })} />
                  <input className="inp cellin" type="date" aria-label={tr('forensics.rfd_date')} title={tr('forensics.rfd_date_tip')} value={m.rfd || ''} disabled={demo} onChange={e => setMs(i, { rfd: e.target.value })} data-testid={'fx-eot-rfd-' + i} />
                  <input className="inp cellin" aria-label={tr('forensics.ld_type')} value={m.ld || ''} disabled={demo} onChange={e => setMs(i, { ld: e.target.value })} placeholder={tr('forensics.whole_works_ld')} />
                  <input className="inp cellin" aria-label={tr('forensics.location')} title={tr('forensics.place_tip')} value={m.location || ''} disabled={demo} onChange={e => setMs(i, { location: e.target.value })} data-testid={'fx-eot-location-' + i} />
                  <input className="inp cellin" aria-label={tr('forensics.wellhead')} title={tr('forensics.place_tip')} value={m.wellhead || ''} disabled={demo} onChange={e => setMs(i, { wellhead: e.target.value })} data-testid={'fx-eot-wellhead-' + i} />
                  <input className="inp cellin" type="date" aria-label={tr('forensics.loadout')} title={tr('forensics.loadout_tip')} value={m.loadout || ''} disabled={demo} onChange={e => setMs(i, { loadout: e.target.value })} data-testid={'fx-eot-loadout-' + i} />
                  {demo ? <span /> : <button className="btn ghost sm" type="button" title={tr('forensics.remove_milestone')} onClick={() => removeMs(i)}>×</button>}
                </div>
                <Msgs i={i} j={null} />
                <div className="r h" style={{ gridTemplateColumns: CG, height: 20 }}><span /><span>{tr('forensics.event')}</span><span>{tr('forensics.claimed_wd')}</span><span>{tr('forensics.awarded_wd')}</span><span>{tr('forensics.notice')}</span><span>{tr('forensics.notice_d')}</span><span>{tr('forensics.limit_d')}</span><span>{tr('forensics.status')}</span><span /></div>
                {(m.claims || []).map((c, j) => (
                  <React.Fragment key={j}>
                  <div className="r" style={{ gridTemplateColumns: CG, height: 28 }}>
                    <span />
                    <input className="inp cellin" style={red(i, j, 'ev')} aria-label={tr('forensics.event')} value={c.ev} disabled={demo} onChange={e => setClaim(i, j, { ev: e.target.value })} />
                    <input className="inp cellin" style={red(i, j, 'claimed')} type="number" min="0" aria-label={tr('forensics.eot_claimed')} value={c.claimed ?? ''} disabled={demo} onChange={e => setClaim(i, j, { claimed: num(e.target.value) })} />
                    <input className="inp cellin" style={red(i, j, 'awarded')} type="number" min="0" aria-label={tr('forensics.eot_awarded')} placeholder={tr('forensics.pending')} value={c.awarded ?? ''} disabled={demo} onChange={e => setClaim(i, j, { awarded: num(e.target.value) })} />
                    <input className="inp cellin" aria-label={tr('forensics.notice_ref')} value={c.notice || ''} disabled={demo} onChange={e => setClaim(i, j, { notice: e.target.value })} />
                    <input className="inp cellin" style={red(i, j, 'noticeDays')} type="number" min="0" aria-label={tr('forensics.notice_served_after_days')} value={c.noticeDays ?? ''} disabled={demo} onChange={e => setClaim(i, j, { noticeDays: num(e.target.value) })} />
                    <input className="inp cellin" style={red(i, j, 'limitDays')} type="number" min="0" aria-label={tr('forensics.time_bar_limit_days')} value={c.limitDays ?? ''} disabled={demo} onChange={e => setClaim(i, j, { limitDays: num(e.target.value) })} />
                    <select className="inp cellin" aria-label={tr('forensics.status')} value={c.status || ''} disabled={demo} onChange={e => setClaim(i, j, { status: e.target.value || undefined })}>
                      <option value="">{tr('forensics.from_dates', { v0: claimStatus({ ...c, status: undefined }) })}</option><option value="time-barred">{tr('forensics.time_barred')}</option><option value="non-compliant">{tr('forensics.non_compliant')}</option>
                    </select>
                    {demo ? <span /> : <button className="btn ghost sm" type="button" title={tr('forensics.remove_claim')} onClick={() => setMs(i, { claims: m.claims.filter((_, k) => k !== j) })}>×</button>}
                  </div>
                  <Msgs i={i} j={j} />
                  </React.Fragment>
                ))}
                {!demo ? <div style={{ padding: '4px 12px 8px' }}><button className="btn ghost sm" type="button" onClick={() => setMs(i, { claims: [...(m.claims || []), { ev: 'EV-' + String((m.claims || []).length + 1).padStart(2, '0'), claimed: null, awarded: null, notice: '' }] })}>{tr('forensics.claim_on', { id: m.id })}</button></div> : null}
              </React.Fragment>
            ))}
            {!reg.milestones.length ? <div className="foot">{tr('forensics.add_the_contract_milestones_with_the')}</div> : null}
          </div>
        </div>
        <EotPanel ctx={ctx} reg={withNoticeDefault(reg)} fc={fc} last={demo ? null : last} onEdit={() => { if (!demo && reg.milestones.length) setMs(reg.milestones.length - 1, { claims: [...(reg.milestones[reg.milestones.length - 1].claims || []), { ev: 'EV-new', claimed: null, awarded: null, notice: '' }] }); }} onExport={(f) => exportRegister(reg, f)} />
      </div>
    </div>
  );
}
EotRegister.caption = fxCaption;
