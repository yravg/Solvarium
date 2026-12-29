// F06 Float, drag and criticality columns: the review window. The numbers are the Spider float set (workspace/logic/floatReview.js);
// the threshold, basis, unit and drag calendar are saved on the project (ext.F06) and the Gantt reads the threshold.
import React from 'react';
import { pressable } from '../logic/gridA11y.ts';
import { reviewModel, consistency, fnltExample, dragSamples, dragTable } from '../logic/floatReview.ts';
import { offPageThen } from '../logic/offPage.js';
import { tableToCsv, tableToXlsx } from '../logic/tableExport.ts';
import { download as saveFile, XLSX_MIME } from '../../analysis/quality/xlsx.ts';
import { effectiveReview, applyReview } from '../logic/critThreshold.js';
import { Seg, Field, NumInput, Badge, Section, WinFrame, thStyle, tdStyle, C, mono, useAppRev, startDateOf, isViewer } from './c03ui.tsx';
import LevellingSummaryCard from './LevellingSummaryCard.tsx';
import GlossaryHintRaw from '../../help/GlossaryHint.jsx';
const GlossaryHint = GlossaryHintRaw as any;
import { formatDurationDays } from '../../util/durationFormat.ts';
import { glossaryTermForColumn } from '../../help/plannerGlossaryCore.js';
import css from './f06.css?inline';
import { injectCss } from './injectCss.ts';
import type { WinApi, WinWindowProps } from './winApi.ts';

injectCss('f06', css);

const fmt = (v: any, unit?: any) => {
  if (v == null || !Number.isFinite(v)) return '—';
  const r = Math.round(v * 100) / 100;
  if (unit === 'd') return formatDurationDays(r);
  return (r < 0 ? '−' : '') + String(Math.abs(r)) + ' h';
};

const COLS = [
  { k: 'tf', h: 'tfH', d: 'tfD', label: 'ws.f06.col_tf' },
  { k: 'fin', h: 'finH', d: 'finD', label: 'ws.f06.col_tff' },
  { k: 'free', h: 'freeH', d: 'freeD', label: 'ws.f06.col_free' },
  { k: 'super', h: 'superH', d: 'superD', label: 'ws.f06.col_super' },
  { k: 'fxs', h: 'flexSH', d: 'flexSD', label: 'ws.f06.col_fxs' },
  { k: 'fxf', h: 'flexFH', d: 'flexFD', label: 'ws.f06.col_fxf' },
  { k: 'drag', h: 'dragH', d: 'dragD', label: 'ws.f06.col_drag' },
];

