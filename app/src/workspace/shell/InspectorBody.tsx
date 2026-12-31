// The inspector's content (U04): the detail strip of a selected activity (eleven tabs: General = Properties with inline quick edits, Status, Resources,
// Predecessors, Successors, Trace Logic = Why?, Notebooks = Notes, Codes, UDFs, Tags, Expectations), Agent, Loading, the empty state. A lazy chunk: the docked
// panel (InspectorPanel.jsx) loads it when first opened, the floating window U04Window imports it directly.
import React, { useEffect, useId, useRef, useState } from 'react';
import { tr } from '../../i18n/index.ts';
import { useUiMode } from './useUiMode.js';
import { G as _G } from './glyphs.jsx';
const G: any = _G;
import { usePanels, selectedIds, criticalIds, overloadDays } from './adapter.js';
import { activityFacts, freeFloatOf } from './inspectorFeed.ts';
import { problemCounts } from './problemsFeed.ts';
import { Chips, Histogram, stamp } from './bits.tsx';
import * as I from '../logic/inspector.ts';
import * as H from '../logic/histogram.ts';
import { DETAIL, nextDetail, codeRows, commitCode } from '../logic/inspectorDetail.ts';
import ActivityComments from './ActivityComments.tsx'; // FEAT-21: the organisation's comments on this activity
import AgentTab from '../../views/AgentTab.tsx';
import DockAgent from '../../views/DockAgent.tsx';
import { Card, DAY, DockProps, DockWhy, DockNotes, DockTags, DockExpect, DockLoading, QuickVbpBody, peopleOf, cpmFacts, tagsOf } from './InspectorDock.tsx';
import { DockFilters, DockDisplay } from './DockFilters.tsx';
import { CURVE_NAMES, setCurve } from '../logic/curves.ts';
import { propsOf, applyProps, activityState } from '../logic/activityProps.ts';
import { userFieldRows, setUserValue } from '../logic/userFields.js';
import FloatPathsPanel from '../../views/analysis/FloatPathsPanel.tsx';
import TaskSplitSection from '../../views/gantt/TaskSplitSection.tsx';
import { SPLIT_UI_LABELS } from '../../views/gantt/taskSplit.ts';
import { computeAssignmentTotals } from '../logic/parityResCal.ts';
import { moneyText } from '../../util/money.ts';

// One editable field: commits on blur / Enter, Esc puts the old value back; a refused value shows its reason and changes nothing.
function Edit({ app, id, field, value, label, type = 'text', suffix, testid, options, hint, over }: any) {
  const [err, setErr] = useState('');
  const api = app.wsApi(), ro = api.role() === 'viewer';
  const commit = (raw?: any, el?: any) => {
    const r = I.editActivity(app.project, id, field, raw);
    if (!r.ok) { setErr(tr('ws.insp.err_' + r.error)); return; }
    setErr('');
    if (r.same) return;
    const res = api.commit(r.project, r.label);
    if (!res.ok) { setErr(res.error || tr('ws.insp.err_commit')); if (el) el.value = value; }
  };
  return (
    <label className={'ws-ins-f' + (err ? ' bad' : '') + (over ? ' over' : '')}>
      <span className="k" title={hint}>{label}</span>
      <span className="v">
        {options ? (
          <select value={value} disabled={ro} data-testid={testid} onChange={(e?: any) => commit(e.target.value, e.target)}>{options.map((o?: any) => <option key={o.v} value={o.v}>{o.l}</option>)}</select>
        ) : (
          <input key={id + ':' + value} type={type === 'number' ? 'text' : type} inputMode={type === 'number' ? 'numeric' : undefined} defaultValue={value} disabled={ro} data-testid={testid} aria-invalid={err ? 'true' : undefined}
            onBlur={(e?: any) => commit(e.target.value, e.target)} onKeyDown={(e?: any) => { if (e.key === 'Enter') e.currentTarget.blur(); else if (e.key === 'Escape') { e.currentTarget.value = value; setErr(''); e.currentTarget.blur(); } }} />
        )}
        {suffix ? <small>{suffix}</small> : null}
      </span>
      {err ? <em role="alert" className="err">{err}</em> : null}
    </label>
  );
}

function Res({ app, id }: any) {
  const p = app.project, a = p.activities.find((x?: any) => x.id === id), api = app.wsApi(), ro = api.role() === 'viewer';
  const used = Object.keys(a.req || {}), free = (p.resources || []).filter((r?: any) => !used.includes(r.id));
  const totals = computeAssignmentTotals(p, a);
  // MONEY-01: the one on-screen money notation (util/money.ts) - every amount on this pane carries the project's currency.
  const money = (x?: any) => moneyText(x, p.currency || '');
  const removeRes = (rid?: any) => {
    const r = I.editActivity(p, id, 'req:' + rid, '0');
    if (r.ok && !r.same) api.commit(r.project, r.label);
  };
  return (
    <div data-testid="insp-res">
      {used.map((rid?: any) => {
        const r = (p.resources || []).find((x?: any) => x.id === rid);
        const item = totals.items.find((x?: any) => x.rid === rid);
        return (
          <div key={rid} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <Edit app={app} id={id} field={'req:' + rid} value={String(a.req[rid])} label={r ? r.name : rid} hint={item ? `${rid} · ${item.hours} h · ${money(item.cost)}` : rid} over={!!r && a.req[rid] > r.cap} type="number" suffix={r ? '/ ' + r.cap : ''} testid={'insp-req-' + rid} />
            </div>
            {!ro ? <button type="button" className="btn sm ghost" title="Remove resource" aria-label={`Remove ${r ? r.name : rid}`} data-testid={'insp-req-rm-' + rid} onClick={() => removeRes(rid)}>×</button> : null}
          </div>
        );
      })}
      {totals.count > 0 ? (
        <div className="ws-ins-note" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }} data-testid="insp-res-totals">
          <span>Units: <b data-testid="insp-res-total-units">{totals.totalUnits}</b></span>
          <span>Work: <b data-testid="insp-res-total-hours">{totals.totalHours} h</b></span>
          <span>Cost: <b data-testid="insp-res-total-cost">{money(totals.totalCost)}</b></span>
        </div>
      ) : null}
      {free.length ? (
        <label className="ws-ins-f"><span className="k">{tr('ws.insp.add_resource')}</span>
          <span className="v"><select value="" disabled={ro} data-testid="insp-add-res" onChange={(e?: any) => { const r = I.editActivity(p, id, 'req:' + e.target.value, '1'); if (r.ok && !r.same) api.commit(r.project, r.label); }}><option value="">{'—'}</option>{free.map((r?: any) => <option key={r.id} value={r.id}>{r.name} ({r.id})</option>)}</select></span></label>
      ) : null}
      {!used.length ? <div className="ws-ins-note">{tr('ws.insp.no_resources')}</div> : null}
      <label className="ws-ins-f"><span className="k">{tr('ws.insp.curve')}</span>
        <span className="v"><select value={typeof a.curve === 'string' ? a.curve : a.curve ? 'custom' : 'uniform'} disabled={ro} data-testid="insp-curve" onChange={(e?: any) => { if (e.target.value === 'custom') return; const r = setCurve(p, id, e.target.value); if (r.ok) api.commit(r.project, r.label); }}>
          {CURVE_NAMES.map((c?: any) => <option key={c} value={c}>{tr('ws.insp.curve_' + c)}</option>)}{Array.isArray(a.curve) ? <option value="custom">{tr('ws.insp.curve_custom')}</option> : null}</select></span></label>
    </div>
  );
}

