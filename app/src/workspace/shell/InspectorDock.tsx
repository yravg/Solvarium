// The docked right panes (Properties, Why?, Notes, Tags, Expectations, Loading): the DOM and wording of docs/prds/four-panel-layout-mock.html, filled with
// the app's real data (activityFacts, whyModel, logic/inspector.js, resource usage of the plan on screen). The bodies render a fragment: the pane
// (InspectorPanel) is the mock's .pb. What the mock does not have (editors of Status, Links, Codes, UDFs, resources, note authors) comes in as `extra`
// from InspectorBody and sits after the mock part, collapsed. The floating U04 window keeps its own detail strip (InspectorBody).
import React, { useId, useMemo, useRef, useState } from 'react';
import { tr, addStrings } from '../../i18n/index.ts';
import dockStrings from '../../i18n/ws/dock.json' with { type: 'json' };
import { G as _G } from './glyphs.jsx';
const G: any = _G;
import { activityFacts, freeFloatOf } from './inspectorFeed.ts';
import { stamp } from './bits.tsx';
import * as I from '../logic/inspector.ts';
import * as H from '../logic/histogram.ts';
import { listTags, tagProject } from '../logic/schedulePage.ts';
import { parseDateLoose } from '../logic/selectionOps.js';
import ActivityComments from './ActivityComments.tsx';
import { actFinishDay } from '../../util/finishDay.js';
import { explainActivity } from '../../analysis/explain/scheduleExplain.js';
import { computeActivityValueImpact } from '../../analysis/value/valueFunction.ts';
import FloatPathsPanel from '../../views/analysis/FloatPathsPanel.tsx';
import TaskSplitSection from '../../views/gantt/TaskSplitSection.tsx';
import { SPLIT_UI_LABELS } from '../../views/gantt/taskSplit.ts';
import { computeAssignmentTotals } from '../logic/parityResCal.ts';
import { moneyText, moneyAbbrev } from '../../util/money.ts';
addStrings(dockStrings);
export interface DockPaneProps {
  app: any;
  id: string;
  extra?: any;
}

export const DAY = 86400000;
const dash = '—';
// A card: the mock's details.g. Only the first summary icon of the mock carries `ch` (its rotate rule), so `ch` is a prop.
export function Card({ title, open, ch, testid, row, cls, children }: any) {
  return <details className="dk-g" open={open} data-testid={testid}><summary><G n="chevr" s={12} cls={ch ? 'ch' : undefined} /> {title}</summary><div className={'gb' + (row ? ' dk-gbrow' : '') + (cls ? ' dk-' + cls : '')}>{children}</div></details>;
}
const Field = ({ id, label, children }: any) => <div className="dk-f"><label htmlFor={id}>{label}</label>{children}</div>;
const Val = ({ label, cls = '', testid, children }: any) => <div className="dk-f"><label>{label}</label><span className={'v' + (cls ? ' ' + cls : '')} data-testid={testid}>{children}</span></div>;

// Who can be @mentioned: the users of the project's organisation (F74) and the resource names.
export const peopleOf = (app?: any) => {
  const org = (app.wsApi().ext('F74') || {}).org, p = app.project;
  return [...new Set([...((org && org.users) || []).map((u?: any) => u.name).filter(Boolean), ...((p && p.resources) || []).map((r?: any) => r.name || r.id)])];
};

// One edit through the same commit path as Data / F01: a refused value shows its reason, nothing changes.
function useEdit(app?: any, id?: any) {
  const [err, setErr] = useState('');
  const api = app.wsApi();
  const commit = (field?: any, raw?: any, el?: any, old?: any) => {
    const r = I.editActivity(app.project, id, field, raw);
    if (!r.ok) { setErr(tr('ws.insp.err_' + r.error)); return; }
    setErr('');
    if (r.same) return;
    const res = api.commit(r.project, r.label);
    if (!res.ok) { setErr(res.error || tr('ws.insp.err_commit')); if (el) el.value = old; }
  };
  const keys = (old?: any) => (e?: any) => { if (e.key === 'Enter') e.currentTarget.blur(); else if (e.key === 'Escape') { e.currentTarget.value = old; setErr(''); e.currentTarget.blur(); } };
  return { commit, err, keys, ro: api.role() === 'viewer' };
}

