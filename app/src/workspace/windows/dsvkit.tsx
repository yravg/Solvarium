// Shared bits of the DSV book windows F118-F121 (canvas rows 6-7): the book bar (sample or imported book, Import .xlsx / .xlsm, Drop,
// Reset decisions), the decisions on the project (api.ext('F118'), one set for the four windows) and the formatters. Strings ws.xlgdsv.*
// (i18n/ws/xlgdsv.js, in the lazy window table).
import React, { useEffect, useReducer, useRef } from 'react';
import type { ChangeEvent, ReactElement } from 'react';
import { Btn as RawBtn, Chip as RawChip } from './c04kit.tsx';
import { downloadBytes } from './c08kit.tsx';
import { useBook, Empty } from './F122kit.tsx';
import type { BookApi } from './F122kit.tsx';
import { DSV_EXT, heldBook, holdBook, dropBook, onBook, writeIntoBook } from '../logic/dsvStore.js';
import { fmtMin } from '../../analysis/xlg/dsvTime.ts';
export { Tbl, n1, n0 } from './F122kit.tsx';

const Btn = RawBtn as unknown as (props: Record<string, unknown>) => ReactElement | null;
const Chip = RawChip as unknown as (props: Record<string, unknown>) => ReactElement | null;

export interface DsvMsg {
  ok: boolean;
  text: string;
}

export interface HeldDsvBook {
  name: string;
  [key: string]: unknown;
}

export const fm = (m: number | null | undefined, o?: { year?: boolean; time?: boolean }): string => (m == null ? '—' : fmtMin(m, o));
export const hh = (m: number | null | undefined): string => (m == null ? '—' : (m / 60).toLocaleString('en-GB', { maximumFractionDigits: 1 }));

/** [st, save, held]: the decisions on the project and the book held in this tab; every window re-renders on an import */
export function useDsv(api: BookApi): [Record<string, unknown> | null, (next: Record<string, unknown>, label?: string) => unknown, HeldDsvBook | null] {
  const [st, save] = useBook(api, DSV_EXT);
  const [, force] = useReducer((x: number) => x + 1, 0);
  useEffect(() => onBook(force), []);
  return [st, save, heldBook() as HeldDsvBook | null];
}

export interface BookBarProps {
  t: (key: string, vars?: Record<string, unknown>) => string;
  api?: unknown;
  title: string;
  testid: string;
  save: (next: unknown, label?: string) => unknown;
  held: HeldDsvBook | null;
  setMsg: (msg: DsvMsg | null) => void;
}

export function BookBar({ t, title, testid, save, held, setMsg }: BookBarProps) {
  const ref = useRef<HTMLInputElement | null>(null);
  const pick = async (f: File) => {
    try { holdBook(f.name, new Uint8Array(await f.arrayBuffer())); setMsg({ ok: true, text: t('ws.xlgdsv.imported', { name: f.name }) }); }
    catch (e) { setMsg({ ok: false, text: t('ws.xlgdsv.import_failed', { name: f.name, why: e instanceof Error ? e.message : String(e) }) }); }
  };
  return (
    <div className="c4-head">
      <span className="c4-title">{title}</span>
      <Chip testid={testid + '-src'} title={t('ws.xlgdsv.src_tip')} kind={held ? 'good' : undefined}>{held ? held.name : t('ws.xlgdsv.sample')}</Chip>
      <span className="c4-grow" />
      <Btn onClick={() => ref.current && ref.current.click()} title={t('ws.xlgdsv.import_tip')} data-help={t('ws.xlgdsv.import_tip')} data-testid={testid + '-import'}>{t('ws.xlgdsv.import')}</Btn>
      <input ref={ref} type="file" accept=".xlsx,.xlsm" style={{ display: 'none' }} aria-label={t('ws.xlgdsv.import')} data-testid={testid + '-import-input'}
        onChange={(e: ChangeEvent<HTMLInputElement>) => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) pick(f); }} />
      {held ? <Btn onClick={() => { dropBook(); setMsg(null); }} title={t('ws.xlgdsv.drop_tip')} data-testid={testid + '-drop'}>{t('ws.xlgdsv.drop')}</Btn> : null}
      <Btn onClick={() => save({ loaded: true }, t('ws.xlgdsv.reset'))} title={t('ws.xlgdsv.reset_tip')} data-help={t('ws.xlgdsv.reset_tip')} data-testid={testid + '-reset'}>{t('ws.xlgdsv.reset')}</Btn>
    </div>
  );
}

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const COUNTS = ['cells', 'formulas', 'rows', 'sheets', 'hidden', 'renamed', 'charts', 'names', 'links', 'validations', 'cf', 'kept'];
/** what a write did, in words: the non-zero counts of the patchXlsx report */
export const writeList = (t: (key: string, vars?: Record<string, unknown>) => string, r: Record<string, unknown>): string => COUNTS.map((k): [string, number] => [k, Array.isArray(r[k]) ? (r[k] as unknown[]).length : Number(r[k] || 0)]).filter(([, n]) => n)
  .map(([k, n]) => t('ws.xlgdsv.w_' + k, { n })).join('; ') || t('ws.xlgdsv.w_none');