function Preds({ app, id }: any) {
  const api = app.wsApi(), unit = app.unit(), links = I.linkRows(app.project, id);
  return (
    <div className="ws-ins-links" data-testid="insp-preds">
      {links.preds.map((l?: any) => (
        <div className="lk" key={'p' + l.idx}>
          <button type="button" className="aid" onClick={() => api.select([l.id])} title={l.name}>{l.id}</button><span className="ty">{l.type}</span><span className="nm">{l.name}</span>
          <Edit app={app} id={id} field={'lag:' + l.idx} value={String(l.lag)} label={tr('ws.insp.lag')} type="number" suffix={unit} testid={'insp-lag-' + l.idx} />
        </div>
      ))}
      {!links.preds.length ? <div className="ws-ins-note">{tr('ws.insp.no_preds')}</div> : null}
    </div>
  );
}

function Succs({ app, id }: any) {
  const api = app.wsApi(), succs = I.linkRows(app.project, id).succs;
  return (
    <div className="ws-ins-why" data-testid="insp-succs">
      {succs.map((l?: any, n?: any) => <button type="button" key={l.id + ':' + n} className="row" onClick={() => api.select([l.id])}><b className="aid">{l.id}</b> {l.name} <small>{l.type}{l.lag ? (l.lag > 0 ? '+' : '') + l.lag : ''}</small></button>)}
      {!succs.length ? <div className="ws-ins-note">{tr('ws.insp.no_succs')}</div> : null}
    </div>
  );
}

// Status: the Performance page of F01 (logic/activityProps.js): the derived state, actual start / finish, remaining duration.
function Status({ app, id }: any) {
  const api = app.wsApi(), p = app.project, a = p.activities.find((x?: any) => x.id === id), ctx = { E: api.engine(), day0: app.startUTC(), spider: !!p.spiderSource };
  const f = propsOf(p, id, ctx), st = activityState(a, p), ro = api.role() === 'viewer', [err, setErr] = useState('');
  const commit = (k?: any, el?: any) => {
    if (el.value === (f as Record<string, any>)[k]) return;
    const r = applyProps(p, id, { factStart: (f as any).factStart, factFin: (f as any).factFin, remain: (f as any).remain, [k]: el.value }, ctx);
    const res = r.errors.length ? { error: r.errors[0].msg } : api.commit(r.project, 'Status of ' + id);
    if (res.ok) setErr(''); else { setErr(res.error || tr('ws.insp.err_commit')); el.value = (f as Record<string, any>)[k]; }
  };
  const inp = (k?: any, label?: any, o?: any) => (
    <label className="ws-ins-f"><span className="k">{label}</span>
      <span className="v"><input key={id + k + (f as Record<string, any>)[k]} defaultValue={(f as Record<string, any>)[k]} data-testid={'insp-st-' + k} {...o} disabled={ro || !!o.disabled} onBlur={(e?: any) => commit(k, e.target)} /></span></label>
  );
  return (
    <div data-testid="insp-status" data-state={st.key}>
      <div className="ws-ins-f"><span className="k">{tr('ws.insp.d_status')}</span><span className="v ro">{tr('ws.insp.st_' + st.key.toLowerCase())}</span></div>
      {inp('factStart', tr('ws.insp.act_start'), { type: 'date' })}
      {inp('factFin', tr('ws.insp.act_finish'), { type: 'date' })}
      {inp('remain', tr('ws.insp.remaining'), { inputMode: 'numeric', disabled: st.key !== 'inProgress' })}
      <div className="ws-ins-f"><span className="k">{tr('ws.insp.pct')}</span><span className="v ro" data-testid="insp-st-pct">{a.dur > 0 ? Math.round(100 * (a.dur - (+(f as any).remain || 0)) / a.dur) + ' %' : '—'}</span></div>
      {(a.steps || []).length ? (
        <div data-testid="insp-steps">
          <div className="ws-ins-f"><span className="k">{tr('ws.insp.steps_pct')}</span><span className="v ro" data-testid="insp-steps-pct">{I.stepsPct(a) == null ? '—' : I.stepsPct(a) + ' %'}</span></div>
          {a.steps.map((s?: any, i?: any) => <div className="ws-ins-f" key={i} data-testid="insp-step"><span className="k">{s.name || tr('ws.insp.step_n', { n: i + 1 })}</span><span className="v ro">{tr('ws.insp.step_row', { w: s.weight, pct: s.pct })}</span></div>)}
        </div>
      ) : null}
      {err ? <em role="alert" className="err" data-testid="insp-st-err">{err}</em> : null}
      {ro ? <div className="ws-ins-note">{tr('ws.insp.read_only')}</div> : null}
    </div>
  );
}

function Codes({ app, id }: any) {
  const api = app.wsApi(), rows = codeRows(app.project, id), ro = api.role() === 'viewer', [err, setErr] = useState('');
  const set = (type?: any, v?: any) => { const r = commitCode(api, id, type, v); setErr(r.ok ? '' : r.detail || tr('ws.insp.err_' + (r.error === 'code' ? 'code' : 'commit'))); };
  return (
    <div data-testid="insp-codes">
      {rows.map((r?: any) => (
        <label className="ws-ins-f" key={r.type}><span className="k">{r.type || tr('ws.insp.code_soft')}</span>
          <span className="v"><select value={r.value} disabled={ro} data-testid={'insp-code-' + r.type} onChange={(e?: any) => set(r.type, e.target.value)}><option value="">{'—'}</option>{r.options.map((o?: any) => <option key={o} value={o}>{o}</option>)}</select></span></label>
      ))}
      {!rows.length ? <div className="ws-ins-note">{tr('ws.insp.no_codes')}</div> : null}
      {err ? <em role="alert" className="err" data-testid="insp-code-err">{err}</em> : null}
      {ro ? <div className="ws-ins-note">{tr('ws.insp.read_only')}</div> : null}
    </div>
  );
}

