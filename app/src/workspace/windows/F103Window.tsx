// F103 Data transfer (Spider "Data transfer window"): pick a source (a document of F70 or a reference book of F48), the project table it goes to, the method and the rows, the
// linking fields and the transfer fields; the preview shows a result per row and the counts; Transfer is one undoable step (api.commit), Undo takes it back.
// All rules: logic/dataTransfer.js (adapters over the models the matching screens edit); books to documents: logic/normBooks.js bookToDoc.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Chip, Btn, Sec, Callout, f70Get } from './c07kit.tsx';
import type { C07Api } from './c07kit.tsx';
import * as DT from '../logic/dataTransfer.js';
import * as NB from '../logic/normBooks.js';

const KIND: Record<string, string> = { update: 'good', add: 'info', unchanged: '', skip: 'warn', error: 'bad' };
const show = (v: unknown): string => (v === '' || v == null ? '-' : String(v));

interface FieldDef { code: string; }
interface TransferDoc {
  code: string;
  fields: FieldDef[];
  rows: Record<string, unknown>[];
}
interface TransferTableSpec {
  key: string[];
  fields: FieldDef[];
}
interface TransferRowResult {
  n: number;
  key: string;
  action: string;
  reason?: string;
  error?: string;
  changes: { field: string; before: unknown; after: unknown }[];
}
interface TransferResult {
  problem?: string;
  project: unknown;
  rows: TransferRowResult[];
  counts: { updated: number; added: number; unchanged: number; skipped: number; errors: number };
}

export interface F103WindowProps {
  api: C07Api & {
    prefs: (id: string) => { get: <T>(k: string, fb: T) => T };
    commit: (proj: unknown, label: string) => { ok?: boolean } | undefined;
    toast: (msg: string) => void;
    app: C07Api['app'] & { undo: () => void };
  };
  props?: { source?: string; table?: string };
}