export interface WriteBtnProps {
  t: (key: string, vars?: Record<string, unknown>) => string;
  api: unknown;
  setMsg: (msg: DsvMsg | null) => void;
  ops: unknown;
  sheet?: string;
  sample?: boolean;
  testid?: string;
  label?: string;
  tip?: string;
}

/** XLG-33 / 39 / 44 / 49 / 57 / 58: Write into book. Patches the imported book (or, with `sample` or no book held, the sample book) and
 *  saves the written copy; the original file is never touched. `ops` may be a function so the write list is built on click. */
export function WriteBtn({ t, api, setMsg, ops, sheet, sample, testid, label, tip }: WriteBtnProps) {
  const go = () => {
    try {
      const w = writeIntoBook(typeof ops === 'function' ? (ops as () => unknown)() : ops, { sheet }, sample ? null : heldBook()) as { name: string; bytes: Uint8Array; report: Record<string, unknown> };
      downloadBytes(api, w.name, w.bytes, XLSX);
      setMsg({ ok: true, text: t('ws.xlgdsv.written', { name: w.name, list: writeList(t, w.report) }) });
    } catch (e) { setMsg({ ok: false, text: t('ws.xlgdsv.write_failed', { why: e instanceof Error ? e.message : String(e) }) }); }
  };
  const help = tip || t('ws.xlgdsv.write_tip');
  return <Btn kind="primary" onClick={go} title={help} data-help={help} data-testid={testid}>{label || t('ws.xlgdsv.write')}</Btn>;
}

export interface DsvEmptyProps {
  t: (key: string, vars?: Record<string, unknown>) => string;
  save: (next: unknown, label?: string) => unknown;
  testid: string;
}

/** the empty state: Load sample book (keeps the decisions on the project) */
export const DsvEmpty = ({ t, save, testid }: DsvEmptyProps) => (
  <div className="c4" data-testid={testid}><div className="c4-body"><Empty t={t} what={t('ws.xlgdsv.book')} testid={testid} onLoad={() => save({ loaded: true }, t('ws.fieldbook.load'))} /></div></div>
);

export const Msg = ({ msg, testid }: { msg: DsvMsg | null | undefined; testid?: string }) => (msg ? <div className={'c4-note' + (msg.ok ? '' : ' c4-bad')} role={msg.ok ? 'status' : 'alert'} data-testid={testid}>{msg.text}</div> : null);
/** a section fed by the sample while a book is held says so */
export const SrcNote = ({ t, src, held, testid }: { t: (key: string, vars?: Record<string, unknown>) => string; src?: string; held?: unknown; testid?: string }) => (held && src === 'sample' ? <div className="c4-note" data-testid={testid}>{t('ws.xlgdsv.from_sample')}</div> : null);
