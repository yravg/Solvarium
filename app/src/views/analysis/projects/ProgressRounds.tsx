import React, { useRef, useState } from 'react';
import type { CSSProperties, ReactElement } from 'react';
import { Th, Tag } from '../reports/bits.tsx';
import { dmy, isoAdd } from '../../../analysis/reports/portfolio.ts';
import { ROUND_KIND, assignLeads, listRounds, openRound, markSent, chase, chaseLog, overdue } from '../../../analysis/reports/progressStore.ts';
import { latestCutoff } from '../../../projects/store.ts';
import { tr } from '../../../i18n/index.js';
import { keyActivate } from '../../../util/keyActivate.ts';

export interface ProgressLead {
  id: number;
  discipline: string;
  name: string;
  wbs: string[];
  status: string;
  dueDate: string;
  sentAt: string | null;
  returnedAt: string | null;
  file: string | null;
}

export interface ProgressRound {
  id: number;
  v: number;
  dataDate: string;
  createdAt: string;
  status: string;
  acceptedCid: string | null;
  leads: ProgressLead[];
}

export interface ProgressRoundSelection {
  roundId: number | null;
  leadId: number | null;
}

interface RecordApi {
  saveRecord: (cid: unknown, kind: string, rec: Record<string, any>) => Record<string, any>;
  loadRecords: (cid: unknown, kind: string) => Record<string, any>[];
  deleteRecord: (cid: unknown, kind: string, id: unknown) => boolean;
}

interface NewRoundDialogState {
  dataDate: string;
  dueDate: string;
  map: Record<string, string>;
  names: Record<string, string>;
}

export interface ProgressRoundsProps {
  ctx: {
    store: { rows?: Array<{ id: string; cutoffs?: unknown[] }>; openId?: string; api?: RecordApi };
    project?: { activities?: Array<{ wbs?: string }> } | null;
    meta: { name?: string };
    toast: (msg: string) => void;
    [key: string]: unknown;
  };
  real?: boolean;
  sel?: ProgressRoundSelection | null;
  setSel: (sel: ProgressRoundSelection) => void;
  onChange?: () => void;
}

// Progress rounds (F36, T-58-01/02/04/10): one round per data date, one row per discipline lead with its return
// status, a New round dialog that assigns top-level WBS to disciplines, and a chase view with overdue badges and
// Copy reminder. Real projects keep rounds in the Projects store (progressStore.js); the demo runs the same calls
// on an in-memory fixture store.
const DEMO_TODAY = '2024-11-01';
const lead = (id: number, discipline: string, name: string, wbs: string, status: string, dueDate: string): ProgressLead =>
  ({ id, discipline, name, wbs: [wbs], status, dueDate, sentAt: status === 'not-sent' ? null : '2024-10-24T09:00:00Z', returnedAt: null, file: null });
const DEMO_ROUNDS = (): ProgressRound[] => [
  { id: 1, v: 1, dataDate: '2024-09-30', createdAt: '2024-09-23T09:00:00Z', status: 'accepted', acceptedCid: null, leads: [
    lead(1, 'Civils', 'R. Hale', 'Groundworks & foundations', 'accepted', '2024-09-27'), lead(2, 'Envelope', 'S. Park', 'Envelope', 'accepted', '2024-09-27'),
    lead(3, 'MEP', 'D. Osei', 'Internals & MEP', 'accepted', '2024-09-27')] },
  { id: 2, v: 1, dataDate: '2024-10-31', createdAt: '2024-10-24T09:00:00Z', status: 'open', acceptedCid: null, leads: [
    lead(1, 'Civils', 'R. Hale', 'Groundworks & foundations', 'accepted', '2024-10-29'), lead(2, 'Envelope', 'S. Park', 'Envelope', 'returned', '2024-10-29'),
    lead(3, 'MEP', 'D. Osei', 'Internals & MEP', 'returned', '2024-10-29'), lead(4, 'Fit-out', 'L. Moreau', 'Superstructure', 'awaiting', '2024-10-25'),
    lead(5, 'Commissioning', 'J. Tan', 'Externals & handover', 'not-sent', '2024-10-29')] },
];
// The three record calls of the Projects store over a plain object (demo only).
function memStore(seed: ProgressRound[]): RecordApi {
  const kinds: Record<string, Record<string, any>[]> = { [ROUND_KIND]: seed };
  return {
    saveRecord(_cid, kind, rec) { const rows = kinds[kind] || (kinds[kind] = []); const id = rec.id ?? rows.reduce((m, r) => Math.max(m, r.id), 0) + 1; const row = { ...rec, id }; const i = rows.findIndex(r => r.id === id); if (i < 0) rows.push(row); else rows[i] = row; return row; },
    loadRecords(_cid, kind) { return (kinds[kind] || []).map(r => ({ ...r })); },
    deleteRecord(_cid, kind, id) { const n = (kinds[kind] || []).length; kinds[kind] = (kinds[kind] || []).filter(r => r.id !== id); return kinds[kind].length < n; },
  };
}
const STATUS_TAG: Record<string, string | null> = { 'not-sent': null, awaiting: 'warn', returned: 'ok', accepted: 'ok' };
const statusLabel = (s: string): string => tr('projects.lead_status_' + s.replace('-', '_'));
const field: CSSProperties = { height: 24, fontSize: 11.5, padding: '0 6px', border: '1px solid var(--line-2)', borderRadius: 5, boxSizing: 'border-box' };
const LEADS = '104px minmax(0, 1fr) 70px 92px 86px';

