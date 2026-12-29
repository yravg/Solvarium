import React from 'react';
import { tr } from '../i18n/index.ts';
import { Select, Input, Segmented, Tabs } from '../design/ui';
import Chart from './Chart.tsx';
import { normalizeDescription, SOURCE_KEYS, PERIODS } from './describe.js';
import { sampleResult, SAMPLE_DATA_DAY } from './forms/sample.ts';
import { mergeFormat, tileVars, ruleHit } from './format.ts';

export interface WidgetEditorGantt {
  on: boolean;
  set: (on: boolean, desc: Record<string, any>) => void;
}

export interface WidgetEditorProps {
  b: Record<string, any>;
  desc: Record<string, any>;
  filters: Record<string, any>;
  onDone: (desc: Record<string, any>) => Promise<{ ok?: boolean; error?: string } | void> | { ok?: boolean; error?: string } | void;
  onCancel: () => void;
  gantt?: WidgetEditorGantt | null;
  section?: string | null;
}

// Canvas D04 (widget editor: Data, Form, Options, live preview, the saved description) and DFS F01-F04 (the Format tab), opened from the agent's
// proposal card (canvas D11 Change…) on the proposed widget, or from a tile's menu in Edit (Edit widget…). Every field writes the description;
// normalizeDescription (the trust boundary; format.js for the Format block) checks it, the preview draws it on the open project. Each change
// can be undone here (toast, Ctrl+Z); Done hands the description to onDone (dashApp.dashRevise: the card's proposal changes, the board only on
// Accept; a tile: the board, one undo step). gantt = { on, set(on, desc) }: the "Show on Gantt as a pane" switch. section: the Format section to open.
const FORMS = ['histogram', 'stacked', 'line', 'scurve', 'banana', 'flow', 'pie', 'kpi', 'heatmap', 'smallmultiples', 'sparktable', 'bullet', 'kpispark', 'scatter', 'timeloc', 'network', 'ganttstrip', 'distribution', 'ranked', 'waterfall', 'stagebar', 'statusstrip', 'mta']; // the forms D04 draws (AD-70: the six project-data forms too); the widget's own form is added when it is another
const SPLITS = ['', 'costCentre', 'component', 'member'], OWNERS = ['', 'project', 'phase', 'wbs'], RAG = ['red', 'amber', 'green'];
const TABS = ['data', 'form', 'options', 'format'], SECS = ['series', 'axes', 'legend', 'colours', 'sort', 'tile'] as const;
const HEX = /^#[0-9a-fA-F]{6}$/;
// shortcut: the swatches when the page style's palette cannot be read (before the first paint); the editor reads var(--c1..c8) of its own style
const PAL8 = ['#0A7473', '#7FB9B7', '#1E3A8A', '#D97706', '#7C3AED', '#A3A3A3', '#16A34A', '#B4793A'];
const TINTS = ['#FFFFFF', '#F6FAF9', '#FFFBEB'];
const FIELDS = ['wbs', 'phase', 'responsible', 'status'], STATUSES = ['Not started', 'Active', 'Complete'];
const t = (k: string, p?: Record<string, any>) => tr('ws.wc.dff_' + k, p);
const numOrNull = (s: unknown): number | null => (s === '' || s == null ? null : Number.isFinite(+s) ? +s : NaN);

/** the house segmented control for one enum: items [value, label]; value null = none picked (the style's own) */
function Seg({ label, value, items, onChange, testid }: { label: string; value: string | null; items: Array<[string, string]>; onChange: (v: string) => void; testid?: string }) {
  return <span className="dshb-fseg"><span className="lab">{label}</span><Segmented label={label} value={value} onChange={onChange}
    items={items.map(([v, l]) => ({ value: v, label: l, testid: testid ? testid + '-' + v : undefined }))} /></span>;
}