// MONEY-01: the one on-screen money notation (util/money.ts) - the abbreviated chip look carries the project's currency code.
const fmtVbpMoney = (n?: any, cur = '') => moneyAbbrev(n == null ? 0 : +n, cur);

export function QuickVbpBody({ app, id, defaultPreview = false }: any) {
  const [previewFor, setPreviewFor] = useState(defaultPreview ? id : null);
  const p = app.project;
  const cur = String((p && p.currency) || '');
  const plan = app.leveled && app.leveled.ok ? app.leveled : app.baseline;
  const impact = useMemo(() => {
    if (!p) return null;
    return computeActivityValueImpact(p, plan, (p.ext && p.ext.F222) || {});
  }, [p, plan]);
  if (!p || !impact) return null;
  const a = p.activities.find((x?: any) => x.id === id);
  const row = impact.rows.find((r?: any) => r.id === id) || {
    durWd: (a && a.dur) || 0, dragWd: 0, ci: 0, pDragWd: 0, valuePerDay: impact.valuePerDay, deltaV: 0, crashCost: 0, accelNetRoi: 0, bufferShareWd: 0,
  };
  const bufH = (Math.round(row.bufferShareWd * (Number(p.hoursPerDay) || 8) * 10) / 10).toFixed(1);
  const dailyCrash = row.durWd > 0 ? Math.round(row.crashCost / Math.max(1, row.durWd)) : 0;
  const showPreview = previewFor === id;
  return (
    <div className="dk-vbp" data-feature="SDV19">
      <Val label={tr('ws.dk.vbp_dv')} testid="u04-vbp-dv"><b>{fmtVbpMoney(row.deltaV, cur)}</b> <span className="dk-muted">({tr('ws.dk.vbp_formula', { pdrag: row.pDragWd, vd: fmtVbpMoney(row.valuePerDay, cur) })})</span></Val>
      <Val label={tr('ws.dk.vbp_ci')} testid="u04-vbp-ci">{row.ci.toFixed(2)}</Val>
      <Val label={tr('ws.dk.vbp_buf_h')} testid="u04-vbp-buf">{tr('ws.dk.vbp_hours', { h: bufH, d: row.bufferShareWd })}</Val>
      <div className="dk-row8">
        <button type="button" className="dk-btn sm" data-testid="u04-propose-accel" onClick={() => setPreviewFor(id)}>{tr('ws.dk.vbp_propose')}</button>
        {showPreview ? <button type="button" className="dk-btn sm ghost" data-testid="u04-accel-dismiss" onClick={() => setPreviewFor(null)}>{tr('ws.dk.vbp_dismiss')}</button> : null}
      </div>
      {showPreview ? (
        <div className="dk-exp" data-testid="u04-accel-preview">
          <b>{tr('ws.dk.vbp_preview_title')}</b>
          <p className="dk-exp-line">
            {row.durWd >= 2
              ? tr('ws.dk.vbp_preview_body', { id, before: row.durWd, after: Math.max(1, row.durWd - 1), pdrag: row.pDragWd, crash: fmtVbpMoney(dailyCrash, cur), roi: fmtVbpMoney(row.accelNetRoi, cur) })
              : tr('ws.dk.vbp_preview_min', { id, before: row.durWd })}
          </p>
        </div>
      ) : null}
    </div>
  );
}

