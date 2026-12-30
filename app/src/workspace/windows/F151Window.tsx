// F151 Revisions (XLG-233, design board 11): props.cmd 'compare'. Two revisions of the vessel workbook side by side (analysis/xlg/xlgBook.js
// revisionCompare): the base is the linked workbook as imported or another revision file picked here (read only, never changed), the compare
// is the copy Solvarium writes for the schedule on screen. Counts, the changes grouped (moved, duration changed, added, removed) with vessel,
// dates and delta, the milestone (NTP) deltas, and Cell diff: the cells that differ per sheet (logic/xlgView.js changedCells). Add to report keeps
// the counts, the change table and the milestone deltas as report sections (xlgReport.js addSections, key F151) and opens F116 on them.
import React, { useMemo, useState } from 'react';
import type { ChangeEvent, ReactNode } from 'react';
import { Btn, Kpi } from './c08kit.tsx';
import { useLinked, useFacts, gate, val, signed } from './xlgbookkit.tsx';
import type { XlgApi } from './xlgbookkit.tsx';
import { bookFacts, compareSections } from '../logic/xlgBook.ts';
import { addSections } from '../logic/xlgReport.ts';
import { revisionCompare } from '../../analysis/xlg/xlgBook.ts';
import { readBook, changedCells } from '../logic/xlgView.ts';
import { serialToIso } from '../../io/xlsxGantt.js';

interface FactSide {
  bars: unknown[];
  ntp: { sheet: string; ref: string; label?: string; v?: unknown }[];
  fmt: Map<string, string>;
}

interface BarChange {
  label: string;
  vessel: string;
  start: number;
  end: number;
  was?: number;
  days: number;
  delta?: number;
}

interface NtpChange {
  sheet: string;
  ref: string;
  label: string;
  base: unknown;
  compare: unknown;
  delta: number | null;
}

interface CompareResult {
  counts: { moved: number; duration: number; added: number; removed: number; ntp: number; changes: number };
  vessels: { moved: number; vessel: string }[];
  moved: BarChange[];
  duration: BarChange[];
  added: BarChange[];
  removed: BarChange[];
  ntp: NtpChange[];
}

type OutResult =
  | { error?: undefined; cmp: CompareResult; cells: { sheet: string; refs: string[] }[] }
  | { error: string; cmp?: undefined };

export interface F151WindowProps {
  api: XlgApi & {
    ext: (id: string) => { added?: { key: string }[] } | null | undefined;
    setExt: (id: string, val: unknown, label?: string) => { ok?: boolean; error?: string } | null | undefined;
  };
}

const side = (f: FactSide) => ({ bars: f.bars, ntp: f.ntp.map((c) => ({ sheet: c.sheet, ref: c.ref, label: c.label, value: c.v })) });

