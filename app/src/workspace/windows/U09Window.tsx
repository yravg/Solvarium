// U09 Workspace presets by role and focus mode: six preset cards with a layout thumbnail, the active one marked, a preview of what
// changes (rail items, docked windows, default view, screens not in this build), Customize (copy into My presets), Reset, Save current
// as preset, the per-role defaults table and Focus mode. A switch is one undoable step that never closes a window.
import React, { useReducer, useState } from 'react';
import { tr } from '../../i18n/index.js';
import * as P from '../logic/presets.js';
import * as O from '../logic/presetOps.js';
import { getQuick } from '../logic/quick.js';
import { injectCss } from './injectCss.ts';
import css from './w3win.css?inline';

injectCss('w3win', css);

interface PresetWin {
  id?: string;
  name?: string;
  zone: string;
  ok?: boolean;
}

interface PresetDef {
  id: string;
  tab: string;
  windows: PresetWin[];
}

interface PresetDesc {
  tab: string;
  view?: string;
  locked: boolean;
  rail: { id: string; ok: boolean; name?: string }[];
  windows: { id: string; name: string; zone: string; ok: boolean }[];
  skipped: string[];
}

interface MinePreset {
  name: string;
  base?: string;
}

export interface U09Api {
  app: {
    wsFeatures: () => unknown[];
    setState: (fn: (s: { wsRev?: number }) => { wsRev: number }) => void;
    wsOpen: (id: string) => void;
    [k: string]: unknown;
  };
  prefs: (id: string) => {
    get: <T>(k: string, def?: T) => T;
    set: (k: string, v: unknown) => void;
  };
  role: () => string;
}

export interface U09WindowProps {
  api: U09Api;
}

// The mini layout of a preset: a rail strip, the docked zones, the centre with the default view.
function Thumb({ preset, wins }: { preset: PresetDef; wins?: PresetWin[] }) {
  const zones = new Set((wins || preset.windows).map(w => w.zone));
  return (
    <div className="u09-thumb" aria-hidden="true">
      <i className="rail" />
      <div className="mid">
        {zones.has('left') ? <i className="z left" /> : null}
        <div className="c"><span>{tr('ws.ps.v_' + preset.tab)}</span>{zones.has('bottom') ? <i className="z bottom" /> : null}</div>
        {zones.has('right') ? <i className="z right" /> : null}
      </div>
    </div>
  );
}

