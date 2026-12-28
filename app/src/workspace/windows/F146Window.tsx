// F146 Write back (XLG-233, design board 5): props.cmd 'preview' | 'save'. What Save writes into the linked workbook, cell by cell: the merged
// bars redrawn, the Name Manager entries that follow their bars (and the orphans), the milestone (NTP) cells Solvarium computes, each with its
// before, after and why (logic/xlgBook.js writebackOf over the bytes writeBook makes), filtered by kind. Save and download writes the copy with
// the same save as F114 (xlgbookkit.tsx saveLinked); cmd 'save' runs it when the pane opens. The linked original is never changed.
import React, { useEffect, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import { Btn as RawBtn, Kpi as RawKpi } from './c08kit.jsx';
import { useLinked, useFacts, gate, saveLinked, val } from './xlgbookkit.tsx';

const Btn = RawBtn as unknown as (props: Record<string, unknown>) => ReactElement | null;
const Kpi = RawKpi as unknown as (props: Record<string, unknown>) => ReactElement | null;

type WritebackKind = 'all' | 'merge' | 'name' | 'orphan' | 'ntp';
const KINDS: WritebackKind[] = ['all', 'merge', 'name', 'orphan', 'ntp'];

interface WritebackRow {
  kind: Exclude<WritebackKind, 'all'>;
  sheet: string;
  cell: string;
  before?: unknown;
  after?: unknown;
  why?: string;
}

interface WritebackDiff {
  counts: { all: number; merges: number; names: number; kept: number; outside: number; orphans: number; ntp: number };
  rows: WritebackRow[];
}

interface FactsResult {
  error?: string;
  diff?: WritebackDiff;
  now: { fmt: Map<string, string> };
}

interface LinkedState {
  t: (key: string, vars?: Record<string, unknown>) => string;
  book: { c: { name?: string } };
  written: { name: string; report: { ntp?: Array<{ recomputed: number }> } };
}

export interface F146WindowProps {
  api: unknown;
  props?: { cmd?: string };
}

export default function F146Window({ api, props }: F146WindowProps) {
  const L = useLinked(api) as LinkedState;
  const t = L.t;
  const [kind, setKind] = useState<WritebackKind>('all');
  const [msg, setMsg] = useState<string>('');
  const F = useFacts(L) as FactsResult | null;
  const diff = F && !F.error ? F.diff || null : null;
  const auto = useRef<boolean>(!!(props && props.cmd === 'save'));
  useEffect(() => { if (auto.current && diff) { auto.current = false; setMsg(saveLinked(api, L)); } }); // eslint-disable-line react-hooks/exhaustive-deps
  const g = (gate as (a: unknown, l: unknown, id: string, need: boolean, f: unknown) => ReactElement | null)(api, L, 'F146', true, F);
  if (g || !diff || !F) return g;
  const c = diff.counts;
  const rows = kind === 'all' ? diff.rows : diff.rows.filter((r) => r.kind === kind);
  const n: Record<WritebackKind, number> = { all: c.all, merge: c.merges, name: c.names, orphan: c.orphans, ntp: c.ntp };
  const ntpRep = L.written.report.ntp || [];
  return (
    <div className="c4" data-testid="f146" data-help="F146">
      <div className="c4-body">
        <b>{t('ws.xlgbook.wb_title', { name: L.book.c.name || '' })}</b>
        <div className="c4-kpis">
          <Kpi label={t('ws.xlgbook.k_merges')} value={c.merges} testid="f146-k-merges" />
          <Kpi label={t('ws.xlgbook.k_names')} value={c.names} sub={t('ws.xlgbook.k_names_sub', { kept: c.kept, outside: c.outside })} testid="f146-k-names" />
          <Kpi label={t('ws.xlgbook.k_ntp')} value={ntpRep.reduce((s, x) => s + x.recomputed, 0)} sub={t('ws.xlgbook.k_ntp_sub', { n: c.ntp })} testid="f146-k-ntp" />
          <Kpi label={t('ws.xlgbook.k_orphans')} value={c.orphans} testid="f146-k-orphans" />
        </div>
        <span className="c4-muted">{t('ws.xlgbook.untouched')}</span>
        {c.orphans ? <span role="alert" className="c4-bad">{t('ws.xlgbook.orphans_warn', { n: c.orphans })}</span> : null}
        <div role="tablist" aria-label={t('ws.xlgbook.filter')} style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
          {KINDS.map((k) => <button key={k} type="button" role="tab" aria-selected={kind === k} className="c4-btn" onClick={() => setKind(k)} data-testid={'f146-f-' + k}
            style={kind === k ? { background: '#3F76A6', color: '#FFF' } : undefined}>{t('ws.xlgbook.f_' + k, { n: n[k] })}</button>)}
        </div>
        <div style={{ overflow: 'auto' }}>
          <table className="c4-tbl" data-testid="f146-rows"><thead><tr><th>{t('ws.xlgbook.sheet')}</th><th>{t('ws.xlgbook.cell')}</th><th>{t('ws.xlgbook.before')}</th><th>{t('ws.xlgbook.after')}</th><th>{t('ws.xlgbook.why')}</th></tr></thead>
            <tbody>{rows.map((r, i) => (
              <tr key={i} data-testid="f146-row" data-kind={r.kind} className={r.kind === 'orphan' ? 'c4-rv-bad' : undefined}>
                <td>{r.sheet}</td><td className="c4-mono">{r.cell}</td><td className="c4-mono">{r.kind === 'ntp' ? val(r.before, F.now.fmt.get(r.sheet + '!' + r.cell)) : String(r.before || '-')}</td><td className="c4-mono">{r.kind === 'ntp' ? val(r.after, F.now.fmt.get(r.sheet + '!' + r.cell)) : String(r.after || '-')}</td>
                <td>{r.kind === 'merge' ? r.why : r.kind === 'ntp' ? (r.why ? t('ws.xlgbook.why_ntp', { names: r.why }) : t('ws.xlgbook.why_ntp_dep')) : r.kind === 'orphan' ? t('ws.xlgbook.why_orphan', { bar: r.why }) : t('ws.xlgbook.why_name', { bar: r.why })}</td>
              </tr>
            ))}</tbody>
          </table>
          {!rows.length ? <span className="c4-muted" role="status">{t('ws.xlgbook.no_changes')}</span> : null}
        </div>
        <div style={{ display: 'grid', gap: 6 }}>
          <span>{t('ws.xlgbook.file_name')} <b className="c4-mono" data-testid="f146-name">{L.written.name}</b></span>
          <span className="c4-muted">{t('ws.xlgbook.copy_note')}</span>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <Btn kind="primary" onClick={() => setMsg(saveLinked(api, L))} data-testid="f146-save">{t('ws.xlgbook.save_dl')}</Btn>
            {msg ? <span role="status" data-testid="f146-msg">{msg}</span> : null}
          </div>
        </div>
      </div>
    </div>
  );
}
