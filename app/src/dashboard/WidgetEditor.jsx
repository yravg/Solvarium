import React from 'react';
import { tr } from '../i18n/index.js';
import { Select, Input } from '../design/ui';
import Chart from './Chart.jsx';
import { normalizeDescription, SOURCE_KEYS, PERIODS } from './describe.js';
import { sampleResult, SAMPLE_DATA_DAY } from './forms/sample.js';

// Canvas D04 (widget editor: Data, Form, Options, live preview, the saved description), opened from the agent's proposal card (canvas D11
// Change…) on the proposed widget, or from a tile's menu in Edit (Edit widget…). Every field writes the description; normalizeDescription
// (the trust boundary) checks it, the preview draws it on the open project. Done hands it to onDone (dashApp.dashRevise: the card's proposal
// changes, the board only on Accept; a tile: the board, one undo step). gantt = { on, set(on, desc) }: the "Show on Gantt as a pane" switch.
const FORMS = ['histogram', 'stacked', 'line', 'scurve', 'banana', 'flow', 'pie', 'kpi', 'heatmap', 'smallmultiples', 'sparktable', 'bullet', 'kpispark']; // the forms D04 draws; the widget's own form is added when it is another
const SPLITS = ['', 'costCentre', 'component', 'member'], OWNERS = ['', 'project', 'phase', 'wbs'], RAG = ['red', 'amber', 'green'];

