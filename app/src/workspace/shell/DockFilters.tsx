// The Filters and Display panes of the right dock over the app's own state.
import React, { useEffect, useId, useState } from 'react';
import { tr } from '../../i18n/index.ts';
import { useBus, bus } from '../components/useBus.js';
import { filterState } from '../logic/filterMenu.ts';
import { dockVals, dockDef, dockError, dockIso, dockCount, wbsTops } from '../logic/dockFilter.ts';
import * as N from '../logic/navTree.js';
import * as NF from '../logic/navFilters.js';
import { criticalIds } from './adapter.js';
import { utcOf } from '../logic/inspector.js';
import { normalizeSettings } from '../../analysis/gantt/settings.js';
import { Card as RawCard } from './InspectorDock.jsx';

const Card = RawCard as unknown as (props: { title: string; open?: boolean; ch?: any; testid?: string; row?: boolean; cls?: string; children?: React.ReactNode }) => React.ReactElement | null;

interface TgProps {
  on?: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  title?: string;
  children: React.ReactNode;
  testid?: string;
}

const Tg = ({ on, onChange, disabled, title, children, testid }: TgProps) => (
  <label className="dk-tg" title={title}><input type="checkbox" checked={!!on} disabled={disabled} data-testid={testid} onChange={(e) => onChange(e.target.checked)} /> {children}</label>
);

export interface DockPaneProps {
  app: any;
}

const DAY = 86400000;

