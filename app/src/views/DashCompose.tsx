import React from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { tr } from '../i18n/index.js';
import * as DC from '../workspace/logic/dashboardCompose.js';
import { Field, Input, Section, Select, Tabs } from '../design/ui';

export interface DashRow {
  label: string;
  value: number;
}

export interface DashElement {
  id: string;
  type: string;
  name?: string;
  tag?: string;
  w: number;
  h: number;
  decimals: number;
  color: string;
  source?: string;
  text?: string;
  picture?: string;
}

export interface PageBarProps {
  c: any;
  page: string;
  setPage: (id: string) => void;
  boards?: Array<{ id: string; title?: string }>;
  onAddPage?: () => void;
  children?: ReactNode;
  moreItems?: ReactNode;
}

export interface DashComposeProps {
  c: any;
  page: string;
}

const dim: CSSProperties = { fontSize: 11, color: 'var(--muted)' };
const PIE = ['#171717', '#C2410C', '#C88A2D', '#3E7CB1', '#7D5BA6', '#2F6B4F', '#6B6B6B'];

function Bars({ rows, color, decimals, horizontal = true }: { rows: DashRow[]; color: string; decimals: number; horizontal?: boolean }) {
  const mx = Math.max(1e-9, ...rows.map((r) => Math.abs(r.value)));
  return (
    <div role="list" style={{ padding: '8px 12px', display: 'flex', flexDirection: 'column', gap: 4, overflow: 'auto', height: '100%' }}>
      {rows.map((r) => (
        <div key={r.label} role="listitem" style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11 }}>
          <span style={{ ...dim, minWidth: 80, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.label}</span>
          <span style={{ flex: 1, height: 9, background: 'var(--track)', borderRadius: 4, overflow: 'hidden' }}><span style={{ display: 'block', height: '100%', width: (Math.abs(r.value) / mx) * 100 + '%', background: color }} /></span>
          <span style={{ ...dim, color: 'var(--text)', minWidth: 36, textAlign: 'right' }}>{r.value.toFixed(horizontal ? decimals : 0)}</span>
        </div>))}
    </div>);
}

function Columns({ rows, color }: { rows: DashRow[]; color: string }) {
  const mx = Math.max(1, ...rows.map((r) => r.value)), w = 28;
  return (
    <svg role="img" aria-label={tr('ws.wc.dc_histogram')} viewBox={`0 0 ${rows.length * w + 20} 120`} width="100%" height="100%" preserveAspectRatio="xMidYMid meet" style={{ padding: 8 }}>
      {rows.map((r, i) => <g key={r.label}><rect x={10 + i * w + 2} y={90 - (r.value / mx) * 70} width={w - 4} height={(r.value / mx) * 70} fill={color}><title>{r.label}: {r.value}</title></rect><text x={10 + i * w + w / 2} y={103} fontSize="7" textAnchor="middle" fill="var(--dim)">{r.label}</text><text x={10 + i * w + w / 2} y={86 - (r.value / mx) * 70} fontSize="8" textAnchor="middle" fill="var(--ink)">{r.value}</text></g>)}
    </svg>);
}

function Pie({ rows }: { rows: DashRow[] }) {
  const tot = rows.reduce((s, r) => s + r.value, 0) || 1;
  let a = -Math.PI / 2;
  const arcs = rows.map((r, i) => {
    const b = a + (r.value / tot) * 2 * Math.PI, big = b - a > Math.PI ? 1 : 0;
    const p = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)].map((x) => 50 + 40 * x);
    a = b;
    return { r, i, d: r.value === tot ? 'M50 10 A40 40 0 1 1 49.99 10 Z' : `M50 50 L${p[0]} ${p[1]} A40 40 0 ${big} 1 ${p[2]} ${p[3]} Z` };
  });
  return (
    <div style={{ display: 'flex', gap: 12, alignItems: 'center', padding: 8, height: '100%' }}>
      <svg role="img" aria-label={tr('ws.wc.dc_pie')} viewBox="0 0 100 100" style={{ height: '90%', maxHeight: 160, flex: 'none' }}>{arcs.map((x) => <path key={x.r.label} d={x.d} fill={PIE[x.i % PIE.length]} stroke="var(--panel)" strokeWidth="1" />)}</svg>
      <div style={{ fontSize: 11, display: 'flex', flexDirection: 'column', gap: 2 }}>{arcs.map((x) => <span key={x.r.label}><span style={{ display: 'inline-block', width: 8, height: 8, background: PIE[x.i % PIE.length], marginRight: 6 }} />{x.r.label} <span style={dim}>{x.r.value} · {Math.round((x.r.value / tot) * 100)}%</span></span>)}</div>
    </div>);
}