export function DockProps({ app, id, extra, defaultAccelPreview = false }: any) {
  const uid = useId(), ed = useEdit(app, id), f = activityFacts(app, id), p = app.project;
  if (!f) return <div className="dk-empty">{tr('ws.insp.gone')}</div>;
  const a = f.a, api = app.wsApi(), cals = Object.values(p.calendars || {}), cline = I.constraintLine(a, (d?: any) => app.fmtDate(d));
  const cv = !a.cstr && !a.cstr2 ? 'none' : a.cstr && !a.cstr2 && (a.cstr as any).type === 'SNET' ? 'snet' : a.cstr && !a.cstr2 && (a.cstr as any).type === 'FNLT' ? 'fnlt' : 'other';
  const f01 = app.wsFeature('F01');
  const ffTxt = freeFloatOf(app, id);
  const wm = app.whyModel ? app.whyModel(id, 'start') : null;
  const ex = explainActivity({ project: p, cpm: app.baseline, activityId: id, whyModel: wm, totalFloat: f.tf, freeFloat: ffTxt, critical: f.critical, fmtDate: (d?: any) => app.fmtDate(d) });
  return (
    <>
      <Card title={tr('ws.insp.d_general')} open ch testid="insp-card-general">
        <Field id={uid + 'n'} label={tr('ws.insp.name')}><input id={uid + 'n'} type="text" key={id + ':' + a.name} defaultValue={a.name} disabled={ed.ro} data-testid="insp-name" aria-invalid={ed.err ? 'true' : undefined} onBlur={(e?: any) => ed.commit('name', e.target.value, e.target, a.name)} onKeyDown={ed.keys(a.name)} /></Field>
        <Field id={uid + 'd'} label={tr('ws.insp.duration')}><input id={uid + 'd'} type="number" min="0" key={id + ':' + a.dur} defaultValue={a.dur} disabled={ed.ro} data-testid="insp-dur" aria-invalid={ed.err ? 'true' : undefined} onBlur={(e?: any) => ed.commit('dur', e.target.value, e.target, String(a.dur))} onKeyDown={ed.keys(String(a.dur))} /> <span className="dk-muted">{app.spiderOn && app.spiderOn() ? app.unit() : 'd'}</span></Field>
        <Field id={uid + 'c'} label={tr('ws.insp.calendar')}><select id={uid + 'c'} value={a.cal || p.defaultCal} disabled={ed.ro || cals.length < 2} data-testid="insp-cal" onChange={(e?: any) => ed.commit('cal', e.target.value, e.target, a.cal || p.defaultCal)}>{cals.map((c?: any) => <option key={c.id} value={c.id}>{I.calName(c)}</option>)}</select></Field>
        <Field id={uid + 'k'} label={tr('ws.insp.constraint')}><select id={uid + 'k'} value={cv} disabled={!f01} title={cline || tr('ws.dk.con_f01')} data-testid="insp-constraint" onChange={() => app.wsOpen('F01', { id })}>
          <option value="none">{tr('ws.insp.none')}</option><option value="snet">{tr('ws.dk.con_snet')}</option><option value="fnlt">{tr('ws.dk.con_fnlt')}</option>{cv === 'other' ? <option value="other">{cline}</option> : null}</select></Field>
        {ed.err ? <em role="alert" className="err" data-testid="insp-err">{ed.err}</em> : null}
      </Card>
      <Card title={tr('ws.insp.c_dates')} open testid="insp-card-dates">
        <Val label={tr('ws.insp.d_es')} testid="insp-start">{f.start}</Val>
        <Val label={tr('ws.insp.d_ef')} testid="insp-finish">{f.finish}</Val>
        <Val label={tr('ws.insp.d_ls')} testid="insp-ls">{f.ls || dash}</Val>
        <Val label={tr('ws.insp.d_lf')} testid="insp-lf">{f.lf || dash}</Val>
      </Card>
      <Card title={tr('ws.insp.c_float')} open testid="insp-card-float">
        <Val label={tr('ws.insp.tf')} cls={f.critical ? 'bad' : ''} testid="insp-tf">{f.tf + (f.critical ? ' (' + tr('ws.insp.critical') + ')' : '')}</Val>
        <Val label={tr('ws.insp.ff')} testid="insp-ff">{ffTxt}</Val>
        <Val label={tr('ws.insp.pct')} testid="insp-pct">{I.pctOf(a) + '%'}</Val>
      </Card>
      {ex ? (
        <Card title={tr('ws.ph.exp_plain_english')} open testid="insp-card-explain">
          <div className="dk-exp" data-testid="insp-explain-body">
            <p className={ex.critical || (ex.totalFloat != null && ex.totalFloat < 0) ? 'dk-exp-crit' : 'dk-exp-line'} data-testid="insp-explain-crit">{ex.criticality}</p>
            {ex.freeFloatText ? <p className="dk-exp-line" data-testid="insp-explain-ff">{ex.freeFloatText}</p> : null}
            <p className="dk-exp-line" data-testid="insp-explain-driver">{ex.driverText}</p>
            {ex.constraints.map((c?: any, idx?: any) => (
              <div className="dk-exp-cstr" key={c.type + idx} data-testid={'insp-explain-cstr-' + c.type}>
                <b>{c.label}:</b> {c.summary}
              </div>
            ))}
            {ex.oosWarnings.map((o?: any, idx?: any) => (
              <div className="dk-exp-oos" key={o.from + ':' + idx} data-testid="insp-explain-oos">
                <b>{tr('ws.ph.exp_oos_warn')}</b> {o.summary}
                <div className="dk-exp-fix"><b>{tr('ws.ph.exp_suggested_fix')}</b> {o.fix}</div>
              </div>
            ))}
          </div>
        </Card>
      ) : null}
      <Card title={tr('ws.dk.vbp_title')} open testid="u04-vbp-card">
        <QuickVbpBody app={app} id={id} defaultPreview={defaultAccelPreview} />
      </Card>
      <Card title={SPLIT_UI_LABELS.splitSectionTitle} open testid="insp-card-split">
        <TaskSplitSection
          project={p}
          activityId={id}
          schedStart={app.displayData && app.displayData().S ? app.displayData().S[id] : 0}
          schedFinish={app.displayData && app.displayData().F ? app.displayData().F[id] : undefined}
          readOnly={ed.ro}
          onCommitProject={(nextProj?: any, label?: any) => api.commit(nextProj, label)}
        />
      </Card>
      <Card title={tr('ws.insp.resources')} testid="insp-card-resources">
        {(() => {
          const totals = computeAssignmentTotals(p, a), curCode = String((p && p.currency) || '');
          const money = (x?: any) => moneyText(x, curCode);
          if (!totals.count) return <span className="dk-muted">{tr('ws.insp.none')}</span>;
          return (
            <>
              {totals.items.map((it?: any) => <Val key={it.rid} label={it.name} cls={it.overCap ? 'bad' : ''}>{`${it.units} / ${it.cap || dash} (${it.hours} h · ${money(it.cost)})`}</Val>)}
              <Val label="Total" testid="insp-card-res-total">{`${totals.totalUnits} u/d · ${totals.totalHours} h · ${money(totals.totalCost)}`}</Val>
            </>
          );
        })()}
      </Card>
      {extra ? <div className="dk-live" data-source={f.source}>{extra}</div> : null}
    </>
  );
}

