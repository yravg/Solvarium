// F06 "Select fields": the body of the Gantt column chooser (views/GanttTab.jsx). The fields are the Spider float / drag / criticality columns
// (analysis/gantt/spiderCols.js); this adds the search box, the group filter, Spider's alternative names and Ins / Del, over the same items.
import React from 'react';
import { tr } from '../i18n/index.js';
import { SPIDER_COLS } from '../analysis/gantt/spiderCols.js';
import { COL_GROUPS, COL_ALT, GROUP_ORDER, filterChooser } from '../workspace/logic/colChooser.js';

const mono = "var(--font-mono)";

export default function GanttColChooser({ c }) {
  const [q, setQ] = React.useState(''), [group, setGroup] = React.useState(''), [alt, setAlt] = React.useState(false);
  // the TF column is always in the table: shown ticked and locked, as the board lists it
  const all = [{ key: 'tf', label: tr(SPIDER_COLS.tf.label), title: tr(SPIDER_COLS.tf.title), on: true, locked: true, onClick: () => {} }, ...c.items]
    .map(it => ({ ...it, group: COL_GROUPS[it.key] || '', alt: COL_ALT[it.key] || '' }));
  const items = filterChooser(all.map(it => ({ ...it, searchTitle: it.title })), { query: q, group });
  const rows = [];
  let last = null;
  for (const it of items) {
    if (it.group !== last) { last = it.group; rows.push({ head: it.group }); }
    rows.push(it);
  }
  const key = (it) => (e) => {
    if (it.locked) return;
    if (e.key === 'Insert' && !it.on) { e.preventDefault(); it.onClick(); } else if (e.key === 'Delete' && it.on) { e.preventDefault(); it.onClick(); }
  };
  return (
    <>
      <div className="menu-hd">{tr('ws.f06.ch_title')}</div>
      <div style={{ display: 'flex', gap: 6, padding: '2px 10px 6px' }}>
        <input type="search" data-testid="gt-cols-search" value={q} onChange={e => setQ(e.target.value)} placeholder={tr('ws.f06.ch_search')} aria-label={tr('ws.f06.ch_search')} style={{ flex: 1, minWidth: 0, font: 'inherit', fontSize: 11.5, padding: '3px 6px', border: '1px solid var(--line-2)', borderRadius: 5, background: 'var(--surface)' }} />
        <select data-testid="gt-cols-group" value={group} onChange={e => setGroup(e.target.value)} aria-label={tr('ws.f06.ch_group')} style={{ font: 'inherit', fontSize: 11.5, padding: '3px 4px', border: '1px solid var(--line-2)', borderRadius: 5, background: 'var(--surface)' }}>
          <option value="">{tr('ws.f06.ch_group_all')}</option>
          {GROUP_ORDER.map(g => <option key={g} value={g}>{tr('ws.f06.grp_' + g)}</option>)}
        </select>
      </div>
      {rows.map(it => it.head !== undefined ? (
        <div key={'h' + it.head} data-testid={'gt-cols-grp-' + it.head} style={{ padding: '4px 10px 1px', fontFamily: mono, fontSize: 9, letterSpacing: '.1em', color: 'var(--ink-muted)', textTransform: 'uppercase' }}>{tr('ws.f06.grp_' + it.head)}</div>
      ) : (
        <label key={it.key} className="export-item" data-testid={'gt-col-' + it.key} title={it.title} style={{ display: 'flex', gap: 8, alignItems: 'center', cursor: it.locked ? 'default' : 'pointer' }}>
          <input type="checkbox" checked={it.on} disabled={it.locked} onChange={it.onClick} onKeyDown={key(it)} />
          <span>{it.label}</span>
          <span data-testid={'gt-col-alt-' + it.key} style={{ marginInlineStart: 'auto', fontFamily: mono, fontSize: 9, color: 'var(--muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 140 }}>{alt ? it.alt || it.title : it.title}</span>
        </label>
      ))}
      {!rows.length ? <div data-testid="gt-cols-none" style={{ padding: '6px 10px', fontSize: 11.5, color: 'var(--muted)' }}>{tr('ws.f06.ch_none')}</div> : null}
      <label className="export-item" style={{ display: 'flex', gap: 8, alignItems: 'center', cursor: 'pointer' }}>
        <input type="checkbox" data-testid="gt-cols-alt" checked={alt} onChange={e => setAlt(e.target.checked)} />
        <span>{tr('ws.f06.ch_alt')}</span>
        <span style={{ marginInlineStart: 'auto', fontFamily: mono, fontSize: 9, color: 'var(--muted)' }}>{tr('ws.f06.ch_hint')}</span>
      </label>
      <div style={{ padding: '6px 10px 2px', fontFamily: mono, fontSize: 9, letterSpacing: '.1em', color: 'var(--ink-muted)' }}>{tr('spider.dragcal_hd')}</div>
      <div className="seg" style={{ margin: '0 10px 6px' }} data-testid="gt-dragcal">
        {c.dragCals.map(d => <button key={d.key} type="button" className={'pill' + (d.on ? ' on' : '')} data-testid={'gt-dragcal-' + d.key} onClick={d.onClick}>{d.label}</button>)}
      </div>
      <button type="button" className="export-item" data-testid="gt-cols-reset" onClick={c.onReset}>{tr('spider.columns_reset')}</button>
    </>
  );
}
