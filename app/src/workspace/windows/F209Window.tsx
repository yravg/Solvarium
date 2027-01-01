import React, { useState, useMemo } from 'react';
import { addStrings, useLocale } from '../../i18n/index.js';
import w2a from '../../i18n/ws/p6Wave2a.json' with { type: 'json' };
import {
  BASELINE_SLOTS,
  BASELINE_TYPES,
  readBaselines,
  addBaselineCopy,
  convertProjectToBaseline,
  restoreBaselineToProject,
  deleteBaseline,
  assignBaselineSlot,
  setEvmBaselineSlot,
  previewUpdateBaseline,
  commitUpdateBaseline,
  computeBaselineEvm,
} from '../../analysis/baselines/baselines.ts';
import { useAppRev } from './c08kit.tsx';
import { exportMultiBaseline } from '../../io/slvMultiBaseline.ts';
import { downloadFile } from '../../util/download.ts';
import F209ComparePanelRaw from './F209ComparePanel.tsx';
const F209ComparePanel = F209ComparePanelRaw as any;
import './p6Wave2a.css';
import type { WinApi, WinWindowProps } from './winApi.ts';

addStrings(w2a);

const SLOT_LABELS = {
  project: 'Project Baseline',
  primary: 'Primary User Baseline (BL1)',
  secondary: 'Secondary User Baseline (BL2)',
  tertiary: 'Tertiary User Baseline (BL3)',
};

import { moneyText } from '../../util/money.ts';