// Why?: the driving chain of the plan on screen (app.whyModel), first to last, the selected activity outlined.
export function DockWhy({ app, id }: any) {
  const api = app.wsApi(), m = app.whyModel ? app.whyModel(id, 'start') : null, f = activityFacts(app, id);
  if (!m || !f) return <div className="dk-empty s" data-testid="insp-why-loading">{tr('ws.insp.why_loading')}</div>;
  const p = app.project, chain = m.upstream && m.upstream.length ? m.upstream : [{ id, via: 'end' }];
  const link = (q?: any, prev?: any) => { // how the previous activity drives this one: 'FS+0', or the resource that held it
    if (prev.via === 'resource') return tr('ws.dk.via_res');
    const l = I.linkRows(p, q.id).preds.find((x?: any) => x.id === prev.id);
    return l ? l.type + (l.lag < 0 ? '' : '+') + l.lag : '';
  };
  const cal = (p.calendars || {})[f.a.cal || p.defaultCal], r = m.resource;
  const ex = explainActivity({ project: p, cpm: app.baseline, activityId: id, whyModel: m, totalFloat: f.tf, freeFloat: freeFloatOf(app, id), critical: f.critical, fmtDate: (d?: any) => app.fmtDate(d) });
  return (
    <>
      <div className="dk-why" data-testid="insp-why" data-reason={m.reason || ''}>
        <div className="hd"><b>{f.critical ? tr('ws.dk.why_crit', { id }) : tr('ws.dk.why_start', { id, d: f.start })}</b><div className="sub">{(f.critical ? tr('ws.dk.why_path_crit') : tr('ws.dk.why_path_float', { tf: f.tf })) + tr('ws.dk.why_path')}</div></div>
        {ex ? (
          <div className="dk-exp dk-why-plain" data-testid="insp-why-plain">
            <p className={ex.critical || (ex.totalFloat != null && ex.totalFloat < 0) ? 'dk-exp-crit' : 'dk-exp-line'}>{ex.criticality}</p>
            <p className="dk-exp-line">{ex.driverText}</p>
            {ex.constraints.map((c?: any, idx?: any) => <div className="dk-exp-cstr" key={c.type + idx}><b>{c.label}:</b> {c.summary}</div>)}
            {ex.oosWarnings.map((o?: any, idx?: any) => <div className="dk-exp-oos" key={o.from + ':' + idx}><b>{tr('ws.ph.exp_oos_short')}</b> {o.summary}<div className="dk-exp-fix"><b>{tr('ws.ph.exp_suggested_fix')}</b> {o.fix}</div></div>)}
          </div>
        ) : null}
        {chain.map((q?: any, i?: any) => {
          const qa = p.activities.find((x?: any) => x.id === q.id), qf = q.id === id ? f : activityFacts(app, q.id), pick = () => api.select([q.id]);
          return (
            <React.Fragment key={q.id}>
              {i ? <div className="ln" /> : null}
              <div className="st"><div className={'box' + (q.id === id ? ' me' : '')} role="button" tabIndex={0} onClick={pick} onKeyDown={(e?: any) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } }}>
                <span className="dk-aid">{q.id}</span> {qa ? qa.name : ''}<div className="dt">{qf ? qf.start + ' → ' + qf.finish : dash}{i ? ' · ' + link(q, chain[i - 1]) : ''}</div></div></div>
            </React.Fragment>
          );
        })}
        <div className="ft">{tr('ws.dk.why_foot', { c: I.constraintLine(f.a, (d?: any) => app.fmtDate(d)) || tr('ws.dk.none_l'), cal: I.calName(cal) })}</div>
      </div>
      <FloatPathsPanel
        project={p}
        cpm={app.leveled && app.leveled.ok ? app.leveled : app.baseline}
        compact
        onHighlightPath={(ids?: any) => { if (ids.length) api.select(ids); }}
        onSelectActivity={(aid?: any) => api.select([aid])}
      />
      <div className="dk-live"><Card title={tr('ws.dk.c_why')} testid="insp-card-why">
        <div className="dk-muted">{tr('ws.insp.reason_' + (m.reason || 'none'))}</div>
        {r && r.blockers && r.blockers.length ? <button type="button" className="dk-btn sm mt" onClick={() => api.select([r.blockers[0].id])}>{tr('ws.insp.waited', { by: r.blockers.map((b?: any) => b.id).slice(0, 3).join(', '), res: r.name || r.resource, d: m.placedLaterWd || '?' })}</button> : null}
        <div className="dk-muted">{tr('ws.insp.why_plan', { plan: m.planLabel })}{app.whyOpen ? <button type="button" className="dk-btn sm ghost" data-testid="insp-why-full" onClick={() => app.whyOpen(id, 'start')}>{tr('ws.insp.why_full')}</button> : null}</div>
      </Card></div>
    </>
  );
}