function Element({ el, c, onEdit, onRemove, ro }: { el: DashElement; c: any; onEdit: (id: string, patch: Partial<DashElement>) => void; onRemove: (id: string) => void; ro: boolean }) {
  const [open, setOpen] = React.useState(false), d = c.data(el), t = tr;
  const patch = (p: Partial<DashElement>) => onEdit(el.id, p);
  const field = (label: string, node: ReactNode) => <Field label={label}>{node}</Field>;
  let body: ReactNode;
  if (d.kind === 'bars') body = <Bars rows={d.rows} color={el.color} decimals={el.decimals} />;
  else if (d.kind === 'hist') body = <Columns rows={d.rows} color={el.color} />;
  else if (d.kind === 'pie') body = <Pie rows={d.rows} />;
  else if (d.kind === 'text') body = <div style={{ padding: '8px 12px', fontSize: 12, whiteSpace: 'pre-wrap', overflow: 'auto', height: '100%', color: el.color }}>{d.text}</div>;
  else if (d.kind === 'picture') body = <img src={d.src} alt={el.name || t('ws.wc.dc_picture')} style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain', padding: 8 }} />;
  else body = <div className="dsh-empty">{d.note === 'norun' ? t('ws.wc.dc_no_run') : t('ws.wc.dc_no_data')}</div>;
  const sources: string[] = (DC.SOURCES as Record<string, string[]>)[el.type] || [];
  return (
    <div className="dsh-el" style={{ gridColumn: 'span ' + el.w, height: open ? 'auto' : el.h }} data-testid={'dash-el-' + el.id} data-tag={el.tag || undefined}>
      <Section title={el.name || t('ws.wc.dc_t_' + el.type)} meta={el.tag ? '#' + el.tag : null}
        actions={<button type="button" className="btn sm" aria-expanded={open} onClick={() => setOpen(!open)} data-testid={'dash-el-props-' + el.id}>{t('ws.wc.dc_properties')}</button>}>
      {open ? (
        <div className="dsh-form" data-testid={'dash-el-form-' + el.id}>
          {field(t('ws.wc.dc_name'), <Input defaultValue={el.name} disabled={ro} style={{ width: 150 }} data-testid={'dash-el-name-' + el.id} onBlur={(e: any) => e.target.value !== el.name && patch({ name: e.target.value })} />)}
          {field(t('ws.wc.dc_tag'), <Input defaultValue={el.tag} disabled={ro} style={{ width: 70 }} onBlur={(e: any) => e.target.value !== el.tag && patch({ tag: e.target.value })} />)}
          {field(t('ws.wc.dc_width'), <Select value={el.w} disabled={ro} style={{ width: 56 }} options={[1, 2, 3, 4]} onChange={(e: any) => patch({ w: +e.target.value })} />)}
          {field(t('ws.wc.dc_height'), <Input type="number" min={DC.SIZE.hMin} max={DC.SIZE.hMax} step={20} defaultValue={el.h} disabled={ro} style={{ width: 64 }} onBlur={(e: any) => +e.target.value !== el.h && patch({ h: +e.target.value })} />)}
          {field(t('ws.wc.dc_decimals'), <Input type="number" min={0} max={4} defaultValue={el.decimals} disabled={ro} style={{ width: 56 }} data-testid={'dash-el-dec-' + el.id} onBlur={(e: any) => +e.target.value !== el.decimals && patch({ decimals: +e.target.value })} />)}
          {field(t('ws.wc.dc_color'), <input type="color" value={el.color} disabled={ro} aria-label={t('ws.wc.dc_color')} onChange={(e) => patch({ color: e.target.value })} />)}
          {sources.length > 1 ? field(t('ws.wc.dc_source'), <Select value={el.source} disabled={ro} style={{ width: 120 }} data-testid={'dash-el-src-' + el.id} options={sources.map((s) => ({ value: s, label: t('ws.wc.dc_s_' + s) }))} onChange={(e: any) => patch({ source: e.target.value })} />) : null}
          {el.type === 'text' ? field(t('ws.wc.dc_text'), <textarea className="ui-input" defaultValue={el.text} disabled={ro} rows={2} style={{ width: 220, height: 'auto' }} data-testid={'dash-el-text-' + el.id} onBlur={(e) => e.target.value !== el.text && patch({ text: e.target.value })} />) : null}
          {el.type === 'picture' ? field(t('ws.wc.dc_picture_src'), <Input defaultValue={el.picture} disabled={ro} style={{ width: 220 }} placeholder={t('ws.wc.dc_picture_src')} onBlur={(e: any) => e.target.value !== el.picture && patch({ picture: e.target.value })} />) : null}
          <button type="button" className="btn sm" style={{ alignSelf: 'flex-end' }} disabled={ro} onClick={() => onRemove(el.id)} data-testid={'dash-el-del-' + el.id}>{t('ws.wc.dc_remove')}</button>
        </div>) : null}
      <div className="dsh-el-body" style={open ? { height: el.h - 30, flex: 'none' } : undefined}>{body}</div>
      </Section>
    </div>);
}

