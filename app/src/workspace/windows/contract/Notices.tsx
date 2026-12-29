// Contract tab, Notices + EoT (CT-07): delay events -> notice and claim deadlines on the form's periods, hooks to the EoT register and the TIA
// window, and the EoT register summary. Events: the TIA event library plus events typed here (ct01.noticeEvents); the date a notice was served
// is ct01.noticeServed[eventId]. Claims are written to the EoT register exactly as the Forensics EoT register does (saveRegisterResult).
import React, { useMemo, useState } from 'react';
import type { ChangeEvent } from 'react';
import type { Ct01Context } from './useCt01.ts';
import { EmptyState, Field, Input, KpiBand, KpiTile, Section, Select, StatusPill, Table, Th } from '../../../design/ui';
import { addStrings } from '../../../i18n/index.js';
import S from '../../../i18n/ws/contractExposure.json' with { type: 'json' };
import { noticeRows, periodsFor } from '../../../analysis/contract/notices.js';
import { formFor } from '../../../analysis/contract/forms.js';
import { loadRegister, saveRegisterResult, registerTotals, ldDate, claimStatus, calOf, contractCalendar } from '../../../analysis/forensics/eot.js';
import { tiaStoreFor, projectKey } from '../../../analysis/forensics/stores.js';
import { dmy } from '../../../analysis/forensics/rev.js';
addStrings(S);

const TONE: Record<string, string> = { ok: 'ok', 'due soon': 'warn', barred: 'bad', unknown: 'none' };
const TIA = 'F113'; // the TIA wizard window
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const msg = (e: unknown): string => (e instanceof Error && e.message) || String(e);
const today = () => new Date().toISOString().slice(0, 10);
const left = (due: string | null | undefined, asOf: string): number | null => (due ? Math.round((Date.parse(due + 'T00:00:00Z') - Date.parse(asOf + 'T00:00:00Z')) / 86400000) : null);

interface NoticeEvent {
  id: string;
  label: string;
  date: string;
  source: 'tia' | 'manual';
}

interface EotClaim {
  ev: string;
  claimed: number | null;
  awarded: number | null;
  notice?: string;
}

interface EotMilestone {
  id: string;
  name?: string;
  contract?: string;
  claims?: EotClaim[];
}

interface EotRegister {
  milestones: EotMilestone[];
  calendar: unknown;
}

interface NoticeRow {
  id: string;
  event: string;
  noticeDue?: string | null;
  claimDue?: string | null;
  status: string;
}

export type NoticesCtx = Ct01Context;

interface NoticesApiLike {
  role?: () => string;
  project?: () => unknown;
  open?: (id: string) => void;
  toast?: (m: string) => void;
  app?: { analysisCtx?: (vals: unknown) => { startDate: string; isDemo?: boolean }; renderVals?: () => unknown; [k: string]: unknown };
}

interface NoticesCt01 {
  agreement?: { form?: string };
  noticeEvents?: { id: string; label: string; date: string }[];
  noticePeriods?: unknown;
  noticeServed?: Record<string, string>;
  [k: string]: unknown;
}

interface ReadResult {
  error?: string;
  key?: string;
  reg?: EotRegister;
  demo?: boolean;
  events?: NoticeEvent[];
}

function read(ctx: Ct01Context): ReadResult {
  const api = ctx.api as NoticesApiLike, ct01 = ctx.ct01 as NoticesCt01 | null;
  const app = api.app!, project = api.project?.(), actx = app.analysisCtx!(app.renderVals!()), key = projectKey(actx) as string;
  const reg = (loadRegister(key, project, actx.startDate) as EotRegister | null) || { milestones: [], calendar: contractCalendar(project, actx.startDate) };
  const tia: NoticeEvent[] = (tiaStoreFor(actx).events() as { id: string; title?: string; date?: string }[]).map((e) => ({ id: e.id, label: e.id + (e.title ? ' ' + e.title : ''), date: e.date || '', source: 'tia' }));
  const typed: NoticeEvent[] = ((ct01 && ct01.noticeEvents) || []).map((e) => ({ ...e, source: 'manual' }));
  return { key, reg, demo: !!actx.isDemo, events: tia.concat(typed) };
}

