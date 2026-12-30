// Shared bits of the Sync and Workbook panes (F114, F145-F151, XLG-233): the linked vessel workbook and the bytes Solvarium writes now, the
// empty states (no linked book, a CSV import, an unsolved schedule), the view tabs that props.cmd picks, and the one save (F114 Save, F146 Save).
import React, { useMemo, useState } from 'react';
import type { Dispatch, ReactElement, SetStateAction } from 'react';
import { useAppRev, Btn, downloadBytes } from './c08kit.tsx';
import { linkedBook, writeBook, bookFacts, writebackOf, shownValue, signed } from '../logic/xlgBook.ts';
import { addStrings } from '../../i18n/index.js';
import xlgbook from '../../i18n/ws/xlgbook.json' with { type: 'json' };
addStrings(xlgbook);

const XLSM = 'application/vnd.ms-excel.sheet.macroEnabled.12';

export interface LinkedBookRecord {
  meta?: unknown;
  raw?: Uint8Array | null;
  c?: { name?: string };
}

export interface WrittenBookResult {
  name: string;
  bytes: Uint8Array;
  warnings: string[];
  report?: { ntp?: Array<{ recomputed: number }> };
  error?: undefined;
}

export type WrittenBook = WrittenBookResult | { error: string; name?: undefined; bytes?: undefined; warnings?: undefined; report?: undefined };

export interface XlgApi {
  t: (key: string, params?: Record<string, unknown>) => string;
  app: {
    exportRes?: () => unknown;
    exportBase?: () => string;
  };
  project: () => unknown;
  cpm: () => { ok?: boolean } | null | undefined;
  open: (id: string, props?: Record<string, unknown>) => void;
}

export interface LinkedState {
  t: XlgApi['t'];
  app: XlgApi['app'];
  rev: unknown;
  project: unknown;
  cpm: ReturnType<XlgApi['cpm']>;
  book: LinkedBookRecord | null;
  solved: boolean;
  written: WrittenBook | null;
}

export type LinkedLike = {
  t: XlgApi['t'];
  book?: LinkedBookRecord | null;
  solved?: boolean;
  written?: (Partial<Omit<WrittenBookResult, 'error'>> & { error?: string }) | null;
};

export interface BookFactsResult {
  was: unknown;
  now: unknown;
  diff: unknown;
  error?: undefined;
}

export type BookFactsState = BookFactsResult | { error: string } | null;

/** { t, app, project, cpm, book, solved, written } — written = writeBook of the schedule on screen ({ error } when it cannot be written) */
export function useLinked(api: XlgApi | unknown): LinkedState {
  const a = api as XlgApi;
  const rev = useAppRev(a);
  const app = a.app;
  const project = a.project();
  const cpm = a.cpm();
  const book = linkedBook(app) as LinkedBookRecord | null;
  const solved = !!(cpm && cpm.ok);
  const written = useMemo<WrittenBook | null>(() => {
    if (!book || !solved) return null;
    try {
      return writeBook({ project, res: app.exportRes ? app.exportRes() : cpm, meta: book.meta, raw: book.raw, base: app.exportBase ? app.exportBase() : 'schedule' }) as WrittenBookResult;
    } catch (e: unknown) {
      return { error: e instanceof Error ? e.message : String(e) };
    }
  }, [rev, !!book, solved]); // eslint-disable-line react-hooks/exhaustive-deps
  return { t: a.t, app, rev, project, cpm, book, solved, written };
}

