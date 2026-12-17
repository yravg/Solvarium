// F184 Mods (home-hub PRD MOD-005, canvas board HM18 "Mods screen" and "Safe mode"): the installed SolvaMods with on / off, tier, contribution
// points, permissions and the last error, and Safe mode (every mod off at once, without uninstalling; remembered per user). Install from a
// .solx file hands the bytes to the Store's consent dialog (F171, PLG-012), so the consent, the tier rows, the policy (F172) and Q3 are the
// Store's own. Works offline: the registry is this browser's (plugins/localRegistry.js). props.make: a Make a mod draft (MOD-009, views/mods/ModDraft.jsx).
import React from 'react';
import { tr, addStrings, useLocale, getLocale } from '../../i18n/index.js';
import strings from '../../i18n/ws/mods.json' with { type: 'json' };
import { sharedRegistry } from '../../plugins/extBoot.js';
import { isMod, pointsOf, modTier, readSafe, writeSafe } from '../../plugins/modsCore.js';
import { modErrors, onMods, clearModError } from '../../plugins/modHost.js';
import { scopeText } from '../../plugins/schema.js';
import ModDraft from '../../views/mods/ModDraft.jsx';
import '../../views/mods/mods.css';

addStrings(strings);

const store = () => { try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; } };

export default function F184Window({ api, props }) {
  useLocale();
  const app = api.app, user = app.wsUser ? app.wsUser() : 'local', reg = sharedRegistry();
  const [list, setList] = React.useState(null), [safe, setSafe] = React.useState(() => readSafe(store(), user)), [nostore, setNostore] = React.useState(false);
  const [, force] = React.useReducer(x => x + 1, 0);
  const fileRef = React.useRef(null);
  const refresh = React.useCallback(() => reg.list().then(rs => setList(rs.filter(r => isMod(r.manifest)))).catch(() => setList([])), [reg]);
  React.useEffect(() => { refresh(); return reg.onChange(() => { refresh(); }); }, [reg, refresh]);
  React.useEffect(() => onMods(force), []);
  const errs = modErrors(), lang = getLocale() === 'id' ? 'id' : 'en';
  const setSafeMode = (on) => { setNostore(!writeSafe(store(), user, on)); setSafe(on); if (app._xResync) app._xResync(); };
  const toggle = (r) => { clearModError(r.key); reg.setEnabled(r.key, !r.enabled); };
  const fromFile = async (e) => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) api.open('F171', { solx: new Uint8Array(await f.arrayBuffer()), nonce: Date.now() }); };
  const n = (list || []).filter(r => r.enabled).length;
  return (
    <div className="smod-screen" data-testid="f184">
      <div className="smod-top">
        <b>{tr('ws.mods.mods')}</b>
        <button type="button" className="smod-btn" data-testid="f184-install-file" onClick={() => fileRef.current && fileRef.current.click()}>{tr('ws.mods.install_file')}</button>
        <input ref={fileRef} type="file" hidden accept=".solx" onChange={fromFile} data-testid="f184-file" />
        <button type="button" className="smod-btn" data-testid="f184-store" onClick={() => api.open('F171')}>{tr('ws.mods.store')}</button>
      </div>
      {props && props.make ? <ModDraft api={api} plan={props.make} /> : null}
      <div className="smod-safe" data-testid="f184-safe">
        <p><b>{tr('ws.mods.safe')}</b> {tr('ws.mods.safe_text')} {safe ? tr(n === 1 ? 'ws.mods.safe_on_1' : 'ws.mods.safe_on', { n }) : tr('ws.mods.safe_off')}{nostore ? ' ' + tr('ws.mods.safe_nostore') : ''}</p>
        <button type="button" className="smod-sw" role="switch" aria-checked={safe} aria-label={tr('ws.mods.safe')} data-testid="f184-safe-switch" onClick={() => setSafeMode(!safe)} />
      </div>
      {list && !list.length ? <p className="smod-muted" data-testid="f184-none">{tr('ws.mods.none')}</p> : null}
      {(list || []).map(r => {
        const m = r.manifest, tier = modTier(m), err = errs.get(r.key), on = r.enabled && !safe, scopes = scopeText(m.scopes || [], lang);
        return (
          <div key={r.key} className={'smod-row' + (err && on ? ' bad' : '')} data-testid={'f184-mod-' + r.key}>
            <div className="smod-rh">
              <b>{m.name}</b>
              <span className={'smod-tier ' + tier.toLowerCase()}>{tr('ws.mods.tier_' + tier)}</span>
              <button type="button" className="smod-sw" role="switch" aria-checked={on} disabled={safe} aria-label={tr('ws.mods.on_off', { name: m.name })} data-testid={'f184-switch-' + r.key} onClick={() => toggle(r)} />
            </div>
            <p className="smod-muted">{(m.author && m.author.name) || m.key} · {m.version}{m.description ? ' · ' + m.description : ''}</p>
            <div className="smod-pts" aria-label={tr('ws.mods.points_label')}>{pointsOf(m).map(p => <span key={p}>{tr('ws.mods.pt_' + p)}</span>)}</div>
            <details className="smod-perm"><summary>{tr('ws.mods.permissions')}</summary>
              {scopes.length ? <ul>{scopes.map(s => <li key={s.scope}><b>{s.tier}</b> {s.text}</li>)}</ul> : <p className="smod-muted">{tr('ws.mods.no_scope')}</p>}
            </details>
            {err && on ? <>
              <p data-testid={'f184-err-' + r.key}><b>{tr('ws.mods.stopped')}</b> {err.message} {tr('ws.mods.kept')}</p>
              <div className="smod-acts"><button type="button" className="smod-btn" data-testid={'f184-disable-' + r.key} onClick={() => toggle(r)}>{tr('ws.mods.disable')}</button></div>
            </> : null}
          </div>);
      })}
      <p className="smod-muted">{tr('ws.mods.offline')}</p>
    </div>
  );
}
