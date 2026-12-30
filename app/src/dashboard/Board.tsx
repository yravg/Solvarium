import React from 'react';
import { tr } from '../i18n/index.ts';
import { Select, Input } from '../design/ui';
import { PageBar } from '../views/DashCompose.tsx';
import DashCompose from '../views/DashCompose.tsx';
import * as DC from '../workspace/logic/dashboardCompose.js';
import * as B from './board.ts';
import { CATALOGUE } from './catalogue.ts';
import { suggestTemplates } from './suggest.ts';
import Gallery from './Gallery.tsx';
import Recreate from './Recreate.tsx';
import { TEMPLATES, applyTemplate } from './templates.ts';
import { toDescription } from './convert.ts';
import { writeXlsx, XLSX_MIME } from '../analysis/quality/xlsx.ts';
import { downloadFile } from '../util/download.ts';
import { bestEffort } from '../util/safe.ts';
import Chart, { ValuesTable } from './Chart.tsx';
import { ADDIN } from './describe.js';
import { galleryTemplates, tileState, tileWindows, codeTileDescription, sharePost, sourceOf } from './addins.ts';
import { recordOf } from '../plugins/runtime.ts';
import { runtimeFeatures } from '../workspace/registry.js';
import { openDashProposal } from '../agent/dashApp.ts';
import WidgetEditor from './WidgetEditor.tsx';
import StylePicker from './StylePicker.tsx';
import { STYLES, normalizeStyle, tokensOf, densityOf, styleLabel, directionOf } from './styles.ts';
import { PageHead, Margin, Keys } from './PageDetails.tsx';
import { slugOf } from './pageDetails.ts';
import { loadStyleFonts } from './styleFonts.ts';
import { FORM_DRAW } from './forms/index.ts';
import { tileVars } from './format.ts';
import './board.css';
import './print.css';

// DSH step 7 (canvas D12): a code tile runs the add-in's window in its sandboxed frame (the host, guard and SDK load with the first tile)
const ExtFrame = React.lazy(() => import('../workspace/windows/ExtFrame.tsx'));
const store = () => { try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; } };
const SRC_CLASS: Record<string, string> = { 'By Solvarium': 'sol', 'By Spider Mode': 'spd', 'By your company': 'co', 'By Community': '' }; // D02 / D12 source badges
const srcBadge = (s?: string | null) => (s ? <span className={'srcb ' + (SRC_CLASS[s] || '')}>{s}</span> : null);

export interface BoardProps {
  b: Record<string, any>;
  c: Record<string, any>;
  page: string;
  setPage: (page: string) => void;
  overview?: React.ReactNode;
}

// DSH step 2, Board v2 (PRD 7.1; canvas D01 + D13): page tabs, title band (project, data date, baseline, scenario), filter rail, 12-column grid,
// Edit (grip drag, corner resize, keyboard), drill-down, viewer lock with a personal copy, Empty page templates, Export, Present.
// b = v.dash.board (state/dashboard.js): the stored boards, save (api.setExt('DASH'): undo + version save), evaluate, drill.
// The fixed overview (`overview` element) and the custom pages of ext.DASH (DashCompose) open unchanged (DSH-001, DSH-013).

// Empty page: the three templates that fit the data best (DSH-023); a suggester that fails on odd data falls back to the first three.
const FIRST3 = TEMPLATES.slice(0, 3).map(template => ({ template, why: '', missing: [] }));
// DFS-020: the grid pitch (row + gap) and every token come from the page style (styles.js); a tile with options.style draws in its own
const pitchOf = (look: Record<string, any>) => { const d = densityOf(look); return { rowH: d.row + d.gap, gap: d.gap }; };
const lookKey = (l: Record<string, any>) => l.name + '/' + l.skin + '/' + l.mode;

const fileBase = (...parts: Array<string | null | undefined>) => parts.filter(Boolean).join('-').replace(/[^\w.-]+/g, '_').slice(0, 80) || 'dashboard';
// DFS-022: a chart's marks take their colours, sizes and lines from the style tokens (CSS), which a file outside the page cannot read; the copy
// gets the values the browser drew with, so a PNG / SVG shows the chosen style and mode
const DRAWN = ['fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'stroke-linecap', 'stroke-linejoin', 'opacity', 'font-family', 'font-size', 'font-weight', 'shape-rendering', 'rx'];
function inlined(svg: SVGSVGElement): SVGSVGElement {
  const c = svg.cloneNode(true) as SVGSVGElement, src = [svg, ...svg.querySelectorAll('*')], dst = [c, ...c.querySelectorAll('*')];
  src.forEach((e, i) => { // a value the parent already has is inherited (or the default): only the differences are written
    const cs = getComputedStyle(e), up = i && e.parentElement ? getComputedStyle(e.parentElement) : null, d = dst[i] as HTMLElement | SVGElement;
    for (const k of DRAWN) { const v = cs.getPropertyValue(k); if (v && !(k === 'rx' && v === 'auto') && (!up || up.getPropertyValue(k) !== v)) d.style.setProperty(k, v); }
  });
  c.setAttribute('xmlns', 'http://www.w3.org/2000/svg'); return c;
}
// DFS group B: the y axis is an HTML column beside the chart (Chart.jsx .dshb-yax); the file of the chart gets it back as SVG text on its left
function fileSvg(svg: SVGSVGElement) {
  const c = inlined(svg), h = +(svg.getAttribute('height') || 0), row = svg.parentElement, ax = row && row.classList.contains('dshb-yrow') ? row.querySelector('.dshb-yax') : null;
  if (!ax) return { text: new XMLSerializer().serializeToString(c), w: +(svg.getAttribute('width') || 0), h };
  const a = ax.getBoundingClientRect(), cw = Math.ceil(a.width), w = +(svg.getAttribute('width') || 0) + cw, cs = getComputedStyle(ax);
  const ticks = [...ax.children].map(sp => { const k = sp.getBoundingClientRect(); return `<text x="${(k.right - a.left).toFixed(1)}" y="${(k.top - a.top + k.height * 0.78).toFixed(1)}" text-anchor="end">${esc(sp.textContent)}</text>`; }).join('');
  c.removeAttribute('xmlns'); c.setAttribute('x', String(cw));
  return { text: `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><g font-family="${esc(cs.fontFamily)}" font-size="${cs.fontSize}" fill="${cs.color}">${ticks}</g>${new XMLSerializer().serializeToString(c)}</svg>`, w, h };
}
const svgText = (svg: SVGSVGElement) => fileSvg(svg).text;
const bgOf = (el: Element | null) => { for (let e: Element | null = el; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (inked(c)) return c; } return 'white'; };
function pngOf(text: string, w: number, h: number, name: string, bg: string) {
  const img = new Image();
  img.onload = () => { const cv = document.createElement('canvas'); cv.width = w * 2; cv.height = h * 2; const g = cv.getContext('2d')!; g.fillStyle = bg; g.fillRect(0, 0, cv.width, cv.height); g.scale(2, 2); g.drawImage(img, 0, 0); cv.toBlob(bl => bl && downloadFile(name + '.png', bl, 'image/png')); };
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(text);
}
const savePng = (svg: SVGSVGElement, name: string) => { const f = fileSvg(svg); pngOf(f.text, f.w, f.h, name, bgOf(svg)); };
const esc = (s: unknown) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] || c));
const inked = (c: string) => !!c && c !== 'transparent' && !/^rgba\(.*,\s*0\)$/.test(c);
const SIDES: Array<[string, (k: DOMRect, w: number) => [number, number, number, number]]> = [['Top', (k, w) => [k.left, k.top + w / 2, k.right, k.top + w / 2]], ['Right', (k, w) => [k.right - w / 2, k.top, k.right - w / 2, k.bottom]],
  ['Bottom', (k, w) => [k.left, k.bottom - w / 2, k.right, k.bottom - w / 2]], ['Left', (k, w) => [k.left + w / 2, k.top, k.left + w / 2, k.bottom]]];
/** the fill and borders of one HTML element inside a tile (KPI cells, table rules, milestone dots, card frames) as SVG; X, Y map screen to page */
function boxSvg(e: Element, X: (v: number) => string, Y: (v: number) => string): string {
  const k = e.getBoundingClientRect(); if (!k.width || !k.height) return '';
  const cs = getComputedStyle(e) as unknown as Record<string, string>, rx = Math.min(parseFloat(cs.borderTopLeftRadius) || 0, k.width / 2, k.height / 2), out: string[] = [];
  if (inked(cs.backgroundColor)) out.push(`<rect x="${X(k.left)}" y="${Y(k.top)}" width="${k.width}" height="${k.height}" rx="${rx}" fill="${cs.backgroundColor}"/>`);
  const side = SIDES.map(([s, f]) => { const w = cs['border' + s + 'Style'] === 'none' ? 0 : parseFloat(cs['border' + s + 'Width']) || 0, c = cs['border' + s + 'Color']; return w && inked(c) ? { w, c, f } : null; });
  if (side.every((s): s is NonNullable<typeof s> => !!s && s.w === side[0]!.w && s.c === side[0]!.c)) { const w = side[0]!.w; out.push(`<rect x="${X(k.left + w / 2)}" y="${Y(k.top + w / 2)}" width="${k.width - w}" height="${k.height - w}" rx="${Math.max(0, rx - w / 2)}" fill="none" stroke="${side[0]!.c}" stroke-width="${w}"/>`); } // one frame, rounded as on screen
  else for (const s of side) if (s) { const [x1, y1, x2, y2] = s.f(k, s.w); out.push(`<line x1="${X(x1)}" y1="${Y(y1)}" x2="${X(x2)}" y2="${Y(y2)}" stroke="${s.c}" stroke-width="${s.w}"/>`); }
  return out.join('');
}
/** D13 page PNG: the whole page as one SVG, laid out as on screen: the header line, then every tile (frame, the fills and borders of its
 *  HTML parts, its chart SVG, each word of its text where the browser laid it out, in its style, clipped to the tile) */