// UDFs: the User fields page of F01 (logic/userFields.js); a formula field is read only, the definitions live in F49.
function Udfs({ app, id }: any) {
  const api = app.wsApi(), p = app.project, rows = userFieldRows(p, id, { cpm: api.cpm(), day0: app.startUTC() }), ro = api.role() === 'viewer', [err, setErr] = useState('');
  const set = (r?: any, el?: any) => {
    if (el.value === String(r.raw)) return;
    const res = api.commit(setUserValue(p, id, r.code, el.value), id + ' ' + r.code);
    if (res.ok) setErr(''); else { setErr(res.error || tr('ws.insp.err_commit')); el.value = r.raw; }
  };
  return (
    <div data-testid="insp-udfs">
      {rows.map((r?: any) => (
        <label className="ws-ins-f" key={r.code}><span className="k" title={r.code}>{r.name}</span>
          <span className="v">{r.byFormula ? <span className="ro" title={r.formula} data-testid={'insp-uf-' + r.code}>{r.error || r.display}</span>
            : r.type === 'enum' || r.type === 'signal' ? <select value={r.raw} disabled={ro} data-testid={'insp-uf-' + r.code} onChange={(e?: any) => set(r, e.target)}><option value="" />{r.options.map((o?: any) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
              : <input key={id + r.code + r.raw} type={r.type === 'date' ? 'date' : 'text'} defaultValue={r.raw} disabled={ro} data-testid={'insp-uf-' + r.code} onBlur={(e?: any) => set(r, e.target)} />}</span></label>
      ))}
      {!rows.length ? <div className="ws-ins-note">{tr('ws.insp.no_uf')}</div> : null}
      {err ? <em role="alert" className="err">{err}</em> : null}
      {ro ? <div className="ws-ins-note">{tr('ws.insp.read_only')}</div> : null}
      {app.wsFeature('F49') ? <button type="button" className="btn sm" data-testid="insp-open-f49" onClick={() => app.wsOpen('F49')}>{tr('ws.insp.open_f49')}</button> : null}
    </div>
  );
}

function Props({ app, id }: any) {
  const f = activityFacts(app, id), p = app.project;
  if (!f) return <div className="ws-ins-empty">{tr('ws.insp.gone')}</div>;
  const a = f.a, unit = app.unit(), links = I.linkRows(p, id), calOpts = (Object.values(p.calendars || {}) as any[]).map((c?: any) => ({ v: c.id, l: c.name || c.id }));
  const api = app.wsApi();
  // MONEY-01: the one on-screen money notation (util/money.ts) - code labelled with a space, true minus first, grouped digits, fixed decimals.
  const money = (x?: any) => moneyText(x, p.currency || '');
  const cost = I.costRow(p, app._undo ? app._undo.project : null, id), cline = I.constraintLine(a, (d?: any) => app.fmtDate(d));
  let drv: any[] = []; try { const wm = app.whyModel ? app.whyModel(id, 'start') : null; drv = wm ? wm.links.filter((l?: any) => l.drives) : []; } catch { drv = []; }
  return (
    <div className="ws-ins-props" data-testid="insp-props" data-source={f.source}>
      <div className="ws-ins-id"><b>{a.id}</b>{f.critical ? <span className="chip crit">{tr('ws.insp.critical')}</span> : null}{a.dur === 0 ? <span className="chip">{tr('ws.insp.milestone')}</span> : null}{a.wbs ? <span className="chip wbs" title={String(a.wbs)}>{String(a.wbs)}</span> : null}</div>
      <Edit app={app} id={id} field="name" value={a.name} label={tr('ws.insp.name')} testid="insp-name" />
      <Edit app={app} id={id} field="dur" value={String(a.dur)} label={tr('ws.insp.duration')} type="number" suffix={unit} testid="insp-dur" />
      {calOpts.length > 1 ? <Edit app={app} id={id} field="cal" value={a.cal || p.defaultCal} label={tr('ws.insp.calendar')} options={calOpts} testid="insp-cal" /> : <div className="ws-ins-f"><span className="k">{tr('ws.insp.calendar')}</span><span className="v ro">{(p.calendars[a.cal || p.defaultCal] || {}).name || ''}</span></div>}
      <div className="ws-ins-grid">
        <div><span className="k">{tr('ws.insp.start')}</span><span className="v ro" data-testid="insp-start">{f.start}</span></div>
        <div><span className="k">{tr('ws.insp.finish')}</span><span className="v ro" data-testid="insp-finish">{f.finish}</span></div>
        <div><span className="k">{tr('ws.insp.tf')}</span><span className={'v ro' + (f.critical ? ' crit' : '')} data-testid="insp-tf">{f.tf}</span></div>
        <div><span className="k">{tr('ws.insp.ff')}</span><span className="v ro" data-testid="insp-ff">{freeFloatOf(app, id) as any}</span></div>
        {f.rc ? <div><span className="k">{tr('ws.insp.rcf')}</span><span className="v ro">{String(f.rc)}</span></div> : null}
        {f.p6 ? <div><span className="k">{tr('ws.p6d.start')}</span><span className="v ro" data-testid="insp-p6-start" title={(f.p6 as any).ds.text}>{(f.p6 as any).start}</span></div> : null}
        {f.p6 ? <div><span className="k">{tr('ws.p6d.finish')}</span><span className={'v ro' + ((f.p6 as any).differs ? ' crit' : '')} data-testid="insp-p6-finish" data-differs={(f.p6 as any).differs ? '1' : '0'} title={tr('ws.p6d.delta_t', { s: (f.p6 as any).ds.text, f: (f.p6 as any).df.text })}>{(f.p6 as any).finish}{(f.p6 as any).differs ? <small data-testid="insp-p6-delta"> {(f.p6 as any).df.text}</small> : null}</span></div> : null}
        {cost ? <div><span className="k">{tr('ws.insp.cost')}</span><span className="v ro" data-testid="insp-cost">{money(cost.now)}{cost.was !== null ? <small data-testid="insp-cost-was"> {tr('ws.insp.was', { v: money(cost.was) })}</small> : null}</span></div> : null}
      </div>
      {f.p6 ? ['early', 'late', 'actual', 'remaining', 'planned'].filter((k?: any) => (f as any).p6[k]).map((k?: any) => <div key={k} className="ws-ins-f" data-testid={'insp-p6-' + k}><span className="k">{tr('ws.p6d.' + k)}</span><span className="v ro">{(f as any).p6[k]}</span></div>) : null}
      {cline ? <div className="ws-ins-f" data-testid="insp-constraint"><span className="k">{tr('ws.insp.constraint')}</span><span className="v ro">{cline}</span></div> : null}
      {drv.length ? <div className="ws-ins-f" data-testid="insp-driving"><span className="k">{tr('ws.insp.driving_pred')}</span><span className="v ro">{drv.map((l?: any, n?: any) => <button type="button" key={l.id + ':' + n} className="aid" title={l.name} onClick={() => api.select([l.id])}>{l.id} {l.type}</button>)}</span></div> : null}
      {a.wbs ? <div className="ws-ins-f" data-testid="insp-wbs"><span className="k">{tr('ws.insp.wbs')}</span><span className="v ro">{String(a.wbs)}</span></div> : null}
      <div className="ws-ins-h">{tr('ws.dk.vbp_title')}</div>
      <div data-testid="u04-vbp-card" data-feature="SDV19"><QuickVbpBody app={app} id={id} /></div>
      <div className="ws-ins-h">{SPLIT_UI_LABELS.splitSectionTitle}</div>
      <TaskSplitSection
        project={p}
        activityId={id}
        schedStart={app.displayData && app.displayData().S ? app.displayData().S[id] : 0}
        schedFinish={app.displayData && app.displayData().F ? app.displayData().F[id] : undefined}
        readOnly={api.role() === 'viewer'}
        onCommitProject={(nextProj?: any, label?: any) => api.commit(nextProj, label)}
      />
      <div className="ws-ins-h">{tr('ws.insp.resources')}</div>
      <Res app={app} id={id} />
      <div className="ws-ins-h">{tr('ws.insp.links')}</div>
      <div className="ws-ins-links" data-testid="insp-links">
        <Preds app={app} id={id} />
        {links.succs.length ? <div className="succ"><span className="k">{tr('ws.insp.successors')}</span> {links.succs.map((l?: any, n?: any) => <button type="button" key={l.id + ':' + n} className="aid" title={l.name + ' (' + l.type + (l.lag ? (l.lag > 0 ? '+' : '') + l.lag : '') + ')'} onClick={() => api.select([l.id])}>{l.id}</button>)}</div> : null}
      </div>
      {api.role() === 'viewer' ? <div className="ws-ins-note">{tr('ws.insp.read_only')}</div> : null}
      {app.wsFeature('F01') ? <button type="button" className="btn sm" data-testid="insp-open-f01" onClick={() => app.wsOpen('F01', { id })}>{tr('ws.insp.full_properties')}</button> : null}
    </div>
  );
}

// The docked Properties pane keeps the mock's four cards (InspectorDock.DockProps); what the mock has no place for follows here, collapsed:
// more dates and cost (P6 dates, resource-constrained float, driving predecessor), the resource editor, Status, Links, Codes, UDFs and Full properties.
const Row = ({ k, testid, cls = '', children }: any) => <div className="dk-f"><label>{k}</label><span className={'v ' + cls} data-testid={testid}>{children}</span></div>;
function LiveCards({ app, id }: any) {
  const f = activityFacts(app, id), p = app.project, api = app.wsApi(), links = I.linkRows(p, id);
  if (!f) return null;
  // MONEY-01: the one on-screen money notation (util/money.ts) - code labelled with a space, true minus first, grouped digits, fixed decimals.
  const money = (x?: any) => moneyText(x, p.currency || ''), cost = I.costRow(p, app._undo ? app._undo.project : null, id);
  let drv: any[] = []; try { const wm = app.whyModel ? app.whyModel(id, 'start') : null; drv = wm ? wm.links.filter((l?: any) => l.drives) : []; } catch { drv = []; }
  const more = f.p6 || f.rc || cost || drv.length;
  return (
    <>
      {more ? <Card title={tr('ws.dk.c_more')} testid="insp-card-more">
        {f.rc ? <Row k={tr('ws.insp.rcf')}>{f.rc}</Row> : null}
        {f.p6 ? <Row k={tr('ws.p6d.start')} testid="insp-p6-start">{(f.p6 as any).start}</Row> : null}
        {f.p6 ? <Row k={tr('ws.p6d.finish')} testid="insp-p6-finish" cls={(f.p6 as any).differs ? 'bad' : ''}>{(f.p6 as any).finish}{(f.p6 as any).differs ? <small data-testid="insp-p6-delta"> {(f.p6 as any).df.text}</small> : null}</Row> : null}
        {f.p6 ? ['early', 'late', 'actual', 'remaining', 'planned'].filter((k?: any) => (f as any).p6[k]).map((k?: any) => <Row key={k} k={tr('ws.p6d.' + k)} testid={'insp-p6-' + k}>{(f as any).p6[k]}</Row>) : null}
        {cost ? <Row k={tr('ws.insp.cost')} testid="insp-cost">{money(cost.now)}{cost.was !== null ? <small data-testid="insp-cost-was"> {tr('ws.insp.was', { v: money(cost.was) })}</small> : null}</Row> : null}
        {drv.length ? <div className="dk-f" data-testid="insp-driving"><label>{tr('ws.insp.driving_pred')}</label><span className="v">{drv.map((l?: any, n?: any) => <button type="button" key={l.id + ':' + n} className="dk-btn sm ghost" title={l.name} onClick={() => api.select([l.id])}>{l.id} {l.type}</button>)}</span></div> : null}
      </Card> : null}
      <Card title={tr('ws.dk.c_res_edit')} testid="insp-card-res-edit"><Res app={app} id={id} /></Card>
      <Card title={tr('ws.insp.d_status')} testid="insp-card-status"><Status app={app} id={id} /></Card>
      <Card title={tr('ws.insp.links')} testid="insp-card-links">
        <div className="ws-ins-links" data-testid="insp-links">
          <Preds app={app} id={id} />
          {links.succs.length ? <div className="succ"><span className="k">{tr('ws.insp.successors')}</span> {links.succs.map((l?: any, n?: any) => <button type="button" key={l.id + ':' + n} className="aid" title={l.name + ' (' + l.type + (l.lag ? (l.lag > 0 ? '+' : '') + l.lag : '') + ')'} onClick={() => api.select([l.id])}>{l.id}</button>)}</div> : null}
        </div>
      </Card>
      <Card title={tr('ws.insp.d_codes')} testid="insp-card-codes"><Codes app={app} id={id} /></Card>
      <Card title={tr('ws.insp.d_udfs')} testid="insp-card-udfs"><Udfs app={app} id={id} /></Card>
      {api.role() === 'viewer' ? <div className="ws-ins-note">{tr('ws.insp.read_only')}</div> : null}
      {app.wsFeature('F01') ? <button type="button" className="dk-btn sm mt" data-testid="insp-open-f01" onClick={() => app.wsOpen('F01', { id })}>{tr('ws.insp.full_properties')}</button> : null}
    </>
  );
}

// Why? reads the F53 explanation (state/whyView.js, workspace/logic/whyTrace.js) of the plan on screen: CPM, AIRL or Spider RSC rows.
function Why({ app, id }: any) {
  const api = app.wsApi(), m = app.whyModel ? app.whyModel(id, 'start') : null;
  if (!m) return <div className="ws-ins-note" data-testid="insp-why-loading">{tr('ws.insp.why_loading')}</div>;
  const drives = m.links.filter((l?: any) => l.drives), r = m.resource;
  const lag = (l?: any) => (l.lag ? (l.lag > 0 ? '+' : '') + l.lag : '');
  return (
    <div className="ws-ins-why" data-testid="insp-why" data-reason={m.reason || ''}>
      <div className="ws-ins-note"><b>{tr('ws.insp.reason_' + (m.reason || 'none'))}</b></div>
      <div className="ws-ins-h">{tr('ws.insp.driving')}</div>
      {drives.length ? drives.map((l?: any, n?: any) => <button type="button" key={l.id + ':' + n} className="row" onClick={() => api.select([l.id])}><b className="aid">{l.id}</b> {l.name} <small>{l.type}{lag(l)}</small></button>) : <div className="ws-ins-note">{tr('ws.insp.no_driver')}</div>}
      <div className="ws-ins-h">{tr('ws.insp.constraint')}</div>
      {m.constraints.length ? m.constraints.map((c?: any, i?: any) => <div className="row" key={i}>{c.type}{c.day != null ? ' \u00B7 ' + app.fmtDate(c.day) : ''}{c.binding ? ' \u00B7 ' + tr('ws.insp.binding') : ''}</div>) : <div className="ws-ins-note">{tr('ws.insp.no_constraint')}</div>}
      <div className="ws-ins-h">{tr('ws.insp.resource_wait')}</div>
      {r && r.blockers && r.blockers.length ? <button type="button" className="row" onClick={() => api.select([r.blockers[0].id])}>{tr('ws.insp.waited', { by: r.blockers.map((b?: any) => b.id).slice(0, 3).join(', '), res: r.name || r.resource, d: m.placedLaterWd || '?' })}</button> : <div className="ws-ins-note">{tr('ws.insp.no_wait')}</div>}
      <div className="ws-ins-note">{tr('ws.insp.why_plan', { plan: m.planLabel })}{app.whyOpen ? <button type="button" className="btn sm ghost" data-testid="insp-why-full" onClick={() => app.whyOpen(id, 'start')}>{tr('ws.insp.why_full')}</button> : null}</div>
      <FloatPathsPanel
        project={app.project}
        cpm={app.leveled && app.leveled.ok ? app.leveled : app.baseline}
        compact
        onHighlightPath={(ids?: any) => { if (ids.length) api.select(ids); }}
        onSelectActivity={(aid?: any) => api.select([aid])}
      />
    </div>
  );
}

function Notes({ app, id }: any) {
  const api = app.wsApi(), ext = api.ext('U04'), list = I.notesOf(ext, id), [text, setText] = useState(''), [sug, setSug] = useState<any>(null), [hi, setHi] = useState(0), ta = useRef<any>(null), ro = api.role() === 'viewer';
  const people = peopleOf(app);
  const add = () => { const next = I.addNote(ext, id, text, Date.now(), app.wsUser()); if (!next) return; api.setExt('U04', next, 'Note on ' + id); setText(''); setSug(null); };
  const refresh = (t?: any, caret?: any) => { const g = I.suggest(t, caret, app.project, people); setSug(g && g.items.length ? g : null); setHi(0); };
  const pick = (item?: any) => {
    const r = I.applySuggestion(text, sug, item); setText(r.text); setSug(null);
    requestAnimationFrame(() => { if (ta.current) { ta.current.focus(); ta.current.setSelectionRange(r.caret, r.caret); } });
  };
  const onKey = (e?: any) => {
    if (sug) {
      if (e.key === 'ArrowDown') { e.preventDefault(); setHi((h?: any) => (h + 1) % sug.items.length); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h?: any) => (h - 1 + sug.items.length) % sug.items.length); return; }
      if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); pick(sug.items[hi]); return; }
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setSug(null); return; }
    }
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); add(); }
  };
  return (
    <div className="ws-ins-notes" data-testid="insp-notes">
      <div className="ws-ins-comp">
        <textarea ref={ta} value={text} disabled={ro} onChange={(e?: any) => { setText(e.target.value); refresh(e.target.value, e.target.selectionStart); }} placeholder={tr('ws.insp.note_ph')} aria-label={tr('ws.insp.note_ph')} data-testid="insp-note-input" maxLength={I.MAX_NOTE}
          onKeyDown={onKey} onBlur={() => setTimeout(() => setSug(null), 150)} />
        {sug ? (
          <div className="ws-ins-pick" role="listbox" data-testid="insp-note-pick" aria-label={sug.trigger === '#' ? tr('ws.insp.pick_acts') : tr('ws.insp.pick_people')}>
            {sug.items.map((it?: any, i?: any) => <button type="button" role="option" key={it.id} aria-selected={i === hi ? 'true' : 'false'} className={i === hi ? 'on' : ''} data-testid={'insp-pick-' + it.id} onMouseDown={(e?: any) => { e.preventDefault(); pick(it); }}>{it.kind === 'act' ? <b className="aid">{it.id}</b> : <b className="av">{I.initialsOf(it.id)}</b>} {it.label}</button>)}
          </div>
        ) : null}
      </div>
      <button type="button" className="btn sm primary" disabled={!text.trim()} data-testid="insp-note-add" onClick={add}>{tr('ws.insp.note_add')}</button>
      {list.map((n?: any) => (
        <div className="note" key={n.id} data-testid="insp-note"><div className="meta">{n.by ? <b className="av" title={n.by === 'local' ? tr('ws.insp.me') : n.by} data-testid="insp-note-by">{I.initialsOf(n.by)}</b> : null}<time>{stamp(n.at)}</time><button type="button" className="ib" aria-label={tr('ws.insp.note_del')} title={tr('ws.insp.note_del')} onClick={() => api.setExt('U04', I.removeNote(ext, id, n.id), 'Note removed')}><G n="close" s={12} /></button></div><div className="tx"><Chips text={n.text} project={app.project} people={people} onPick={(x?: any) => api.select([x])} /></div></div>
      ))}
      {!list.length ? <div className="ws-ins-note">{tr('ws.insp.no_notes')}</div> : null}
      <ActivityComments app={app} id={id} />
    </div>
  );
}

