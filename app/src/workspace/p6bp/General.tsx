import React, { useId, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { tr, addStrings } from '../../i18n/index.ts';
import strings from '../../i18n/ws/p6bp2.json' with { type: 'json' };
import { selectedIds } from '../shell/adapter.js';
import { ACTIVITY_TYPES, DUR_TYPES, PCT_TYPES } from '../../io/p6TaskFields.ts';
import * as G from './generalStatus.ts';
import { openGuideById } from '../../help/plannerGuidesMap.ts';
import { openGlossaryDrawer } from '../../help/plannerGlossaryCore.js';
import TermPopover from '../../help/TermPopover.tsx';

addStrings(strings);

export interface GeneralProps {
  app: Record<string, any>;
}

interface PickOption {
  value: string;
  label: string;
}

interface PickProps {
  id: string;
  label: string;
  value: string;
  options: PickOption[];
  disabled: boolean;
  onChange: (value: string) => void;
  testid: string;
}

const Term = TermPopover as (props: Record<string, any>) => React.ReactElement | null;
const inp: CSSProperties = { padding: '3px 6px', border: '1px solid var(--line-2)', borderRadius: 6, background: 'var(--surface)', color: 'var(--text)', fontSize: 12, fontFamily: 'var(--font-sans)', maxWidth: '100%' };
const TYPE_KEY: Record<string, string> = { TT_Task: 'tt_task', TT_Rsrc: 'tt_rsrc', TT_LOE: 'tt_loe', TT_Mile: 'tt_mile', TT_FinMile: 'tt_fin', TT_WBS: 'tt_wbs' };
const DUR_KEY: Record<string, string> = { DT_FixedRate: 'dt_rate', DT_FixedDUR2: 'dt_dur2', DT_FixedQty: 'dt_qty', DT_FixedDrtn: 'dt_drtn' };
const PCT_KEY: Record<string, string> = { CP_Phys: 'cp_phys', CP_Drtn: 'cp_drtn', CP_Units: 'cp_units', CP_Scope: 'cp_scope' };

function Pick({ id, label, value, options, disabled, onChange, testid }: PickProps) {
  const ref = useRef<HTMLSelectElement | null>(null);
  const open = () => { const el = ref.current; if (!el) return; try { if (el.showPicker) el.showPicker(); else el.focus(); } catch { el.focus(); } };
  // UX-012: the "..." button used to announce the bare field name, the same accessible name its adjacent select
  // already carried (measured live: "Activity calendar"/"WBS"/"Primary resource" x2 per Gantt/Data screen). Each
  // button now composes the action qualifier into its announced name; the select keeps the plain base word.
  const pickName = label + ' ' + tr('ws.p6bp2.q_pick');
  return <>
    <select ref={ref} id={id} value={value} disabled={disabled} data-testid={testid} aria-label={label} style={inp} onChange={(e) => onChange(e.target.value)}>
      {options.map((o) => <option key={o.value || 'blank'} value={o.value}>{o.label}</option>)}
    </select>
    <button type="button" className="btn sm" disabled={disabled} title={pickName} aria-label={pickName} onClick={open}>{tr('ws.p6bp2.pick')}</button>
  </>;
}

export default function General({ app }: GeneralProps) {
  const uid = useId();
  const api = app.wsApi();
  const project = app.project;
  const ids = selectedIds(app);
  const act = G.selectedActivity(project, ids);
  const locked = api.role() === 'viewer' || !act;
  const mile = G.isMilestone(act);
  const [err, setErr] = useState('');
  const go = (res: any) => {
    if (!res || res.same || locked) return;
    if (!res.ok) { setErr(res.error); return; }
    setErr('');
    api.commit(res.project, tr(res.label));
  };
  const type = G.activityTypeOf(act);
  const opts = (rows: ReadonlyArray<readonly [string, ...any[]]>, keys: Record<string, string>): PickOption[] => rows.map((r) => ({ value: r[0], label: tr('ws.p6bp2.' + keys[r[0]]) }));
  const note = act ? <span data-testid="p6bp-stored">{tr('ws.p6bp2.stored')}</span> : null;
  const cals: any[] = G.calendarChoices(project);
  const wbs: any[] = G.wbsChoices(project);
  const res: any[] = G.resourceChoices(project, act);
  return (
    <div className="ws-bp-main" data-testid="p6bp-general">
      <dl className="ws-bp-kv">
        <dt><label htmlFor={uid + 'type'}>{tr('ws.p6bp2.type')}</label></dt>
        <dd><select id={uid + 'type'} data-testid="p6bp-type" value={act ? type : ''} disabled={locked} style={inp} onChange={(e) => go(G.setActivityType(project, act.id, e.target.value))}>
          {act ? null : <option value="" />}
          {opts(ACTIVITY_TYPES, TYPE_KEY).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select></dd>
        <dt><label htmlFor={uid + 'dur'}>{tr('ws.p6bp2.dur_type')}</label></dt>
        <dd><select id={uid + 'dur'} data-testid="p6bp-dur-type" value={act && act.durType || ''} disabled={locked || mile} style={inp} onChange={(e) => { if (e.target.value) go(G.setDurType(project, act.id, e.target.value)); }}>
          <option value="">{tr('ws.p6bp2.c_none')}</option>
          {opts(DUR_TYPES, DUR_KEY).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>{note}</dd>
        <dt>
          <Term term="percent_complete" app={app} testid="p6bp-pct-term">
            <label htmlFor={uid + 'pct'} tabIndex={0}>{tr('ws.p6bp2.pct_type')}</label>
          </Term>
        </dt>
        <dd>
          <select id={uid + 'pct'} data-testid="p6bp-pct-type" value={act ? (act.pctType || 'CP_Phys') : ''} disabled={locked} style={inp} onChange={(e) => go(G.setPctType(project, act.id, e.target.value))}>
            {act ? null : <option value="" />}
            {opts(PCT_TYPES, PCT_KEY).map((o) => <option key={o.value} value={o.value} title={tr('ws.p6bp2.' + PCT_KEY[o.value] + '_hint')}>{o.label}</option>)}
          </select>{note}
          {act ? (
            <div data-testid="p6bp-pct-hint" style={{ marginTop: 4, fontSize: 'var(--fs-xs)', color: 'var(--muted)', lineHeight: 1.4 }}>
              <span>{tr('ws.p6bp2.' + (PCT_KEY[act.pctType || 'CP_Phys'] || 'cp_phys') + '_hint')} </span>
              <button type="button" data-testid="p6bp-pct-guide" onClick={() => openGuideById(app, 'weekly-progress-lookahead')} style={{ border: 0, background: 'none', padding: 0, color: 'var(--accent-ink)', textDecoration: 'underline', cursor: 'pointer', fontFamily: 'inherit', fontSize: 'inherit' }}>{tr('ws.p6bp2.pct_guide')}</button>
              <span> · </span>
              <button type="button" data-testid="p6bp-pct-glossary" onClick={() => openGlossaryDrawer('Percent Complete')} style={{ border: 0, background: 'none', padding: 0, color: 'var(--accent-ink)', textDecoration: 'underline', cursor: 'pointer', fontFamily: 'inherit', fontSize: 'inherit' }}>Glossary</button>
            </div>
          ) : null}
        </dd>
        <dt><label htmlFor={uid + 'cal'}>{tr('ws.p6bp2.calendar')}</label></dt>
        <dd><Pick id={uid + 'cal'} label={tr('ws.p6bp2.calendar')} testid="p6bp-cal" disabled={locked} value={act ? (act.cal || project.defaultCal || '') : ''} onChange={(v) => go(G.setCalendar(project, act.id, v))} options={cals.map((c) => ({ value: c.id, label: c.name }))} /></dd>
        <dt><label htmlFor={uid + 'wbs'}>{tr('ws.p6bp2.wbs')}</label></dt>
        <dd><Pick id={uid + 'wbs'} label={tr('ws.p6bp2.wbs')} testid="p6bp-wbs" disabled={locked} value={act ? (act.wbs || '') : ''} onChange={(v) => go(G.setWbs(project, act.id, v))} options={[{ value: '', label: tr('ws.p6bp2.c_none') }, ...wbs.map((w) => ({ value: w.path, label: '\u00a0'.repeat(w.depth * 2) + w.name }))]} /></dd>
        <dt><label htmlFor={uid + 'mgr'}>{tr('ws.p6bp2.manager')}</label></dt>
        <dd><input id={uid + 'mgr'} data-testid="p6bp-mgr" value={act ? G.responsibleManager(project, act) : ''} readOnly disabled={locked} aria-readonly="true" style={inp} /></dd>
        <dt><label htmlFor={uid + 'pri'}>{tr('ws.p6bp2.primary')}</label></dt>
        <dd><Pick id={uid + 'pri'} label={tr('ws.p6bp2.primary')} testid="p6bp-primary" disabled={locked || mile} value={!act || mile ? '' : (act.primary || '')} onChange={(v) => go(G.setPrimary(project, act.id, v))} options={[{ value: '', label: tr('ws.p6bp2.c_none') }, ...res.map((r) => ({ value: r.id, label: r.name }))]} /></dd>
      </dl>
      {err ? <p role="alert">{tr(err)}</p> : null}
    </div>
  );
}
