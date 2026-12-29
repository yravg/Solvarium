// @ts-nocheck
// Project audit log (T-12-05): every accepted agent proposal with user, time, proposal text and the
// before/after values, read from the append-only log in projects/auditLog.ts. Read-only: no edit or delete.
import React, { useEffect, useState } from 'react';
import { createAuditLog, auditCsv } from '../projects/auditLog.ts';
import { policyOf, isPast } from '../analysis/retention.ts';
import { syncRetention } from '../analysis/retentionSync.ts';
import { OFFLINE_BUILD } from '../analysis/context.ts';
import { tr } from '../i18n/index.js';

const mono = "'JetBrains Mono', ui-monospace, monospace";
const btn = { fontSize: 12, padding: '4px 10px', border: '1px solid var(--line-2)', borderRadius: 6, background: 'var(--surface)', cursor: 'pointer' };
const th = { textAlign: 'left', fontFamily: mono, fontSize: 9.5, letterSpacing: '.08em', color: 'var(--muted)', padding: '6px 8px', borderBottom: '1px solid var(--line)' };
const td = { padding: '6px 8px', borderBottom: '1px solid var(--line)', verticalAlign: 'top', fontSize: 12, color: 'var(--text)' };

export default function AuditLogView({ project, onClose, log }: Record<string, any>) {
  const [, setTick] = useState(0);
  useEffect(() => { if (typeof localStorage !== 'undefined') syncRetention(localStorage, { embed: OFFLINE_BUILD }).then(r => r === 'pulled' && setTick(t => t + 1)); }, []);
  const st = (log || createAuditLog()).status();
  const rows = (log || createAuditLog()).list(project).slice().reverse();
  const pol = policyOf(project || null), now = Date.now();
  const polText = pol.forever ? tr('retention.kept_forever') : tr('retention.n_years', { n: pol.years });
  const download = () => {
    const url = URL.createObjectURL(new Blob([auditCsv(rows.slice().reverse())], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url; a.download = `audit-log-${project || 'project'}.csv`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <div data-testid="audit-log" style={{ position: 'absolute', inset: 0, zIndex: 60, background: 'var(--card)', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', borderBottom: '1px solid var(--line)', flex: 'none' }}>
        <span style={{ fontSize: 15, fontWeight: 700, color: 'var(--text)' }}>{tr('audit.title')}</span>
        <span style={{ fontSize: 11, color: 'var(--muted)' }}>{tr('audit.subtitle', { project: project || '—' })}</span>
        <span data-testid="audit-retention" style={{ fontSize: 11, color: 'var(--muted)' }}>{tr('retention.policy_line', { policy: polText })}</span>
        {st.near || st.failed ? <span data-testid="audit-storage" style={{ fontSize: 11, color: 'var(--warn-ink)' }}>{tr(st.failed ? 'retention.storage_failed' : 'retention.storage_near', { n: (st.bytes / 1e6).toFixed(1) })}</span> : null}
        <div style={{ flex: 1 }} />
        <button type="button" style={btn} onClick={download} disabled={!rows.length} data-testid="audit-csv">{tr('audit.download_csv')}</button>
        <button type="button" style={btn} onClick={onClose} data-testid="audit-close">{tr('audit.close')}</button>
      </div>
      <div style={{ flex: 1, overflow: 'auto', padding: '8px 14px' }}>
        {!rows.length ? <div style={{ fontSize: 12, color: 'var(--muted)', padding: 12 }} data-testid="audit-empty">{tr('audit.empty')}</div> : (
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr>
              <th style={th}>{tr('audit.col_time')}</th><th style={th}>{tr('audit.col_user')}</th>
              <th style={th}>{tr('audit.col_proposal')}</th><th style={th}>{tr('audit.col_finish')}</th><th style={th}>{tr('audit.col_changes')}</th><th style={th}>{tr('retention.col')}</th>
            </tr></thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.seq} data-testid="audit-row">
                  <td style={{ ...td, fontFamily: mono, whiteSpace: 'nowrap' }}>{new Date(r.at).toLocaleString()}</td>
                  <td style={td}>{r.user}</td>
                  <td style={td}>{r.text}</td>
                  <td style={{ ...td, fontFamily: mono, whiteSpace: 'nowrap' }}>{r.before} → {r.after}</td>
                  <td style={{ ...td, fontFamily: mono, fontSize: 11 }}>
                    {(r.changes || []).map((c, i) => <div key={i}>{c.id} · {c.field}: {c.before} → {c.after}</div>)}
                  </td>
                  <td style={{ ...td, fontFamily: mono, fontSize: 11, color: isPast(r.at, policyOf(r.project || null), now) ? '#9A6C12' : '#636363' }} data-testid="audit-retention-flag">{isPast(r.at, policyOf(r.project || null), now) ? tr('retention.tag_past') : tr('retention.tag_kept')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