function pageSvg(grid: Element, head: string) {
  const g = grid.getBoundingClientRect(), H = 30, w = Math.ceil(g.width), h = Math.ceil(g.height) + H;
  const rg = document.createRange(), page = getComputedStyle(grid.closest('.dshb') || grid);
  const out = [`<rect width="${w}" height="${h}" fill="${bgOf(grid)}"/><text x="0" y="18" font-size="13" font-weight="600" fill="${page.color}">${esc(head)}</text>`];
  [...grid.querySelectorAll('section.dshb-tile')].forEach((s, i) => {
    const r = s.getBoundingClientRect(), X = (v: number) => (v - g.left).toFixed(1), Y = (v: number) => (v - g.top + H).toFixed(1), rx = parseFloat(getComputedStyle(s).borderTopLeftRadius) || 0;
    out.push(`<clipPath id="t${i}"><rect x="${X(r.left)}" y="${Y(r.top)}" width="${r.width}" height="${r.height}" rx="${rx}"/></clipPath><g clip-path="url(#t${i})">${boxSvg(s, X, Y)}`); // the tile's own fill and frame
    for (const e of s.querySelectorAll('*')) if (!e.closest('svg, .tm, .dshb-grip, .dshb-menu, .dshb-ghost, .dshb-corner')) out.push(boxSvg(e, X, Y));
    for (const c of s.querySelectorAll<SVGSVGElement>('svg.dshb-ch')) { const k = c.getBoundingClientRect(), n = inlined(c); n.removeAttribute('xmlns'); n.setAttribute('x', X(k.left)); n.setAttribute('y', Y(k.top)); out.push(new XMLSerializer().serializeToString(n)); }
    for (let tw = document.createTreeWalker(s, NodeFilter.SHOW_TEXT), n = tw.nextNode(); n; n = tw.nextNode()) {
      const e = n.parentElement; if (!e || e.closest('svg, .tm, .dshb-grip, .dshb-menu, .dshb-ghost')) continue;
      const cs = getComputedStyle(e), fs = parseFloat(cs.fontSize) || 12;
      for (const m of (n.textContent || '').matchAll(/\S+/g)) {
        rg.setStart(n, m.index!); rg.setEnd(n, m.index! + m[0].length); const k = rg.getBoundingClientRect(); if (!k.width) continue;
        out.push(`<text x="${X(k.left)}" y="${Y(k.top + k.height * 0.78)}" font-size="${fs}" font-weight="${cs.fontWeight}" font-family="${esc(cs.fontFamily)}" fill="${cs.color}">${esc(m[0])}</text>`);
      }
    }
    out.push('</g>');
  });
  return { text: `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family="Inter, Segoe UI, system-ui, sans-serif">${out.join('')}</svg>`, w, h };
}
// a text cell that starts like a formula gets a leading ' so a spreadsheet opening the CSV does not run it (activity names come from imports)
const csvOf = (t: { head: any[]; rows: any[][] }) => [t.head, ...t.rows].map(r => r.map(c => { let s = c == null ? '' : String(c); if (typeof c === 'string' && /^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(',')).join('\n');

// ---------------------------------------------------------------- one tile
// DSH-041 / DSH-043: a code tile in its add-in's sandboxed frame (ExtFrame: the same guard, host and scopes as the add-in's windows), or
// the placeholder that says which add-in is missing or why it was stopped. The frame is as large as the grid cell.
function CodeTile({ w, b, st, title, onRemove }: { w: Record<string, any>; b: Record<string, any>; st: Record<string, any>; title: string; onRemove?: (() => void) | null }) {
  const [crash, setCrash] = React.useState<any>(null), [gen, setGen] = React.useState(0);
  if (st.state === 'run' && b.api) {
    if (crash) return <div className="tb"><div className="sbox dshb-xph" role="alert"><b>{tr('ws.plg.stopped')}</b><span className="acts"><button type="button" className="btn sm" onClick={() => { setCrash(null); setGen(g => g + 1); }}>{tr('ws.plg.reload')}</button></span></div></div>;
    return <div className="tb dshb-xtb"><React.Suspense fallback={<p className="dshb-note">{tr('ws.wc.db_x_loading')}</p>}>
      <ExtFrame api={b.api} app={b.api.app} rec={st.rec} ext={st.ext} name={title} gen={gen} onCrash={setCrash} onDead={() => setCrash('left')} testid={'dash-x-frame-' + w.id} /></React.Suspense></div>;
  }
  if (st.state === 'loading') return <div className="tb"><p className="dshb-note" role="status">{tr('ws.wc.db_x_loading')}</p></div>;
  const stop = st.state === 'stopped';
  return (
    <div className={'sbox dshb-xph' + (stop ? ' stop' : '')} role="status" data-testid={'dash-x-' + st.state + '-' + w.id}>
      <b>{stop ? tr('ws.wc.db_x_stopped') : tr('ws.wc.db_x_missing', { t: title })}</b>
      {stop ? tr('ws.wc.db_x_stopped_text', { why: st.reason }) : tr('ws.wc.db_x_missing_text', { k: st.key })}
      <span className="acts">
        {!stop && b.api ? <button type="button" className="btn sm primary" onClick={() => b.api.open('F171')}>{tr('ws.wc.db_x_store')}</button> : null}
        {onRemove ? <button type="button" className="btn sm" data-testid={'dash-x-remove-' + w.id} onClick={onRemove}>{tr('ws.wc.db_x_remove')}</button> : null}
      </span>
    </div>);
}

// DFS-020 (canvas F08) the tile header's direction detail: Ledger a count chip and, on a wide chart, the keys its marks take; Editorial the tile's
// number in the margin's order; Console a status dot and the dash/<page>/ path. A time chart (Chart.jsx Series) takes ← → and Esc.
const pathOf = (slug: string) => 'dash/' + slug + '/'; // a path, not prose
const POINTS = new Set(['kpi', 'stepper', 'table', 'notes', 'pie', 'ranked', 'picture']);
function HeadDetail({ dir, w, res, n, slug }: { dir: string; w: Record<string, any>; res: any; n: number; slug: string }) {
  if (dir === 'editorial') return <span className="dshb-idx" aria-hidden="true">{n}</span>;
  if (dir === 'console') return <><span className={'dshb-dot' + (res && (res.series.length || res.text != null) ? '' : ' off')} aria-hidden="true" />{w.layout.w >= 6 ? <span className="dshb-path" aria-hidden="true">{pathOf(slug)}</span> : null}</>;
  return null;
}
function LedgerChips({ w, res }: { w: Record<string, any>; res: any }) {
  const s = w.form !== 'kpi' && res && res.series, many = s && s.length > 1 && w.form !== 'stepper', rows = s && s.length && (w.form === 'stepper' || s[0].pts.some((p: any) => p.label != null)) && s[0].pts.length > 1 ? s[0].pts.length : 0;
  const keys = w.layout.w >= 6 && s && s.length && !POINTS.has(w.form) && !FORM_DRAW[w.form];
  return <>{many || rows ? <span className="dshb-cnt">{many ? tr('ws.wc.dfp_series', { n: s.length }) : w.form === 'stepper' ? rows : tr('ws.wc.dfp_rows', { n: rows })}</span> : null}
    {keys ? <Keys items={[['←', ''], ['→', tr('ws.wc.dfp_k_point')], [tr('ws.wc.dfp_key_esc'), tr('ws.wc.dfp_k_clear')]]} /> : null}</>;
}

function Tile({ print, w, res, b, edit, onKey, onGrip, onCorner, onRemove, onDrop, onMark, onEdit, preview, mark, look, pitch, onStyle, sel, onSwitch, onXf, onPainter, paint, painted, n, slug }: Record<string, any>) { // mark: canvas D11 ghost of an open agent proposal
  const [menu, setMenu] = React.useState(false), [values, setValues] = React.useState(false), [styles, setStyles] = React.useState(false), [forms, setForms] = React.useState(false), ref = React.useRef<HTMLElement | null>(null);
  const own = w.options.style, eff = own ? { ...look, name: own } : look; // DFS-020: a tile override draws in its own style on the page skin and mode
  const L = preview || w.layout, title = w.title || w.id, svg = () => ref.current && ref.current.querySelector<SVGSVGElement>('svg.dshb-ch');
  const act = (f: () => void) => () => { setMenu(false); setStyles(false); setForms(false); f(); };
  const fmt = w.format || {}, xfOn = !(fmt.interact && fmt.interact.crossFilter === false);
  const app = b.api && b.api.app, st = w.form === ADDIN ? tileState(w, { recordOf, refused: app && app._xRefused }) : null;
  const run = !st || st.state === 'run' || st.state === 'loading', dir = directionOf(eff.name), bare = w.form === 'kpi' && eff.name !== 'classic'; // dense styles draw KPI cards without the header strip
  return (
    <section ref={ref} className={'dshb-tile' + (edit ? ' edit' : '') + (preview ? ' moving' : '') + (mark ? ' ghost-' + mark : '') + (painted ? ' painted' : '') + (paint && paint.src ? ' paint-' + paint.src : '') + (bare ? ' bare' : '')} data-testid={'dash-el-' + w.id} data-ghost={mark || undefined}
      aria-label={mark ? title + ' · ' + tr('ws.wc.db_ghost_' + mark) : title}
      data-dstyle={eff.name} style={{ ...(own ? tokensOf(eff) : null), ...tileVars(fmt.tile), '--x': L.x + 1, '--y': L.y + 1, '--w': L.w, '--h': L.h, '--hpx': L.h * pitch.rowH - pitch.gap + 'px' } as React.CSSProperties}>
      {edit ? <button type="button" className="dshb-grip" data-testid={'dash-grip-' + w.id} aria-label={tr('ws.wc.db_grip', { t: title })} onKeyDown={onKey} onPointerDown={onGrip}>⠿ {preview ? tr('ws.wc.db_drop', { w: L.w }) : tr('ws.wc.db_drag')}</button> : null}
      {run ? <div className="th"><HeadDetail dir={dir ?? ''} w={w} res={res} n={n} slug={slug} /><strong style={fmt.title && fmt.title.align ? { textAlign: fmt.title.align } : undefined}>{title}</strong>{w.catalogue ? <span className="dshb-id">{tr('ws.wc.db_id', { id: w.catalogue })}</span> : null}{dir === 'ledger' ? <LedgerChips w={w} res={res} /> : null}{own ? <span className="dshb-id" data-testid={'dash-own-style-' + w.id} title={tr('ws.wc.db_tile_style', { s: styleLabel(own) })}>{own === 'classic' ? styleLabel(own) : own}</span> : null}
        {st && st.rec ? <>{srcBadge(sourceOf(st.rec))}<span className="dshb-id">{[tr('ws.wc.db_x_sandboxed'), ...(st.rec.manifest.scopes || [])].join(' · ')}</span></> : null}
        {mark ? null : <button type="button" className="tm" aria-haspopup="menu" aria-expanded={menu} aria-label={tr('ws.wc.db_menu')} data-testid={'dash-menu-' + w.id} onClick={() => setMenu(!menu)}>⋯</button>}
        {menu ? <div className="dshb-menu" role="menu">
          {st ? null : <>
            {onEdit ? <button type="button" role="menuitem" data-testid={'dash-editw-' + w.id} onClick={act(() => onEdit())}>{tr('ws.wc.db_edit_widget')}</button> : null}
            <button type="button" role="menuitem" data-testid={'dash-values-' + w.id} onClick={act(() => setValues(!values))}>{values ? tr('ws.wc.db_hide_values') : tr('ws.wc.db_values')}</button>
            <button type="button" role="menuitem" onClick={act(() => { const s = svg(); if (s) savePng(s, fileBase(b.title, title)); })}>{tr('ws.wc.db_png')}</button>
            <button type="button" role="menuitem" onClick={act(() => { const s = svg(); if (s) downloadFile(fileBase(b.title, title) + '.svg', svgText(s), 'image/svg+xml', { stamp: false }); })}>{tr('ws.wc.db_svg')}</button>
            {onSwitch && res ? <button type="button" role="menuitem" aria-expanded={forms} data-testid={'dash-switch-' + w.id} onClick={() => setForms(!forms)}>{tr('ws.wc.dff_switch')} ▸</button> : null}
            {onSwitch && res && forms ? <div className="sub" role="group" aria-label={tr('ws.wc.dff_switch')}>
              {B.switchForms(res).map(f => <button type="button" key={f} role="menuitemradio" aria-checked={w.form === f} data-testid={'dash-switch-' + w.id + '-' + f} onClick={act(() => onSwitch(f))}>{tr('ws.wc.dff_fm_' + f)}</button>)}</div> : null}
            {onXf ? <button type="button" role="menuitemcheckbox" aria-checked={xfOn} data-testid={'dash-xf-' + w.id} onClick={act(() => onXf(!xfOn))}>{tr('ws.wc.dff_xf_menu')}</button> : null}
            {onEdit ? <button type="button" role="menuitem" data-testid={'dash-tfilter-' + w.id} onClick={act(() => onEdit('tile'))}>{tr('ws.wc.dff_tf_menu')}</button> : null}
            {onPainter ? <button type="button" role="menuitem" data-testid={'dash-paintfrom-' + w.id} onClick={act(onPainter)}>{tr('ws.wc.dff_painter_from')}</button> : null}</>}
          {onStyle ? <button type="button" role="menuitem" aria-expanded={styles} data-testid={'dash-tstyle-' + w.id} onClick={() => setStyles(!styles)}>{tr('ws.wc.db_tile_style', { s: own ? styleLabel(own) : tr('ws.wc.db_tile_style_page') })} ▸</button> : null}
          {onStyle && styles ? <div className="sub" role="group" aria-label={tr('ws.wc.db_tile_style', { s: '' })}>
            {[null, ...STYLES.map((x: any) => x.id)].map(id => <button type="button" key={id || 'page'} role="menuitemradio" aria-checked={(own || null) === id} data-testid={'dash-tstyle-' + w.id + '-' + (id || 'page')}
              onClick={act(() => onStyle(id))}>{id ? styleLabel(id) : tr('ws.wc.db_tile_style_page')}</button>)}</div> : null}
          {onRemove ? <button type="button" role="menuitem" data-testid={'dash-remove-' + w.id} onClick={act(onRemove)}>{tr('ws.wc.db_remove')}</button> : null}
        </div> : null}
      </div> : null}
      {st ? <CodeTile w={w} b={b} st={st} title={title} onRemove={onDrop} /> : <div className="tb">{values
        ? <ValuesTable res={res} fmtT={b.fmtT} decimals={w.options.decimals} testid={'dash-table-' + w.id} onRow={onMark} />
        : <Chart print={print} desc={w} res={res} fmtT={b.fmtT} fmtD={b.fmtD} dataDay={b.dataDay} onMark={onMark} look={lookKey(eff)} day0={b.ctx && b.ctx.day0} sel={sel} caption={bare ? title : undefined} />}</div>}
      {paint ? <button type="button" className={'dshb-paintbtn' + (paint.src === w.id ? ' src' : '')} disabled={paint.src === w.id} data-testid={'dash-paint-' + w.id} onClick={paint.on}>
        {paint.src === w.id ? tr('ws.wc.dff_painter_src') : paint.src ? tr('ws.wc.dff_paint_this', { t: title }) : tr('ws.wc.dff_copy_from', { t: title })}</button> : null}
      {edit ? <span className="dshb-corner" aria-label={tr('ws.wc.db_resize', { t: title })} role="separator" onPointerDown={onCorner} /> : null}
      {mark ? <span className="dshb-ghost" aria-hidden="true">{tr('ws.wc.db_ghost_' + mark)}</span> : null}
    </section>);
}

// ---------------------------------------------------------------- the 12-column grid of one page
// DFS-008: cross = the clicked mark's filter of the other tiles (board.js crossOf; on screen only, the viewer too); forms = a viewer's Switch chart
// (on screen only); painter = { src, keep } of the format painter (DFS-009); ctl = the page detail's board actions (PageDetails.jsx), the main board only
function Grid({ print, page: pg0, b, edit, onPage, onEditWidget, ro = true, testid = 'dash-grid', marks, look, cross, setCross, forms, setForms, painter, setPainter, ctl, bar }: Record<string, any>) { // bar: the cross-filter bar, under the page detail
  const ref = React.useRef<HTMLDivElement | null>(null), [drag, setDrag] = React.useState<{ id: string; L: any } | null>(null), [painted, setPainted] = React.useState<string[] | null>(null), lk = look || normalizeStyle(pg0.style), pitch = pitchOf(lk), ROW_H = pitch.rowH;
  const page = forms && Object.keys(forms).length ? { ...pg0, widgets: pg0.widgets.map((w: any) => (forms[w.id] ? { ...w, form: forms[w.id] } : w)) } : pg0;
  const res: Record<string, any> = React.useMemo(() => Object.fromEntries(page.widgets.map((w: any) => { if (w.form === ADDIN) return [w.id, null];
    const r = b.evaluate(w, cross ? { ...page.filters, cross } : page.filters);
    return [w.id, cross && cross.from !== w.id && !r.series.length && r.text == null ? { ...r, note: tr('ws.wc.dff_xf_empty', { f: cross.label }) } : r]; })), [page, b.evaluate, cross]);
  const order: Array<Record<string, any>> = [...page.widgets].sort((x, y) => x.layout.y - y.layout.y || x.layout.x - y.layout.x); // DOM order = reading order (tab order, 375 px stacking)
  const label = tr('ws.wc.db_move_label');
  // DFS-007: a tile with options.height keeps the field in step with its rows after a resize
  const sized = (pg: any, id: string) => { const x = pg.widgets.find((v: any) => v.id === id); return x && x.options.height ? B.setWidget(pg, id, { ...x, options: { ...x.options, height: Math.max(60, Math.min(800, x.layout.h * ROW_H - pitch.gap)) } }) : pg; };
  const key = (w: Record<string, any>) => (e: React.KeyboardEvent) => {
    const d = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key]; if (!d) return;
    e.preventDefault(); const L = w.layout;
    onPage(e.shiftKey ? sized(B.resizeWidget(page, w.id, L.w + d[0], L.h + d[1]), w.id) : B.moveWidget(page, w.id, L.x + d[0], L.y + d[1]), label);
    requestAnimationFrame(() => { const g = ref.current && ref.current.querySelector<HTMLElement>('[data-testid="dash-grip-' + w.id + '"]'); if (g && document.activeElement !== g) g.focus(); }); // a move down re-orders the tiles in the DOM
  };
  const pointer = (w: Record<string, any>, mode: 'move' | 'size') => (e: any) => {
    if (e.button !== 0 || !ref.current) return;
    e.preventDefault(); const g = ref.current.getBoundingClientRect(), colW = g.width / 12, L0 = w.layout, x0 = e.clientX, y0 = e.clientY;
    const at = (ev: PointerEvent) => (mode === 'move' ? { ...L0, x: Math.max(0, Math.min(12 - L0.w, L0.x + Math.round((ev.clientX - x0) / colW))), y: Math.max(0, L0.y + Math.round((ev.clientY - y0) / ROW_H)) }
      : { ...L0, w: Math.max(1, Math.min(12 - L0.x, L0.w + Math.round((ev.clientX - x0) / colW))), h: Math.max(1, L0.h + Math.round((ev.clientY - y0) / ROW_H)) });
    const mv = (ev: PointerEvent) => setDrag({ id: w.id, L: at(ev) });
    const up = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); setDrag(null);
      const L = at(ev); if (L.x !== L0.x || L.y !== L0.y || L.w !== L0.w || L.h !== L0.h) onPage(mode === 'move' ? B.moveWidget(page, w.id, L.x, L.y) : sized(B.resizeWidget(page, w.id, L.w, L.h), w.id), label);
    };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  };
  // a click cross-filters the page (a second click on the same mark clears it); Shift+click, or a mark with nothing to filter by, drills down (DSH-005)
  const markOf = (w: Record<string, any>) => (m: any, e?: any) => {
    const x = !(e && e.shiftKey) && setCross && b.ids ? B.crossOf(w, m, b.options, (dd: any, mk: any) => b.ids(dd, page.filters, mk)) : null;
    if (x) setCross(B.sameCross(cross, x) ? null : x); else b.drill(w, page.filters, m);
  };
  const names = (w: Record<string, any>) => (res[w.id] ? res[w.id].series.map((s: any) => s.name) : []);
  const paint = (ids: string[] | 'all') => { onPage(B.paintFormat(page, painter.src, ids, names), tr('ws.wc.dff_painted_n', { n: ids === 'all' ? page.widgets.length - 1 : ids.length })); setPainted(ids === 'all' ? page.widgets.map((w: any) => w.id).filter((id: string) => id !== painter.src) : ids); setTimeout(() => setPainted(null), 1000); if (!painter.keep) setPainter(null); };
  const paintOf = (w: Record<string, any>) => (painter ? { src: painter.src, on: () => (painter.src ? paint([w.id]) : setPainter({ ...painter, src: w.id })) } : null);
  React.useEffect(() => { if (painter && painter.page !== page.id) setPainter(null); }, [page.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const slug = slugOf(page.title), margin = ctl && directionOf(lk.name) === 'editorial';
  const grid = (
    <div ref={ref} className="dshb-grid" data-testid={testid}>
      {order.map((w, i) => <Tile print={print} key={w.id} w={w} res={res[w.id]} b={b} edit={edit} mark={marks && marks[w.id]} look={lk} pitch={pitch} n={i + 1} slug={slug}
        sel={cross && cross.from === w.id ? cross.label : null} paint={paintOf(w)} painted={painted && painted.includes(w.id)}
        onSwitch={setCross && !marks && w.form !== ADDIN ? (f: string) => (ro ? setForms({ ...forms, [w.id]: f }) : onPage(B.setForm(pg0, w.id, f), tr('ws.wc.dff_switched', { t: w.title || w.id, f: tr('ws.wc.dff_fm_' + f) }))) : null}
        onXf={edit ? (on: boolean) => onPage(B.setWidget(pg0, w.id, { ...w, format: { ...(w.format || {}), interact: { crossFilter: on } } }), tr('ws.wc.dff_xf_short')) : null}
        onPainter={edit && setPainter ? () => setPainter({ src: w.id, keep: false, page: page.id }) : null}
        onStyle={edit ? (id: string | null) => onPage(B.setWidget(page, w.id, { ...w, options: { ...w.options, style: id || undefined } }), tr('ws.wc.db_tile_style', { s: id ? styleLabel(id) : tr('ws.wc.db_tile_style_page') })) : null} preview={drag && drag.id === w.id ? drag.L : null} onMark={markOf(w)}
        onEdit={edit && onEditWidget ? (sec?: string) => onEditWidget(w.id, sec) : null} onKey={key(w)} onGrip={pointer(w, 'move')} onCorner={pointer(w, 'size')} onRemove={edit ? () => onPage(B.removeWidget(page, w.id), tr('ws.wc.db_remove')) : null}
        onDrop={ro ? null : () => onPage(B.removeWidget(page, w.id), tr('ws.wc.db_x_remove'))} />)}
    </div>);
  return (
    <>
      {painter ? <div className="dshb-paintbar" role="status" data-testid="dash-paintbar">
        <span>{painter.src ? tr('ws.wc.dff_painter_on', { t: (page.widgets.find((w: any) => w.id === painter.src) || {}).title || painter.src }) : tr('ws.wc.dff_painter_pick')}</span>
        {painter.src ? <button type="button" className="btn sm" data-testid="dash-paint-page" onClick={() => paint('all')}>{tr('ws.wc.dff_paint_page')}</button> : null}
        <label className="dshb-radio"><input type="checkbox" checked={!!painter.keep} onChange={e => setPainter({ ...painter, keep: e.target.checked })} data-testid="dash-paint-keep" />{tr('ws.wc.dff_paint_keep')}</label>
        <button type="button" className="btn sm" data-testid="dash-paint-done" onClick={() => setPainter(null)}>{tr('ws.wc.dff_paint_done')}</button>
      </div> : null}
      {ctl ? <PageHead look={lk} page={page} order={order} res={res} ctl={ctl} options={b.options} /> : null}{bar}
      {margin ? <div className="dshb-edrow"><Margin order={order} res={res} />{grid}</div> : grid}</>);
}

// ---------------------------------------------------------------- bands
function TitleBand({ b, page, chips, tools }: { b: Record<string, any>; page: Record<string, any>; chips?: boolean; tools?: React.ReactNode }) { // tools: the screen-only controls at the end of the band (the Style picker)
  const f = page.filters;
  return (
    <div className="dshb-band">
      <h2>{b.title} · {page.title || tr('ws.wc.db_new_page')}</h2>
      <span className="dd" data-testid="dash-data-date">{tr('ws.wc.db_data_date', { d: b.dataDate })}</span>
      <span className="tag">{b.baseline ? tr('ws.wc.db_baseline', { b: b.baseline }) : tr('ws.wc.db_baseline_none')}</span>
      <span className="tag">{tr('ws.wc.db_scenario', { s: b.scenario || tr('ws.wc.db_scen_current') })}</span>
      {chips ? <><span className="fchip">{tr('ws.wc.db_f_wbs')} <b>{f.wbs === 'All' ? tr('ws.wc.db_all') : f.wbs}</b></span><span className="fchip">{tr('ws.wc.db_f_period')} <b>{tr('ws.wc.db_' + f.period)}</b></span></> : null}
      {tools ? <span className="dshb-tools">{tools}</span> : null}
    </div>);
}

// canvas F05: the cross-filter chip (Esc or × clears it) or the hint, and a chip per tile filter
function XBar({ page, cross, onClear, b }: { page: Record<string, any>; cross: any; onClear: () => void; b: Record<string, any> }) {
  const name = (f: string, v: string) => (f === 'responsible' ? (b.options.responsible.find((r: any) => r.value === v) || {}).label || v : v);
  const tf: Array<Record<string, any>> = page.widgets.filter((w: any) => w.format && w.format.filter && w.format.filter.length);
  return (
    <div className="dshb-xbar" data-testid="dash-xbar">
      {cross ? <span className="fchip on" role="status" data-testid="dash-xf-chip">{tr('ws.wc.dff_xf_chip')} <b>{cross.field ? tr('ws.wc.dff_f_' + cross.field) + ' = ' + cross.label : cross.label}</b>
        <button type="button" className="x" aria-label={tr('ws.wc.dff_xf_clear')} data-testid="dash-xf-clear" onClick={onClear}>×</button></span>
        : <span className="fchip hint">{tr('ws.wc.dff_xf_hint')}</span>}
      {tf.map(w => <span key={w.id} className="fchip" data-testid={'dash-tf-chip-' + w.id}>{tr('ws.wc.dff_tf_chip', { t: w.title || w.id })} <b>{w.format.filter.map((r: any) => tr('ws.wc.dff_f_' + r.field) + (r.op === 'ne' ? ' ≠ ' : ' = ') + ([] as any[]).concat(r.value).map((v: any) => name(r.field, v)).join(', ')).join(' · ')}</b></span>)}
    </div>);
}

function Rail({ b, page, onFilters }: { b: Record<string, any>; page: Record<string, any>; onFilters: (patch: Record<string, any>) => void }) {
  const o = b.options, f = page.filters;
  const group = (key: string, label: string, items: Array<{ value: string; label: string }>) => (
    <div className="fl" role="group" aria-label={label} key={key}>
      <span>{label}</span>
      {items.map(it => <button type="button" key={it.value} className={'opt' + (f[key] === it.value ? ' on' : '')} aria-pressed={f[key] === it.value} data-testid={'dash-f-' + key + '-' + it.value} onClick={() => onFilters({ [key]: it.value })}>{it.label}</button>)}
    </div>);
  const all = { value: 'All', label: tr('ws.wc.db_all') }, plain = (xs: string[]) => xs.map(x => ({ value: x, label: x }));
  return (
    <nav className="dshb-rail" aria-label={tr('ws.wc.db_filters')} data-testid="dash-rail">
      {group('wbs', tr('ws.wc.db_f_wbs'), [all, ...plain(o.wbs)])}
      {group('phase', tr('ws.wc.db_f_phase'), [all, ...plain(o.phase)])}
      {group('responsible', tr('ws.wc.db_f_resp'), [all, ...o.responsible])}
      {group('period', tr('ws.wc.db_f_period'), ['week', 'month'].map(p => ({ value: p, label: tr('ws.wc.db_' + p) })))}
    </nav>);
}

function Templates({ b, ro, onUse, onBlank, pages, onPage }: { b: Record<string, any>; ro: boolean; onUse: (t: any) => void; onBlank: () => void; pages: Array<Record<string, any>>; onPage: (page: Record<string, any>, label?: string) => void }) {
  const [all, setAll] = React.useState(false);
  const suggested = React.useMemo(() => { try { return suggestTemplates(b.project, b.schedule, b.ctx); } catch { return FIRST3; } }, [b.project, b.schedule, b.ctx.priced]);
  let list: Array<{ template: any; why: string; missing: any[] }> = suggested;
  if (all) list = [...TEMPLATES, ...(store() ? galleryTemplates(store()) : [])].map((template: any) => ({ template, why: '', missing: [] })); // DSH-040 / DSH-042: add-in and Showcase templates after the built-ins
  const facts = [b.ctx.priced ? tr('ws.wc.db_fact_cost') : tr('ws.wc.db_fact_nocost'), b.baseline ? tr('ws.wc.db_fact_bl') : tr('ws.wc.db_fact_nobl'), b.riskRun ? tr('ws.wc.db_fact_risk') : tr('ws.wc.db_fact_norisk')].join(', ');
  return (
    <section className="dshb-empty" data-testid="dash-page-empty">
      <h3>{tr('ws.wc.db_tpl_title')}</h3>
      <p className="m">{tr('ws.wc.db_tpl_picked', { facts })}</p>
      <div className="tpls">{list.map(({ template: t, why }) => (
        <div className="tpl" key={t.id} title={why || undefined} data-testid={'dash-tpl-' + t.id}>
          <div className="mini" aria-hidden="true">{(t.widgets || []).slice(0, 6).map((w: any, i: number) => <i key={i} className={'mk ' + (w.form === 'kpi' ? 'k' : ['line', 'scurve', 'banana'].includes(w.form) ? 'l' : w.form === 'histogram' ? 'c' : w.form === 'table' ? 't' : w.form === 'stepper' ? 's' : '')} style={{ gridColumn: 'span ' + ((w.layout && w.layout.w) || (w.form === 'kpi' || w.form === 'stepper' ? 12 : 6)) }} />)}</div>
          <b>{t.name}</b><span className="d">{t.description}</span>{t.styleWas ? <span className="dshb-warn" data-testid={'dash-tpl-unknown-' + t.id}>{tr('ws.wc.dfp_tpl_unknown', { s: t.styleWas })}</span> : null}
          <span className="ft">{srcBadge(t.source)}<button type="button" className="btn sm primary" disabled={ro} data-testid={'dash-tpl-use-' + t.id} onClick={() => onUse(t)}>{tr('ws.wc.db_use')}</button></span>
        </div>))}
      </div>
      <div className="dshb-row">
        <button type="button" className="btn" disabled={ro} onClick={onBlank} data-testid="dash-tpl-blank">{tr('ws.wc.db_blank')}</button>
        <button type="button" className="btn" aria-pressed={all} onClick={() => setAll(!all)}>{tr('ws.wc.db_browse')}</button>
        <button type="button" className="btn" onClick={() => b.askAgent(tr('ws.wc.db_ask_prompt'))}>{tr('ws.wc.db_ask')}</button>
      </div>
      <Gallery b={b} ro={ro} pages={pages} onPage={onPage} />
      <Recreate b={b} ro={ro} onPage={onPage} Grid={Grid} pageSvg={pageSvg} />
    </section>);
}

function ExportBox({ b, page, pages, gridRef, onClose, look, fmt0 }: { b: Record<string, any>; page: Record<string, any>; pages: Array<Record<string, any>>; gridRef: { current: HTMLDivElement | null }; onClose: () => void; look: Record<string, any>; fmt0?: string | null }) { // fmt0: the format a Console 'export <fmt>' picked (the Export button takes the focus)
  const goRef = React.useRef<HTMLButtonElement | null>(null);
  React.useEffect(() => { if (fmt0 && goRef.current) goRef.current.focus(); }, [fmt0]);
  const [fmt, setFmt] = React.useState(fmt0 || 'pdf'), [scope, setScope] = React.useState('page'), [msg, setMsg] = React.useState(''), [light, setLight] = React.useState(true);
  const list = scope === 'all' ? pages : [page], head = (pg: Record<string, any>) => [b.title, pg.title, tr('ws.wc.db_data_date', { d: b.dataDate }), b.baseline ? tr('ws.wc.db_baseline', { b: b.baseline }) : tr('ws.wc.db_baseline_none'), tr('ws.wc.db_scenario', { s: b.scenario || tr('ws.wc.db_scen_current') })].join(' · ');
  const go = () => {
    setMsg('');
    if (fmt === 'pdf') return b.print({ scope, light }); // DFS-022: the PDF prints on the light set of the style unless As on screen
    if (fmt === 'xlsx' || fmt === 'csv') {
      const sheets = list.flatMap(pg => pg.widgets.filter((w: any) => w.form !== ADDIN).map((w: any) => { /* a code tile's values stay in its frame */ const t = B.tableOf(b.evaluate(w, pg.filters), b.fmtT); return { name: (list.length > 1 ? pg.title + ' ' : '') + (w.title || w.id), t, pg, rows: [[head(pg)], [w.title || w.id], [], t.head, ...t.rows] }; }));
      if (fmt === 'xlsx') downloadFile(fileBase(b.title, scope === 'all' ? 'dashboard' : page.title) + '.xlsx', writeXlsx(sheets.map(({ name, rows }) => ({ name, rows }))), XLSX_MIME, { stamp: false });
      else sheets.forEach(s => downloadFile(fileBase(b.title, s.name) + '.csv', csvOf({ head: [head(s.pg)], rows: [] }) + '\n' + csvOf(s.t), 'text/csv', { stamp: false }));
      return undefined;
    }
    const grid = gridRef.current && gridRef.current.querySelector('.dshb-grid');
    if (fmt === 'png') { if (!grid) return setMsg(tr('ws.wc.db_no_svg')); const p = pageSvg(grid, head(page)); pngOf(p.text, p.w, p.h, fileBase(b.title, page.title), bgOf(grid)); return undefined; } // D13: one image of the page
    const svgs = grid ? [...grid.querySelectorAll('section.dshb-tile')].map((s): [string | null, SVGSVGElement | null] => [s.getAttribute('aria-label'), s.querySelector<SVGSVGElement>('svg.dshb-ch')]).filter((x): x is [string | null, SVGSVGElement] => !!x[1]) : [];
    if (!svgs.length) return setMsg(tr('ws.wc.db_no_svg'));
    svgs.forEach(([t, s]) => downloadFile(fileBase(b.title, t) + '.svg', svgText(s), 'image/svg+xml', { stamp: false }));
    return undefined;
  };
  const opt = (k: string) => <label key={k} className="dshb-radio"><input type="radio" name="dshb-x" value={k} checked={fmt === k} onChange={() => setFmt(k)} data-testid={'dash-x-' + k} />{tr('ws.wc.db_x_' + k)}</label>;
  return (
    <section className="dshb-export" data-testid="dash-export" aria-label={tr('ws.wc.db_export_title')}>
      <div className="th"><strong>{tr('ws.wc.db_export_title')}</strong><button type="button" className="tm" aria-label={tr('ws.wc.db_close')} onClick={onClose}>×</button></div>
      <div className="tb">
        <fieldset><legend className="sr-only">{tr('ws.wc.db_export_title')}</legend>{['pdf', 'png', 'svg', 'xlsx', 'csv'].map(opt)}</fieldset>
        <label className="dshb-field">{tr('ws.wc.db_pages')}<Select value={scope} onChange={(e: any) => setScope(e.target.value)} data-testid="dash-x-scope" options={[{ value: 'page', label: tr('ws.wc.db_this_page') }, { value: 'all', label: tr('ws.wc.db_all_pages') }]} /></label>
        {fmt === 'pdf' ? <fieldset><legend className="dshb-field">{tr('ws.wc.db_x_look')}</legend>
          {([[true, 'light'], [false, 'screen']] as Array<[boolean, string]>).map(([v, k]) => <label key={k} className="dshb-radio"><input type="radio" name="dshb-xl" checked={light === v} onChange={() => setLight(v)} data-testid={'dash-x-look-' + k} />{tr('ws.wc.db_x_look_' + k)}</label>)}</fieldset> : null}
        <p className="dshb-note" data-testid="dash-x-look-note">{tr('ws.wc.db_x_look_note', { s: styleLabel(look.name), m: tr(look.mode === 'dark' ? 'ws.wc.db_dark' : 'ws.wc.db_light') })}</p>
        <p className="sbox">{tr('ws.wc.db_header', { d: b.dataDate })}</p>
        {msg ? <p className="dshb-note" role="status">{msg}</p> : null}
        <span><button type="button" ref={goRef} className="btn primary" onClick={go} data-testid="dash-x-go">{tr('ws.wc.db_export')}</button></span>
      </div>
    </section>);
}

// DSH-042 (canvas D12): the page as a template on the Community Showcase. Only descriptions and layout go (saveAsTemplate strips names and values);
// Publish needs the no-client-data tick and a look at the preview first. The reader installs it from the post into their gallery.
function ShareBox({ b, page, onClose }: { b: Record<string, any>; page: Record<string, any>; onClose: () => void }) {
  const [name, setName] = React.useState<string>(page.title || ''), [ok, setOk] = React.useState(false), [seen, setSeen] = React.useState(false);
  const [msg, setMsg] = React.useState<string | null>(null), [busy, setBusy] = React.useState(false);
  const nm = name.trim() || page.title || tr('ws.wc.db_new_page'), n = page.widgets.length;
  const s = sharePost(page, { name: nm, consent: ok, title: tr('ws.wc.db_share_post_title', { t: nm }), body: tr('ws.wc.db_share_post_body', { n }) });
  const publish = async () => {
    setBusy(true); setMsg(null);
    try {
      const { getClient } = await import('../community/client.ts'), r = await getClient().post(s.post);
      setMsg(tr('ws.wc.db_share_done'));
      if (b.api) b.api.open('F175', { id: r.post.id });
    } catch (e: any) { setMsg(tr('ws.wc.db_share_failed', { msg: (e && e.message) || String(e) })); } finally { setBusy(false); }
  };
  return (
    <section className="dshb-export dshb-share" data-testid="dash-share" aria-label={tr('ws.wc.db_share_title')}>
      <div className="th"><strong>{tr('ws.wc.db_share_title')}</strong><button type="button" className="tm" aria-label={tr('ws.wc.db_close')} onClick={onClose}>×</button></div>
      <div className="tb">
        <p className="m">{tr('ws.wc.db_share_text', { t: nm })}</p>
        <label className="dshb-field">{tr('ws.wc.db_share_name')}<Input value={name} maxLength={80} onChange={(e: any) => { setName(e.target.value); setSeen(false); }} data-testid="dash-share-name" /></label>
        <label className="dshb-radio"><input type="checkbox" checked={ok} onChange={e => setOk(e.target.checked)} data-testid="dash-share-ok" />{tr('ws.wc.db_share_ok')}</label>
        {seen && s.ok && s.post ? <div className="sbox" data-testid="dash-share-preview"><b>{s.post.title}</b>{s.post.body}<span className="dshb-id">{tr('ws.wc.db_share_tiles', { n })}</span>{s.post.attachment.style ? <span className="dshb-id">{tr('ws.wc.db_share_style', { s: s.post.attachment.style })}</span> : null}</div> : null}
        {msg || !s.ok ? <p className="dshb-note" role="status">{msg || s.error}</p> : null}
        <span className="dshb-row">
          <button type="button" className="btn" onClick={() => setSeen(true)} data-testid="dash-share-preview-btn">{tr('ws.wc.db_share_preview')}</button>
          <button type="button" className="btn primary" disabled={!ok || !seen || !s.ok || busy} onClick={publish} data-testid="dash-share-publish">{tr('ws.wc.db_share_publish')}</button>
        </span>
      </div>
    </section>);
}

function Present({ b, pages, start, onLeave, mode }: { b: Record<string, any>; pages: Array<Record<string, any>>; start: number; onLeave: () => void; mode?: string | null }) {
  const [{ i, left }, setT] = React.useState({ i: Math.max(0, start), left: 30 }), ref = React.useRef<HTMLDivElement | null>(null), n = pages.length;
  const go = (k: number) => setT({ i: (k + n) % n, left: 30 });
  React.useEffect(() => { const h = setInterval(() => setT(t => (t.left > 1 ? { ...t, left: t.left - 1 } : { i: (t.i + 1) % n, left: 30 })), 1000); return () => clearInterval(h); }, [n]);
  React.useEffect(() => {
    const el = ref.current; if (el) { el.focus(); if (el.requestFullscreen) el.requestFullscreen().catch(bestEffort('present: full screen refused, the overlay still fills the window')); }
    return () => { if (document.fullscreenElement) document.exitFullscreen().catch(bestEffort('present: leave full screen')); };
  }, []);
  const key = (e: React.KeyboardEvent) => { if (e.key === 'Escape') onLeave(); else if (e.key === 'ArrowRight') go(i + 1); else if (e.key === 'ArrowLeft') go(i - 1); };
  const pg = pages[i % n], look = { ...normalizeStyle(pg.style), ...(mode ? { mode } : {}) };
  React.useEffect(() => { loadStyleFonts(look); }, [look.name, look.skin]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div ref={ref} className="dshb-present" role="dialog" aria-modal="true" aria-label={tr('ws.wc.db_present')} tabIndex={-1} onKeyDown={key} data-testid="dash-present" style={tokensOf(look) as React.CSSProperties}>
      <div className="dshb-pband"><h2>{b.title} · {pg.title}</h2><span className="dd">{tr('ws.wc.db_data_date', { d: b.dataDate })}</span><span className="sp" />
        <span>{tr('ws.wc.db_present_band', { i: (i % n) + 1, n, s: left })}</span><button type="button" className="btn sm" onClick={onLeave}>{tr('ws.wc.db_leave')}</button></div>
      <Grid page={pg} b={b} edit={false} onPage={() => {}} testid="dash-present-grid" look={look} />
    </div>);
}

// ---------------------------------------------------------------- the Dashboard tab body
export default function Board({ b, c, page, setPage, overview }: BoardProps) {
  const [edit, setEdit] = React.useState(false), [wEdit, setWEdit0] = React.useState<string | null>(null), [wSec, setWSec] = React.useState<string | null>(null), [crossAll, setCrossAll] = React.useState<any>(null), [viewForms, setViewForms] = React.useState<Record<string, Record<string, string>>>({}), [painter, setPainter] = React.useState<any>(null), [panel, setPanel] = React.useState<string | null>(null), [present, setPresent] = React.useState(false), [printing, setPrinting] = React.useState<any>(null);
  // DSH-006 (D4: shared and personal): every role may keep a personal copy per user and project in this browser; a viewer opens on theirs
  const readMine = () => (store() ? B.readPersonal(store()!, b.code, b.user) : null);
  const [mine, setMine] = React.useState<any>(readMine), [viewMine, setViewMine] = React.useState(!!mine && b.ro);
  React.useEffect(() => { const m = readMine(); setMine(m); setViewMine(!!m && b.ro); }, [b.code, b.user, b.ro]); // eslint-disable-line react-hooks/exhaustive-deps
  const keepMine = (m: any) => { if (store()) B.writePersonal(store()!, b.code, m, b.user); setMine(m); };
  const gridRef = React.useRef<HTMLDivElement | null>(null), [local, setLocal] = React.useState<Record<string, any>>({}); // a viewer's filters: on screen only, the shared board is read-only
  const personal = viewMine && !!mine, boards = personal ? mine : b.boards, ro = b.ro && !personal;
  const save = (next: any, label: string, legacy?: any) => { if (personal) keepMine(B.boardsOf({ boards: next })); else b.save(next, label, legacy); }; // a copy edit never reaches ext.DASH
  const makeCopy = () => { keepMine(mine || { pages: b.boards.pages }); setViewMine(true); };
  const putPage = (pg: Record<string, any>, label: string) => save({ pages: boards.pages.map((x: any) => (x.id === pg.id ? pg : x)) }, label);
  const cur: Record<string, any> | null = boards.pages.find((p: any) => p.id === page) || null, legacy = !cur && c.state.pages.find((p: any) => p.id === page);
  const view: Record<string, any> | null = cur && ro && local[cur.id] ? { ...cur, filters: local[cur.id] } : cur;
  const setWEdit = (id: string | null, sec?: string | null) => { setWEdit0(id); setWSec(sec || null); setPainter(null); };
  // DFS-008: the cross-filter of the open page (on screen only); Esc or the chip clears it, so does a page switch. DFS-009: Esc ends the painter too
  const cross = crossAll && cur && crossAll.page === cur.id ? crossAll : null, setCross = (x: any) => setCrossAll(x && cur ? { ...x, page: cur.id } : null);
  React.useEffect(() => {
    if (!cross && !painter) return undefined;
    const esc = (e: KeyboardEvent) => { const tg = e.target as HTMLElement | null; if (e.key !== 'Escape' || e.defaultPrevented || (tg && /^(INPUT|TEXTAREA|SELECT)$/.test(tg.tagName))) return; if (painter) setPainter(null); else setCrossAll(null); };
    window.addEventListener('keydown', esc); return () => window.removeEventListener('keydown', esc);
  }, [!!cross, !!painter]); // eslint-disable-line react-hooks/exhaustive-deps
  // DFS-020 / DFS-022: the page style; a viewer's Light / Dark is their own (on screen only, like their filters)
  const [myMode, setMyMode] = React.useState<Record<string, string>>({});
  const look = { ...normalizeStyle(cur && cur.style), ...(ro && cur && myMode[cur.id] ? { mode: myMode[cur.id] } : {}) }, tok = tokensOf(look);
  const setLook = (patch: Record<string, any>) => { if (!cur) return; if (ro) { if (patch.mode) setMyMode({ ...myMode, [cur.id]: patch.mode }); return; }
    const rest = { ...cur }, next = { ...normalizeStyle(cur.style), ...patch }; delete rest.styleWas; putPage({ ...rest, style: next }, tr('ws.wc.db_style_set', { s: styleLabel(next.name) + ' · ' + next.skin + ' · ' + next.mode })); };
  // canvas D11: the agent's open proposal on this page as ghost tiles (not while editing, not on a personal copy); Change… opens the D04 editor on its widget
  const prop: any = React.useMemo(() => openDashProposal(b.msgs, b.dash), [b.msgs, b.dash]);
  const ghost = prop && view && !edit && !personal ? B.ghostOf(view, prop.dash.after, prop.dash.widget) : null;
  // a proposal that makes a page the board has not got yet: its own "Proposed page · not applied" tab, read only, every widget a ghost; Accept or Discard ends it
  const propNew = prop && !personal ? B.proposedPage(boards, prop.dash.after, prop.dash.page) : null, previewing = !!propNew && page === propNew.id;
  const propGhost = previewing && propNew ? B.ghostOf({ ...propNew, widgets: [] }, prop.dash.after, prop.dash.widget) : null;
  const propPage = prop && B.boardsOf(prop.dash.after).pages.find((p: any) => p.id === prop.dash.page), propWidget = propPage && propPage.widgets.find((w: any) => w.id === prop.dash.widget);
  const editing = !!(propWidget && b.propEdit === prop.t);
  const tileW = wEdit && edit && !ro && cur ? cur.widgets.find((w: any) => w.id === wEdit) : null; // canvas D04: the editor opened from a tile's menu in Edit
  React.useEffect(() => { if (editing && boards.pages.some((p: any) => p.id === prop.dash.page)) setPage(prop.dash.page); }, [editing]); // eslint-disable-line react-hooks/exhaustive-deps
  const onOverview = !previewing && (page === 'overview' || (!cur && !legacy));
  React.useEffect(() => { if (!printing) return undefined; const t = setTimeout(() => { document.body.classList.add('dshb-printing'); window.print(); document.body.classList.remove('dshb-printing'); setPrinting(null); }, 50); return () => clearTimeout(t); }, [printing]);
  const printLook = (pg: Record<string, any>) => ({ ...normalizeStyle(pg.style), ...(printing && printing.light ? { mode: 'light' } : pg === cur ? { mode: look.mode } : {}) });
  const bb = { ...b, print: setPrinting };
  React.useEffect(() => { loadStyleFonts(look); }, [look.name, look.skin]); // eslint-disable-line react-hooks/exhaustive-deps -- DFS fonts: only a look that draws with a web font fetches it
  // DFS-020 page details (PageDetails.jsx): the Console line, the Tactile thumb and the Ledger keys run these, the same calls as the rail, Style and Export
  const [xfmt, setXfmt] = React.useState<string | null>(null);
  const onFilters = (f: Record<string, any>) => (ro ? setLocal({ ...local, [cur!.id]: B.setFilters(view, f).filters }) : putPage(B.setFilters(cur, f), tr('ws.wc.db_filters')));
  const toggleEdit = ro ? null : () => { setEdit(x => !x); setWEdit(null); };
  const ctl = cur ? { ro, onFilters, setLook, toggleEdit, dataDate: b.dataDate, openExport: (f: string) => { setXfmt(f); setPanel('export'); } } : null;
  // Ledger keys (shown on its toolbar), on the whole board while the focus is in it: F the filter rail, E Edit; not while typing
  const boardKeys = (e: any) => {
    const tg = e.target as HTMLElement | null;
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || (tg && (/^(INPUT|TEXTAREA|SELECT)$/.test(tg.tagName) || tg.isContentEditable))) return;
    const k = e.key.toLowerCase(), rail = k === 'f' ? e.currentTarget.querySelector('[data-testid="dash-rail"] .opt.on, [data-testid="dash-rail"] .opt') : null;
    if (rail) { e.preventDefault(); rail.focus(); } else if (k === 'e' && toggleEdit) { e.preventDefault(); toggleEdit(); }
  };
  const addPage = () => { const p = B.newPage(boards.pages, ''); save({ pages: [...boards.pages, p] }, tr('ws.wc.dc_add_page')); setPage(p.id); setPanel(null); };
  // DSH-041: the code tiles of the add-ins that run now (windows placed on dashboard.tile / kpi.card)
  const tiles = [...new Set(runtimeFeatures().filter((d: any) => d.ext && d.ext.key).map((d: any) => d.ext.key))].map(recordOf).filter(Boolean)
    .flatMap((r: any) => tileWindows(r.manifest).map((t: any) => ({ ...t, id: 'x:' + r.key + ':' + t.window, m: r.manifest })));
  const addWidget = (v: string) => {
    if (!cur || !v) return;
    const tile = tiles.find((t: any) => t.id === v);
    if (tile) { putPage(B.addWidget(cur, codeTileDescription(tile.m, tile.window), { x: 0, y: B.firstFreeRow(cur) }), tr('ws.wc.db_add_widget')); return; }
    const row = CATALOGUE.find(x => x.id === v), n = ((k: number) => { while (cur.widgets.some((w: any) => w.id === 'E' + k)) k++; return k; })(1);
    const desc = row ? row.description : DC.TYPES.includes(v) ? toDescription(DC.normalizeElement({ id: 'E' + n, type: v })) : null;
    if (desc) putPage(B.addWidget(cur, desc), tr('ws.wc.db_add_widget'));
  };
  const useTemplate = (t: any) => usePage(applyTemplate(t, b.project, b.schedule, b.ctx).page, t.name);
  const usePage = (page: Record<string, any>, name?: string) => { // AUTO-DASH AD-03: a gallery page lands the same way, one undo step
    if (cur) putPage({ ...page, id: cur.id, title: cur.title || name }, name || '');
    else { const p = { ...page, id: B.newPage(boards.pages, '').id }; save({ pages: [...boards.pages, p] }, name || ''); setPage(p.id); }
    setPanel(null);
  };
  const editOverview = () => { save({ pages: [B.overviewPage(), ...boards.pages.filter((p: any) => p.id !== B.OVERVIEW_ID)] }, tr('ws.wc.db_edit')); setEdit(true); };
  const presentPages = boards.pages.filter((p: any) => p.widgets.length);
  const lockTip = ro ? tr('ws.wc.db_ro_reason') : undefined;
  const fams = [...new Set(CATALOGUE.map(r => r.family))];
  // the Shared / My copy switch sits under More (canvas D01: the page toolbar stays one row); My copy makes the copy when there is none
  const copySwitch = (
    <span className="dsh-zoom" role="group" aria-label={tr('ws.wc.db_v_label')}>
      <button type="button" className={'btn' + (personal ? '' : ' primary')} aria-pressed={!personal} onClick={() => setViewMine(false)} data-testid="dash-view-shared">{tr('ws.wc.db_v_shared')}</button>
      <button type="button" className={'btn' + (personal ? ' primary' : '')} aria-pressed={personal} title={mine ? undefined : tr('ws.wc.db_copy')} onClick={makeCopy} data-testid="dash-view-mine">{tr('ws.wc.db_v_mine')}</button>
    </span>);
  const actions = (
    <>
      {onOverview && !cur ? <button type="button" className="btn" disabled={ro} title={lockTip} onClick={editOverview} data-testid="dash-edit">{tr('ws.wc.db_edit')}</button> : null}
      {legacy ? <button type="button" className="btn" disabled={ro} title={lockTip} data-testid="dash-convert" onClick={() => { const p = B.pageFromLegacy(legacy); b.save({ pages: [...b.boards.pages, p] }, tr('ws.wc.db_convert'), c.state.pages.filter((x: any) => x.id !== legacy.id)); }}>{tr('ws.wc.db_convert')}</button> : null}
      {cur ? <>
        <button type="button" className={'btn' + (panel === 'tpl' ? ' primary' : '')} disabled={ro} title={lockTip} onClick={() => setPanel(panel === 'tpl' ? null : 'tpl')} data-testid="dash-templates">{tr('ws.wc.db_templates')}</button>
        <Select aria-label={tr('ws.wc.db_add_widget')} value="" disabled={ro} title={lockTip} style={{ width: 130 }} data-testid="dash-add-element" onChange={(e: any) => addWidget(e.target.value)}>
          <option value="">+ {tr('ws.wc.db_widget')}</option>
          <optgroup label={tr('ws.wc.db_elements')}>{DC.TYPES.map((ty: string) => <option key={ty} value={ty}>{tr('ws.wc.dc_t_' + ty)}</option>)}</optgroup>
          {fams.map(f => <optgroup key={f} label={f}>{CATALOGUE.filter(r => r.family === f).map(r => <option key={r.id} value={r.id}>{r.id} · {r.title}</option>)}</optgroup>)}
          {tiles.length ? <optgroup label={tr('ws.wc.db_addins')}>{tiles.map((t: any) => <option key={t.id} value={t.id}>{t.name}</option>)}</optgroup> : null}
        </Select>
        <button type="button" className={'btn' + (edit ? ' primary' : '')} disabled={ro} title={lockTip} aria-pressed={edit} onClick={() => { setEdit(!edit); setWEdit(null); }} data-testid="dash-edit">{edit ? tr('ws.wc.db_done') : tr('ws.wc.db_edit')}</button>
        {edit && !ro && cur.widgets.length > 1 ? <button type="button" className={'btn' + (painter ? ' primary' : '')} aria-pressed={!!painter} title={tr('ws.wc.dff_painter_tip')} data-testid="dash-painter"
          onClick={() => setPainter(painter ? null : { src: null, keep: false, page: cur.id })} onDoubleClick={() => setPainter((p: any) => ({ ...(p || { src: null, page: cur.id }), keep: true }))}>{tr('ws.wc.dff_painter')}</button> : null}
        {cur.id === B.OVERVIEW_ID ? <button type="button" className="btn" disabled={ro} title={tr('ws.wc.db_reset_tip')} onClick={() => { save({ pages: boards.pages.filter((p: any) => p.id !== B.OVERVIEW_ID) }, tr('ws.wc.db_reset')); setEdit(false); }} data-testid="dash-reset">{tr('ws.wc.db_reset')}</button> : null}
        <button type="button" className={'btn' + (panel === 'export' ? ' primary' : '')} onClick={() => { setXfmt(null); setPanel(panel === 'export' ? null : 'export'); }} data-testid="dash-export-btn">{tr('ws.wc.db_export')}</button>
        <button type="button" className={'btn' + (panel === 'share' ? ' primary' : '')} disabled={!cur.widgets.length} onClick={() => setPanel(panel === 'share' ? null : 'share')} data-testid="dash-share-btn">{tr('ws.wc.db_share')}</button>
      </> : null}
      <button type="button" className="btn" disabled={!presentPages.length} onClick={() => setPresent(true)} data-testid="dash-present-btn">{tr('ws.wc.db_present')}</button>
    </>);
  return (
    <>
      {b.ro || personal ? (
        <div className="dshb-lock" role="status" data-testid="dash-lock">
          {personal ? <><span>{tr('ws.wc.db_mine')}</span><button type="button" className="btn sm" title={tr('ws.wc.db_reset_shared_tip')} onClick={() => keepMine({ pages: b.boards.pages })} data-testid="dash-reset-shared">{tr('ws.wc.db_reset_shared')}</button>
            <button type="button" className="btn sm" onClick={() => { keepMine(null); setViewMine(false); }}>{tr('ws.wc.db_drop_copy')}</button></>
            : <><b>{tr('ws.wc.db_ro')}</b><span>— {tr('ws.wc.db_ro_text')}</span>
              <button type="button" className="btn sm" data-testid="dash-copy" onClick={makeCopy}>{tr('ws.wc.db_copy')}</button></>}
        </div>) : null}
      <PageBar c={c} page={cur ? cur.id : legacy ? legacy.id : previewing ? propNew.id : 'overview'} setPage={(p: string) => { setPage(p); setPanel(null); setEdit(false); setWEdit(null); }} boards={propNew ? [...boards.pages, { ...propNew, title: tr('ws.wc.db_ghost_page', { t: propNew.title || tr('ws.wc.db_new_page') }) }] : boards.pages} onAddPage={ro ? undefined : addPage} moreItems={copySwitch}>{actions}</PageBar>
      {editing ? (
        <div className="dshb" data-testid="dash-board" data-dstyle={look.name} data-dmode={look.mode} style={{ ...tok, zoom: c.state.zoom / 100 } as React.CSSProperties}>
          <WidgetEditor key={prop.t + ':' + prop.dash.hash} b={b} desc={propWidget} filters={propPage.filters} onDone={(d) => b.reviseProposal(prop.t, d)} onCancel={b.closeProposalEdit} />
        </div>
      ) : tileW ? (
        <div className="dshb" data-testid="dash-board" data-dstyle={look.name} data-dmode={look.mode} style={{ ...tok, zoom: c.state.zoom / 100 } as React.CSSProperties}>
          <WidgetEditor key={cur!.id + ':' + tileW.id} b={b} desc={tileW} filters={cur!.filters} section={wSec} onCancel={() => setWEdit(null)} gantt={{ on: b.ganttPane(tileW.id), set: b.setGanttPane }}
            onDone={(d) => { const pg = B.setWidget(cur, tileW.id, d), L = tileW.layout, h = d.options && d.options.height; // DFS-007: a height snaps the tile to grid rows
              putPage(h && h !== tileW.options.height ? B.resizeWidget(pg, tileW.id, L.w, B.rowsFor(h, pitchOf(look))) : pg, tr('ws.wc.db_ed_saved', { t: d.title || tileW.id })); setWEdit(null); return { ok: true }; }} />
        </div>
      ) : cur && view ? (
        <div className="dshb" data-testid="dash-board" data-dstyle={look.name} data-dmode={look.mode} data-dskin={look.skin} style={{ ...tok, zoom: c.state.zoom / 100 } as React.CSSProperties} onKeyDown={boardKeys}>
          <TitleBand b={b} page={view} chips={!!cur.widgets.length} tools={<StylePicker look={look} canStyle={!ro} onChange={setLook} />} />
          {cur.styleWas ? <p className="dshb-warn" role="status" data-testid="dash-style-unknown">{tr(ro ? 'ws.wc.dfp_unknown_ro' : 'ws.wc.dfp_unknown', { s: cur.styleWas })}</p> : null}
          {panel === 'export' ? <ExportBox key={xfmt || 'x'} fmt0={xfmt} b={bb} page={view} pages={presentPages} gridRef={gridRef} look={look} onClose={() => { setPanel(null); setXfmt(null); }} /> : null}
          {panel === 'share' ? <ShareBox key={cur.id} b={b} page={cur} onClose={() => setPanel(null)} /> : null}
          {panel === 'tpl' || !cur.widgets.length ? <Templates b={b} ro={ro} onUse={useTemplate} onBlank={() => { setPanel(null); setEdit(true); }} pages={boards.pages} onPage={usePage} /> : null}
          {cur.widgets.length ? (
            <div className="dshb-body">
              <Rail b={b} page={view} onFilters={onFilters} />
              <div ref={gridRef} className="dshb-main">{ghost ? <Grid page={ghost.page} b={b} edit={false} marks={ghost.marks} onPage={() => {}} look={look} /> : <>
                <Grid bar={<XBar page={view} cross={cross} onClear={() => setCrossAll(null)} b={b} />} page={view} b={b} edit={edit && !ro} ro={ro} onPage={putPage} onEditWidget={setWEdit} look={look} cross={cross} setCross={setCross}
                  forms={ro ? viewForms[cur.id] || {} : null} setForms={(f: Record<string, string>) => setViewForms({ ...viewForms, [cur.id]: f })} painter={edit && !ro ? painter : null} setPainter={setPainter} ctl={ctl} /></>}</div>
            </div>) : null}
        </div>
      ) : propGhost && propNew ? (
        <div className="dshb" data-testid="dash-board" data-dstyle={look.name} data-dmode={look.mode} style={{ ...tok, zoom: c.state.zoom / 100 } as React.CSSProperties}>
          <TitleBand b={b} page={propNew} />
          <div className="dshb-main"><Grid page={propGhost.page} b={b} edit={false} marks={propGhost.marks} onPage={() => {}} /></div>
        </div>
      ) : legacy ? <div style={{ zoom: c.state.zoom / 100 }}><DashCompose c={c} page={legacy.id} /></div> : overview}
      {present ? <Present b={b} pages={presentPages} mode={ro && cur ? myMode[cur.id] : null} start={Math.max(0, presentPages.findIndex((p: any) => p.id === page))} onLeave={() => setPresent(false)} /> : null}
      {printing ? (
        <div className="dshb-print" aria-hidden="true">
          {(printing.scope === 'all' ? presentPages : [cur]).filter(Boolean).map((pg: any) => <div key={pg.id} className="dshb-ppage" style={tokensOf(printLook(pg)) as React.CSSProperties}><TitleBand b={b} page={pg} chips /><Grid print page={pg} b={b} edit={false} onPage={() => {}} testid={'dash-print-' + pg.id} look={printLook(pg)} /></div>)}
        </div>) : null}
    </>);
}
