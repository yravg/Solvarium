import './nativeScheduleTheme.css';
import { selectedIds } from '../workspace/shell/adapter.js';
import Rail from './Rail.tsx';
import React from 'react';
import { useUncertainty, UncHead, UncCols, UncCells, UncBar } from './DataUncertainty.tsx';
import { tr } from '../i18n/index.js';
import { canEdit, useRole } from '../projects/role.js';
import WsEmbed from '../workspace/components/WsEmbed.jsx';
import { useBus } from '../workspace/components/useBus.js';
import { sortRows } from '../workspace/logic/rowSort.js';
import { useWsStrings } from '../workspace/strings.js';
import { currentMode } from '../workspace/logic/modes.js';
import { readPlannerOnboarding } from '../onboarding/plannerOnboarding.js';
import { getPanels } from '../workspace/logic/panels.js';
import { fmtDayISO } from '../workspace/logic/simpleProgress.js';
import { Select, Table, Th } from '../design/ui';
import CoreStatusStrip from './CoreStatusStrip.jsx';
import CalcProfileBar from './CalcProfileBar.tsx';
import InlineCellEditor from './table/InlineCellEditor.tsx';
import { applyInlineCellEdit, P6_EDITABLE_COLUMNS, PERT_EDITABLE_COLUMNS } from './table/gridKeyboard.ts';
import { useUiMode } from '../workspace/shell/useUiMode.js';
import './datatab.css';

const sent = (s = '') => s.charAt(0) + s.slice(1).toLowerCase(); // the older heads are stored in capitals, in every language
const DUR_W = 40, DATE_W = 78, CAL_W = 64, CONTRACT_W = 118, CUT_W = 46, COST_W = 56, RES_W = 58, ID_W = 40, UNC_W = 216, P6_W = 56, NOTES_W = 112;
const NAME_MIN = 200, PRED_W = 128; // T-UI-AUDIT F12: 200 px keeps the distinguishing end of a name ("... zone A" / "... zone B") in view

function p6MetaOf(act, task, startIso) {
  const dur = Number(act && act.dur != null ? act.dur : 0);
  const pctRaw = act && (act.pctComplete ?? act.percentComplete ?? act.pct);
  const pct = Number.isFinite(Number(pctRaw)) ? Math.max(0, Math.min(100, Number(pctRaw))) : (act && act.actualFinish != null ? 100 : 0);
  const rem = act && act.remDur != null && Number.isFinite(Number(act.remDur))
    ? Number(act.remDur)
    : (pct >= 100 ? 0 : Math.round(dur * (1 - pct / 100) * 10) / 10);
  const fmtActual = (val) => {
    if (val == null || val === '') return '—';
    if (typeof val === 'string') return val.slice(0, 10);
    if (Number.isFinite(Number(val)) && startIso) return fmtDayISO(startIso, Number(val));
    return String(val);
  };
  const tfRaw = task && (task.tf ?? task.totalFloat);
  const tf = Number.isFinite(Number(tfRaw)) ? `${Math.round(Number(tfRaw) * 10) / 10}d` : '—';
  return { rem, pct: `${Math.round(pct)}%`, as: fmtActual(act && act.actualStart), af: fmtActual(act && act.actualFinish), tf };
}

// The project fields and the resources stay beside the sheet, as the owner keeps them; the rail folds for full width.
function ProjectPanel({ v }) {
  return (
    <Rail id="data-left" side="left" label={sent(tr('datatab.project'))} width={330}>
      <div className="dta-form">
        <section aria-label={sent(tr('datatab.project'))}>
          <h3>{sent(tr('datatab.project'))}</h3>
          <div className="dta-fields">
            {v.dProjFields.map(f => <label key={f.key}><span>{f.label}</span><input key={f.key} className="dta-ci r" defaultValue={f.value} onBlur={f.onBlur} /></label>)}
          </div>
          {v.dNote ? <p className="m">{v.dNote}</p> : null}
        </section>
        <section aria-label={sent(tr('datatab.resources'))}>
          <h3>{sent(tr('datatab.resources'))}</h3>
          <Table label={sent(tr('datatab.resources'))} sheet>
            <colgroup><col /><col style={{ width: 64 }} /><col style={{ width: 74 }} /></colgroup>
            <thead><tr><Th>{tr('ws.data.col_name')}</Th><Th num>{tr('ws.data.col_cap')}</Th><Th num>{tr('ws.data.col_rate')}</Th></tr></thead>
            <tbody>
              {v.dRes.map(r => (
                <tr key={r.key}>
                  <td className="dta-tx" title={r.name}><i className="dta-sq" style={{ background: r.color }} />{r.name}</td>
                  <td><input key={r.capKey} className="dta-ci r" aria-label={tr('ws.data.col_cap') + ' ' + r.name} defaultValue={r.cap} onBlur={r.onCap} /></td>
                  <td><input key={r.rateKey} className="dta-ci r" aria-label={tr('ws.data.col_rate') + ' ' + r.name} defaultValue={r.rate} onBlur={r.onRate} /></td>
                </tr>
              ))}
            </tbody>
          </Table>
        </section>
      </div>
    </Rail>
  );
}

