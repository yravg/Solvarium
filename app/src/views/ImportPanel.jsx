import React from 'react';
import { tr } from '../i18n/index.js';
import HelpDot from '../help/HelpDot.jsx';
import { IMPORT_TEMPLATES, downloadImportTemplate } from '../io/importTemplates.js';

const mono = "var(--font-mono)";
const BADGE = { XER: '#2F6B4F', P6XML: '#2F6B4F', MSPXML: '#1F4E8A', SPJ: '#B4451F', XLSX: '#1F6B8A', SM: '#636363' };
const GUIDE = { SPJ: 'import-spider', XLSX: 'import-excel' };

// Templates menu (PRD: a pre-formatted Excel template for each import type, downloadable from the UI): one blank .xlsx per import type,
// built by io/importTemplates.js. `project` (optional) fills the activity list of the project-specific ones (three-point estimates,
// progress return, cost setup). Exported on its own so a toolbar or an import menu can mount it too.
export function ImportTemplatesMenu({ project = null, dark = true }) {
  const [open, setOpen] = React.useState(false);
  const col = dark ? { fg: '#F2F2F2', mut: '#A3A3A3', bg: '#171717', line: '#2C5247' } : { fg: '#171717', mut: '#636363', bg: '#FFFDF7', line: '#D4D4D4' };
  const go = (id) => { try { downloadImportTemplate(id, { project }); } catch (e) { console.warn('template download failed', e); } setOpen(false); };
  return (
    <span style={{ position: 'relative', display: 'inline-block' }} data-testid="import-templates">
      <button type="button" onClick={() => setOpen(o => !o)} aria-haspopup="menu" aria-expanded={open} data-testid="import-templates-btn" title={tr('import.tpl_hint')}
        style={{ fontFamily: mono, fontSize: 10, padding: '2px 8px', borderRadius: 4, border: '1px solid ' + col.line, background: 'transparent', color: col.fg, cursor: 'pointer' }}>{tr('import.tpl_menu')} ▾</button>
      {open ? (
        <div role="menu" data-testid="import-templates-list" style={{ position: 'absolute', right: 0, top: '100%', marginTop: 4, minWidth: 210, zIndex: 20, background: col.bg, border: '1px solid ' + col.line, borderRadius: 8, boxShadow: '0 8px 24px rgba(0,0,0,.3)', padding: 4 }} onKeyDown={e => { if (e.key === 'Escape') setOpen(false); }}>
          <div style={{ fontSize: 10, color: col.mut, padding: '4px 8px 6px', lineHeight: 1.35 }}>{tr('import.tpl_hint')}</div>
          {IMPORT_TEMPLATES.map(t => (
            <button key={t.id} type="button" role="menuitem" data-testid={'import-template-' + t.id} onClick={() => go(t.id)}
              style={{ display: 'block', width: '100%', textAlign: 'left', border: 'none', background: 'transparent', color: col.fg, fontSize: 12, padding: '5px 8px', borderRadius: 5, cursor: 'pointer' }}>
              {tr(t.label)}{t.needsProject && !project ? <span style={{ color: col.mut }}> · {tr('import.tpl_blank')}</span> : null}
            </button>
          ))}
        </div>
      ) : null}
    </span>
  );
}

