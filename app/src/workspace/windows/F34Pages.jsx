// F34 Actual period pages (Spider help 409-412): Notes, References, Materials, Cost components, Material sets of one archived period, or of several picked periods
// with Add new / Replace all. Stored on the period; no calculation reads them (the panel says so). Rules: logic/perfInput.js editPages.
import React from 'react';
import * as P from '../logic/perfInput.js';
import { Btn, Chip } from './c08kit.jsx';

const COLS = { refs: [['target', 'text'], ['note', 'text']], mats: [['code', 'text'], ['qty', 'num'], ['cost', 'num']], costs: [['code', 'text'], ['amount', 'num']], sets: [['code', 'text'], ['qty', 'num']] };
const PAGES = ['notes', 'refs', 'mats', 'costs', 'sets'];

export default function F34Pages({ t, archive, ids, onApply }) {
  const [page, setPage] = React.useState('notes'), [mode, setMode] = React.useState('replace'), [rows, setRows] = React.useState([]), [note, setNote] = React.useState(''), [err, setErr] = React.useState(null);
  const first = archive.find(x => x.id === ids[0]);
  React.useEffect(() => { setErr(null); setRows(page === 'notes' ? [] : ((first && first[page]) || []).map(r => ({ ...r }))); setNote((first && first.notes) || ''); }, [page, ids.join('|')]);
  const cols = COLS[page] || [], set = (i, k, v) => setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const apply = () => {
    const r = P.editPages(archive, ids, page === 'notes' ? { notes: note } : { [page]: rows }, mode);
    if (r.error) { setErr(t('ws.perf.pg_err_' + r.error)); return; }
    setErr(null); onApply(r.archive, t('ws.perf.pg_' + page));
  };
  return (
    <div style={{ marginTop: 8 }} data-testid="f34-pages">
      <div className="c4-row" style={{ gap: 8, flexWrap: 'wrap' }}><b>{t('ws.perf.pg_title')}</b>
        <span role="tablist" className="c4-row" style={{ gap: 4 }}>{PAGES.map(p => <Btn key={p} kind={p === page ? 'primary' : undefined} onClick={() => setPage(p)} data-testid={'f34-pg-' + p}>{t('ws.perf.pg_' + p)}</Btn>)}</span>
        <Chip kind="na" testid="f34-pg-notused">{t('ws.perf.pg_notused')}</Chip></div>
      {page === 'notes'
        ? <textarea rows={3} style={{ width: '100%', marginTop: 6 }} value={note} aria-label={t('ws.perf.pg_notes')} onChange={e => setNote(e.target.value)} data-testid="f34-pg-note" />
        : <table className="c4-tbl" style={{ marginTop: 6 }} data-testid={'f34-pg-table-' + page}><thead><tr>{cols.map(([k]) => <th key={k}>{t('ws.perf.pgc_' + k)}</th>)}<th /></tr></thead>
          <tbody>{rows.map((r, i) => <tr key={i}>{cols.map(([k, ty]) => <td key={k}><input value={r[k] == null ? '' : r[k]} inputMode={ty === 'num' ? 'decimal' : undefined} aria-label={t('ws.perf.pgc_' + k)} onChange={e => set(i, k, e.target.value)} data-testid={'f34-pg-' + page + '-' + i + '-' + k} /></td>)}
            <td><Btn onClick={() => setRows(rows.filter((_, j) => j !== i))} data-testid={'f34-pg-del-' + i}>{t('ws.perf.pg_del')}</Btn></td></tr>)}</tbody></table>}
      <div className="c4-row" style={{ gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
        {page === 'notes' ? null : <Btn onClick={() => setRows([...rows, Object.fromEntries(cols.map(([k, ty]) => [k, ty === 'num' ? 0 : '']))])} data-testid="f34-pg-add">{t('ws.perf.pg_add_row')}</Btn>}
        <label><input type="radio" name="f34-pg-mode" checked={mode === 'add'} onChange={() => setMode('add')} data-testid="f34-pg-mode-add" /> {t('ws.perf.pg_mode_add')}</label>
        <label><input type="radio" name="f34-pg-mode" checked={mode === 'replace'} onChange={() => setMode('replace')} data-testid="f34-pg-mode-replace" /> {t('ws.perf.pg_mode_replace')}</label>
        <Btn kind="primary" onClick={apply} data-testid="f34-pg-apply">{t('ws.perf.pg_apply', { n: ids.length })}</Btn>
        {err ? <span className="c4-note" role="alert" data-testid="f34-pg-err">{err}</span> : null}</div>
    </div>
  );
}
