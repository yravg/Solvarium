// MOD-001 homePanel / MOD-002 / MOD-006: the window x:<key>:panel-<id> of a SolvaMod (plugins/runtime.js). On Home it opens in the work pane
// (workspace/logic/homePane.js paneRoute). The mod's JS command runs in the sandbox worker as the caller 'mod' and returns a view tree that
// Solvarium renders (views/mods/ModView.jsx); a crash or a run past its budget shows here only, with Disable mod and Run again.
import React from 'react';
import { tr, addStrings, useLocale } from '../../i18n/index.js';
import strings from '../../i18n/ws/mods.json' with { type: 'json' };
import { recordOf } from '../../plugins/runtime.js';
import { runMod, proposeMod } from '../../plugins/modHost.js';
import { modTier } from '../../plugins/modsCore.js';
import ModView from '../../views/mods/ModView.jsx';
import { disableMod } from '../../views/mods/ModSlots.jsx';
import '../../views/mods/mods.css';

addStrings(strings);

export default function ModPanelWindow({ api, win }) {
  useLocale();
  const app = api.app, f = app.wsFeature ? app.wsFeature(win.id) : null, ext = f && f.ext;
  const rec = ext ? (app._xMods && app._xMods.get(ext.key)) || recordOf(ext.key) : null;
  const [res, setRes] = React.useState(null), [note, setNote] = React.useState(null), [gen, setGen] = React.useState(0);
  React.useEffect(() => {
    let live = true;
    setRes(null);
    if (rec && ext) runMod(app, rec, ext.command, { point: 'homePanel', args: { panel: ext.panel } }).then(r => { if (live) setRes(r); });
    return () => { live = false; };
  }, [rec, ext && ext.command, gen]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!rec || !ext) return <div className="ws-failed" role="alert"><b>{tr('ws.mods.empty')}</b></div>;
  const m = rec.manifest, name = f.name;
  const propose = (cs) => proposeMod(app, rec, cs).then(a => setNote(a.ok ? tr('ws.mods.proposed') : tr('ws.mods.refused', { why: (a.error && a.error.message) || '' })));
  return (
    <div className="smod-panel" data-testid={'smod-panel-' + ext.key + '-' + ext.panel}>
      <div className="smod-ph"><b>{name}</b><span className="smod-tier">{tr('ws.mods.tag')} · {tr('ws.mods.tier_' + modTier(m))}</span></div>
      {!res ? <p className="smod-muted" role="status">{tr('ws.mods.running', { name })}</p>
        : res.kind === 'error' ? (
          <div className="smod-err" role="alert" data-testid="smod-panel-error">
            <p><b>{tr('ws.mods.stopped')}</b> {res.error} {tr('ws.mods.kept')}</p>
            <div className="smod-acts">
              <button type="button" className="smod-btn" data-testid="smod-panel-disable" onClick={() => disableMod(app, ext.key, m.name)}>{tr('ws.mods.disable')}</button>
              <button type="button" className="smod-btn" onClick={() => setGen(g => g + 1)}>{tr('ws.mods.run_again')}</button>
            </div>
          </div>)
        : res.kind === 'view' ? <>
          <p className="smod-muted">{tr('ws.mods.rendered')}</p>
          <ModView view={res.view} onPropose={propose} />
          {res.view.some(n => n.type === 'button') ? <p className="smod-muted">{tr('ws.mods.button_note')}</p> : null}
        </>
        : <p>{res.kind === 'text' ? res.text : res.kind === 'proposal' ? tr('ws.mods.proposed') : tr('ws.mods.empty')}</p>}
      {note ? <p className="smod-muted" role="status" data-testid="smod-panel-note">{note}</p> : null}
    </div>
  );
}
