// U06 Quick access: the mini toolbar, the right-click menus, Go to and Find, the breadcrumb with back / forward history and the status-bar toggles, in one window:
// what each does, its live key (read from the hotkey registry), a switch where there is one, and a button to try it on the open project. The pieces live in
// workspace/kit; nothing here duplicates them.
import React, { useReducer, useSyncExternalStore } from 'react';
import { useLocale } from '../../i18n/index.js';
import { getHotkeys, formatCombo, detectPlatform } from '../logic/hotkeys.js';
import { COMMANDS, commandState, linksOn } from '../logic/commands.js';
import { contextScopes } from '../logic/contextMenu.js';
import { getNavHistory } from '../kit/navStore.js';
import { kitEmit } from '../logic/kitBus.js';
import { getPanels } from '../logic/panels.js';
import { Btn, Chip, Sec, Check } from './c10kit.jsx';

const MINI = [['edit.link', 'link'], ['edit.unlink', 'unlink'], ['edit.assign', 'assign'], ['edit.duration', 'duration'], ['edit.delay', 'delay'], ['view.filter-selection', 'filter']];
const SCOPES = [['gantt:row', 'sc_gantt_row'], ['gantt:bar', 'sc_gantt_bar'], ['data:row', 'sc_data_row'], ['table:row', 'sc_table_row'], ['win:tab', 'sc_win_tab'], ['win:title', 'sc_win_title']];