export function PageBar({ c, page, setPage, boards = [], onAddPage, children, moreItems }: PageBarProps) {
  const st = c.state;
  const [layout, setLayout] = React.useState('');
  const [lname, setLname] = React.useState('');
  const [more, setMore] = React.useState(false);
  const moreRef = React.useRef<HTMLSpanElement | null>(null);
  React.useEffect(() => {
    if (!more) return undefined;
    const off = (e: PointerEvent) => { if (moreRef.current && !moreRef.current.contains(e.target as Node)) setMore(false); };
    document.addEventListener('pointerdown', off); return () => document.removeEventListener('pointerdown', off);
  }, [more]);
  const t = tr, put = (next: any, label: string) => c.save(next, label);
  const cur = st.pages.find((p: any) => p.id === page);
  const pages = [
    { value: 'overview', label: t('ws.wc.dc_overview'), testid: 'dash-page-overview' },
    ...boards.filter((p) => p.id !== 'overview').map((p) => ({ value: p.id, label: p.title || t('ws.wc.db_new_page'), testid: 'dash-page-' + p.id })),
    ...st.pages.map((p: any) => ({ value: p.id, label: DC.pageTitle(p, p.id), testid: 'dash-page-' + p.id })),
  ];
  return (<>
    <div data-testid="dash-compose-bar" role="toolbar" aria-label={t('ws.wc.dc_bar')} className="dsh-bar dsh-pages">
      <Tabs label={t('ws.wc.dc_bar')} items={pages} value={page} onChange={setPage} />
      <button type="button" className="btn ghost sm" disabled={onAddPage ? false : c.ro} onClick={onAddPage || (() => { const n = DC.addPage(st, ''); put(n, t('ws.wc.dc_add_page')); setPage(n.pages[n.pages.length - 1].id); })} data-testid="dash-add-page">+ {t('ws.wc.dc_page')}</button>
      <span className="sp" />
      {children}
      <span ref={moreRef} className="dsh-more" onBlur={(e) => { if (more && e.relatedTarget && !e.currentTarget.contains(e.relatedTarget as Node)) setMore(false); }} onKeyDown={(e) => { if (e.key === 'Escape' && more) { e.stopPropagation(); setMore(false); moreRef.current?.querySelector<HTMLElement>('[data-testid="dash-more"]')?.focus(); } }}>
        <button type="button" className={'btn' + (more ? ' primary' : '')} aria-expanded={more} aria-controls="dsh-more-pop" onClick={() => setMore(!more)} data-testid="dash-more">{t('ws.wc.dc_more')} ▾</button>
        <div id="dsh-more-pop" className="dsh-more-pop" role="group" aria-label={t('ws.wc.dc_more')} hidden={!more}>
          <button type="button" className="btn" onClick={c.recalc} data-testid="dash-recalc">{t('ws.wc.dc_recalc')}</button>
          <span role="group" aria-label={t('ws.wc.dc_zoom')} className="dsh-zoom">
            <button type="button" className="btn" disabled={c.ro || st.zoom <= DC.ZOOM.min} onClick={() => put(DC.setZoom(st, st.zoom - DC.ZOOM.step), t('ws.wc.dc_zoom'))} aria-label={t('ws.wc.dc_zoom_out')} data-testid="dash-zoom-out">-</button>
            <span className="m" data-testid="dash-zoom">{st.zoom}%</span>
            <button type="button" className="btn" disabled={c.ro || st.zoom >= DC.ZOOM.max} onClick={() => put(DC.setZoom(st, st.zoom + DC.ZOOM.step), t('ws.wc.dc_zoom'))} aria-label={t('ws.wc.dc_zoom_in')} data-testid="dash-zoom-in">+</button>
          </span>
          <Select aria-label={t('ws.wc.dc_layouts')} style={{ width: 120 }} value={layout} onChange={(e: any) => { setLayout(e.target.value); if (e.target.value) { put(DC.loadLayout(st, e.target.value), t('ws.wc.dc_load_layout')); setPage('overview'); } }} data-testid="dash-layout-load"><option value="">{t('ws.wc.dc_load_layout')}</option>{st.layouts.map((l: any) => <option key={l.name} value={l.name}>{l.name}</option>)}</Select>
          <Input aria-label={t('ws.wc.dc_layout_name')} placeholder={t('ws.wc.dc_layout_name')} value={lname} onChange={(e: any) => setLname(e.target.value)} style={{ width: 110 }} data-testid="dash-layout-name" />
          <button type="button" className="btn" disabled={c.ro || !lname.trim()} onClick={() => { put(DC.saveLayout(st, lname), t('ws.wc.dc_save_layout')); setLname(''); }} data-testid="dash-layout-save">{t('ws.wc.dc_save_layout')}</button>
          {moreItems}
        </div>
      </span>
    </div>
    {cur ? (
      <div className="dsh-bar" role="toolbar" aria-label={DC.pageTitle(cur, cur.id)}>
        <Input aria-label={t('ws.wc.dc_page_name')} defaultValue={cur.name} key={cur.id} placeholder={t('ws.wc.dc_page_name')} disabled={c.ro} style={{ width: 140 }} onBlur={(e: any) => e.target.value !== cur.name && put(DC.renamePage(st, cur.id, e.target.value), t('ws.wc.dc_rename_page'))} />
        <Select aria-label={t('ws.wc.dc_add_element')} style={{ width: 140 }} value="" disabled={c.ro} data-testid="dash-add-element" onChange={(e: any) => e.target.value && put(DC.addElement(st, cur.id, e.target.value), t('ws.wc.dc_add_element'))}>
          <option value="">+ {t('ws.wc.dc_add_element')}</option>{DC.TYPES.map((ty: string) => <option key={ty} value={ty}>{t('ws.wc.dc_t_' + ty)}</option>)}</Select>
        <button type="button" className="btn" disabled={c.ro} onClick={() => { put(DC.removePage(st, cur.id), t('ws.wc.dc_delete_page')); setPage('overview'); }} data-testid="dash-del-page">{t('ws.wc.dc_delete_page')}</button>
      </div>
    ) : null}
  </>);
}

export default function DashCompose({ c, page }: DashComposeProps) {
  const st = c.state, p = st.pages.find((x: any) => x.id === page);
  if (!p) return null;
  const edit = (id: string, patch: Partial<DashElement>) => c.save(DC.updateElement(st, p.id, id, patch), tr('ws.wc.dc_edit_element'));
  const del = (id: string) => c.save(DC.removeElement(st, p.id, id), tr('ws.wc.dc_remove'));
  return (
    <div data-testid="dash-page" className="dsh-grid">
      {p.elements.length ? p.elements.map((el: DashElement) => <Element key={el.id} el={el} c={c} ro={c.ro} onEdit={edit} onRemove={del} />) : <div className="dsh-empty" style={{ gridColumn: 'span 4' }} data-testid="dash-page-empty">{tr('ws.wc.dc_empty')}</div>}
    </div>);
}
