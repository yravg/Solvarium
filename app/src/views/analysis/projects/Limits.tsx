import { useState } from 'react';
import type { CSSProperties, ReactElement, ReactNode } from 'react';
import { Tag, download } from '../reports/bits.tsx';
import { identityOf, fmtDmy, fmtDmyHm } from '../../../analysis/reports/plan.ts';
import { latestCutoff } from '../../../projects/store.ts';
import { tr } from '../../../i18n/index.js';
import { isUnlimited } from '../../../billing/plans.js';
import { openHelp } from '../../../help/open.js';
import Retention from './Retention.tsx';

export interface LimitSlot {
  id?: string;
  row?: Record<string, any>;
  name: string;
  identity: string;
  current: string;
  inside: string;
  noSlot?: boolean;
  size: string;
  note: string;
  open?: boolean;
  readOnly?: boolean;
}

export interface LimitRefused {
  title: string;
  sub: string;
  when: string;
  message: string;
  detail: string;
}

export interface LimitArchived {
  id?: string;
  name: string;
  identity: string;
  at: string;
  revs: string;
}

export interface LimitsModel {
  caption: string;
  used: number;
  limit: number;
  free: number;
  unlimited?: boolean;
  slots: LimitSlot[];
  refused: LimitRefused | null;
  archived: LimitArchived[];
  archivesUsed: number;
  archivesPer: number;
  weekOf: string;
  resetsAt: string;
  pending?: number;
  audit: Array<[string, string, string, string]>;
}

export interface RefusalProps {
  m: LimitsModel;
  left: number;
  real: boolean;
  ctx: Record<string, any>;
  initial?: { pick?: number | null; done?: string | null };
}

const TagBadge = Tag as (props: { kind?: string; style?: CSSProperties; children?: ReactNode }) => ReactElement;

// Projects · Plan & limits (Limits.dc.html, F46). Demo account from the artboard; the real store otherwise.
const DEMO: LimitsModel = {
  get caption() { return tr('projects.free_plan_demo_account_checked_15_10'); }, used: 2, limit: 2, free: 0,
  slots: [
    { name: 'Riverside · 30', identity: 'RIV30 · demo-p6-db', current: 'rev 07 · 15/10/2024 08:00', inside: '7 revisions · 1 baseline', noSlot: true, size: '30 activities · 6 resources', get note() { return tr('projects.demo_project'); }, open: true },
    { name: 'Harbour Works · 12', identity: 'HBW12 · demo-p6-db', current: 'rev 01 · 14/10/2024 08:00', inside: '1 revision · 0 baselines', size: '12 activities · 3 resources', get note() { return tr('projects.imported_14_10_2024_09_42'); } },
  ],
  refused: { get title() { return tr('projects.import_refused_third_schedule'); }, get sub() { return tr('projects.quay_wall_40_xer_new_identity_qwl40'); }, when: '15/10/2024 10:20', message: 'Free plan: 2 active projects. Archive one (1 archive left this week) or upgrade.', get detail() { return tr('projects.nothing_was_imported_the_file_is_not'); } },
  archived: [
    { name: 'Pump Station · 08', identity: 'PMP08 · demo-p6-db', at: '14/10/2024 09:30', revs: '4 revisions' },
    { name: 'Canal Bridge · 20', identity: 'CNB20 · demo-p6-db', at: '23/09/2024 11:15', revs: '9 revisions' },
  ],
  archivesUsed: 1, archivesPer: 2, weekOf: '14/10/2024', resetsAt: 'Mon 21/10/2024 00:00',
  audit: [
    ['14/10 09:30', 'Archive', 'Pump Station · 08 · 1 of 2 this week', 'allow'],
    ['14/10 09:42', 'Import', 'Harbour Works · 12 · slot 2 of 2', 'allow'],
    ['15/10 08:05', 'Import', 'Riverside · 30 rev 07 · revision, no slot', 'allow'],
    ['15/10 10:14', 'Un-archive', 'Canal Bridge · 20 · no free slot', 'refuse'],
    ['15/10 10:20', 'Import', 'Quay Wall · 40 · 2 of 2 active', 'refuse'],
  ],
};
// T-14-04 mock: the demo account after Pro → Free. Three projects, the newest is beyond the limit and read-only.
// Shown with ?plan=downgraded (or ctx.planDemo) until T-14-12 wires the real downgrade.
const DOWNGRADED: LimitsModel = {
  ...DEMO,
  get caption() { return tr('projects.downgraded_caption'); }, used: 3, free: 0, refused: null,
  slots: [...DEMO.slots, { name: 'Quay Wall · 40', identity: 'QWL40 · demo-p6-db', current: 'rev 03 · 12/10/2024 08:00', inside: '3 revisions · 1 baseline', size: '40 activities · 8 resources', get note() { return tr('projects.readonly_note'); }, readOnly: true }],
};
const ACTION: Record<string, string> = { import: 'Import', archive: 'Archive', unarchive: 'Un-archive' };
const plural = (n: number, w: string): string => n + ' ' + w + (n === 1 ? '' : 's');