export default function F151Window({ api }: F151WindowProps) {
  const L = useLinked(api);
  const t = L.t;
  const F = useFacts(L);
  const [other, setOther] = useState<{ name: string; bytes: Uint8Array } | null>(null);
  const [tab, setTab] = useState<'list' | 'cells'>('list');
  const [err, setErr] = useState('');
  const okF = F && !('error' in F && F.error !== undefined) ? F : null;
  const out = useMemo<OutResult | null>(() => {
    if (!okF || !L.book || !L.book.raw || !L.written || L.written.error) return null;
    try {
      const baseBytes = other ? other.bytes : L.book.raw;
      const base = (other ? bookFacts(other.bytes) : okF.was) as FactSide;
      const now = readBook(L.written.bytes);
      const cells = changedCells(readBook(baseBytes), now) as Map<string, Set<string>>;
      return {
        cmp: revisionCompare({ base: side(base), compare: side(okF.now as FactSide) }) as CompareResult,
        cells: [...cells].map(([sheet, set]) => ({ sheet, refs: [...set] })).filter((x) => x.refs.length),
      };
    } catch (e: unknown) { return { error: e instanceof Error ? e.message : String(e) }; }
  }, [okF, other]); // eslint-disable-line react-hooks/exhaustive-deps
  const g = gate(api, L, 'F151', true, F);
  if (g || !okF || !out) return g;
  const pick = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    const bytes = new Uint8Array(await f.arrayBuffer());
    try { bookFacts(bytes); setOther({ name: f.name, bytes }); setErr(''); }
    catch (x: unknown) { setErr(t('ws.xlgbook.not_vessel', { error: x instanceof Error ? x.message : String(x) })); }
  };
  const d = (s: number) => serialToIso(s);
  const head = (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
      <span>{t('ws.xlgbook.base')} <b data-testid="f151-base">{other ? other.name : t('ws.xlgbook.base_linked', { name: (L.book && L.book.c && L.book.c.name) || '' })}</b></span>
      <label className="c4-btn" style={{ cursor: 'pointer', position: 'relative' }}>{t('ws.xlgbook.pick_rev')}
        <input type="file" accept=".xlsm,.xlsx" onChange={pick} data-testid="f151-file" style={{ position: 'absolute', width: 1, height: 1, opacity: 0 }} />
      </label>
      {other ? <button type="button" className="c4-btn" onClick={() => setOther(null)} data-testid="f151-reset">{t('ws.xlgbook.base_back')}</button> : null}
      <span>{t('ws.xlgbook.compare')} <b>{t('ws.xlgbook.compare_now')}</b></span>
      {err ? <span role="alert" className="c4-bad">{err}</span> : null}
    </div>
  );
  if (out.error !== undefined) return <div className="c4" data-testid="f151" data-help="F151"><div className="c4-body">{head}<span role="alert" className="c4-bad">{t('ws.xlgbook.not_vessel', { error: out.error })}</span></div></div>;
  const nowFacts = okF.now as FactSide;
  const { cmp, cells } = out;
  const c = cmp.counts;
  const kind = (n: NtpChange) => nowFacts.fmt.get(n.sheet + '!' + n.ref);
  const inReport = ((api.ext('F116') || {}).added || []).some((x) => x.key === 'F151');
  const toReport = (on: boolean) => {
    const r = api.setExt('F116', addSections(api.ext('F116'), 'F151', on ? compareSections(cmp, nowFacts.fmt) : []), t(on ? 'ws.xlgbook.report_added' : 'ws.xlgbook.report_dropped'));
    if (r && r.ok === false) setErr(r.error || '');
    else if (on) api.open('F116', { cmd: 'builder' });
  };
  const group = <T,>(gk: string, list: T[], row: (b: T) => ReactNode) => (list.length ? (
    <section className="c4-sec" data-testid={'f151-g-' + gk}>
      <h4>{t('ws.xlgbook.g_' + gk, { n: list.length })}</h4>
      <table className="c4-tbl"><tbody>{list.map((b, i) => <tr key={i} data-testid="f151-change">{row(b)}</tr>)}</tbody></table>
    </section>
  ) : null);
  return (
    <div className="c4" data-testid="f151" data-help="F151">
      <div className="c4-body">
        {head}
        <div className="c4-kpis">
          <Kpi label={t('ws.xlgbook.r_moved')} value={c.moved} sub={cmp.vessels.map((v) => v.moved + ' ' + v.vessel).join(', ')} testid="f151-k-moved" />
          <Kpi label={t('ws.xlgbook.r_duration')} value={c.duration} testid="f151-k-duration" />
          <Kpi label={t('ws.xlgbook.r_added')} value={c.added} testid="f151-k-added" />
          <Kpi label={t('ws.xlgbook.r_removed')} value={c.removed} testid="f151-k-removed" />
          <Kpi label={t('ws.xlgbook.r_ntp')} value={c.ntp} testid="f151-k-ntp" />
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <Btn kind="primary" onClick={() => toReport(true)} data-testid="f151-report">{t('ws.xlgbook.add_report')}</Btn>
          {inReport ? <Btn onClick={() => toReport(false)} data-testid="f151-unreport">{t('ws.xlgbook.drop_report')}</Btn> : null}
        </div>
        <div className="c4-tabs" role="tablist" style={{ padding: 0 }}>
          {(['list', 'cells'] as const).map((k) => <button key={k} type="button" role="tab" className="c4-tab" aria-selected={tab === k} onClick={() => setTab(k)} data-testid={'f151-tab-' + k}>{t(k === 'list' ? 'ws.xlgbook.changes_n' : 'ws.xlgbook.cell_diff', { n: c.changes })}</button>)}
        </div>
        {tab === 'list' ? (
          <>
            {!c.changes ? <span role="status" className="c4-muted">{t('ws.xlgbook.no_changes')}</span> : null}
            {group('moved', cmp.moved, (b) => <><td>{b.label}</td><td>{b.vessel}</td><td>{d(b.start)} - {d(b.end)}</td><td className="n">{signed(b.delta)} d</td></>)}
            {group('duration', cmp.duration, (b) => <><td>{b.label}</td><td>{b.vessel}</td><td>{b.was} d {'->'} {b.days} d</td><td className="n">{signed(b.delta)} d</td></>)}
            {group('added', cmp.added, (b) => <><td>{b.label}</td><td>{b.vessel}</td><td>{d(b.start)} - {d(b.end)}</td><td className="n">{b.days} d</td></>)}
            {group('removed', cmp.removed, (b) => <><td>{b.label}</td><td>{b.vessel}</td><td>{d(b.start)} - {d(b.end)}</td><td className="n">{b.days} d</td></>)}
            {group('ntp', cmp.ntp, (n) => <><td className="c4-mono">{n.sheet}!{n.ref}</td><td>{n.label}</td><td>{val(n.base, kind(n))} {'->'} {val(n.compare, kind(n))}</td><td className="n">{n.delta == null ? '' : signed(n.delta) + ' d'}</td></>)}
          </>
        ) : (
          <table className="c4-tbl" data-testid="f151-cells"><thead><tr><th>{t('ws.xlgbook.sheet')}</th><th className="n">{t('ws.xlgbook.cells_n')}</th><th>{t('ws.xlgbook.cell')}</th></tr></thead>
            <tbody>{cells.map((x) => <tr key={x.sheet}><td>{x.sheet}</td><td className="n">{x.refs.length}</td><td className="c4-mono" style={{ wordBreak: 'break-all' }}>{x.refs.slice(0, 40).join(' ')}{x.refs.length > 40 ? ' ...' : ''}</td></tr>)}</tbody>
          </table>
        )}
      </div>
    </div>
  );
}