/** the linked book and the written one read as facts (bookFacts) and their write-back diff, or null / { error } */
export function useFacts(L: LinkedLike): BookFactsState {
  return useMemo<BookFactsState>(() => {
    if (!L.book || !L.book.raw || !L.written || L.written.error || !L.written.bytes) return null;
    try {
      return { was: bookFacts(L.book.raw), now: bookFacts(L.written.bytes), diff: writebackOf(L.book.raw, L.written.bytes) };
    } catch (e: unknown) {
      return { error: e instanceof Error ? e.message : String(e) };
    }
  }, [L.written]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** the F114 / F146 save: downloads the written copy, returns the status line */
export function saveLinked(api: XlgApi | unknown, L: LinkedLike): string {
  const w = L.written;
  if (!w || w.error || !w.name || !w.bytes) return L.t('ws.xlgsync.err_save', { error: w ? w.error : '' });
  downloadBytes(api, w.name, w.bytes, XLSM);
  const warnings = w.warnings || [];
  return L.t('ws.xlgsync.saved', { name: w.name }) + (warnings.length ? ' ' + warnings.join('; ') : '');
}

/** the empty / error state of a pane, or null when the pane can draw. raw: the pane reads the original package (not a CSV import); F: useFacts */
export function gate(api: XlgApi | unknown, L: LinkedLike, id: string, raw = true, F: BookFactsState = null): ReactElement | null {
  const a = api as XlgApi;
  const t = L.t;
  const box = (role: string, text: string, link?: boolean) => (
    <div className="c4" data-testid={id.toLowerCase()} data-help={id} style={{ padding: 16, display: 'grid', gap: 8, alignContent: 'start' }}>
      <span role={role} data-testid={id.toLowerCase() + '-empty'}>{text}</span>
      {link ? <div><Btn kind="primary" onClick={() => a.open('F147', { cmd: 'link' })} data-testid={id.toLowerCase() + '-tolink'}>{t('ws.xlgbook.to_link')}</Btn></div> : null}
    </div>
  );
  if (!L.book) return box('status', t('ws.xlgbook.no_book'), id !== 'F147');
  if (raw && !L.book.raw) return box('status', t('ws.xlgbook.no_raw'), true);
  if (!L.solved) return box('alert', t('ws.xlgsync.unsolved'));
  if (L.written && L.written.error) return box('alert', t('ws.xlgsync.err_save', { error: L.written.error }));
  if (F && 'error' in F && F.error) return box('alert', t('ws.xlgsync.err_save', { error: F.error }));
  return null;
}

/** the views of a pane as tabs; props.cmd picks the first one shown */
export function useView<T extends string>(props: { cmd?: string } | undefined, views: readonly T[]): [T, Dispatch<SetStateAction<T>>] {
  const init = props && props.cmd && views.includes(props.cmd as T) ? (props.cmd as T) : views[0];
  const [view, setView] = useState<T>(init);
  return [view, setView];
}

export interface XlgTabsProps<T extends string = string> {
  t: XlgApi['t'];
  views: readonly T[];
  view: T;
  setView: (v: T) => void;
  testid: string;
}
export function Tabs<T extends string = string>({ t, views, view, setView, testid }: XlgTabsProps<T>) {
  return (
    <div className="c4-tabs" role="tablist">
      {views.map((v) => <button key={v} type="button" role="tab" className="c4-tab" aria-selected={view === v} onClick={() => setView(v)} data-testid={testid + '-tab-' + v}>{t('ws.xlgbook.view_' + v)}</button>)}
    </div>
  );
}

/** a cell value as shown (logic/xlgBook.js shownValue): kind = the cell's number format (bookFacts fmt, stepKind), none = General */
export const val = shownValue;

export interface RippleModeProps {
  t: XlgApi['t'];
  alone: boolean;
  setAlone: (alone: boolean) => void;
  testid: string;
}
/** the F114 / F145 ripple mode: the vessel row (default) or the bar alone (xlgSync.pushBar alone) */
export function RippleMode({ t, alone, setAlone, testid }: RippleModeProps) {
  return (
    <div role="radiogroup" aria-label={t('ws.xlgbook.mode')} style={{ display: 'inline-flex', border: '1px solid var(--line-2)', borderRadius: 6, overflow: 'hidden' }}>
      {[false, true].map((a) => <button key={String(a)} type="button" role="radio" aria-checked={alone === a} onClick={() => setAlone(a)} data-testid={testid + (a ? '-bar' : '-row')}
        style={{ border: 0, padding: '2px 8px', font: 'inherit', fontSize: 11, cursor: 'pointer', background: alone === a ? '#3F76A6' : '#FFF', color: alone === a ? '#FFF' : '#171717' }}>{t(a ? 'ws.xlgbook.mode_bar' : 'ws.xlgbook.mode_row')}</button>)}
    </div>
  );
}
export { signed };
