// Shared bits of the standards windows F137-F139 (XLG-187..206): the tenant's library state (logic/xlgRulesStore.js, kept in api.prefs('F137')
// and shared by the three windows through one window event), the standard picker and the user picker. Strings ws.xlgrules.*.
import React from 'react';
import { addStrings } from '../../i18n/index.js';
import xlgrules from '../../i18n/ws/xlgrules.json' with { type: 'json' };
import { loadState, saveState, libraryOf, coreOf, USERS, TENANT } from '../logic/xlgRulesStore.js';
import { listFor } from '../../analysis/xlg/rulesStd.js';
export { Table, muted } from './fieldkit.jsx';
addStrings(xlgrules);

const EV = 'solvarium-xlg-rules';
export function useRules(api) {
  const pf = api.prefs('F137'), [, tick] = React.useReducer((n) => n + 1, 0);
  React.useEffect(() => { window.addEventListener(EV, tick); return () => window.removeEventListener(EV, tick); }, []);
  const state = loadState(pf), lib = libraryOf(state);
  const save = (next) => { saveState(pf, next); window.dispatchEvent(new Event(EV)); };
  return { state, lib, listed: listFor(lib, TENANT), core: coreOf(state), save, viewer: api.role() === 'viewer' };
}
export const keyOf = (s) => s.id + '@' + s.version;
export const labelOf = (s) => `${s.name} ${s.version}`;

export function StdPick({ t, rows, value, onChange, testid }) {
  return (
    <label className="c4-field">{t('ws.xlgrules.standard')}
      <select value={value} onChange={(e) => onChange(e.target.value)} data-testid={testid}>
        {rows.map((s) => <option key={keyOf(s)} value={keyOf(s)}>{labelOf(s)}{s.state === 'superseded' ? ' · ' + t('ws.xlgrules.superseded') : ''}</option>)}
      </select></label>
  );
}
export function UserPick({ t, rules, testid }) {
  return (
    <label className="c4-field" title={t('ws.xlgrules.user_tip')}>{t('ws.xlgrules.user')}
      <select value={rules.state.user} onChange={(e) => rules.save({ ...rules.state, user: e.target.value })} data-testid={testid}>
        {USERS.map((u) => <option key={u} value={u}>{u}</option>)}
      </select></label>
  );
}