// Notes: the list (text with #A12 links), the composer with the # / @ picker, Add note. Authors and removal come after, in a collapsed card.
export function DockNotes({ app, id }: any) {
  const api = app.wsApi(), ext = api.ext('U04'), list = I.notesOf(ext, id), people = peopleOf(app), ro = api.role() === 'viewer';
  const [text, setText] = useState(''), [sug, setSug] = useState<any>(null), [hi, setHi] = useState(0), ta = useRef<any>(null);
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
  const body = (n?: any) => I.mentions(n.text, app.project, people).map((m?: any, i?: any) => (m.t === 'text' ? m.v : m.t === 'person' ? '@' + m.v : m.id
    ? <span key={i} className="dk-aid" role="button" tabIndex={0} onClick={() => api.select([m.id])} onKeyDown={(e?: any) => { if (e.key === 'Enter') api.select([m.id]); }}>#{m.v}</span> : '#' + m.v));
  return (
    <>
      {list.map((n?: any) => <div className="dk-note" key={n.id} data-testid="insp-note"><time title={stamp(n.at)}>{(new Date(n.at).toDateString() === new Date().toDateString() ? new Date(n.at).toTimeString().slice(0, 5) : stamp(n.at)) + ' · ' + id}</time>{body(n)}</div>)}
      {list.length ? null : <div className="dk-empty s">{tr('ws.dk.no_notes', { id })}</div>}
      <div className="dk-comp n"><textarea ref={ta} value={text} disabled={ro} placeholder={tr('ws.dk.note_ph')} aria-label={tr('ws.dk.note_ph')} data-testid="insp-note-input" maxLength={I.MAX_NOTE}
        onChange={(e?: any) => { setText(e.target.value); refresh(e.target.value, e.target.selectionStart); }} onKeyDown={onKey} onBlur={() => setTimeout(() => setSug(null), 150)} /></div>
      {sug ? <div className="dk-pick" role="listbox" data-testid="insp-note-pick" aria-label={sug.trigger === '#' ? tr('ws.insp.pick_acts') : tr('ws.insp.pick_people')}>
        {sug.items.map((it?: any, i?: any) => <button type="button" role="option" key={it.id} aria-selected={i === hi ? 'true' : 'false'} className={i === hi ? 'on' : ''} data-testid={'insp-pick-' + it.id} onMouseDown={(e?: any) => { e.preventDefault(); pick(it); }}>{it.kind === 'act' ? <b className="dk-aid">{it.id}</b> : <b>{I.initialsOf(it.id)}</b>} {it.label}</button>)}
      </div> : null}
      <button type="button" className="dk-btn sm pri" disabled={ro} data-testid="insp-note-add" onClick={() => (text.trim() ? add() : ta.current && ta.current.focus())}>{tr('ws.insp.note_add')}</button>
      <div className="dk-live">
        {list.length ? <Card title={tr('ws.dk.c_notes')} ch testid="insp-card-notes">
          {list.map((n?: any) => <div className="dk-f" key={n.id}><label>{n.by ? <b title={n.by === 'local' ? tr('ws.insp.me') : n.by} data-testid="insp-note-by">{I.initialsOf(n.by)}</b> : stamp(n.at)}</label><span className="v">{stamp(n.at)}</span>
            <button type="button" className="dk-btn sm ghost" disabled={ro} aria-label={tr('ws.insp.note_del')} title={tr('ws.insp.note_del')} onClick={() => api.setExt('U04', I.removeNote(ext, id, n.id), 'Note removed')}><G n="close" s={12} /></button></div>)}
        </Card> : null}
        <Card title={tr('ws.dk.c_team')} testid="insp-card-team"><div className="ws-ins-notes"><ActivityComments app={app} id={id} /></div></Card>
      </div>
    </>
  );
}

// The CPM dates of one activity on the day grid, in UTC ms (finish = its last day), null while it is not placed.
export const cpmFacts = (a?: any, r?: any, t0?: any) => (a && r && r.S[a.id] !== undefined ? { dur: a.dur, start: t0 + r.S[a.id] * DAY, finish: t0 + actFinishDay(a, r.F[a.id]) * DAY } : null);
const tagCpm = new Map<any, any>(); // version id : tag id : saved at -> the tag's activities and CPM, solved once per page
export function tagsOf(app?: any, id?: any) {
  const act = app.projActive ? app.projActive() : null, store = app.projApi;
  if (!act || !store) return null;
  const cid = act.cutoff.id;
  return listTags(store, cid).map((t?: any) => {
    const key = cid + ':' + t.id + ':' + t.at;
    if (!tagCpm.has(key)) { const tp = tagProject(store, app.E, cid, t.id); tagCpm.set(key, tp ? { byId: new Map(tp.project.activities.map((a?: any) => [a.id, a])), r: app.E.solveCPM(tp.project), t0: I.utcOf(tp.startDate) ?? app.startUTC() } : null); }
    const c = tagCpm.get(key);
    return { ...t, act: c ? cpmFacts(c.byId.get(id), c.r, c.t0) : null };
  });
}
const dayOf = (app?: any, ms?: any) => app.fmtDate(Math.round((ms - app.startUTC()) / DAY));

export function DockTags({ app, id }: any) {
  const tags = tagsOf(app, id), f05 = app.wsFeature('F05');
  const rows = tags ? I.tagRows(tags, cpmFacts(app.project.activities.find((a?: any) => a.id === id), app.baseline, app.startUTC())) : [];
  return (
    <>
      <div className="dk-intro" data-testid={tags ? undefined : 'insp-tags-none'}>{tr('ws.dk.tags_intro', { id })}</div>
      <table className="dk-tb"><thead><tr><th>{tr('ws.dk.tags_th_tag')}</th><th>{tr('ws.dk.tags_th_start')}</th><th>{tr('ws.dk.tags_th_finish')}</th><th>{'Δ'}</th></tr></thead>
        <tbody>{rows.map((r?: any) => (
          <tr key={r.id} data-testid="insp-tag-row"><td title={(r.by ? r.by + ' · ' : '') + stamp(r.at) + (r.act ? ' · ' + tr('ws.insp.duration') + ' ' + r.act.dur + ' ' + app.unit() + (r.dDur ? ' (' + (r.dDur > 0 ? '+' : '−') + Math.abs(r.dDur) + ' ' + app.unit() + ')' : '') : ' · ' + tr('ws.insp.tag_gone'))}>{r.name}</td>
            <td className="m">{r.act ? dayOf(app, r.act.start) : dash}</td><td className="m">{r.act ? dayOf(app, r.act.finish) : dash}</td>
            <td className={'m' + (r.dFinish > 0 ? ' bad' : '')}>{r.act ? r.dFinish + 'd' : dash}</td></tr>
        ))}</tbody></table>
      <button type="button" className="dk-btn sm mt" disabled={!f05} data-testid="insp-tags-open" onClick={() => app.wsOpen('F05', { tab: 'versions' })}>{tr('ws.dk.tags_save')}</button>
      {rows.length ? null : <div className="dk-live dk-intro" data-testid="insp-tags-empty">{tr(tags ? 'ws.insp.tags_none' : 'ws.insp.tags_unsaved')}</div>}
    </>
  );
}

export function DockExpect({ app, id }: any) {
  const api = app.wsApi(), ext = api.ext('U04'), exp = I.expectOf(ext, id), ro = api.role() === 'viewer', [err, setErr] = useState(''), uid = useId();
  const rows = I.expectRows(exp, cpmFacts(app.project.activities.find((a?: any) => a.id === id), app.baseline, app.startUTC()));
  // The mock shows the dates as 16-Jul-24: the field takes ISO or that form (parseDateLoose) and the project keeps ISO.
  const shown = (iso?: any) => (I.utcOf(iso) == null ? '' : dayOf(app, I.utcOf(iso)));
  const commit = (field?: any, el?: any, old?: any) => {
    const r = I.setExpect(ext, id, field, field === 'note' ? el.value : parseDateLoose(el.value) || el.value);
    if (!r.ok) { setErr(tr('ws.insp.err_' + r.error)); el.value = old; return; }
    setErr('');
    if (!r.same) api.setExt('U04', r.ext, 'Expectation on ' + id);
    else if (field !== 'note') el.value = shown(parseDateLoose(el.value) || '');
  };
  const set = rows.filter((r?: any) => r.want), row = set.find((r?: any) => r.days) || set[0] || rows[0];
  const kind = !set.length ? 'none' : row.days === 0 ? 'ok' : row.days == null ? 'none' : row.days > 0 ? 'late' : 'early';
  return (
    <>
      {rows.map((r?: any) => <Field key={r.k} id={uid + r.k} label={tr('ws.insp.exp_' + r.k)}><input id={uid + r.k} type="text" key={id + r.k + r.want} defaultValue={shown(r.want)} placeholder={tr('ws.dk.f_iso')} disabled={ro} data-testid={'insp-exp-' + r.k} onBlur={(e?: any) => commit(r.k, e.target, shown(r.want))} onKeyDown={(e?: any) => { if (e.key === 'Enter') e.currentTarget.blur(); }} /></Field>)}
      <Field id={uid + 'n'} label={tr('ws.insp.exp_memo')}><input id={uid + 'n'} type="text" key={id + (exp.note || '')} defaultValue={exp.note || ''} placeholder={tr('ws.dk.exp_ph')} maxLength={I.MAX_NAME} disabled={ro} data-testid="insp-exp-note" onBlur={(e?: any) => commit('note', e.target, exp.note || '')} onKeyDown={(e?: any) => { if (e.key === 'Enter') e.currentTarget.blur(); }} /></Field>
      <div className="dk-row8" data-testid={'insp-exp-var-' + row.k}><span className={'dk-tag' + (kind === 'ok' ? ' ok' : '')}>{kind === 'ok' ? tr('ws.insp.exp_met') : kind === 'none' ? tr('ws.dk.exp_none') : tr(kind === 'late' ? 'ws.insp.exp_late' : 'ws.insp.exp_early', { n: Math.abs(row.days as number) })}</span> <span className="dk-muted">{row.have != null ? tr('ws.insp.exp_sched', { d: dayOf(app, row.have) }) : ''}</span></div>
      <div className="dk-row8 mu">{tr('ws.dk.exp_foot')}</div>
      {err ? <em role="alert" className="err" data-testid="insp-exp-err">{err}</em> : null}
    </>
  );
}

// Loading: one chip per assigned resource, its usage against the limit drawn at the mock's geometry (bars of the plan on screen, the days of this activity solid).
export function DockLoading({ app, id }: any) {
  const a = app.project.activities.find((x?: any) => x.id === id), dd = app.displayData();
  const rids = Object.keys((a && a.req) || {}), [sel, setSel] = useState<any>(null), rid = rids.includes(sel) ? sel : rids[0];
  if (!a || !dd) return <div className="dk-empty">{tr('ws.insp.gone')}</div>;
  if (!rid) return <div className="dk-empty s" data-testid="insp-loading">{tr('ws.insp.no_resources')}</div>;
  const row = H.resourceLoad(app.project, dd.usage, dd.makespan, app.startUTC && app.startUTC()).find((r?: any) => r.id === rid);
  if (!row) return <div className="dk-empty s" data-testid="insp-loading">{tr('ws.insp.no_resources')}</div>;
  const s0 = dd.S[id], f0 = dd.F[id], u = row.series, L = u.length, w = 280, h = 130;
  const mx = Math.max(row.cap + 1, ...u), bw = (w - 8) / L, capY = h - row.cap / mx * h + 4;
  return (
    <>
      <div className="dk-chips" data-testid="insp-loading">{rids.map((r?: any) => { const x = (app.project.resources || []).find((q?: any) => q.id === r), pick = () => setSel(r); return <span key={r} className={'dk-chip' + (r === rid ? ' on' : '')} role="button" tabIndex={0} data-testid={'insp-load-' + r} onClick={pick} onKeyDown={(e?: any) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } }}>{x ? x.name : r}</span>; })}</div>
      <h4 className="dk-h4">{tr('ws.dk.load_title', { name: row.name, cap: row.cap })}</h4>
      <svg className="dk-hsvg" width={w} height={h + 16} viewBox={`0 0 ${w} ${h + 16}`} data-testid="insp-hist" role="img" aria-label={tr('ws.insp.hist_aria', { cap: row.cap })}>
        {u.map((v?: any, d?: any) => { const bh = v / mx * h; return <rect key={d} x={4 + d * bw} y={h - bh + 4} width={Math.max(bw - 0.4, 0.6)} height={bh} fill={v > row.cap ? '#c4472a' : row.color} opacity={d >= s0 && d < f0 ? undefined : '.55'} />; })}
        <line x1="4" x2={w - 4} y1={capY} y2={capY} stroke="var(--ink)" strokeDasharray="4 3" />
        <text x="4" y={h + 14} fill="var(--dim)">{app.fmtDate(0)}</text><text x={w - 4} y={h + 14} textAnchor="end" fill="var(--dim)">{app.fmtDate(L)}</text>
        <title>{tr('ws.insp.limit', { cap: row.cap })}</title>
      </svg>
      <div className="dk-row8 mu" data-testid="insp-load-note">{tr('ws.dk.load_note', { peak: row.peak, cap: row.cap, over: row.over })}</div>
    </>
  );
}
