// F149 NTP milestones (XLG-233, design board 9): props.cmd 'ntp'. Every formula cell of the milestone sheets (the sheets whose formulas read
// merged bars through GetFirst / GetLastColumnOfMerge) as Solvarium computes it for the schedule on screen (io/xlsxNtp.js evalNtp over the copy
// writeBook makes) against the value cached in the linked workbook: computed or kept as cached (a formula outside the evaluator), the days it
// moved, a filter on the moved ones. A picked cell explains its formula step by step (traceNtp: name -> merged range -> column -> date serial);
// Trace precedents opens F150 on it. Export milestone table downloads the rows as CSV.
import React, { useMemo, useState } from 'react';
import { Btn, Kpi, downloadBytes } from './c08kit.tsx';
import { useLinked, useFacts, gate, val, signed } from './xlgbookkit.tsx';
import type { XlgApi } from './xlgbookkit.tsx';
import { stepKind } from '../logic/xlgBook.js';
import { evalNtp, traceNtp } from '../../io/xlsxNtp.ts';
import { csvText } from '../../util/csv.js';

interface NtpInput {
  sheet: string;
  [key: string]: unknown;
}

interface NtpCellFact {
  sheet: string;
  ref: string;
  v?: unknown;
  label?: string;
  f?: string;
}

interface NtpFacts {
  was: { ntp: NtpCellFact[] };
  now: { ntp: NtpCellFact[]; inputs: NtpInput[]; fmt: Map<string, string> };
}

interface NtpRow {
  key: string;
  sheet: string;
  ref: string;
  label: string;
  f: string;
  was: unknown;
  now: unknown;
  how: string;
  delta: number | null;
  input: NtpInput;
  kind?: string;
}

interface TraceStep {
  depth: number;
  k: string;
  ref?: string;
  f?: string;
  value?: unknown;
}

interface TraceResult {
  steps: TraceStep[];
  value: unknown;
}

export interface F149WindowProps {
  api: XlgApi;
}