function realModel(store: Record<string, any>): LimitsModel {
  const s = store.api.planStatus();
  const rows: Array<Record<string, any>> = store.rows || [];
  const byId = new Map(rows.map(r => [r.id, r]));
  const ident = (p: Record<string, any>): string => { const i = identityOf(p); return i.short + ' · ' + (i.db || 'local'); };
  const audit: Array<Record<string, any>> = store.api.audit().filter((a: { result?: string }) => a.result);
  const lastRefused = [...audit].reverse().find(a => a.action === 'import' && a.result === 'refuse');
  const now = Date.now();
  return {
    caption: tr(s.plan.tier === 'pro' ? 'billing.pro_plan_checked' : s.plan.tier === 'plus' ? 'billing.plus_plan_checked' : 'projects.free_plan_checked', { v0: s.enforced ? 'enforced' : 'local build, limits not enforced', v1: fmtDmyHm(now) }),
    used: s.used, limit: s.limit, free: s.free, unlimited: isUnlimited(s.plan),
    slots: (s.active as Array<Record<string, any>>).map(p0 => {
      const p = byId.get(p0.id) || p0; const c = latestCutoff(p);
      return { id: p.id, row: p, name: p.name, identity: ident(p), current: c ? c.label + ' · ' + c.cutoff_date : '—', inside: plural(p.cutoffs.length, 'revision'), noSlot: p.cutoffs.length > 1,
        size: (c ? c.activity_count : 0) + ' activities', note: p.kind === 'demo' ? tr('projects.demo_project') : 'edited ' + String(p.updated_at || '').slice(0, 10), open: p.id === store.openId, readOnly: s.readOnlyIds.includes(p.id) };
    }),
    refused: lastRefused ? { title: tr('projects.import_refused'), sub: lastRefused.subject, when: fmtDmyHm(Date.parse(lastRefused.at)), message: lastRefused.message, detail: tr('projects.nothing_was_imported_a_new_revision_of') } : null,
    archived: (s.archived as Array<Record<string, any>>).map(p => ({ id: p.id, name: p.name, identity: ident(p), at: fmtDmyHm(Date.parse(p.archived_at)), revs: plural(p.cutoffs.length, 'revision') })),
    archivesUsed: s.archivesUsed, archivesPer: s.plan.archivesPerWeek, weekOf: fmtDmy(s.weekOf, s.tz), resetsAt: tr('projects.mon_00_00', { v0: fmtDmy(s.resetsAt, s.tz) }),
    pending: s.pending || 0,
    audit: audit.slice(-8).map(a => [fmtDmyHm(Date.parse(a.at)).slice(0, 5) + ' ' + fmtDmyHm(Date.parse(a.at)).slice(-5), ACTION[a.action] || a.action, a.subject + (a.message ? ' · ' + a.message : ''), a.result]),
  };
}

