// UI-SAVE-UNDO: Settings > "Undo and saving": how many undo steps are kept, the automatic saves (on/off, how many are kept per project, how often).
// The values live in workspace/logic/savePrefs.js through App.histSetPrefs; a change is live at once (no reload) and is clamped there.
import type { CSSProperties } from 'react';
import React, { useState } from 'react';
import { tr } from '../i18n/index.js';
import { LIMITS } from '../workspace/logic/savePrefs.js';

type SavePrefNumKey = 'undoSteps' | 'autoMax' | 'autoSec' | 'backupMax' | 'backSteps';

export interface SavePrefs {
  undoSteps: number;
  autoSave: boolean;
  autoMax: number;
  autoSec: number;
  backupMax: number;
  backSteps: number;
}

export interface SaveSettingsProps {
  app?: {
    histPrefs?: () => SavePrefs;
    histSetPrefs: (patch: Record<string, unknown>) => void;
  } | null;
}

const ROW: CSSProperties = { display: 'flex', gap: 8, alignItems: 'center', padding: '4px 10px', fontSize: 10.5 };
const limitsMap = LIMITS as Record<SavePrefNumKey, readonly number[]>;

export default function SaveSettings({ app }: SaveSettingsProps) {
  const [typed, setTyped] = useState<Partial<Record<SavePrefNumKey, string>>>({}); // what the owner is typing; the stored (clamped) value shows again on blur
  if (!app || !app.histPrefs) return null;
  const p = app.histPrefs();
  const type = (k: SavePrefNumKey, v: string) => { setTyped(t => ({ ...t, [k]: v })); if (v !== '') app.histSetPrefs({ [k]: v }); };
  const done = (k: SavePrefNumKey) => setTyped(t => { const n = { ...t }; delete n[k]; return n; });
  const num = ([k, s]: [SavePrefNumKey, string]) => (
    <label key={k} title={tr('ws.sv.' + s + '_t')} style={ROW}>
      <span style={{ flex: 1 }}>{tr('ws.sv.' + s)}</span>
      <input type="number" min={limitsMap[k][0]} max={limitsMap[k][1]} step="1" data-testid={'settings-save-' + k} value={typed[k] ?? p[k]} style={{ width: 76 }} onChange={e => type(k, e.target.value)} onBlur={() => done(k)} />
    </label>
  );
  return (
    <div data-testid="settings-save" style={{ display: 'flex', flexDirection: 'column' }}>
      <div className="menu-hd">{tr('ws.sv.set_title')}</div>
      {num(['undoSteps', 'set_undo'])}
      <label title={tr('ws.sv.set_auto_t')} style={ROW}>
        <input type="checkbox" data-testid="settings-save-autoSave" checked={p.autoSave} onChange={e => { app.histSetPrefs({ autoSave: e.target.checked }); setTyped(t => ({ ...t })); }} />
        {tr('ws.sv.set_auto')}
      </label>
      {num(['autoMax', 'set_max'])}
      {num(['autoSec', 'set_sec'])}
      {num(['backupMax', 'set_bak'])}
      {num(['backSteps', 'set_back'])}
      <div style={{ fontFamily: 'var(--font-mono)', fontSize: 9, color: 'var(--ink-muted)', padding: '2px 10px 6px', lineHeight: 1.4 }}>{tr('ws.sv.set_note')}</div>
    </div>
  );
}
