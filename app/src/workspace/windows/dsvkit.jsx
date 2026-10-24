// Shared bits of the DSV book windows F118-F121 (canvas rows 6-7): the book bar (sample or imported book, Import .xlsx / .xlsm, Drop,
// Reset decisions), the decisions on the project (api.ext('F118'), one set for the four windows) and the formatters. Strings ws.xlgdsv.*
// (i18n/ws/xlgdsv.js, in the lazy window table).
import React from 'react';
import { Btn, Chip } from './c04kit.jsx';
import { downloadBytes } from './c08kit.jsx';
import { useBook, Empty } from './F122kit.jsx';
import { DSV_EXT, heldBook, holdBook, dropBook, onBook, writeIntoBook } from '../logic/dsvStore.js';
import { fmtMin } from '../../analysis/xlg/dsvTime.js';
export { Tbl, n1, n0 } from './F122kit.jsx';

export const fm = (m, o) => (m == null ? '—' : fmtMin(m, o));
export const hh = (m) => (m == null ? '—' : (m / 60).toLocaleString('en-GB', { maximumFractionDigits: 1 }));

/** [st, save, held]: the decisions on the project and the book held in this tab; every window re-renders on an import */
export function useDsv(api) {
  const [st, save] = useBook(api, DSV_EXT);
  const [, force] = React.useReducer((x) => x + 1, 0);
  React.useEffect(() => onBook(force), []);
  return [st, save, heldBook()];
}

export function BookBar({ t, api, title, testid, save, held, setMsg }) {
  const ref = React.useRef(null);
  const pick = async (f) => {
    try { holdBook(f.name, new Uint8Array(await f.arrayBuffer())); setMsg({ ok: true, text: t('ws.xlgdsv.imported', { name: f.name }) }); }
    catch (e) { setMsg({ ok: false, text: t('ws.xlgdsv.import_failed', { name: f.name, why: e.message }) }); }
  };
  return (
    <div className="c4-head">
      <span className="c4-title">{title}</span>
      <Chip testid={testid + '-src'} title={t('ws.xlgdsv.src_tip')} kind={held ? 'good' : undefined}>{held ? held.name : t('ws.xlgdsv.sample')}</Chip>
      <span className="c4-grow" />
      <Btn onClick={() => ref.current && ref.current.click()} title={t('ws.xlgdsv.import_tip')} data-help={t('ws.xlgdsv.import_tip')} data-testid={testid + '-import'}>{t('ws.xlgdsv.import')}</Btn>
      <input ref={ref} type="file" accept=".xlsx,.xlsm" style={{ display: 'none' }} aria-label={t('ws.xlgdsv.import')} data-testid={testid + '-import-input'}
        onChange={(e) => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) pick(f); }} />
      {held ? <Btn onClick={() => { dropBook(); setMsg(null); }} title={t('ws.xlgdsv.drop_tip')} data-testid={testid + '-drop'}>{t('ws.xlgdsv.drop')}</Btn> : null}
      <Btn onClick={() => save({ loaded: true }, t('ws.xlgdsv.reset'))} title={t('ws.xlgdsv.reset_tip')} data-help={t('ws.xlgdsv.reset_tip')} data-testid={testid + '-reset'}>{t('ws.xlgdsv.reset')}</Btn>
    </div>
  );
}

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const COUNTS = ['cells', 'formulas', 'rows', 'sheets', 'hidden', 'renamed', 'charts', 'names', 'links', 'validations', 'cf', 'kept'];
/** what a write did, in words: the non-zero counts of the patchXlsx report */
export const writeList = (t, r) => COUNTS.map((k) => [k, Array.isArray(r[k]) ? r[k].length : r[k]]).filter(([, n]) => n)
  .map(([k, n]) => t('ws.xlgdsv.w_' + k, { n })).join('; ') || t('ws.xlgdsv.w_none');
/** XLG-33 / 39 / 44 / 49 / 57 / 58: Write into book. Patches the imported book (or, with `sample` or no book held, the sample book) and
 *  saves the written copy; the original file is never touched. `ops` may be a function so the write list is built on click. */
export function WriteBtn({ t, api, setMsg, ops, sheet, sample, testid, label, tip }) {
  const go = () => {
    try {
      const w = writeIntoBook(typeof ops === 'function' ? ops() : ops, { sheet }, sample ? null : heldBook());
      downloadBytes(api, w.name, w.bytes, XLSX);
      setMsg({ ok: true, text: t('ws.xlgdsv.written', { name: w.name, list: writeList(t, w.report) }) });
    } catch (e) { setMsg({ ok: false, text: t('ws.xlgdsv.write_failed', { why: e.message }) }); }
  };
  const help = tip || t('ws.xlgdsv.write_tip');
  return <Btn kind="primary" onClick={go} title={help} data-help={help} data-testid={testid}>{label || t('ws.xlgdsv.write')}</Btn>;
}

/** the empty state: Load sample book (keeps the decisions on the project) */
export const DsvEmpty = ({ t, save, testid }) => (
  <div className="c4" data-testid={testid}><div className="c4-body"><Empty t={t} what={t('ws.xlgdsv.book')} testid={testid} onLoad={() => save({ loaded: true }, t('ws.fieldbook.load'))} /></div></div>
);

export const Msg = ({ msg, testid }) => (msg ? <div className={'c4-note' + (msg.ok ? '' : ' c4-bad')} role={msg.ok ? 'status' : 'alert'} data-testid={testid}>{msg.text}</div> : null);
/** a section fed by the sample while a book is held says so */
export const SrcNote = ({ t, src, held, testid }) => (held && src === 'sample' ? <div className="c4-note" data-testid={testid}>{t('ws.xlgdsv.from_sample')}</div> : null);
