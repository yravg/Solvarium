// U12 Discoverability: the shortcut overlay (? / a tab here), the tooltip with its shortcut, helpful empty states, F1 help, what is new,
// the role-aware first-steps checklist, and the switches (tips, shortcuts in tooltips, reduce hints). Everything can be turned off.
import React, { useMemo, useReducer, useState } from 'react';
import type { ReactElement } from 'react';
import { tr } from '../../i18n/index.js';
import { buildCommands, overlayColumns, AREAS } from '../logic/commands.js';
import * as K from '../logic/keys.js';
import { getQuick } from '../logic/quick.js';
import { probeEmpty, EMPTY_KINDS, checklistState, readFlags, TIPS, nextTip } from '../logic/discover.js';
import { readOnboarding } from '../../onboarding/checklist.js';
import { parseChangelog } from '../../help/releases.ts';
import { openHelp } from '../../help/open.js';
import changelog from '../../../../CHANGELOG.md?raw';
import RawEmptyState from '../EmptyState.jsx';
import { injectCss } from './injectCss.ts';
import css from './w3win.css?inline';

const EmptyState = RawEmptyState as unknown as (p: { kind: string; app: unknown; title?: unknown; body?: unknown; actions?: unknown }) => ReactElement | null;

injectCss('w3win', css);
const platform = K.detectPlatform();

interface CmdDef {
  id: string;
  label: string;
  keys: string[];
  run?: (app: U12App) => void;
}

interface PrefsStore {
  get: <T>(k: string, def?: T) => T;
  set: (k: string, v: unknown) => void;
}

interface U12App {
  project?: unknown;
  changeBaseline?: unknown;
  wsFeatures: () => unknown[];
  wsOpen: (id: string) => void;
  wsUser?: () => string | undefined;
  setState: (fn: (s: { wsRev?: number }) => { wsRev: number }) => void;
  [k: string]: unknown;
}

export interface U12Api {
  app: U12App;
  prefs: (id: string) => PrefsStore;
  role: () => string;
}

export interface U12WindowProps {
  api: U12Api;
  props?: { tab?: string };
}

export default function U12Window({ api, props }: U12WindowProps) {
  const app = api.app, prefs = api.prefs('U12'), km = K.getKeymap();
  const [tab, setTab] = useState<string>((props && props.tab) || 'keys');
  const [, bump] = useReducer((n: number) => n + 1, 0);
  const set = (k: string, v: unknown) => { prefs.set(k, v); app.setState(s => ({ wsRev: (s.wsRev || 0) + 1 })); bump(); };
  const cmds = useMemo<CmdDef[]>(() => buildCommands({ app, features: app.wsFeatures(), views: [], role: api.role() }) as CmdDef[], [km.version()]);
  const tabs: readonly [string, string][] = [['keys', 'ws.dc.tab_keys'], ['empty', 'ws.dc.tab_empty'], ['settings', 'ws.dc.tab_settings'], ['new', 'ws.dc.tab_new'], ['start', 'ws.dc.tab_start']];
  return (
    <div className="w3" data-testid="u12">
      <div className="w3-tabs" role="tablist" aria-label={tr('ws.a11y.sections')}>
        {tabs.map(([k, l]) => <button type="button" key={k} role="tab" className="w3-tab" aria-selected={tab === k ? 'true' : 'false'} data-testid={'u12-tab-' + k} onClick={() => setTab(k)}>{tr(l)}</button>)}
      </div>
      <div className="w3-body">
        {tab === 'keys' ? <Keys cmds={cmds} km={km} app={app} /> : null}
        {tab === 'empty' ? <Empty app={app} /> : null}
        {tab === 'settings' ? <Settings prefs={prefs} set={set} /> : null}
        {tab === 'new' ? <WhatsNew /> : null}
        {tab === 'start' ? <Start app={app} api={api} cmds={cmds} prefs={prefs} set={set} /> : null}
      </div>
    </div>
  );
}

function Keys({ cmds, km, app }: { cmds: CmdDef[]; km: unknown; app: U12App }) {
  const cols = overlayColumns(cmds, km, platform) as Record<string, { id: string; label: string; keys: string[] }[]>;
  const level = cmds.find(c => c.id === 'level');
  return (
    <>
      <div className="w3-bar">
        <span className="note">{tr('ws.dc.keys_note', { key: K.formatCombo('?', platform) })}</span>
        <span className="sp" />
        <button type="button" className="btn sm" data-testid="u12-open-overlay" onClick={() => getQuick().open('overlay')}>{tr('ws.dc.keys_open')}</button>
        <button type="button" className="btn sm" data-testid="u12-open-sheet" onClick={() => app.wsOpen('F28')}>{tr('ws.dc.overlay_sheet')}</button>
      </div>
      <div className="grid g2" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }} data-testid="u12-cols">
        {(AREAS as string[]).map(a => (
          <div key={a}><h4 style={{ marginTop: 0 }}>{tr('ws.dc.area_' + a)}</h4>
            {cols[a].slice(0, 14).map(r => <div key={r.id} className="row" style={{ justifyContent: 'space-between', flexWrap: 'nowrap', padding: '2px 0' }}><span>{r.label}</span><span>{r.keys.map(k => <kbd key={k}>{k}</kbd>)}</span></div>)}
          </div>
        ))}
      </div>
      <h4>{tr('ws.dc.tip_example')}</h4>
      <div className="card" style={{ display: 'inline-block' }} data-testid="u12-tooltip-example">
        <b>{level ? level.label : ''}</b><div className="note">{tr('ws.dc.tip_example_body')}</div>
        {level ? level.keys.map(k => <kbd key={k}>{K.formatCombo(k, platform)}</kbd>) : null}
      </div>
    </>
  );
}

