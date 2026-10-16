// The Filters and Display panes of the right dock: the DOM and wording of docs/prds/four-panel-layout-mock.html over the app's own state.
// Filters = conditions of the one filter engine (logic/dockFilter.js -> the view bus 'filter' / 'filterDef' + the Gantt focus, like F24);
// Display = keys of st.gantt through the existing setters (gtSet, gtSetZoom, gtToggleIn). The F24 window and the Gantt display panel stay one click away.
import React, { useEffect, useId, useState } from 'react';
import { tr } from '../../i18n/index.js';
import { useBus, bus } from '../components/useBus.js';
import { filterState } from '../logic/filterMenu.js';
import { dockVals, dockDef, dockError, dockIso, dockCount, wbsTops } from '../logic/dockFilter.js';
import * as N from '../logic/navTree.js';
import * as NF from '../logic/navFilters.js';
import { criticalIds } from './adapter.js';
import { utcOf } from '../logic/inspector.js';
import { normalizeSettings } from '../../analysis/gantt/settings.js';
import { Card } from './InspectorDock.jsx';

const Tg = ({ on, onChange, disabled, title, children, testid }) => <label className="dk-tg" title={title}><input type="checkbox" checked={!!on} disabled={disabled} data-testid={testid} onChange={e => onChange(e.target.checked)} /> {children}</label>;