export function DockFilters({ app }: DockPaneProps) {
  const [def] = useBus('filterDef', null), uid = useId();
  const [bad, setBad] = useState<Record<string, boolean>>({});
  const [gen, setGen] = useState(0);
  const p = app.project, api = app.wsApi(), total = p.activities.length;
  const focusNow = (app.state.gantt || {}).focus || null, nav = focusNow && focusNow.nav ? focusNow.nav : null, scopeKey = nav && nav.scope ? nav.scope.key : '';
  const v = { ...dockVals(def), wbs: scopeKey } as Record<string, any>;
  const shown = focusNow && focusNow.ids ? focusNow.ids.length : total;
  const order = (p.ext && p.ext.F50 && p.ext.F50.dateOrder) || '', cpm = api.cpm();
  const fin = cpm && cpm.EF ? (Object.values(cpm.EF) as number[]).reduce((m, x) => (x > m ? x : m), 0) : 0;
  const isoOf = (day: number): string => new Date(app.startUTC() + day * DAY).toISOString().slice(0, 10);
  const dayText = (iso: string, dfltDay: number): string => app.fmtDate(iso ? Math.round(((utcOf(iso) || 0) - app.startUTC()) / DAY) : dfltDay);
  const dflt: Record<string, number> = { after: 0, before: fin };
  const focus = (fs: { ids: string[]; label: string } | null): void => app.setState((s: any) => {
    const g = s.gantt || {}, cur = g.focus || null;
    let base = cur;
    if (cur && cur.dock) { const { dock, baseIds, ...rest } = cur; void dock; base = baseIds || rest.nav ? { ...rest, ids: baseIds } : null; }
    if (!fs) return { gantt: { ...g, focus: base } };
    const keep = base && base.ids ? new Set(base.ids) : null;
    return { gantt: { ...g, focus: { ...(base || {}), ids: keep ? fs.ids.filter((x) => keep.has(x)) : fs.ids, label: fs.label, from: null, dock: true, baseIds: base ? base.ids : null } } };
  });
  const set = (patch: Record<string, unknown>): void => {
    const cur = bus.get('filterDef', null), next = dockDef(cur, { ...dockVals(cur), wbs: '', ...patch }, order), old = bus.get('filter', null);
    const fs = filterState(p, next, { E: api.engine(), cpm, day0: app.startUTC() }, (old && old.label) || tr('ws.dk.f_on_view'));
    bus.set('filter', fs); bus.set('filterDef', fs ? next : null); focus(fs);
  };
  const setScope = (w: string): void => {
    const node = w ? N.buildTree(p, 'wbs', new Set()).groups.get(w) : null, quick = nav ? nav.quick : [], team = app.teamState ? app.teamState() : null;
    const ctx = { critical: criticalIds(app), plan: app.displayData ? app.displayData() : null, user: team && team.me ? team.me.name : '' };
    const f = NF.navFocus(node ? { key: w, label: w, ids: NF.groupIds(node) } : null, quick.map((id: string) => [id, tr('ws.v3nav.q_' + id)]), (id: string) => NF.quickIds(id, p, ctx));
    app.setState((s: any) => ({ gantt: { ...(s.gantt || {}), ...(f ? { view: 'act' } : {}), focus: f } }));
  };
  useEffect(() => { if (dockCount(bus.get('filterDef', null)) && !(focusNow && focusNow.dock)) set({}); }, [focusNow]); // eslint-disable-line react-hooks/exhaustive-deps
  const clear = (): void => { bus.set('filter', null); bus.set('filterDef', null); focus(null); setScope(''); setBad({}); setGen((g) => g + 1); };
  const keys = (e: React.KeyboardEvent<HTMLInputElement>): void => { if (e.key === 'Enter') e.currentTarget.blur(); };
  const flag = (k: string, raw: string): boolean => { const err = dockError(k, raw, order); setBad((b) => ({ ...b, [k]: !!err })); return !err; };
  const text = (k: string) => ({
    id: uid + k, defaultValue: v[k], 'data-testid': 'insp-f-' + k, 'aria-invalid': bad[k] ? ('true' as const) : undefined,
    onBlur: (e: React.FocusEvent<HTMLInputElement>) => { const raw = e.target.value.trim(); if (flag(k, raw)) set({ [k]: raw }); },
    onKeyDown: keys,
  });
  const date = (k: string) => ({
    id: uid + k, defaultValue: dayText(v[k], dflt[k]), 'data-testid': 'insp-f-' + k, 'aria-invalid': bad[k] ? ('true' as const) : undefined, onKeyDown: keys,
    onBlur: (e: React.FocusEvent<HTMLInputElement>) => {
      const raw = e.target.value.trim(); if (!flag(k, raw)) return;
      const iso = raw ? (dockIso(raw, order) || '') : '', val = iso === isoOf(dflt[k]) ? '' : iso;
      set({ [k]: val }); e.target.value = dayText(val, dflt[k]);
    },
  });
  return (
    <>
      <div className="dk-fh"><b data-testid="insp-f-count">{tr('ws.dk.f_count', { n: shown, m: total })}</b><span className="dk-sp" /><button type="button" className="dk-btn sm ghost" data-testid="insp-f-clear" onClick={clear}>{tr('ws.dk.clear_all')}</button></div>
      <Card title={tr('ws.dk.f_on_view')} open testid="insp-f-card">
        <Tg on={v.critical} onChange={(c) => set({ critical: c })} testid="insp-f-critical">{tr('ws.dk.f_crit')}</Tg>
        <div className="dk-f"><label htmlFor={uid + 'tf'}>{tr('ws.dk.f_tf')}</label><input type="number" min="0" placeholder={tr('ws.dk.f_any')} key={'tf' + v.tf + gen} {...text('tf')} /> {tr('ws.dk.f_unit')}</div>
        <div className="dk-f"><label htmlFor={uid + 'resource'}>{tr('ws.dk.f_res')}</label><select id={uid + 'resource'} value={v.resource} data-testid="insp-f-resource" onChange={(e) => set({ resource: e.target.value })}><option value="">{tr('ws.dk.f_res_any')}</option>{(p.resources || []).map((r: { id: string; name?: string }) => <option key={r.id} value={r.id}>{r.name || r.id}</option>)}</select></div>
      </Card>
      <Card title={tr('ws.dk.f_wbs')} open testid="insp-f-wbs" row>
        <span className={'dk-chip' + (v.wbs ? '' : ' on')} role="button" tabIndex={0} onClick={() => setScope('')} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setScope(''); } }}>{tr('ws.dk.f_all')}</span>
        {(wbsTops(p) as string[]).map((w) => {
          const on = v.wbs === w || v.wbs.startsWith(w + N.SEP);
          return <span key={w} className={'dk-chip' + (on ? ' on' : '')} role="button" tabIndex={0} onClick={() => setScope(on ? '' : w)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setScope(on ? '' : w); } }}>{w}</span>;
        })}
      </Card>
      <Card title={tr('ws.dk.f_dates')} testid="insp-f-dates">
        <div className="dk-f"><label htmlFor={uid + 'after'}>{tr('ws.dk.f_after')}</label><input type="text" key={'after' + dayText(v.after, dflt.after) + gen} {...date('after')} /></div>
        <div className="dk-f"><label htmlFor={uid + 'before'}>{tr('ws.dk.f_before')}</label><input type="text" key={'before' + dayText(v.before, dflt.before) + gen} {...date('before')} /></div>
      </Card>
      <div className="dk-live"><button type="button" className="dk-btn sm ghost" data-testid="insp-f-expand-asg" title={tr('ws.e2.expand_asg_hint')} onClick={() => app.setState((s: any) => ({ gantt: { ...(s.gantt || {}), view: 'act', asgRows: true, asgOpen: {}, asgShut: {} } }))}>{tr('ws.e2.expand_asg')}</button></div>
      {app.wsFeature('F24') ? <div className="dk-live"><button type="button" className="dk-btn sm ghost" data-testid="insp-open-f24" onClick={() => app.wsOpen('F24', {})}>{tr('ws.dk.f_open')}</button></div> : null}
    </>
  );
}

