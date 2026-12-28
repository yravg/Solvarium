// Shared bits of the standards windows F137-F139 (XLG-187..206): the tenant's library state (logic/xlgRulesStore.js, kept in api.prefs('F137')
// and shared by the three windows through one window event), the standard picker and the user picker. Strings ws.xlgrules.*.
import React, { useState, useEffect } from 'react';
import { addStrings } from '../../i18n/index.js';
import xlgrules from '../../i18n/ws/xlgrules.json' with { type: 'json' };
import { loadState, saveState, libraryOf, coreOf, USERS, TENANT } from '../logic/xlgRulesStore.js';
import { listFor } from '../../analysis/xlg/rulesStd.js';
export { Table, muted } from './fieldkit.jsx';
addStrings(xlgrules);

const EV = 'solvarium-xlg-rules';

export interface XlgRuleStandard {
  id: string;
  version: string;
  name: string;
  state?: string;
}

export interface XlgRulesState {
  user: string;
  [key: string]: unknown;
}

export interface XlgRulesApi {
  prefs: (fid: string) => unknown;
  role: () => string;
}

export interface XlgRuleListResult {
  rows: XlgRuleStandard[];
  hidden: number;
}

export interface UseRulesResult {
  state: XlgRulesState;
  lib: unknown;
  listed: XlgRuleListResult;
  core: unknown;
  save: (next: XlgRulesState) => void;
  viewer: boolean;
}

export interface StdPickProps {
  t: (key: string, params?: Record<string, unknown>) => string;
  rows: XlgRuleStandard[];
  value: string;
  onChange: (value: string) => void;
  testid?: string;
}

export interface UserPickProps {
  t: (key: string, params?: Record<string, unknown>) => string;
  rules: Pick<UseRulesResult, 'state' | 'save'>;
  testid?: string;
}

export function useRules(api: XlgRulesApi): UseRulesResult {
  const pf = api.prefs('F137');
  const [, setTick] = useState(0);
  useEffect(() => {
    const onEv = () => setTick((n) => n + 1);
    window.addEventListener(EV, onEv);
    return () => window.removeEventListener(EV, onEv);
  }, []);
  const state = loadState(pf) as XlgRulesState;
  const lib = libraryOf(state);
  const save = (next: XlgRulesState) => {
    saveState(pf, next);
    window.dispatchEvent(new Event(EV));
  };
  return { state, lib, listed: listFor(lib, TENANT) as XlgRuleListResult, core: coreOf(state), save, viewer: api.role() === 'viewer' };
}

export const keyOf = (s: Pick<XlgRuleStandard, 'id' | 'version'>): string => s.id + '@' + s.version;
export const labelOf = (s: Pick<XlgRuleStandard, 'name' | 'version'>): string => `${s.name} ${s.version}`;

export function StdPick({ t, rows, value, onChange, testid }: StdPickProps) {
  return (
    <label className="c4-field">{t('ws.xlgrules.standard')}
      <select value={value} onChange={(e) => onChange(e.target.value)} data-testid={testid}>
        {rows.map((s) => (
          <option key={keyOf(s)} value={keyOf(s)}>
            {labelOf(s)}{s.state === 'superseded' ? ' · ' + t('ws.xlgrules.superseded') : ''}
          </option>
        ))}
      </select>
    </label>
  );
}

export function UserPick({ t, rules, testid }: UserPickProps) {
  return (
    <label className="c4-field" title={t('ws.xlgrules.user_tip')}>{t('ws.xlgrules.user')}
      <select value={rules.state.user} onChange={(e) => rules.save({ ...rules.state, user: e.target.value })} data-testid={testid}>
        {(USERS as string[]).map((u) => <option key={u} value={u}>{u}</option>)}
      </select>
    </label>
  );
}