export default function WidgetEditor({ b, desc, filters, onDone, onCancel, gantt }) {
  const [d, setD] = React.useState(desc), [err, setErr] = React.useState(''), [busy, setBusy] = React.useState(false), [pane, setPane] = React.useState(!!(gantt && gantt.on));
  const norm = normalizeDescription(d), q = d.query || {}, o = d.options || {};
  const res = React.useMemo(() => (norm.ok ? b.evaluate(norm.value, filters) : null), [JSON.stringify(norm.value), filters, b.evaluate]); // eslint-disable-line react-hooks/exhaustive-deps
  const setQ = (patch) => { setErr(''); setD(x => ({ ...x, query: { ...x.query, ...patch } })); };
  const setO = (patch) => { setErr(''); setD(x => ({ ...x, options: { ...x.options, ...patch } })); };
  const th = o.thresholds || [], setTh = (i, patch) => setO({ thresholds: th.map((r, k) => (k === i ? { ...patch } : r)) });
  const ownerIds = q.owner && q.owner.type === 'phase' ? b.options.phase : q.owner && q.owner.type === 'wbs' ? b.options.wbs : [];
  const done = async () => {
    if (!norm.ok) return;
    if (gantt && (pane || gantt.on)) gantt.set(pane, norm.value); // the pane shows the description as saved
    if (JSON.stringify(norm.value) === JSON.stringify(normalizeDescription(desc).value)) { onCancel(); return; }
    setBusy(true); const r = await onDone(norm.value); setBusy(false);
    if (r && r.ok === false) setErr(r.error);
  };
  const field = (label, ctl) => <label className="dshb-field">{label}{ctl}</label>;
  const shown = { ...(norm.ok ? norm.value : d) }; delete shown.layout;
  const sample = res && !res.series.length && res.text == null ? sampleResult(norm.value.form) : null; // DFS-041: how the form draws, on the shared synthetic fixture
  return (
    <section className="dshb-ed" data-testid="dash-editor" aria-label={tr('ws.wc.db_ed_title', { t: d.title || d.id })}>
      <div className="dshb-ed-bar">
        <strong>{tr('ws.wc.db_ed_title', { t: d.title || d.id })}</strong><span className="m">{tr('ws.wc.db_ed_note')}</span><span className="sp" />
        <button type="button" className="btn" onClick={onCancel} data-testid="dash-ed-cancel">{tr('ws.wc.db_ed_cancel')}</button>
        <button type="button" className="btn primary" disabled={!norm.ok || busy} onClick={done} data-testid="dash-ed-done">{tr('ws.wc.db_done')}</button>
      </div>
      <div className="dshb-ed-body">
        <div className="dshb-ed-side">
          <fieldset className="dshb-ed-card"><legend>{tr('ws.wc.db_ed_data')}</legend>
            {field(tr('ws.wc.db_ed_source'), <Select value={q.source || ''} onChange={e => setQ({ source: e.target.value })} data-testid="dash-ed-source" options={SOURCE_KEYS} />)}
            {field(tr('ws.wc.db_ed_measure'), <Input value={q.measure || ''} maxLength={64} onChange={e => setQ({ measure: e.target.value || undefined })} data-testid="dash-ed-measure" />)}
            {field(tr('ws.wc.db_ed_split'), <Select value={q.split || ''} onChange={e => setQ({ split: e.target.value || undefined })} options={SPLITS.map(s => ({ value: s, label: s || tr('ws.wc.db_ed_none') }))} />)}
            {field(tr('ws.wc.db_ed_owner'), <span className="dshb-row">
              <Select value={(q.owner && q.owner.type) || ''} onChange={e => setQ({ owner: e.target.value ? { type: e.target.value } : undefined })} data-testid="dash-ed-owner" options={OWNERS.map(s => ({ value: s, label: s || tr('ws.wc.db_ed_none') }))} />
              {ownerIds.length ? <Select aria-label={tr('ws.wc.db_ed_owner_id')} value={q.owner.id || ''} onChange={e => setQ({ owner: { ...q.owner, id: e.target.value || undefined } })} options={[{ value: '', label: tr('ws.wc.db_all') }, ...ownerIds.map(x => ({ value: x, label: x }))]} /> : null}
            </span>)}
            {field(tr('ws.wc.db_ed_period'), <span className="dshb-row">
              <Select value={q.period || 'day'} onChange={e => setQ({ period: e.target.value })} data-testid="dash-ed-period" options={PERIODS.map(p => ({ value: p, label: tr('ws.wc.db_ed_p_' + p) }))} />
              <label className="dshb-radio"><input type="checkbox" checked={!!q.cumulative} onChange={e => setQ({ cumulative: e.target.checked })} />{tr('ws.wc.db_ed_cum')}</label>
            </span>)}
          </fieldset>
          <fieldset className="dshb-ed-card"><legend>{tr('ws.wc.db_ed_form')}</legend>
            <div className="dshb-row" role="group" aria-label={tr('ws.wc.db_ed_form')}>
              {(FORMS.includes(d.form) ? FORMS : [...FORMS, d.form]).map(f => <button type="button" key={f} className={'btn sm' + (d.form === f ? ' primary' : '')} aria-pressed={d.form === f} data-testid={'dash-ed-form-' + f} onClick={() => { setErr(''); setD(x => ({ ...x, form: f })); }}>{FORMS.includes(f) ? tr('ws.wc.db_ed_f_' + f) : f}</button>)}
            </div>
          </fieldset>
          <fieldset className="dshb-ed-card"><legend>{tr('ws.wc.db_ed_options')}</legend>
            {field(tr('ws.wc.db_ed_wtitle'), <Input value={d.title || ''} maxLength={120} onChange={e => { setErr(''); setD(x => ({ ...x, title: e.target.value })); }} data-testid="dash-ed-title" />)}
            <span className="dshb-row">
              {field(tr('ws.wc.db_ed_units'), <Input value={o.units || ''} maxLength={16} style={{ width: 90 }} onChange={e => setO({ units: e.target.value || undefined })} />)}
              {field(tr('ws.wc.db_ed_decimals'), <Input type="number" min={0} max={6} value={o.decimals ?? ''} style={{ width: 70 }} onChange={e => setO({ decimals: e.target.value === '' ? undefined : +e.target.value })} />)}
            </span>
            <div className="dshb-field" role="group" aria-label={tr('ws.wc.db_ed_thresholds')}>{tr('ws.wc.db_ed_thresholds')}
              {th.map((r, i) => (
                <span className="dshb-row" key={i}>
                  <Select aria-label={tr('ws.wc.db_ed_colour')} value={r.below != null ? r.below : r.above} onChange={e => setTh(i, { at: r.at, [r.below != null ? 'below' : 'above']: e.target.value })} options={RAG.map(c => ({ value: c, label: tr('ws.wc.db_ed_c_' + c) }))} />
                  <Select aria-label={tr('ws.wc.db_ed_side')} value={r.below != null ? 'below' : 'above'} onChange={e => setTh(i, { at: r.at, [e.target.value]: r.below != null ? r.below : r.above })} options={['below', 'above'].map(s => ({ value: s, label: tr('ws.wc.db_ed_' + s) }))} />
                  <Input type="number" step="any" aria-label={tr('ws.wc.db_ed_at')} value={Number.isFinite(r.at) ? r.at : ''} style={{ width: 80 }} onChange={e => setTh(i, { ...r, at: e.target.value === '' ? NaN : +e.target.value })} />
                  <button type="button" className="btn sm ghost" aria-label={tr('ws.wc.db_ed_th_remove')} onClick={() => setO({ thresholds: th.filter((_, k) => k !== i) })}>×</button>
                </span>))}
              <span><button type="button" className="btn sm" disabled={th.length >= 8} onClick={() => setO({ thresholds: [...th, { at: 0, below: 'red' }] })}>+ {tr('ws.wc.db_ed_th_add')}</button></span>
            </div>
            <label className="dshb-radio"><input type="checkbox" checked={o.followFilters !== false} onChange={e => setO({ followFilters: e.target.checked })} />{tr('ws.wc.db_ed_follow')}</label>
            {gantt ? <label className="dshb-radio"><input type="checkbox" checked={pane} onChange={e => setPane(e.target.checked)} data-testid="dash-ed-gantt" />{tr('ws.wc.db_ed_gantt')}</label> : null}
          </fieldset>
        </div>
        <div className="dshb-ed-main">
          {!norm.ok || err ? <p className="dshb-ed-err" role="alert" data-testid="dash-ed-error">{err || tr('ws.wc.db_ed_invalid', { e: norm.error })}</p> : null}
          <section className="dshb-tile dshb-ed-prev" aria-label={tr('ws.wc.db_ed_preview')}>
            <div className="th"><strong>{tr('ws.wc.db_ed_preview')}</strong></div>
            <div className="tb">{res ? <Chart desc={norm.value} res={res} fmtT={b.fmtT} fmtD={b.fmtD} dataDay={b.dataDay} /> : null}
              {sample ? <><p className="dshb-note" data-testid="dash-ed-sample">{tr('ws.wc.db_ed_sample')}</p><Chart desc={norm.value} res={sample} fmtT={b.fmtT} fmtD={b.fmtD} dataDay={SAMPLE_DATA_DAY} /></> : null}</div>
          </section>
          <section className="dshb-tile dshb-ed-desc" aria-label={tr('ws.wc.db_ed_desc')}>
            <div className="th"><strong>{tr('ws.wc.db_ed_desc')}</strong></div>
            <div className="tb"><pre data-testid="dash-ed-json">{JSON.stringify(shown, null, 1)}</pre><p className="dshb-note">{tr('ws.wc.db_ed_desc_note')}</p></div>
          </section>
        </div>
      </div>
    </section>);
}
