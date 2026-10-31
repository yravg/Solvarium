import React from 'react';
import { tr } from '../i18n/index.js';
import * as DC from '../workspace/logic/dashboardCompose.js';

// Composable Dashboard pages (help wave C): the page bar (overview + custom pages, zoom, Recalculate, layouts) and the element grid.
// Pure view of v.dash.compose (state/dashboard.js); every edit goes through compose.save -> ext.DASH.

const mono = "var(--font-mono)";
const card = { background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 8, display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' };
const hd = { fontFamily: mono, fontSize: 10, fontWeight: 600, letterSpacing: '.13em', color: 'var(--muted)', padding: '8px 12px', borderBottom: '1px solid var(--line)', display: 'flex', alignItems: 'center', gap: 8, flex: 'none' };
const btn = { fontSize: 11, fontWeight: 600, padding: '3px 9px', borderRadius: 5, border: '1px solid var(--line-2)', background: 'transparent', color: 'var(--muted)', cursor: 'pointer' };
const dim = { fontFamily: mono, fontSize: 10, color: 'var(--muted)' };
const PIE = ['#171717', '#C2410C', '#C88A2D', '#3E7CB1', '#7D5BA6', '#2F6B4F', '#6B6B6B'];

function Bars({ rows, color, decimals, horizontal = true }) {
  const mx = Math.max(1e-9, ...rows.map(r => Math.abs(r.value)));
  return (
    <div role="list" style={{ padding: '8px 12px', display: 'flex', flexDirection: 'column', gap: 4, overflow: 'auto', height: '100%' }}>
      {rows.map(r => (
        <div key={r.label} role="listitem" style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11 }}>
          <span style={{ ...dim, minWidth: 80, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.label}</span>
          <span style={{ flex: 1, height: 9, background: 'var(--track)', borderRadius: 4, overflow: 'hidden' }}><span style={{ display: 'block', height: '100%', width: (Math.abs(r.value) / mx) * 100 + '%', background: color }} /></span>
          <span style={{ ...dim, color: 'var(--text)', minWidth: 36, textAlign: 'right' }}>{r.value.toFixed(horizontal ? decimals : 0)}</span>
        </div>))}
    </div>);
}
function Columns({ rows, color }) {
  const mx = Math.max(1, ...rows.map(r => r.value)), w = 28;
  return (
    <svg role="img" aria-label={tr('ws.wc.dc_histogram')} viewBox={`0 0 ${rows.length * w + 20} 120`} width="100%" height="100%" preserveAspectRatio="xMidYMid meet" style={{ padding: 8 }}>
      {rows.map((r, i) => <g key={r.label}><rect x={10 + i * w + 2} y={90 - (r.value / mx) * 70} width={w - 4} height={(r.value / mx) * 70} fill={color}><title>{r.label}: {r.value}</title></rect><text x={10 + i * w + w / 2} y={103} fontSize="7" textAnchor="middle" fill="var(--dim)">{r.label}</text><text x={10 + i * w + w / 2} y={86 - (r.value / mx) * 70} fontSize="8" textAnchor="middle" fill="var(--ink)">{r.value}</text></g>)}
    </svg>);
}
function Pie({ rows }) {
  const tot = rows.reduce((s, r) => s + r.value, 0) || 1; let a = -Math.PI / 2;
  const arcs = rows.map((r, i) => { const b = a + (r.value / tot) * 2 * Math.PI, big = b - a > Math.PI ? 1 : 0, p = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)].map(x => 50 + 40 * x); a = b; return { r, i, d: r.value === tot ? 'M50 10 A40 40 0 1 1 49.99 10 Z' : `M50 50 L${p[0]} ${p[1]} A40 40 0 ${big} 1 ${p[2]} ${p[3]} Z` }; });
  return (
    <div style={{ display: 'flex', gap: 12, alignItems: 'center', padding: 8, height: '100%' }}>
      <svg role="img" aria-label={tr('ws.wc.dc_pie')} viewBox="0 0 100 100" style={{ height: '90%', maxHeight: 160, flex: 'none' }}>{arcs.map(x => <path key={x.r.label} d={x.d} fill={PIE[x.i % PIE.length]} stroke="var(--panel)" strokeWidth="1" />)}</svg>
      <div style={{ fontSize: 11, display: 'flex', flexDirection: 'column', gap: 2 }}>{arcs.map(x => <span key={x.r.label}><span style={{ display: 'inline-block', width: 8, height: 8, background: PIE[x.i % PIE.length], marginRight: 6 }} />{x.r.label} <span style={dim}>{x.r.value} · {Math.round((x.r.value / tot) * 100)}%</span></span>)}</div>
    </div>);
}

