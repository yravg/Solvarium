// @ts-nocheck
import './nativeScheduleTheme.css';
import { selectedIds } from '../workspace/shell/adapter.js';
import Rail from './Rail.tsx';
import React from 'react';
import { useUncertainty, UncHead, UncCols, UncCells, UncBar } from './DataUncertainty.tsx';
import { tr } from '../i18n/index.js';
import { canEdit, useRole } from '../projects/role.ts';
import WsEmbed from '../workspace/components/WsEmbed.jsx';
import { useBus } from '../workspace/components/useBus.js';
import { sortRows } from '../workspace/logic/rowSort.ts';
import { useWsStrings } from '../workspace/strings.js';
import { currentMode } from '../workspace/logic/modes.js';
import { readPlannerOnboarding } from '../onboarding/plannerOnboarding.ts';
import { getPanels } from '../workspace/logic/panels.js';
import { fmtDayISO } from '../workspace/logic/simpleProgress.ts';
import { moneyText } from '../util/money.ts';
import { Select, Table, Th } from '../design/ui';
import CoreStatusStrip from './CoreStatusStrip.tsx';
import CalcProfileBar from './CalcProfileBar.tsx';
import InlineCellEditor from './table/InlineCellEditor.tsx';
import { applyInlineCellEdit, P6_EDITABLE_COLUMNS, PERT_EDITABLE_COLUMNS } from './table/gridKeyboard.ts';
import { useUiMode } from '../workspace/shell/useUiMode.js';
import DataGroupingBar from './table/DataGroupingBar.tsx';
import ActivityCodesModal from './table/ActivityCodesModal.tsx';
import {
  computeWbsRollup,
  readWbsCollapsed,
  writeWbsCollapsed,
  wbsStorageScope,
  activityPctComplete,
} from '../analysis/wbs/wbsRollups.ts';
import {
  DEFAULT_ACTIVITY_FILTER,
  filterActivitiesByCriteria,
  getActivityCodeValue,
  getResponsibleOf,
} from '../analysis/codes/activityCodes.ts';
import {
  readSavedDataLayouts,
  writeSavedDataLayouts,
  readActiveDataLayoutId,
  writeActiveDataLayoutId,
  saveDataViewLayout,
  deleteDataViewLayout,
} from '../analysis/table/savedViewLayouts.ts';
import { pathChain, levelOf, wbsLabel, sortWbsPaths } from '../analysis/gantt/filters.ts';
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

