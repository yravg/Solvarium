// P6BP-162: the Remaining Labor Units date grid under the Gantt rows. One row per drawn Gantt row (WBS bands carry the roll-up),
// one column per day / week / month period of the Gantt timescale, in the same scroll container so rows and scale stay together.
// The numbers come from the plan on screen: the Spider plan while the Spider profile is active, else the AIRL resource-levelled
// plan (the one on screen, else one Level pass with the app's options). Plain CPM dates are never used.
import React from 'react';
import { tr } from '../../i18n/index.js';
import { remainingLaborGrid } from './remainingGrid.js';

const mono = 'var(--font-mono)';
const show = (v) => (v > 0 ? (Number.isInteger(v) ? String(v) : String(Math.round(v * 100) / 100)) : '');
const unitOf = (ppd) => (ppd >= 14 ? 'day' : ppd >= 4 ? 'week' : 'month');

function planFor(app) {
  let dd = null;
  try { dd = app.displayData ? app.displayData() : null; } catch (e) { dd = null; }
  if (!dd) return null;
  if (app.spiderDisplay) {
    const sd = app.spiderDisplay(dd); // the Spider RSC plan, or the Spider CPM plan, when that profile is on
    if (sd) return sd.kind === 'rsc' || dd.kind === 'cpm' ? dd : app.cpmForView() || dd;
  }
  if (app.leveled) return app.leveled; // the AIRL resource-levelled plan in hand
  if (dd.kind === 'airl') return dd;
  if (!app.safeLevel || !app.project || app.project.activities.length >= 2000) return null; // shortcut: above 2,000 activities without a level run the pane stays off
  try { return app.safeLevel(); } catch (e) { return null; }
}

export default function RemainingGrid({ app, v, rows }) {
  const project = app.project;
  const ppd = Math.max(0.2, +v.gtPpdValue || 1), unit = unitOf(ppd);
  const plan = React.useMemo(() => planFor(app), [app, project, app.leveled, app.state && app.state.display, app.state && app.state.calcRev, app.state && app.state.editRev]);
  const day0 = app.startUTC ? app.startUTC() : 0;
  const grid = React.useMemo(() => (plan && project ? remainingLaborGrid(project, plan, { unit, dataDay: project.dataDate | 0, day0 }) : null), [project, plan, unit, day0]);
  if (!grid || !grid.periods.length) return null;
  const head = <div style={{ display: 'flex', width: v.gtTotalW, height: 22, flex: 'none' }}>
    <div data-testid="gt-remain-head" style={{ position: 'sticky', left: 0, zIndex: 21, width: v.gtTableW, flex: 'none', display: 'flex', alignItems: 'center', gap: 6, paddingInlineStart: 10, boxSizing: 'border-box', background: 'var(--card-2)', borderRight: '2px solid #D4D4D4', borderTop: '1px solid var(--line-2)', borderBottom: '1px solid var(--line-2)', fontFamily: mono, fontSize: 9.5, letterSpacing: '.06em', color: 'var(--muted)', whiteSpace: 'nowrap', overflow: 'hidden' }}>
      <b style={{ color: 'var(--text)' }}>{tr('ws.p6bp162.title')}</b><span>{tr('ws.p6bp162.per_' + unit)}</span>
    </div>
    <div style={{ width: v.gtChartW, flex: 'none', position: 'relative', background: 'var(--card-2)', borderTop: '1px solid var(--line-2)', borderBottom: '1px solid var(--line-2)', overflow: 'hidden' }}>
      {grid.periods.map(p => {
        const w = (p.end - p.start) * ppd;
        return w >= 40 ? <span key={p.key} style={{ position: 'absolute', left: p.start * ppd, top: 0, bottom: 0, width: w, boxSizing: 'border-box', paddingInlineStart: 4, display: 'flex', alignItems: 'center', borderInlineStart: '1px solid var(--line-2)', fontFamily: mono, fontSize: 9.5, color: 'var(--muted)', whiteSpace: 'nowrap', overflow: 'hidden' }}>{v.gtTlFmt(p.start)}</span> : null;
      })}
    </div>
  </div>;
  return (
    <section data-testid="gt-remain-grid" aria-label={tr('ws.p6bp162.title')} style={{ width: v.gtTotalW }}>
      {head}
      {rows.map(r => {
        const nums = r.isGroup ? grid.bands[r.gKey] : r.isAct ? grid.rows[r.aid] : null;
        const bg = r.band ? r.band.bg : 'var(--panel)';
        const label = r.isGroup ? r.gName : r.isAct ? [r.id, r.name].filter(Boolean).join('  ') : r.label || '';
        return (
          <div key={r.key} data-testid={'gt-remain-row-' + r.key} style={{ display: 'flex', width: v.gtTotalW, height: r.h, flex: 'none' }}>
            <div style={{ position: 'sticky', left: 0, zIndex: 20, width: v.gtTableW, flex: 'none', display: 'flex', alignItems: 'center', paddingInlineStart: 10 + (r.lvl || 0) * 12, boxSizing: 'border-box', background: bg, borderRight: '2px solid #D4D4D4', borderBottom: '1px solid #F0F0F0', fontFamily: mono, fontSize: 9.5, color: r.band ? r.band.ink : 'var(--muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{label}</div>
            <div style={{ width: v.gtChartW, flex: 'none', position: 'relative', background: r.band ? r.band.bg + '2E' : 'var(--panel)', borderBottom: '1px solid #F0F0F0' }}>
              {grid.periods.map((p, i) => {
                const w = (p.end - p.start) * ppd;
                return <span key={p.key} style={{ position: 'absolute', left: p.start * ppd, top: 0, bottom: 0, width: w, boxSizing: 'border-box', paddingInlineEnd: 4, display: 'flex', alignItems: 'center', justifyContent: 'flex-end', borderInlineStart: '1px solid var(--line)', fontFamily: mono, fontSize: 10, color: r.band ? r.band.ink : 'var(--text-2)', whiteSpace: 'nowrap', overflow: 'hidden' }}>{show(nums ? nums[i] || 0 : 0)}</span>;
              })}
            </div>
          </div>
        );
      })}
    </section>
  );
}