export default function F06Window({ api }: WinWindowProps) {
  const t = api.t;
  const [project] = useAppRev(api);
  const saved = effectiveReview(project || api.project()); // threshold and basis: the one in force (F23 first, F06 fallback)
  const [sort, setSort] = React.useState({ key: null, dir: 1 });
  const [tab, setTab] = React.useState('rows');
  const [model, setModel] = React.useState<any>(null);
  const [busy, setBusy] = React.useState(false);
  const save = (patch: any) => {
    if (isViewer(api)) return;
    if (patch.thresholdH !== undefined || patch.basis !== undefined) api.commit(applyReview(api.project(), patch), t('ws.f06.title')); // the threshold is ONE value (F23): both records in one step
    else api.setExt('F06', { ...saved, ...patch }, t('ws.f06.title'));
    // the Gantt columns follow the unit and the drag calendar chosen here
    if (api.app.gtSet) { if (patch.dragCal) api.app.gtSet('dragCal', patch.dragCal); if (patch.unit) api.app.gtSet('floatUnit', patch.unit); }
  };
  const key = JSON.stringify(saved) + '|' + (project && (project as any).activities.length);

  // the table first (floats), the drag a moment later: it re-solves the CPM once per activity
  React.useEffect(() => {
    if (!project) return undefined;
    let dead = false;
    const start = startDateOf(api);
    try { setModel(reviewModel(project, start, { ...saved, withDrag: false })); } catch (e) { setModel({ ok: false, error: String(e && (e as any).message || e), rows: [], counts: { critical: 0, total: 0 } }); }
    setBusy(true);
    // FEAT-27 / NFR-003: from 2,000 activities the drag pass runs in the offPage worker (job review); a changed schedule drops it
    const h = setTimeout(() => {
      if (dead) return;
      const done = (m: any) => { if (!dead) { setModel(m); setBusy(false); } };
      try { Promise.resolve(offPageThen((project as any).activities.length, 'review', [project, start, saved], () => reviewModel(project, start, saved), () => !dead, done, () => setBusy(false))).catch(() => setBusy(false)); }
      catch (e) { setBusy(false); /* keep the float table */ }
    }, 20);
    return () => { dead = true; clearTimeout(h); };
  }, [project, key]); // eslint-disable-line react-hooks/exhaustive-deps

  const cons = React.useMemo(() => (project ? consistency(project, startDateOf(api)) : null), [project]); // eslint-disable-line react-hooks/exhaustive-deps
  const ex = React.useMemo(() => ({ fnlt: fnltExample(), drag: dragSamples() }), []);
  const unit = saved.unit;
  let rows = model && model.ok ? model.rows : [];
  if (sort.key) {
    const val = (r: any) => { const c = COLS.find((x: any) => x.k === sort.key); return c ? r[unit === 'd' ? c.d : c.h] : sort.key === 'id' ? r.id : sort.key === 'crit' ? (r.critical ? 1 : 0) : null; };
    rows = rows.slice().sort((a: any, b?: any) => { const x = val(a), y = val(b); if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1; return typeof x === 'string' ? x.localeCompare(y, undefined, { numeric: true }) * sort.dir : (x - y) * sort.dir; });
  }
  const sortBy = (k: any) => setSort((s: any) => (s.key === k ? (s.dir === 1 ? { key: k, dir: -1 } : { key: null, dir: 1 }) : { key: k, dir: 1 }));
  const sel = api.selection();
  const counts = model && model.ok ? model.counts : { critical: 0, total: 0, p: 0, m: 0, negative: 0 };
  const noFloats = saved.floats === false;

  return (
    <WinFrame testid="f06-window">
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'flex-end', padding: '12px 14px', borderBottom: '1px solid ' + C.line, background: C.card }}>
        <Field label={t('ws.f06.units')}>
          <Seg testid="f06-unit" value={unit} onChange={(v: any) => save({ unit: v })} options={[{ value: 'h', label: t('ws.f06.hours') }, { value: 'd', label: t('ws.f06.days') }]} />
        </Field>
        <Field label={t('ws.f06.threshold')}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <NumInput testid="f06-threshold" value={saved.thresholdH} min={0} max={10000} step={1} onCommit={(v: any) => save({ thresholdH: v })} />
            <span style={{ fontSize: 11, color: C.muted }}>{t('ws.f06.hours_unit')}</span>
            <Seg testid="f06-basis" value={saved.basis} onChange={(v: any) => save({ basis: v })} options={[{ value: 'start', label: t('ws.f06.basis_start') }, { value: 'finish', label: t('ws.f06.basis_finish') }]} />
          </span>
        </Field>
        <Field label={t('ws.f06.drag_cal')}>
          <Seg testid="f06-dragcal" value={saved.dragCal} onChange={(v: any) => save({ dragCal: v })} options={[{ value: 'activity', label: t('ws.f06.cal_activity') }, { value: 'project', label: t('ws.f06.cal_main') }, { value: '24h', label: t('ws.f06.cal_24h') }]} />
        </Field>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, paddingBottom: 5, cursor: 'pointer' }} title={t('ws.f06.nofloats_hint')}>
          <input type="checkbox" data-testid="f06-nofloats" checked={noFloats} onChange={(e: any) => save({ floats: !e.target.checked })} />{t('ws.f06.nofloats')}
        </label>
        <span style={{ flex: 1 }} />
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <Badge tone={counts.critical ? 'bad' : 'muted'} testid="f06-count">{t('ws.f06.n_critical', { n: counts.critical, total: counts.total })}</Badge>
          <Badge tone="muted" title={t('ws.f06.type_p_title')} testid="f06-type-p">P {counts.p}</Badge>
          <Badge tone="warn" title={t('ws.f06.type_m_title')} testid="f06-type-m">M {counts.m}</Badge>
          {counts.negative ? <Badge tone="bad" testid="f06-neg">{t('ws.f06.n_negative', { n: counts.negative })}</Badge> : null}
          {cons ? (cons.agree
            ? <Badge tone="ok" testid="f06-consistency" title={t('ws.f06.agree_title')}>{t('ws.f06.agree', { n: cons.day.length })}</Badge>
            : <Badge tone="warn" testid="f06-consistency" title={t('ws.f06.disagree_title')}>{cons.unmapped.length ? t('ws.f06.unmapped', { n: cons.unmapped.length }) : t('ws.f06.disagree', { n: cons.onlyDay.length + cons.onlyMinute.length })}</Badge>) : null}
        </div>
      </div>

      <div className="f06-bar" style={{ display: 'flex', gap: 4, padding: '8px 14px 0' }}>
        <Seg testid="f06-tab" value={tab} onChange={setTab} options={[{ value: 'rows', label: t('ws.f06.tab_rows') }, { value: 'examples', label: t('ws.f06.tab_examples') }, { value: 'consistency', label: t('ws.f06.tab_consistency') }]} />
        <span style={{ flex: 1 }} />
        <button type="button" className="btn ghost" data-testid="f06-reset-layout" onClick={() => { setSort({ key: null, dir: 1 }); if (api.app.gtSet) { api.app.gtSet('sortKey', null); api.app.gtSet('reserveCols', []); api.app.gtSet('spiderCols', ['ff', 'drag', 'crit']); } }}>{t('ws.f06.reset_layout')}</button>
        <button type="button" className="btn ghost" data-testid="f06-drag-csv" disabled={busy || !rows.length} title={t('ws.f06.drag_dl_tip')} onClick={() => saveFile('drag-table.csv', tableToCsv(dragTable(rows, unit)), 'text/csv')}>{t('ws.f06.drag_csv')}</button>
        <button type="button" className="btn ghost" data-testid="f06-drag-xlsx" disabled={busy || !rows.length} title={t('ws.f06.drag_dl_tip')} onClick={() => saveFile('drag-table.xlsx', tableToXlsx(dragTable(rows, unit)), XLSX_MIME)}>{t('ws.f06.drag_xlsx')}</button>
        <button type="button" className="btn ghost" data-testid="f06-columns" onClick={() => api.goTab('gantt')}>{t('ws.f06.columns_gantt')}</button>
        <span style={{ fontSize: 11, color: C.muted, alignSelf: 'center' }} data-testid="f06-note">{busy ? t('ws.f06.calculating') + ' · ' : ''}{model && model.note}</span>
      </div>

      {model && !model.ok ? <div style={{ padding: 16, color: C.red }} data-testid="f06-error">{model.error}</div> : null}
      {api.app && api.app.leveled && api.app.leveled.S ? (
        <div style={{ padding: '8px 14px 0' }}>
          <LevellingSummaryCard api={api} testid="f06-explain-summary" compact />
        </div>
      ) : null}

      {tab === 'rows' && model && model.ok ? (
        <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '8px 14px 12px' }}>
          <table data-testid="f06-table" style={{ borderCollapse: 'collapse', width: '100%' }}>
            <thead>
              <tr>
                <th style={{ ...thStyle, textAlign: 'left', cursor: 'pointer' }} {...pressable(() => sortBy('id'))}>{t('ws.f06.col_id')}</th>
                <th style={{ ...thStyle, textAlign: 'left' }}>{t('ws.f06.col_name')}</th>
                {noFloats ? null : COLS.filter((c: any) => c.k !== 'drag').map((c: any) => {
                  const gt = glossaryTermForColumn(c.k);
                  return (
                    <th key={c.k} style={{ ...thStyle, cursor: 'pointer' }} {...pressable(() => sortBy(c.k))} data-testid={'f06-head-' + c.k}>
                      {t(c.label)}{gt ? <GlossaryHint query={gt.query} label={gt.label} testid={'f06-gl-' + c.k} /> : null}
                    </th>
                  );
                })}
                <th style={{ ...thStyle, cursor: 'pointer' }} {...pressable(() => sortBy('drag'))} data-testid="f06-head-drag">
                  {t('ws.f06.col_drag')}<GlossaryHint query="Critical Path Drag" label="Critical Path Drag" testid="f06-gl-drag" />
                </th>
                <th style={{ ...thStyle, textAlign: 'left' }} data-testid="f06-head-acal">{t('ws.f06.col_acal')}</th>
                <th style={{ ...thStyle, textAlign: 'center', cursor: 'pointer' }} {...pressable(() => sortBy('crit'))}>{t('ws.f06.col_crit')}</th>
                <th style={{ ...thStyle, textAlign: 'center' }}>{t('ws.f06.col_type')}</th>
                <th style={{ ...thStyle, textAlign: 'center' }}>{t('ws.f06.col_marks')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r: any) => {
                const on = sel.includes(r.id);
                return (
                  <tr key={r.id} data-testid={'f06-row-' + r.id} {...pressable(() => api.select(on ? [] : [r.id]))} style={{ background: on ? 'var(--card-2)' : undefined, cursor: 'pointer' }}>
                    <td style={{ ...tdStyle, textAlign: 'left', color: r.critical ? C.red : C.soft, fontWeight: 600 }}>{r.id}</td>
                    <td style={{ ...tdStyle, textAlign: 'left', fontFamily: 'inherit', fontSize: 12, maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.name}</td>
                    {noFloats ? null : COLS.filter((c: any) => c.k !== 'drag').map((c: any) => {
                      const v = r[unit === 'd' ? c.d : c.h];
                      const red = (c.k === 'tf' || c.k === 'fin') && v != null && (v < -1e-9 || (c.k === 'tf' && r.critical));
                      return <td key={c.k} data-testid={'f06-' + c.k + '-' + r.id} style={{ ...tdStyle, color: red ? C.red : C.text }}>{fmt(v, unit)}</td>;
                    })}
                    <td data-testid={'f06-drag-' + r.id} style={{ ...tdStyle, fontWeight: 700, color: (r[unit === 'd' ? 'dragD' : 'dragH'] || 0) > 0 ? C.red : C.muted }}>{r[unit === 'd' ? 'dragD' : 'dragH'] == null && busy ? '…' : fmt(r[unit === 'd' ? 'dragD' : 'dragH'], unit)}</td>
                    <td data-testid={'f06-acal-' + r.id} style={{ ...tdStyle, textAlign: 'left', fontFamily: 'inherit', fontSize: 11.5 }}>{r.calName || '—'}</td>
                    <td style={{ ...tdStyle, textAlign: 'center', color: r.critical ? C.red : C.dim }}>{r.critical ? '●' : '–'}</td>
                    <td style={{ ...tdStyle, textAlign: 'center', color: r.type === 'M' ? C.amber : r.type === 'P' ? C.red : C.dim, fontWeight: 700 }} data-testid={'f06-type-' + r.id}>{r.type || '–'}</td>
                    <td style={{ ...tdStyle, textAlign: 'center' }}>{r.marks.map((m: any, i?: any) => <span key={i} title={m.type + (m.day != null ? ' day ' + m.day : '')} style={{ color: m.kind === 'nlt' ? C.red : C.amber, marginInline: 2 }}>{m.glyph}</span>)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div style={{ marginTop: 8, fontSize: 11, color: C.muted }}>{t('ws.f06.computed_note')}</div>
        </div>
      ) : null}

      {tab === 'examples' ? (
        <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '10px 14px 14px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(300px,1fr))', gap: 18 }}>
          <Section title={t('ws.f06.ex_fnlt')} hint={t('ws.f06.ex_fnlt_hint')}>
            <table data-testid="f06-fnlt" style={{ borderCollapse: 'collapse', width: '100%' }}>
              <thead><tr><th style={{ ...thStyle, textAlign: 'left' }}>{t('ws.f06.col_id')}</th><th style={thStyle}>{t('ws.f06.ex_tf')}</th><th style={thStyle}>{t('ws.f06.col_type')}</th><th style={{ ...thStyle, textAlign: 'left' }}>{t('ws.f06.ex_reading')}</th></tr></thead>
              <tbody>{ex.fnlt.rows.map((r: any) => (
                <tr key={r.id}><td style={{ ...tdStyle, textAlign: 'left', fontWeight: 600 }}>{r.id}</td><td style={{ ...tdStyle, color: r.tf < 0 ? C.red : C.text }} data-testid={'f06-fnlt-tf-' + r.id}>{formatDurationDays(r.tf)}</td>
                  <td style={{ ...tdStyle, textAlign: 'center', fontWeight: 700, color: r.type === 'M' ? C.amber : C.red }} data-testid={'f06-fnlt-type-' + r.id}>{r.type}</td>
                  <td style={{ ...tdStyle, textAlign: 'left', fontFamily: 'inherit', color: C.soft }}>{r.id === 'A' ? t('ws.f06.ex_a') : r.id === 'B' ? t('ws.f06.ex_b') : t('ws.f06.ex_c')}</td></tr>
              ))}</tbody>
            </table>
            <div style={{ marginTop: 8, fontSize: 12 }} data-testid="f06-fnlt-makespan">{t('ws.f06.ex_makespan', { el: ex.fnlt.makespan, wd: ex.fnlt.makespanWd })}</div>
          </Section>
          <Section title={t('ws.f06.ex_drag')} hint={t('ws.f06.ex_drag_hint')}>
            <table data-testid="f06-dragex" style={{ borderCollapse: 'collapse', width: '100%' }}>
              <tbody>
                {['A', 'B', 'C', 'D'].map((id: any) => <tr key={id}><td style={{ ...tdStyle, textAlign: 'left', fontWeight: 600 }}>{id}</td><td style={tdStyle} data-testid={'f06-dragex-' + id}>{formatDurationDays((ex as any).drag.fig1[id])}</td><td style={{ ...tdStyle, color: C.muted }}>{(ex as any).drag.fig1[id] * 8} h</td></tr>)}
                <tr><td style={{ ...tdStyle, textAlign: 'left', fontFamily: 'inherit' }}>{t('ws.f06.ex_reverse')}</td><td style={tdStyle} data-testid="f06-dragex-rev">{formatDurationDays(ex.drag.reverse.path)}</td><td style={{ ...tdStyle, color: C.muted }}>{ex.drag.reverse.path * 8} h</td></tr>
                <tr><td style={{ ...tdStyle, textAlign: 'left', fontFamily: 'inherit' }}>{t('ws.f06.ex_calendar')}</td><td style={tdStyle} data-testid="f06-dragex-cal">{formatDurationDays(ex.drag.calendar.drag)}</td><td style={{ ...tdStyle, color: C.muted }}>{t('ws.f06.ex_dur', { n: ex.drag.calendar.dur })}</td></tr>
              </tbody>
            </table>
          </Section>
        </div>
      ) : null}

      {tab === 'consistency' && cons ? (
        <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '12px 14px' }} data-testid="f06-cons-panel">
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 10 }}>
            {cons.agree ? <Badge tone="ok">{t('ws.f06.agree', { n: cons.day.length })}</Badge> : <Badge tone="warn">{t('ws.f06.disagree', { n: cons.onlyDay.length + cons.onlyMinute.length })}</Badge>}
          </div>
          <p style={{ margin: '0 0 10px', color: C.soft, maxWidth: 640 }}>{t('ws.f06.cons_text')}</p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(220px,1fr))', gap: 14 }}>
            <Section title={t('ws.f06.cons_day')}><div style={{ fontFamily: mono, fontSize: 11 }} data-testid="f06-cons-day">{cons.day.join(' ') || '—'}</div></Section>
            <Section title={t('ws.f06.cons_minute')}><div style={{ fontFamily: mono, fontSize: 11 }} data-testid="f06-cons-minute">{cons.minute.join(' ') || '—'}</div></Section>
            <Section title={t('ws.f06.cons_only')}><div style={{ fontFamily: mono, fontSize: 11 }}>{[...cons.onlyDay.map((x: any) => x + ' (' + t('ws.f06.cons_day') + ')'), ...cons.onlyMinute.map((x: any) => x + ' (' + t('ws.f06.cons_minute') + ')')].join(', ') || '—'}</div></Section>
            <Section title={t('ws.f06.cons_unmapped')}><div style={{ fontFamily: mono, fontSize: 11 }} data-testid="f06-cons-unmapped">{cons.unmapped.join(', ') || '—'}</div></Section>
          </div>
        </div>
      ) : null}
    </WinFrame>
  );
}