function Element({ el, c, onEdit, onRemove, ro }) {
  const [open, setOpen] = React.useState(false), d = c.data(el), t = tr;
  const patch = (p) => onEdit(el.id, p);
  const field = (label, node) => <label style={{ display: 'flex', flexDirection: 'column', fontSize: 10, color: 'var(--muted)', gap: 2 }}>{label}{node}</label>;
  let body;
  if (d.kind === 'bars') body = <Bars rows={d.rows} color={el.color} decimals={el.decimals} />;
  else if (d.kind === 'hist') body = <Columns rows={d.rows} color={el.color} />;
  else if (d.kind === 'pie') body = <Pie rows={d.rows} />;
  else if (d.kind === 'text') body = <div style={{ padding: '8px 12px', fontSize: 12.5, whiteSpace: 'pre-wrap', overflow: 'auto', height: '100%', color: el.color }}>{d.text}</div>;
  else if (d.kind === 'picture') body = <img src={d.src} alt={el.name || t('ws.wc.dc_picture')} style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain', padding: 8 }} />;
  else body = <div style={{ ...dim, padding: '10px 12px' }}>{d.note === 'norun' ? t('ws.wc.dc_no_run') : t('ws.wc.dc_no_data')}</div>;
  return (
    <div style={{ ...card, gridColumn: 'span ' + el.w, height: el.h }} data-testid={'dash-el-' + el.id} data-tag={el.tag || undefined}>
      <div style={hd}><span>{(el.name || t('ws.wc.dc_t_' + el.type)).toUpperCase()}</span>{el.tag ? <span style={{ ...dim, fontWeight: 400 }}>#{el.tag}</span> : null}<div style={{ flex: 1 }} />
        <button type="button" style={btn} aria-expanded={open} onClick={() => setOpen(!open)} data-testid={'dash-el-props-' + el.id}>{t('ws.wc.dc_properties')}</button></div>
      {open ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, padding: '8px 12px', borderBottom: '1px solid var(--line)', background: 'var(--card)' }} data-testid={'dash-el-form-' + el.id}>
          {field(t('ws.wc.dc_name'), <input defaultValue={el.name} disabled={ro} data-testid={'dash-el-name-' + el.id} onBlur={e => e.target.value !== el.name && patch({ name: e.target.value })} />)}
          {field(t('ws.wc.dc_tag'), <input defaultValue={el.tag} disabled={ro} style={{ width: 80 }} onBlur={e => e.target.value !== el.tag && patch({ tag: e.target.value })} />)}
          {field(t('ws.wc.dc_width'), <select value={el.w} disabled={ro} onChange={e => patch({ w: +e.target.value })}>{[1, 2, 3, 4].map(n => <option key={n} value={n}>{n}</option>)}</select>)}
          {field(t('ws.wc.dc_height'), <input type="number" min={DC.SIZE.hMin} max={DC.SIZE.hMax} step={20} defaultValue={el.h} disabled={ro} style={{ width: 70 }} onBlur={e => +e.target.value !== el.h && patch({ h: +e.target.value })} />)}
          {field(t('ws.wc.dc_decimals'), <input type="number" min={0} max={4} defaultValue={el.decimals} disabled={ro} style={{ width: 50 }} data-testid={'dash-el-dec-' + el.id} onBlur={e => +e.target.value !== el.decimals && patch({ decimals: +e.target.value })} />)}
          {field(t('ws.wc.dc_color'), <input type="color" value={el.color} disabled={ro} aria-label={t('ws.wc.dc_color')} onChange={e => patch({ color: e.target.value })} />)}
          {DC.SOURCES[el.type].length > 1 ? field(t('ws.wc.dc_source'), <select value={el.source} disabled={ro} data-testid={'dash-el-src-' + el.id} onChange={e => patch({ source: e.target.value })}>{DC.SOURCES[el.type].map(s => <option key={s} value={s}>{t('ws.wc.dc_s_' + s)}</option>)}</select>) : null}
          {el.type === 'text' ? field(t('ws.wc.dc_text'), <textarea defaultValue={el.text} disabled={ro} rows={2} style={{ width: 220 }} data-testid={'dash-el-text-' + el.id} onBlur={e => e.target.value !== el.text && patch({ text: e.target.value })} />) : null}
          {el.type === 'picture' ? field(t('ws.wc.dc_picture_src'), <input defaultValue={el.picture} disabled={ro} style={{ width: 220 }} placeholder={t("ws.wc.dc_picture_src")} onBlur={e => e.target.value !== el.picture && patch({ picture: e.target.value })} />) : null}
          <button type="button" style={{ ...btn, alignSelf: 'flex-end' }} disabled={ro} onClick={() => onRemove(el.id)} data-testid={'dash-el-del-' + el.id}>{t('ws.wc.dc_remove')}</button>
        </div>) : null}
      <div style={{ flex: 1, minHeight: 0 }}>{body}</div>
    </div>);
}