export default function U09Window({ api }: U09WindowProps) {
  const app = api.app, prefs = api.prefs('U09'), role = api.role();
  const [, bump] = useReducer((n: number) => n + 1, 0);
  const [sel, setSel] = useState<string | null>(null);
  const [name, setName] = useState<string>('');
  const [msg, setMsg] = useState<string>('');
  const feats = app.wsFeatures();
  const active = prefs.get<string | null>('active', null);
  const mine: MinePreset[] = O.mine(app).list();
  const shown = sel || (active && !String(active).startsWith('mine:') ? active : 'planner');
  const preset = P.presetById(shown) as PresetDef | null;
  const dsc = preset ? P.describe(preset, feats, role) as PresetDesc : null;
  const locked = P.lockedFor(role, prefs.get<boolean>('locked', false));
  const done = (m: string) => { setMsg(m); bump(); };
  const apply = (id: string) => { const plan = O.applyBuiltin(app, id); if (plan) { setSel(id); done(tr('ws.ps.applied', { name: tr('ws.ps.p_' + id) })); } };
  const q = getQuick();
  const roleOfPreset = P.ROLE_OF_PRESET as Record<string, string[]>;
  const rolePreset = P.ROLE_PRESET as Record<string, string>;
  return (
    <div className="w3" data-testid="u09">
      <div className="w3-body">
        <div className="w3-bar">
          <span className="pill" data-testid="u09-active">{active ? tr('ws.ps.active', { name: String(active).startsWith('mine:') ? String(active).slice(5) : tr('ws.ps.p_' + active) }) : tr('ws.ps.none_active')}</span>
          <span className="sp" />
          <label className="row" title={role === 'viewer' ? tr('ws.ps.lock_viewer') : undefined}>
            <input type="checkbox" checked={locked} disabled={role === 'viewer'} data-testid="u09-lock" onChange={e => { prefs.set('locked', e.target.checked); app.setState(s => ({ wsRev: (s.wsRev || 0) + 1 })); bump(); }} />
            <span>{tr('ws.ps.lock')}</span>
          </label>
          <button type="button" className="btn sm" data-testid="u09-focus" onClick={() => q.focus(true)}>{tr('ws.ps.focus_btn')} <kbd>Ctrl+Alt+F</kbd></button>
        </div>
        {msg ? <div className="ok" role="status" data-testid="u09-msg" style={{ marginBottom: 10 }}>{msg}</div> : null}
        <div className="grid g3" data-testid="u09-cards">
          {(P.PRESETS as PresetDef[]).map(p => (
            <div className={'card u09-card' + (shown === p.id ? ' sel' : '')} key={p.id} data-testid={'u09-card-' + p.id}>
              <Thumb preset={p} />
              <div className="row" style={{ justifyContent: 'space-between' }}><b>{tr('ws.ps.p_' + p.id)}</b>{active === p.id ? <span className="pill" data-testid={'u09-on-' + p.id}>{tr('ws.ps.on')}</span> : null}</div>
              <div className="note">{tr('ws.ps.d_' + p.id)}</div>
              <div className="note">{tr('ws.ps.roles')}: {roleOfPreset[p.id].map(r => tr('ws.pal.role_' + r)).join(', ')}</div>
              <div className="row">
                <button type="button" className="btn sm primary" data-testid={'u09-apply-' + p.id} onClick={() => apply(p.id)}>{tr('ws.ps.apply')}</button>
                <button type="button" className="btn sm" data-testid={'u09-preview-' + p.id} onClick={() => setSel(p.id)}>{tr('ws.ps.preview')}</button>
                <button type="button" className="btn sm" data-testid={'u09-custom-' + p.id} onClick={() => { const n = O.customize(app, p.id); done(n ? tr('ws.ps.customized', { name: n }) : tr('ws.ps.save_failed')); }}>{tr('ws.ps.customize')}</button>
              </div>
            </div>
          ))}
        </div>

        {dsc ? (
          <div className="card" style={{ marginTop: 12 }} data-testid="u09-preview">
            <h3>{tr('ws.ps.preview_title', { name: tr('ws.ps.p_' + shown) })}</h3>
            <div className="grid g2">
              <div>
                <h4>{tr('ws.ps.rail_items')}</h4>
                <div className="row" data-testid="u09-prev-rail">{dsc.rail.map(r => <span key={r.id} className={'pill' + (r.ok ? '' : ' off')} title={r.ok ? '' : tr('ws.ps.not_here')}>{r.id} {r.ok ? r.name : ''}</span>)}</div>
                <h4>{tr('ws.ps.panels')}</h4>
                <div data-testid="u09-prev-wins">{dsc.windows.length ? dsc.windows.map(w => <div key={w.id}>{w.name} <span className="note">({tr('ws.ps.zone_' + w.zone)}{w.ok ? '' : ', ' + tr('ws.ps.not_here')})</span></div>) : <span className="note">{tr('ws.ps.no_panels')}</span>}</div>
              </div>
              <div>
                <h4>{tr('ws.ps.default_view')}</h4>
                <div data-testid="u09-prev-tab">{tr('ws.ps.v_' + dsc.tab)}{dsc.view === 'res' ? ' (' + tr('ws.ps.v_res') + ')' : ''}</div>
                <h4>{tr('ws.ps.layout')}</h4>
                <div>{dsc.locked ? tr('ws.ps.locked') : tr('ws.ps.free')}</div>
                {dsc.skipped.length ? <p className="note" data-testid="u09-prev-skipped">{tr('ws.ps.skipped', { ids: dsc.skipped.join(', ') })}</p> : null}
              </div>
            </div>
            <div className="row" style={{ marginTop: 10 }}>
              <button type="button" className="btn sm primary" data-testid="u09-apply-preview" onClick={() => apply(shown)}>{tr('ws.ps.apply')}</button>
              <button type="button" className="btn sm" data-testid="u09-reset" disabled={active !== shown} onClick={() => apply(shown)}>{tr('ws.ps.reset')}</button>
              <span className="note">{tr('ws.ps.never_closes')}</span>
            </div>
          </div>
        ) : null}

        <div className="grid g2" style={{ marginTop: 12 }}>
          <div className="card">
            <h3>{tr('ws.ps.mine')}</h3>
            <div className="row" style={{ marginBottom: 8 }}>
              <input type="text" value={name} onChange={e => setName(e.target.value)} placeholder={tr('ws.ps.name_ph')} aria-label={tr('ws.ps.name_ph')} data-testid="u09-name" />
              <button type="button" className="btn sm" data-testid="u09-save" disabled={!name.trim()} onClick={() => { const ok = O.saveMine(app, name); setName(''); done(ok ? tr('ws.ps.saved', { name: name.trim() }) : tr('ws.ps.save_failed')); }}>{tr('ws.ps.save_current')}</button>
            </div>
            {mine.length === 0 ? <p className="note" data-testid="u09-mine-empty">{tr('ws.ps.mine_empty')}</p> : (
              <table data-testid="u09-mine"><tbody>
                {mine.map(m => (
                  <tr key={m.name}><td>{m.name}{m.base ? <span className="note"> ({tr('ws.ps.from', { name: tr('ws.ps.p_' + m.base) })})</span> : null}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <button type="button" className="btn sm" data-testid={'u09-mine-apply-' + m.name} onClick={() => { if (O.applyMine(app, m.name)) done(tr('ws.ps.applied', { name: m.name })); }}>{tr('ws.ps.apply')}</button>{' '}
                      <button type="button" className="btn sm" data-testid={'u09-mine-del-' + m.name} onClick={() => { O.mine(app).remove(m.name); bump(); }}>{tr('ws.ps.delete')}</button>
                    </td></tr>
                ))}
              </tbody></table>
            )}
          </div>
          <div className="card">
            <h3>{tr('ws.ps.defaults')}</h3>
            <table data-testid="u09-roles"><thead><tr><th>{tr('ws.ps.col_role')}</th><th>{tr('ws.ps.col_preset')}</th><th>{tr('ws.ps.col_layout')}</th></tr></thead>
              <tbody>
                {['viewer', 'planner', 'admin'].map(r => (
                  <tr key={r} data-testid={'u09-role-' + r}><td>{tr('ws.pal.role_' + r)}</td><td>{tr('ws.ps.p_' + rolePreset[r])}</td><td>{r === 'viewer' ? tr('ws.ps.locked') : tr('ws.ps.free')}</td></tr>
                ))}
              </tbody></table>
            <p className="note">{tr('ws.ps.role_note')}</p>
            <div className="row">
              <button type="button" className="btn sm" data-testid="u09-role-default" onClick={() => { const p = O.applyRoleDefault(app); if (p) done(tr('ws.ps.applied', { name: tr('ws.ps.p_' + rolePreset[role]) })); }}>{tr('ws.ps.use_default')}</button>
              <button type="button" className="btn sm" data-testid="u09-open-pw" onClick={() => app.wsOpen('U01')}>{tr('ws.ps.open_pw')}</button>
              <button type="button" className="btn sm" data-testid="u09-open-windows" onClick={() => app.wsOpen('U02')}>{tr('ws.ps.open_windows')}</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