function Loading({ app, id }: any) {
  const a = app.project.activities.find((x?: any) => x.id === id), dd = app.displayData();
  const rids = Object.keys((a && a.req) || {}), [sel, setSel] = useState<any>(null);
  const rid = rids.includes(sel) ? sel : rids[0];
  if (!a || !dd) return <div className="ws-ins-empty">{tr('ws.insp.gone')}</div>;
  if (!rid) return <div className="ws-ins-note" data-testid="insp-loading">{tr('ws.insp.no_resources')}</div>;
  const row = H.resourceLoad(app.project, dd.usage, dd.makespan, app.startUTC && app.startUTC()).find((r?: any) => r.id === rid);
  const mark = new Set<number>(app.occupied(a, dd.S[id] === undefined ? 0 : dd.S[id]));
  return (
    <div className="ws-ins-loading" data-testid="insp-loading">
      <div className="seg">{rids.map((r?: any) => <button type="button" key={r} className={'pill' + (r === rid ? ' on' : '')} data-testid={'insp-load-' + r} onClick={() => setSel(r)}>{r}</button>)}</div>
      <Histogram series={(row as any).series} cap={(row as any).cap} avail={(row as any).avail} color={(row as any).color} mark={mark} testid="insp-hist" />
      <div className="ws-ins-note" data-testid="insp-load-note">{tr('ws.insp.load_note', { name: (row as any).name, peak: (row as any).peak, cap: (row as any).cap, over: (row as any).over })}</div>
    </div>
  );
}

