import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { tr, addStrings } from '../../i18n/index.js';
import w3b from '../../i18n/ws/p6Wave3b.json' with { type: 'json' };
import { bus } from '../logic/viewBus.js';
import { selectedIds } from '../shell/adapter.js';
import {
  previewDissolveActivity,
  dissolveActivity,
  previewRenumberActivityIds,
  renumberActivityIds,
  nextAutoActivityId,
  nextAutoResourceId,
  createActivityFromWizard,
  createResourceFromWizard,
} from '../../analysis/p6edit/p6EditOps.js';
import '../windows/p6Wave3b.css';

addStrings(w3b);

export default function EditDialogs({ app }) {
  const [dlg, setDlg] = useState(() => bus.get('p6.editDialog', null));
  const [retainLag, setRetainLag] = useState(true);
  const [prefix, setPrefix] = useState('MT-');
  const [startNum, setStartNum] = useState(2000);
  const [stepNum, setStepNum] = useState(10);
  const [actSpec, setActSpec] = useState({ id: '', name: '', wbs: '', type: 'task', dur: 5, predId: '', resourceId: '', resourceUnits: 8 });
  const [resSpec, setResSpec] = useState({ id: '', name: '', type: 'labor', cap: 8, rate: 95 });
  const [err, setErr] = useState('');

  useEffect(() => bus.sub((k) => {
    if (k === 'p6.editDialog') {
      const next = bus.get('p6.editDialog', null);
      setDlg(next);
      setErr('');
      if (next && next.kind === 'newActivity' && app && app.project) {
        const acts = app.project.activities || [];
        const sel = selectedIds(app)[0] || (acts[acts.length - 1] && acts[acts.length - 1].id) || '';
        setActSpec({
          id: nextAutoActivityId(app.project),
          name: 'New Activity',
          wbs: (acts[0] && acts[0].wbs) || '1',
          type: 'task',
          dur: 5,
          predId: sel,
          resourceId: ((app.project.resources || [])[0] && app.project.resources[0].id) || '',
          resourceUnits: 8,
        });
      }
      if (next && next.kind === 'newResource' && app && app.project) {
        setResSpec({
          id: nextAutoResourceId(app.project),
          name: 'New Crew Resource',
          type: 'labor',
          cap: 8,
          rate: 95,
        });
      }
    }
  }), [app]);

  const close = () => {
    bus.set('p6.editDialog', null);
    setDlg(null);
    setErr('');
  };

  const project = app && app.project;
  const sel = app ? selectedIds(app) : [];
  const targetId = (dlg && dlg.actId) || sel[0] || (project && project.activities && project.activities[0] && project.activities[0].id) || '';

  const dissolvePlan = useMemo(
    () => (dlg && dlg.kind === 'dissolve' && project ? previewDissolveActivity(project, targetId, { retainLag }) : null),
    [dlg, project, targetId, retainLag]
  );

  const renumberPlan = useMemo(
    () => (dlg && dlg.kind === 'renumber' && project ? previewRenumberActivityIds(project, sel.length ? sel : (project.activities || []).slice(0, 6).map((a) => a.id), { prefix, start: startNum, step: stepNum }) : null),
    [dlg, project, sel, prefix, startNum, stepNum]
  );

  if (!dlg || !project) return null;

  const commitProj = (nextProj, label) => {
    const api = app.wsApi && app.wsApi();
    if (!api) return;
    const res = api.commit(nextProj, label);
    if (res && res.ok === false) {
      setErr(res.error || 'Error');
      return;
    }
    close();
  };

  return createPortal(
    <div className="p6w3-modal-back" data-testid="p6-edit-modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      {dlg.kind === 'dissolve' ? (
        <div className="p6w3-modal" role="dialog" aria-modal="true" data-testid="p6-dissolve-modal" data-feature="PXO57">
          <div className="p6w3-hdr">
            <div className="p6w3-ttl">
              <span className="p6w3-code">{tr('ws.w3b.edit_tag')}</span>
              <span>{tr('ws.w3b.dissolve_ttl', { id: targetId })}</span>
            </div>
            <button type="button" className="btn sm" onClick={close}>{tr('ws.w3b.close')}</button>
          </div>
          {err ? <div className="p6w3-banner">{err}</div> : null}
          {dissolvePlan && dissolvePlan.ok ? (
            <>
              <div className="p6w3-panel">
                <div className="p6w3-ptitle">
                  <span>{tr('ws.w3b.bridge_plan')}</span>
                  <label><input type="checkbox" checked={retainLag} onChange={(e) => setRetainLag(e.target.checked)} data-testid="p6-dissolve-retain-lag" /> {tr('ws.w3b.retain_lag')}</label>
                </div>
                <div>{tr('ws.w3b.removed_act')} <b className="p6w3-mono">{dissolvePlan.activity.id}</b> {'·'} {dissolvePlan.activity.name}</div>
                <table className="p6w3-tbl" data-testid="p6-dissolve-preview">
                  <thead><tr><th>{tr('ws.w3b.from_pred')}</th><th>{tr('ws.w3b.to_succ')}</th><th>{tr('ws.w3b.type')}</th><th>{tr('ws.w3b.lag')}</th></tr></thead>
                  <tbody>
                    {dissolvePlan.bridgedLinks.length === 0 ? (
                      <tr><td colSpan={4}>{tr('ws.w3b.no_bridge')}</td></tr>
                    ) : dissolvePlan.bridgedLinks.map((b, i) => (
                      <tr key={i}>
                        <td className="p6w3-mono">{b.from}</td>
                        <td className="p6w3-mono">{b.to}</td>
                        <td className="p6w3-mono">{b.type}</td>
                        <td className="p6w3-mono">{`${b.lag}d`}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="p6w3-acts">
                <button type="button" className="btn sm" onClick={close}>{tr('ws.w3b.cancel')}</button>
                <button type="button" className="btn sm primary" data-testid="p6-dissolve-confirm" onClick={() => { const r = dissolveActivity(project, targetId, { retainLag }); if (r.ok) commitProj(r.project, `Dissolve ${targetId}`); else setErr(r.error); }}>{tr('ws.w3b.confirm_dissolve')}</button>
              </div>
            </>
          ) : <div className="p6w3-panel">{tr('ws.w3b.sel_dissolve')}</div>}
        </div>
      ) : null}

      {dlg.kind === 'renumber' ? (
        <div className="p6w3-modal" role="dialog" aria-modal="true" data-testid="p6-renumber-modal" data-feature="PXO57">
          <div className="p6w3-hdr">
            <div className="p6w3-ttl">
              <span className="p6w3-code">{tr('ws.w3b.edit_tag')}</span>
              <span>{tr('ws.w3b.renumber_ttl')}</span>
            </div>
            <button type="button" className="btn sm" onClick={close}>{tr('ws.w3b.close')}</button>
          </div>
          {err ? <div className="p6w3-banner">{err}</div> : null}
          <div className="p6w3-acts">
            <label>{tr('ws.w3b.prefix')} <input className="p6w3-input p6w3-mono" value={prefix} onChange={(e) => setPrefix(e.target.value)} data-testid="p6-renumber-prefix" /></label>
            <label>{tr('ws.w3b.start')} <input type="number" className="p6w3-input p6w3-mono" value={startNum} onChange={(e) => setStartNum(Number(e.target.value) || 0)} data-testid="p6-renumber-start" /></label>
            <label>{tr('ws.w3b.step')} <input type="number" className="p6w3-input p6w3-mono" value={stepNum} onChange={(e) => setStepNum(Math.max(1, Number(e.target.value) || 1))} data-testid="p6-renumber-step" /></label>
          </div>
          <div className="p6w3-panel">
            {renumberPlan && !renumberPlan.ok ? (
              <div className="p6w3-pill bad">{renumberPlan.error}</div>
            ) : (
              <table className="p6w3-tbl" data-testid="p6-renumber-preview">
                <thead><tr><th>{tr('ws.w3b.cur_id')}</th><th>{tr('ws.w3b.new_id')}</th></tr></thead>
                <tbody>
                  {(renumberPlan ? renumberPlan.mapping : []).slice(0, 12).map((m) => (
                    <tr key={m.oldId}><td className="p6w3-mono">{m.oldId}</td><td className="p6w3-mono"><b>{m.newId}</b></td></tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          <div className="p6w3-acts">
            <button type="button" className="btn sm" onClick={close}>{tr('ws.w3b.cancel')}</button>
            <button type="button" className="btn sm primary" disabled={!renumberPlan || !renumberPlan.ok} data-testid="p6-renumber-confirm" onClick={() => { const ids = sel.length ? sel : (project.activities || []).slice(0, 6).map((a) => a.id); const r = renumberActivityIds(project, ids, { prefix, start: startNum, step: stepNum }); if (r.ok) commitProj(r.project, `Renumber ${r.mapping.length} Activity IDs`); else setErr(r.error); }}>{tr('ws.w3b.apply_renumber')}</button>
          </div>
        </div>
      ) : null}

      {dlg.kind === 'newActivity' ? (
        <div className="p6w3-modal" role="dialog" aria-modal="true" data-testid="p6-act-wizard" data-feature="PXO58">
          <div className="p6w3-hdr">
            <div className="p6w3-ttl">
              <span className="p6w3-code">{tr('ws.w3b.wiz_tag')}</span>
              <span>{tr('ws.w3b.wiz_act_ttl')}</span>
            </div>
            <button type="button" className="btn sm" onClick={close}>{tr('ws.w3b.close')}</button>
          </div>
          {err ? <div className="p6w3-banner">{err}</div> : null}
          <div className="p6w3-panel">
            <label>{tr('ws.w3b.wiz_act_id')} <input className="p6w3-input p6w3-mono" value={actSpec.id} onChange={(e) => setActSpec({ ...actSpec, id: e.target.value })} data-testid="p6-wiz-act-id" /></label>
            <label>{tr('ws.w3b.wiz_act_name')} <input className="p6w3-input" value={actSpec.name} onChange={(e) => setActSpec({ ...actSpec, name: e.target.value })} data-testid="p6-wiz-act-name" /></label>
            <div className="p6w3-acts">
              <label>{tr('ws.w3b.wbs')} <input className="p6w3-input p6w3-mono" value={actSpec.wbs} onChange={(e) => setActSpec({ ...actSpec, wbs: e.target.value })} /></label>
              <label>{tr('ws.w3b.type')} <select className="p6w3-select" value={actSpec.type} onChange={(e) => setActSpec({ ...actSpec, type: e.target.value })}><option value="task">{tr('ws.w3b.t_task')}</option><option value="resource">{tr('ws.w3b.t_res')}</option><option value="milestone">{tr('ws.w3b.t_mile')}</option><option value="loe">{tr('ws.w3b.t_loe')}</option></select></label>
              <label>{tr('ws.w3b.dur_d')} <input type="number" className="p6w3-input p6w3-mono" value={actSpec.dur} onChange={(e) => setActSpec({ ...actSpec, dur: Number(e.target.value) || 0 })} /></label>
            </div>
            <div className="p6w3-acts">
              <label>{tr('ws.w3b.pred_fs')} <select className="p6w3-select" value={actSpec.predId} onChange={(e) => setActSpec({ ...actSpec, predId: e.target.value })}><option value="">{tr('ws.w3b.none')}</option>{(project.activities || []).slice(0, 50).map((a) => <option key={a.id} value={a.id}>{`${a.id} — ${a.name}`}</option>)}</select></label>
              <label>{tr('ws.w3b.resource')} <select className="p6w3-select" value={actSpec.resourceId} onChange={(e) => setActSpec({ ...actSpec, resourceId: e.target.value })}><option value="">{tr('ws.w3b.none')}</option>{(project.resources || []).map((r) => <option key={r.id} value={r.id}>{`${r.id} — ${r.name}`}</option>)}</select></label>
            </div>
          </div>
          <div className="p6w3-acts">
            <button type="button" className="btn sm" onClick={close}>{tr('ws.w3b.cancel')}</button>
            <button type="button" className="btn sm primary" data-testid="p6-wiz-act-create" onClick={() => { const r = createActivityFromWizard(project, actSpec); if (r.ok) commitProj(r.project, `New Activity ${r.activity.id}`); else setErr(r.error); }}>{tr('ws.w3b.create_act')}</button>
          </div>
        </div>
      ) : null}

      {dlg.kind === 'newResource' ? (
        <div className="p6w3-modal" role="dialog" aria-modal="true" data-testid="p6-res-wizard" data-feature="PXO58">
          <div className="p6w3-hdr">
            <div className="p6w3-ttl">
              <span className="p6w3-code">{tr('ws.w3b.wiz_tag')}</span>
              <span>{tr('ws.w3b.wiz_res_ttl')}</span>
            </div>
            <button type="button" className="btn sm" onClick={close}>{tr('ws.w3b.close')}</button>
          </div>
          {err ? <div className="p6w3-banner">{err}</div> : null}
          <div className="p6w3-panel">
            <label>{tr('ws.w3b.wiz_res_id')} <input className="p6w3-input p6w3-mono" value={resSpec.id} onChange={(e) => setResSpec({ ...resSpec, id: e.target.value })} data-testid="p6-wiz-res-id" /></label>
            <label>{tr('ws.w3b.wiz_res_name')} <input className="p6w3-input" value={resSpec.name} onChange={(e) => setResSpec({ ...resSpec, name: e.target.value })} data-testid="p6-wiz-res-name" /></label>
            <div className="p6w3-acts">
              <label>{tr('ws.w3b.type')} <select className="p6w3-select" value={resSpec.type} onChange={(e) => setResSpec({ ...resSpec, type: e.target.value })}><option value="labor">{tr('ws.w3b.r_labor')}</option><option value="nonlabor">{tr('ws.w3b.r_nonlabor')}</option><option value="material">{tr('ws.w3b.r_material')}</option></select></label>
              <label>{tr('ws.w3b.max_units')} <input type="number" className="p6w3-input p6w3-mono" value={resSpec.cap} onChange={(e) => setResSpec({ ...resSpec, cap: Number(e.target.value) || 8 })} /></label>
              <label>{tr('ws.w3b.std_rate')} <input type="number" className="p6w3-input p6w3-mono" value={resSpec.rate} onChange={(e) => setResSpec({ ...resSpec, rate: Number(e.target.value) || 0 })} /></label>
            </div>
          </div>
          <div className="p6w3-acts">
            <button type="button" className="btn sm" onClick={close}>{tr('ws.w3b.cancel')}</button>
            <button type="button" className="btn sm primary" data-testid="p6-wiz-res-create" onClick={() => { const r = createResourceFromWizard(project, resSpec); if (r.ok) commitProj(r.project, `New Resource ${r.resource.id}`); else setErr(r.error); }}>{tr('ws.w3b.create_res')}</button>
          </div>
        </div>
      ) : null}
    </div>,
    document.body
  );
}