export default function F103Window({ api, props }: F103WindowProps) {
  const t = useCallback((k: string, v?: Record<string, unknown>) => api.t('ws.dt.' + k, v), [api]);
  const project = api.project(), E = api.engine();
  const docs = f70Get(api).docs as unknown as TransferDoc[], books = api.prefs('F48').get<{ code: string; [k: string]: unknown }[]>('books', []); // read at each render: F48 may have added a book while this window stays open
  const sources = [...docs.map(d => ({ id: 'doc:' + d.code, label: t('to_doc') + ' ' + d.code, doc: d, book: null as { code: string } | null })), ...books.map(b => ({ id: 'book:' + b.code, label: t('to_book') + ' ' + b.code, doc: NB.bookToDoc(b) as TransferDoc, book: b }))];
  const [srcId, setSrcId] = useState((props && props.source) || (sources[0] && sources[0].id) || '');
  const src = sources.find(s => s.id === srcId) || sources[0] || null;
  const [table, setTable] = useState((props && props.table) || (src && src.book && (DT.defaultTable(src.book) as string)) || 'resources');
  const [method, setMethod] = useState('complete'), [scope, setScope] = useState('whole');
  const [link, setLink] = useState<{ from: string; to: string }[] | null>(null), [map, setMap] = useState<Record<string, string>>({}), [skip, setSkip] = useState<Set<number>>(() => new Set()), [sel, setSel] = useState<Set<number>>(() => new Set());
  const [done, setDone] = useState<number | null>(null);
  // opened again from F70 / F48 while it is already open: take the new source and table
  const pSrc = props && props.source, pTable = props && props.table;
  useEffect(() => { if (!pSrc) return; setSrcId(pSrc); if (pTable) setTable(pTable); setLink(null); setMap({}); setSkip(new Set()); setSel(new Set()); setDone(null); }, [pSrc, pTable]);
  const T = (DT.TABLES as Record<string, TransferTableSpec>)[table], doc = src && src.doc;
  const has = new Set(doc ? doc.fields.map(f => f.code) : []);
  const defLink = T.key.filter(k => has.has(k)).length === T.key.length ? T.key.map(k => ({ from: k, to: k })) : [{ from: doc && doc.fields[0] ? doc.fields[0].code : '', to: T.key[0] }];
  const links = link || defLink, linked = new Set(links.map(l => l.to));
  const fields = T.fields.filter(f => !linked.has(f.code)).map(f => ({ to: f.code, from: map[f.code] === undefined ? (has.has(f.code) ? f.code : '') : map[f.code] })).filter(x => x.from !== '' || map[x.to] !== undefined);
  const opts = { table, link: links.filter(l => l.from), fields: fields.filter(x => x.from), scope, selected: sel, skip, method: method === 'add' && table !== 'enums' ? 'complete' : method, E };
  const res = useMemo<TransferResult | null>(() => (doc ? (DT.transfer(project, doc, opts) as TransferResult) : null), [project, doc, table, method, scope, link, map, skip, sel]); // eslint-disable-line react-hooks/exhaustive-deps
  const byN = new Map(res ? res.rows.map(r => [r.n, r]) : []);
  const changed = res ? res.counts.updated + res.counts.added : 0;
  const reset = <V,>(fn: (v: V) => void) => (v: V) => { setDone(null); fn(v); };
  const apply = () => { if (!res) return; const r = api.commit(res.project, t('label', { t: t('t_' + table) })); if (r && r.ok) { setDone(changed); api.toast(t('applied', { n: changed })); } };
  const toggle = (i: number) => (scope === 'selected' ? setSel(s => { const n = new Set(s); n.has(i) ? n.delete(i) : n.add(i); return n; }) : setSkip(s => { const n = new Set(s); n.has(i) ? n.delete(i) : n.add(i); return n; }));
  const on = (i: number) => (scope === 'selected' ? sel.has(i) : !skip.has(i));
  const setL = (k: number, patch: Partial<{ from: string; to: string }>) => reset(() => setLink(links.map((l, j) => (j === k ? { ...l, ...patch } : l))))(undefined);
  const sCode = (f: FieldDef) => <option key={f.code} value={f.code}>{f.code}</option>;
  return (
    <div className="c7" data-testid="f103">
      <div className="c7-head"><span className="c7-title">{t('title')}</span><span className="c7-grow" />
        {res && !res.problem ? <Chip kind="info" testid="f103-counts">{t('counts', { u: res.counts.updated, a: res.counts.added, n: res.counts.unchanged, s: res.counts.skipped, e: res.counts.errors })}</Chip> : null}</div>
      <div className="c7-main">
        <div className="c7-note">{t('lead')}</div>
        {!sources.length || !doc ? <Callout kind="warn" testid="f103-nosrc">{t('no_source')}</Callout> : (
          <>
            <div className="c7-row">
              <label className="c7-lab">{t('source')}<select value={src ? src.id : ''} onChange={e => { reset(setSrcId)(e.target.value); setLink(null); setMap({}); setSkip(new Set()); setSel(new Set()); const s = sources.find(x => x.id === e.target.value); const d = s && s.book && (DT.defaultTable(s.book) as string); if (d) setTable(d); }} data-testid="f103-source">{sources.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}</select></label>
              <label className="c7-lab">{t('table')}<select value={table} onChange={e => { reset(setTable)(e.target.value); setLink(null); setMap({}); }} data-testid="f103-table">{Object.keys(DT.TABLES).map(k => <option key={k} value={k}>{t('t_' + k)}</option>)}</select></label>
              <label className="c7-lab">{t('method')}<select value={method} onChange={e => reset(setMethod)(e.target.value)} data-testid="f103-method">{['complete', 'existing', 'create', ...(table === 'enums' ? ['add'] : [])].map(m => <option key={m} value={m}>{t('m_' + m)}</option>)}</select></label>
              <label className="c7-lab">{t('scope')}<select value={scope} onChange={e => reset(setScope)(e.target.value)} data-testid="f103-scope">{['whole', 'filtered', 'selected'].map(s => <option key={s} value={s}>{t('s_' + s)}</option>)}</select></label>
            </div>
            <Sec title={t('link')} testid="f103-link" right={<span className="c7-row"><Btn onClick={() => reset(setLink)(null)} data-testid="f103-link-reset">{t('link_reset')}</Btn>
              <Btn onClick={() => { const next = T.fields.find(f => !linked.has(f.code)); if (next) reset(setLink)([...links, { from: doc.fields[0].code, to: next.code }]); }} disabled={!doc || linked.size >= T.fields.length} data-testid="f103-link-add">{t('link_add')}</Btn></span>}>
              {links.map((l, k) => (
                <div className="c7-row" key={k} data-testid={'f103-link-' + k}>
                  <select value={l.from} onChange={e => setL(k, { from: e.target.value })} aria-label={t('link_from')} data-testid={'f103-link-from-' + k}>{doc.fields.map(sCode)}</select>
                  <span aria-hidden="true">=</span>
                  <select value={l.to} onChange={e => setL(k, { to: e.target.value })} aria-label={t('link_to')} data-testid={'f103-link-to-' + k}>{T.fields.map(sCode)}</select>
                  {links.length > 1 ? <Btn onClick={() => reset(setLink)(links.filter((_, j) => j !== k))} aria-label={t('link_del', { f: l.to })} data-testid={'f103-link-del-' + k}>x</Btn> : null}
                </div>
              ))}
            </Sec>
            <Sec title={t('fields')} testid="f103-fields">
              <div className="c7-row" style={{ flexWrap: 'wrap' }}>
                {T.fields.filter(f => !linked.has(f.code)).map(f => {
                  const from = map[f.code] === undefined ? (has.has(f.code) ? f.code : '') : map[f.code];
                  return (
                    <span className="c7-row" key={f.code}>
                      <input type="checkbox" checked={from !== ''} onChange={e => reset(setMap)({ ...map, [f.code]: e.target.checked ? (has.has(f.code) ? f.code : doc.fields[0].code) : '' })} aria-label={t('field_on', { f: f.code })} data-testid={'f103-on-' + f.code} />
                      <b>{f.code}</b>
                      <select value={from} disabled={from === ''} onChange={e => reset(setMap)({ ...map, [f.code]: e.target.value })} aria-label={t('link_from') + ' ' + f.code} data-testid={'f103-from-' + f.code}>{from === '' ? <option value="" /> : null}{doc.fields.map(sCode)}</select>
                    </span>
                  );
                })}
              </div>
            </Sec>
            {res && res.problem ? <Callout kind="bad" testid="f103-problem">{t('p_' + res.problem)}</Callout> : (
              <Sec title={t('preview')} testid="f103-preview">
                <div className="c7-scroll"><table className="c7-tbl" data-testid="f103-table-rows">
                  <thead><tr><th>{scope === 'selected' ? t('c_pick') : t('c_do')}</th><th className="n">{t('c_row')}</th><th>{t('c_key')}</th><th>{t('c_result')}</th><th>{t('c_changes')}</th></tr></thead>
                  <tbody>{doc.rows.slice(0, 300).map((row, i) => {
                    const r = byN.get(i + 1);
                    return (
                      <tr key={i} data-testid={'f103-row-' + (i + 1)} data-action={r ? r.action : 'none'}>
                        <td><input type="checkbox" checked={on(i)} onChange={() => { setDone(null); toggle(i); }} aria-label={t('c_do') + ' ' + (i + 1)} data-testid={'f103-pick-' + (i + 1)} /></td>
                        <td className="n">{i + 1}</td><td className="c7-mono">{r ? r.key : links.map(l => show(row[l.from])).join(' | ')}</td>
                        <td>{r ? <Chip kind={KIND[r.action]}>{t('a_' + r.action)}</Chip> : '-'}{r && r.reason ? <span className="c7-note"> {r.error || t('r_' + r.reason)}</span> : null}</td>
                        <td>{r ? r.changes.map(c => c.field + ': ' + show(c.before) + ' > ' + show(c.after)).join('; ') : ''}</td>
                      </tr>
                    );
                  })}</tbody></table></div>
              </Sec>
            )}
            <div className="c7-row">
              <Btn kind="primary" onClick={apply} disabled={!res || !!res.problem || !changed} data-testid="f103-apply">{t('apply', { n: changed })}</Btn>
              <Btn onClick={() => { api.app.undo(); setDone(null); }} disabled={done == null} data-testid="f103-undo">{t('undo')}</Btn>
              {done != null ? <span className="c7-note" role="status" data-testid="f103-done">{t('applied', { n: done })}</span> : null}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