export default function DataTab({ v, ctx, app }: Record<string, any>) {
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
  const [codesModalOpen, setCodesModalOpen] = React.useState(false);
  const [savedLayouts, setSavedLayouts] = React.useState(() => readSavedDataLayouts());
  const [activeLayoutId, setActiveLayoutId] = React.useState(() => readActiveDataLayoutId());
  const initLayout = React.useMemo(
    () => savedLayouts.find((l) => l.id === activeLayoutId) || null,
    [], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const [groupBy, setGroupBy] = React.useState(() => (initLayout ? initLayout.groupBy : 'wbs'));
  const [localSortKey, setLocalSortKey] = React.useState(() => (initLayout ? initLayout.sortKey : ''));
  const [localSortDir, setLocalSortDir] = React.useState(() => (initLayout ? initLayout.sortDir : 'asc'));
  const [localFilter, setLocalFilter] = React.useState(() => (initLayout ? initLayout.filter : DEFAULT_ACTIVITY_FILTER));
  const cellRefs = React.useRef(new Map());
  const focusRafRef = React.useRef(0);
  const colPreset = presetPick || (initLayout && initLayout.colPreset) || (newUi ? 'p6' : (readPlannerOnboarding().role === 'msp' ? 'p6' : (currentMode() === 'p6' ? 'p6' : 'pert')));
  const selected = new Set(selectedIds(app || {}).map(String));
  const isP6Cols = colPreset === 'p6';
  const editableCols = isP6Cols ? P6_EDITABLE_COLUMNS : PERT_EDITABLE_COLUMNS;
  const colCount = editableCols.length;
  const projectObj = (app && app.project) || (ctx && ctx.project) || null;
  const rawActs = (projectObj && projectObj.activities) || [];
  const actById = React.useMemo(() => new Map(rawActs.map(x => [x.id, x])), [rawActs]);
  const wbsScope = 'data:' + wbsStorageScope(projectObj);
  const [collapsedBands, setCollapsedBands] = React.useState(() => readWbsCollapsed(wbsScope));
  React.useEffect(() => { setCollapsedBands(readWbsCollapsed(wbsScope)); }, [wbsScope]);
  const toggleBand = React.useCallback((bandPath) => {
    setCollapsedBands((prev) => {
      const next = { ...prev, [bandPath]: !prev[bandPath] };
      writeWbsCollapsed(wbsScope, next);
      return next;
    });
  }, [wbsScope]);
  const sched = (app && typeof app.schedule === 'function' ? app.schedule() : null) || (ctx && ctx.cpm) || null;
  const cpmObj = (ctx && ctx.cpm) || (app && typeof app.wsApi === 'function' && app.wsApi().cpm ? app.wsApi().cpm() : null) || sched || null;
  const tasksMap = (sched && (sched.tasks || sched.byId)) || {};
  const startIso = (app && app.state && app.state.startDate) || (ctx && ctx.startDate) || '2026-06-15';
  const [wsFilter] = useBus('filter', null), [wsSort] = useBus('sort.activities', null), wsIds = wsFilter && wsFilter.ids ? new Set(wsFilter.ids) : null;
  const isCritAct = (a) => {
    const raw = actById.get(a.id);
    const t = tasksMap[a.id];
    const tf = t && typeof t.tf === 'number' ? t.tf : (cpmObj && cpmObj.TF && typeof cpmObj.TF[a.id] === 'number' ? cpmObj.TF[a.id] : (raw && typeof raw.totalFloat === 'number' ? raw.totalFloat : null));
    return !!(a.critical || (raw && raw.critical) || (typeof tf === 'number' && tf <= 0));
  };
  const localAllowedIds = React.useMemo(() => {
    const newDrafts = v.dEditable ? v.dActs.filter((draft) => !actById.has(draft.id)) : [];
    const kept = filterActivitiesByCriteria(projectObj, [...rawActs, ...newDrafts], cpmObj, localFilter);
    return new Set(kept.map((x) => x.id));
  }, [projectObj, rawActs, actById, v.dEditable, v.dActs, cpmObj, localFilter]);
  const shown = (a) => (!u || u.show(a.id)) && (!wsIds || wsIds.has(a.id)) && localAllowedIds.has(a.id) && (!critOnly || isCritAct(a));
  const viewOnly = !canEdit(useRole()); // T-12-04: a viewer can look but not save
  const sortList = React.useCallback((list) => {
    const base = sortRows(list, wsSort);
    if (!localSortKey) return base;
    const S = (cpmObj && (cpmObj.S || cpmObj.ES)) || {};
    const F = (cpmObj && (cpmObj.F || cpmObj.EF)) || {};
    const TF = (cpmObj && cpmObj.TF) || {};
    const dir = localSortDir === 'desc' ? -1 : 1;
    return base.slice().sort((x, y) => {
      const rx = actById.get(x.id) || {};
      const ry = actById.get(y.id) || {};
      let vx, vy;
      if (localSortKey === 'id') { vx = x.id; vy = y.id; }
      else if (localSortKey === 'name') { vx = x.name || ''; vy = y.name || ''; }
      else if (localSortKey === 'dur') { vx = Number(rx.dur ?? x.dur) || 0; vy = Number(ry.dur ?? y.dur) || 0; }
      else if (localSortKey === 'start') { vx = Number(S[x.id] ?? 0); vy = Number(S[y.id] ?? 0); }
      else if (localSortKey === 'finish') { vx = Number(F[x.id] ?? 0); vy = Number(F[y.id] ?? 0); }
      else if (localSortKey === 'tf') { vx = Number(TF[x.id] ?? 0); vy = Number(TF[y.id] ?? 0); }
      else if (localSortKey === 'pct') { vx = activityPctComplete(rx); vy = activityPctComplete(ry); }
      if (typeof vx === 'number' && typeof vy === 'number') return (vx - vy) * dir;
      return String(vx ?? '').localeCompare(String(vy ?? ''), undefined, { numeric: true }) * dir;
    });
  }, [wsSort, localSortKey, localSortDir, cpmObj, actById]);
  const visibleEditableActs = v.dEditable ? sortList(v.dActs.filter(shown)) : [];
  const visibleReadonlyActs = v.dReadonly ? sortList(v.dActsRo.filter(shown)) : [];
  const activeActRows = v.dEditable ? visibleEditableActs : visibleReadonlyActs;
  const displayEntries = React.useMemo(() => {
    const hasWbs = activeActRows.some((a) => { const r = actById.get(a.id); return Boolean(r && r.wbs); });
    if (groupBy === 'none' || (groupBy === 'wbs' && !hasWbs)) {
      return activeActRows.map((a, idx) => ({ kind: 'act', act: a, rowIdx: idx, depth: 0 }));
    }
    const entries = [];
    if (groupBy === 'wbs') {
      const order = [];
      const seen = new Set();
      const byPath = new Map();
      const allByPath = new Map();
      const unassigned = [];
      for (const a of activeActRows) {
        const raw = actById.get(a.id);
        const wbs = raw && raw.wbs ? String(raw.wbs).trim() : '';
        if (!wbs) { unassigned.push(a); continue; }
        for (const p of pathChain(wbs)) {
          if (!seen.has(p)) { seen.add(p); order.push(p); }
          const arr = allByPath.get(p) || [];
          arr.push(raw);
          allByPath.set(p, arr);
        }
        const own = byPath.get(wbs) || [];
        own.push(a);
        byPath.set(wbs, own);
      }
      let idx = 0;
      for (const a of unassigned) entries.push({ kind: 'act', act: a, rowIdx: idx++, depth: 0 });
      for (const p of sortWbsPaths(projectObj, order)) {
        const ancestors = pathChain(p).slice(0, -1);
        if (ancestors.some((anc) => collapsedBands[anc])) continue;
        const rawList = allByPath.get(p) || [];
        const roll = computeWbsRollup(projectObj, rawList, cpmObj, { startISO: startIso });
        const closed = !!collapsedBands[p];
        entries.push({ kind: 'band', path: p, label: wbsLabel(projectObj, p), depth: Math.max(0, levelOf(p) - 1), closed, roll });
        if (!closed) {
          for (const a of byPath.get(p) || []) entries.push({ kind: 'act', act: a, rowIdx: idx++, depth: levelOf(p) });
        }
      }
      return entries;
    }
    const order = [];
    const groups = new Map();
    const rawGroups = new Map();
    const codeType = groupBy.startsWith('code:') ? groupBy.slice(5) : null;
    for (const a of activeActRows) {
      const raw = actById.get(a.id) || { id: a.id };
      const key = codeType
        ? (getActivityCodeValue(projectObj, raw, codeType) || '(Unassigned)')
        : (getResponsibleOf(projectObj, raw) || '(Unassigned)');
      if (!groups.has(key)) { groups.set(key, []); rawGroups.set(key, []); order.push(key); }
      groups.get(key).push(a);
      rawGroups.get(key).push(raw);
    }
    let idx = 0;
    for (const k of order) {
      const closed = !!collapsedBands[k];
      const roll = computeWbsRollup(projectObj, rawGroups.get(k) || [], cpmObj, { startISO: startIso });
      entries.push({ kind: 'band', path: k, label: k, depth: 0, closed, roll });
      if (!closed) {
        for (const a of groups.get(k) || []) entries.push({ kind: 'act', act: a, rowIdx: idx++, depth: 1 });
      }
    }
    return entries;
  }, [activeActRows, actById, groupBy, projectObj, collapsedBands, cpmObj, startIso]);
  const allBandPaths = React.useMemo(
    () => displayEntries.filter((e) => e.kind === 'band').map((e) => e.path),
    [displayEntries],
  );
  const expandAllBands = () => { setCollapsedBands({}); writeWbsCollapsed(wbsScope, {}); };
  const collapseAllBands = () => {
    const next = Object.fromEntries(allBandPaths.map((p) => [p, true]));
    setCollapsedBands(next);
    writeWbsCollapsed(wbsScope, next);
  };
  const onSelectSavedLayout = (id) => {
    setActiveLayoutId(id);
    writeActiveDataLayoutId(id);
    const hit = savedLayouts.find((l) => l.id === id);
    if (!hit) return;
    setGroupBy(hit.groupBy);
    setLocalSortKey(hit.sortKey);
    setLocalSortDir(hit.sortDir);
    setLocalFilter(hit.filter);
    if (hit.colPreset) setPresetPick(hit.colPreset);
  };
  const onSaveCurrentLayout = (name) => {
    const res = saveDataViewLayout(savedLayouts, name, {
      groupBy,
      sortKey: localSortKey,
      sortDir: localSortDir,
      filter: localFilter,
      colPreset,
    });
    if (!res.ok) return;
    setSavedLayouts(res.list);
    writeSavedDataLayouts(res.list);
    setActiveLayoutId(res.layout.id);
    writeActiveDataLayoutId(res.layout.id);
  };
  const onDeleteSavedLayout = (id) => {
    const next = deleteDataViewLayout(savedLayouts, id);
    setSavedLayouts(next);
    writeSavedDataLayouts(next);
    if (activeLayoutId === id) {
      setActiveLayoutId('');
      writeActiveDataLayoutId('');
    }
  };
  const handleCommitProject = (nextProj, label) => {
    if (app && typeof app.wsCommit === 'function') app.wsCommit(nextProj, label);
    else if (app && typeof app.wsApi === 'function' && app.wsApi().commit) app.wsApi().commit(nextProj, label);
  };
  const rowCount = displayEntries.filter((e) => e.kind === 'act').length;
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
            {v.dEditable ? <button type="button" onClick={v.onAddAct} className="btn" data-testid="data-add-act">{tr('datatab.add_activity')}</button> : null}
          </div>
          ) : null}
          <DataGroupingBar
            project={projectObj}
            groupBy={groupBy}
            onGroupByChange={(next) => { setGroupBy(next); }}
            sortKey={localSortKey}
            sortDir={localSortDir}
            onSortChange={(k, d) => { setLocalSortKey(k); setLocalSortDir(d); }}
            filter={localFilter}
            onFilterChange={(patch) => setLocalFilter((prev) => ({ ...prev, ...patch }))}
            onClearFilter={() => setLocalFilter(DEFAULT_ACTIVITY_FILTER)}
            savedLayouts={savedLayouts}
            activeLayoutId={activeLayoutId}
            onSelectLayout={onSelectSavedLayout}
            onSaveLayout={onSaveCurrentLayout}
            onDeleteLayout={onDeleteSavedLayout}
            onExpandAll={expandAllBands}
            onCollapseAll={collapseAllBands}
            onOpenCodes={() => setCodesModalOpen(true)}
            onOpenGlobalChange={app && app.wsOpen ? () => app.wsOpen('F211', {}) : undefined}
            matchedCount={activeActRows.length}
            totalCount={nActs}
          />
          {codesModalOpen && projectObj ? (
            <ActivityCodesModal
              project={projectObj}
              selectedActIds={[...selected]}
              readOnly={viewOnly}
              onCommit={handleCommitProject}
              onClose={() => setCodesModalOpen(false)}
            />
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
              {displayEntries.map((entry) => {
                if (entry.kind === 'band') {
                  const safeBandId = entry.path.replace(/[^a-zA-Z0-9_-]+/g, '_');
                  const r = entry.roll;
                  // MONEY-01: band roll-up costs render through the canonical money notation (util/money.ts).
                  const costTxt = moneyText(r.totalCost, String((projectObj && projectObj.currency) || ''));
                  const tfTxt = r.minTotalFloat != null ? `${r.minTotalFloat}d` : '—';
                  const durTxt = r.duration != null ? `${r.duration}d` : '—';
                  return (
                    <tr
                      key={'band:' + entry.path}
                      className={'dta-wbs-band dta-wbs-d' + Math.min(3, entry.depth)}
                      data-testid={'data-band-' + safeBandId}
                      data-band-path={entry.path}
                      data-expanded={entry.closed ? 'false' : 'true'}
                    >
                      <td className="dta-id">
                        <button
                          type="button"
                          className="dta-band-tog"
                          data-testid={'data-band-tog-' + safeBandId}
                          aria-expanded={!entry.closed}
                          aria-label={(entry.closed ? 'Expand ' : 'Collapse ') + entry.label}
                          onClick={() => toggleBand(entry.path)}
                        >
                          {entry.closed ? '▸' : '▾'}
                        </button>
                      </td>
                      <td className="dta-tx" style={{ paddingLeft: 6 + entry.depth * 14 }}>
                        <span className="dta-band-name">{entry.label}</span>
                        <span className="dta-band-cnt">{` (${r.count})`}</span>
                      </td>
                      <td className="dta-ro num" data-testid={'data-band-dur-' + safeBandId}>{durTxt}</td>
                      {isP6Cols ? (
                        <>
                          <td className="dta-ro num">{'—'}</td>
                          <td className="dta-ro num" data-testid={'data-band-pct-' + safeBandId}>{`${r.pctComplete}%`}</td>
                          <td className="dta-ro">{'—'}</td>
                          <td className="dta-ro">{'—'}</td>
                          <td className="dta-ro num" data-testid={'data-band-tf-' + safeBandId}>{tfTxt}</td>
                        </>
                      ) : (
                        <>
                          {u ? <td className="dta-ro" colSpan={3}>{`${r.pctComplete}% · TF ${tfTxt}`}</td> : null}
                        </>
                      )}
                      <td className="dta-ro" data-testid={'data-band-start-' + safeBandId}>{r.startISO}</td>
                      <td className="dta-ro" data-testid={'data-band-finish-' + safeBandId}>{r.finishISO}</td>
                      <td className="dta-ro">{'—'}</td>
                      {!isP6Cols ? (
                        <>
                          <td className="dta-ro" data-testid={'data-band-pct-' + safeBandId}>{`${r.pctComplete}%`}</td>
                          <td className="dta-ro num" data-testid={'data-band-tf-' + safeBandId}>{tfTxt}</td>
                          <td className="dta-ro num" data-testid={'data-band-cost-' + safeBandId}>{costTxt}</td>
                        </>
                      ) : null}
                      <td className="dta-ro" data-testid={isP6Cols ? 'data-band-cost-' + safeBandId : undefined}>{isP6Cols ? `Cost ${costTxt}` : '—'}</td>
                      <td className="dta-ro">{r.criticalCount ? `${r.criticalCount} crit` : '—'}</td>
                      {v.dEditable ? v.dResHead.map(h => <td key={h.key} className="dta-ro num">{'—'}</td>) : (v.dResSpan ? <td className="dta-ro" colSpan={v.dResSpan}>{'—'}</td> : null)}
                    </tr>
                  );
                }
                const a = entry.act;
                const rowIdx = entry.rowIdx;
                const rawAct = actById.get(a.id);
                const pm = isP6Cols ? p6MetaOf(rawAct, tasksMap[a.id], startIso) : null;
                if (!v.dEditable) {
                  return (
                  <tr key={a.id} data-selected={selected.has(String(a.id)) || undefined}>
                    <td className="dta-id" title={a.id}>{a.id}</td>
                    <td className="dta-tx" title={a.name} style={entry.depth ? { paddingLeft: 6 + entry.depth * 10 } : undefined}>{a.name}</td>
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
                  );
                }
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
                );
              })}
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