export default function DataTab({ v, ctx, app }) {
  useWsStrings(); // the column heads are ws.data.* strings
  const u = useUncertainty(ctx);
  const P = getPanels();
  React.useSyncExternalStore(P.subscribe, P.version, P.version);
  const newUi = useUiMode() === 'new';
  const [presetPick, setPresetPick] = React.useState(null);
  const [density, setDensity] = React.useState('compact');
  const [critOnly, setCritOnly] = React.useState(false);
  const [activeCell, setActiveCell] = React.useState(null);
  const [editingCell, setEditingCell] = React.useState(null);
  const cellRefs = React.useRef(new Map());
  const focusRafRef = React.useRef(0);
  const colPreset = presetPick || (newUi ? 'p6' : (readPlannerOnboarding().role === 'msp' ? 'p6' : (currentMode() === 'p6' ? 'p6' : 'pert')));
  const selected = new Set(selectedIds(app || {}).map(String));
  const isP6Cols = colPreset === 'p6';
  const editableCols = isP6Cols ? P6_EDITABLE_COLUMNS : PERT_EDITABLE_COLUMNS;
  const colCount = editableCols.length;
  const rawActs = (ctx && ctx.project && ctx.project.activities) || (app && app.project && app.project.activities) || [];
  const actById = React.useMemo(() => new Map(rawActs.map(x => [x.id, x])), [rawActs]);
  const sched = (app && typeof app.schedule === 'function' ? app.schedule() : null) || (ctx && ctx.cpm) || null;
  const tasksMap = (sched && (sched.tasks || sched.byId)) || {};
  const startIso = (app && app.state && app.state.startDate) || (ctx && ctx.startDate) || '2026-06-15';
  const [wsFilter] = useBus('filter', null), [wsSort] = useBus('sort.activities', null), wsIds = wsFilter && wsFilter.ids ? new Set(wsFilter.ids) : null;
  const isCritAct = (a) => {
    const raw = actById.get(a.id);
    const t = tasksMap[a.id];
    const tf = t && typeof t.tf === 'number' ? t.tf : (raw && typeof raw.totalFloat === 'number' ? raw.totalFloat : null);
    return !!(a.critical || (raw && raw.critical) || (typeof tf === 'number' && tf <= 0));
  };
  const shown = (a) => (!u || u.show(a.id)) && (!wsIds || wsIds.has(a.id)) && (!critOnly || isCritAct(a));
  const viewOnly = !canEdit(useRole()); // T-12-04: a viewer can look but not save
  const visibleEditableActs = v.dEditable ? sortRows(v.dActs.filter(shown), wsSort) : [];
  const rowCount = visibleEditableActs.length;
  const registerCellRef = React.useCallback((r, c, el) => {
    const key = r + ':' + c;
    if (el) cellRefs.current.set(key, el);
    else cellRefs.current.delete(key);
  }, []);
  const cancelPendingFocus = React.useCallback(() => {
    if (focusRafRef.current && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(focusRafRef.current);
      focusRafRef.current = 0;
    }
  }, []);
  React.useEffect(() => cancelPendingFocus, [cancelPendingFocus]);
  const focusCell = React.useCallback((coord, defer = false) => {
    if (!coord) return;
    cancelPendingFocus();
    setActiveCell(coord);
    setEditingCell(null);
    const focusNow = () => {
      focusRafRef.current = 0;
      const el = cellRefs.current.get(coord.row + ':' + coord.col);
      if (el) el.focus();
    };
    focusNow();
    if (defer && typeof requestAnimationFrame === 'function') {
      focusRafRef.current = requestAnimationFrame(focusNow);
    }
  }, [cancelPendingFocus]);
  const handleCommitInline = React.useCallback((actRow, field, nextValue, coord, moveNext) => {
    setEditingCell(null);
    const project = (app && app.project) || (ctx && ctx.project) || null;
    if (project && app && typeof app.wsCommit === 'function') {
      const res = applyInlineCellEdit(project, actRow.id, field, nextValue);
      if (!res.ok) {
        if (app.toastUndo) app.toastUndo(res.error || 'Invalid cell value');
      } else if (res.changed && res.project) {
        const cr = app.wsCommit(res.project, res.label || ('Edit ' + actRow.id));
        if (cr && !cr.ok && app.toastUndo) app.toastUndo(cr.error || 'Unable to recalculate');
      }
    } else {
      const synth = { target: { value: nextValue } };
      if (field === 'name' && actRow.onName) actRow.onName(synth);
      else if (field === 'dur' && actRow.onDur) actRow.onDur(synth);
      else if (field === 'preds' && actRow.onPreds) actRow.onPreds(synth);
      if (v && typeof v.onApply === 'function') v.onApply();
    }
    if (moveNext) focusCell(moveNext, true);
    else focusCell(coord, true);
  }, [app, ctx, v, focusCell]);
  const nActs = v.dEditable ? v.dActs.length : v.dActsRo.length;
  const minW = isP6Cols
    ? ID_W + NAME_MIN + DUR_W + P6_W * 3 + 4 * DATE_W + CAL_W + PRED_W + NOTES_W + v.dResHead.length * RES_W
    : ID_W + NAME_MIN + DUR_W + (u ? UNC_W : 0) + 2 * DATE_W + CAL_W + CONTRACT_W + CUT_W + COST_W + PRED_W + NOTES_W + v.dResHead.length * RES_W;
  return (
    <div className="dta" data-screen={newUi ? 'S02' : undefined}>
      <div className={'dta-bar' + (newUi ? ' cs-dta-single' : '')} data-testid="data-toolbar" data-feature={newUi ? 'CSP05' : undefined}>
        <h2>{sent(tr('datatab.activities'))}<small>{nActs}</small></h2>
        <div className="seg" role="radiogroup" aria-label={tr('ws.ph.data_col_preset_aria')} data-testid="data-col-preset">
          <button type="button" role="radio" aria-checked={isP6Cols} className={'pill' + (isP6Cols ? ' on' : '')} data-testid="data-preset-p6" title={tr('ws.ph.data_preset_p6_tip')} onClick={() => setPresetPick('p6')}>{tr('ws.ph.data_preset_p6')}</button>
          <button type="button" role="radio" aria-checked={!isP6Cols} className={'pill' + (!isP6Cols ? ' on' : '')} data-testid="data-preset-pert" title={tr('ws.ph.data_preset_pert_tip')} onClick={() => setPresetPick('pert')}>{tr('ws.ph.data_preset_pert')}</button>
        </div>
        {newUi ? (
          <>
            <WsEmbed app={app} kind="selector" tableView="activities" />
            <WsEmbed app={app} kind="filters" mode="data" />
            <button type="button" className="btn" data-testid="data-density-toggle" data-feature="CSP06" title={tr('ws.cs.density_tip')} onClick={() => setDensity(d => (d === 'compact' ? 'comfortable' : 'compact'))}>{tr(density === 'compact' ? 'ws.cs.density_28' : 'ws.cs.density_32')}</button>
            {!isP6Cols ? <UncBar u={u} /> : null}
          </>
        ) : null}
        <span className="sp" />
        {newUi && v.dEditable ? <button type="button" onClick={v.onAddAct} className="btn" data-testid="data-add-act">{tr('datatab.add_activity')}</button> : null}
        <button type="button" onClick={v.onRevert} className="btn" disabled={viewOnly}>{tr('datatab.revert')}</button>
        <button type="button" onClick={v.onApply} data-testid="data-apply" className="btn primary" disabled={viewOnly}>{tr('datatab.apply_re_solve')}</button>
      </div>
      {v.dHasErrors ? <div className="dta-errors" role="alert">{v.dErrors.map(e => <div key={e.key}>{e.msg}</div>)}</div> : null}
      {app && app.project ? <CalcProfileBar app={app} testidPrefix="data-calc" /> : null}
      <fieldset disabled={viewOnly} data-testid="data-fieldset" title={viewOnly ? tr('roles.viewer_tip') : undefined} className="dta-body">
        <ProjectPanel v={v} />
        <div className="dta-main" data-testid="data-main" data-density={newUi ? density : undefined}>
          {!newUi ? (
          <div className="dta-tools">
            <WsEmbed app={app} kind="selector" tableView="activities" />
            <WsEmbed app={app} kind="filters" mode="data" />
            <span className="sp" />
            {!isP6Cols ? <UncBar u={u} /> : null}
            {v.dEditable ? <button type="button" onClick={v.onAddAct} className="btn">{tr('datatab.add_activity')}</button> : null}
          </div>
          ) : null}
          {u && u.empty ? <div data-testid="unc-empty" className="dta-note">{tr('data.unc_empty')}</div> : null}
          {v.dReadonly ? <div className="dta-note">{v.dReadonlyNote}</div> : null}
          <Table label={sent(tr('datatab.activities'))} sheet testid="data-scroll" className="dta-sheet native-schedule" data-density={newUi ? density : undefined} data-grid-active={activeCell ? activeCell.row + ':' + activeCell.col : undefined} style={{ minWidth: minW }}>
            <colgroup>
              <col style={{ width: ID_W }} /><col /><col style={{ width: DUR_W }} />
              {isP6Cols ? (
                <><col style={{ width: P6_W }} /><col style={{ width: P6_W }} /><col style={{ width: DATE_W }} /><col style={{ width: DATE_W }} /><col style={{ width: P6_W }} /><col style={{ width: DATE_W }} /><col style={{ width: DATE_W }} /><col style={{ width: CAL_W }} /><col style={{ width: PRED_W }} /><col style={{ width: NOTES_W }} /></>
              ) : (
                <><UncCols u={u} /><col style={{ width: DATE_W }} /><col style={{ width: DATE_W }} /><col style={{ width: CAL_W }} /><col style={{ width: CONTRACT_W }} /><col style={{ width: CUT_W }} /><col style={{ width: COST_W }} /><col style={{ width: PRED_W }} /><col style={{ width: NOTES_W }} /></>
              )}
              {v.dResHead.map(h => <col key={h.key} style={{ width: RES_W }} />)}
            </colgroup>
            <thead><tr>
              <Th>{tr('ws.data.col_id')}</Th>
              <Th>{tr('ws.data.col_name')}</Th>
              <Th num>{isP6Cols ? tr('ws.ph.data_col_orig_dur') : tr('ws.data.col_dur')}</Th>
              {isP6Cols ? (
                <>
                  <Th num>{tr('ws.ph.data_col_rem_dur')}</Th>
                  <Th num>{tr('ws.ph.data_col_pct_comp')}</Th>
                  <Th>{tr('ws.ph.data_col_act_start')}</Th>
                  <Th>{tr('ws.ph.data_col_act_finish')}</Th>
                  <Th num>{tr('ws.ph.data_col_total_float')}</Th>
                  <Th>{tr('ws.data.col_start')}</Th>
                  <Th>{sent(tr('datatab.finish_date'))}</Th>
                  <Th>{tr('ws.data.col_cal')}</Th>
                  <Th>{sent(tr('datatab.predecessors_id_type_lag'))}</Th>
                  <Th>{tr('datatab.col_notes_code')}</Th>
                </>
              ) : (
                <>
                  <UncHead u={u} />
                  <Th>{tr('ws.data.col_start')}</Th>
                  <Th>{sent(tr('datatab.finish_date'))}</Th>
                  <Th>{tr('ws.data.col_cal')}</Th>
                  <Th title={v.dContractHead + ' · ' + v.dContractTip}>{sent(v.dContractHead)}</Th>
                  <Th num title={v.dCrashCutHead + ' · ' + v.dCrashTip}>{sent(v.dCrashCutHead)}</Th>
                  <Th num title={v.dCrashCostHead + ' · ' + v.dCrashTip}>{sent(v.dCrashCostHead)}</Th>
                  <Th>{sent(tr('datatab.predecessors_id_type_lag'))}</Th>
                  <Th>{tr('datatab.col_notes_code')}</Th>
                </>
              )}
              {v.dResHead.map(h => <Th key={h.key} num title={h.title}>{h.label}</Th>)}
            </tr></thead>
            <tbody>
              {v.dEditable ? visibleEditableActs.map((a, rowIdx) => {
                const rawAct = actById.get(a.id);
                const pm = isP6Cols ? p6MetaOf(rawAct, tasksMap[a.id], startIso) : null;
                const cellProps = (colIdx, field, kind, val, extra = {}) => ({
                  row: rowIdx,
                  col: colIdx,
                  rowCount,
                  colCount,
                  activityId: a.id,
                  field,
                  kind,
                  value: String(val ?? ''),
                  disabled: viewOnly,
                  isActive: !!(activeCell && activeCell.row === rowIdx && activeCell.col === colIdx),
                  isEditing: !!(editingCell && editingCell.row === rowIdx && editingCell.col === colIdx),
                  initialChar: editingCell && editingCell.row === rowIdx && editingCell.col === colIdx ? editingCell.initialChar : null,
                  onActivate: (coord) => { cancelPendingFocus(); setActiveCell(coord); },
                  onStartEdit: (coord, initialChar) => { cancelPendingFocus(); setActiveCell(coord); setEditingCell({ ...coord, initialChar: initialChar ?? null }); },
                  onCancelEdit: (coord) => { setEditingCell(null); focusCell(coord, false); },
                  onCommitEdit: (coord, nextVal, moveNext) => handleCommitInline(a, field, nextVal, coord, moveNext),
                  onMove: focusCell,
                  registerRef: registerCellRef,
                  ...extra,
                });
                const noteVal = rawAct ? (rawAct.notes ?? rawAct.code ?? '') : '';
                const pctVal = pm ? pm.pct.replace(/%$/, '') : String(rawAct ? (rawAct.pctComplete ?? rawAct.percentComplete ?? rawAct.pct ?? 0) : 0);
                const asVal = pm && pm.as !== '—' ? pm.as : '';
                const afVal = pm && pm.af !== '—' ? pm.af : '';
                return (
                <tr key={a.id} data-selected={selected.has(String(a.id)) || undefined}>
                  <td className="dta-id">{a.id}</td>
                  <InlineCellEditor {...cellProps(0, 'name', 'text', a.name, { ariaLabel: tr('ws.data.col_name') + ' ' + a.id, title: a.name, testid: 'name-' + a.id, onDraftChange: (val) => a.onName && a.onName({ target: { value: val } }) })} />
                  <InlineCellEditor {...cellProps(1, 'dur', 'number', a.dur, { align: 'right', ariaLabel: tr('ws.data.col_dur') + ' ' + a.id, testid: 'dur-' + a.id, onDraftChange: (val) => a.onDur && a.onDur({ target: { value: val } }) })} />
                  {isP6Cols ? (
                    <>
                      <td className="dta-ro num" data-testid={'p6-rem-' + a.id}>{pm.rem}</td>
                      <InlineCellEditor {...cellProps(2, 'pct', 'percent', pctVal, { align: 'right', ariaLabel: tr('ws.ph.data_col_pct_comp') + ' ' + a.id, testid: 'p6-pct-' + a.id })} />
                      <InlineCellEditor {...cellProps(3, 'actualStart', 'date', asVal, { ariaLabel: tr('ws.ph.data_col_act_start') + ' ' + a.id, placeholder: 'YYYY-MM-DD', testid: 'p6-as-' + a.id })} />
                      <InlineCellEditor {...cellProps(4, 'actualFinish', 'date', afVal, { ariaLabel: tr('ws.ph.data_col_act_finish') + ' ' + a.id, placeholder: 'YYYY-MM-DD', testid: 'p6-af-' + a.id })} />
                      <td className="dta-ro num" data-testid={'p6-tf-' + a.id}>{pm.tf}</td>
                    </>
                  ) : <UncCells u={u} id={a.id} />}
                  <td className="dta-ro">{a.sd}</td>
                  <td className="dta-ro">{a.fd}</td>
                  <td>
                    <Select quiet key={a.calKey} aria-label={tr('ws.data.col_cal') + ' ' + a.id} defaultValue={a.cal} onChange={a.onCal}>
                      <option value="wd5">{tr('datatab.5_day')}</option>
                      <option value="all7">24/7</option>
                      {a.calOpts.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </Select>
                  </td>
                  {!isP6Cols ? (
                    <>
                      <td>
                        <span className="dta-cm" title={a.contractErr || v.dContractTip}>
                          <input type="checkbox" aria-label={v.dContractHead + ' ' + a.id} key={a.contractKey + 'f'} defaultChecked={a.contract} onChange={a.onContract} data-testid={'contract-' + a.id} />
                          {a.contract ? <input type="date" className="dta-ci" aria-label={v.dContractHead + ' ' + a.id} key={a.contractKey} defaultValue={a.contractDate} onBlur={a.onContractDate} data-bad={a.contractErr ? '1' : undefined} /> : <span className="m">—</span>}
                        </span>
                      </td>
                      {['Cut', 'Cost'].map(k => (
                        <td key={k}><input key={a.crashKey + k} className="dta-ci r" aria-label={(k === 'Cut' ? v.dCrashCutHead : v.dCrashCostHead) + ' ' + a.id} defaultValue={a['crash' + k]} onBlur={a['onCrash' + k]} inputMode="decimal" title={a.crashErr || v.dCrashTip} data-bad={a.crashErr ? '1' : undefined} data-testid={'crash-' + k.toLowerCase() + '-' + a.id} /></td>
                      ))}
                    </>
                  ) : null}
                  <InlineCellEditor {...cellProps(isP6Cols ? 5 : 2, 'preds', 'text', a.preds, { ariaLabel: tr('datatab.predecessors_id_type_lag') + ' ' + a.id, title: a.predErr || a.predTip, bad: !!a.predErr, testid: 'pred-' + a.id, onDraftChange: (val) => a.onPreds && a.onPreds({ target: { value: val } }) })} />
                  <InlineCellEditor {...cellProps(isP6Cols ? 6 : 3, 'notes', 'text', noteVal, { ariaLabel: tr('datatab.col_notes_code') + ' ' + a.id, placeholder: tr('datatab.code_note_placeholder'), testid: 'notes-' + a.id })} />
                  {a.reqCells.map(c => (
                    <td key={c.key}><input key={c.key} className="dta-ci r" aria-label={sent(tr('datatab.resources')) + ' ' + c.rid + ' ' + a.id} defaultValue={c.val} onBlur={c.onBlur} data-testid={'req-' + a.id + '-' + c.rid} /></td>
                  ))}
                </tr>
              ); }) : null}
              {v.dReadonly ? sortRows(v.dActsRo.filter(shown), wsSort).map(a => {
                const rawAct = actById.get(a.id);
                const pm = isP6Cols ? p6MetaOf(rawAct, tasksMap[a.id], startIso) : null;
                return (
                <tr key={a.id} data-selected={selected.has(String(a.id)) || undefined}>
                  <td className="dta-id" title={a.id}>{a.id}</td>
                  <td className="dta-tx" title={a.name}>{a.name}</td>
                  <td className="dta-ro num">{a.dur}</td>
                  {isP6Cols ? (
                    <>
                      <td className="dta-ro num" data-testid={'p6-rem-' + a.id}>{pm.rem}</td>
                      <td className="dta-ro num" data-testid={'p6-pct-' + a.id}>{pm.pct}</td>
                      <td className="dta-ro" data-testid={'p6-as-' + a.id}>{pm.as}</td>
                      <td className="dta-ro" data-testid={'p6-af-' + a.id}>{pm.af}</td>
                      <td className="dta-ro num" data-testid={'p6-tf-' + a.id}>{pm.tf}</td>
                    </>
                  ) : <UncCells u={u} id={a.id} />}
                  <td className="dta-ro">{a.sd}</td>
                  <td className="dta-ro">{a.fd}</td>
                  <td className="dta-ro">{a.cal}</td>
                  {!isP6Cols ? (
                    <>
                      <td className="dta-ro">{a.contractDate}</td>
                      <td className="dta-ro num">{a.crashCut}</td>
                      <td className="dta-ro num">{a.crashCost}</td>
                    </>
                  ) : null}
                  <td className="dta-ro" title={a.preds}>{a.preds}</td>
                  <td className="dta-ro">{rawAct ? (rawAct.notes || rawAct.code || '—') : '—'}</td>
                  <td className="dta-ro num" colSpan={v.dResSpan}>{a.req}</td>
                </tr>
              ); }) : null}
            </tbody>
          </Table>
          <div className="dta-foot" title={v.dActsCaption} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
            {newUi ? <CoreStatusStrip app={app} v={v} criticalActive={critOnly} onCriticalClick={() => setCritOnly(c => !c)} testidPrefix="data-cs" /> : null}
            <span>{v.dActsCaption}</span>
            <span className="grid-kbd-hint" data-testid="data-grid-kbd-hint">
              <span className="grid-kbd-chip">↑↓←→</span><span>{tr('datatab.kbd_move')}</span>
              <span className="grid-kbd-chip">{tr('datatab.kbd_tab')}</span><span>{tr('datatab.kbd_next')}</span>
              <span className="grid-kbd-chip">{tr('datatab.kbd_enter_f2')}</span><span>{tr('datatab.kbd_edit')}</span>
              <span className="grid-kbd-chip">{tr('datatab.kbd_esc')}</span><span>{tr('datatab.kbd_cancel')}</span>
            </span>
          </div>
        </div>
      </fieldset>
    </div>
  );
}
