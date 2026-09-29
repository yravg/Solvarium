import React from 'react';
import { Tag, download } from '../reports/bits.jsx';
import { identityOf, fmtDmy, fmtDmyHm } from '../../../analysis/reports/plan.js';
import { latestCutoff } from '../../../projects/store.js';

// Projects · Plan & limits (Limits.dc.html, F46). Demo account from the artboard; the real store otherwise.
const DEMO = {
  caption: 'Free plan · demo account · checked 15/10/2024 10:20', used: 2, limit: 2, free: 0,
  slots: [
    { name: 'Riverside · 30', identity: 'RIV30 · demo-p6-db', current: 'rev 07 · 15/10/2024 08:00', inside: '7 revisions · 1 baseline', noSlot: true, size: '30 activities · 6 resources', note: 'demo project', open: true },
    { name: 'Harbour Works · 12', identity: 'HBW12 · demo-p6-db', current: 'rev 01 · 14/10/2024 08:00', inside: '1 revision · 0 baselines', size: '12 activities · 3 resources', note: 'imported 14/10/2024 09:42' },
  ],
  refused: { title: 'Import refused · third schedule', sub: 'quay_wall_40.xer · new identity QWL40', when: '15/10/2024 10:20', message: 'Free plan: 2 active projects. Archive one (1 archive left this week) or upgrade.', detail: 'Nothing was imported. The file is not stored. A new revision of Riverside · 30 or Harbour Works · 12 would still import.' },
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
const ACTION = { import: 'Import', archive: 'Archive', unarchive: 'Un-archive' };
const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');

function realModel(store) {
  const s = store.api.planStatus();
  const rows = store.rows || [];
  const byId = new Map(rows.map(r => [r.id, r]));
  const ident = p => { const i = identityOf(p); return i.short + ' · ' + (i.db || 'local'); };
  const audit = store.api.audit().filter(a => a.result);
  const lastRefused = [...audit].reverse().find(a => a.action === 'import' && a.result === 'refuse');
  const now = Date.now();
  return {
    caption: 'Free plan · ' + (s.enforced ? 'enforced' : 'local build, limits not enforced') + ' · checked ' + fmtDmyHm(now),
    used: s.used, limit: s.limit, free: s.free,
    slots: s.active.map(p0 => {
      const p = byId.get(p0.id) || p0; const c = latestCutoff(p);
      return { id: p.id, row: p, name: p.name, identity: ident(p), current: c ? c.label + ' · ' + c.cutoff_date : '—', inside: plural(p.cutoffs.length, 'revision'), noSlot: p.cutoffs.length > 1,
        size: (c ? c.activity_count : 0) + ' activities', note: p.kind === 'demo' ? 'demo project' : 'edited ' + String(p.updated_at || '').slice(0, 10), open: p.id === store.openId, readOnly: s.readOnlyIds.includes(p.id) };
    }),
    refused: lastRefused ? { title: 'Import refused', sub: lastRefused.subject, when: fmtDmyHm(Date.parse(lastRefused.at)), message: lastRefused.message, detail: 'Nothing was imported. A new revision of an active project would still import.' } : null,
    archived: s.archived.map(p => ({ id: p.id, name: p.name, identity: ident(p), at: fmtDmyHm(Date.parse(p.archived_at)), revs: plural(p.cutoffs.length, 'revision') })),
    archivesUsed: s.archivesUsed, archivesPer: s.plan.archivesPerWeek, weekOf: fmtDmy(s.weekOf), resetsAt: 'Mon ' + fmtDmy(s.resetsAt) + ' 00:00',
    audit: audit.slice(-8).map(a => [fmtDmyHm(Date.parse(a.at)).slice(0, 5) + ' ' + fmtDmyHm(Date.parse(a.at)).slice(-5), ACTION[a.action] || a.action, a.subject + (a.message ? ' · ' + a.message : ''), a.result]),
  };
}

export default function Limits({ ctx }) {
  const real = !ctx.isDemo && ctx.store;
  const m = modelOf(ctx);
  const act = (fn, done) => async () => {
    if (!real) return ctx.toast('Demo account · archive and un-archive work on your own projects');
    try { await fn(); await ctx.store.reload(); if (done) ctx.toast(done); } catch (e) { await ctx.store.reload(); ctx.toast(e.message); }
  };
  const archive = s => act(() => ctx.store.api.archiveProject(s.id), s.name + ' archived');
  const unarchive = a => act(() => ctx.store.api.unarchiveProject(a.id), a.name + ' is active again');
  const exportAudit = () => {
    const csv = ['When,Action,Subject,Result', ...m.audit.map(r => r.map(x => '"' + String(x).replace(/"/g, '""') + '"').join(','))].join('\n');
    download('plan-audit.csv', csv, 'text/csv');
  };
  const left = m.archivesPer - m.archivesUsed;
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 520px', gap: 10, padding: '10px 14px 12px', minHeight: '100%', boxSizing: 'border-box' }} data-testid="limits">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minHeight: 0 }}>
        <div className="panel" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          <div className="ph"><span className="lbl">Active projects</span><span className="cap"><b style={{ color: m.free ? 'var(--ok-ink)' : '#B4451F' }}>{m.used} of {m.limit} used</b> · free plan</span><div style={{ flexGrow: 1 }} />
            <div style={{ display: 'flex', gap: 3 }}>{Array.from({ length: m.limit }, (_, i) => <span key={i} style={{ width: 44, height: 8, borderRadius: 2, background: i < m.used ? '#14332C' : '#E0D6C2' }} />)}</div>
            {m.free ? <Tag kind="ok">{m.free} free slot{m.free === 1 ? '' : 's'}</Tag> : <Tag kind="bad">no free slot</Tag>}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10, padding: '10px 14px 12px' }}>
            {m.slots.map((s, i) => (
              <div key={s.name + i} className="card" style={{ padding: '10px 12px', background: '#FBF7EE', borderColor: s.open ? '#14332C' : undefined, display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><span className="lbl">Slot {i + 1}</span><div style={{ flexGrow: 1 }} />{s.readOnly ? <Tag kind="warn">read-only</Tag> : <Tag kind="ok">active</Tag>}</div>
                <div style={{ fontSize: 15, fontWeight: 700 }}>{s.name}</div>
                <div style={{ display: 'grid', gridTemplateColumns: '96px 1fr', rowGap: 2, fontSize: 11 }}>
                  <span className="lbl">Identity</span><span className="mono" style={{ fontSize: 10.5 }}>{s.identity}</span>
                  <span className="lbl">Current</span><span className="mono" style={{ fontSize: 10.5 }}>{s.current}</span>
                  <span className="lbl">Inside</span><span>{s.inside}{s.noSlot ? <> · <span style={{ color: '#2F6B4F' }}>no extra slot</span></> : null}</span>
                  <span className="lbl">Size</span><span>{s.size}</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, paddingTop: 4, borderTop: '1px solid #EAE0CC' }}><span className="cap">{s.note}</span><div style={{ flexGrow: 1 }} />
                  <button className="btn sm" type="button" onClick={archive(s)}>Archive</button></div>
              </div>
            ))}
            {Array.from({ length: Math.max(0, m.limit - m.slots.length) }, (_, i) => (
              <div key={'free' + i} className="card" style={{ padding: '10px 12px', borderStyle: 'dashed', display: 'flex', flexDirection: 'column', gap: 6, justifyContent: 'center', minHeight: 120 }}>
                <span className="lbl">Slot {m.slots.length + i + 1}</span><span className="cap">free · import a schedule or start a new project</span>
                <button className="btn sm" type="button" style={{ alignSelf: 'flex-start' }} onClick={() => ctx.go('projects', 'home')}>Open Projects</button>
              </div>
            ))}
          </div>
        </div>

        {m.refused ? (
          <div className="panel" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
            <div className="ph"><span className="lbl">{m.refused.title}</span><span className="cap">{m.refused.sub}</span><div style={{ flexGrow: 1 }} /><Tag kind="bad">refused {m.refused.when}</Tag></div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, margin: '12px 14px', padding: '12px 14px', border: '1px solid #EBB9AC', borderLeft: '3px solid #D9482B', borderRadius: 8, background: '#FBEFE9' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 3, flexGrow: 1 }}>
                <b style={{ fontSize: 13.5, color: '#5C3A2E' }}>{m.refused.message}</b>
                <span style={{ fontSize: 11, color: '#8A6A5C' }}>{m.refused.detail}</span>
              </div>
              <button className="btn ghost sm" type="button" onClick={() => ctx.go('projects', 'home')}>Cancel</button>
              <button className="btn sm" type="button" onClick={m.slots[0] ? archive(m.slots[m.slots.length - 1]) : undefined}>Archive a project</button>
              <button className="btn primary sm" type="button" onClick={() => ctx.toast('Paid plan: more than 2 active projects · every feature stays available on the free plan')}>Upgrade</button>
            </div>
          </div>
        ) : null}

        <div className="panel" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden', flexGrow: 1, minHeight: 0 }}>
          <div className="ph"><span className="lbl">Archived projects</span><span className="cap">read-only · kept, never deleted</span><div style={{ flexGrow: 1 }} /><span className="cap">{m.archived.length} archived</span></div>
          <div className="tr h" style={{ gridTemplateColumns: 'minmax(0, 1fr) 150px 150px 110px 170px' }}><span>Project</span><span>Identity</span><span>Archived</span><span>Revisions</span><span /></div>
          {m.archived.map(a => (
            <div key={a.name} className="tr" style={{ gridTemplateColumns: 'minmax(0, 1fr) 150px 150px 110px 170px', height: 34 }}>
              <b style={{ fontSize: 12 }}>{a.name}</b><span className="m">{a.identity}</span><span className="m">{a.at}</span><span>{a.revs}</span>
              <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <button className="btn sm" type="button" disabled={!m.free} style={m.free ? null : { opacity: 0.45, cursor: 'not-allowed' }} onClick={unarchive(a)}>Un-archive</button>
                {m.free ? null : <span className="cap" style={{ fontSize: 10.5 }}>needs a free slot</span>}
              </span>
            </div>
          ))}
          <div style={{ padding: '8px 14px 10px', fontSize: 11, color: 'var(--muted)' }}>Archived projects open read-only: Gantt, reports and exports work; imports and edits do not.</div>
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minHeight: 0 }}>
        <div className="panel" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          <div className="ph"><span className="lbl">Archives this week</span><div style={{ flexGrow: 1 }} /><Tag kind={left > 0 ? 'warn' : 'bad'}>{left} left</Tag></div>
          <div style={{ display: 'flex', alignItems: 'stretch', gap: 10, padding: '10px 14px 12px' }}>
            <div className="kpi" style={{ minWidth: 130, height: 58 }}><span className="lbl">Used</span><span className="v">{m.archivesUsed}<small>of {m.archivesPer}</small></span><span className="d">week of {m.weekOf}</span></div>
            <div className="kpi" style={{ flexGrow: 1, height: 58 }}><span className="lbl">Next reset</span><span className="v" style={{ fontSize: 17 }}>{m.resetsAt}</span><span className="d">calendar week · resets Monday 00:00</span></div>
          </div>
        </div>

        <div className="panel" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          <div className="ph"><span className="lbl">Rules</span><span className="cap">free plan</span></div>
          <div style={{ padding: '6px 14px 10px', display: 'flex', flexDirection: 'column', fontSize: 11.5, lineHeight: 1.45 }}>
            {[
              <><b>2 active projects</b> per account.</>,
              <>A project is <b>one schedule identity</b>: short name + source database. Its revisions and baselines never use a slot.</>,
              <>Archiving frees a slot. At most <b>2 archives per calendar week</b>, reset Monday 00:00.</>,
              <>Un-archiving needs a free slot.</>,
              <>After a downgrade, projects beyond the limit become <b>read-only, never deleted</b>.</>,
            ].map((t, i) => <div key={i} style={{ display: 'grid', gridTemplateColumns: '14px 1fr', gap: '0 8px', padding: '3px 0' }}><b className="mono" style={{ color: 'var(--muted)' }}>{i + 1}</b><span>{t}</span></div>)}
          </div>
        </div>

        <div className="panel" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden', flexGrow: 1, minHeight: 0 }}>
          <div className="ph"><span className="lbl">Decision audit</span><div style={{ flexGrow: 1 }} /><button className="btn ghost sm" type="button" onClick={exportAudit}>↓ Export</button></div>
          <div className="tr h" style={{ gridTemplateColumns: '74px 70px minmax(0, 1fr) 56px' }}><span>When</span><span>Action</span><span>Subject</span><span>Result</span></div>
          {m.audit.length ? m.audit.map((r, i) => (
            <div key={i} className="tr" style={{ gridTemplateColumns: '74px 70px minmax(0, 1fr) 56px' }} title={r[2]}><span className="m">{r[0]}</span><span>{r[1]}</span><span>{r[2]}</span><span><span className={'res ' + (r[3] === 'allow' ? 'pass' : 'fail')}>{r[3]}</span></span></div>
          )) : <div className="cap" style={{ padding: '8px 14px' }}>No decisions yet.</div>}
          <div style={{ margin: '8px 14px 10px', padding: '6px 10px', border: '1px solid #E0D6C2', borderRadius: 6, background: '#F6F0E2', fontSize: 11, color: '#3E4B41' }}>Checked on the server at import and un-archive; decisions are audited.</div>
        </div>
      </div>
    </div>
  );
}
const modelOf = (ctx) => (!ctx.isDemo && ctx.store ? realModel(ctx.store) : DEMO);
Limits.caption = (ctx) => <span className="mono" style={{ fontSize: 10.5, color: '#5C6B60' }}>{modelOf(ctx).caption}</span>;
