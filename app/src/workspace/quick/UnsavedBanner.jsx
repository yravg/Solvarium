// Audit v2 F3: a canvas banner while the schedule on screen is not stored (the demo of the first visit, an unsaved import) or has unsaved edits.
// Save version is the Save button of the top strip (saveSchedule); a schedule stored for the first time is then opened, so later saves make versions.
import React from 'react';
import { tr } from '../../i18n/index.ts';
import { G } from '../shell/glyphs.jsx';
import { saveSchedule } from './SaveBar.tsx';
import { saveRefusal } from '../logic/editions.js';

export default function UnsavedBanner({ app }) {
  const [, tick] = React.useReducer(n => n + 1, 0);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { const h = setInterval(tick, 1000); return () => clearInterval(h); }, []); // the save state is not React state (same as SaveBar)
  if (!app.histSaveInfo || !app.state.ready || !app.project || app.state.tab === 'projects' || app.state.tab === 'home' || saveRefusal(app.project)) return null;
  const a = app.projActive(), info = app.histSaveInfo(), n = info.unsaved, kept = info.autoOn && !info.autoErr;
  if (a && !n) return null;
  const save = async () => {
    setBusy(true);
    try {
      const before = new Set((app.state.projRows || []).map(r => r.id));
      if (await saveSchedule(app, a) && !a) { // open the copy just stored, without the tour prompt of a new project
        const row = (await app.projLoad()).find(r => !before.has(r.id));
        app.projUiSet({ tourFor: null });
        if (row) await app.projOpen(row);
      }
    } finally { setBusy(false); }
  };
  const what = a ? (n === 1 ? tr('ws.sv.st_unsaved1') : tr('ws.sv.st_unsaved', { n })) : tr('ws.sv.bn_new');
  return (
    <div className="ws-unsaved" role="status" data-testid="unsaved-banner">
      <G n="save" s={14} /><span>{what}: {tr(kept ? 'ws.sv.bn_kept' : 'ws.sv.bn_lost')}.{' '}</span>
      <button type="button" className="btn" data-testid="unsaved-banner-save" disabled={busy} title={a ? tr('ws.pj.save_in_place') : tr('ws.rvux.open_save')} onClick={save}>{tr('ws.sv.bn_save')}</button>
    </div>
  );
}