// Import summary panel — floats top-right after a file import; dismissable, with an optional re-import action.
export default function ImportPanel({ s, onClose, onAction, onScorecard, onLogic, project = null }) {
  React.useEffect(() => {
    if (!s || !onClose) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [s, onClose]);
  if (!s) return null;
  return (
    <div className="import-panel" data-testid="import-panel">
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px 8px', borderBottom: '1px solid #2C5247' }}>
        <span style={{ fontFamily: mono, fontSize: 9.5, fontWeight: 700, letterSpacing: '.08em', padding: '2px 7px', borderRadius: 4, background: BADGE[s.kind] || 'var(--dim)', color: 'var(--on-ink)' }}>{s.kind}</span>
        <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--on-ink)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }} title={s.name}>{s.name}</span>
        <HelpDot to={(GUIDE[s.kind] || 'import-xer') + '#panel'} dark />
        <ImportTemplatesMenu project={project} />
        {s.parseMs ? <span style={{ fontFamily: mono, fontSize: 9.5, color: 'var(--ink-muted)' }}>{s.parseMs} ms</span> : null}
        <button type="button" onClick={onClose} title="Close" aria-label="Close" style={{ border: 'none', background: 'transparent', color: 'var(--ink-muted)', cursor: 'pointer', fontSize: 15, lineHeight: 1, padding: '0 2px' }}>×</button>
      </div>
      <div style={{ padding: '8px 14px 4px', display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '3px 12px' }}>
        {s.rows.map(([k, val]) => (
          <React.Fragment key={k}>
            <span style={{ fontFamily: mono, fontSize: 9.5, letterSpacing: '.1em', textTransform: 'uppercase', color: 'var(--ink-muted)', alignSelf: 'baseline' }}>{k}</span>
            <span style={{ fontFamily: mono, fontSize: 11, color: 'var(--on-ink)', wordBreak: 'break-word' }}>{val}</span>
          </React.Fragment>
        ))}
      </div>
      {s.flags.length ? (
        <div style={{ padding: '6px 14px 2px', display: 'flex', flexWrap: 'wrap', gap: 5 }}>
          {s.flags.map(f => <span key={f} style={{ fontFamily: mono, fontSize: 9.5, padding: '2px 7px', borderRadius: 10, background: '#3A2A1A', color: 'var(--dim)', border: '1px solid #6B4A2A' }}>{f}</span>)}
        </div>
      ) : null}
      {s.action && onAction ? (
        <div style={{ padding: '4px 14px 2px' }}>
          <button onClick={onAction} data-testid="import-action" title={s.actionTitle || "Re-imports the workbook; edits since import are dropped"} style={{ fontFamily: mono, fontSize: 10, padding: '3px 9px', borderRadius: 4, border: '1px solid #6B4A2A', background: 'transparent', color: 'var(--dim)', cursor: 'pointer' }}>{s.action}</button>
        </div>
      ) : null}
      {onLogic ? (
        <div style={{ padding: '4px 14px 2px' }}>
          <div style={{ fontSize: 10.5, color: 'var(--dim)', marginBottom: 3 }}>{tr('logic.banner')}</div>
          <button onClick={onLogic} data-testid="import-logic-repair" style={{ fontFamily: mono, fontSize: 10, padding: '3px 9px', borderRadius: 4, border: '1px solid #6B4A2A', background: '#3A2A1A', color: 'var(--dim)', cursor: 'pointer' }}>{tr('logic.open')}</button>
        </div>
      ) : null}
      {onScorecard ? (
        <div style={{ padding: '4px 14px 2px' }}>
          <button onClick={onScorecard} data-testid="import-open-scorecard" style={{ fontFamily: mono, fontSize: 10, padding: '3px 9px', borderRadius: 4, border: '1px solid #2C5247', background: 'var(--card)', color: '#1E3A31', cursor: 'pointer' }}>{tr('import.open_scorecard')}</button>
        </div>
      ) : null}
      {s.warnings.length ? (
        <div style={{ padding: '6px 14px 10px', maxHeight: 150, overflowY: 'auto' }}>
          <div style={{ fontFamily: mono, fontSize: 9.5, letterSpacing: '.1em', color: '#F0A48E', marginBottom: 3 }}>WARNINGS · {s.warnings.length}</div>
          {s.warnings.slice(0, 40).map((w, i) => <div key={i} style={{ fontSize: 10.5, lineHeight: 1.4, color: 'var(--dim)' }}>· {w}</div>)}
          {s.warnings.length > 40 ? <div style={{ fontSize: 10.5, color: 'var(--ink-muted)' }}>… +{s.warnings.length - 40} more</div> : null}
        </div>
      ) : <div style={{ padding: '4px 14px 10px', fontFamily: mono, fontSize: 9.5, color: 'var(--ink-muted)' }}>no warnings</div>}
    </div>
  );
}