const DAY = 86400000;
export function DockFilters({ app }) {
  const [def] = useBus('filterDef', null), uid = useId(), [bad, setBad] = useState({}), [gen, setGen] = useState(0);
  const p = app.project, api = app.wsApi(), total = p.activities.length;
  const focusNow = (app.state.gantt || {}).focus || null, nav = focusNow && focusNow.nav ? focusNow.nav : null, scopeKey = nav && nav.scope ? nav.scope.key : '';
  const v = { ...dockVals(def), wbs: scopeKey }; // the WBS chip is the Navigator scope (the mock's S.scope), the rest are conditions of the filter engine
  const shown = focusNow && focusNow.ids ? focusNow.ids.length : total;
  const order = (p.ext && p.ext.F50 && p.ext.F50.dateOrder) || '', cpm = api.cpm();
  const fin = cpm && cpm.EF ? Object.values(cpm.EF).reduce((m, x) => (x > m ? x : m), 0) : 0; // the mock: the project finish
  const isoOf = (day) => new Date(app.startUTC() + day * DAY).toISOString().slice(0, 10);
  const dayText = (iso, dflt) => app.fmtDate(iso ? Math.round((utcOf(iso) - app.startUTC()) / DAY) : dflt); // the app's own date format (F50 order, locale)
  const dflt = { after: 0, before: fin }; // the mock's inputs show the project start and finish; leaving them is no filter
  // The Gantt's focus is the one state (NavBody): the Navigator's scope and quick filters are its base ids, this pane's conditions narrow them (`dock`, `baseIds`).
  const focus = (fs) => app.setState(s => {
    const g = s.gantt || {}, cur = g.focus || null;
    let base = cur; if (cur && cur.dock) { const { dock, baseIds, ...rest } = cur; base = baseIds || rest.nav ? { ...rest, ids: baseIds } : null; }
    if (!fs) return { gantt: { ...g, focus: base } };
    const keep = base && base.ids ? new Set(base.ids) : null;
    return { gantt: { ...g, focus: { ...(base || {}), ids: keep ? fs.ids.filter(x => keep.has(x)) : fs.ids, label: fs.label, from: null, dock: true, baseIds: base ? base.ids : null } } };
  });
  const set = (patch) => { // the pane's values with `patch`, evaluated by the filter engine of F24
    const cur = bus.get('filterDef', null), next = dockDef(cur, { ...dockVals(cur), wbs: '', ...patch }, order), old = bus.get('filter', null);
    const fs = filterState(p, next, { E: api.engine(), cpm, day0: app.startUTC() }, (old && old.label) || tr('ws.dk.f_on_view'));
    bus.set('filter', fs); bus.set('filterDef', fs ? next : null); focus(fs);
  };
  const setScope = (w) => { // what a click on a WBS group of the Navigator does, quick filters kept
    const node = w ? N.buildTree(p, 'wbs', new Set()).groups.get(w) : null, quick = nav ? nav.quick : [], team = app.teamState ? app.teamState() : null;
    const ctx = { critical: criticalIds(app), plan: app.displayData ? app.displayData() : null, user: team && team.me ? team.me.name : '' };
    const f = NF.navFocus(node ? { key: w, label: w, ids: NF.groupIds(node) } : null, quick.map(id => [id, tr('ws.v3nav.q_' + id)]), id => NF.quickIds(id, p, ctx));
    app.setState(s => ({ gantt: { ...(s.gantt || {}), ...(f ? { view: 'act' } : {}), focus: f } }));
  };
  useEffect(() => { if (dockCount(bus.get('filterDef', null)) && !(focusNow && focusNow.dock)) set({}); }, [focusNow]); // eslint-disable-line react-hooks/exhaustive-deps -- the Navigator replaced the focus: narrow its new base again
  const clear = () => { bus.set('filter', null); bus.set('filterDef', null); focus(null); setScope(''); setBad({}); setGen(g => g + 1); };
  const keys = e => { if (e.key === 'Enter') e.currentTarget.blur(); };
  const flag = (k, raw) => { const err = dockError(k, raw, order); setBad(b => ({ ...b, [k]: !!err })); return !err; };
  const text = (k) => ({ id: uid + k, defaultValue: v[k], 'data-testid': 'insp-f-' + k, 'aria-invalid': bad[k] ? 'true' : undefined, onBlur: e => { const raw = e.target.value.trim(); if (flag(k, raw)) set({ [k]: raw }); }, onKeyDown: keys });
  const date = (k) => ({ id: uid + k, defaultValue: dayText(v[k], dflt[k]), 'data-testid': 'insp-f-' + k, 'aria-invalid': bad[k] ? 'true' : undefined, onKeyDown: keys,
    onBlur: e => { // empty or the default date = not set; the box then shows the default again
      const raw = e.target.value.trim(); if (!flag(k, raw)) return;
      const iso = raw ? dockIso(raw, order) : '', val = iso === isoOf(dflt[k]) ? '' : iso;
      set({ [k]: val }); e.target.value = dayText(val, dflt[k]);
    } });
  return (
    <>
      <div className="dk-fh"><b data-testid="insp-f-count">{tr('ws.dk.f_count', { n: shown, m: total })}</b><span className="dk-sp" /><button type="button" className="dk-btn sm ghost" data-testid="insp-f-clear" onClick={clear}>{tr('ws.dk.clear_all')}</button></div>
      <Card title={tr('ws.dk.f_on_view')} open testid="insp-f-card">
        <Tg on={v.critical} onChange={c => set({ critical: c })} testid="insp-f-critical">{tr('ws.dk.f_crit')}</Tg>
        <div className="dk-f"><label htmlFor={uid + 'tf'}>{tr('ws.dk.f_tf')}</label><input type="number" min="0" placeholder={tr('ws.dk.f_any')} key={'tf' + v.tf + gen} {...text('tf')} /> {tr('ws.dk.f_unit')}</div>
        <div className="dk-f"><label htmlFor={uid + 'resource'}>{tr('ws.dk.f_res')}</label><select id={uid + 'resource'} value={v.resource} data-testid="insp-f-resource" onChange={e => set({ resource: e.target.value })}><option value="">{tr('ws.dk.f_res_any')}</option>{(p.resources || []).map(r => <option key={r.id} value={r.id}>{r.name || r.id}</option>)}</select></div>
      </Card>
      <Card title={tr('ws.dk.f_wbs')} open testid="insp-f-wbs" row>
        <span className={'dk-chip' + (v.wbs ? '' : ' on')} role="button" tabIndex={0} onClick={() => setScope('')} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setScope(''); } }}>{tr('ws.dk.f_all')}</span>
        {wbsTops(p).map(w => { const on = v.wbs === w || v.wbs.startsWith(w + N.SEP); return <span key={w} className={'dk-chip' + (on ? ' on' : '')} role="button" tabIndex={0} onClick={() => setScope(on ? '' : w)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setScope(on ? '' : w); } }}>{w}</span>; })}
      </Card>
      <Card title={tr('ws.dk.f_dates')} testid="insp-f-dates">
        <div className="dk-f"><label htmlFor={uid + 'after'}>{tr('ws.dk.f_after')}</label><input type="text" key={'after' + dayText(v.after, dflt.after) + gen} {...date('after')} /></div>
        <div className="dk-f"><label htmlFor={uid + 'before'}>{tr('ws.dk.f_before')}</label><input type="text" key={'before' + dayText(v.before, dflt.before) + gen} {...date('before')} /></div>
      </Card>
      <div className="dk-live"><button type="button" className="dk-btn sm ghost" data-testid="insp-f-expand-asg" title={tr('ws.e2.expand_asg_hint')} onClick={() => app.setState(s => ({ gantt: { ...(s.gantt || {}), view: 'act', asgRows: true, asgOpen: {}, asgShut: {} } }))}>{tr('ws.e2.expand_asg')}</button></div>
      {app.wsFeature('F24') ? <div className="dk-live"><button type="button" className="dk-btn sm ghost" data-testid="insp-open-f24" onClick={() => app.wsOpen('F24', {})}>{tr('ws.dk.f_open')}</button></div> : null}
    </>
  );
}

