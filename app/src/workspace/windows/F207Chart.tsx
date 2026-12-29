import React, { useRef, useState } from 'react'; // F207 Pipeline: the chart cards and the big chart view. Specs come from logic/pipeline.js (crew demand against its limit, float spread, DCMA radar against 95 %, S-curve, Monte Carlo finish). Plain SVG; colours from CSS classes (f207.css), copied in at SVG export so the file opens anywhere.

type TranslateFn = (key: string, vars?: Record<string, unknown>) => string;

export interface PipelineChartSpec {
  t: 'hist' | 'mc' | 'line' | 'radar';
  vals?: number[];
  cats?: string[];
  limit?: number | null;
  marks?: [number, string][];
  ser?: [string, number[]][];
  mark?: number | null;
  ylab?: string;
  thr?: number;
  axes?: string[];
}

export interface ChartSvgProps {
  ch?: PipelineChartSpec | null;
  w?: number;
  h?: number;
  big?: boolean;
  t: TranslateFn;
  testid?: string;
}

export function ChartSvg({ ch, w = 160, h = 72, big = false, t, testid }: ChartSvgProps) { // a chart spec drawn into a box of w x h; big adds axis labels and values
  if (!ch) return null;
  const pad = big ? { l: 40, r: 14, t: 16, b: 30 } : { l: 2, r: 2, t: 4, b: 4 };
  const iw = w - pad.l - pad.r, ih = h - pad.t - pad.b;
  const lab = (x: number, y: number, s: string, cls = 'f207-ch-lab', anchor: 'start' | 'middle' | 'end' = 'middle', key?: string | number) => <text key={key} x={x} y={y} className={cls} textAnchor={anchor}>{s}</text>;
  let body = null;
  if (ch.t === 'hist' || ch.t === 'mc') {
    const vals = ch.vals || [], max = Math.max(1, ...vals, ch.limit || 0), bw = iw / Math.max(1, vals.length);
    const y = (v: number) => pad.t + ih - (v / max) * ih;
    body = (
      <g>
        {vals.map((v, i) => (
          <rect key={i} x={pad.l + i * bw + 1} y={y(v)} width={Math.max(1, bw - 2)} height={Math.max(0, pad.t + ih - y(v))}
            className={ch.limit != null && v > ch.limit ? 'f207-ch-bar over' : 'f207-ch-bar'} />
        ))}
        {ch.limit != null ? <line x1={pad.l} x2={pad.l + iw} y1={y(ch.limit)} y2={y(ch.limit)} className="f207-ch-limit" /> : null}
        {ch.limit != null && big ? lab(pad.l + iw, y(ch.limit) - 4, t('ws.pl.limit_mark', { n: ch.limit }), 'f207-ch-lab', 'end') : null}
        {(ch.marks || []).map(([x, l], i) => {
          const mx = pad.l + (x + 0.5) * bw;
          return (
            <g key={l}>
              <line x1={mx} x2={mx} y1={pad.t} y2={pad.t + ih} className={'f207-ch-mark ' + (l === 'plan' ? 'plan' : '')} />
              {big || i > 0 ? lab(mx, pad.t + (big ? 10 : 8) + i * (big ? 12 : 0), l === 'plan' ? t('ws.pl.plan_mark') : l, 'f207-ch-lab mk') : null}
            </g>
          );
        })}
        {big ? vals.map((_, i) => lab(pad.l + i * bw + bw / 2, h - 16, (ch.cats || [])[i] || '', undefined, undefined, i)) : null}
        {big ? lab(pad.l - 6, pad.t + 8, String(max), 'f207-ch-lab', 'end') : null}
      </g>
    );
  } else if (ch.t === 'line') {
    const vals = (ch.ser && ch.ser[0] && ch.ser[0][1]) || [], max = Math.max(1, ...vals), n = Math.max(1, vals.length - 1);
    const pt = (v: number, i: number): [number, number] => [pad.l + (i / n) * iw, pad.t + ih - (v / max) * ih];
    const d = vals.map((v, i) => (i ? 'L' : 'M') + pt(v, i).map((q) => q.toFixed(1)).join(',')).join(' ');
    const mx = ch.mark != null ? pt(0, ch.mark)[0] : null;
    body = (
      <g>
        <path d={d} className="f207-ch-line" />
        {mx != null ? <line x1={mx} x2={mx} y1={pad.t} y2={pad.t + ih} className="f207-ch-mark" /> : null}
        {mx != null && big ? lab(mx, pad.t + 10, t('ws.pl.data_mark'), 'f207-ch-lab mk') : null}
        {big ? vals.map((v, i) => (i % Math.ceil(vals.length / 12) === 0 ? lab(pt(v, i)[0], h - 16, (ch.cats || [])[i] || '', undefined, undefined, i) : null)) : null}
        {big ? lab(pad.l - 6, pad.t + 8, max + ' ' + (ch.ylab || ''), 'f207-ch-lab', 'end') : null}
      </g>
    );
  } else if (ch.t === 'radar') {
    const vals = ch.vals || [], n = vals.length, cx = w / 2, cy = h / 2, r = Math.min(w, h) / 2 - (big ? 34 : 6);
    const at = (i: number, v: number): [number, number] => { const a = -Math.PI / 2 + (2 * Math.PI * i) / n; return [cx + Math.cos(a) * r * v / 100, cy + Math.sin(a) * r * v / 100]; };
    const poly = (v: number | number[]) => vals.map((_, i) => at(i, typeof v === 'number' ? v : v[i]).map((q) => q.toFixed(1)).join(',')).join(' ');
    body = (
      <g>
        {[100, 50].map((v) => <polygon key={v} points={poly(v)} className="f207-ch-grid" />)}
        <polygon points={poly(ch.thr || 95)} className="f207-ch-thr" />
        {big ? lab(cx, cy - r * (ch.thr || 95) / 100 - 4, t('ws.pl.target_mark', { n: ch.thr || 95 }), 'f207-ch-lab mk') : null}
        <polygon points={poly(vals)} className="f207-ch-area" />
        {big ? (ch.axes || []).map((a, i) => { const [x, y] = at(i, 118); return <g key={i}>{lab(x, y + 3, (a.length > 18 ? a.slice(0, 17) + '…' : a))}</g>; }) : null}
      </g>
    );
  }
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width={w} height={h} className={'f207-ch' + (big ? ' big' : '')} role="img" data-testid={testid}
      aria-label={chartTitle(ch, t)}>
      {body}
    </svg>
  );
}