const signed = (n?: any, u?: any) => (n ? ' (' + (n > 0 ? '+' : '−') + Math.abs(n) + ' ' + u + ')' : '');

function Tags({ app, id }: any) {
  const tags = tagsOf(app, id), unit = app.unit(), day = (ms?: any) => app.fmtDate(Math.round((ms - app.startUTC()) / DAY));
  if (!tags) return <div className="ws-ins-note" data-testid="insp-tags-none">{tr('ws.insp.tags_unsaved')}</div>;
  const rows = I.tagRows(tags, cpmFacts(app.project.activities.find((a?: any) => a.id === id), app.baseline, app.startUTC()));
  return (
    <div className="ws-ins-tags" data-testid="insp-tags">
      {rows.length ? (
        <table className="ws-ins-edits"><thead><tr><th>{tr('ws.insp.tag')}</th><th>{tr('ws.insp.duration')}</th><th>{tr('ws.insp.start')}</th><th>{tr('ws.insp.finish')}</th></tr></thead>
          <tbody>{rows.map((r?: any) => (
            <tr key={r.id} data-testid="insp-tag-row"><td title={(r.by ? r.by + ' · ' : '') + stamp(r.at)}><b>{r.name}</b></td>
              {r.act ? <><td>{r.act.dur + ' ' + unit + signed(r.dDur, unit)}</td><td>{day(r.act.start) + signed(r.dStart, 'd')}</td><td>{day(r.act.finish) + signed(r.dFinish, 'd')}</td></> : <td colSpan={3}>{tr('ws.insp.tag_gone')}</td>}
            </tr>
          ))}</tbody></table>
      ) : <div className="ws-ins-note">{tr('ws.insp.tags_none')}</div>}
      <div className="ws-ins-note">{tr('ws.insp.tags_note')}</div>
      {app.wsFeature('F05') ? <button type="button" className="btn sm" data-testid="insp-tags-open" onClick={() => app.wsOpen('F05', { tab: 'versions' })}>{tr('ws.insp.tags_open')}</button> : null}
    </div>
  );
}

