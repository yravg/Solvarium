// Project audit log (T-12-05): every accepted agent proposal with user, time, proposal text and the
// before/after values, read from the append-only log in projects/auditLog.js. Read-only: no edit or delete.
import React from 'react';
import { createAuditLog, auditCsv } from '../projects/auditLog.js';
import { tr } from '../i18n/index.js';

const mono = "'JetBrains Mono', ui-monospace, monospace";
const btn = { fontSize: 12, padding: '4px 10px', border: '1px solid #D8CDB8', borderRadius: 6, background: '#FFFDF8', cursor: 'pointer' };
const th = { textAlign: 'left', fontFamily: mono, fontSize: 9.5, letterSpacing: '.08em', color: '#8A8264', padding: '6px 8px', borderBottom: '1px solid #EAE0CC' };
const td = { padding: '6px 8px', borderBottom: '1px solid #F0E8D8', verticalAlign: 'top', fontSize: 12, color: '#16261F' };

export default function AuditLogView({ project, onClose, log }) {
  const rows = (log || createAuditLog()).list(project).slice().reverse();
  const download = () => {
    const url = URL.createObjectURL(new Blob([auditCsv(rows.slice().reverse())], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url; a.download = `audit-log-${project || 'project'}.csv`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <div data-testid="audit-log" style={{ position: 'absolute', inset: 0, zIndex: 60, background: '#F6F0E2', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', borderBottom: '1px solid #EAE0CC', flex: 'none' }}>
        <span style={{ fontSize: 15, fontWeight: 700, color: '#16261F' }}>{tr('audit.title')}</span>
        <span style={{ fontSize: 11, color: '#5C6B60' }}>{tr('audit.subtitle', { project: project || '—' })}</span>
        <div style={{ flex: 1 }} />
        <button type="button" style={btn} onClick={download} disabled={!rows.length} data-testid="audit-csv">{tr('audit.download_csv')}</button>
        <button type="button" style={btn} onClick={onClose} data-testid="audit-close">{tr('audit.close')}</button>
      </div>
      <div style={{ flex: 1, overflow: 'auto', padding: '8px 14px' }}>
        {!rows.length ? <div style={{ fontSize: 12, color: '#8A8264', padding: 12 }} data-testid="audit-empty">{tr('audit.empty')}</div> : (
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr>
              <th style={th}>{tr('audit.col_time')}</th><th style={th}>{tr('audit.col_user')}</th>
              <th style={th}>{tr('audit.col_proposal')}</th><th style={th}>{tr('audit.col_finish')}</th><th style={th}>{tr('audit.col_changes')}</th>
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
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
