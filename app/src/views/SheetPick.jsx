import React, { useState } from 'react';
import { tr } from '../i18n/index.js';
import { loadLearned, exportLearned } from '../io/xlsxAiMap.js';
import { getAskSheet, setAskSheet } from '../io/importPrefs.js';

const mono = "var(--font-mono)";

// Sheet picker: shown before an Excel workbook with several sheets is read (standard or AI import). Pick one sheet,
// or tick several to import each as its own project. The checkbox at the bottom is the same on/off setting as in Settings.
export default function SheetPick({ p, onConfirm, onCancel }) {
  const [sel, setSel] = useState(() => new Set(p.sheets.slice(0, 1).map(s => s.name)));
  const [ask, setAsk] = useState(getAskSheet);
  const toggle = n => setSel(s => { const t = new Set(s); t.has(n) ? t.delete(n) : t.add(n); return t; });
  return (
    <div role="dialog" aria-modal="true" aria-label={tr('import.sheet_title')} data-testid="sheet-pick"
      style={{ position: 'fixed', inset: 0, zIndex: 410, background: 'rgba(20,51,44,.35)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
      onKeyDown={e => { if (e.key === 'Escape') onCancel(); }}>
      <div style={{ width: 420, maxWidth: 'calc(100vw - 32px)', maxHeight: '80vh', display: 'flex', flexDirection: 'column', background: 'var(--panel)', border: '1px solid var(--line-2)', borderRadius: 10 }}>
        <div style={{ padding: '12px 16px 8px', borderBottom: '1px solid var(--line)' }}>
          <div style={{ fontFamily: mono, fontSize: 9.5, letterSpacing: '.12em', color: 'var(--muted)' }}>{tr('import.sheet_title')}</div>
          <div style={{ fontSize: 12.5, fontWeight: 700, marginTop: 4 }} title={p.file.name}>{p.file.name}{p.ai ? ' · AI' : ''}</div>
          <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>{tr('import.sheet_hint')}</div>
        </div>
        <div style={{ padding: '8px 16px', overflow: 'auto' }}>
          {p.sheets.map(s => (
            <label key={s.name} style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '4px 0', fontSize: 12 }}>
              <input type="checkbox" data-testid={'sheet-' + s.name} checked={sel.has(s.name)} onChange={() => toggle(s.name)} />
              <span>{s.name}</span>{s.hidden ? <span className="tag">{tr('import.sheet_hidden')}</span> : null}
            </label>
          ))}
        </div>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '6px 16px', fontSize: 11, color: 'var(--muted)' }}>
          <input type="checkbox" data-testid="sheet-ask" checked={ask} onChange={e => { setAsk(e.target.checked); setAskSheet(e.target.checked); }} />
          {tr('import.sheet_ask')}
        </label>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, padding: '10px 16px', borderTop: '1px solid var(--line)' }}>
          <button type="button" className="btn sm ghost" data-testid="sheet-cancel" onClick={onCancel}>{tr('import.preview_cancel')}</button>
          <button type="button" className="btn sm" data-testid="sheet-confirm" disabled={!sel.size} onClick={() => onConfirm(p.sheets.map(s => s.name).filter(n => sel.has(n)))} autoFocus>
            {sel.size > 1 ? tr('import.sheet_import_n', { n: sel.size }) : tr('import.sheet_import')}
          </button>
        </div>
      </div>
    </div>
  );
}

// Settings-panel row: same toggle as the dialog.
export function SheetAskSetting() {
  const [ask, setAsk] = useState(getAskSheet);
  return (
    <label style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '6px 10px', fontSize: 10.5 }}>
      <input type="checkbox" data-testid="settings-sheet-ask" checked={ask} onChange={e => { setAsk(e.target.checked); setAskSheet(e.target.checked); }} />
      {tr('import.sheet_ask')}
    </label>
  );
}

// Settings-panel row: download the learned import templates (commit the file under app/templates/import/ to share them).
export function LearnedExport() {
  const n = loadLearned().length;
  const go = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([exportLearned()], { type: 'application/json' })); a.download = 'learned-import-templates.json'; a.click(); };
  return <button type="button" className="btn sm ghost" data-testid="export-learned" disabled={!n} onClick={go} style={{ margin: '4px 10px' }}>{tr('import.learned_export', { n })}</button>;
}
