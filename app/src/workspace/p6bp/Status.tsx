import React, { useId, useState } from 'react';
import type { CSSProperties } from 'react';
import { tr, addStrings } from '../../i18n/index.ts';
import strings from '../../i18n/ws/p6bp2.json' with { type: 'json' };
import { selectedIds } from '../shell/adapter.js';
import { activityFacts, freeFloatOf } from '../shell/inspectorFeed.ts';
import * as G from './generalStatus.js';

addStrings(strings);

export interface StatusProps {
  app: Record<string, any>;
}

const inp: CSSProperties = { padding: '3px 6px', border: '1px solid var(--line-2)', borderRadius: 6, background: 'var(--surface)', color: 'var(--text)', fontSize: 12, fontFamily: 'var(--font-sans)', width: '7.5em' };

export default function Status({ app }: StatusProps) {
  const uid = useId();
  const api = app.wsApi();
  const project = app.project;
  const ids = selectedIds(app);
  const act = G.selectedActivity(project, ids);
  const locked = api.role() === 'viewer' || !act;
  const mile = G.isMilestone(act);
  const day0 = app.startUTC ? app.startUTC() : null;
  const [err, setErr] = useState('');
  const [kind, setKind] = useState<string>(() => G.unitCostKind(api.prefs('p6bp').get('unitCost', 'laborUnits')));
  const go = (res: any) => {
    if (!res || res.same || locked) return;
    if (!res.ok) { setErr(res.error); return; }
    setErr('');
    api.commit(res.project, tr(res.label));
  };
  const box = G.durationBox(act, project && project.dataDate);
  const facts = act ? activityFacts(app as any, act.id) : null;
  const fl = G.floatCells(mile, facts && facts.tf, act ? freeFloatOf(app as any, act.id) : '');
  const pct = G.shownPct(project, act);
  const units = G.unitsBox(project, act, kind);
  const cstrP6 = G.CSTR_P6 as Record<string, string>;
  const cstrLabel = G.CSTR_LABEL as Record<string, string>;
  const cstr = (act && act.cstr && act.cstr.p6) || (act && act.cstr ? Object.keys(cstrP6).find((k) => cstrP6[k] === act.cstr.type) : '') || '';
  const cstr2 = (act && act.cstr2 && act.cstr2.p6) || (act && act.cstr2 ? Object.keys(cstrP6).find((k) => cstrP6[k] === act.cstr2.type) : '') || '';
  const day = (n: unknown) => G.dayText(n, day0);
  const from = (text: string) => G.dayFromText(text, day0);
  const note = act ? <span>{tr('ws.p6bp2.stored')}</span> : null;
  const num = (v: unknown) => (act ? String(v) : '');
  const chooseKind = (id: string) => { setKind(id); api.prefs('p6bp').set('unitCost', id); };
  return (
    <div className="ws-bp-main" data-testid="p6bp-status">
      <dl className="ws-bp-kv">
        <dt><label htmlFor={uid + 'orig'}>{tr('ws.p6bp2.original')}</label></dt>
        <dd><input id={uid + 'orig'} data-testid="p6bp-original" type="number" min="0" style={inp} value={num(box.original)} disabled={locked || mile} onChange={(e) => go(G.setOriginal(project, act.id, e.target.value))} /></dd>
        <dt><label htmlFor={uid + 'act'}>{tr('ws.p6bp2.actual')}</label></dt>
        <dd><input id={uid + 'act'} data-testid="p6bp-actual" value={num(box.actual)} readOnly disabled style={inp} /></dd>
        <dt><label htmlFor={uid + 'rem'}>{tr('ws.p6bp2.remaining')}</label></dt>
        <dd><input id={uid + 'rem'} data-testid="p6bp-remain" type="number" min="0" style={inp} value={num(box.remaining)} disabled={locked || mile || !G.isStarted(act) || G.isFinished(act)} onChange={(e) => go(G.setRemaining(project, act.id, e.target.value))} /></dd>
        <dt><label htmlFor={uid + 'atc'}>{tr('ws.p6bp2.at_complete')}</label></dt>
        <dd><input id={uid + 'atc'} data-testid="p6bp-atc" value={num(box.atComplete)} readOnly disabled style={inp} /></dd>
        <dt><label htmlFor={uid + 'tf'}>{tr('ws.p6bp2.tf')}</label></dt>
        <dd><input id={uid + 'tf'} data-testid="p6bp-tf" value={fl.tf} readOnly disabled style={inp} /></dd>
        <dt><label htmlFor={uid + 'ff'}>{tr('ws.p6bp2.ff')}</label></dt>
        <dd><input id={uid + 'ff'} data-testid="p6bp-ff" value={fl.ff} readOnly disabled style={inp} /></dd>
        <dt><label htmlFor={uid + 'st'}>{tr('ws.p6bp2.started')}</label></dt>
        <dd>
          <input id={uid + 'st'} data-testid="p6bp-started" type="checkbox" checked={!!(act && G.isStarted(act))} disabled={locked} onChange={(e) => go(G.setStarted(project, act.id, e.target.checked, act.actStart != null ? act.actStart : (project.dataDate || 0)))} />
          <input id={uid + 'sd'} data-testid="p6bp-start" type="date" aria-label={tr('ws.p6bp2.started')} style={inp} value={act ? day(act.actStart) : ''} disabled={locked} onChange={(e) => { const d = from(e.target.value); if (d == null) return; go(G.setStarted(project, act.id, true, d)); }} />
        </dd>
        <dt><label htmlFor={uid + 'fn'}>{tr('ws.p6bp2.finished')}</label></dt>
        <dd>
          <input id={uid + 'fn'} data-testid="p6bp-finished" type="checkbox" checked={!!(act && G.isFinished(act))} disabled={locked} onChange={(e) => go(G.setFinished(project, act.id, e.target.checked, act.actFinish != null ? act.actFinish : Math.max(act.actStart || 0, project.dataDate || 0)))} />
          <input id={uid + 'fd'} data-testid="p6bp-finish" type="date" aria-label={tr('ws.p6bp2.finished')} style={inp} value={act ? day(act.actFinish) : ''} disabled={locked} onChange={(e) => { const d = from(e.target.value); if (d == null) return; go(G.setFinished(project, act.id, true, d)); }} />
        </dd>
        <dt><label htmlFor={uid + 'exp'}>{tr('ws.p6bp2.exp_finish')}</label></dt>
        <dd><input id={uid + 'exp'} data-testid="p6bp-exp" type="date" style={inp} value={act ? day(act.expFinish) : ''} disabled={locked} onChange={(e) => go(G.setStoredDay(project, act.id, 'expFinish', e.target.value ? from(e.target.value) : null))} />{project.schedOptions && project.schedOptions.useExpectEnd ? null : note}</dd>
        <dt><label htmlFor={uid + 'pct'}>{tr('ws.p6bp2.' + pct.key)}</label></dt>
        <dd><input id={uid + 'pct'} data-testid="p6bp-pct" type="number" min="0" max="100" style={inp} value={act ? pct.value : ''} readOnly={!pct.editable} disabled={locked || !pct.editable} onChange={(e) => go(G.setPhys(project, act.id, e.target.value))} /></dd>
        <dt><label htmlFor={uid + 'sus'}>{tr('ws.p6bp2.suspend')}</label></dt>
        <dd><input id={uid + 'sus'} data-testid="p6bp-suspend" type="date" style={inp} value={act ? day(act.suspendDay) : ''} disabled={locked || !G.isStarted(act)} onChange={(e) => go(G.setStoredDay(project, act.id, 'suspendDay', e.target.value ? from(e.target.value) : null))} />{note}</dd>
        <dt><label htmlFor={uid + 'res'}>{tr('ws.p6bp2.resume')}</label></dt>
        <dd><input id={uid + 'res'} data-testid="p6bp-resume" type="date" style={inp} value={act ? day(act.resumeDay) : ''} disabled={locked || !G.isStarted(act)} onChange={(e) => go(G.setStoredDay(project, act.id, 'resumeDay', e.target.value ? from(e.target.value) : null))} />{note}</dd>
        <dt><label htmlFor={uid + 'c1'}>{tr('ws.p6bp2.cstr')}</label></dt>
        <dd>
          <select id={uid + 'c1'} data-testid="p6bp-cstr" value={cstr} disabled={locked} style={inp} onChange={(e) => go(G.setConstraint(project, act.id, 1, e.target.value, act.cstr ? act.cstr.day : (project.dataDate || 0)))}>
            {G.CSTR_CHOICES.map((c: string) => <option key={c || 'none'} value={c}>{tr('ws.p6bp2.' + cstrLabel[c])}</option>)}
          </select>
          <input id={uid + 'c1d'} data-testid="p6bp-cstr-date" type="date" aria-label={tr('ws.p6bp2.cstr')} style={inp} value={act && act.cstr && !G.dateGrey(cstr) ? day(act.cstr.day) : ''} disabled={locked || G.dateGrey(cstr)} onChange={(e) => go(G.setConstraint(project, act.id, 1, cstr, from(e.target.value)))} />
        </dd>
        <dt><label htmlFor={uid + 'c2'}>{tr('ws.p6bp2.cstr2')}</label></dt>
        <dd>
          <select id={uid + 'c2'} data-testid="p6bp-cstr2" value={cstr ? cstr2 : ''} disabled={locked || !cstr} style={inp} onChange={(e) => go(G.setConstraint(project, act.id, 2, e.target.value, act.cstr2 ? act.cstr2.day : (act.cstr ? act.cstr.day : 0)))}>
            {G.CSTR_CHOICES.map((c: string) => <option key={c || 'none'} value={c}>{tr('ws.p6bp2.' + cstrLabel[c])}</option>)}
          </select>
          <input id={uid + 'c2d'} data-testid="p6bp-cstr2-date" type="date" aria-label={tr('ws.p6bp2.cstr2')} style={inp} value={act && act.cstr2 && cstr && !G.dateGrey(cstr2) ? day(act.cstr2.day) : ''} disabled={locked || !cstr || G.dateGrey(cstr2)} onChange={(e) => go(G.setConstraint(project, act.id, 2, cstr2, from(e.target.value)))} />
        </dd>
      </dl>
      <div>
        <label htmlFor={uid + 'uk'}>{tr('ws.p6bp2.' + (G.UNIT_COST.find((x: any) => x.id === kind) || G.UNIT_COST[0]).key)}</label>
        <select id={uid + 'uk'} data-testid="p6bp-units" value={kind} disabled={locked} style={inp} onChange={(e) => chooseKind(e.target.value)}>
          {G.UNIT_COST.map((u: any) => <option key={u.id} value={u.id}>{tr('ws.p6bp2.' + u.key)}</option>)}
        </select>
        <span>{tr('ws.p6bp2.budget')}</span><span data-testid="p6bp-ubud">{act ? units.budget : ''}</span>
        <span>{tr('ws.p6bp2.actual')}</span><span data-testid="p6bp-uact">{act ? units.actual : ''}</span>
        <span>{tr('ws.p6bp2.remaining')}</span><span data-testid="p6bp-urem">{act ? units.remain : ''}</span>
        <span>{tr('ws.p6bp2.at_complete')}</span><span data-testid="p6bp-uatc">{act ? units.atComplete : ''}</span>
      </div>
      {err ? <p role="alert" data-testid="p6bp-finish-err">{tr(err)}</p> : null}
    </div>
  );
}