export default function Notices({ ctx }: { ctx: Ct01Context }) {
  const { t } = ctx, api = ctx.api as NoticesApiLike, ct01 = ctx.ct01 as NoticesCt01 | null, readOnly = api.role?.() === 'viewer';
  const [tick, setTick] = useState(0), [asOf, setAsOf] = useState(today), [ms, setMs] = useState(''), [draft, setDraft] = useState({ label: '', date: '' }), [bad, setBad] = useState(false);
  const m = useMemo<ReadResult>(() => { try { return api.project?.() ? read(ctx) : { error: t('ws.fx2.no_project') }; } catch (e) { return { error: msg(e) }; } }, [ct01, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  if (m.error || !m.reg || !m.events) return <div role="alert" className="c4-note c4-bad" data-testid="ct-notices-error">{t('ws.ct.notices.error', { m: m.error })}</div>;

  const form = formFor(ct01 && ct01.agreement && ct01.agreement.form) as { notice?: unknown; verify: string[] } | null;
  const periods = periodsFor(form && form.notice, ct01 && ct01.noticePeriods) as { delayDays: number; claimDays?: number | null; unit: string; timeBar?: boolean; overridden?: boolean } | null;
  const served = (ct01 && ct01.noticeServed) || {}, cal = calOf(m.reg);
  const rows = noticeRows(m.events.map((e) => ({ ...e, noticed: served[e.id] || '' })), periods, cal, asOf) as NoticeRow[];
  const inReg = new Set(m.reg.milestones.flatMap((x) => (x.claims || []).map((c) => c.ev)));
  const target = m.reg.milestones.find((x) => x.id === ms) || m.reg.milestones[0];
  const tot = registerTotals(m.reg) as { claimed: number; awarded: number; pending: number; excluded: number; claims: number };
  const claims = m.reg.milestones.flatMap((x) => (x.claims || []).map((c) => ({ ms: x, c })));
  const noEot = m.demo ? t('ws.ct.notices.eot_demo') : !m.reg.milestones.length ? t('ws.ct.notices.eot_none') : '';

  const setServed = (id: string, v: string) => ctx.set('noticeServed', { ...served, [id]: v }, 'Contract notice');
  const addEvent = () => {
    if (!draft.label.trim() || !ISO.test(draft.date)) { setBad(true); return; }
    const list = (ct01 && ct01.noticeEvents) || [], used = new Set(list.map((e) => e.id));
    let n = list.length + 1; while (used.has('N-' + String(n).padStart(2, '0'))) n++;
    const r = ctx.set('noticeEvents', [...list, { id: 'N-' + String(n).padStart(2, '0'), label: draft.label.trim(), date: draft.date }], 'Contract notice') as { ok?: boolean } | undefined;
    if (!r || r.ok !== false) { setDraft({ label: '', date: '' }); setBad(false); }
  };
  const toEot = (e: NoticeEvent) => {
    if (!m.reg || !target) return;
    const next = { ...m.reg, milestones: m.reg.milestones.map((x) => (x === target ? { ...x, claims: [...(x.claims || []), { ev: e.id, claimed: null, awarded: null, notice: served[e.id] || '' }] } : x)) };
    const res = saveRegisterResult(m.key, next) as { ok: boolean; error?: string };
    if (res.ok) { api.toast?.(t('ws.ct.notices.eot_saved', { e: e.id, m: target.id })); setTick((n) => n + 1); } else api.toast?.(t('ws.ct.notices.eot_fail', { m: res.error }));
  };
  const u = periods ? t('ws.ct.notices.u.' + periods.unit) : '';

  return (
    <div data-testid="ct-sec-notices" style={{ display: 'grid', gap: 12 }}>
      {readOnly ? <StatusPill tone="warn" testid="ct-notices-viewer">{t('ws.ct.notices.viewer')}</StatusPill> : null}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <span data-testid="ct-notices-periods">{periods
          ? <StatusPill tone="none" dot={false}>{t('ws.ct.notices.periods', { d: periods.delayDays, c: periods.claimDays ?? '—', u, b: periods.timeBar ? t('ws.ct.notices.bar') : '' })}</StatusPill>
          : <StatusPill tone="warn">{t('ws.ct.notices.periods_none')}</StatusPill>}
          {periods && !periods.overridden && form && form.verify.includes('notice.delayDays') ? <> <StatusPill tone="warn" dot={false} title={t('ws.ct.notices.verify_tip')} testid="ct-notices-verify">{t('ws.ct.notices.verify')}</StatusPill></> : null}</span>
        <Field label={t('ws.ct.notices.asof')}><Input type="date" value={asOf} onChange={(e: ChangeEvent<HTMLInputElement>) => ISO.test(e.target.value) && setAsOf(e.target.value)} data-testid="ct-notices-asof" /></Field>
      </div>

      <Section title={t('ws.ct.notices.title')} testid="ct-notices-register">
        <div className="c4-note" style={{ padding: '0 0 6px' }}>{t('ws.ct.notices.basis')}</div>
        {!rows.length ? (
          <EmptyState title={t('ws.ct.notices.empty_t')} body={t('ws.ct.notices.empty_b')} testid="ct-notices-empty">
            {!ct01 ? (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
                <button type="button" className="btn primary sm" data-testid="ct-notices-goto-agreement" onClick={() => ctx.openSection('agreement')}>{t('ws.ct.cta_agreement')}</button>
                {!readOnly && <button type="button" className="btn sm" data-testid="ct-notices-load-sample" onClick={() => ctx.loadSample()}>{t('ws.ct.cta_sample')}</button>}
              </div>
            ) : null}
          </EmptyState>
        ) : (
          <Table label={t('ws.ct.notices.label')} dense testid="ct-notices-table">
            <thead><tr><Th>{t('ws.ct.notices.c.ev')}</Th><Th>{t('ws.ct.notices.c.date')}</Th><Th>{t('ws.ct.notices.c.due')}</Th><Th>{t('ws.ct.notices.c.claim')}</Th><Th>{t('ws.ct.notices.c.served')}</Th><Th num>{t('ws.ct.notices.c.left')}</Th><Th>{t('ws.ct.notices.c.st')}</Th><Th>{t('ws.ct.notices.c.src')}</Th><Th>{t('ws.ct.notices.c.act')}</Th></tr></thead>
            <tbody>{rows.map((r, i) => { const e = m.events![i], d = left(r.noticeDue, asOf); return (
              <tr key={r.id} data-testid={'ct-notice-' + r.id}>
                <td title={r.event}>{r.event}</td><td>{dmy(e.date)}</td><td>{dmy(r.noticeDue)}</td><td>{dmy(r.claimDue)}</td>
                <td><Input type="date" value={served[r.id] || ''} disabled={readOnly} aria-label={t('ws.ct.notices.served_label', { e: r.id })} onChange={(x: ChangeEvent<HTMLInputElement>) => (x.target.value === '' || ISO.test(x.target.value)) && setServed(r.id, x.target.value)} data-testid={'ct-notice-served-' + r.id} /></td>
                <td className="num">{served[r.id] || d == null ? '—' : d}</td>
                <td><StatusPill tone={TONE[r.status]} testid={'ct-notice-status-' + r.id}>{t('ws.ct.notices.st.' + r.status)}</StatusPill></td>
                <td>{t('ws.ct.notices.src.' + e.source)}</td>
                <td style={{ whiteSpace: 'normal', overflow: 'visible', textOverflow: 'clip', minWidth: 280 }}>
                  {inReg.has(r.id) ? <StatusPill tone="ok" dot={false}>{t('ws.ct.notices.in_eot')}</StatusPill>
                    : <button type="button" className="btn sm" disabled={readOnly || !!noEot} title={noEot || t('ws.ct.notices.to_eot_tip')} onClick={() => toEot(e)} data-testid={'ct-notice-eot-' + r.id}>{t('ws.ct.notices.to_eot')}</button>}
                  {' '}<button type="button" className="btn sm" title={t('ws.ct.notices.to_tia_tip')} onClick={() => api.open?.(TIA)} data-testid={'ct-notice-tia-' + r.id}>{t('ws.ct.notices.to_tia')}</button>
                  {e.source === 'manual' && !readOnly ? <>{' '}<button type="button" className="btn ghost sm" aria-label={t('ws.ct.notices.remove_label', { e: r.id })} onClick={() => ctx.set('noticeEvents', (ct01?.noticeEvents || []).filter((x) => x.id !== r.id), 'Contract notice')} data-testid={'ct-notice-rm-' + r.id}>{t('ws.ct.notices.remove')}</button></> : null}
                </td>
              </tr>); })}</tbody>
          </Table>)}
        {noEot && rows.length ? <div className="c4-note" style={{ padding: '6px 0 0' }} data-testid="ct-notices-eot-why">{noEot}</div> : null}
        {m.reg.milestones.length > 1 && !m.demo ? (
          <Field label={t('ws.ct.notices.eot_ms')}><Select value={target.id} onChange={(e: ChangeEvent<HTMLSelectElement>) => setMs(e.target.value)} data-testid="ct-notices-eot-ms">{m.reg.milestones.map((x) => <option key={x.id} value={x.id}>{x.id + ' ' + (x.name || '')}</option>)}</Select></Field>) : null}
      </Section>

      <Section title={t('ws.ct.notices.add_title')} testid="ct-notices-add">
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end', padding: 8 }}>
          <Field label={t('ws.ct.notices.add_label')} error={bad && !draft.label.trim() ? t('ws.ct.notices.add_bad') : undefined}><Input value={draft.label} disabled={readOnly} onChange={(e: ChangeEvent<HTMLInputElement>) => setDraft({ ...draft, label: e.target.value })} style={{ width: 260 }} data-testid="ct-notices-add-label" /></Field>
          <Field label={t('ws.ct.notices.add_date')} error={bad && !ISO.test(draft.date) ? t('ws.ct.notices.add_bad') : undefined}><Input type="date" value={draft.date} disabled={readOnly} onChange={(e: ChangeEvent<HTMLInputElement>) => setDraft({ ...draft, date: e.target.value })} data-testid="ct-notices-add-date" /></Field>
          <button type="button" className="btn primary sm" disabled={readOnly} onClick={addEvent} data-testid="ct-notices-add-go">{t('ws.ct.notices.add')}</button>
        </div>
      </Section>

      <Section title={t('ws.ct.notices.eot_title')} testid="ct-notices-eot">
        <KpiBand cols={4} label={t('ws.ct.notices.eot_title')} testid="ct-notices-eot-kpis">
          <KpiTile label={t('ws.ct.notices.k.claimed')} value={tot.claimed} unit={' ' + t('ws.ct.notices.k.wd')} note={tot.claims + ' ' + t('ws.ct.notices.k.claims')} testid="ct-eot-claimed" />
          <KpiTile label={t('ws.ct.notices.k.awarded')} value={tot.awarded} unit={' ' + t('ws.ct.notices.k.wd')} testid="ct-eot-awarded" />
          <KpiTile label={t('ws.ct.notices.k.pending')} value={tot.pending} unit={' ' + t('ws.ct.notices.k.claims')} testid="ct-eot-pending" />
          <KpiTile label={t('ws.ct.notices.k.barred')} value={tot.excluded} unit={' ' + t('ws.ct.notices.k.claims')} tone={tot.excluded ? 'bad' : undefined} testid="ct-eot-barred" />
        </KpiBand>
        <div className="c4-note" style={{ padding: '6px 0' }}>{t('ws.ct.notices.eot_basis')}</div>
        {!claims.length ? <EmptyState title={t('ws.ct.notices.eot_empty_t')} body={t('ws.ct.notices.eot_empty_b')} testid="ct-eot-empty" /> : (
          <Table label={t('ws.ct.notices.eot_label')} dense testid="ct-eot-table">
            <thead><tr><Th>{t('ws.ct.notices.e.ms')}</Th><Th>{t('ws.ct.notices.e.contract')}</Th><Th>{t('ws.ct.notices.e.ld')}</Th><Th>{t('ws.ct.notices.e.ev')}</Th><Th num>{t('ws.ct.notices.e.claimed')}</Th><Th num>{t('ws.ct.notices.e.awarded')}</Th><Th>{t('ws.ct.notices.e.st')}</Th></tr></thead>
            <tbody>{claims.map(({ ms: x, c }, i) => { const cs = claimStatus(c) as string; return (
              <tr key={x.id + c.ev + i}><td title={x.name}><b>{x.id}</b> {x.name}</td><td>{dmy(x.contract)}</td><td>{dmy((ldDate(x, cal) as { iso: string }).iso)}</td><td>{c.ev}</td>
                <td className="num">{c.claimed ?? '—'}</td><td className="num">{c.awarded == null ? t('ws.ct.notices.e.pending') : c.awarded}</td>
                <td><StatusPill tone={cs === 'in time' ? 'ok' : 'bad'}>{t('ws.ct.notices.cs.' + cs)}</StatusPill></td></tr>); })}</tbody>
          </Table>)}
      </Section>
    </div>
  );
}
