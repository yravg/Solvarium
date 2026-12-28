// U06 Quick access: switches for the mini toolbar and the navigation strip, the navigation history (back / forward / jump), the selection
// sum, and the quick-access shortcuts generated from the command registry. The behaviour itself lives in workspace/quick/*.
import React, { useMemo, useReducer, useSyncExternalStore } from 'react';
import { tr } from '../../i18n/index.js';
import { buildCommands } from '../logic/commands.js';
import * as K from '../logic/keys.js';
import { getQuick } from '../logic/quick.js';
import { navHistory } from '../quick/QuickAccess.jsx';
import * as O from '../logic/appOps.js';
import { navGo } from '../logic/viewNav.ts';
import { summary } from '../logic/viewSnap.js';
import { sumDuration } from '../logic/selectionOps.js';
import { injectCss } from './injectCss.ts';
import css from './w3win.css?inline';

injectCss('w3win', css);

const KEYS = ['goto', 'find', 'find-next', 'link-selected', 'unlink-selected', 'filter-selection', 'filter-clear', 'copy', 'paste', 'duplicate', 'insert-row', 'delete-rows', 'copy-total', 'context-menu', 'back', 'forward', 'palette'];

interface NavHistoryItem {
  i: number;
  label: string;
  now?: boolean;
  last?: number;
  at: number;
  snap?: unknown;
}

interface CommandItem {
  id: string;
  label: string;
}

const two = (n: number) => String(n).padStart(2, '0');
// what a step holds besides its label: the time, and the Gantt view / zoom / collapsed rows / windows / scroll of its snapshot
function detail(h: NavHistoryItem): string {
  const d = new Date(h.last || h.at);
  const s = summary(h.snap) as { view?: string; zoom?: string; collapsed?: number; windows?: number; scrolled?: boolean } | null;
  const bits = [two(d.getHours()) + ':' + two(d.getMinutes())];
  if (s) {
    if (s.view) bits.push(s.view + (s.zoom ? ' ' + s.zoom : ''));
    if (s.collapsed) bits.push(tr('ws.bk.sum_collapsed', { n: s.collapsed }));
    if (s.windows) bits.push(tr('ws.bk.sum_windows', { n: s.windows }));
    if (s.scrolled) bits.push(tr('ws.bk.sum_scrolled'));
  }
  return bits.join(' · ');
}

export interface U06WindowProps {
  api: {
    prefs: (id: string) => { get: (k: string, def: boolean) => boolean; set: (k: string, v: boolean) => void };
    role: () => string;
    app: {
      project?: unknown;
      unit?: () => string;
      setState: (fn: (s: { wsRev?: number }) => { wsRev: number }) => void;
    };
  };
}

export default function U06Window({ api }: U06WindowProps) {
  const app = api.app;
  const prefs = api.prefs('U06');
  const [, bump] = useReducer((n: number) => n + 1, 0);
  const set = (k: string, v: boolean) => { prefs.set(k, v); app.setState((s) => ({ wsRev: (s.wsRev || 0) + 1 })); bump(); };
  const cmds = useMemo<CommandItem[]>(() => buildCommands({ app, features: [], views: [], role: api.role() }) as CommandItem[], []); // eslint-disable-line react-hooks/exhaustive-deps
  const byId = new Map(cmds.map((c) => [c.id, c]));
  const ids = O.selIds(app) as string[];
  const sum = ids.length && app.project ? (sumDuration(app.project, ids) as { n: number; wd: number }) : null;
  useSyncExternalStore(navHistory.subscribe, navHistory.version, navHistory.version);
  const hist = navHistory.list() as NavHistoryItem[];
  const go = (i: number) => { navGo(app as never, navHistory as never, i); bump(); };
  const keymap = K.getKeymap();
  return (
    <div className="w3" data-testid="u06">
      <div className="w3-body">
        <div className="grid g2">
          <div className="card">
            <h3>{tr('ws.q.win_switches')}</h3>
            <label className="row" style={{ marginBottom: 8 }}>
              <input type="checkbox" checked={prefs.get('mini', true) !== false} onChange={(e) => set('mini', e.target.checked)} data-testid="u06-mini" />
              <span>{tr('ws.q.win_mini')}</span>
            </label>
            <label className="row">
              <input type="checkbox" checked={prefs.get('strip', true) !== false} onChange={(e) => set('strip', e.target.checked)} data-testid="u06-strip" />
              <span>{tr('ws.q.win_strip')}</span>
            </label>
            <p className="note" style={{ marginTop: 10 }}>{tr('ws.q.win_note')}</p>
            <h4>{tr('ws.q.win_selection')}</h4>
            <div data-testid="u06-sel">{sum ? tr('ws.sum.chip', { n: sum.n, wd: sum.wd, unit: app.unit ? app.unit() : 'wd' }) : tr('ws.q.win_nosel')}</div>
            <div className="row" style={{ marginTop: 10 }}>
              <button type="button" className="btn sm" data-testid="u06-goto" onClick={() => getQuick().open('goto')}>{tr('ws.cmd.goto')}</button>
              <button type="button" className="btn sm" data-testid="u06-find" onClick={() => getQuick().open('find')}>{tr('ws.cmd.find')}</button>
            </div>
          </div>
          <div className="card">
            <h3>{tr('ws.q.hist_title')}</h3>
            <div className="row" style={{ marginBottom: 8 }}>
              <button type="button" className="btn sm" data-testid="u06-back" disabled={!navHistory.canBack()} onClick={() => go(navHistory.index() - 1)}>{tr('ws.q.back')}</button>
              <button type="button" className="btn sm" data-testid="u06-forward" disabled={!navHistory.canForward()} onClick={() => go(navHistory.index() + 1)}>{tr('ws.q.forward')}</button>
            </div>
            {hist.length === 0 ? <p className="note">{tr('ws.q.win_nohist')}</p> : (
              <table data-testid="u06-history"><tbody>
                {hist.slice().reverse().slice(0, 12).map((h) => (
                  <tr key={h.i}><td><button type="button" className="btn sm" data-testid={'u06-hist-' + h.i} onClick={() => go(h.i)}>{h.label}</button></td><td className="note">{h.now ? tr('ws.q.hist_now') + ' · ' : ''}{detail(h)}</td></tr>
                ))}
              </tbody></table>
            )}
          </div>
        </div>
        <h4>{tr('ws.q.win_keys')}</h4>
        <table data-testid="u06-keys"><tbody>
          {KEYS.map((id) => byId.get(id)).filter((c): c is CommandItem => Boolean(c)).map((c) => (
            <tr key={c.id}><td>{c.label}</td><td>{(K.effectiveKeys(c, keymap) as string[]).map((k) => <React.Fragment key={k}><kbd>{K.formatCombo(k)}</kbd>{' '}</React.Fragment>)}</td></tr>
          ))}
        </tbody></table>
      </div>
    </div>
  );
}