function Expect({ app, id }: any) {
  const api = app.wsApi(), ext = api.ext('U04'), exp = I.expectOf(ext, id), ro = api.role() === 'viewer', [err, setErr] = useState('');
  const rows = I.expectRows(exp, cpmFacts(app.project.activities.find((a?: any) => a.id === id), app.baseline, app.startUTC()));
  const day = (ms?: any) => app.fmtDate(Math.round((ms - app.startUTC()) / DAY));
  const commit = (field?: any, el?: any, old?: any) => {
    const r = I.setExpect(ext, id, field, el.value);
    if (!r.ok) { setErr(tr('ws.insp.err_' + r.error)); el.value = old; return; }
    setErr('');
    if (!r.same) api.setExt('U04', r.ext, 'Expectation on ' + id);
  };
  return (
    <div className="ws-ins-expect" data-testid="insp-expect">
      {rows.map((r?: any) => (
        <label className="ws-ins-f" key={r.k}><span className="k">{tr('ws.insp.exp_' + r.k)}</span>
          <span className="v"><input key={id + r.k + r.want} type="date" defaultValue={r.want} disabled={ro} data-testid={'insp-exp-' + r.k} onBlur={(e?: any) => commit(r.k, e.target, r.want)} /></span>
          {r.have != null ? <small data-testid={'insp-exp-var-' + r.k}>{tr('ws.insp.exp_sched', { d: day(r.have) })}{r.days == null ? '' : ' · ' + (r.days === 0 ? tr('ws.insp.exp_met') : tr(r.days > 0 ? 'ws.insp.exp_late' : 'ws.insp.exp_early', { n: Math.abs(r.days) }))}</small> : null}
        </label>
      ))}
      <label className="ws-ins-f"><span className="k">{tr('ws.insp.exp_memo')}</span>
        <span className="v"><input key={id + (exp.note || '')} defaultValue={exp.note || ''} maxLength={I.MAX_NAME} disabled={ro} data-testid="insp-exp-note" onBlur={(e?: any) => commit('note', e.target, exp.note || '')} /></span></label>
      {err ? <em role="alert" className="err" data-testid="insp-exp-err">{err}</em> : null}
      <div className="ws-ins-note">{tr(ro ? 'ws.insp.read_only' : 'ws.insp.exp_note')}</div>
    </div>
  );
}

// The project summary and the next steps (the empty state of the floating window; in the dock it sits in a collapsed card below the mock's message).
function NextSteps({ app }: any) {
  const P = usePanels(), p = app.project, over = overloadDays(app), pc = problemCounts(app), crit = criticalIds(app);
  const steps = I.nextSteps({ over, problems: pc.error + pc.warn, critical: crit.size, selected: 0 });
  const act = {
    select: () => P.patch('nav', { open: true, folded: false }),
    level: () => (app.spiderOn() ? app.spiderLevelRun({}) : app.runLevel(false)),
    problems: () => { P.patch('bottom', { open: true, tab: 'problems' }); if (app.wsFeature('F10')) app.wsOpen('F10'); }, // the warnings and the calculation report behind them
    agent: () => { P.patch('insp', { open: true, tab: 'agent' }); P.patchView('insp', app.state.tab, { tab: 'agent' }); },
    critical: () => app.showInGantt([...crit], tr('ws.insp.critical')),
  };
  return (
    <>
      <div className="sum"><b>{p ? p.name : ''}</b><span>{tr('ws.insp.sum', { n: p ? p.activities.length : 0, crit: crit.size })}</span></div>
      <div className="ws-ins-h">{tr('ws.insp.next')}</div>
      {steps.map((s?: any) => <button type="button" className="row" key={s.key} data-testid={'insp-step-' + s.key} onClick={(act as Record<string, any>)[s.key]}>{tr('ws.insp.step_' + s.key, { n: s.n })}</button>)}
    </>
  );
}
const Empty = ({ app }: any) => <div className="ws-ins-emptyst" data-testid="insp-empty"><NextSteps app={app} /></div>;

// The dock pane with no activity to show (nothing, several, or a WBS row selected): the mock's `.empty` line in place of the body, and what the
// live app offers here (project summary and next steps, the selected activities, the WBS row) in collapsed cards below it.
function DockEmpty({ app, tab, ids }: any) {
  const g = (app.state.gantt || {}).selGroup, wbs = ids.length ? null : g || null, p = app.project;
  const inWbs = wbs ? p.activities.filter((a?: any) => a.wbs === wbs || (a.wbs || '').startsWith(wbs + ' / ')) : [], crit = wbs ? criticalIds(app) : null;
  const msg = ids.length > 1 ? tr('ws.dk.sel_many', { n: ids.length }) : wbs ? tr('ws.dk.sel_wbs', { wbs: wbs.split(' / ').pop() }) : tr('ws.dk.sel_none');
  return (
    <>
      <div className="dk-empty" data-testid={tab !== 'props' ? undefined : ids.length > 1 ? 'insp-multi' : 'insp-empty'}>{msg}</div>
      <div className="dk-live">
        {ids.length > 1 ? <Card title={tr('ws.insp.many', { n: ids.length })} testid="insp-card-many">{ids.slice(0, 40).map((x?: any) => { const a = p.activities.find((y?: any) => y.id === x); return <button type="button" className="dk-btn sm ghost" key={x} onClick={() => app.wsApi().select([x])}><b className="aid">{x}</b> {a ? a.name : ''}</button>; })}</Card> : null}
        {wbs && inWbs.length ? <Card title={wbs} testid="insp-card-wbs"><div className="dk-muted">{tr('ws.insp.sum', { n: inWbs.length, crit: inWbs.filter((a?: any) => crit.has(a.id)).length })}</div></Card> : null}
        {tab === 'props' ? <Card title={tr('ws.insp.next')} testid="insp-card-next"><NextSteps app={app} /></Card> : null}
      </div>
    </>
  );
}

