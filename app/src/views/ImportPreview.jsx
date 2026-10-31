import React from 'react';
import { tr } from '../i18n/index.js';

const mono = "var(--font-mono)";
const BADGE = { XER: '#2F6B4F', P6XML: '#2F6B4F', MSPXML: '#1F4E8A', SPJ: '#B4451F', XLSX: '#1F6B8A' };

// Import preview (T-21-01 / T-21-10): a picked or dropped schedule file is read first and shown here with the format
// SchedMate detected, its counts, the project inside a multi-project XER and the reader's warnings. Nothing is
// loaded until Import; Cancel leaves the open project as it was.
export default function ImportPreview({ p, onPick, onConfirm, onCancel }) {
  if (!p) return null;
  const { kind, name, project, meta = {} } = p;
  const links = project.activities.reduce((n, a) => n + (a.preds ? a.preds.length : 0), 0);
  // the subject and the other flagged projects only: external-link stubs and baseline copies are never a project to open (io/xer.js sets otherSubjects / stubProjects)
  const stubIds = new Set((meta.stubProjects || []).map(s => String(s.id)));
  const subjIds = meta.otherSubjects ? new Set(meta.otherSubjects.map(s => String(s.id))) : null;
  const projects = (meta.projects || []).filter(x => x.tasks > 0 && (String(x.id) === String(meta.projId) || (subjIds ? subjIds.has(String(x.id)) : !stubIds.has(String(x.id)))));
  const warnings = meta.warnings || [];
  return (
    <div role="dialog" aria-modal="true" aria-label={tr('import.preview_title')} data-testid="import-preview"
      style={{ position: 'fixed', inset: 0, zIndex: 400, background: 'rgba(20,51,44,.35)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
      onKeyDown={e => { if (e.key === 'Escape') onCancel(); }}>
      <div style={{ width: 460, maxWidth: 'calc(100vw - 32px)', maxHeight: '80vh', display: 'flex', flexDirection: 'column', background: 'var(--panel)', border: '1px solid var(--line-2)', borderRadius: 10, boxShadow: '0 12px 40px rgba(20,51,44,.25)', color: 'var(--text)' }}>
        <div style={{ padding: '12px 16px 8px', borderBottom: '1px solid var(--line)' }}>
          <div style={{ fontFamily: mono, fontSize: 9.5, letterSpacing: '.12em', color: 'var(--muted)' }}>{tr('import.preview_title')}</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6 }}>
            <span data-testid="import-preview-format" style={{ fontFamily: mono, fontSize: 10, fontWeight: 700, padding: '2px 8px', borderRadius: 4, background: BADGE[kind] || 'var(--dim)', color: 'var(--on-ink)' }}>{tr('import.fmt_' + kind)}</span>
            <span style={{ fontSize: 12.5, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={name}>{name}</span>
          </div>
        </div>
        <div style={{ padding: '10px 16px', fontSize: 12, overflow: 'auto' }}>
          <div className="mono" data-testid="import-preview-counts">{tr('import.preview_counts', { acts: project.activities.length, links, dd: meta.dataDate || meta.day0 || '—' })}</div>
          {projects.length > 1 ? (
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10 }}>
              <span>{tr('import.preview_project')}</span>
              <select data-testid="import-preview-project" value={String(meta.projId)} onChange={e => onPick(e.target.value)} style={{ fontSize: 12, padding: '3px 6px', border: '1px solid var(--line-2)', borderRadius: 5, background: 'var(--surface)' }}>
                {projects.map(x => <option key={x.id} value={String(x.id)}>{x.shortName} · {x.tasks}</option>)}
              </select>
            </label>
          ) : null}
          <div data-testid="import-preview-warnings" style={{ marginTop: 10 }}>
            <div style={{ fontFamily: mono, fontSize: 9.5, letterSpacing: '.1em', color: warnings.length ? 'var(--bad-ink)' : 'var(--muted)' }}>{warnings.length ? tr('import.preview_warnings', { n: warnings.length }) : tr('import.preview_no_warnings')}</div>
            {warnings.slice(0, 20).map((w, i) => <div key={i} style={{ fontSize: 11, lineHeight: 1.4, color: 'var(--text-2)' }}>· {w}</div>)}
            {warnings.length > 20 ? <div style={{ fontSize: 11, color: 'var(--muted)' }}>… +{warnings.length - 20}</div> : null}
          </div>
          <div style={{ marginTop: 10, fontSize: 11, color: 'var(--muted)' }}>{tr('import.preview_keep')}</div>
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, padding: '10px 16px', borderTop: '1px solid var(--line)' }}>
          <button type="button" className="btn sm ghost" data-testid="import-preview-cancel" onClick={onCancel}>{tr('import.preview_cancel')}</button>
          <button type="button" className="btn sm" data-testid="import-preview-confirm" onClick={onConfirm} autoFocus>{tr('import.preview_confirm')}</button>
        </div>
      </div>
    </div>
  );
}