export default function F149Window({ api }: F149WindowProps) {
  const L = useLinked(api);
  const t = L.t;
  const F = useFacts(L);
  const [only, setOnly] = useState(false);
  const [pick, setPick] = useState<string | null>(null);
  const rows = useMemo<NtpRow[]>(() => {
    if (!F || ('error' in F && F.error)) return [];
    const facts = F as unknown as NtpFacts;
    const was = new Map(facts.was.ntp.map((c) => [c.sheet + '!' + c.ref, c.v]));
    const label = new Map(facts.now.ntp.map((c) => [c.sheet + '!' + c.ref, c]));
    return facts.now.inputs.flatMap((input) => (evalNtp(input) as { cells: { ref: string; value: unknown; how: string }[] }).cells.map((c) => {
      const k = input.sheet + '!' + c.ref;
      const b = was.has(k) ? was.get(k) : null;
      const info = label.get(k) || { label: '', f: '' };
      return { key: k, sheet: input.sheet, ref: c.ref, label: info.label || '', f: info.f || '', was: b, now: c.value, how: c.how, delta: typeof b === 'number' && typeof c.value === 'number' ? c.value - b : null, input, kind: facts.now.fmt.get(k) };
    }));
  }, [F]);
  const g = gate(api, L, 'F149', true, F);
  if (g || !F || ('error' in F && F.error)) return g;
  const facts = F as unknown as NtpFacts;
  if (!facts.now.inputs.length) return <div className="c4" data-testid="f149" data-help="F149" role="status" style={{ padding: 16 }}>{t('ws.xlgbook.no_ntp')}</div>;
  const moved = rows.filter((r) => r.delta);
  const shown = only ? moved : rows;
  const sel = rows.find((r) => r.key === pick) || null;
  const tr = (sel ? traceNtp({ ...sel.input, ref: sel.ref }) : null) as TraceResult | null;
  const exportCsv = () => {
    const head = ['sheet', 'cell', 'label', 'before', 'now', 'delta', 'how'];
    const body = rows.map((r) => [r.sheet, r.ref, r.label, val(r.was, r.kind), val(r.now, r.kind), r.delta, r.how]);
    downloadBytes(api, (L.app.exportBase ? L.app.exportBase() : 'schedule') + '-ntp.csv', new TextEncoder().encode(csvText([head, ...body])), 'text/csv');
  };
  return (
    <div className="c4" data-testid="f149" data-help="F149">
      <div className="c4-body">
        <div className="c4-kpis">
          <Kpi label={t('ws.xlgbook.n_read')} value={rows.filter((r) => r.how === 'computed').length + ' / ' + rows.length} sub={t('ws.xlgbook.n_kept', { n: rows.filter((r) => r.how === 'kept').length })} testid="f149-k-read" />
          <Kpi label={t('ws.xlgbook.n_moved')} value={moved.length} testid="f149-k-moved" />
          <Kpi label={t('ws.xlgbook.n_sheets')} value={facts.now.inputs.length} sub={facts.now.inputs.map((i) => i.sheet).join(', ')} testid="f149-k-sheets" />
        </div>
        <div role="tablist" aria-label={t('ws.xlgbook.filter')} style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
          {[false, true].map((o) => <button key={String(o)} type="button" role="tab" className="c4-btn" aria-selected={only === o} onClick={() => setOnly(o)} data-testid={'f149-f-' + (o ? 'moved' : 'all')}
            style={only === o ? { background: '#3F76A6', color: '#FFF' } : undefined}>{o ? t('ws.xlgbook.f_moved', { n: moved.length }) : t('ws.xlgbook.all_n', { n: rows.length })}</button>)}
          <span className="c4-grow" style={{ flex: 1 }} />
          <Btn onClick={exportCsv} data-testid="f149-csv">{t('ws.xlgbook.export_ntp')}</Btn>
        </div>
        <div style={{ overflow: 'auto' }}>
          <table className="c4-tbl" data-testid="f149-rows">
            <thead><tr><th>{t('ws.xlgbook.cell')}</th><th>{t('ws.xlgbook.label')}</th><th>{t('ws.xlgbook.before')}</th><th>{t('ws.xlgbook.now')}</th><th className="n">{t('ws.xlgbook.delta')}</th><th>{t('ws.xlgbook.how')}</th></tr></thead>
            <tbody>{shown.map((r) => (
              <tr key={r.key} className={pick === r.key ? 'c8-sel' : undefined} data-testid="f149-row" data-moved={r.delta ? '1' : '0'}>
                <td><button type="button" onClick={() => setPick(r.key)} aria-pressed={pick === r.key} className="c4-mono" style={{ border: 0, background: 'none', padding: 0, cursor: 'pointer', textDecoration: 'underline' }}>{r.sheet}!{r.ref}</button></td>
                <td>{r.label}</td><td className="c4-mono">{val(r.was, r.kind)}</td>
                <td className="c4-mono" style={{ background: r.how === 'computed' ? '#E3EEE6' : undefined }}>{val(r.now, r.kind)}</td>
                <td className={'n' + (r.delta && r.delta > 0 ? ' c4-bad' : '')}>{r.delta ? signed(r.delta) : ''}</td>
                <td>{t('ws.xlgbook.how_' + r.how)}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        {sel && tr ? (
          <section className="c4-sec" data-testid="f149-explain">
            <h4>{t('ws.xlgbook.explain_title', { cell: sel.sheet + '!' + sel.ref })}</h4>
            <span className="c4-mono" style={{ wordBreak: 'break-all' }}>={sel.f}</span>
            <ol style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 2 }}>
              {tr.steps.map((s, i) => <li key={i} data-testid="f149-step" style={{ marginLeft: s.depth * 12 }}>{t('ws.xlgbook.tk_' + s.k, { ref: s.ref || '-', f: s.f || '-', value: val(s.value, stepKind(facts.now, sel.sheet, s)) })}</li>)}
            </ol>
            <b data-testid="f149-result">{t('ws.xlgbook.result_is', { value: val(tr.value, sel.kind) })}</b>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <Btn onClick={() => api.open('F150', { cmd: 'precedents', cell: sel.key })} data-testid="f149-trace">{t('ws.xlgbook.trace_prec')}</Btn>
              <Btn onClick={() => api.open('F151', { cmd: 'compare' })} data-testid="f149-compare">{t('ws.xlgbook.open_compare')}</Btn>
            </div>
          </section>
        ) : <span className="c4-muted">{t('ws.xlgbook.pick_cell')}</span>}
      </div>
    </div>
  );
}
