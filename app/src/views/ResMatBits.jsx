// Expandable rows of the Resource Gantt and the Material Gantt (Spider style): a resource or material is a parent row, the activities that use it are
// its indented child rows (blue text, light cyan tint) with their own numbers and bar. Dumb renderers of the rows built by analysis/gantt/resourceRows.js
// and materialRows.js; the keyboard model is expandRows.js treeAction. GanttTab.jsx mounts them in its resource / material branch only.
import React from 'react';
import { SavedDisclosure } from './SavedRibbon.tsx';
import { SavedObjectBars, savedRowRule, savedChartRule } from './SavedObjectBars.tsx';
import { tr } from '../i18n/index.js';
import { G } from '../workspace/shell/glyphs.jsx';
import { MG, treeAction } from '../analysis/gantt/expandRows.ts';

const mono = "var(--font-mono, 'IBM Plex Mono', monospace)";
const Ctx = React.createContext({ act: null, setAct() {} });
const LINE = '1px solid var(--line, #E5E5E5)', RULE = '2px solid var(--line-2, #D4D4D4)';

/** The tree around the rows: ARIA treegrid, keyboard (Up / Down / Home / End, Right / Left, + / -, Enter, Space) and the roving tab stop. Plain children while the switch is off. */
export function ResTree({ v, children }) {
  const x = v.gtResX, [act, setAct] = React.useState(null);
  if (!x || !x.tree) return children;
  const rows = v.gtResRows.filter(r => !r.isDept), cur = rows.some(r => r.key === act) ? act : rows.length ? rows[0].key : null;
  const onKeyDown = (e) => {
    const el = e.target.closest && e.target.closest('[data-rxrow]'); if (!el) return;
    if (e.target.tagName === 'BUTTON' && (e.key === 'Enter' || e.key === ' ')) return; // the button's own click
    const a = treeAction(rows, rows.findIndex(r => r.key === el.dataset.rxrow), e); if (!a) return;
    e.preventDefault();
    if (a.focus != null) { const n = e.currentTarget.querySelector('[data-rxrow="' + CSS.escape(rows[a.focus].key) + '"]'); if (n) n.focus(); } else if (a.toggle != null) rows[a.toggle].onToggle();
    else if (a.open != null) rows[a.open].onReveal(); else if (a.select != null) rows[a.select].onSelect();
  };
  return (
    <Ctx.Provider value={{ act: cur, setAct }}>
      <div role="treegrid" data-testid="rx-tree" aria-label={x.treeLabel} aria-description={x.hint} aria-rowcount={rows.length} onKeyDown={onKeyDown}>{children}</div>
    </Ctx.Provider>
  );
}

/** Attributes of one tree row (role, level, state, roving tab stop, click selects, double-click shows the activity). */
function useRow(rr) {
  const { act, setAct } = React.useContext(Ctx);
  return { 'data-rxrow': rr.key, role: 'row', 'aria-level': rr.level, 'aria-expanded': rr.expandable ? !!rr.open : undefined, 'aria-selected': rr.onSelect ? !!rr.selected : undefined,
    tabIndex: act === rr.key ? 0 : -1, onFocus: (e) => { if (e.target === e.currentTarget) setAct(rr.key); }, onClick: rr.onSelect || undefined, onDoubleClick: rr.onReveal || undefined };
}

