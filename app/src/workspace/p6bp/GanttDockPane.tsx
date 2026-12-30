import '../../views/nativeScheduleTheme.css';
import React, { useState, useMemo } from 'react';
import { selectedIds } from '../shell/adapter.js';

export interface GanttDockPaneProps {
  app?: Record<string, any> | null;
}

export default function GanttDockPane({ app }: GanttDockPaneProps) {
  const project = (app && app.project) || { activities: [] };
  const api = app && app.wsApi ? app.wsApi() : null;
  const sel: string[] = selectedIds(app);
  const [pxPerDay, setPxPerDay] = useState(14);
  const [filterText, setFilterText] = useState('');

  const cpm: Record<string, any> = useMemo(() => {
    try { return api && api.cpm ? api.cpm() : {}; } catch { return {}; }
  }, [api, project]);

  const rows: any[] = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    return (project.activities || []).filter((a: any) => !q || String(a.id).toLowerCase().includes(q) || String(a.name || '').toLowerCase().includes(q)).slice(0, 120);
  }, [project, filterText]);

  const maxDay = useMemo(() => {
    let m = Number(cpm && cpm.makespan) || 20;
    for (const a of rows) {
      const f = Number((cpm.EF && cpm.EF[a.id]) ?? (cpm.F && cpm.F[a.id]) ?? Number(a.dur || 0));
      if (f > m) m = f;
    }
    return Math.max(10, m + 2);
  }, [rows, cpm]);

  const rowH = 22;
  const chartW = Math.max(320, maxDay * pxPerDay);
  const chartH = Math.max(80, rows.length * rowH + 24);
  const dataDate = Number(project.dataDate || 0);

  return (
    <div className="p6w3-pane native-schedule" data-testid="p6bp-gantt-pane" style={{ display: 'flex', flexDirection: 'column', height: '100%', minWidth: 0, overflow: 'hidden', background: 'var(--surface)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 8px', borderBottom: '1px solid var(--line)' }}>
        <strong style={{ color: 'var(--text)' }}>Bottom Gantt Chart</strong>
        <input
          type="text"
          value={filterText}
          onChange={(e) => setFilterText(e.target.value)}
          placeholder="Filter bars..."
          aria-label="Filter bottom gantt"
          data-testid="p6bp-gantt-filter"
          style={{ minWidth: 110 }}
        />
        <button type="button" className="btn sm ghost" onClick={() => setPxPerDay((p) => Math.max(6, p - 4))} data-testid="p6bp-gantt-zoom-out">−</button>
        <button type="button" className="btn sm ghost" onClick={() => setPxPerDay((p) => Math.min(40, p + 4))} data-testid="p6bp-gantt-zoom-in">+</button>
        <span style={{ marginLeft: 'auto', color: 'var(--muted)' }}>{rows.length} bars · {pxPerDay}px/d</span>
      </div>
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', display: 'flex' }}>
        <div style={{ width: 150, flex: 'none', borderRight: '1px solid var(--line)' }}>
          <div className="schedule-dock-head" style={{ height: 20, padding: '2px 6px', borderBottom: '1px solid var(--line)', color: 'var(--muted)' }}>Activity</div>
          {rows.map((a) => (
            <div
              key={a.id}
              data-selected={sel.includes(String(a.id))}
              onClick={() => api && api.select && api.select([String(a.id)])}
              style={{ height: rowH, padding: '2px 6px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', cursor: 'pointer', background: sel.includes(String(a.id)) ? 'var(--track)' : undefined, color: 'var(--text)' }}
            >
              <span style={{ fontFamily: 'var(--font-mono)', marginRight: 6 }}>{a.id}</span>
              {a.name}
            </div>
          ))}
        </div>
        <div style={{ flex: 1, minWidth: 0, overflowX: 'auto' }}>
          <svg width={chartW} height={chartH} role="img" aria-label="Bottom dock Gantt chart" data-testid="p6bp-gantt-svg">
            <line x1={dataDate * pxPerDay} y1={0} x2={dataDate * pxPerDay} y2={chartH} stroke="var(--schedule-date, var(--accent))" strokeWidth="1.5" strokeDasharray="3 2" />
            {rows.map((a, i) => {
              const s = Number((cpm.ES && cpm.ES[a.id]) ?? (cpm.S && cpm.S[a.id]) ?? 0);
              const d = Math.max(1, Number(a.dur || 0));
              const tf = Number((cpm.TF && cpm.TF[a.id]) ?? 0);
              const y = 22 + i * rowH + 4;
              const x = s * pxPerDay;
              const w = Math.max(4, d * pxPerDay);
              const isSel = sel.includes(String(a.id));
              return (
                <g key={a.id} onClick={() => api && api.select && api.select([String(a.id)])} style={{ cursor: 'pointer' }}>
                  <rect
                    x={x}
                    y={y}
                    width={w}
                    height={12}
                    rx={2}
                    fill={tf <= 0 ? 'var(--bad-ink)' : 'var(--accent)'}
                    stroke={isSel ? 'var(--ink)' : 'none'}
                    strokeWidth={isSel ? 1.5 : 0}
                    data-testid={'p6bp-gantt-bar-' + a.id}
                  />
                </g>
              );
            })}
          </svg>
        </div>
      </div>
    </div>
  );
}