export default function WidgetEditor({ b, desc, filters, onDone, onCancel, gantt, section }: WidgetEditorProps) {
  const [d, setD] = React.useState<Record<string, any>>(desc), [err, setErr] = React.useState(''), [busy, setBusy] = React.useState(false), [pane, setPane] = React.useState(!!(gantt && gantt.on));
  const [tab, setTab] = React.useState(section ? 'format' : 'data'), [sec, setSec] = React.useState<string>(section || 'series'), [hist, setHist] = React.useState<Array<Record<string, any>>>([]), [toast, setToast] = React.useState('');
  const [pick, setPick] = React.useState(0), [hex, setHex] = React.useState<{ n: string; v: string } | null>(null), [ax, setAx] = React.useState<Record<string, any> | null>(null), [y2on, setY2on] = React.useState(false), [hNote, setHNote] = React.useState('');
  const [pal, setPal] = React.useState(PAL8), [ccMode, setCcMode] = React.useState(desc.format && desc.format.scale3 ? 'scale' : 'rules');
  const rootRef = React.useRef<HTMLElement | null>(null);
  const norm: any = normalizeDescription(d), q = d.query || {}, o = d.options || {}, fmt: Record<string, any> = (norm.ok && norm.value.format) || {};
  const res = React.useMemo(() => (norm.ok ? b.evaluate(norm.value, filters) : null), [JSON.stringify(norm.value), filters, b.evaluate]); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => { const el = rootRef.current; if (!el || typeof getComputedStyle === 'undefined') return; const cs = getComputedStyle(el), p = PAL8.map((_c, i) => cs.getPropertyValue('--c' + (i + 1)).trim()); const dg = cs.getPropertyValue('--danger').trim().toUpperCase(); if (p.every(c => HEX.test(c))) setPal([...new Set([...p.map(c => c.toUpperCase()), ...(HEX.test(dg) ? [dg] : [])])]); }, []); // the style palette and its danger red (F01 draws a red swatch)
  // every change: one step of the editor's own undo (toast, Ctrl+Z); Done is one undo step on the board
  const change = (f: (x: Record<string, any>) => Record<string, any>, msg?: string) => { setErr(''); setHist(h => [...h.slice(-49), d]); setD(f); if (msg) setToast(msg); };
  const undo = () => { if (!hist.length) return; setD(hist[hist.length - 1]); setHist(h => h.slice(0, -1)); setHex(null); setAx(null); setToast(t('undone')); };
  const setQ = (patch: Record<string, any>) => change(x => ({ ...x, query: { ...x.query, ...patch } }));
  const setO = (patch: Record<string, any>) => change(x => ({ ...x, options: { ...x.options, ...patch } }));
  const setF = (patch: Record<string, any>, msg?: string) => change(x => ({ ...x, format: mergeFormat(x.format, patch) }), msg);
  const th: Array<Record<string, any>> = o.thresholds || [], setTh = (i: number, patch: Record<string, any>) => setO({ thresholds: th.map((r, k) => (k === i ? { ...patch } : r)) });
  const ownerIds: string[] = q.owner && q.owner.type === 'phase' ? b.options.phase : q.owner && q.owner.type === 'wbs' ? b.options.wbs : [];
  const series: string[] = res ? res.series.map((s: any) => s.name) : [], sv = (n: string): Record<string, any> => (fmt.series && fmt.series[n]) || {};
  // input checks the drawn errors name (F01 bad hex, F02 min above max); Done stays off until fixed, the preview keeps the last valid format
  const yA = (fmt.axes && fmt.axes.y) || {}, axRaw: Record<string, any> = ax || { min: yA.min ?? '', max: yA.max ?? '', step: yA.step ?? '' };
  const axErr = (() => { const mn = numOrNull(axRaw.min), mx = numOrNull(axRaw.max), st = numOrNull(axRaw.step); if ([mn, mx, st].some(Number.isNaN)) return t('ax_num'); if (st != null && st <= 0) return t('ax_step'); return mn != null && mx != null && mn >= mx ? t('ax_minmax', { a: mn, b: mx }) : ''; })();
  const hexErr = hex && !HEX.test(hex.v) ? t('hex_bad', { v: hex.v }) : '';
  const blocked = !!(axErr || hexErr);
  const setAxis = (k: string, v: string) => { const next = { ...axRaw, [k]: v }; setAx(next); const mn = numOrNull(next.min), mx = numOrNull(next.max), st = numOrNull(next.step);
    if (![mn, mx, st].some(Number.isNaN) && !(st != null && st <= 0) && !(mn != null && mx != null && mn >= mx)) setF({ axes: { y: { min: mn, max: mx, step: st } } }, t('toast_axis')); };
  const done = async () => {
    if (!norm.ok || blocked) return;
    if (gantt && (pane || gantt.on)) gantt.set(pane, norm.value); // the pane shows the description as saved
    if (JSON.stringify(norm.value) === JSON.stringify((normalizeDescription(desc) as any).value)) { onCancel(); return; }
    setBusy(true); const r = await onDone(norm.value); setBusy(false);
    if (r && r.ok === false) setErr(r.error || '');
  };
  // the editor owns Ctrl+Z while it is open, wherever the focus is (capture, before history.js's window listener; QuickCore.jsx leaves Ctrl+Z inside the editor to it): the board's undo gets Done as one step
  const undoRef = React.useRef(undo); undoRef.current = undo;
  React.useEffect(() => {
    const k = (e: KeyboardEvent) => { const tg = e.target as HTMLElement | null; if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z' && tg && !/^(INPUT|TEXTAREA|SELECT)$/.test(tg.tagName) && !(tg.isContentEditable)) { e.preventDefault(); e.stopImmediatePropagation(); undoRef.current(); } };
    window.addEventListener('keydown', k, true); return () => window.removeEventListener('keydown', k, true);
  }, []);
  const field = (label: string, ctl: React.ReactNode) => <label className="dshb-field">{label}{ctl}</label>;
  const check = (label: string, on: boolean, set: (v: boolean) => void, testid?: string) => <label className="dshb-radio"><input type="checkbox" checked={on} onChange={e => set(e.target.checked)} data-testid={testid} />{label}</label>;
  const shown = { ...(norm.ok ? norm.value : d) }; delete shown.layout;
  const sample = res && !res.series.length && res.text == null ? sampleResult(norm.value.form) : null; // DFS-041: how the form draws, on the shared synthetic fixture
  const rules: Array<Record<string, any>> = fmt.rules || [], s0: number[] = res && res.series[0] ? res.series[0].pts.map((p: any) => p.v) : [];
  const overlap = rules.flatMap((a, i) => rules.slice(i + 1).map(c => [a, c] as [Record<string, any>, Record<string, any>])).find(([a, c]) => { const r = (x: Record<string, any>): [number, number] => (x.when === 'above' ? [x.at, Infinity] : x.when === 'below' ? [-Infinity, x.at] : [Math.min(x.at, x.to), Math.max(x.at, x.to)]); const [a0, a1] = r(a), [c0, c1] = r(c); return a0 < c1 && c0 < a1; });
  const setRule = (i: number, patch: Record<string, any>) => setF({ rules: rules.map((r, k) => (k === i ? { ...r, ...patch, ...(patch.when && patch.when !== 'between' ? { to: undefined } : {}), ...(patch.when === 'between' && r.to == null ? { to: r.at + 5 } : {}) } : r)) }, t('toast_rule'));
  const tile = fmt.tile || {}, flt: Array<Record<string, any>> = fmt.filter || [];
  const valuesOf = (f: string): string[] => (f === 'wbs' ? b.options.wbs : f === 'phase' ? b.options.phase : f === 'status' ? STATUSES : b.options.responsible.map((r: any) => r.value));
  const respName = (v: string): string => (b.options.responsible.find((r: any) => r.value === v) || {}).label || v;
  const y2 = (fmt.axes && fmt.axes.y2) || {}, y2s = (y2.series || [])[0] || '';

  const secSeries = !series.length ? (
    <div className="sbox" data-testid="dash-fmt-empty"><b>{t('empty_title')}</b>{t('empty_text', { n: res && res.note ? res.note : tr('ws.wc.dc_no_data') })}
      <button type="button" className="btn sm" onClick={() => setTab('data')}>{t('open_data')}</button></div>
  ) : (
    <div className="dshb-fp">
      {/* F01: the palette follows the page style (no stored colour) or is custom (each series keeps a hex, seeded from the style's colours) */}
      <Seg label={t('palette')} value={series.some(n => sv(n).color) ? 'custom' : 'style'} testid="dash-fmt-pal"
        onChange={v => { setHex(null); setF({ series: Object.fromEntries(series.map((n, i) => [n, { color: v === 'style' ? null : sv(n).color || pal[i % Math.min(8, pal.length)] }])) }, t(v === 'style' ? 'toast_pal_style' : 'toast_pal_custom')); }}
        items={[['style', t('pal_style')], ['custom', t('pal_custom')]]} />
      {series.map((n, i) => { const s = sv(n), sel = pick === i, col = s.color || null;
        return (
          <div key={n} className={'dshb-ser' + (sel ? ' sel' : '')} data-testid={'dash-fmt-ser-' + i}>
            <div className="row"><button type="button" className="sq" style={{ background: col || 'var(--c' + ((i % 8) + 1) + ')' }} aria-expanded={sel} aria-label={t('ser_pick', { s: n })} onClick={() => setPick(sel ? -1 : i)} /><b>{n}</b>
              <Seg label={t('type')} value={s.type || null} onChange={v => setF({ series: { [n]: { type: v } } }, t('toast_type', { s: n, v: t('ty_' + v) }))} items={['line', 'column', 'area'].map(v => [v, t('ty_' + v)] as [string, string])} testid={'dash-fmt-type-' + i} /></div>
            {sel ? <>
              <div className="row" role="group" aria-label={t('colour_of', { s: n })}><span className="lab">{tr('ws.wc.db_ed_colour')}</span>
                {pal.map(c => <button type="button" key={c} className={'sq' + (col === c ? ' on' : '')} style={{ background: c }} aria-pressed={col === c} aria-label={t('swatch', { c })} data-testid={'dash-fmt-sw-' + i + '-' + c.slice(1)}
                  onClick={() => { setHex(null); setF({ series: { [n]: { color: c } } }, t('toast_colour', { s: n, c })); }} />)}
                <Input aria-label={t('hex', { s: n })} invalid={!!hexErr} value={hex && hex.n === n ? hex.v : col || ''} placeholder={t('hex_ph')} maxLength={7} style={{ width: 84 }} data-testid={'dash-fmt-hex-' + i}
                  onChange={(e: any) => { const v = e.target.value.trim(); setHex({ n, v }); if (HEX.test(v)) setF({ series: { [n]: { color: v.toUpperCase() } } }, t('toast_colour', { s: n, c: v.toUpperCase() })); }} />
                <button type="button" className="btn sm ghost" disabled={!col} onClick={() => { setHex(null); setF({ series: { [n]: { color: null } } }, t('toast_reset', { s: n })); }}>{t('reset_style')}</button></div>
              <div className="row"><Seg label={t('width')} value={s.width != null ? String(s.width) : null} onChange={v => setF({ series: { [n]: { width: +v } } }, t('toast_width', { s: n, v }))} items={['1', '1.5', '2', '2.5', '3'].map(v => [v, v] as [string, string])} testid={'dash-fmt-width-' + i} />
                {check(t('markers'), !!s.markers, on => setF({ series: { [n]: { markers: on } } }, t(on ? 'toast_on' : 'toast_off', { x: t('markers') })), 'dash-fmt-markers-' + i)}</div>
              <div className="row">{check(t('labels'), s.labels != null ? s.labels : !!(fmt.labels && fmt.labels.show), on => setF({ series: { [n]: { labels: on } } }, t(on ? 'toast_on' : 'toast_off', { x: t('labels') })), 'dash-fmt-labels-' + i)}
                <Seg label={t('position')} value={s.pos || null} onChange={v => setF({ series: { [n]: { pos: v, labels: true } } }, t('toast_on', { x: t('labels') }))} items={['above', 'below', 'end', 'inside'].map(v => [v, t('pos_' + v)] as [string, string])} testid={'dash-fmt-pos-' + i} /></div>
            </> : null}
          </div>); })}
      <p className="dshb-note">{t('series_note')}</p>
    </div>);

  const secAxes = (
    <div className="dshb-fp">
      <span className="lab">{t('y_left')}</span>
      <div className="row">
        {['min', 'max', 'step'].map(k => field(t('ax_' + k), <Input key={k} type="number" step="any" placeholder={t('auto')} invalid={!!axErr && k !== 'step'} value={axRaw[k]} style={{ width: 80 }} data-testid={'dash-fmt-y' + k} onChange={(e: any) => setAxis(k, e.target.value)} />))}
      </div>
      <div className="row">{check(t('grid'), yA.grid !== false, on => setF({ axes: { y: { grid: on } } }, t(on ? 'toast_on' : 'toast_off', { x: t('grid') })), 'dash-fmt-ygrid')}
        <Seg label={t('number')} value={yA.number || 'auto'} onChange={v => setF({ axes: { y: { number: v } } }, t('toast_axis'))} items={[['auto', '1,234'], ['k', '1.2k'], ['m', '1.2M'], ['pct', '%']]} testid="dash-fmt-ynum" /></div>
      {field(t('ax_title'), <Input value={yA.title || ''} maxLength={64} data-testid="dash-fmt-ytitle" onChange={(e: any) => setF({ axes: { y: { title: e.target.value || null } } })} />)}
      <span className="lab">{t('x_time')}</span>
      <div className="row"><Seg label={t('date')} value={(fmt.axes && fmt.axes.x && fmt.axes.x.date) || 'dd/mm'} onChange={v => setF({ axes: { x: { date: v } } }, t('toast_axis'))} items={[['dd/mm', 'dd/mm'], ['mmm', 'dd-Mmm'], ['week', 'Wk 34'], ['mmm-yy', 'Mmm-yy']]} testid="dash-fmt-xdate" />
        {check(t('grid'), !!(fmt.axes && fmt.axes.x && fmt.axes.x.grid), on => setF({ axes: { x: { grid: on } } }), 'dash-fmt-xgrid')}</div>
      {field(t('x_title'), <Input value={(fmt.axes && fmt.axes.x && fmt.axes.x.title) || ''} maxLength={64} onChange={(e: any) => setF({ axes: { x: { title: e.target.value || null } } })} />)}
      <span className="lab">{t('y_right')}</span>
      <div className="row">{check(t('use_for'), y2on || !!y2s, on => { setY2on(on); if (!on) setF({ axes: { y2: null } }, t('toast_off', { x: t('y_right') })); }, 'dash-fmt-y2')}
        <Select aria-label={t('y2_series')} value={y2s} disabled={!(y2on || y2s)} data-testid="dash-fmt-y2series" onChange={(e: any) => setF({ axes: { y2: { series: e.target.value ? [e.target.value] : null } } }, t('toast_axis'))}
          options={[{ value: '', label: t('pick') }, ...series.map(n => ({ value: n, label: n }))]} /></div>
      {y2on && !y2s ? <p className="dshb-ed-warn" role="status" data-testid="dash-fmt-y2-ask"><b>{t('y2_ask')}</b> {t('y2_ask_text')}</p> : null}
    </div>);

  const tt = fmt.title || {};
  const secLegend = (
    <div className="dshb-fp">
      <Seg label={t('legend')} value={(fmt.legend && fmt.legend.position) || 'top'} onChange={v => setF({ legend: { position: v } }, t('toast_legend', { v: t('lg_' + v) }))} items={['top', 'bottom', 'right', 'hidden'].map(v => [v, t('lg_' + v)] as [string, string])} testid="dash-fmt-legend" />
      {field(tr('ws.wc.db_ed_wtitle'), <Input value={d.title || ''} maxLength={120} onChange={(e: any) => change(x => ({ ...x, title: e.target.value }))} />)}
      {field(t('subtitle'), <Input value={tt.subtitle || ''} maxLength={160} data-testid="dash-fmt-subtitle" onChange={(e: any) => setF({ title: { subtitle: e.target.value || null } })} />)}
      {field(t('footnote'), <Input value={tt.footnote || ''} maxLength={160} data-testid="dash-fmt-footnote" onChange={(e: any) => setF({ title: { footnote: e.target.value || null } })} />)}
      <Seg label={t('align')} value={tt.align || 'left'} onChange={v => setF({ title: { align: v } })} items={['left', 'center', 'right'].map(v => [v, t('al_' + v)] as [string, string])} testid="dash-fmt-align" />
    </div>);

  const s3: Record<string, any> = fmt.scale3 || { low: '#DC2626', mid: '#D97706', high: '#15803D' };
  const median = (() => { const v: number[] = res ? res.series.flatMap((s: any) => s.pts.map((p: any) => p.v)).filter((x: any): x is number => typeof x === 'number' && Number.isFinite(x)).sort((a: number, b: number) => a - b) : []; return v.length ? (v.length % 2 ? v[(v.length - 1) / 2] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2) : null; })(); // F03 mid = the median of every value on the tile
  const secColours = (
    <div className="dshb-fp">
      <Seg label={t('cc_mode')} value={ccMode} onChange={v => { setCcMode(v); if (v === 'scale' && !fmt.scale3) setF({ scale3: s3 }, t('toast_scale')); if (v === 'rules' && fmt.scale3) setF({ scale3: null }, t('toast_rule')); }} items={[['rules', t('cc_rules')], ['scale', t('cc_scale')]]} testid="dash-fmt-cc" />
      {ccMode === 'rules' ? <>
        {rules.map((r, i) => (
          <div className="row" key={i} data-testid={'dash-fmt-rule-' + i}>
            <Select aria-label={t('rule_when')} value={r.when} onChange={(e: any) => setRule(i, { when: e.target.value })} options={['below', 'between', 'above'].map(v => ({ value: v, label: t('w_' + v) }))} />
            <Input type="number" step="any" aria-label={t('rule_at')} value={r.at} style={{ width: 64 }} onChange={(e: any) => Number.isFinite(+e.target.value) && e.target.value !== '' && setRule(i, { at: +e.target.value })} />
            {r.when === 'between' ? <Input type="number" step="any" aria-label={t('rule_to')} value={r.to} style={{ width: 64 }} onChange={(e: any) => Number.isFinite(+e.target.value) && e.target.value !== '' && setRule(i, { to: +e.target.value })} /> : null}
            <input type="color" aria-label={t('rule_colour')} value={r.color.toLowerCase()} onChange={e => setRule(i, { color: e.target.value.toUpperCase() })} />
            <span className="dshb-note">{t('matches', { n: s0.filter(v => ruleHit(fmt, v) === r).length })}</span>
            <button type="button" className="btn sm ghost" aria-label={t('rule_remove')} onClick={() => setF({ rules: rules.filter((_, k) => k !== i) }, t('toast_rule'))}>×</button>
          </div>))}
        {overlap ? <p className="dshb-ed-warn" role="status" data-testid="dash-fmt-overlap">{t('overlap')}</p> : null}
        <span><button type="button" className="btn sm" disabled={rules.length >= 8} data-testid="dash-fmt-rule-add" onClick={() => setF({ rules: [...rules, { when: 'below', at: 5, color: '#DC2626' }] }, t('toast_rule'))}>+ {t('rule_add')}</button></span>
        <p className="dshb-note">{t('rules_note')}</p>
      </> : <>
        <div className="row" role="group" aria-label={t('cc_scale')}>
          {['low', 'mid', 'high'].map(k => <label key={k} className="dshb-radio"><input type="color" value={s3[k].toLowerCase()} data-testid={'dash-fmt-s3-' + k} onChange={e => setF({ scale3: { ...s3, [k]: e.target.value.toUpperCase() } }, t('toast_scale'))} />{t('s3_' + k)}</label>)}
          <span className="dshb-grad" style={{ background: `linear-gradient(90deg, ${s3.low}, ${s3.mid}, ${s3.high})` }} aria-hidden="true" />
        </div>
        <div className="row">
          {field(t('s3_at'), <Input type="number" step="any" placeholder={t('s3_halfway')} value={s3.at ?? ''} style={{ width: 80 }} data-testid="dash-fmt-s3-at"
            onChange={(e: any) => { const v = numOrNull(e.target.value); if (!Number.isNaN(v)) setF({ scale3: { ...s3, at: v } }, t('toast_scale')); }} />)}
          {median != null ? <button type="button" className="btn sm" title={t('s3_median_hint')} data-testid="dash-fmt-s3-median" onClick={() => setF({ scale3: { ...s3, at: median } }, t('toast_scale'))}>{t('s3_median', { v: +median.toFixed(2) })}</button> : null}
        </div>
        <p className="dshb-note">{t('s3_note')}</p>
      </>}
    </div>);

  const so = fmt.sort, tp = fmt.top;
  const secSort = (
    <div className="dshb-fp">
      <div className="row"><Seg label={t('sort_by')} value={so ? so.by : 'none'} onChange={v => setF({ sort: v === 'none' ? null : { by: v, dir: v === 'value' ? 'desc' : 'asc' } }, t('toast_sort'))} items={[['none', t('as_queried')], ['value', t('by_value')], ['name', t('by_name')]]} testid="dash-fmt-sort" />
        {so ? <Seg label={t('dir')} value={so.dir} onChange={v => setF({ sort: { ...so, dir: v } }, t('toast_sort'))} items={[['desc', t('desc')], ['asc', t('asc')]]} testid="dash-fmt-dir" /> : null}</div>
      <div className="row">{check(t('show_only'), !!tp, on => setF({ top: on ? { n: 5, from: 'top', other: true } : null, ...(on && !so ? { sort: { by: 'value', dir: 'desc' } } : {}) }, t('toast_sort')), 'dash-fmt-top')}
        {tp ? <>
          <Seg label={t('which')} value={tp.from} onChange={v => setF({ top: { ...tp, from: v } }, t('toast_sort'))} items={[['top', t('top')], ['bottom', t('bottom')]]} testid="dash-fmt-from" />
          <Input type="number" min={1} max={50} aria-label={t('n')} value={tp.n} style={{ width: 56 }} data-testid="dash-fmt-n" onChange={(e: any) => +e.target.value >= 1 && setF({ top: { ...tp, n: +e.target.value } }, t('toast_sort'))} />
          {check(t('other_group'), tp.other !== false, on => setF({ top: { ...tp, other: on } }, t('toast_sort')), 'dash-fmt-other')}
        </> : null}</div>
      <p className="dshb-note">{t('sort_note')}</p>
    </div>);

  const secTile = (
    <div className="dshb-fp">
      <div className="row" role="group" aria-label={t('bg')}><span className="lab">{t('bg')}</span>
        <button type="button" className={'btn sm' + (!tile.bg ? ' primary' : '')} aria-pressed={!tile.bg} onClick={() => setF({ tile: { bg: null } }, t('toast_tile'))}>{t('style_own')}</button>
        {TINTS.map(c => <button type="button" key={c} className={'sq' + (tile.bg === c ? ' on' : '')} style={{ background: c }} aria-pressed={tile.bg === c} aria-label={t('swatch', { c })} data-testid={'dash-fmt-bg-' + c.slice(1)} onClick={() => setF({ tile: { bg: c } }, t('toast_tile'))} />)}</div>
      <div className="row"><Seg label={t('border')} value={tile.borderWidth != null ? String(tile.borderWidth) : null} onChange={v => setF({ tile: { borderWidth: +v } }, t('toast_tile'))} items={[['0', t('none')], ['1', '1 px'], ['2', '2 px']]} testid="dash-fmt-border" />
        <Seg label={t('shadow')} value={tile.shadow || null} onChange={v => setF({ tile: { shadow: v } }, t('toast_tile'))} items={['none', 'soft', 'offset'].map(v => [v, t('sh_' + v)] as [string, string])} testid="dash-fmt-shadow" /></div>
      <div className="row"><Seg label={t('radius')} value={tile.radius != null ? String(tile.radius) : null} onChange={v => setF({ tile: { radius: +v } }, t('toast_tile'))} items={['0', '6', '12', '24'].map(v => [v, v] as [string, string])} testid="dash-fmt-radius" /></div>
      <Seg label={t('density')} value={tile.density || null} onChange={v => setF({ tile: { density: v } }, t('toast_density', { v: t('de_' + v) }))} items={['compact', 'normal', 'roomy'].map(v => [v, t('de_' + v)] as [string, string])} testid="dash-fmt-density" />
      {field(t('height'), <Input type="number" min={60} max={800} placeholder={t('height_auto')} value={o.height ?? ''} style={{ width: 90 }} data-testid="dash-fmt-height"
        onChange={(e: any) => { const v = e.target.value; if (v === '') { setHNote(''); setO({ height: undefined }); return; } const k = Math.round(+v); if (!Number.isFinite(k)) return; setHNote(k > 800 ? t('height_max', { v: k }) : k < 60 ? t('height_min', { v: k }) : ''); setO({ height: Math.min(800, Math.max(60, k)) }); }} />)}
      {hNote ? <p className="dshb-ed-warn" role="status" data-testid="dash-fmt-height-note">{hNote}</p> : null}
      <span className="lab">{t('interact')}</span>
      {check(t('xf_on'), !(fmt.interact && fmt.interact.crossFilter === false), on => setF({ interact: { crossFilter: on } }, t(on ? 'toast_on' : 'toast_off', { x: t('xf_short') })), 'dash-fmt-xf')}
      <span className="lab">{t('tile_filter')}</span>
      {flt.map((r, i) => (
        <div className="row" key={i} data-testid={'dash-fmt-filter-' + i}>
          <Select aria-label={t('f_field')} value={r.field} onChange={(e: any) => setF({ filter: flt.map((x, k) => (k === i ? { field: e.target.value, op: 'eq', value: valuesOf(e.target.value)[0] || '' } : x)) }, t('toast_filter'))} options={FIELDS.map(f => ({ value: f, label: t('f_' + f) }))} />
          <Select aria-label={t('f_op')} value={r.op === 'ne' ? 'ne' : 'eq'} onChange={(e: any) => setF({ filter: flt.map((x, k) => (k === i ? { ...x, op: e.target.value, value: Array.isArray(x.value) ? x.value[0] : x.value } : x)) }, t('toast_filter'))} options={[{ value: 'eq', label: t('op_eq') }, { value: 'ne', label: t('op_ne') }]} />
          <Select aria-label={t('f_value')} value={Array.isArray(r.value) ? r.value[0] : r.value} onChange={(e: any) => setF({ filter: flt.map((x, k) => (k === i ? { ...x, value: e.target.value } : x)) }, t('toast_filter'))} options={valuesOf(r.field).map(v => ({ value: v, label: r.field === 'responsible' ? respName(v) : v }))} />
          <button type="button" className="btn sm ghost" aria-label={t('f_remove')} onClick={() => setF({ filter: flt.filter((_, k) => k !== i) }, t('toast_filter'))}>×</button>
        </div>))}
      <span><button type="button" className="btn sm" disabled={flt.length >= 8 || !b.options.wbs.length} data-testid="dash-fmt-filter-add" onClick={() => setF({ filter: [...flt, { field: 'wbs', op: 'eq', value: b.options.wbs[0] }] }, t('toast_filter'))}>+ {t('f_add')}</button></span>
    </div>);

  const SEC: Record<string, React.ReactNode> = { series: secSeries, axes: secAxes, legend: secLegend, colours: secColours, sort: secSort, tile: secTile };
  const prevStyle = tileVars(fmt.tile);
  return (
    <section ref={rootRef} className="dshb-ed" data-testid="dash-editor" aria-label={tr('ws.wc.db_ed_title', { t: d.title || d.id })}>
      <div className="dshb-ed-bar">
        <strong>{tr('ws.wc.db_ed_title', { t: d.title || d.id })}</strong><span className="m">{tr('ws.wc.db_ed_note')}</span><span className="sp" />
        <button type="button" className="btn" disabled={!hist.length} onClick={undo} data-testid="dash-ed-undo" title={t('undo_key')}>{t('undo')}</button>
        <button type="button" className="btn" onClick={onCancel} data-testid="dash-ed-cancel">{tr('ws.wc.db_ed_cancel')}</button>
        <button type="button" className="btn primary" disabled={!norm.ok || busy || blocked} onClick={done} data-testid="dash-ed-done">{tr('ws.wc.db_done')}</button>
      </div>
      <div className="dshb-ed-body">
        <div className="dshb-ed-side">
          <Tabs label={t('tabs')} value={tab} onChange={setTab} items={TABS.map(k => ({ value: k, label: k === 'format' ? t('format') : tr('ws.wc.db_ed_' + k), testid: 'dash-ed-tab-' + k }))} />
          {tab === 'data' ? <fieldset className="dshb-ed-card"><legend>{tr('ws.wc.db_ed_data')}</legend>
            {field(tr('ws.wc.db_ed_source'), <Select value={q.source || ''} onChange={(e: any) => setQ({ source: e.target.value })} data-testid="dash-ed-source" options={SOURCE_KEYS} />)}
            {field(tr('ws.wc.db_ed_measure'), <Input value={q.measure || ''} maxLength={64} onChange={(e: any) => setQ({ measure: e.target.value || undefined })} data-testid="dash-ed-measure" />)}
            {field(tr('ws.wc.db_ed_split'), <Select value={q.split || ''} onChange={(e: any) => setQ({ split: e.target.value || undefined })} options={SPLITS.map(s => ({ value: s, label: s || tr('ws.wc.db_ed_none') }))} />)}
            {field(tr('ws.wc.db_ed_owner'), <span className="dshb-row">
              <Select value={(q.owner && q.owner.type) || ''} onChange={(e: any) => setQ({ owner: e.target.value ? { type: e.target.value } : undefined })} data-testid="dash-ed-owner" options={OWNERS.map(s => ({ value: s, label: s || tr('ws.wc.db_ed_none') }))} />
              {ownerIds.length ? <Select aria-label={tr('ws.wc.db_ed_owner_id')} value={q.owner.id || ''} onChange={(e: any) => setQ({ owner: { ...q.owner, id: e.target.value || undefined } })} options={[{ value: '', label: tr('ws.wc.db_all') }, ...ownerIds.map(x => ({ value: x, label: x }))]} /> : null}
            </span>)}
            {field(tr('ws.wc.db_ed_period'), <span className="dshb-row">
              <Select value={q.period || 'day'} onChange={(e: any) => setQ({ period: e.target.value })} data-testid="dash-ed-period" options={PERIODS.map((p: string) => ({ value: p, label: tr('ws.wc.db_ed_p_' + p) }))} />
              <label className="dshb-radio"><input type="checkbox" checked={!!q.cumulative} onChange={e => setQ({ cumulative: e.target.checked })} />{tr('ws.wc.db_ed_cum')}</label>
            </span>)}
          </fieldset> : null}
          {tab === 'form' ? <fieldset className="dshb-ed-card"><legend>{tr('ws.wc.db_ed_form')}</legend>
            <div className="dshb-row" role="group" aria-label={tr('ws.wc.db_ed_form')}>
              {(FORMS.includes(d.form) ? FORMS : [...FORMS, d.form]).map(f => <button type="button" key={f} className={'btn sm' + (d.form === f ? ' primary' : '')} aria-pressed={d.form === f} data-testid={'dash-ed-form-' + f} onClick={() => change(x => ({ ...x, form: f }), t('toast_form', { f: FORMS.includes(f) ? tr('ws.wc.db_ed_f_' + f) : f }))}>{FORMS.includes(f) ? tr('ws.wc.db_ed_f_' + f) : f}</button>)}
            </div>
          </fieldset> : null}
          {tab === 'options' ? <fieldset className="dshb-ed-card"><legend>{tr('ws.wc.db_ed_options')}</legend>
            {field(tr('ws.wc.db_ed_wtitle'), <Input value={d.title || ''} maxLength={120} onChange={(e: any) => change(x => ({ ...x, title: e.target.value }))} data-testid="dash-ed-title" />)}
            <span className="dshb-row">
              {field(tr('ws.wc.db_ed_units'), <Input value={o.units || ''} maxLength={16} style={{ width: 90 }} onChange={(e: any) => setO({ units: e.target.value || undefined })} />)}
              {field(tr('ws.wc.db_ed_decimals'), <Input type="number" min={0} max={6} value={o.decimals ?? ''} style={{ width: 70 }} onChange={(e: any) => setO({ decimals: e.target.value === '' ? undefined : +e.target.value })} />)}
            </span>
            <div className="dshb-field" role="group" aria-label={tr('ws.wc.db_ed_thresholds')}>{tr('ws.wc.db_ed_thresholds')}
              {th.map((r, i) => (
                <span className="dshb-row" key={i}>
                  <Select aria-label={tr('ws.wc.db_ed_colour')} value={r.below != null ? r.below : r.above} onChange={(e: any) => setTh(i, { at: r.at, [r.below != null ? 'below' : 'above']: e.target.value })} options={RAG.map(c => ({ value: c, label: tr('ws.wc.db_ed_c_' + c) }))} />
                  <Select aria-label={tr('ws.wc.db_ed_side')} value={r.below != null ? 'below' : 'above'} onChange={(e: any) => setTh(i, { at: r.at, [e.target.value]: r.below != null ? r.below : r.above })} options={['below', 'above'].map(s => ({ value: s, label: tr('ws.wc.db_ed_' + s) }))} />
                  <Input type="number" step="any" aria-label={tr('ws.wc.db_ed_at')} value={Number.isFinite(r.at) ? r.at : ''} style={{ width: 80 }} onChange={(e: any) => setTh(i, { ...r, at: e.target.value === '' ? NaN : +e.target.value })} />
                  <button type="button" className="btn sm ghost" aria-label={tr('ws.wc.db_ed_th_remove')} onClick={() => setO({ thresholds: th.filter((_, k) => k !== i) })}>×</button>
                </span>))}
              <span><button type="button" className="btn sm" disabled={th.length >= 8} onClick={() => setO({ thresholds: [...th, { at: 0, below: 'red' }] })}>+ {tr('ws.wc.db_ed_th_add')}</button></span>
            </div>
            <label className="dshb-radio"><input type="checkbox" checked={o.followFilters !== false} onChange={e => setO({ followFilters: e.target.checked })} />{tr('ws.wc.db_ed_follow')}</label>
            {gantt ? <label className="dshb-radio"><input type="checkbox" checked={pane} onChange={e => setPane(e.target.checked)} data-testid="dash-ed-gantt" />{tr('ws.wc.db_ed_gantt')}</label> : null}
          </fieldset> : null}
          {tab === 'format' ? <div className="dshb-ed-card" data-testid="dash-fmt">
            <Segmented label={t('sections')} value={sec} onChange={setSec} items={SECS.map(k => ({ value: k, label: t('sec_' + k), testid: 'dash-fmt-sec-' + k }))} />
            <div data-testid={'dash-fmt-pane-' + sec}>{SEC[sec]}</div>
          </div> : null}
        </div>
        <div className="dshb-ed-main">
          {!norm.ok || err || blocked ? <p className="dshb-ed-err" role="alert" data-testid="dash-ed-error">{err || hexErr || axErr || tr('ws.wc.db_ed_invalid', { e: norm.error })}</p> : null}
          <section className="dshb-tile dshb-ed-prev" aria-label={tr('ws.wc.db_ed_preview')} style={{ ...prevStyle, ...(o.height ? { height: o.height + 40 } : null) } as React.CSSProperties} data-testid="dash-ed-preview">
            <div className="th"><strong style={{ textAlign: tt.align || undefined }}>{d.title || tr('ws.wc.db_ed_preview')}</strong><span className="dshb-id">{tr('ws.wc.db_ed_preview')}</span></div>
            <div className="tb">{res ? <Chart desc={norm.value} res={res} fmtT={b.fmtT} fmtD={b.fmtD} dataDay={b.dataDay} day0={b.ctx && b.ctx.day0} /> : null}
              {sample ? <><p className="dshb-note" data-testid="dash-ed-sample">{tr('ws.wc.db_ed_sample')}</p><Chart desc={norm.value} res={sample} fmtT={b.fmtT} fmtD={b.fmtD} dataDay={SAMPLE_DATA_DAY} /></> : null}</div>
          </section>
          {toast ? <div className="dshb-toast" role="status" data-testid="dash-ed-toast"><span>{toast}</span>{hist.length ? <button type="button" className="btn sm" onClick={undo}>{t('undo_ctrl')}</button> : null}</div> : null}
          <section className="dshb-tile dshb-ed-desc" aria-label={tr('ws.wc.db_ed_desc')}>
            <div className="th"><strong>{tr('ws.wc.db_ed_desc')}</strong></div>
            <div className="tb"><pre data-testid="dash-ed-json">{JSON.stringify(shown, null, 1)}</pre><p className="dshb-note">{tr('ws.wc.db_ed_desc_note')}</p></div>
          </section>
        </div>
      </div>
    </section>);
}