function Empty({ app }: { app: U12App }) {
  const probe = probeEmpty(app.project, { baseline: app.changeBaseline }) as Record<string, boolean>;
  return (
    <>
      <p className="note">{tr('ws.dc.es_note')}</p>
      <div className="grid g3" data-testid="u12-empty">
        {(EMPTY_KINDS as string[]).map(k => (
          <div key={k} data-testid={'u12-es-' + k} data-active={probe[k] ? '1' : '0'}>
            <div style={{ marginBottom: 6 }}><span className={'pill' + (probe[k] ? '' : ' off')}>{probe[k] ? tr('ws.dc.es_active') : tr('ws.dc.es_not_active')}</span></div>
            <EmptyState kind={k} app={app} />
          </div>
        ))}
      </div>
    </>
  );
}

function Settings({ prefs, set }: { prefs: PrefsStore; set: (k: string, v: unknown) => void }) {
  const sw = (k: string, def: boolean, label: string, hint: string) => (
    <label className="row" style={{ marginBottom: 10, alignItems: 'flex-start' }}>
      <input type="checkbox" checked={!!prefs.get(k, def)} onChange={e => set(k, e.target.checked)} data-testid={'u12-' + k} />
      <span><b>{tr(label)}</b><br /><span className="note">{tr(hint)}</span></span>
    </label>
  );
  const dismissed = prefs.get<string[]>('tipsDismissed', []);
  const nxt = nextTip(dismissed) as { id: string } | null;
  return (
    <div className="card" style={{ maxWidth: 620 }}>
      {sw('tips', true, 'ws.dc.set_tips', 'ws.dc.set_tips_h')}
      {sw('tooltips', true, 'ws.dc.set_tooltips', 'ws.dc.set_tooltips_h')}
      {sw('reduce', false, 'ws.dc.set_reduce', 'ws.dc.set_reduce_h')}
      <div className="row">
        <span className="note" data-testid="u12-dismissed">{tr('ws.dc.tips_seen', { n: dismissed.length, m: TIPS.length })}</span>
        <button type="button" className="btn sm" data-testid="u12-tips-next" disabled={!nxt} onClick={() => nxt && set('tipsDismissed', [...dismissed, nxt.id])}>{tr('ws.dc.tips_next')}</button>
        <button type="button" className="btn sm" data-testid="u12-tips-reset" disabled={!dismissed.length} onClick={() => set('tipsDismissed', [])}>{tr('ws.dc.tips_reset')}</button>
      </div>
    </div>
  );
}

function WhatsNew() {
  const rel = useMemo(() => (parseChangelog(changelog) as { version: string; date?: string; intro?: string; sections: { title?: string }[] }[]).slice(0, 6), []);
  return (
    <table data-testid="u12-new"><tbody>
      {rel.map(r => (
        <tr key={r.version}><td><b>{r.version}</b></td><td className="note">{r.date || tr('ws.dc.new_undated')}</td>
          <td>{(r.sections[0] && r.sections[0].title) || r.intro || ''}</td>
          <td><button type="button" className="btn sm" data-testid={'u12-new-open-' + r.version} onClick={() => openHelp('notes')}>{tr('ws.dc.new_open')}</button></td></tr>
      ))}
    </tbody></table>
  );
}

const STEP_CMD: Record<string, string> = { import: 'open-file', level: 'level', optimize: 'optimize', version: 'save-version' };
function Start({ app, api, cmds, prefs, set }: { app: U12App; api: U12Api; cmds: CmdDef[]; prefs: PrefsStore; set: (k: string, v: unknown) => void }) {
  const role = api.role();
  const st = checklistState(role, readFlags(), readOnboarding(app.wsUser ? app.wsUser() : undefined).done || {}) as { done: number; total: number; items: { id: string; done: boolean }[] };
  const on = prefs.get<boolean>('checklist', true) !== false;
  const doIt = (id: string) => {
    if (id === 'palette') getQuick().open('palette');
    else if (id === 'hotkeys') getQuick().open('overlay');
    else if (id === 'preset') app.wsOpen('U09');
    else { const c = cmds.find(x => x.id === STEP_CMD[id]); if (c && c.run) c.run(app); }
  };
  return (
    <>
      <div className="w3-bar">
        <b data-testid="u12-progress">{tr('ws.dc.start_progress', { n: st.done, m: st.total })}</b>
        <span className="pill">{tr('ws.dc.start_role', { role: tr('ws.pal.role_' + role) })}</span>
        <span className="sp" />
        <label className="row"><input type="checkbox" checked={on} onChange={e => set('checklist', e.target.checked)} data-testid="u12-checklist" /><span>{tr('ws.dc.start_show')}</span></label>
      </div>
      <div className="card" style={{ maxWidth: 620, opacity: on ? 1 : 0.5 }}>
        <table data-testid="u12-checklist-items"><tbody>
          {st.items.map(i => (
            <tr key={i.id} data-testid={'u12-step-' + i.id} data-done={i.done ? '1' : '0'}>
              <td style={{ width: 24 }}>{i.done ? '✓' : '○'}</td><td>{tr('ws.dc.step_' + i.id)}</td>
              <td style={{ textAlign: 'right' }}>{i.done ? null : <button type="button" className="btn sm" data-testid={'u12-do-' + i.id} onClick={() => doIt(i.id)}>{tr('ws.dc.step_do')}</button>}</td>
            </tr>
          ))}
        </tbody></table>
      </div>
    </>
  );
}