/** The page bar: Overview + custom pages, add / rename / delete page, zoom, Recalculate, layouts. */
export function PageBar({ c, page, setPage }) {
  const st = c.state, [layout, setLayout] = React.useState(''), [lname, setLname] = React.useState('');
  const t = tr, put = (next, label) => c.save(next, label);
  const cur = st.pages.find(p => p.id === page);
  return (
    <div data-testid="dash-compose-bar" role="toolbar" aria-label={t('ws.wc.dc_bar')} style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', flex: 'none' }}>
      <div role="tablist" style={{ display: 'flex', gap: 4 }}>
        <button type="button" role="tab" aria-selected={page === 'overview'} style={{ ...btn, background: page === 'overview' ? '#171717' : 'transparent', color: page === 'overview' ? '#fff' : '#636363' }} onClick={() => setPage('overview')} data-testid="dash-page-overview">{t('ws.wc.dc_overview')}</button>
        {st.pages.map(p => <button key={p.id} type="button" role="tab" aria-selected={page === p.id} style={{ ...btn, background: page === p.id ? '#171717' : 'transparent', color: page === p.id ? '#fff' : '#636363' }} onClick={() => setPage(p.id)} data-testid={'dash-page-' + p.id}>{DC.pageTitle(p, p.id)}</button>)}
        <button type="button" style={btn} disabled={c.ro} onClick={() => { const n = DC.addPage(st, ''); put(n, t('ws.wc.dc_add_page')); setPage(n.pages[n.pages.length - 1].id); }} data-testid="dash-add-page">+ {t('ws.wc.dc_page')}</button>
      </div>
      {cur ? (<>
        <input aria-label={t('ws.wc.dc_page_name')} defaultValue={cur.name} key={cur.id} placeholder={t('ws.wc.dc_page_name')} disabled={c.ro} style={{ width: 120 }} onBlur={e => e.target.value !== cur.name && put(DC.renamePage(st, cur.id, e.target.value), t('ws.wc.dc_rename_page'))} />
        <select aria-label={t('ws.wc.dc_add_element')} value="" disabled={c.ro} data-testid="dash-add-element" onChange={e => e.target.value && put(DC.addElement(st, cur.id, e.target.value), t('ws.wc.dc_add_element'))}>
          <option value="">+ {t('ws.wc.dc_add_element')}</option>{DC.TYPES.map(ty => <option key={ty} value={ty}>{t('ws.wc.dc_t_' + ty)}</option>)}</select>
        <button type="button" style={btn} disabled={c.ro} onClick={() => { put(DC.removePage(st, cur.id), t('ws.wc.dc_delete_page')); setPage('overview'); }} data-testid="dash-del-page">{t('ws.wc.dc_delete_page')}</button>
      </>) : null}
      <div style={{ flex: 1 }} />
      <button type="button" style={btn} onClick={c.recalc} data-testid="dash-recalc">{t('ws.wc.dc_recalc')}</button>
      <span role="group" aria-label={t('ws.wc.dc_zoom')} style={{ display: 'inline-flex', gap: 2, alignItems: 'center' }}>
        <button type="button" style={btn} disabled={c.ro || st.zoom <= DC.ZOOM.min} onClick={() => put(DC.setZoom(st, st.zoom - DC.ZOOM.step), t('ws.wc.dc_zoom'))} aria-label={t('ws.wc.dc_zoom_out')} data-testid="dash-zoom-out">-</button>
        <span style={dim} data-testid="dash-zoom">{st.zoom}%</span>
        <button type="button" style={btn} disabled={c.ro || st.zoom >= DC.ZOOM.max} onClick={() => put(DC.setZoom(st, st.zoom + DC.ZOOM.step), t('ws.wc.dc_zoom'))} aria-label={t('ws.wc.dc_zoom_in')} data-testid="dash-zoom-in">+</button>
      </span>
      <span style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
        <select aria-label={t('ws.wc.dc_layouts')} value={layout} onChange={e => { setLayout(e.target.value); if (e.target.value) { put(DC.loadLayout(st, e.target.value), t('ws.wc.dc_load_layout')); setPage('overview'); } }} data-testid="dash-layout-load"><option value="">{t('ws.wc.dc_load_layout')}</option>{st.layouts.map(l => <option key={l.name} value={l.name}>{l.name}</option>)}</select>
        <input aria-label={t('ws.wc.dc_layout_name')} placeholder={t('ws.wc.dc_layout_name')} value={lname} onChange={e => setLname(e.target.value)} style={{ width: 100 }} data-testid="dash-layout-name" />
        <button type="button" style={btn} disabled={c.ro || !lname.trim()} onClick={() => { put(DC.saveLayout(st, lname), t('ws.wc.dc_save_layout')); setLname(''); }} data-testid="dash-layout-save">{t('ws.wc.dc_save_layout')}</button>
      </span>
    </div>);
}

export default function DashCompose({ c, page }) {
  const st = c.state, p = st.pages.find(x => x.id === page);
  if (!p) return null;
  const edit = (id, patch) => c.save(DC.updateElement(st, p.id, id, patch), tr('ws.wc.dc_edit_element'));
  const del = (id) => c.save(DC.removeElement(st, p.id, id), tr('ws.wc.dc_remove'));
  return (
    <div data-testid="dash-page" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 12, alignContent: 'start' }}>
      {p.elements.length ? p.elements.map(el => <Element key={el.id} el={el} c={c} ro={c.ro} onEdit={edit} onRemove={del} />) : <div style={{ ...dim, gridColumn: 'span 4', padding: 12 }} data-testid="dash-page-empty">{tr('ws.wc.dc_empty')}</div>}
    </div>);
}