export default function Limits({ ctx }: { ctx: Record<string, any> }): ReactElement {
  const real = !ctx.isDemo && !!ctx.store;
  const m = modelOf(ctx);
  const act = (fn: () => Promise<unknown>, done?: string) => async (): Promise<void> => {
    if (!real) { ctx.toast(tr('projects.demo_account_archive_and_un_archive')); return; }
    try { await fn(); await ctx.store.reload(); if (done) ctx.toast(done); } catch (e) { await ctx.store.reload(); ctx.toast((e as Error).message); }
  };
  const archive = (s: LimitSlot) => act(() => ctx.store.api.archiveProject(s.id), s.name + ' archived');
  const unarchive = (a: LimitArchived) => act(() => ctx.store.api.unarchiveProject(a.id), tr('projects.is_active_again', { name: a.name }));
  const exportAudit = (): void => {
    const csv = [tr('projects.when_action_subject_result'), ...m.audit.map(r => r.map(x => '"' + String(x).replace(/"/g, '""') + '"').join(','))].join('\n');
    download('plan-audit.csv', csv, 'text/csv');
  };
  const left = m.archivesPer - m.archivesUsed;
  const ro = m.slots.filter(s => s.readOnly);
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 520px', gap: 10, padding: '10px 14px 12px', minHeight: '100%', boxSizing: 'border-box' }} data-testid="limits">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minHeight: 0 }}>
        {ro.length ? (
          <div role="status" data-testid="readonly-banner" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 14px', border: '1px solid var(--line)', borderLeft: '3px solid #C98A1B', borderRadius: 8, background: 'var(--card)', color: '#4A3A1E' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2, flexGrow: 1 }}>
              <b style={{ fontSize: 13 }}>{tr('projects.readonly_banner', { limit: m.limit, n: ro.length })}</b>
              <span style={{ fontSize: 11 }}>{tr('projects.readonly_banner_sub')}</span>
            </div>
            <button className="btn primary sm" type="button" onClick={() => openHelp('pricing')}>{tr('projects.upgrade')}</button>
          </div>
        ) : null}
        <div className="panel" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          <div className="ph"><span className="lbl">{tr('projects.active_projects')}</span><span className="cap"><b style={{ color: m.free ? 'var(--ok-ink)' : 'var(--bad-ink)' }}>{tr('projects.of_used', { used: m.used, limit: m.unlimited ? '∞' : m.limit })}</b>{' '}{tr(m.unlimited ? 'billing.pro_plan_unlimited' : 'projects.free_plan')}</span><div style={{ flexGrow: 1 }} />
            <div style={{ display: 'flex', gap: 3 }}>{Array.from({ length: m.unlimited ? m.used : m.limit }, (_, i) => <span key={i} style={{ width: 44, height: 8, borderRadius: 2, background: i < m.used ? 'var(--ink)' : 'var(--track)' }} />)}</div>
            {m.unlimited ? <TagBadge kind="ok">{tr('billing.unlimited_slots')}</TagBadge> : m.free ? <TagBadge kind="ok">{tr('projects.free_slot', { free: m.free, v1: m.free === 1 ? '' : 's' })}</TagBadge> : <TagBadge kind="bad">{tr('projects.no_free_slot')}</TagBadge>}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10, padding: '10px 14px 12px' }}>
            {m.slots.map((s, i) => (
              <div key={s.name + i} className="card" data-testid={'slot-' + i} data-readonly={s.readOnly ? 'y' : 'n'} style={{ padding: '10px 12px', background: s.readOnly ? 'var(--card)' : 'var(--panel)', borderColor: s.open ? 'var(--ink)' : undefined, display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><span className="lbl">{tr('projects.slot', { v0: i + 1 })}</span><div style={{ flexGrow: 1 }} />{s.readOnly ? <TagBadge kind="warn">{tr('projects.read_only')}</TagBadge> : <TagBadge kind="ok">{tr('projects.active')}</TagBadge>}</div>
                <div style={{ fontSize: 15, fontWeight: 700 }}>{s.name}</div>
                <div style={{ display: 'grid', gridTemplateColumns: '96px 1fr', rowGap: 2, fontSize: 11 }}>
                  <span className="lbl">{tr('projects.identity')}</span><span className="mono" style={{ fontSize: 10.5 }}>{s.identity}</span>
                  <span className="lbl">{tr('projects.current')}</span><span className="mono" style={{ fontSize: 10.5 }}>{s.current}</span>
                  <span className="lbl">{tr('projects.inside')}</span><span>{s.inside}{s.noSlot ? <> · <span style={{ color: 'var(--ok-ink)' }}>{tr('projects.no_extra_slot')}</span></> : null}</span>
                  <span className="lbl">{tr('projects.size')}</span><span>{s.size}</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, paddingTop: 4, borderTop: '1px solid var(--line)' }}><span className="cap">{s.note}</span><div style={{ flexGrow: 1 }} />
                  {s.readOnly ? ['import_revision', 'edit_schedule'].map(k => <button key={k} className="btn ghost sm" type="button" disabled aria-disabled="true" title={tr('projects.readonly_why')} data-testid={'ro-' + k} style={{ opacity: 0.45, cursor: 'not-allowed' }}>{tr('projects.' + k)}</button>) : null}
                  <button className="btn sm" type="button" onClick={archive(s)}>{tr('projects.archive')}</button></div>
              </div>
            ))}
            {Array.from({ length: m.unlimited ? 0 : Math.max(0, m.limit - m.slots.length - (m.pending || 0)) }, (_, i) => (
              <div key={'free' + i} className="card" style={{ padding: '10px 12px', borderStyle: 'dashed', display: 'flex', flexDirection: 'column', gap: 6, justifyContent: 'center', minHeight: 120 }}>
                <span className="lbl">{tr('projects.slot', { v0: m.slots.length + i + 1 })}</span><span className="cap">{tr('projects.free_import_a_schedule_or_start_a_new')}</span>
                <button className="btn sm" type="button" style={{ alignSelf: 'flex-start' }} onClick={() => ctx.go('projects', 'home')}>{tr('projects.open_projects')}</button>
              </div>
            ))}
          </div>
        </div>

        {m.refused ? <Refusal m={m} left={left} real={real} ctx={ctx} /> : null}

        <div className="panel" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden', flexGrow: 1, minHeight: 0 }}>
          <div className="ph"><span className="lbl">{tr('projects.archived_projects')}</span><span className="cap">{tr('projects.read_only_kept_never_deleted')}</span><div style={{ flexGrow: 1 }} /><span className="cap">{tr('projects.archived', { length: m.archived.length })}</span></div>
          <div className="tr h" style={{ gridTemplateColumns: 'minmax(0, 1fr) 150px 150px 110px 170px' }}><span>{tr('projects.project')}</span><span>{tr('projects.identity')}</span><span>{tr('projects.archived_2')}</span><span>{tr('projects.revisions')}</span><span /></div>
          {m.archived.map(a => (
            <div key={a.name} className="tr" style={{ gridTemplateColumns: 'minmax(0, 1fr) 150px 150px 110px 170px', height: 34 }}>
              <b style={{ fontSize: 12 }}>{a.name}</b><span className="m">{a.identity}</span><span className="m">{a.at}</span><span>{a.revs}</span>
              <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <button className="btn sm" type="button" disabled={!m.free} style={m.free ? undefined : { opacity: 0.45, cursor: 'not-allowed' }} onClick={unarchive(a)}>{tr('projects.un_archive')}</button>
                {m.free ? null : <span className="cap" style={{ fontSize: 10.5 }}>{tr('projects.needs_a_free_slot')}</span>}
              </span>
            </div>
          ))}
          <div style={{ padding: '8px 14px 10px', fontSize: 11, color: 'var(--muted)' }}>{tr('projects.archived_projects_open_read_only_gantt')}</div>
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minHeight: 0 }}>
        <div className="panel" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          <div className="ph"><span className="lbl">{tr('projects.archives_this_week')}</span><div style={{ flexGrow: 1 }} /><TagBadge kind={left > 0 ? 'warn' : 'bad'}>{tr('projects.left', { left })}</TagBadge></div>
          <div style={{ display: 'flex', alignItems: 'stretch', gap: 10, padding: '10px 14px 12px' }}>
            <div className="kpi" style={{ minWidth: 130, height: 58 }}><span className="lbl">{tr('projects.used')}</span><span className="v">{m.archivesUsed}<small>{tr('projects.of', { archivesPer: m.archivesPer })}</small></span><span className="d">{tr('projects.week_of', { weekOf: m.weekOf })}</span></div>
            <div className="kpi" style={{ flexGrow: 1, height: 58 }}><span className="lbl">{tr('projects.next_reset')}</span><span className="v" style={{ fontSize: 17 }}>{m.resetsAt}</span><span className="d">{tr('projects.calendar_week_resets_monday_00_00')}</span></div>
          </div>
          {m.pending ? <div data-testid="pending-slot" role="status" style={{ margin: '0 14px 10px', padding: '6px 10px', border: '1px solid var(--line)', borderLeft: '3px solid #C98A1B', borderRadius: 6, background: 'var(--card)', fontSize: 11, color: '#4A3A1E' }}><b>{tr('projects.pending_slot', { n: m.pending })}</b>{' · '}{tr('projects.pending_slot_note', { when: m.resetsAt })}</div> : null}
        </div>

        <div className="panel" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          <div className="ph"><span className="lbl">{tr('projects.rules')}</span></div>
          <div style={{ padding: '6px 14px 10px', display: 'flex', flexDirection: 'column', fontSize: 11.5, lineHeight: 1.45 }}>
            {[
              <>{tr('projects.admin_active_limit')}{' · '}<b data-testid="plan-project-limit">{m.unlimited ? tr('projects.admin_unlimited') : m.limit}</b></>,
              <>{tr('projects.a_project_is')}{' '}<b>{tr('projects.one_schedule_identity')}</b>{tr('projects.short_name_source_database_its')}</>,
              <>{tr('projects.admin_archives_per_week')}{' · '}<b data-testid="plan-archive-limit">{Number.isFinite(m.archivesPer) ? m.archivesPer : tr('projects.admin_unlimited')}</b>{tr('projects.reset_monday_00_00')}</>,
              <>{tr('projects.un_archiving_needs_a_free_slot')}</>,
              <>{tr('projects.after_a_downgrade_projects_beyond_the')}{' '}<b>{tr('projects.read_only_never_deleted')}</b>.</>,
            ].map((t, i) => <div key={i} style={{ display: 'grid', gridTemplateColumns: '14px 1fr', gap: '0 8px', padding: '3px 0' }}><b className="mono" style={{ color: 'var(--muted)' }}>{i + 1}</b><span>{t}</span></div>)}
          </div>
        </div>

        <Retention ctx={ctx as any} rows={real ? ctx.store.api.audit() : []} />

        <div className="panel" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden', flexGrow: 1, minHeight: 0 }}>
          <div className="ph"><span className="lbl">{tr('projects.decision_audit')}</span><div style={{ flexGrow: 1 }} /><button className="btn ghost sm" type="button" onClick={exportAudit}>{tr('projects.export')}</button></div>
          <div className="tr h" style={{ gridTemplateColumns: '74px 70px minmax(0, 1fr) 56px' }}><span>{tr('projects.when')}</span><span>{tr('projects.action')}</span><span>{tr('projects.subject')}</span><span>{tr('projects.result')}</span></div>
          {m.audit.length ? m.audit.map((r, i) => (
            <div key={i} className="tr" style={{ gridTemplateColumns: '74px 70px minmax(0, 1fr) 56px' }} title={r[2]}><span className="m">{r[0]}</span><span>{r[1]}</span><span>{r[2]}</span><span><span className={'res ' + (r[3] === 'allow' ? 'pass' : 'fail')}>{r[3]}</span></span></div>
          )) : <div className="cap" style={{ padding: '8px 14px' }}>{tr('projects.no_decisions_yet')}</div>}
          <div style={{ margin: '8px 14px 10px', padding: '6px 10px', border: '1px solid var(--line)', borderRadius: 6, background: 'var(--card)', fontSize: 11, color: 'var(--text-2)' }}>{tr('projects.checked_on_the_server_at_import_and_un')}</div>
        </div>
      </div>
    </div>
  );
}
// T-14-02: the refused import offers an archive picker, "archive and retry", and upgrade.
// Retry needs a picked project and an archive left this week. The demo simulates the retry;
// the real store archives, then sends the user back to import the file again (it was not kept).
export const canRetry = (pick: number | null | undefined, slots: LimitSlot[], left: number): boolean => pick != null && !!slots[pick] && left > 0;
export function Refusal({ m, left, real, ctx, initial = {} }: RefusalProps): ReactElement {
  const [pick, setPick] = useState<number | null>(initial.pick ?? null);
  const [done, setDone] = useState<string | null>(initial.done ?? null);
  const ok = canRetry(pick, m.slots, left);
  const retry = async (): Promise<void> => {
    if (!ok || pick == null) return;
    const s = m.slots[pick];
    if (!real) { setDone(s.name); return; }
    try { await ctx.store.api.archiveProject(s.id); await ctx.store.reload(); ctx.toast(tr('projects.refusal_archived_import_again', { name: s.name })); ctx.go('projects', 'home'); }
    catch (e) { await ctx.store.reload(); ctx.toast((e as Error).message); }
  };
  return (
    <div className="panel" data-testid="refusal" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      <div className="ph"><span className="lbl">{m.refused!.title}</span><span className="cap">{m.refused!.sub}</span><div style={{ flexGrow: 1 }} />{done ? <TagBadge kind="ok">{tr('projects.refusal_imported')}</TagBadge> : <TagBadge kind="bad">{tr('projects.refused', { when: m.refused!.when })}</TagBadge>}</div>
      {done ? (
        <div data-testid="refusal-done" style={{ margin: '12px 14px', padding: '12px 14px', border: '1px solid #B9D8C4', borderLeft: '3px solid var(--ok)', borderRadius: 8, background: '#EEF6F0', fontSize: 13 }}>{tr('projects.refusal_retried_demo', { name: done })}</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, margin: '12px 14px', padding: '12px 14px', border: '1px solid var(--bad-line)', borderLeft: '3px solid var(--bad)', borderRadius: 8, background: '#FBEFE9' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
            <b style={{ fontSize: 13.5, color: '#5C3A2E' }}>{m.refused!.message}</b>
            <span style={{ fontSize: 11, color: '#8A6A5C' }}>{m.refused!.detail}</span>
          </div>
          <fieldset style={{ border: 0, margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
            <legend className="lbl" style={{ padding: 0, marginBottom: 4 }}>{tr('projects.refusal_pick')}</legend>
            {m.slots.map((s, i) => (
              <label key={s.name + i} data-testid={'refusal-pick-' + i} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, cursor: 'pointer' }}>
                <input type="radio" name="refusal-pick" checked={pick === i} onChange={() => setPick(i)} />
                <b>{s.name}</b><span className="cap">{s.current}</span>{s.readOnly ? <TagBadge kind="warn">{tr('projects.read_only')}</TagBadge> : null}
              </label>
            ))}
          </fieldset>
          {left > 0 ? null : <span data-testid="refusal-no-archives" style={{ fontSize: 11, color: '#8A6A5C' }}>{tr('projects.refusal_no_archives', { v0: m.resetsAt })}</span>}
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            <button className="btn ghost sm" type="button" onClick={() => ctx.go('projects', 'home')}>{tr('projects.cancel')}</button>
            <button className="btn sm" type="button" data-testid="refusal-retry" disabled={!ok} style={ok ? undefined : { opacity: 0.45, cursor: 'not-allowed' }} onClick={retry}>{tr('projects.refusal_archive_retry')}</button>
            <button className="btn primary sm" type="button" onClick={() => openHelp('pricing')} data-testid="refusal-upgrade">{tr('projects.upgrade')}</button>
          </div>
        </div>
      )}
    </div>
  );
}
const demoVariant = (ctx: Record<string, any>): string | null => ctx.planDemo || (typeof location !== 'undefined' && /[?&]plan=downgraded\b/.test(location.search) ? 'downgraded' : null);
const modelOf = (ctx: Record<string, any>): LimitsModel => (!ctx.isDemo && ctx.store ? realModel(ctx.store) : demoVariant(ctx) === 'downgraded' ? DOWNGRADED : DEMO);
Limits.caption = (ctx: Record<string, any>): ReactElement => <span className="mono" style={{ fontSize: 10.5, color: 'var(--muted)' }}>{modelOf(ctx).caption}</span>;
