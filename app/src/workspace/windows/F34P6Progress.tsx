import React, { useState, useMemo } from 'react';
import { addStrings } from '../../i18n/index.js';
import w2a from '../../i18n/ws/p6Wave2a.json' with { type: 'json' };
import {
  previewUpdateProgress,
  applyUpdateProgress,
  previewApplyActuals,
  applyActuals,
  recalculateAssignmentCosts,
} from '../../analysis/progress/p6Progress.ts';
import './p6Wave2a.css';

addStrings(w2a);

export interface F34P6ProgressApi {
  t: (k: string, v?: Record<string, unknown>) => string;
  project: () => { dataDate?: number; [k: string]: unknown };
  role: () => string;
  selection?: () => string[];
  open?: (id: string) => void;
  commit: (proj: unknown, label: string) => void;
  app?: {
    state?: { gantt?: Record<string, boolean> };
    setState?: (patch: { gantt: Record<string, boolean> }) => void;
  };
}

export interface F34P6ProgressProps {
  api: F34P6ProgressApi;
}

export default function F34P6Progress({ api }: F34P6ProgressProps) {
  const t = api.t;
  const project = api.project();
  const app = api.app;
  const locked = api.role() === 'viewer';
  const curDd = Number(project.dataDate || 0);
  const [targetDd, setTargetDd] = useState<number>(curDd + 5);
  const [scopeMode, setScopeMode] = useState<string>('all');
  const [honourExp, setHonourExp] = useState<boolean>(true);
  const [activeOnly, setActiveOnly] = useState<boolean>(true);
  const [syncOvertime, setSyncOvertime] = useState<boolean>(true);
  const [msg, setMsg] = useState<string>('');

  const sel = api.selection ? api.selection() : [];
  const scopeIds = scopeMode === 'selected' && sel.length ? sel : null;
  const updPrev = useMemo(
    () => previewUpdateProgress(project as never, { newDataDate: targetDd, scopeIds, honourExpectedFinish: honourExp }),
    [project, targetDd, scopeIds, honourExp],
  );
  const actPrev = useMemo(() => previewApplyActuals(project as never, { newDataDate: targetDd }), [project, targetDd]);

  const ganttCfg = (app && app.state && app.state.gantt) || {};
  const spotlightOn = !!ganttCfg.progressSpotlight;
  const progressLineOn = !!ganttCfg.progressLine;

  const toggleGantt = (key: 'progressSpotlight' | 'progressLine') => {
    if (!app || !app.setState) return;
    const next = !((app.state && app.state.gantt && app.state.gantt[key]) || false);
    app.setState({ gantt: { ...(app.state && app.state.gantt ? app.state.gantt : {}), [key]: next } });
    setMsg(`${key}: ${next ? 'ON' : 'OFF'}`);
  };

  const runUpdate = () => {
    const r = applyUpdateProgress(project as never, { newDataDate: targetDd, scopeIds, honourExpectedFinish: honourExp });
    api.commit(r.project, 'Update Progress to Data Date');
    setMsg(`${r.preview.changes.length} -> D${r.preview.targetDd}`);
  };

  const runActuals = () => {
    const r = applyActuals(project as never, { newDataDate: targetDd });
    api.commit(r.project, 'Apply Actuals');
    setMsg(`${r.preview.updated.length}/${r.preview.skipped.length}`);
  };

  const runRecalc = () => {
    const r = recalculateAssignmentCosts(project as never, { activeOnly, syncOvertime });
    api.commit(r.project, 'Recalculate Assignment Costs');
    setMsg(`${r.count}`);
  };

  return (
    <div className="p6w2" data-screen="F34" data-testid="f34-p6-progress">
      <div className="p6w2-hdr">
        <div className="p6w2-ttl">
          <span className="p6w2-code">{'F34'}</span>
          <span>{t('ws.w2a.f34_h')}</span>
        </div>
        <div className="p6w2-acts">
          <button type="button" className="btn sm" onClick={() => api.open && api.open('F218')} data-testid="f34-open-f218" title="Open Weekly Progress Update & 3-Week Field Look-Ahead (F218)">
            Weekly Progress &amp; Look-Ahead (F218)
          </button>
          <button type="button" className={'btn sm' + (spotlightOn ? ' pri' : '')} onClick={() => toggleGantt('progressSpotlight')} data-feature="PXO-26" data-testid="f34-toggle-spotlight">
            {t('ws.w2a.f34_spot', { s: spotlightOn ? 'ON' : 'OFF' })}
          </button>
          <button type="button" className={'btn sm' + (progressLineOn ? ' pri' : '')} onClick={() => toggleGantt('progressLine')} data-feature="PXO-26" data-testid="f34-toggle-progline">
            {t('ws.w2a.f34_pline', { s: progressLineOn ? 'ON' : 'OFF' })}
          </button>
          <button type="button" className="btn sm" disabled={locked} onClick={runRecalc} data-feature="PXO-39" data-testid="f34-recalc-costs">{t('ws.w2a.f34_recalc')}</button>
          <button type="button" className="btn sm" disabled={locked} onClick={runActuals} data-feature="PXO-25" data-testid="f34-apply-actuals">{t('ws.w2a.f34_actuals', { n: actPrev.updated.length })}</button>
          <button type="button" className="btn sm pri" disabled={locked} onClick={runUpdate} data-feature="PXO-24" data-testid="f34-update-progress">{t('ws.w2a.f34_upd', { n: updPrev.changes.length })}</button>
        </div>
      </div>

      {msg ? <div className="p6w2-note" role="status" data-testid="f34-p6-msg">{msg}</div> : null}

      <div className="p6w2-grid2">
        <section className="p6w2-card" data-feature="PXO-24">
          <div className="p6w2-ctitle"><span>{t('ws.w2a.f34_auto_h')}</span><span className="p6w2-pill">{t('ws.w2a.f34_touched', { n: updPrev.changes.length })}</span></div>
          <div className="p6w2-frow">
            <label htmlFor="f34-target-dd">{t('ws.w2a.f34_new_dd')}</label>
            <input id="f34-target-dd" type="number" value={targetDd} onChange={(e) => setTargetDd(Number(e.target.value) || 0)} data-testid="f34-target-dd" />
          </div>
          <div className="p6w2-frow">
            <label htmlFor="f34-scope">{t('ws.w2a.f34_scope')}</label>
            <select id="f34-scope" value={scopeMode} onChange={(e) => setScopeMode(e.target.value)}>
              <option value="all">{t('ws.w2a.f34_all')}</option>
              <option value="selected">{t('ws.w2a.f34_sel', { n: sel.length })}</option>
            </select>
          </div>
          <div className="p6w2-frow">
            <label><input type="checkbox" checked={honourExp} onChange={(e) => setHonourExp(e.target.checked)} /> {t('ws.w2a.f34_exp')}</label>
          </div>
        </section>

        <section className="p6w2-card" data-feature="PXO-25">
          <div className="p6w2-ctitle"><span>{t('ws.w2a.f34_act_h')}</span><span className="p6w2-pill ok">{t('ws.w2a.f34_flag_skip', { u: actPrev.updated.length, s: actPrev.skipped.length })}</span></div>
          <div className="p6w2-frow">
            <label><input type="checkbox" checked={activeOnly} onChange={(e) => setActiveOnly(e.target.checked)} /> {t('ws.w2a.f34_active_only')}</label>
          </div>
          <div className="p6w2-frow">
            <label><input type="checkbox" checked={syncOvertime} onChange={(e) => setSyncOvertime(e.target.checked)} /> {t('ws.w2a.f34_sync_ot')}</label>
          </div>
        </section>
      </div>

      <section className="p6w2-card" data-feature="PXO-24">
        <div className="p6w2-ctitle"><span>{t('ws.w2a.f34_prev_h')}</span><span className="p6w2-mono">{`D${curDd} -> D${targetDd}`}</span></div>
        <table className="p6w2-tbl">
          <thead><tr><th>{t('ws.w2a.f210_col_id')}</th><th>{t('ws.w2a.f209_col_act')}</th><th>{t('ws.w2a.f210_col_status')}</th><th className="p6w2-num">{t('ws.w2a.f34_col_oldr')}</th><th className="p6w2-num">{t('ws.w2a.f34_col_newr')}</th><th className="p6w2-num">{t('ws.w2a.f34_col_pct')}</th></tr></thead>
          <tbody>
            {updPrev.changes.length === 0 ? (
              <tr><td colSpan={6}>{t('ws.w2a.f34_none', { d: targetDd })}</td></tr>
            ) : updPrev.changes.slice(0, 12).map((c) => (
              <tr key={c.id}>
                <td className="p6w2-mono">{c.id}</td>
                <td>{c.name}</td>
                <td><span className={'p6w2-pill ' + (c.newStatus === 'Complete' ? 'ok' : 'warn')}>{c.newStatus}</span></td>
                <td className="p6w2-num p6w2-mono">{`${c.oldRem}d`}</td>
                <td className="p6w2-num p6w2-mono"><b>{`${c.newRem}d`}</b></td>
                <td className="p6w2-num p6w2-mono">{`${c.newPct}%`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