// An edit, an Undo or an Accept clears the selection (the app starts afresh after a change); while the inspector is open the
// selection survives them, so you can keep editing the same activity. Deselecting by hand (no edit) still empties it.
function useKeepSelection(app?: any) {
  const prev = useRef<{ ids: any[]; rev: any }>({ ids: [], rev: app.state.editRev });
  useEffect(() => {
    const ids = selectedIds(app), rev = app.state.editRev, p = prev.current;
    if (ids.length) prev.current = { ids, rev };
    else if (rev !== p.rev && p.ids.length) { prev.current = { ids: p.ids, rev }; if (app.project && p.ids.every((x?: any) => app.project.activities.some((a?: any) => a.id === x))) app.wsApi().select(p.ids); }
    else prev.current = { ids: [], rev };
  });
}

// GNT-013: one strip of eleven detail tabs. The panel's own tabs (Properties, Why?, Notes, Tags, Expectations) open it on their detail;
// the arrow keys, Home and End move along the row (only the selected tab is in the Tab order). The tab picked last is kept for the page: an edit
// clears the selection for a moment (useKeepSelection), which remounts the strip.
const OF_TAB = { why: 'trace', notes: 'notes', tags: 'tags', expect: 'expect' };
const BODY = { general: Props, status: Status, resources: Res, preds: Preds, succs: Succs, trace: Why, notes: Notes, codes: Codes, udfs: Udfs, tags: Tags, expect: Expect };
let lastPick: any = null;
function Detail({ app, id, tab, detail, primary = true }: any) {
  const uid = useId(), [pick, set] = useState(detail ? { tab, d: detail } : lastPick), setPick = (v?: any) => set(lastPick = v);
  const cur = pick && pick.tab === tab ? pick.d : (OF_TAB as Record<string, any>)[tab] || 'general', Body = (BODY as Record<string, any>)[cur];
  const onKey = (e?: any) => { const d = nextDetail(cur, e.key); if (!d) return; e.preventDefault(); setPick({ tab, d }); e.currentTarget.children[DETAIL.indexOf(d)].focus(); };
  return (
    <>
      <div className="ws-nav-tabs" role="tablist" aria-label={tr('ws.insp.details')} style={{ flexWrap: 'wrap', padding: 0, marginBottom: 8 }} onKeyDown={onKey}>
        {DETAIL.map((k?: any) => <button type="button" role="tab" key={k} id={uid + 'insp-d-' + k} data-testid={primary ? 'insp-d-' + k : undefined} aria-selected={k === cur ? 'true' : 'false'} aria-controls={uid + 'insp-dpanel'} tabIndex={k === cur ? 0 : -1} onClick={() => setPick({ tab, d: k })}>{tr('ws.insp.d_' + k)}</button>)}
      </div>
      <div role="tabpanel" id={uid + 'insp-dpanel'} aria-labelledby={uid + 'insp-d-' + cur} data-detail={cur}><Body app={app} id={id} /></div>
    </>
  );
}

function NewUiInspectorProps({ app, id }: any) {
  const [advOpen, setAdvOpen] = useState(false);
  const f = activityFacts(app, id), p = app.project;
  if (!f) return <div className="ws-ins-empty">{tr('ws.insp.gone')}</div>;
  const a = f.a, unit = app.unit(), api = app.wsApi(), links = I.linkRows(p, id);
  const calOpts = (Object.values(p.calendars || {}) as any[]).map((c?: any) => ({ v: c.id, l: c.name || c.id }));
  const cline = I.constraintLine(a, (d?: any) => app.fmtDate(d));
  const codeCount = Object.keys((a && a.codes) || {}).length;
  const udfCount = Object.keys((a && a.udfs) || {}).length;
  return (
    <div className="ws-ins-props" data-testid="insp-props-new" data-screen="S03" data-feature="CSP09">
      <div className="cs-insp-sec" data-testid="insp-sec-overview" data-feature="CSP12">
        <div className="cs-insp-sec-hd">
          <span>{tr('ws.cs.insp_overview')}</span>
          <b>{a.id}</b>
        </div>
        <div className="cs-insp-sec-body">
          <div className="ws-ins-id">{f.critical ? <span className="chip crit">{tr('ws.insp.critical')}</span> : null}{a.dur === 0 ? <span className="chip">{tr('ws.insp.milestone')}</span> : null}{a.wbs ? <span className="chip wbs" title={String(a.wbs)}>{String(a.wbs)}</span> : null}</div>
          <Edit app={app} id={id} field="name" value={a.name} label={tr('ws.insp.name')} testid="insp-name" />
          <Edit app={app} id={id} field="dur" value={String(a.dur)} label={tr('ws.insp.duration')} type="number" suffix={unit} testid="insp-dur" />
          {calOpts.length > 1 ? <Edit app={app} id={id} field="cal" value={a.cal || p.defaultCal} label={tr('ws.insp.calendar')} options={calOpts} testid="insp-cal" /> : <div className="ws-ins-f"><span className="k">{tr('ws.insp.calendar')}</span><span className="v ro">{(p.calendars[a.cal || p.defaultCal] || {}).name || ''}</span></div>}
        </div>
      </div>

      <div className="cs-insp-sec" data-testid="insp-sec-dates">
        <div className="cs-insp-sec-hd"><span>{tr('ws.cs.insp_dates')}</span></div>
        <div className="cs-insp-sec-body">
          <div className="ws-ins-grid">
            <div><span className="k">{tr('ws.insp.start')}</span><span className="v ro" data-testid="insp-start">{f.start}</span></div>
            <div><span className="k">{tr('ws.insp.finish')}</span><span className="v ro" data-testid="insp-finish">{f.finish}</span></div>
            <div><span className="k">{tr('ws.insp.tf')}</span><span className={'v ro' + (f.critical ? ' crit' : '')} data-testid="insp-tf">{f.tf}</span></div>
            <div><span className="k">{tr('ws.insp.ff')}</span><span className="v ro" data-testid="insp-ff">{freeFloatOf(app, id) as any}</span></div>
          </div>
          {cline ? <div className="ws-ins-f" data-testid="insp-constraint"><span className="k">{tr('ws.insp.constraint')}</span><span className="v ro">{cline}</span></div> : null}
        </div>
      </div>

      <div className="cs-insp-sec" data-testid="insp-sec-relationships">
        <div className="cs-insp-sec-hd">
          <span>{tr('ws.cs.insp_relationships')}</span>
          <span>{tr('ws.cs.insp_rel_count', { preds: links.preds.length, succs: links.succs.length })}</span>
        </div>
        <div className="cs-insp-sec-body">
          <div className="ws-ins-links" data-testid="insp-links">
            <Preds app={app} id={id} />
            {links.succs.length ? <div className="succ"><span className="k">{tr('ws.insp.successors')}</span> {links.succs.map((l?: any, n?: any) => <button type="button" key={l.id + ':' + n} className="aid" title={l.name + ' (' + l.type + (l.lag ? (l.lag > 0 ? '+' : '') + l.lag : '') + ')'} onClick={() => api.select([l.id])}>{l.id}</button>)}</div> : null}
          </div>
        </div>
      </div>

      <div className="cs-insp-sec" data-testid="insp-sec-resources" data-feature="CSP10">
        <div className="cs-insp-sec-hd"><span>{tr('ws.cs.insp_resources')}</span></div>
        <div className="cs-insp-sec-body">
          <Res app={app} id={id} />
        </div>
      </div>

      <div className="cs-insp-sec" data-testid="insp-sec-progress">
        <div className="cs-insp-sec-hd"><span>{tr('ws.cs.insp_progress')}</span></div>
        <div className="cs-insp-sec-body">
          <Status app={app} id={id} />
        </div>
      </div>

      <div className="cs-insp-sec" data-testid="u04-vbp-card" data-feature="SDV19">
        <div className="cs-insp-sec-hd"><span>{tr('ws.dk.vbp_title')}</span></div>
        <div className="cs-insp-sec-body">
          <QuickVbpBody app={app} id={id} />
        </div>
      </div>

      <div className="cs-insp-sec" data-testid="insp-card-split">
        <div className="cs-insp-sec-hd"><span>{SPLIT_UI_LABELS.splitSectionTitle}</span></div>
        <div className="cs-insp-sec-body">
          <TaskSplitSection
            project={p}
            activityId={id}
            schedStart={app.displayData && app.displayData().S ? app.displayData().S[id] : 0}
            schedFinish={app.displayData && app.displayData().F ? app.displayData().F[id] : undefined}
            readOnly={api.role() === 'viewer'}
            onCommitProject={(nextProj?: any, label?: any) => api.commit(nextProj, label)}
          />
        </div>
      </div>

      <div className="cs-insp-sec" data-testid="insp-sec-advanced" data-feature="CSP11">
        <button
          type="button"
          className="cs-insp-adv-btn"
          data-testid="insp-adv-toggle"
          aria-expanded={advOpen ? 'true' : 'false'}
          onClick={() => setAdvOpen((o?: any) => !o)}
        >
          <span>{(advOpen ? '▾ ' : '▸ ') + tr('ws.cs.insp_advanced', { codes: codeCount, udfs: udfCount })}</span>
        </button>
        {advOpen ? (
          <div className="cs-insp-sec-body" data-testid="insp-adv-body">
            {f.rc ? <Row k={tr('ws.insp.rcf')}>{f.rc}</Row> : null}
            {f.p6 ? <Row k={tr('ws.p6d.start')} testid="insp-p6-start">{(f.p6 as any).start}</Row> : null}
            {f.p6 ? <Row k={tr('ws.p6d.finish')} testid="insp-p6-finish" cls={(f.p6 as any).differs ? 'bad' : ''}>{(f.p6 as any).finish}</Row> : null}
            <Codes app={app} id={id} />
            <Udfs app={app} id={id} />
          </div>
        ) : null}
      </div>

      {api.role() === 'viewer' ? <div className="ws-ins-note">{tr('ws.insp.read_only')}</div> : null}
      {app.wsFeature('F01') ? <button type="button" className="dk-btn sm mt" data-testid="insp-open-f01" onClick={() => app.wsOpen('F01', { id })}>{tr('ws.insp.full_properties')}</button> : null}
    </div>
  );
}

