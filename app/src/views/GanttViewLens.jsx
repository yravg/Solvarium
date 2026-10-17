// The Gantt toolbar View lens: Spider's Level / Structure / Layout strip as one button that reads the current view ("WBS · L3 · Planner (CPM)")
// and opens one popover (expand to level, row structure + Group & sort, searchable layouts with Save / Save as / Default, Manage = the F20 window for
// publish / import / export). It replaces the inline F20 Layout and Level combos on the tool row; the scale stays its own button.
import React from 'react';
import { createPortal } from 'react-dom';
import { tr } from '../i18n/index.js';
import { G } from '../workspace/shell/glyphs.jsx';
import { normalizeSettings } from '../analysis/gantt/settings.js';
import { structuresAvailable } from '../analysis/gantt/filters.js';
import { lensModel } from '../analysis/gantt/viewLens.js';

const hd = { font: '500 9.5px/1.3 var(--font-mono)', letterSpacing: '.1em', textTransform: 'uppercase', color: 'var(--muted)', padding: '6px 8px 4px' };

export default function GanttViewLens({ v, app }) {
  const [open, setOpen] = React.useState(false), [q, setQ] = React.useState(''), [pos, setPos] = React.useState(null);
  const btn = React.useRef(null), pop = React.useRef(null);
  React.useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (!(pop.current && pop.current.contains(e.target)) && !(btn.current && btn.current.contains(e.target))) setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') { setOpen(false); if (btn.current) btn.current.focus(); } };
    document.addEventListener('mousedown', away); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [open]);
  const gt = app.state.gantt || {}, gs = normalizeSettings(gt);
  const m = lensModel({ keys: app._gtKeys || [], structure: gs.structure, wbsOn: gs.structure !== 'wbs' || gt.wbs !== false, avail: app.project ? structuresAvailable(app.project) : {},
    expandLevel: gs.expandLevel, collapsed: gs.collapsed, layouts: v.gtLayoutOpts || [], layoutId: v.gtLayoutId, query: q });
  const stLabel = m.wbsOn ? tr('gs.st.' + m.structure) : tr('ws.gt.lens_none');
  const lvLabel = m.level === 'all' ? tr('ws.gt.lens_all') : m.level != null ? tr('ws.gt.lens_lv', { n: m.level }) : null;
  const summary = [stLabel, m.depth ? lvLabel : null, m.layout ? m.layout.label : null].filter(Boolean);
  const toggle = () => {
    if (!open && btn.current) { const r = btn.current.getBoundingClientRect(); setPos({ left: Math.max(8, Math.min(r.left, window.innerWidth - 560)), top: r.bottom + 4 }); }
    setQ(''); setOpen(o => !o);
  };
  const setLevel = (n) => (n === 'all' ? app.setState(s => ({ gantt: { ...(s.gantt || {}), collapsed: {}, expandLevel: null } })) : v.gtCollapseCmd({ level: n }));
  const setStruct = (k) => app.setState(s => ({ gantt: { ...(s.gantt || {}), structure: k === 'none' ? 'wbs' : k, wbs: k !== 'none', expandLevel: null, collapsed: {} } }));
  const chip = (key, on, label, onClick, testid) => <button key={key} type="button" className={on ? 'on' : ''} aria-pressed={on ? 'true' : 'false'} data-testid={testid} onClick={onClick}>{label}</button>;
  const item = { display: 'flex', alignItems: 'center', gap: 8, width: '100%', minHeight: 30, padding: '0 8px', border: 0, borderRadius: 7, background: 'none', font: '500 12px var(--font-sans)', color: 'var(--text)', cursor: 'pointer', textAlign: 'start' };
  return (
    <>
      <button ref={btn} type="button" className={'btn' + (open ? ' on' : '')} data-testid="gantt-view-lens" aria-haspopup="dialog" aria-expanded={open ? 'true' : 'false'} title={tr('ws.gt.lens')} aria-label={tr('ws.gt.lens') + ': ' + summary.join(', ')} onClick={toggle} style={{ maxWidth: 300 }}>
        <G n="tree" s={14} />
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{summary.join(' · ')}</span>
        <G n={open ? 'chevu' : 'chevd'} s={11} />
      </button>
      {open && pos ? createPortal(
        <div ref={pop} role="dialog" aria-label={tr('ws.gt.lens')} data-testid="gantt-view-pop" className="export-menu" style={{ position: 'fixed', left: pos.left, top: pos.top, right: 'auto', width: 540, maxHeight: 'min(520px, 80vh)', zIndex: 300, display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', gap: 0, padding: 0 }}>
          <div style={{ padding: 8, borderInlineEnd: '1px solid var(--line)', display: 'flex', flexDirection: 'column', gap: 4 }}>
            {m.depth ? (
              <>
                <div style={hd}>{tr('ws.gt.lens_level')}</div>
                <div className="seg" role="group" aria-label={tr('ws.gt.lens_level')} style={{ alignSelf: 'flex-start', marginInlineStart: 8, flexWrap: 'wrap' }}>
                  {m.levels.map(n => chip(n, m.level === n, String(n), () => setLevel(n), 'gantt-level-' + n))}
                  {chip('all', m.level === 'all', tr('ws.gt.lens_all'), () => setLevel('all'), 'gantt-level-all')}
                </div>
              </>
            ) : null}
            <div style={hd}>{tr('ws.gt.lens_struct')}</div>
            <div role="radiogroup" aria-label={tr('ws.gt.lens_struct')}>
              {[...m.structures, ...(m.structures.includes('wbs') ? ['none'] : [])].map(k => {
                const on = k === 'none' ? !m.wbsOn : m.wbsOn && m.structure === k;
                return <button key={k} type="button" role="radio" aria-checked={on ? 'true' : 'false'} data-testid={'gantt-lens-st-' + k} onClick={() => setStruct(k)} style={{ ...item, ...(on ? { background: 'var(--accent-soft)', color: 'var(--accent-2)', fontWeight: 600 } : null) }}>{k === 'none' ? tr('ws.gt.lens_none') : tr('gs.st.' + k)}</button>;
              })}
            </div>
            {v.gtGroupOpen ? <button type="button" className="btn" data-testid="gantt-group-sort" onClick={() => { setOpen(false); v.gtGroupOpen(); }} style={{ alignSelf: 'flex-start', marginInlineStart: 8, marginTop: 4 }}><G n="sort" s={13} />{tr('ws.gt.group_sort')}</button> : null}
          </div>
          <div style={{ padding: 8, display: 'flex', flexDirection: 'column', gap: 4, minHeight: 0 }}>
            <div style={hd}>{tr('ws.gt.lens_layout')}</div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, height: 30, margin: '0 4px 4px', padding: '0 8px', border: '1px solid var(--line-2)', borderRadius: 8, background: 'var(--card)' }}>
              <G n="search" s={13} />
              <input type="search" autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder={tr('ws.gt.lens_search')} aria-label={tr('ws.gt.lens_search')} data-testid="gantt-lens-search" style={{ border: 0, outline: 0, background: 'none', flex: 1, minWidth: 0, font: '400 12px var(--font-sans)', color: 'var(--text)' }} />
            </label>
            <div role="listbox" aria-label={tr('ws.gt.lens_layout')} style={{ overflow: 'auto', minHeight: 0, flex: 1 }}>
              {m.layouts.length ? m.layouts.map(l => {
                const on = l.id === v.gtLayoutId;
                return <button key={l.id} type="button" role="option" aria-selected={on ? 'true' : 'false'} title={l.title || l.label} data-testid={'gantt-lens-lay-' + l.id} onClick={() => { v.gtLayoutPick(l.id); setOpen(false); }} style={{ ...item, ...(on ? { background: 'var(--accent-soft)', color: 'var(--accent-2)', fontWeight: 600 } : null) }}>{l.label}</button>;
              }) : <div role="status" style={{ padding: '6px 8px', fontSize: 12, color: 'var(--muted)' }}>{tr('ws.gt.lens_nomatch')}</div>}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, paddingTop: 6, borderTop: '1px solid var(--line)' }}>
              {v.gtLayoutMine ? <button type="button" className="btn sm" data-testid="gantt-lens-save" onClick={v.gtLayoutSave}>{tr('ws.gt.lens_save')}</button> : null}
              {v.gtLayoutSaveNew ? <button type="button" className="btn sm" data-testid="gantt-lens-saveas" onClick={v.gtLayoutSaveNew}>{tr('ws.gt.lens_saveas')}</button> : null}
              {v.gtLayoutReset ? <button type="button" className="btn sm" data-testid="gantt-lens-reset" onClick={() => { v.gtLayoutReset(); setOpen(false); }}>{tr('ws.gt.lens_reset')}</button> : null}
              {app.wsOpen ? <button type="button" className="btn sm ghost" data-testid="gantt-lens-manage" onClick={() => { setOpen(false); app.wsOpen('F20'); }}>{tr('ws.f20.manage')}</button> : null}
            </div>
          </div>
        </div>, document.body) : null}
    </>
  );
}