export default function F209Window({ api, props }: WinWindowProps) {
  useLocale();
  useAppRev(api);
  const t = api.t;
  const project = api.project();
  // MONEY-01: the one on-screen money notation (util/money.ts) - this screen labels every amount with the project's currency code.
  const fmtMoney = (n: any) => moneyText(n, (project && (project as any).currency) || '');
  const locked = api.role() === 'viewer';
  const blState = readBaselines(project);
  const [tab, setTab] = useState((props && props.tab) || 'maintain');
  const [selectedId, setSelectedId] = useState(() => (blState.list[0] && blState.list[0].id) || '');
  const [newName, setNewName] = useState('');
  const [newType, setNewType] = useState(BASELINE_TYPES[0]);
  const [updOpts, setUpdOpts] = useState({ addNew: true, deleteRemoved: false, updateDates: true, updateAssignments: true });
  const [diffRows, setDiffRows] = useState<any>(null);
  const [banner, setBanner] = useState('');
  const [confirmAct, setConfirmAct] = useState<any>(null);

  const activeSel = blState.list.some((x: any) => x.id === selectedId) ? selectedId : ((blState.list[0] && blState.list[0].id) || '');
  const evm = useMemo(() => computeBaselineEvm(project, blState.evmSlot), [project, blState.evmSlot]);

  const saveProject = (nextProj: any, label?: any, msg?: any) => {
    const res = api.commit(nextProj, label);
    if (res && res.ok === false) { setBanner(res.error || label); return; }
    setBanner(msg || label);
  };

  const onAddCopy = () => {
    const r = addBaselineCopy(project, { name: newName.trim() || undefined, type: newType });
    setNewName('');
    setSelectedId(r.baseline.id);
    setConfirmAct(null);
    let nextProj = r.project;
    let msg = `${r.baseline.id}: ${r.baseline.name}`;
    if (!blState.slots.project) {
      const assigned = assignBaselineSlot(nextProj, 'project', r.baseline.id);
      if (assigned && assigned.ok) {
        nextProj = assigned.project;
        msg = t('ws.ph.fric_f209_assigned', { id: r.baseline.id, name: r.baseline.name });
      }
    }
    saveProject(nextProj, 'Add Baseline Copy', msg);
  };

  const onConvert = () => {
    const r = convertProjectToBaseline(project, project, { name: newName.trim() || `${project!.name || 'Project'} Converted`, type: newType });
    setNewName('');
    setSelectedId(r.baseline.id);
    setConfirmAct(null);
    saveProject(r.project, 'Convert Project to Baseline', r.baseline.id);
  };

  const onRestore = () => {
    if (!activeSel) return;
    setConfirmAct({ kind: 'restore', id: activeSel });
  };

  const onDelete = () => {
    if (!activeSel) return;
    setConfirmAct({ kind: 'delete', id: activeSel });
  };

  const onConfirmExecute = () => {
    if (!confirmAct) return;
    const { kind, id } = confirmAct;
    setConfirmAct(null);
    if (kind === 'restore') {
      const r = restoreBaselineToProject(project, id);
      if (!r.ok) { setBanner((r as any).error); return; }
      saveProject(r.project, 'Restore Baseline', t('ws.ph.fric_f209_restored', { id }));
    } else if (kind === 'delete') {
      const r = deleteBaseline(project, id);
      setDiffRows(null);
      saveProject(r.project, 'Delete Baseline', t('ws.ph.fric_f209_deleted', { id }));
    }
  };

  const onAssignSlot = (slot: any, id?: any) => {
    const r = assignBaselineSlot(project, slot, id || null);
    if (!r.ok) { setBanner((r as any).error); return; }
    saveProject(r.project, `Assign ${(SLOT_LABELS as any)[slot]}`, `${(SLOT_LABELS as any)[slot]}: ${id || '—'}`);
  };

  const onEvmSlot = (slot: any) => {
    const r = setEvmBaselineSlot(project, slot);
    if (!r.ok) return;
    saveProject(r.project, 'Switch EVM Baseline', (SLOT_LABELS as any)[slot]);
  };

  const onExportMultiBaseline = (fmt: any) => {
    const res = exportMultiBaseline(project, fmt);
    if (!res.ok) { setBanner(res.error || 'Multi-baseline export failed'); return; }
    downloadFile(res.name, res.bytes, res.mime);
    setBanner(`Exported ${res.name} (${res.baselineCount} baseline(s))`);
  };

  const onPreviewUpdate = () => {
    if (!activeSel) return;
    const prev = previewUpdateBaseline(project, activeSel, updOpts);
    if (!prev.ok) { setBanner((prev as any).error); return; }
    setDiffRows(prev.rows);
    setTab('update');
    setBanner(`${activeSel}: ${(prev as any)!.counts.selected}/${prev.rows.length}`);
  };

  const onToggleDiffRow = (idx: any) => {
    setDiffRows((rows: any) => (rows || []).map((r: any, i?: any) => (i === idx ? { ...r, selected: !r.selected } : r)));
  };

  const onCommitUpdate = () => {
    if (!activeSel || !diffRows) return;
    const r = commitUpdateBaseline(project, activeSel, diffRows);
    if (!r.ok) { setBanner((r as any).error); return; }
    setDiffRows(null);
    setTab('maintain');
    saveProject(r.project, 'Update Baseline', `${activeSel} (${r.applied})`);
  };

  const spiTxt = `SPI: ${evm.spi != null && Number.isFinite(evm.spi) ? evm.spi.toFixed(2) : '—'}`;
  const cpiTxt = `CPI: ${evm.cpi != null && Number.isFinite(evm.cpi) ? evm.cpi.toFixed(2) : '—'}`;
  const fvarTxt = `${evm.finishVarDays}d`;
  const startIso = (api.app && api.app.state && api.app.state.startDate) || project!.startDate || '2026-06-15';

  return (
    <div className="p6w2" data-screen="F209" data-testid="f209">
      <div className="p6w2-hdr">
        <div className="p6w2-ttl">
          <span className="p6w2-code">{'F209'}</span>
          <span>{t('ws.w2a.f209_title', { name: project!.name || '' })}</span>
          <span className="p6w2-pill">{t('ws.w2a.f209_stored', { n: blState.list.length })}</span>
        </div>
        <div className="p6w2-acts">
          <button type="button" className="btn sm pri" disabled={locked} onClick={onAddCopy} data-feature="PXO-41" data-testid="f209-add">{t('ws.w2a.f209_add')}</button>
          <button type="button" className="btn sm" disabled={locked} onClick={onConvert} data-feature="PXO-41" data-testid="f209-convert">{t('ws.w2a.f209_convert')}</button>
          <button type="button" className="btn sm" disabled={locked || !activeSel} onClick={onRestore} data-feature="PXO-41" data-testid="f209-restore">{t('ws.w2a.f209_restore')}</button>
          <button type="button" className="btn sm" disabled={locked || !activeSel} onClick={onPreviewUpdate} data-feature="PXO-43" data-testid="f209-update-btn">{t('ws.w2a.f209_update')}</button>
          <button type="button" className="btn sm" disabled={locked || !activeSel} onClick={onDelete} data-feature="PXO-41" data-testid="f209-delete">{t('ws.w2a.f209_delete')}</button>
        </div>
      </div>

      <div className="p6w2-tabs" role="tablist" aria-label={t('ws.w2a.f209_views')}>
        <button type="button" className="btn sm" role="tab" aria-selected={tab === 'maintain'} onClick={() => setTab('maintain')} data-testid="f209-tab-maintain">{t('ws.w2a.f209_tab_main')}</button>
        <button type="button" className="btn sm" role="tab" aria-selected={tab === 'compare'} onClick={() => setTab('compare')} data-testid="f209-tab-compare">Compare &amp; EVM</button>
        <button type="button" className="btn sm" role="tab" aria-selected={tab === 'update'} onClick={() => { setTab('update'); if (!diffRows && activeSel) onPreviewUpdate(); }} data-testid="f209-tab-update">{t('ws.w2a.f209_tab_diff')}</button>
      </div>

      {confirmAct ? (
        <div className="p6w2-note" role="alert" data-testid="f209-confirm">
          <span>
            {confirmAct.kind === 'delete'
              ? t('ws.ph.fric_f209_confirm_delete', { id: confirmAct.id })
              : t('ws.ph.fric_f209_confirm_restore', { id: confirmAct.id })}
          </span>
          <button type="button" className="btn sm pri" onClick={onConfirmExecute} data-testid="f209-confirm-yes">
            {confirmAct.kind === 'delete' ? t('ws.ph.fric_confirm_delete') : t('ws.ph.fric_confirm_restore')}
          </button>
          <button type="button" className="btn sm" onClick={() => setConfirmAct(null)} data-testid="f209-confirm-cancel">
            {t('ws.ph.fric_cancel')}
          </button>
        </div>
      ) : null}

      {banner ? <div className="p6w2-note" role="status" data-testid="f209-banner">{banner}</div> : null}

      {tab === 'maintain' ? (
        <>
          <div className="p6w2-grid2">
            <section className="p6w2-card" data-feature="PXO-42" data-testid="f209-assign">
              <div className="p6w2-ctitle"><span>{t('ws.w2a.f209_assign_h')}</span><span className="p6w2-pill ok">{t('ws.w2a.f209_live')}</span></div>
              {BASELINE_SLOTS.map((slot: any) => (
                <div className="p6w2-frow" key={slot}>
                  <label htmlFor={'f209-slot-' + slot}><b>{(SLOT_LABELS as any)[slot]}</b></label>
                  <select id={'f209-slot-' + slot} disabled={locked} value={(blState as any).slots[slot] || ''} onChange={(e: any) => onAssignSlot(slot, e.target.value)} data-testid={'f209-slot-' + slot}>
                    <option value="">{t('ws.w2a.f209_none')}</option>
                    {blState.list.map((b: any) => <option key={b.id} value={b.id}>{`${b.id} — ${b.name}`}</option>)}
                  </select>
                </div>
              ))}
            </section>

            <section className="p6w2-card" data-feature="PXO-45" data-testid="f209-evm">
              <div className="p6w2-ctitle">
                <span>{t('ws.w2a.f209_evm_h')}</span>
                <select aria-label={t('ws.w2a.f209_evm_aria')} value={blState.evmSlot} onChange={(e: any) => onEvmSlot(e.target.value)} data-testid="f209-evm-slot">
                  {BASELINE_SLOTS.map((slot: any) => <option key={slot} value={slot}>{(SLOT_LABELS as any)[slot]}</option>)}
                </select>
              </div>
              <div className="p6w2-grid2">
                <div className="p6w2-kpi"><span>{t('ws.w2a.f209_bcws')}</span><b>{fmtMoney(evm.bcws)}</b><small>{evm.baselineId || t('ws.w2a.f209_cur')}</small></div>
                <div className="p6w2-kpi"><span>{t('ws.w2a.f209_bcwp')}</span><b>{fmtMoney(evm.bcwp)}</b><small>{spiTxt}</small></div>
                <div className="p6w2-kpi"><span>{t('ws.w2a.f209_acwp')}</span><b>{fmtMoney(evm.acwp)}</b><small>{cpiTxt}</small></div>
                <div className="p6w2-kpi"><span>{t('ws.w2a.f209_fvar')}</span><b>{fvarTxt}</b><small>{t('ws.w2a.f209_wbs', { n: evm.byWbs.length })}</small></div>
              </div>
            </section>
          </div>

          <section className="p6w2-card" data-feature="PXO-41" data-testid="f209-register">
            <div className="p6w2-ctitle">
              <span>{t('ws.w2a.f209_reg_h')}</span>
              <div className="p6w2-acts">
                <input aria-label={t('ws.w2a.f209_name_aria')} placeholder={t('ws.w2a.f209_name_ph')} value={newName} onChange={(e: any) => setNewName(e.target.value)} data-testid="f209-name-input" />
                <select aria-label={t('ws.w2a.f209_type_aria')} value={newType} onChange={(e: any) => setNewType(e.target.value)} data-testid="f209-type-select">
                  {BASELINE_TYPES.map((tp: any) => <option key={tp} value={tp}>{tp}</option>)}
                </select>
                <button type="button" className="btn sm" onClick={() => onExportMultiBaseline('slv')} data-testid="f209-export-slv">Export .slv</button>
                <button type="button" className="btn sm" onClick={() => onExportMultiBaseline('xer')} data-testid="f209-export-xer">Export XER</button>
                <button type="button" className="btn sm" onClick={() => onExportMultiBaseline('p6xml')} data-testid="f209-export-p6xml">Export XML</button>
                <button type="button" className="btn sm" onClick={() => onExportMultiBaseline('json')} data-testid="f209-export-json">Export JSON</button>
              </div>
            </div>
            <table className="p6w2-tbl">
              <thead>
                <tr><th>{t('ws.w2a.f209_col_code')}</th><th>{t('ws.w2a.f209_col_name')}</th><th>{t('ws.w2a.f209_col_type')}</th><th>{t('ws.w2a.f209_col_slot')}</th><th className="p6w2-num">{t('ws.w2a.f209_col_tasks')}</th><th className="p6w2-num">{t('ws.w2a.f209_col_bcws')}</th></tr>
              </thead>
              <tbody>
                {blState.list.length === 0 ? (
                  <tr><td colSpan={6}>{t('ws.w2a.f209_empty')}</td></tr>
                ) : blState.list.map((bl: any) => {
                  const slotMatch = BASELINE_SLOTS.filter((s: any) => (blState as any).slots[s] === bl.id).map((s: any) => (SLOT_LABELS as any)[s]).join(', ') || '—';
                  return (
                    <tr key={bl.id} className={bl.id === activeSel ? 'hi' : ''} onClick={() => setSelectedId(bl.id)} data-testid={'f209-row-' + bl.id}>
                      <td className="p6w2-mono">{bl.id}</td>
                      <td>{bl.name}</td>
                      <td>{bl.type}</td>
                      <td><span className="p6w2-pill ok">{slotMatch}</span></td>
                      <td className="p6w2-num p6w2-mono">{bl.activityCount}</td>
                      <td className="p6w2-num p6w2-mono">{fmtMoney(bl.bcws)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        </>
      ) : tab === 'compare' ? (
        (<F209ComparePanel project={project} startIso={startIso} initialSlot={blState.slots.primary ? 'primary' : blState.evmSlot} /> as any)
      ) : (
        <section className="p6w2-card" data-feature="PXO-43" data-testid="f209-update-panel">
          <div className="p6w2-ctitle">
            <span>{t('ws.w2a.f209_diff_h', { id: activeSel || '—' })}</span>
            <div className="p6w2-acts">
              <button type="button" className="btn sm" onClick={onPreviewUpdate} disabled={!activeSel} data-testid="f209-refresh-diff">{t('ws.w2a.f209_refresh')}</button>
              <button type="button" className="btn sm pri" onClick={onCommitUpdate} disabled={locked || !diffRows || !diffRows.some((r: any) => r.selected)} data-testid="f209-commit-diff">
                {t('ws.w2a.f209_commit', { n: (diffRows || []).filter((r: any) => r.selected).length })}
              </button>
            </div>
          </div>
          <div className="p6w2-acts">
            <label><input type="checkbox" checked={updOpts.addNew} onChange={(e: any) => setUpdOpts((o: any) => ({ ...o, addNew: e.target.checked }))} /> {t('ws.w2a.f209_opt_add')}</label>
            <label><input type="checkbox" checked={updOpts.updateDates} onChange={(e: any) => setUpdOpts((o: any) => ({ ...o, updateDates: e.target.checked }))} /> {t('ws.w2a.f209_opt_dates')}</label>
            <label><input type="checkbox" checked={updOpts.updateAssignments} onChange={(e: any) => setUpdOpts((o: any) => ({ ...o, updateAssignments: e.target.checked }))} /> {t('ws.w2a.f209_opt_costs')}</label>
            <label><input type="checkbox" checked={updOpts.deleteRemoved} onChange={(e: any) => setUpdOpts((o: any) => ({ ...o, deleteRemoved: e.target.checked }))} /> {t('ws.w2a.f209_opt_del')}</label>
          </div>
          <table className="p6w2-tbl">
            <thead>
              <tr><th>{t('ws.w2a.f209_col_apply')}</th><th>{t('ws.w2a.f209_col_act')}</th><th>{t('ws.w2a.f209_col_action')}</th><th>{t('ws.w2a.f209_col_field')}</th><th>{t('ws.w2a.f209_col_before')}</th><th>{t('ws.w2a.f209_col_after')}</th></tr>
            </thead>
            <tbody>
              {!diffRows || diffRows.length === 0 ? (
                <tr><td colSpan={6}>{t('ws.w2a.f209_nodiff', { id: activeSel || '—' })}</td></tr>
              ) : diffRows.map((d: any, i?: any) => (
                <tr key={`${d.id}-${i}`}>
                  <td><input type="checkbox" checked={d.selected} onChange={() => onToggleDiffRow(i)} aria-label={d.id} /></td>
                  <td className="p6w2-mono">{d.id}</td>
                  <td><span className={'p6w2-pill ' + (d.action === 'Added' ? 'ok' : d.action === 'Deleted' ? 'bad' : 'warn')}>{d.action}</span></td>
                  <td>{d.field}</td>
                  <td className="p6w2-mono">{d.before}</td>
                  <td className="p6w2-mono"><b>{d.after}</b></td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
