import React, { useId, useState } from 'react';
import { tr, addStrings } from '../../i18n/index.ts';
import strings from '../../i18n/ws/p6bp5.json' with { type: 'json' };
import { registerStore } from '../../analysis/risk/register.ts';
import { records } from '../../analysis/timecost/model.ts';
import { selectedIds } from '../shell/adapter.js';
import { panelLocked, selectedActivity } from './generalStatus.ts';
import { EXT, RISK_COLS, linkRisk, pickRegister, riskChoices, riskRows, rowOf, unlinkRisk } from './w5.ts';
import { keyActivate } from '../../util/keyActivate.ts';

addStrings(strings);

export interface RisksProps {
  app: Record<string, any>;
}

function storedRegister(app: Record<string, any>): any[] {
  try {
    const cid = app._custom && app._custom.proj && app._custom.proj.cutoffId;
    if (!cid) return [];
    return registerStore(records(), cid).list();
  } catch { return []; }
}

export default function Risks({ app }: RisksProps) {
  const uid = useId();
  const api = app.wsApi();
  const act = selectedActivity(app.project, selectedIds(app));
  const locked = panelLocked(app.project, selectedIds(app), api.role());
  const bag = api.ext(EXT) || {};
  const ids = act ? (rowOf(bag, act.id).risks || []) : [];
  const live = app.state && app.state.an && app.state.an.risk && app.state.an.risk.register;
  const register = pickRegister(live, storedRegister(app));
  const rows: any[] = riskRows(register, ids);
  const choices: any[] = riskChoices(register, ids);
  const [pick, setPick] = useState('');
  const [choice, setChoice] = useState('');
  const save = (next: any) => { if (next) api.setExt(EXT, next, tr('ws.p6bp5.assign')); };
  return (
    <div className="ws-bp-main" data-testid="p6bp-risks" style={{ padding: 8 }}>
      <div style={{ display: 'flex', gap: 8, marginBottom: 8, alignItems: 'center' }}>
        <label htmlFor={uid + 'risk'}>{tr('ws.p6bp5.pick_risk')}</label>
        <select id={uid + 'risk'} value={choice} disabled={locked} data-testid="p6bp-risk-pick" aria-label={tr('ws.p6bp5.pick_risk')} onChange={(e) => setChoice(e.target.value)}>
          <option value="" />
          {choices.map((r) => <option key={r.id} value={r.id}>{r.id}</option>)}
        </select>
        <button type="button" className="btn sm" disabled={locked || !choice} data-testid="p6bp-risk-assign" onClick={() => { if (act) save(linkRisk(bag, act.id, choice, register)); setChoice(''); }}>{tr('ws.p6bp5.assign')}</button>
        <button type="button" className="btn sm" disabled={locked || !pick} data-testid="p6bp-risk-remove" onClick={() => { if (act) save(unlinkRisk(bag, act.id, pick)); setPick(''); }}>{tr('ws.p6bp5.remove')}</button>
      </div>
      <table>
        <thead><tr>{RISK_COLS.map((c: any) => <th key={c.field} scope="col">{tr(c.key)}</th>)}</tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} data-testid={'p6bp-risk-' + r.id} aria-selected={pick === r.id ? 'true' : 'false'} style={pick === r.id ? { background: 'var(--accent-soft)' } : undefined} onClick={() => setPick(r.id)} tabIndex={0} onKeyDown={keyActivate(() => setPick(r.id))}>
              {RISK_COLS.map((c: any) => <td key={c.field}>{r[c.field]}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
