import PrintStudio from './PrintStudio.jsx';
import React, { useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { isoAddDays } from '../../util/dates.js';
import { SIMPLE_CALENDAR_PRESETS } from '../../data/simpleBlueprints.js';
import { tr } from '../../i18n/index.js';
import { getPanels } from '../../workspace/logic/panels.js';
import { GANTT_THEME_PRESETS, ganttThemeOf } from '../../workspace/logic/ganttPanes.js';
import { L } from './simpleLabels.ts';
import { SPLIT_UI_LABELS, getActivitySegments, hasSplitSegments } from '../gantt/taskSplit.ts';
import '../gantt/task-split.css';

const SIMPLE_SCALE = [
  ['hour', 'H'], ['day', 'D'], ['week', 'W'], ['month', 'M'],
  ['quarter', 'Q'], ['year', 'Y'], ['whole', 'F'], ['fromDD', 'DD'],
];

const fmtDay = (startISO, d) => {
  if (d == null || !Number.isFinite(d)) return '—';
  try { return isoAddDays(startISO || '2026-06-15', Math.round(d)); } catch { return 'D' + d; }
};

const formatPredecessors = (preds = []) => preds.map(({ id, type, lag }) => {
  const relation = type && type !== 'FS' ? ':' + type : '';
  const offset = lag > 0 ? '+' + lag : lag < 0 ? String(lag) : '';
  return id + relation + offset;
}).join(', ');

export default function SimpleGanttTab({
  app, project, cpm, startISO, focusIds, onScheduleF9,
  onAddActivity, onAddMilestone, onAddWbs, onEditActivity,
  onLinkSelected, onUnlinkSelected, onChangeCalendar, onAdvanceDataDate, onToast,
  onSplitActivity, onJoinActivity, onOpenFloatPaths, activeFloatPathNo, floatPathIds,
}) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [zoom, setZoom] = useState('W');
  const [showBl, setShowBl] = useState(true);
  const [spotlight, setSpotlight] = useState(false);
  const panels = getPanels();
  useSyncExternalStore(panels.subscribe, panels.version);
  const header = panels.get('header');
  const gantt = app.state?.gantt || {};
  const skin = (gantt.p6Skin || header.p6Skin) === 'modern' ? 'modern' : 'classic';
  const preset = ganttThemeOf(gantt.ganttTheme || header.ganttTheme);
  const theme = preset.id;
  const applyStyle = patch => {
    panels.patch('header', patch);
    app.setState?.(s => ({ gantt: { ...s.gantt, ...patch } }));
    setCtxMenu(null);
  };
  const setSkin = next => applyStyle({ p6Skin: next, p6Chrome: next });
  const tableRef = useRef(null);
  const chartRef = useRef(null);
  const syncScroll = target => e => {
    if (target.current && target.current.scrollTop !== e.currentTarget.scrollTop) target.current.scrollTop = e.currentTarget.scrollTop;
  };
  const [stylePop, setStylePop] = useState(false);
  const [ctxMenu, setCtxMenu] = useState(null);
  const [selectedIds, setSelectedIds] = useState([]);
  const [editing, setEditing] = useState(null);
  const [editVal, setEditVal] = useState('');

  const acts = (project && project.activities) || [];
  const dd = Number.isFinite(project && project.dataDate) ? project.dataDate : 0;
  const overActIds = useMemo(() => {
    const s = new Set();
    for (const o of (cpm && cpm.overloads) || []) {
      for (const id of (o.acts || o.activities || [])) s.add(id);
    }
    return s;
  }, [cpm]);

  const counts = useMemo(() => {
    let crit = 0, over = 0, delayed = 0, w2 = 0, w4 = 0;
    for (const a of acts) {
      const tf = cpm && cpm.TF ? cpm.TF[a.id] : 0;
      const s = cpm && cpm.S ? cpm.S[a.id] : 0;
      const f = cpm && cpm.F ? cpm.F[a.id] : 0;
      if (tf <= 0) crit++;
      if (overActIds.has(a.id)) over++;
      if (a.blFinish != null && f > a.blFinish) delayed++;
      if (Number(a.pct || 0) < 100 && s <= dd + 14 && f >= dd) w2++;
      if (Number(a.pct || 0) < 100 && s <= dd + 28 && f >= dd) w4++;
    }
    return { all: acts.length, crit, over, delayed, w2, w4 };
  }, [acts, cpm, overActIds, dd]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return acts.filter((a) => {
      if (q && !(`${a.id} ${a.name} ${a.wbs || ''}`).toLowerCase().includes(q)) return false;
      const tf = cpm && cpm.TF ? cpm.TF[a.id] : 0;
      const s = cpm && cpm.S ? cpm.S[a.id] : 0;
      const f = cpm && cpm.F ? cpm.F[a.id] : 0;
      if (filter === 'crit') return tf <= 0;
      if (filter === 'over') return overActIds.has(a.id);
      if (filter === 'delayed') return a.blFinish != null && f > a.blFinish;
      if (filter === '2w') return Number(a.pct || 0) < 100 && s <= dd + 14 && f >= dd;
      if (filter === '4w') return Number(a.pct || 0) < 100 && s <= dd + 28 && f >= dd;
      return true;
    });
  }, [acts, search, filter, cpm, overActIds, dd]);

  const grouped = useMemo(() => {
    const out = [];
    let lastWbs = null;
    for (const a of visible) {
      const w = a.wbs || 'General';
      if (w !== lastWbs) { out.push({ kind: 'wbs', id: 'WBS:' + w, name: w }); lastWbs = w; }
      out.push({ kind: 'act', act: a });
    }
    return out;
  }, [visible]);

  const span = Math.max(10, (cpm && cpm.makespan) || 60);
  const pxPerDay = zoom === 'H' ? 28 : zoom === 'D' ? 14 : zoom === 'W' ? 6 : zoom === 'M' ? 3 : zoom === 'Q' ? 1.6 : zoom === 'Y' ? 0.6 : Math.max(2, Math.floor(520 / span));
  const chartW = Math.max(460, Math.round((span + 8) * pxPerDay));

  const startEdit = (act, field) => {
    const cur = field === 'preds'
      ? formatPredecessors(act.preds || [])
      : String(act[field] ?? '');
    setEditing({ id: act.id, field });
    setEditVal(cur);
  };

  const commitEdit = () => {
    if (!editing) return;
    onEditActivity(editing.id, editing.field, editVal);
    setEditing(null);
  };

  const toggleSelect = (id, e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) {
      setSelectedIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
    } else {
      setSelectedIds([id]);
    }
  };

  const filterChips = [
    ['all', `All (${counts.all})`],
    ['crit', `${L.critical} (${counts.crit})`],
    ['over', `${L.overloads} (${counts.over})`],
    ['delayed', `Delayed (${counts.delayed})`],
    ['2w', `2W (${counts.w2})`],
    ['4w', `4W (${counts.w4})`],
  ];

  const selectedAct = selectedIds.length ? acts.find(a => a.id === selectedIds[0]) : null;
  const activeCal = (selectedAct && selectedAct.cal) || (project && project.defaultCal) || 'wd5';
  const calOptions = useMemo(() => {
    const map = new Map(SIMPLE_CALENDAR_PRESETS.map(p => [p.id, p]));
    for (const [k, c] of Object.entries((project && project.calendars) || {})) {
      if (!map.has(k)) map.set(k, { id: k, name: (c && c.name) || k, short: k });
    }
    return [...map.values()];
  }, [project]);

  return (
    <div className="smw-view" data-screen="S02" data-testid="smw-gantt-tab" onClick={() => { if (ctxMenu) setCtxMenu(null); }}>
      <div className="smw-bar">
        <PrintStudio testId="studio-gantt" source={()=>({app,project,cpm,startISO,theme,skin,visible:visible.map(a=>a.id),selected:selectedIds,version:app.projActive?.()?.cutoff?.label})}/>
        <button type="button" className="smw-btn sm" data-testid="smw-add-act" data-feature="SMW07" onClick={() => onAddActivity(selectedIds[0])}>{L.addAct}</button>
        <button type="button" className="smw-btn sm" data-testid="smw-add-mile" data-feature="SMW07" onClick={() => onAddMilestone(selectedIds[0])}>{L.addMile}</button>
        <button type="button" className="smw-btn sm" data-testid="smw-add-wbs" data-feature="SMW07" onClick={onAddWbs}>{L.addWbs}</button>
        <button type="button" className="smw-btn sm" data-testid="smw-link-btn" data-feature="SMW09" disabled={selectedIds.length < 2} onClick={() => onLinkSelected(selectedIds)}>{`${L.link} (${selectedIds.length})`}</button>
        <button type="button" className="smw-btn sm" data-testid="smw-unlink-btn" data-feature="SMW09" disabled={selectedIds.length < 2} onClick={() => onUnlinkSelected(selectedIds)}>{L.unlink}</button>
        {typeof onSplitActivity === 'function' ? (
          <button type="button" className="smw-btn sm" data-testid="smw-split-btn" disabled={!selectedAct || selectedAct.milestone || Number(selectedAct.dur || 0) < 2} onClick={() => selectedAct && onSplitActivity(selectedAct.id)}>{SPLIT_UI_LABELS.splitBtn}</button>
        ) : null}
        {typeof onJoinActivity === 'function' && selectedAct && hasSplitSegments(selectedAct) ? (
          <button type="button" className="smw-btn sm" data-testid="smw-join-btn" onClick={() => onJoinActivity(selectedAct.id)}>{SPLIT_UI_LABELS.joinBtn}</button>
        ) : null}
        {typeof onOpenFloatPaths === 'function' ? (
          <button type="button" className={'smw-btn sm' + (activeFloatPathNo ? ' on' : '')} data-testid="smw-float-paths-btn" onClick={onOpenFloatPaths}>{SPLIT_UI_LABELS.floatPathsBtn}</button>
        ) : null}
        <button type="button" className="smw-btn pri sm" data-testid="smw-f9-btn" data-feature="SMW11" onClick={onScheduleF9}>{L.schedF9}</button>
        {typeof onAdvanceDataDate === 'function' ? (
          <button type="button" className="smw-btn sm" data-testid="smw-gantt-dd-plus7" data-feature="SMW44" onClick={() => onAdvanceDataDate(7)}>{L.ganttDdPlus7}</button>
        ) : null}
        <button type="button" className={'smw-btn sm' + (showBl ? ' on' : '')} data-testid="smw-toggle-bl" data-feature="SMW11" onClick={() => setShowBl(v => !v)}>{L.bl}</button>
        <button type="button" className={'smw-btn sm' + (spotlight ? ' on' : '')} data-testid="smw-toggle-spot" data-feature="SMW11" onClick={() => setSpotlight(v => !v)}>{L.spot}</button>
        <select
          className="smw-cal-sel"
          aria-label={L.calAria}
          data-testid="smw-cal-picker"
          data-feature="SMW40"
          value={activeCal}
          onChange={(e) => { if (onChangeCalendar) onChangeCalendar(e.target.value, selectedIds); }}
        >
          {calOptions.map((c) => (
            <option key={c.id} value={c.id}>{`${L.calPrefix} ${c.short || c.id} — ${c.name}`}</option>
          ))}
        </select>
        <span style={{ marginLeft: 'auto', display: 'inline-flex', gap: 4 }}>
          <button type="button" className={'smw-btn sm' + (stylePop ? ' on' : '')} data-testid="smw-style-btn" data-feature="SMW12" aria-expanded={stylePop} onClick={() => setStylePop(v => !v)}>
            {`${L.stylePrefix} ${skin === 'classic' ? L.classic : L.modern} · ${preset.shortLabel} ▾`}
          </button>
        </span>
      </div>

      {stylePop ? (
        <div className="smw-bar" data-testid="smw-style-bar" data-feature="SMW12">
          <strong>{L.stylePrefix}</strong>
          <div className="smw-seg" role="group" aria-label={L.skinLabel}>
            {['classic', 'modern'].map(k => (
              <button key={k} type="button" aria-pressed={skin === k} className={skin === k ? 'on' : ''} onClick={() => setSkin(k)}>{L[k]}</button>
            ))}
          </div>
          {GANTT_THEME_PRESETS.map(({ id, label }) => (
            <button key={id} type="button" data-gantt-theme={id} aria-pressed={theme === id} className={'smw-btn sm smw-theme' + (theme === id ? ' on' : '')} onClick={() => { applyStyle({ ganttTheme: id }); onToast(`${L.themePrefix} ${label}`); }}>
              {label}
            </button>
          ))}
        </div>
      ) : null}

      <div className="smw-bar" data-feature="SMW10">
        <input
          className="smw-input"
          style={{ width: 170 }}
          aria-label={L.searchAria}
          placeholder={L.searchPh}
          data-testid="smw-gantt-search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        {filterChips.map(([k, lbl]) => (
          <button key={k} type="button" className={'smw-btn sm' + (filter === k ? ' on' : '')} data-testid={'smw-filter-' + k} onClick={() => setFilter(k)}>{lbl}</button>
        ))}
        <span className="smw-seg" style={{ marginLeft: 'auto' }}>
          {['D', 'W', 'M', 'Fit'].map((z) => (
            <button key={z} type="button" className={zoom === z ? 'on' : ''} onClick={() => setZoom(z)}>{z}</button>
          ))}
        </span>
      </div>

      <div className="smw-gantt-split" data-feature="SMW08" data-gantt-theme={theme} data-skin={skin}
        onContextMenu={e => {
          if (e.target.closest('input')) return;
          e.preventDefault();
          setCtxMenu({ x: Math.max(0, Math.min(window.innerWidth - 240, e.clientX)), y: Math.max(0, Math.min(window.innerHeight - 440, e.clientY)) });
        }}>
        <div className="smw-gantt-tbl" ref={tableRef} onScroll={syncScroll(chartRef)}>
          <table className="smw-tbl smw-gantt-fixed">
            <thead>
              <tr>
                <th style={{ width: 68 }}>{L.colId}</th>
                <th>{L.colName}</th>
                <th style={{ width: 44 }}>{L.colDur}</th>
                <th style={{ width: 58 }}>{L.colPct}</th>
                <th style={{ width: 96 }}>{L.colStart}</th>
                <th style={{ width: 96 }}>{L.colFinish}</th>
                <th style={{ width: 50 }}>{L.colTf}</th>
                <th style={{ width: 74 }}>{L.colPreds}</th>
              </tr>
            </thead>
            <tbody>
              {grouped.map((row) => {
                if (row.kind === 'wbs') {
                  return <tr key={row.id} className="wbs"><td colSpan={8}>{row.name}</td></tr>;
                }
                const a = row.act;
                const s = cpm && cpm.S ? cpm.S[a.id] : 0;
                const f = cpm && cpm.F ? cpm.F[a.id] : 0;
                const tf = cpm && cpm.TF ? cpm.TF[a.id] : 0;
                const isSel = selectedIds.includes(a.id);
                const isFocus = focusIds && focusIds.includes(a.id);
                const predStr = formatPredecessors(a.preds || []) || '—';
                const renderCell = (field, display) => {
                  if (editing && editing.id === a.id && editing.field === field) {
                    return (
                      <input
                        className="smw-cell-in"
                        data-testid={'smw-edit-' + a.id + '-' + field}
                        autoFocus
                        value={editVal}
                        onChange={(e) => setEditVal(e.target.value)}
                        onBlur={commitEdit}
                        onKeyDown={(e) => { if (e.key === 'Enter') commitEdit(); if (e.key === 'Escape') setEditing(null); }}
                      />
                    );
                  }
                  return display;
                };
                return (
                  <tr
                    key={a.id}
                    className={isSel ? 'sel' : isFocus ? 'focus' : ''}
                    data-testid={'smw-row-' + a.id}
                    onClick={(e) => toggleSelect(a.id, e)}
                  >
                    <td>{a.id}</td>
                    <td title={a.name} onDoubleClick={() => startEdit(a, 'name')}>{renderCell('name', a.name)}</td>
                    <td data-testid={'smw-dur-' + a.id} onDoubleClick={() => startEdit(a, 'dur')}>{renderCell('dur', `${a.dur || 0}d`)}</td>
                    <td data-testid={'smw-pct-' + a.id} onDoubleClick={() => startEdit(a, 'pct')}>{renderCell('pct', `${Number(a.pct || 0)}%`)}</td>
                    <td data-testid={'smw-start-' + a.id}>{fmtDay(startISO, s)}</td>
                    <td data-testid={'smw-finish-' + a.id}>{fmtDay(startISO, f)}</td>
                    <td>{`${tf}d`}</td>
                    <td title={predStr} onDoubleClick={() => startEdit(a, 'preds')}>{renderCell('preds', predStr)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div
          className="smw-gantt-chart"
          data-testid="smw-gantt-canvas"
          ref={chartRef} onScroll={syncScroll(tableRef)}
        >
          <div style={{ width: chartW, position: 'relative', minHeight: '100%' }}>
            <div className="smw-g-head">
              {Array.from({ length: 6 }, (_, i) => {
                const d = Math.round((span / 6) * i);
                return <div key={i} className="smw-g-tick">{fmtDay(startISO, d)}</div>;
              })}
            </div>
            <div className="smw-g-dd" style={{ left: Math.round(dd * pxPerDay) }} title={fmtDay(startISO, dd)} />
            {spotlight ? <div className="smw-g-spot" style={{ left: Math.round(dd * pxPerDay), width: Math.round(14 * pxPerDay) }} /> : null}
            {grouped.map((row) => {
              if (row.kind === 'wbs') return <div key={row.id} className="smw-g-row wbs" />;
              const a = row.act;
              const s = cpm && cpm.S ? cpm.S[a.id] : 0;
              const f = cpm && cpm.F ? cpm.F[a.id] : 0;
              const tf = cpm && cpm.TF ? cpm.TF[a.id] : 0;
              const left = Math.round(s * pxPerDay);
              const w = Math.max(6, Math.round(Math.max(1, f - s + 1) * pxPerDay));
              const pct = Math.max(0, Math.min(100, Number(a.pct || 0)));
              const isMile = a.milestone || (a.dur || 0) === 0;
              const segInfo = !isMile && hasSplitSegments(a) ? getActivitySegments(a, s, f + 1) : null;
              const onFloatPath = activeFloatPathNo && Array.isArray(floatPathIds) && floatPathIds.includes(a.id) ? String(activeFloatPathNo) : undefined;
              return (
                <div key={a.id} className={'smw-g-row' + (selectedIds.includes(a.id) ? ' sel' : focusIds?.includes(a.id) ? ' focus' : '')} data-testid={'smw-grow-' + a.id} data-float-path={onFloatPath} data-split-segments={segInfo ? String(segInfo.segments.length) : undefined} onClick={e => toggleSelect(a.id, e)} title={`${a.id} ${a.name} (${fmtDay(startISO, s)} -> ${fmtDay(startISO, f)}, TF ${tf}d)`}>
                  {isMile ? (
                    <div className="smw-g-mile" style={{ left }} />
                  ) : segInfo ? (
                    <div className="smw-g-split-wrap" data-testid={'smw-split-bar-' + a.id}>
                      {segInfo.segments.map((seg, sIdx) => (
                        <div
                          key={sIdx}
                          className={'smw-g-split-seg' + (tf <= 0 ? ' crit' : '')}
                          data-testid={'smw-split-seg-' + a.id + '-' + sIdx}
                          style={{ left: Math.round(seg.start * pxPerDay), width: Math.max(6, Math.round(Math.max(1, seg.finish - seg.start) * pxPerDay)) }}
                        />
                      ))}
                      {segInfo.gaps.map((g) => (
                        <div
                          key={g.index}
                          className="smw-g-split-gap"
                          data-testid={'smw-split-gap-' + a.id + '-' + g.index}
                          style={{ left: Math.round(g.from * pxPerDay), width: Math.max(4, Math.round(g.widthDays * pxPerDay)) }}
                        />
                      ))}
                    </div>
                  ) : (
                    <div className={'smw-g-bar' + (tf <= 0 ? ' crit' : '')} style={{ left, width: w }}>
                      {pct > 0 ? <div className="smw-g-act" style={{ width: pct + '%' }} /> : null}
                    </div>
                  )}
                  {showBl && a.blStart != null ? (
                    <div className="smw-g-bl" style={{ left: Math.round(a.blStart * pxPerDay), width: Math.max(4, Math.round(Math.max(1, (a.blFinish - a.blStart + 1)) * pxPerDay)) }} />
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {ctxMenu ? (
        <div className="smw-ctx" style={{ left: ctxMenu.x, top: ctxMenu.y }} data-testid="smw-gantt-ctx">
          <button type="button" onClick={() => { setStylePop(true); setCtxMenu(null); }}>{L.stylePrefix} {preset.shortLabel}</button>
          {SIMPLE_SCALE.map(([k, z]) => (
            <button key={k} type="button" data-testid={'smw-gantt-scale-' + k} onClick={() => { setZoom(z); setCtxMenu(null); }}>{(zoom === z ? '✓ ' : '') + tr('gs.z.' + k)}</button>
          ))}
          <button type="button" onClick={() => { setShowBl(v => !v); setCtxMenu(null); }}>{(showBl ? '✓ ' : '') + L.blBars}</button>
          <button type="button" onClick={() => { setSpotlight(v => !v); setCtxMenu(null); }}>{(spotlight ? '✓ ' : '') + L.progSpot}</button>
          <button type="button" onClick={() => { setSkin(skin === 'classic' ? 'modern' : 'classic'); }}>{`${L.switchSkin} (${skin === 'classic' ? L.modern : L.classic})`}</button>
          <button type="button" onClick={() => { onScheduleF9(); setCtxMenu(null); }}>{L.schedF9Wasm}</button>
        </div>
      ) : null}
    </div>
  );
}