const optType = (v: unknown): string => (v === null || typeof v === 'object' ? 'json' : typeof v);

export function DockDisplay({ app }: DockPaneProps) {
  const gs = normalizeSettings(app.state.gantt || {}), p = app.project, sp = app.spiderOn(), cols = sp ? gs.spiderCols : gs.reserveCols, colKey = sp ? 'spiderCols' : 'reserveCols';
  const linksOn = gs.links == null ? p.activities.length <= 60 : gs.links, opts = Object.entries(gs);
  const fixed = (label: string, on: boolean, note: string, k: string) => <Tg on={on} title={tr(note)} testid={'insp-d-col-' + k} onChange={() => app.toastNote(tr(note, { name: label }))}>{label}</Tg>;
  return (
    <>
      <Card title={tr('ws.dk.d_gantt')} open testid="insp-d-gantt">
        <Tg on={linksOn} onChange={(c) => app.gtSet('links', c)} testid="insp-d-links">{tr('ws.dk.d_links')}</Tg>
        <Tg on={gs.rowsPerCell > 1} onChange={(c) => app.gtSet('rowsPerCell', c ? 2 : 1)} testid="insp-d-tall">{tr('ws.dk.d_tall')}</Tg>
        <Tg on={!gs.twoTone} onChange={(c) => app.gtSet('twoTone', !c)} testid="insp-d-prog">{tr('ws.dk.d_prog')}</Tg>
        <Tg on={gs.labelPos === 'inside'} onChange={(c) => app.gtSet('labelPos', c ? 'inside' : 'beside')} testid="insp-d-labels">{tr('ws.dk.d_labels')}</Tg>
      </Card>
      <Card title={tr('ws.dk.d_scale')} open testid="insp-d-scale">
        <div className="dk-seg st">{['week', 'month'].map((k) => <button type="button" key={k} className={gs.ppd == null && gs.zoom === k ? 'on' : ''} data-testid={'insp-d-zoom-' + k} onClick={() => app.gtSetZoom(k)}>{tr('ws.dk.d_' + k)}</button>)}</div>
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