export const chartTitle = (ch: PipelineChartSpec | null | undefined, t: TranslateFn): string => (!ch ? '' : t(ch.t === 'hist' ? (ch.limit != null ? 'ws.pl.ct_hist' : 'ws.pl.ct_float') : ch.t === 'line' ? 'ws.pl.ct_line' : ch.t === 'radar' ? 'ws.pl.ct_radar' : 'ws.pl.ct_mc'));

export function chartRows(ch: PipelineChartSpec | null | undefined, t: TranslateFn): { head: string[]; rows: (string | number)[][] } { // the chart as rows: [label, value, extra?] for the Data view
  if (!ch) return { head: [], rows: [] };
  if (ch.t === 'radar') return { head: [t('ws.pl.col_axis'), t('ws.pl.col_pass')], rows: (ch.axes || []).map((a, i) => [a, (ch.vals || [])[i]]) };
  if (ch.t === 'line') return { head: [t('ws.pl.col_month'), t('ws.pl.col_cum') + ' (' + (ch.ylab || '') + ')'], rows: (ch.cats || []).map((c, i) => [c, (ch.ser?.[0]?.[1] || [])[i]]) };
  if (ch.t === 'mc') return { head: [t('ws.pl.col_cat'), t('ws.pl.col_runs')], rows: (ch.cats || []).map((c, i) => [c, (ch.vals || [])[i]]) };
  return { head: ch.limit != null ? [t('ws.pl.col_cat'), t('ws.pl.col_val'), t('ws.pl.col_limit')] : [t('ws.pl.col_cat'), t('ws.pl.col_val')], rows: (ch.cats || []).map((c, i) => (ch.limit != null ? [c, (ch.vals || [])[i], ch.limit] : [c, (ch.vals || [])[i]])) };
}

export function svgFile(svgEl: SVGSVGElement | null | undefined): string { // an SVG file of the chart as drawn now, with the colours the theme gives it written in
  if (!svgEl) return '';
  const clone = svgEl.cloneNode(true) as SVGSVGElement;
  const src = svgEl.querySelectorAll('*'), dst = clone.querySelectorAll('*');
  src.forEach((el, i) => {
    const cs = window.getComputedStyle(el);
    for (const p of ['fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'opacity', 'font-size', 'font-family', 'font-weight']) {
      const v = cs.getPropertyValue(p);
      if (v) dst[i].setAttribute(p, v);
    }
  });
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  return '<?xml version="1.0" encoding="UTF-8"?>\n' + clone.outerHTML;
}

export interface ChartViewProps {
  node?: { why?: string } | null;
  ch?: PipelineChartSpec | null;
  t: TranslateFn;
  sources?: string;
  onSvg: (svg: string) => void;
  faded?: boolean;
}

export function ChartView({ node, ch, t, sources, onSvg, faded }: ChartViewProps) { // the big view of one chart: Chart | Data toggle and SVG export
  const [view, setView] = useState<'chart' | 'data'>('chart');
  const ref = useRef<HTMLDivElement | null>(null);
  const rows = chartRows(ch, t);
  return (
    <div className="f207-chartview" data-testid="f207-chartview">
      <div className="f207-row">
        <div className="f207-seg" role="group" aria-label={t('ws.pl.chart_view') + ' / ' + t('ws.pl.data_view')}>
          <button type="button" className={view === 'chart' ? 'on' : ''} aria-pressed={view === 'chart'} onClick={() => setView('chart')} data-testid="f207-cv-chart">{t('ws.pl.chart_view')}</button>
          <button type="button" className={view === 'data' ? 'on' : ''} aria-pressed={view === 'data'} onClick={() => setView('data')} data-testid="f207-cv-data">{t('ws.pl.data_view')}</button>
        </div>
        <span className="f207-grow" />
        <button type="button" className="btn sm" disabled={!ch} title={ch ? t('ws.pl.svg_tip') : t('ws.pl.chart_none')}
          onClick={() => onSvg(svgFile(ref.current && ref.current.querySelector('svg')))} data-testid="f207-cv-svg">{t('ws.pl.svg')}</button>
      </div>
      {sources ? <div className="f207-muted">{t('ws.pl.chart_src', { list: sources })}</div> : null}
      {!ch ? <div className="f207-empty">{t('ws.pl.chart_none')}</div> : (
        <>
          <div ref={ref} className={'f207-chartbig' + (faded ? ' faded' : '')} hidden={view !== 'chart'}><ChartSvg ch={ch} w={640} h={300} big t={t} testid="f207-bigchart" /></div>
          {view === 'data' ? (
            <table className="f207-table" data-testid="f207-cv-table">
              <thead><tr>{rows.head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
              <tbody>{rows.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody>
            </table>
          ) : null}
        </>
      )}
      {node && node.why ? <p className="f207-muted">{node.why}</p> : null}
    </div>
  );
}