// docked = the dock's pane: the mock's cards (InspectorDock.jsx), no detail strip. The floating U04 window leaves it off and keeps the eleven-tab strip.
const DockedProps = ({ app, id }: any) => {
  const mode = useUiMode();
  return mode === 'new' ? <NewUiInspectorProps app={app} id={id} /> : <DockProps app={app} id={id} extra={<LiveCards app={app} id={id} />} />;
};
const DOCKED = { props: DockedProps, why: DockWhy, notes: DockNotes, tags: DockTags, expect: DockExpect, loading: DockLoading };
const selAct = (app?: any, shownId?: any) => { const sid = shownId || selectedIds(app)[0]; return sid ? app.project.activities.find((a?: any) => a.id === sid) || null : null; };
export interface InspectorBodyProps {
  app: any;
  v?: any;
  tab?: string;
  shownId?: string | null;
  detail?: string;
  primary?: boolean;
  docked?: boolean;
}

export default function InspectorBody({ app, v, tab = '', shownId, detail, primary = true, docked = false }: InspectorBodyProps) {
  useKeepSelection(app);
  if (!app.project) return null; // a project is being opened: nothing to show yet
  // Filters, Display and Agent need no selected activity; the Agent is the one home of the Gantt agent chat.
  if (docked && tab === 'filters') return <DockFilters app={app} />;
  if (docked && tab === 'display') return <DockDisplay app={app} />;
  if (tab === 'agent') return v ? (docked ? <DockAgent v={v} app={app} act={selAct(app, shownId)} sampleId={(app.project.activities[13] || {}).id} /> : <AgentTab v={v} compact act={selAct(app, shownId)} />) : null;
  const ids = selectedIds(app), id = shownId || ids[0] || null;
  if (docked && tab === 'why' && ((ids.length > 1 && !shownId) || !id || !app.project.activities.some((x?: any) => x.id === id))) {
    return (
      <>
        <FloatPathsPanel
          project={app.project}
          cpm={app.leveled && app.leveled.ok ? app.leveled : app.baseline}
          compact
          onHighlightPath={(hids?: any) => { if (hids.length) app.wsApi().select(hids); }}
          onSelectActivity={(aid?: any) => app.wsApi().select([aid])}
        />
        <DockEmpty app={app} tab={tab} ids={shownId ? [] : ids} />
      </>
    );
  }
  if (docked && ((ids.length > 1 && !shownId) || !id || !app.project.activities.some((x?: any) => x.id === id))) return <DockEmpty app={app} tab={tab} ids={shownId ? [] : ids} />;
  if (ids.length > 1 && !shownId) return <div className="ws-ins-multi" data-testid="insp-multi"><b>{tr('ws.insp.many', { n: ids.length })}</b>{ids.slice(0, 40).map((x?: any) => { const a = app.project.activities.find((y?: any) => y.id === x); return <button type="button" className="row" key={x} onClick={() => app.wsApi().select([x])}><b className="aid">{x}</b> {a ? a.name : ''}</button>; })}</div>;
  if (!id || !app.project || !app.project.activities.some((a?: any) => a.id === id)) return <Empty app={app} />;
  if (docked && (DOCKED as Record<string, any>)[tab]) { const Body = (DOCKED as Record<string, any>)[tab]; return <Body app={app} id={id} />; }
  if (tab === 'loading') return <Loading app={app} id={id} />;
  return <Detail app={app} id={id} tab={tab} detail={detail} primary={primary} />;
}