/** The open / close button of a parent row (the mouse way; the keyboard acts on the row). Nothing for a row that has no children. */
export function Expander({ rr, saved = false, native = false }) {
  if (!rr.expandable) return null;
  const label = tr(rr.open ? 'ws.gt.rx_collapse' : 'ws.gt.rx_expand', { name: rr.name });
  return <button type="button" tabIndex={-1} data-testid="rx-toggle" aria-expanded={!!rr.open} aria-label={label} title={label} onClick={(e) => { e.stopPropagation(); rr.onToggle(); }}
    style={{ ...(native ? {position:'absolute', inset:0, height:'100%',width:'100%'} : {width:16,height:16}), flex: 'none', padding: 0, marginInlineEnd: native ? 0 : 4, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', border: 0, borderRadius: 3, background: 'transparent', color: 'inherit', cursor: 'pointer' }}>{native ? <SavedDisclosure open={!!rr.open}/> : saved ? (rr.open ? '−' : '+') : <G n={rr.open ? 'chevd' : 'chevr'} s={11} />}</button>;
}

/** The "show in the Activity Gantt" button of a child row. */
function Reveal({ rr }) {
  if (!rr.onReveal) return null;
  const label = tr('ws.gt.rx_reveal');
  return <button type="button" tabIndex={-1} data-testid="rx-reveal" aria-label={label} title={label} onClick={(e) => { e.stopPropagation(); rr.onReveal(); }}
    style={{ flex: 'none', width: 16, height: 16, padding: 0, marginInlineStart: 4, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', border: 0, borderRadius: 3, background: 'transparent', color: 'inherit', cursor: 'pointer' }}><G n="gantt" s={11} /></button>;
}

/** The parent resource row of the Resource Gantt: today's markup, wrapped as a tree row only when it has children. */
export function RxRow({ rr, v, children }) {
  const attrs = useRow(rr);
  if (!rr.expandable) return children;
  return <div {...attrs} data-testid="rx-parent" style={{ width: v.gtTotalW }}>{children}</div>;
}

const bars = (rr, bg, w, saved, lead) => (
  <div role="gridcell" aria-label={rr.tip} style={{ width: w, flex: 'none', position: 'relative', borderBottom: saved ? savedChartRule : LINE, background: bg }}>
    {saved ? <SavedObjectBars row={rr} lead={lead} /> : rr.segs.map((s, i) => <div key={i} data-testid="rx-seg" style={{ position: 'absolute', left: s.x, width: s.w, top: Math.round((rr.h - 10) / 2), height: 10, borderRadius: 2, background: s.color, zIndex: 2 }} />)}
  </div>
);
const sticky = (v, td, bg, extra) => ({ dir: td, 'data-gt-table': '1', role: 'gridcell', style: { position: v.gtStick === false ? 'relative' : 'sticky', left: 0, zIndex: 20, width: v.gtTableW, flex: 'none', display: 'flex', alignItems: 'center', background: bg, borderRight: RULE, borderBottom: LINE, ...(v.gtObjectCells && savedRowRule), boxSizing: 'border-box', ...extra } });
const cell = (w, children, extra) => <span style={{ width: w, flex: 'none', padding: '0 6px', textAlign: 'end', fontFamily: mono, fontSize: 10, boxSizing: 'border-box', overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis', ...extra }}>{children}</span>;

/** A child row of the Resource Gantt: one activity of the resource above (its units, hours, duration and cost, its own bar). */
export function ResChildRow({ v, rr, td, saved }) {
  const attrs = useRow(rr), bg = saved ? rr.rowBg : rr.selected ? 'var(--accent-soft, rgba(10,116,115,.14))' : MG.childBg, ink = { color: MG.childText };
  return (
    <div {...attrs} data-testid="gantt-res-child" title={rr.tip} style={{ display: 'flex', width: v.gtTotalW, height: rr.h, cursor: 'pointer' }}>
      <div {...sticky(v, td, bg)}>
        {saved || <>
        <span style={{ width: v.gtResNameW, flex: 'none', display: 'flex', alignItems: 'center', padding: '0 6px 0 30px', boxSizing: 'border-box', minWidth: 0, ...ink }}>
          <span style={{ minWidth: 0, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 11 }}>{rr.name}</span><Reveal rr={rr} />
        </span>
        {cell(v.gtCapW, rr.cap, ink)}{cell(v.gtPeakW, rr.peak, { ...ink, fontWeight: 600 })}{cell(v.gtOverW, rr.over, ink)}
        {cell(v.gtQtyW, rr.qty, ink)}{cell(v.gtRdurW, rr.rdur, ink)}{cell(v.gtCostW, rr.cost, ink)}<span style={{ width: v.gtUtilW, flex: 'none' }} />
        </>}
      </div>
      {bars(rr, saved ? "transparent" : bg, v.gtChartW, saved, v.gtLead)}
    </div>
  );
}

/** A row of the Material Gantt grid: Level, Name, Code and the eleven number columns (the widths follow the header). kind: root | mat | act | deliv. */
export function MatGridRow({ v, rr, td, saved }) {
  const attrs = useRow(rr), W = v.gtHeadCols.map(c => c.w), child = rr.level === 3;
  const bg = saved ? rr.kind === 'root' ? '#f8edc9' : child ? '#ffffe1' : '#fff' : rr.selected ? 'var(--accent-soft, rgba(10,116,115,.14))' : child ? MG.childBg : rr.kind === 'root' ? MG.rootBg : 'var(--panel, #FFFFFF)', ink = { color: child ? MG.childText : 'var(--text, #171717)', fontWeight: child ? 400 : 600 };
  return (
    <div {...attrs} data-testid={'gantt-mat-' + rr.kind} title={rr.tip} style={{ display: 'flex', width: v.gtTotalW, height: rr.h, cursor: rr.onSelect ? 'pointer' : undefined }}>
      <div {...sticky(v, td, bg)}>
        {saved || <>
        {cell(W[0], rr.lvl, { textAlign: 'center', ...ink })}
        <span style={{ width: W[1], flex: 'none', display: 'flex', alignItems: 'center', padding: '0 6px', paddingInlineStart: 6 + (rr.level - 1) * 14, boxSizing: 'border-box', minWidth: 0, ...ink }}>
          <Expander rr={rr} /><span style={{ minWidth: 0, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 11 }}>{rr.name}</span><Reveal rr={rr} />
        </span>
        {cell(W[2], rr.code, { textAlign: 'center', ...ink })}
        {v.gtHeadCols.slice(3).map(c => <React.Fragment key={c.k}>{cell(c.w, rr.cells[c.k.slice(2)] || '', ink)}</React.Fragment>)}
        </>}
      </div>
      {bars(rr, saved ? 'transparent' : bg, v.gtChartW, saved, v.gtLead)}
    </div>
  );
}

/** Toolbar part: the switch "Show activities under resources / materials", and Expand all / Collapse all while the rows are expandable. */
export function ResXTools({ v }) {
  const x = v.gtResX; if (!x) return null;
  const split = x.kind === 'mat' ? ((v.gtResRows || []).find(r => r.kind === 'root') || {}).split : null;
  return (
    <>
      <button type="button" role="switch" aria-checked={x.on} className={'btn' + (x.on ? ' on' : '')} data-testid="rx-switch" title={x.help} onClick={x.onToggle}>{x.label}</button>
      {split ? <button type="button" role="switch" aria-checked={split.mode === 'spider'} className={'btn' + (split.mode === 'spider' ? ' on' : '')} data-testid="mat-split-switch" title={tr('ws.gt.mat_split_help')} onClick={split.onToggle}>{tr('ws.gt.mat_split')}</button> : null}
      {x.tree ? <button type="button" className="btn" data-testid="rx-expand-all" title={tr('ws.gt.rx_expand_all')} aria-label={tr('ws.gt.rx_expand_all')} onClick={x.expandAll}><G n="plus" s={14} /></button> : null}
      {x.tree ? <button type="button" className="btn" data-testid="rx-collapse-all" title={tr('ws.gt.rx_collapse_all')} aria-label={tr('ws.gt.rx_collapse_all')} onClick={x.collapseAll}><G n="minus" s={14} /></button> : null}
    </>
  );
}