export default function U06Window({ api }) {
  useLocale();
  const t = api.t, hk = getHotkeys(), plat = detectPlatform(), prefs = api.prefs('U06'), app = api.app;
  useSyncExternalStore(hk.subscribe, hk.version, hk.version);
  const [, bump] = useReducer(n => n + 1, 0);
  const key = (id) => { const k = hk.keyOf(id); return k ? formatCombo(k, plat) : ''; };
  const ctx = { app, api, t };
  const st = (id) => commandState(COMMANDS.find(c => c.id === id), ctx);
  const hist = getNavHistory(), list = hist.list();
  const scopes = new Map(contextScopes().map(s => [s.scope, s.ids]));
  const mini = prefs.get('mini', true) !== false;
  const P = getPanels();
  const first = (api.project() || { activities: [] }).activities[0];
  const show = (scope, e) => { const r = e.currentTarget.getBoundingClientRect(); api.contextMenu({ x: r.left, y: r.bottom + 4, scope, host: scope.split(':')[0], aid: first && first.id }); };
  const run = (id) => { const c = COMMANDS.find(x => x.id === id), s = st(id); if (s.disabled) api.toast(/^ws\./.test(s.reason) ? t(s.reason) : s.reason); else c.run(ctx); setTimeout(bump, 50); };
  const toggles = [
    ['snap', t('ws.q.t_snap'), true, '', t('ws.q.snap_locked'), false],
    ['links', t('ws.q.t_links'), linksOn(app), 'view.links', t('ws.q.tip_links'), true],
    ['density', t('ws.q.t_density'), P.get('header').density === 'compact', 'view.density', t('ws.q.tip_density'), true],
    ['caldays', t('ws.q.t_caldays'), prefs.get('calDays', false), 'view.calendar-days', t('ws.q.tip_caldays'), true],
  ];
  return (
    <div className="c4" data-testid="u06" data-ctx="U06" style={{ height: '100%' }}>
      <div className="c4-head"><span className="c4-title">{t('ws.u06.title')}</span></div>
      <div className="c4-body">
        <Sec title={t('ws.u06.mini_h')} testid="u06-mini" right={<Check checked={mini} onChange={(v) => { prefs.set('mini', v); bump(); }} label={t('ws.u06.mini_on')} testid="u06-mini-on" />}>
          <div className="c4-muted">{t('ws.u06.mini_text')}</div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
            {MINI.map(([id, k]) => { const s = st(id); return <Btn key={id} testid={'u06-try-' + k} disabled={false} title={s.disabled ? (/^ws\./.test(s.reason) ? t(s.reason) : s.reason) : t('ws.q.tip_' + k)} onClick={() => run(id)}>{t('ws.q.b_' + k)} {key(id) ? <span className="c4-key">{key(id)}</span> : null}</Btn>; })}
          </div>
        </Sec>
        <Sec title={t('ws.u06.menus_h')} testid="u06-menus">
          <div className="c4-muted">{t('ws.u06.menus_text')}</div>
          <table className="c4-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5, marginTop: 6 }}>
            <tbody>
              {SCOPES.map(([scope, k]) => (
                <tr key={scope} data-testid={'u06-scope-' + scope} style={{ borderTop: '1px solid #EAE0CC' }}>
                  <td>{t('ws.u06.' + k)}</td><td><code>{scope}</code></td>
                  <td><Chip kind={scopes.has(scope) ? 'good' : 'na'}>{t('ws.u06.n_contrib', { n: (scopes.get(scope) || []).length })}</Chip></td>
                  <td style={{ textAlign: 'end' }}><Btn testid={'u06-show-' + scope} onClick={(e) => show(scope, e)}>{t('ws.u06.show_menu')}</Btn></td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="c4-muted" style={{ fontSize: 11, marginTop: 6 }}>{t('ws.u06.menus_note')}</div>
        </Sec>
        <Sec title={t('ws.u06.find_h')} testid="u06-find">
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Btn testid="u06-goto" onClick={() => kitEmit('goto')}>{t('ws.nav.goto')} <span className="c4-key">{key('find.go-to')}</span></Btn>
            <Btn testid="u06-find" onClick={() => kitEmit('find')}>{t('ws.nav.find')} <span className="c4-key">{key('find.open')}</span></Btn>
            <Btn testid="u06-palette" onClick={() => api.palette.open()}>{t('ws.pal.title')} <span className="c4-key">{key('view.palette')}</span></Btn>
          </div>
        </Sec>
        <Sec title={t('ws.u06.hist_h')} testid="u06-hist" right={<><Btn testid="u06-back" disabled={!hist.canBack()} onClick={() => { kitEmit('nav', { dir: -1 }); setTimeout(bump, 80); }}>{t('ws.nav.back')} <span className="c4-key">{key('view.back')}</span></Btn><Btn testid="u06-forward" disabled={!hist.canForward()} onClick={() => { kitEmit('nav', { dir: 1 }); setTimeout(bump, 80); }}>{t('ws.nav.forward')} <span className="c4-key">{key('view.forward')}</span></Btn></>}>
          {list.length ? <ol style={{ margin: 0, paddingInlineStart: 18 }}>{list.slice(0, 8).map(e => <li key={e.k} data-testid={'u06-hist-' + e.k} style={{ fontWeight: e.now ? 700 : 400 }}>{e.label} <span className="c4-muted">{e.now ? t('ws.nav.now') : e.ago < 1 ? t('ws.nav.now_') : t('ws.nav.min_ago', { n: e.ago })}</span></li>)}</ol> : <div className="c4-muted">{t('ws.u06.hist_none')}</div>}
          <div className="c4-muted" style={{ fontSize: 11, marginTop: 6 }}>{t('ws.u06.hist_note')}</div>
          <Btn testid="u06-refresh" onClick={bump}>{t('ws.u06.refresh')}</Btn>
        </Sec>
        <Sec title={t('ws.u06.toggles_h')} testid="u06-toggles">
          <table className="c4-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
            <tbody>
              {toggles.map(([id, label, on, cmd, tip, can]) => (
                <tr key={id} data-testid={'u06-toggle-' + id} style={{ borderTop: '1px solid #EAE0CC' }}>
                  <td><b>{label}</b></td><td>{tip}</td><td>{cmd && key(cmd) ? <code>{key(cmd)}</code> : null}</td>
                  <td><Chip kind={on ? 'good' : 'na'} testid={'u06-state-' + id}>{on ? t('ws.u06.on') : t('ws.u06.off')}</Chip></td>
                  <td style={{ textAlign: 'end' }}>{can ? <Btn testid={'u06-flip-' + id} onClick={() => run(cmd)}>{t('ws.u06.flip')}</Btn> : <span className="c4-muted">{t('ws.u06.locked')}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="c4-muted" style={{ fontSize: 11, marginTop: 6 }}>{t('ws.u06.sum_note')}</div>
        </Sec>
      </div>
    </div>
  );
}