// sel = { roundId, leadId } picked by the parent (Import return stages into that lead); onChange() after any write.
export default function ProgressRounds({ ctx, real, sel, setSel, onChange }: ProgressRoundsProps): ReactElement {
  const demo = useRef<RecordApi | null>(null);
  if (!real && !demo.current) demo.current = memStore(DEMO_ROUNDS());
  const [, bump] = useState(0);
  const [dlg, setDlg] = useState<NewRoundDialogState | null>(null); // New round form
  const [err, setErr] = useState<string | null>(null);
  const [chaseOpen, setChaseOpen] = useState(false);
  const row = real ? (ctx.store.rows || []).find(r => r.id === ctx.store.openId) : null;
  const cut = row ? latestCutoff(row) : null;
  const api = real ? ctx.store.api : demo.current, cid = real ? cut && cut.id : 0;
  const today = real ? new Date().toISOString().slice(0, 10) : DEMO_TODAY;
  const rounds: ProgressRound[] = api && (!real || cid) ? listRounds(api, cid) : [];
  const round = rounds.find(r => r.id === (sel && sel.roundId)) || rounds[0] || null;
  const late: Array<{ lead: ProgressLead; days: number }> = round ? overdue(round, today) : [];
  const lateOf = (l: ProgressLead): number | undefined => (late.find(o => o.lead.id === l.id) || { days: undefined }).days;
  const log: Array<{ leadId: number; at: string }> = round ? chaseLog(api, cid, round.id) : [];
  const changed = (): void => { bump(n => n + 1); onChange && onChange(); };
  const act = (f: () => void): void => { try { f(); setErr(null); changed(); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } };

  // ---- New round dialog: data date, due date, top-level WBS → discipline and lead name
  const wbsTop = (): string[] => [...new Set(((ctx.project && ctx.project.activities) || []).map(a => String(a.wbs || '').split(' / ')[0]))].sort();
  const openDlg = (): void => {
    if (real && !cut) { ctx.toast(tr('projects.open_a_saved_project_first')); return; }
    const dd = real ? isoAdd(cut.cutoff_date, 7) : '2024-11-30';
    setDlg({ dataDate: dd, dueDate: isoAdd(dd, -2), map: Object.fromEntries(wbsTop().map(w => [w, w ? w.split(/[ &,]/)[0] : tr('projects.round_whole_project')])), names: {} });
  };
  const create = (): void => act(() => {
    if (!dlg) return;
    const leads = assignLeads(dlg.map, { dueDate: dlg.dueDate, names: dlg.names });
    const r = openRound(api, cid, { dataDate: dlg.dataDate, leads, at: undefined });
    setDlg(null); setSel({ roundId: r.id, leadId: null });
    ctx.toast(tr('projects.round_opened', { date: dmy(r.dataDate), n: leads.length }));
  });

  // ---- chase: copy a reminder for one lead and log it
  const reminder = (l: ProgressLead): string => tr('projects.round_reminder_text', { name: l.name || l.discipline, discipline: l.discipline, date: dmy(round!.dataDate), due: dmy(l.dueDate), project: ctx.meta.name || '' });
  const copyReminder = async (l: ProgressLead): Promise<void> => {
    try { await navigator.clipboard.writeText(reminder(l)); } catch { /* clipboard blocked: the chase is still logged */ }
    act(() => chase(api, cid, round!.id, l.id, { note: 'reminder copied' }));
    ctx.toast(tr('projects.round_reminder_copied', { who: l.name || l.discipline }));
  };

  const disc = dlg ? [...new Set(Object.values(dlg.map).map(s => s.trim()).filter(Boolean))] : [];
  return (
    <div data-testid="progress-rounds" style={{ padding: '6px 14px 0', display: 'flex', flexDirection: 'column', gap: 4 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
        <span className="lbl">{tr('projects.rounds')}</span>
        {rounds.map(r => (
          <button key={r.id} type="button" className={'btn sm' + (round && r.id === round.id ? '' : ' ghost')} onClick={() => setSel({ roundId: r.id, leadId: null })}>
            {dmy(r.dataDate)} · {tr('projects.round_returned_of', { n: r.leads.filter(l => l.status === 'returned' || l.status === 'accepted').length, total: r.leads.length })}{r.status === 'accepted' ? ' · ' + tr('projects.lead_status_accepted') : ''}
          </button>
        ))}
        {!rounds.length ? <span className="cap" style={{ fontSize: 11 }}>{tr('projects.no_rounds_yet')}</span> : null}
        <div style={{ flexGrow: 1 }} />
        <button className="btn sm" type="button" data-testid="new-round" onClick={openDlg}>{tr('projects.new_round')}</button>
      </div>

      {dlg ? (
        <div role="dialog" aria-label={tr('projects.new_round')} data-testid="new-round-dialog" style={{ border: '1px solid var(--line-2)', borderRadius: 8, padding: '8px 12px', display: 'flex', flexDirection: 'column', gap: 6, fontSize: 11.5 }}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <span className="lbl">{tr('projects.round_data_date')}</span><input type="date" style={field} value={dlg.dataDate} onChange={e => setDlg({ ...dlg, dataDate: e.target.value })} aria-label={tr('projects.round_data_date')} />
            <span className="lbl">{tr('projects.round_due')}</span><input type="date" style={field} value={dlg.dueDate} onChange={e => setDlg({ ...dlg, dueDate: e.target.value })} aria-label={tr('projects.round_due')} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 130px', gap: '4px 10px', alignItems: 'center' }}>
            <Th>WBS</Th><Th>{tr('projects.discipline')}</Th>
            {Object.entries(dlg.map).map(([w, d]) => (
              <React.Fragment key={w}>
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{w || tr('projects.round_whole_project')}</span>
                <input style={field} value={d} onChange={e => setDlg({ ...dlg, map: { ...dlg.map, [w]: e.target.value } })} aria-label={tr('projects.discipline_for', { wbs: w })} />
              </React.Fragment>
            ))}
          </div>
          {disc.length ? (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <span className="lbl">{tr('projects.round_leads')}</span>
              {disc.map(d => <input key={d} style={{ ...field, width: 130 }} placeholder={d} value={dlg.names[d] || ''} onChange={e => setDlg({ ...dlg, names: { ...dlg.names, [d]: e.target.value } })} aria-label={tr('projects.lead_for', { discipline: d })} />)}
            </div>
          ) : null}
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <span className="cap" style={{ fontSize: 10.5 }}>{tr('projects.round_n_leads', { n: disc.length })}</span>
            <div style={{ flexGrow: 1 }} />
            <button className="btn ghost sm" type="button" onClick={() => { setDlg(null); setErr(null); }}>{tr('projects.cancel')}</button>
            <button className="btn primary sm" type="button" disabled={!disc.length} onClick={create}>{tr('projects.open_round')}</button>
          </div>
        </div>
      ) : null}
      {err ? <div role="alert" style={{ fontSize: 11, color: 'var(--bad-ink)' }}>{err}</div> : null}

      {round ? (
        <>
          {round.leads.some(l => l.status === 'returned') ? <div role="status" data-testid="round-proposed-banner" style={{ fontSize: 11.5, fontWeight: 600, padding: '4px 8px', borderRadius: 6, background: '#FBF3DF', color: '#8A5A0B' }}>{tr('projects.round_proposed_only')}</div> : null}
          <div style={{ display: 'grid', gridTemplateColumns: LEADS, gap: 8, alignItems: 'center', height: 22, borderBottom: '1px solid var(--line)' }}><Th>{tr('projects.discipline')}</Th><Th>{tr('projects.lead')}</Th><Th>{tr('projects.round_due')}</Th><Th>{tr('projects.status')}</Th><span /></div>
          {round.leads.map(l => (
            <div key={l.id} data-testid="round-lead" onClick={() => setSel({ roundId: round.id, leadId: l.id })} style={{ display: 'grid', gridTemplateColumns: LEADS, gap: 8, alignItems: 'center', height: 25, borderBottom: '1px solid #F0E8D8', fontSize: 11.5, cursor: 'pointer', background: sel && sel.leadId === l.id ? '#F7F7F7' : undefined }} tabIndex={0} onKeyDown={keyActivate(() => setSel({ roundId: round.id, leadId: l.id }))}>
              <b style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{l.discipline}</b>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--muted)' }}>{l.name || '—'} <span className="mono" style={{ fontSize: 9.5 }}>{l.wbs.join(', ')}</span></span>
              <span className="mono" style={{ fontSize: 10.5 }}>{dmy(l.dueDate)}</span>
              <span style={{ display: 'flex', gap: 4, alignItems: 'center' }}><Tag kind={STATUS_TAG[l.status]}>{statusLabel(l.status)}</Tag>{lateOf(l) ? <Tag kind="bad">{tr('projects.overdue_days', { n: lateOf(l) })}</Tag> : null}</span>
              <span style={{ textAlign: 'right' }}>{l.status === 'not-sent' && round.status === 'open' ? <button className="btn ghost sm" type="button" onClick={e => { e.stopPropagation(); act(() => markSent(api, cid, round.id, l.id)); }}>{tr('projects.mark_sent')}</button> : null}</span>
            </div>
          ))}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, height: 28, fontSize: 11.5 }}>
            <span className="lbl">{tr('projects.outstanding_2')}</span><b>{tr('projects.round_outstanding', { n: round.leads.filter(l => l.status === 'not-sent' || l.status === 'awaiting').length, total: round.leads.length })}</b>
            {late.length ? <Tag kind="bad">{tr('projects.round_n_overdue', { n: late.length })}</Tag> : null}
            <div style={{ flexGrow: 1 }} />
            <button className="btn ghost sm" type="button" data-testid="chase-view" onClick={() => setChaseOpen(!chaseOpen)}>{chaseOpen ? tr('projects.hide_chase') : tr('projects.chase_view')}</button>
          </div>
          {chaseOpen ? (
            <div data-testid="chase-panel" style={{ border: '1px solid var(--line)', borderRadius: 8, padding: '6px 10px', display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11.5 }}>
              {round.leads.filter(l => l.status === 'not-sent' || l.status === 'awaiting').map(l => {
                const last = log.filter(c => c.leadId === l.id).pop();
                return (
                  <div key={l.id} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <b>{l.discipline}</b><span style={{ color: 'var(--muted)' }}>{l.name}</span>
                    {lateOf(l) ? <Tag kind="bad">{tr('projects.overdue_days', { n: lateOf(l) })}</Tag> : <span className="mono" style={{ fontSize: 10 }}>{tr('projects.due_on', { date: dmy(l.dueDate) })}</span>}
                    <span className="mono" style={{ fontSize: 10, color: 'var(--muted)' }}>{last ? tr('projects.last_chased', { at: String(last.at).slice(0, 16).replace('T', ' ') }) : tr('projects.never_chased')}</span>
                    <div style={{ flexGrow: 1 }} />
                    <button className="btn sm" type="button" onClick={() => copyReminder(l)}>{tr('projects.copy_reminder')}</button>
                  </div>
                );
              })}
              {!round.leads.some(l => l.status === 'not-sent' || l.status === 'awaiting') ? <span className="cap">{tr('projects.nobody_to_chase')}</span> : null}
              {log.length ? <div className="mono" style={{ fontSize: 10, color: 'var(--muted)' }}>{tr('projects.chase_log', { n: log.length })}</div> : null}
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
