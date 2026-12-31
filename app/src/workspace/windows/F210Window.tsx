import React, { useState, useMemo } from 'react';
import { addStrings } from '../../i18n/index.js';
import w2a from '../../i18n/ws/p6Wave2a.json' with { type: 'json' };
import {
  readCurveDictionary,
  prorateCurve21,
  upsertCustomCurve,
  deleteCustomCurve,
} from '../logic/curves.ts';
import {
  readFinancialPeriods,
  addFinancialPeriod,
  deleteFinancialPeriod,
  storePeriodPerformance,
  topDownEstimate,
} from '../../analysis/progress/financialPeriods.ts';
import { useAppRev } from './c08kit.tsx';
import './p6Wave2a.css';
import type { WinApi, WinWindowProps } from './winApi.ts';

addStrings(w2a);

import { moneyText } from '../../util/money.ts';

export default function F210Window({ api, props }: WinWindowProps) {
  useAppRev(api);
  const t = api.t;
  const project = api.project();
  // MONEY-01: the one on-screen money notation (util/money.ts) - this screen labels every amount with the project's currency code.
  const fmtMoney = (n: any) => moneyText(n, (project && (project as any).currency) || '');
  const locked = api.role() === 'viewer';
  const curves = readCurveDictionary(project);
  const fin = readFinancialPeriods(project);

  const [tab, setTab] = useState((props && props.tab) || 'curves');
  const [selCode, setSelCode] = useState(() => (curves[0] && curves[0].code) || 'LINEAR');
  const activeCurve = curves.find((c: any) => c.code === selCode) || curves[0];
  const [editCode, setEditCode] = useState('CUSTOM1');
  const [editName, setEditName] = useState('Custom Night Crew');
  const [editPts, setEditPts] = useState(() => (activeCurve ? activeCurve.points.slice() : Array(21).fill(4.76)));
  const [newPer, setNewPer] = useState({ name: '2027-01 Jan', start: '2027-01-01', end: '2027-01-31' });
  const [tdUnits, setTdUnits] = useState('4000');
  const [tdWbs, setTdWbs] = useState('');
  const [banner, setBanner] = useState('');

  const ptsSum = useMemo(() => +editPts.reduce((s: any, v?: any) => s + (Number(v) || 0), 0).toFixed(2), [editPts]);
  const tdPreview = useMemo(() => topDownEstimate(project, { wbs: tdWbs.trim(), totalUnits: Number(tdUnits) || 0 }), [project, tdWbs, tdUnits]);

  const commitProj = (nextProj: any, label?: any, msg?: any) => {
    const r = api.commit(nextProj, label);
    if (r && r.ok === false) { setBanner(r.error || label); return; }
    setBanner(msg || label);
  };

  const onSelectCurve = (code: any) => {
    setSelCode(code);
    const c = curves.find((x: any) => x.code === code);
    if (c) {
      setEditCode(c.builtin ? c.code + '_COPY' : c.code);
      setEditName(c.builtin ? c.name + ' Copy' : c.name);
      setEditPts(c.points.slice());
    }
  };

  const onProrate = () => {
    setEditPts((pts: any) => prorateCurve21(pts));
    setBanner('100.0%');
  };

  const onSaveCurve = () => {
    const r = upsertCustomCurve(project, { code: editCode, name: editName, points: editPts });
    if (!r.ok) { setBanner((r as any).error); return; }
    setSelCode((r as any)!.curve.code);
    setEditPts((r as any)!.curve.points.slice());
    commitProj(r.project, 'Save Resource Curve', (r as any)!.curve.code);
  };

  const onDeleteCurve = (code: any) => {
    const r = deleteCustomCurve(project, code);
    setSelCode('LINEAR');
    commitProj(r.project, 'Delete Resource Curve', code);
  };

  const onAddPeriod = () => {
    const r = addFinancialPeriod(project, newPer);
    commitProj(r.project, 'Add Financial Period', r.period.name);
  };

  const onStorePeriod = (id: any) => {
    const r = storePeriodPerformance(project, id);
    if (!r.ok) { setBanner(r.error); return; }
    commitProj(r.project, 'Store Period Performance', `${id}: ${r.taskfinCount}/${r.trsrcfinCount} (${r.totalUnits}h)`);
  };

  const onDeletePeriod = (id: any) => {
    const r = deleteFinancialPeriod(project, id);
    commitProj(r.project, 'Delete Financial Period', id);
  };

  const onApplyTopDown = () => {
    if (!tdPreview.ok) return;
    const map = new Map(tdPreview.rows.map((r: any) => [r.id, r.units]));
    const activities = (project!.activities || []).map((a: any) => (map.has(a.id) ? { ...a, budgetedUnits: map.get(a.id) } : a));
    commitProj({ ...project, activities }, 'Apply Top-Down Estimation', `${tdPreview.totalUnits}h (${tdPreview.rows.length})`);
  };

  return (
    <div className="p6w2" data-screen="F210" data-testid="f210">
      <div className="p6w2-hdr">
        <div className="p6w2-ttl">
          <span className="p6w2-code">{'F210'}</span>
          <span>{t('ws.w2a.f210_title')}</span>
          <span className={'p6w2-pill ' + (Math.abs(ptsSum - 100) < 0.05 ? 'ok' : 'warn')}>{t('ws.w2a.f210_sum', { n: ptsSum.toFixed(1) })}</span>
        </div>
        <div className="p6w2-acts">
          <button type="button" className="btn sm" onClick={onProrate} data-feature="PXO-32" data-testid="f210-prorate">{t('ws.w2a.f210_prorate')}</button>
          <button type="button" className="btn sm pri" disabled={locked} onClick={onSaveCurve} data-feature="PXO-32" data-testid="f210-save-curve">{t('ws.w2a.f210_save')}</button>
          <button type="button" className="btn sm" onClick={() => setTab('periods')} data-feature="PXO-30" data-testid="f210-goto-periods">{t('ws.w2a.f210_go_per')}</button>
          <button type="button" className="btn sm" onClick={() => setTab('topdown')} data-feature="PXO-40" data-testid="f210-goto-topdown">{t('ws.w2a.f210_go_td')}</button>
        </div>
      </div>

      <div className="p6w2-tabs" role="tablist" aria-label={t('ws.w2a.f210_views')}>
        <button type="button" className="btn sm" role="tab" aria-selected={tab === 'curves'} onClick={() => setTab('curves')} data-testid="f210-tab-curves">{t('ws.w2a.f210_tab_c')}</button>
        <button type="button" className="btn sm" role="tab" aria-selected={tab === 'periods'} onClick={() => setTab('periods')} data-testid="f210-tab-periods">{t('ws.w2a.f210_tab_p')}</button>
        <button type="button" className="btn sm" role="tab" aria-selected={tab === 'topdown'} onClick={() => setTab('topdown')} data-testid="f210-tab-topdown">{t('ws.w2a.f210_tab_t')}</button>
      </div>

      {banner ? <div className="p6w2-note" role="status" data-testid="f210-banner">{banner}</div> : null}

      {tab === 'curves' ? (
        <div className="p6w2-grid2" data-feature="PXO-32" data-testid="f210-curves-panel">
          <section className="p6w2-card">
            <div className="p6w2-ctitle"><span>{t('ws.w2a.f210_dict', { n: curves.length })}</span><span className="p6w2-mono">{'RSRCCURVDATA'}</span></div>
            <table className="p6w2-tbl">
              <thead><tr><th>{t('ws.w2a.f209_col_code')}</th><th>{t('ws.w2a.f210_col_cname')}</th><th>{t('ws.w2a.f210_col_kind')}</th><th>{t('ws.w2a.f209_col_action')}</th></tr></thead>
              <tbody>
                {curves.map((c: any) => (
                  <tr key={c.code} className={c.code === selCode ? 'hi' : ''} onClick={() => onSelectCurve(c.code)} data-testid={'f210-curve-' + c.code}>
                    <td className="p6w2-mono">{c.code}</td>
                    <td>{c.name}</td>
                    <td><span className="p6w2-pill">{c.builtin ? t('ws.w2a.f210_preset') : t('ws.w2a.f210_custom')}</span></td>
                    <td>{c.builtin ? '—' : <button type="button" className="btn sm" disabled={locked} onClick={(e: any) => { e.stopPropagation(); onDeleteCurve(c.code); }}>{t('ws.w2a.f209_delete')}</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section className="p6w2-card">
            <div className="p6w2-ctitle"><span>{t('ws.w2a.f210_ed_h')}</span><span className="p6w2-mono">{t('ws.w2a.f210_sum', { n: ptsSum.toFixed(1) })}</span></div>
            <div className="p6w2-acts">
              <input aria-label={t('ws.w2a.f210_code_aria')} value={editCode} onChange={(e: any) => setEditCode(e.target.value)} data-testid="f210-curve-code" />
              <input aria-label={t('ws.w2a.f210_cname_aria')} value={editName} onChange={(e: any) => setEditName(e.target.value)} data-testid="f210-curve-name" />
            </div>
            <div className="p6w2-bars" role="img" aria-label={t('ws.w2a.f210_bars_aria')} data-testid="f210-curve-bars">
              {editPts.map((pt: any, i?: any) => (
                <div className="p6w2-barcol" key={i}>
                  <div className="p6w2-bar" style={{ height: Math.max(4, Math.min(88, (Number(pt) || 0) * 8)) }} />
                  <span className="p6w2-mono">{i * 5}</span>
                </div>
              ))}
            </div>
            <div className="p6w2-pts">
              {editPts.map((pt: any, i?: any) => (
                <input key={i} type="number" step="0.5" min="0" aria-label={`${i * 5}%`} value={pt}
                  onChange={(e: any) => { const v = Number(e.target.value); setEditPts((prev: any) => prev.map((x: any, j?: any) => (j === i ? (Number.isFinite(v) ? v : 0) : x))); }} />
              ))}
            </div>
          </section>
        </div>
      ) : null}

      {tab === 'periods' ? (
        <section className="p6w2-card" data-feature="PXO-30" data-testid="f210-periods-panel">
          <div className="p6w2-ctitle">
            <span>{t('ws.w2a.f210_per_h', { t: fin.taskfin.length, r: fin.trsrcfin.length })}</span>
            <div className="p6w2-acts">
              <input aria-label={t('ws.w2a.f210_col_per')} value={newPer.name} onChange={(e: any) => setNewPer((p: any) => ({ ...p, name: e.target.value }))} />
              <input type="date" aria-label={t('ws.w2a.f210_col_start')} value={newPer.start} onChange={(e: any) => setNewPer((p: any) => ({ ...p, start: e.target.value }))} />
              <input type="date" aria-label={t('ws.w2a.f210_col_end')} value={newPer.end} onChange={(e: any) => setNewPer((p: any) => ({ ...p, end: e.target.value }))} />
              <button type="button" className="btn sm pri" disabled={locked} onClick={onAddPeriod} data-testid="f210-add-period">{t('ws.w2a.f210_add_per')}</button>
            </div>
          </div>
          <table className="p6w2-tbl">
            <thead><tr><th>{t('ws.w2a.f210_col_per')}</th><th>{t('ws.w2a.f210_col_start')}</th><th>{t('ws.w2a.f210_col_end')}</th><th>{t('ws.w2a.f210_col_status')}</th><th className="p6w2-num">{t('ws.w2a.f210_col_au')}</th><th className="p6w2-num">{t('ws.w2a.f210_col_ac')}</th><th>{t('ws.w2a.f210_col_acts')}</th></tr></thead>
            <tbody>
              {fin.periods.map((p: any) => (
                <tr key={p.id} data-testid={'f210-per-' + p.id}>
                  <td className="p6w2-mono">{p.name}</td>
                  <td className="p6w2-mono">{p.start}</td>
                  <td className="p6w2-mono">{p.end}</td>
                  <td><span className={'p6w2-pill ' + (p.status === 'Stored' ? 'ok' : p.status === 'Open' ? 'warn' : '')}>{p.status}</span></td>
                  <td className="p6w2-num p6w2-mono">{`${p.actUnits}h`}</td>
                  <td className="p6w2-num p6w2-mono">{fmtMoney(p.actCost)}</td>
                  <td>
                    <div className="p6w2-acts">
                      <button type="button" className="btn sm" disabled={locked} onClick={() => onStorePeriod(p.id)} data-testid={'f210-store-' + p.id}>{t('ws.w2a.f210_store')}</button>
                      <button type="button" className="btn sm" disabled={locked} onClick={() => onDeletePeriod(p.id)}>{t('ws.w2a.f209_delete')}</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}

      {tab === 'topdown' ? (
        <section className="p6w2-card" data-feature="PXO-40" data-testid="f210-topdown-panel">
          <div className="p6w2-ctitle">
            <span>{t('ws.w2a.f210_td_h')}</span>
            <div className="p6w2-acts">
              <input aria-label={t('ws.w2a.f210_td_wbs_ph')} placeholder={t('ws.w2a.f210_td_wbs_ph')} value={tdWbs} onChange={(e: any) => setTdWbs(e.target.value)} />
              <input type="number" aria-label={t('ws.w2a.f210_col_bh')} value={tdUnits} onChange={(e: any) => setTdUnits(e.target.value)} data-testid="f210-td-units" />
              <button type="button" className="btn sm pri" disabled={locked || !tdPreview.ok} onClick={onApplyTopDown} data-testid="f210-td-apply">{t('ws.w2a.f210_td_apply')}</button>
            </div>
          </div>
          <table className="p6w2-tbl">
            <thead><tr><th>{t('ws.w2a.f210_col_id')}</th><th>{t('ws.w2a.f210_col_aname')}</th><th className="p6w2-num">{t('ws.w2a.f210_col_wt')}</th><th className="p6w2-num">{t('ws.w2a.f210_col_sh')}</th><th className="p6w2-num">{t('ws.w2a.f210_col_bh')}</th></tr></thead>
            <tbody>
              {(tdPreview.rows || []).slice(0, 12).map((r: any) => (
                <tr key={r.id}>
                  <td className="p6w2-mono">{r.id}</td>
                  <td>{r.name}</td>
                  <td className="p6w2-num p6w2-mono">{r.weight}</td>
                  <td className="p6w2-num p6w2-mono">{`${r.sharePct}%`}</td>
                  <td className="p6w2-num p6w2-mono"><b>{`${r.units} h`}</b></td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}
    </div>
  );
}