const optType = (v) => (v === null || typeof v === 'object' ? 'json' : typeof v);
export function DockDisplay({ app }) {
  const gs = normalizeSettings(app.state.gantt || {}), p = app.project, sp = app.spiderOn(), cols = sp ? gs.spiderCols : gs.reserveCols, colKey = sp ? 'spiderCols' : 'reserveCols';
  const linksOn = gs.links == null ? p.activities.length <= 60 : gs.links, opts = Object.entries(gs);
  const fixed = (label, on, note, k) => <Tg on={on} title={tr(note)} testid={'insp-d-col-' + k} onChange={() => app.toastNote(tr(note, { name: label }))}>{label}</Tg>; // a column the Gantt table always has (or has none of): the box stays as it is and a notice says why, never a dead control
  return (
    <>
      <Card title={tr('ws.dk.d_gantt')} open testid="insp-d-gantt">
        <Tg on={linksOn} onChange={c => app.gtSet('links', c)} testid="insp-d-links">{tr('ws.dk.d_links')}</Tg>
        <Tg on={gs.rowsPerCell > 1} onChange={c => app.gtSet('rowsPerCell', c ? 2 : 1)} testid="insp-d-tall">{tr('ws.dk.d_tall')}</Tg>
        <Tg on={!gs.twoTone} onChange={c => app.gtSet('twoTone', !c)} testid="insp-d-prog">{tr('ws.dk.d_prog')}</Tg>
        <Tg on={gs.labelPos === 'inside'} onChange={c => app.gtSet('labelPos', c ? 'inside' : 'beside')} testid="insp-d-labels">{tr('ws.dk.d_labels')}</Tg>
      </Card>
      <Card title={tr('ws.dk.d_scale')} open testid="insp-d-scale">
        <div className="dk-seg st">{['week', 'month'].map(k => <button type="button" key={k} className={gs.ppd == null && gs.zoom === k ? 'on' : ''} data-testid={'insp-d-zoom-' + k} onClick={() => app.gtSetZoom(k)}>{tr('ws.dk.d_' + k)}</button>)}</div>
      </Card>
      <Card title={tr('ws.dk.d_cols')} testid="insp-d-cols">
        {fixed(tr('ws.dk.d_col_start'), true, 'ws.dk.d_col_always', 'start')}
        {fixed(tr('ws.dk.d_col_finish'), true, 'ws.dk.d_col_always', 'finish')}
        {fixed(tr('ws.dk.d_col_tf'), true, 'ws.dk.d_col_always', 'tf')}
        <Tg on={cols.includes('ff')} onChange={() => app.gtToggleIn(colKey, 'ff')} testid="insp-d-col-ff">{tr('ws.dk.d_col_ff')}</Tg>
        {fixed(tr('ws.dk.d_col_res'), false, 'ws.dk.d_col_none', 'res')}
      </Card>
      <Card title={tr('ws.dk.d_opts', { n: opts.length })} testid="insp-d-opts" cls="opts">
        {opts.map(([k, v]) => { let s = JSON.stringify(optType(v) === 'json' ? JSON.stringify(v) : v); if (s.length > 26) s = s.slice(0, 24) + '...'; return <div className="orow" key={k}><span>{k}</span><code>{optType(v) + ' · ' + s}</code></div>; })}
      </Card>
      <Card title={tr('ws.dk.d_legend')} testid="insp-d-legend">
        <div className="dk-f"><span className="dk-sw" /> {tr('ws.dk.d_leg_crit')}</div>
        <div className="dk-f"><span className="dk-sw act" /> {tr('ws.dk.d_leg_act')}</div>
        <div className="dk-f"><span className="dk-sw flt" /> {tr('ws.dk.d_leg_tf')}</div>
      </Card>
      <div className="dk-live"><button type="button" className="dk-btn sm ghost" data-testid="insp-open-gantt-display" onClick={() => { app.gtOpenPanel(); if (app.state.tab !== 'gantt' && app.setTab) app.setTab('gantt'); }}>{tr('ws.dk.d_open')}</button></div>
    </>
  );
}
