// F148 Names (XLG-233, design board 7): props.cmd 'map' | 'names'. Map: every defined name of the linked workbook against the copy Solvarium
// writes (logic/xlgBook.js writebackOf names): follows its bar (the ref moved), kept (bar not moved), orphan (its bar is gone), outside the Gantt
// (constants, print ranges), with totals, search and a status filter; a picked name shows old and new ref and the milestone cells that read it
// with their value before and now. Names: the same names the way Excel's Name Manager lists them (name, refers to, the bar, readers), the
// extension the native dialog cannot show. Excel's own Name Manager stays Excel's.
import React, { useState } from 'react';
import { Btn, Kpi } from './c08kit.jsx';
import { useLinked, useFacts, gate, useView, Tabs, val } from './xlgbookkit.tsx';
import type { XlgApi } from './xlgbookkit.tsx';
import { readersOf } from '../logic/xlgBook.js';

const VIEWS = ['map', 'names'] as const;
const STATUS = ['all', 'follows', 'kept', 'orphan', 'outside'] as const;
type StatusFilter = (typeof STATUS)[number];

interface DefinedNameRow {
  name: string;
  before: string;
  after: string;
  bar?: string | null;
  status: Exclude<StatusFilter, 'all'>;
}

interface NtpCell {
  sheet: string;
  ref: string;
  label?: string;
  f?: string;
  v?: unknown;
}

interface NamesFacts {
  was: { ntp: NtpCell[] };
  now: { ntp: NtpCell[]; fmt: Map<string, string> };
  diff: { names: DefinedNameRow[] };
  error?: undefined;
}

export interface F148WindowProps {
  api: XlgApi;
  props?: { cmd?: string };
}

export default function F148Window({ api, props }: F148WindowProps) {
  const L = useLinked(api);
  const t = L.t;
  const F = useFacts(L);
  const [view, setView] = useView(props, VIEWS);
  const [q, setQ] = useState('');
  const [st, setSt] = useState<StatusFilter>('all');
  const [pick, setPick] = useState<string | null>(null);
  const g = gate(api, L, 'F148', true, F);
  if (g || !F || ('error' in F && F.error)) return g;
  const facts = F as unknown as NamesFacts;
  const names = facts.diff.names;
  const was = new Map(facts.was.ntp.map((c) => [c.sheet + '!' + c.ref, c.v]));
  const n = (s: Exclude<StatusFilter, 'all'>) => names.filter((x) => x.status === s).length;
  const ql = q.trim().toLowerCase();
  const shown = names.filter((x) => (st === 'all' || x.status === st) && (!ql || (x.name + ' ' + x.before + ' ' + x.after + ' ' + (x.bar || '')).toLowerCase().includes(ql)));
  const sel = names.find((x) => x.name === pick) || null;
  const readers = (sel ? readersOf(facts.now.ntp, sel.name) : []) as NtpCell[];
  const status = (x: DefinedNameRow) => <span className={x.status === 'orphan' ? 'c4-bad' : x.status === 'follows' ? 'c4-warn' : x.status === 'kept' ? 'c4-good' : 'c4-muted'}>{t('ws.xlgbook.st_' + x.status)}</span>;
  return (
    <div className="c4" data-testid="f148" data-help="F148">
      <Tabs t={t} views={VIEWS} view={view} setView={setView} testid="f148" />
      <div className="c4-body">
        <div className="c4-kpis">
          {(['follows', 'kept', 'outside', 'orphan'] as const).map((s) => <Kpi key={s} label={t('ws.xlgbook.st_' + s)} value={n(s)} testid={'f148-k-' + s} />)}
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('ws.xlgbook.search_name')} aria-label={t('ws.xlgbook.search_name')} style={{ flex: '1 1 160px' }} data-testid="f148-q" />
          {view === 'map' ? STATUS.map((s) => <button key={s} type="button" className="c4-btn" aria-pressed={st === s} onClick={() => setSt(s)} data-testid={'f148-f-' + s}
            style={st === s ? { background: '#3F76A6', color: '#FFF' } : undefined}>{t(s === 'all' ? 'ws.xlgbook.all_n' : 'ws.xlgbook.st_' + s, { n: names.length })}</button>) : null}
        </div>
        <div style={{ overflow: 'auto' }}>
          <table className="c4-tbl" data-testid="f148-rows">
            <thead><tr><th>{t('ws.xlgbook.name')}</th>{view === 'map' ? <><th>{t('ws.xlgbook.bar')}</th><th>{t('ws.xlgbook.refers')}</th><th>{t('ws.xlgbook.status')}</th></> : <><th>{t('ws.xlgbook.refers')}</th><th>{t('ws.xlgbook.bar')}</th><th className="n">{t('ws.xlgbook.readers')}</th></>}</tr></thead>
            <tbody>{shown.map((x) => (
              <tr key={x.name} className={'c8-click' + (pick === x.name ? ' c8-sel' : '')} onClick={() => setPick(x.name)} data-testid="f148-row" data-status={x.status}>
                <td><button type="button" className="c4-link" onClick={() => setPick(x.name)} style={{ border: 0, background: 'none', padding: 0, font: 'inherit', cursor: 'pointer' }}>{x.name}</button></td>
                {view === 'map' ? (
                  <><td>{x.bar || <span className="c4-muted">{t('ws.xlgbook.not_bar')}</span>}</td>
                    <td className="c4-mono">{x.before !== x.after ? <><s className="c4-muted">{x.before}</s> {x.after}</> : x.after}</td><td>{status(x)}</td></>
                ) : (
                  <><td className="c4-mono">{x.after}</td><td>{x.bar || '-'}</td><td className="n">{(readersOf(facts.now.ntp, x.name) as NtpCell[]).length}</td></>
                )}
              </tr>
            ))}</tbody>
          </table>
          <span className="c4-muted" role="status">{t('ws.xlgbook.showing', { n: shown.length, all: names.length })}</span>
        </div>
        {sel ? (
          <section className="c4-sec" data-testid="f148-detail" aria-label={sel.name}>
            <h4>{sel.name} · {status(sel)}</h4>
            <span>{t('ws.xlgbook.old_ref')} <span className="c4-mono">{sel.before}</span></span>
            <span>{t('ws.xlgbook.new_ref')} <span className="c4-mono">{sel.after}</span></span>
            <b>{t('ws.xlgbook.read_by')}</b>
            {readers.length ? readers.map((c) => (
              <div key={c.sheet + c.ref} data-testid="f148-reader" style={{ display: 'grid', gap: 2, borderBottom: '1px solid var(--line)', padding: '2px 0' }}>
                <span><b className="c4-mono">{c.sheet}!{c.ref}</b> {c.label} <span className="c4-muted">{val(was.get(c.sheet + '!' + c.ref), facts.now.fmt.get(c.sheet + '!' + c.ref))}</span> {'->'} <b>{val(c.v, facts.now.fmt.get(c.sheet + '!' + c.ref))}</b></span>
                <span className="c4-mono c4-muted" style={{ fontSize: 11, wordBreak: 'break-all' }}>={c.f}</span>
              </div>
            )) : <span className="c4-muted">{t('ws.xlgbook.no_reader')}</span>}
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <Btn onClick={() => api.open('F149', { cmd: 'ntp' })} data-testid="f148-ntp">{t('ws.xlgbook.open_ntp')}</Btn>
              <Btn onClick={() => api.open('F146', { cmd: 'preview' })} data-testid="f148-wb">{t('ws.xlgbook.preview_wb')}</Btn>
            </div>
          </section>
        ) : null}
      </div>
    </div>
  );
}
