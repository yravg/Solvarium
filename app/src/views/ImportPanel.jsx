import React from 'react';
import { tr } from '../i18n/index.js';
import HelpDot from '../help/HelpDot.jsx';

const mono = "'IBM Plex Mono',monospace";
const BADGE = { XER: '#2F6B4F', SPJ: '#B4451F', XLSX: '#1F6B8A', SM: '#5C6B60' };
const GUIDE = { SPJ: 'import-spider', XLSX: 'import-excel' };

// Import summary panel — floats top-right after a file import; dismissable, with an optional re-import action.
export default function ImportPanel({ s, onClose, onAction, onScorecard, onLogic }) {
  if (!s) return null;
  return (
    <div className="import-panel" data-testid="import-panel">
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px 8px', borderBottom: '1px solid #2C5247' }}>
        <span style={{ fontFamily: mono, fontSize: 9.5, fontWeight: 700, letterSpacing: '.08em', padding: '2px 7px', borderRadius: 4, background: BADGE[s.kind] || '#5C6B60', color: '#FFF3E8' }}>{s.kind}</span>
        <span style={{ fontSize: 12.5, fontWeight: 700, color: '#F2EBDD', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }} title={s.name}>{s.name}</span>
        <HelpDot to={(GUIDE[s.kind] || 'import-xer') + '#panel'} dark />
        {s.parseMs ? <span style={{ fontFamily: mono, fontSize: 9.5, color: '#9DB4A8' }}>{s.parseMs} ms</span> : null}
        <button onClick={onClose} title="Close" style={{ border: 'none', background: 'transparent', color: '#9DB4A8', cursor: 'pointer', fontSize: 15, lineHeight: 1, padding: '0 2px' }}>×</button>
      </div>
      <div style={{ padding: '8px 14px 4px', display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '3px 12px' }}>
        {s.rows.map(([k, val]) => (
          <React.Fragment key={k}>
            <span style={{ fontFamily: mono, fontSize: 9.5, letterSpacing: '.1em', textTransform: 'uppercase', color: '#9DB4A8', alignSelf: 'baseline' }}>{k}</span>
            <span style={{ fontFamily: mono, fontSize: 11, color: '#F2EBDD', wordBreak: 'break-word' }}>{val}</span>
          </React.Fragment>
        ))}
      </div>
      {s.flags.length ? (
        <div style={{ padding: '6px 14px 2px', display: 'flex', flexWrap: 'wrap', gap: 5 }}>
          {s.flags.map(f => <span key={f} style={{ fontFamily: mono, fontSize: 9.5, padding: '2px 7px', borderRadius: 10, background: '#3A2A1A', color: '#F0C9A0', border: '1px solid #6B4A2A' }}>{f}</span>)}
        </div>
      ) : null}
      {s.action && onAction ? (
        <div style={{ padding: '4px 14px 2px' }}>
          <button onClick={onAction} data-testid="import-action" title="Re-imports the workbook; edits since import are dropped" style={{ fontFamily: mono, fontSize: 10, padding: '3px 9px', borderRadius: 4, border: '1px solid #6B4A2A', background: 'transparent', color: '#F0C9A0', cursor: 'pointer' }}>{s.action}</button>
        </div>
      ) : null}
      {onLogic ? (
        <div style={{ padding: '4px 14px 2px' }}>
          <div style={{ fontSize: 10.5, color: '#F0C9A0', marginBottom: 3 }}>{tr('logic.banner')}</div>
          <button onClick={onLogic} data-testid="import-logic-repair" style={{ fontFamily: mono, fontSize: 10, padding: '3px 9px', borderRadius: 4, border: '1px solid #6B4A2A', background: '#3A2A1A', color: '#F0C9A0', cursor: 'pointer' }}>{tr('logic.open')}</button>
        </div>
      ) : null}
      {onScorecard ? (
        <div style={{ padding: '4px 14px 2px' }}>
          <button onClick={onScorecard} data-testid="import-open-scorecard" style={{ fontFamily: mono, fontSize: 10, padding: '3px 9px', borderRadius: 4, border: '1px solid #2C5247', background: '#F2EBDD', color: '#1E3A31', cursor: 'pointer' }}>{tr('import.open_scorecard')}</button>
        </div>
      ) : null}
      {s.warnings.length ? (
        <div style={{ padding: '6px 14px 10px', maxHeight: 150, overflowY: 'auto' }}>
          <div style={{ fontFamily: mono, fontSize: 9.5, letterSpacing: '.1em', color: '#F0A48E', marginBottom: 3 }}>WARNINGS · {s.warnings.length}</div>
          {s.warnings.slice(0, 40).map((w, i) => <div key={i} style={{ fontSize: 10.5, lineHeight: 1.4, color: '#D9CDB5' }}>· {w}</div>)}
          {s.warnings.length > 40 ? <div style={{ fontSize: 10.5, color: '#9DB4A8' }}>… +{s.warnings.length - 40} more</div> : null}
        </div>
      ) : <div style={{ padding: '4px 14px 10px', fontFamily: mono, fontSize: 9.5, color: '#9DB4A8' }}>no warnings</div>}
    </div>
  );
}
