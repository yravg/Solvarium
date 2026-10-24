// Shared bits of the Sync and Workbook panes (F114, F145-F151, XLG-233): the linked vessel workbook and the bytes Solvarium writes now, the
// empty states (no linked book, a CSV import, an unsolved schedule), the view tabs that props.cmd picks, and the one save (F114 Save, F146 Save).
import React from 'react';
import { useAppRev, Btn, downloadBytes } from './c08kit.jsx';
import { linkedBook, writeBook, bookFacts, writebackOf } from '../logic/xlgBook.js';
import { serialToIso } from '../../io/xlsxGantt.js';
import { addStrings } from '../../i18n/index.js';
import xlgbook from '../../i18n/ws/xlgbook.js';
addStrings(xlgbook);

const XLSM = 'application/vnd.ms-excel.sheet.macroEnabled.12';

/** { t, app, project, cpm, book, solved, written } — written = writeBook of the schedule on screen ({ error } when it cannot be written) */
export function useLinked(api) {
  const rev = useAppRev(api), app = api.app, project = api.project(), cpm = api.cpm();
  const book = linkedBook(app), solved = !!(cpm && cpm.ok);
  const written = React.useMemo(() => {
    if (!book || !solved) return null;
    try { return writeBook({ project, res: app.exportRes ? app.exportRes() : cpm, meta: book.meta, raw: book.raw, base: app.exportBase ? app.exportBase() : 'schedule' }); } catch (e) { return { error: e.message || String(e) }; }
  }, [rev, !!book, solved]); // eslint-disable-line react-hooks/exhaustive-deps
  return { t: api.t, app, rev, project, cpm, book, solved, written };
}

/** the linked book and the written one read as facts (bookFacts) and their write-back diff, or null / { error } */
export function useFacts(L) {
  return React.useMemo(() => {
    if (!L.book || !L.book.raw || !L.written || L.written.error) return null;
    try { return { was: bookFacts(L.book.raw), now: bookFacts(L.written.bytes), diff: writebackOf(L.book.raw, L.written.bytes) }; } catch (e) { return { error: e.message || String(e) }; }
  }, [L.written]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** the F114 / F146 save: downloads the written copy, returns the status line */
export function saveLinked(api, L) {
  const w = L.written;
  if (!w || w.error) return L.t('ws.xlgsync.err_save', { error: w ? w.error : '' });
  downloadBytes(api, w.name, w.bytes, XLSM);
  return L.t('ws.xlgsync.saved', { name: w.name }) + (w.warnings.length ? ' ' + w.warnings.join('; ') : '');
}

/** the empty / error state of a pane, or null when the pane can draw. raw: the pane reads the original package (not a CSV import); F: useFacts */
export function gate(api, L, id, raw = true, F = null) {
  const t = L.t, box = (role, text, link) => (
    <div className="c4" data-testid={id.toLowerCase()} data-help={id} style={{ padding: 16, display: 'grid', gap: 8, alignContent: 'start' }}>
      <span role={role} data-testid={id.toLowerCase() + '-empty'}>{text}</span>
      {link ? <div><Btn kind="primary" onClick={() => api.open('F147', { cmd: 'link' })} data-testid={id.toLowerCase() + '-tolink'}>{t('ws.xlgbook.to_link')}</Btn></div> : null}
    </div>
  );
  if (!L.book) return box('status', t('ws.xlgbook.no_book'), id !== 'F147');
  if (raw && !L.book.raw) return box('status', t('ws.xlgbook.no_raw'), true);
  if (!L.solved) return box('alert', t('ws.xlgsync.unsolved'));
  if (L.written && L.written.error) return box('alert', t('ws.xlgsync.err_save', { error: L.written.error }));
  if (F && F.error) return box('alert', t('ws.xlgsync.err_save', { error: F.error }));
  return null;
}

/** the views of a pane as tabs; props.cmd picks the first one shown */
export function useView(props, views) {
  const [view, setView] = React.useState(views.includes(props && props.cmd) ? props.cmd : views[0]);
  return [view, setView];
}
export function Tabs({ t, views, view, setView, testid }) {
  return (
    <div className="c4-tabs" role="tablist">
      {views.map(v => <button key={v} type="button" role="tab" className="c4-tab" aria-selected={view === v} onClick={() => setView(v)} data-testid={testid + '-tab-' + v}>{t('ws.xlgbook.view_' + v)}</button>)}
    </div>
  );
}

/** a cell value as shown: a date serial as yyyy-mm-dd, an error as its code */
// shortcut: a whole number in 30000..80000 reads as a date serial (1982-2119), not the cell's number format; read the style (xlgView dateStyles) if a count that big shows as a date
export const val = (v) => (v == null ? '' : typeof v === 'object' ? v.err : typeof v === 'number' && Number.isInteger(v) && v > 30000 && v < 80000 ? serialToIso(v) : String(v));
export const signed = (n) => (n > 0 ? '+' + n : String(n));
