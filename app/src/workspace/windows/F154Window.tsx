import RawDelivery from '../../views/whatif/Delivery.tsx';
import { fromEntries } from '../../views/whatif/deliverySources.ts';
// F154 Scenario book export (XLG-234, board 14, a dialog in the add-in): the workbook with one sheet per scenario that the chat exports
// (logic/chatWire.js chatBook: with a linked vessel workbook each scenario is a Gantt copy in its format plus its own milestone sheet, the table
// sheets after them). Shows the sheet structure in tab order, per scenario its finish against the open schedule and the milestone formulas
// computed, the file size, and Download. The open workbook is never changed. Without scenarios it says how to make one.
import React, { useEffect, useState } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { listWorkbookSheets } from '../../io/xlsxGantt.js';
import { finishDayOf } from '../../util/finishDay.js';
import { useAppRev, Sec as RawSec, Btn as RawBtn, downloadBytes, signed } from './c08kit.tsx';
import { addStrings } from '../../i18n/index.js';
import strings from '../../i18n/ws/xlgvessel.json' with { type: 'json' };
addStrings(strings);

const Delivery = RawDelivery as unknown as (props: { test: string; count: number; make: () => unknown }) => ReactElement | null;
const Sec = RawSec as unknown as (props: Record<string, unknown>) => ReactElement | null;
const Btn = RawBtn as unknown as (props: Record<string, unknown>) => ReactElement | null;

interface BookSheet {
  name: string;
  hidden?: boolean;
}

interface BookEntry {
  id?: string;
  name: string;
  res: { makespan: number };
}

interface BookReportScenario {
  ntp: Array<{ computed?: unknown[] }>;
}

type BookState =
  | { error: string }
  | {
      error?: undefined;
      out: { buf: ArrayBuffer | Uint8Array; template?: boolean };
      entries: BookEntry[];
      sheets: BookSheet[];
      report: { scenarios?: BookReportScenario[] };
      plan?: string;
    };

export interface F154WindowProps {
  api: {
    t: (key: string, vars?: Record<string, unknown>) => string;
    open: (id: string, props?: Record<string, unknown>) => void;
    app: {
      fmtDate?: (d: number) => string;
      exportBase?: () => string;
      [key: string]: unknown;
    };
  };
}

export default function F154Window({ api }: F154WindowProps) {
  const t = api.t;
  const app = api.app;
  const rev = useAppRev(api);
  const [book, setBook] = useState<BookState | null>(null);
  useEffect(() => {
    let live = true;
    setBook(null);
    const report: { scenarios?: BookReportScenario[] } = {};
    import('../logic/chatWire.js').then((m) => m.chatBook(app, report)).then((raw: unknown) => {
      if (!live) return;
      const b = raw as { error?: string; out?: { buf: ArrayBuffer | Uint8Array; template?: boolean }; entries?: BookEntry[]; plan?: string };
      if (b.error || !b.out || !b.entries) { setBook({ error: t(b.error || 'ws.xlgvessel.book_none') }); return; }
      setBook({ out: b.out, entries: b.entries, plan: b.plan, report, sheets: listWorkbookSheets(b.out.buf) as BookSheet[] });
    }).catch((e: unknown) => { if (live) setBook({ error: (e instanceof Error ? e.message : String(e)) }); });
    return () => { live = false; };
  }, [rev]); // eslint-disable-line react-hooks/exhaustive-deps
  const wrap = (body: ReactNode) => <div className="c4" data-testid="f154" data-help="F154"><div className="c4-head"><span className="c4-title">{t('ws.xlgvessel.book_title')}</span></div><div className="c4-body">{body}</div></div>;
  if (!book) return wrap(<div className="c4-note" role="status" data-testid="f154-busy">{t('ws.xlgvessel.book_busy')}</div>);
  if ('error' in book && book.error) return wrap(<>
    <div className="c4-note" role="status" data-testid="f154-none">{book.error}</div>
    <div className="c4-row"><Btn onClick={() => api.open('F152', { cmd: 'chat' })} data-testid="f154-chat">{t('ws.xlgvessel.new_chat')}</Btn><Btn onClick={() => api.open('F155', { cmd: 'weather' })} data-testid="f154-weather">{t('ws.xlgvessel.wx_title')}</Btn></div></>);
  if (!('out' in book)) return null;
  const { out, entries, sheets, report, plan } = book;
  const base = entries[0].res.makespan;
  const sc = report.scenarios || [];
  const dt = (f: number) => (app.fmtDate ? app.fmtDate(finishDayOf(f)) : 'd' + f);
  const ext = out.template ? 'xlsm' : 'xlsx';
  const name = (app.exportBase ? app.exportBase() : 'schedule') + '-scenarios.' + ext;
  const ntpOf = (i: number) => { const s = sc[i - 1]; return s ? s.ntp.reduce((n, x) => n + (x.computed || []).length, 0) : null; };
  return wrap(<>
    <p className="c4-note">{t('ws.xlgvessel.book_lead', { plan })}</p>
    <Sec title={t('ws.xlgvessel.sheets')} testid="f154-sheets">
      <ol style={{ margin: 0, paddingLeft: 20 }}>{sheets.map((s) => <li key={s.name} data-testid="f154-sheet">{s.name}{s.hidden ? ' (' + t('ws.xlgvessel.hidden') + ')' : ''}</li>)}</ol>
    </Sec>
    <Sec title={t('ws.xlgvessel.per_scenario')} testid="f154-scenarios">
      <div style={{ overflowX: 'auto' }}>
        <table className="c4-tbl"><thead><tr><th>{t('ws.xlgvessel.scenario')}</th><th>{t('ws.xlgvessel.finish')}</th><th>{t('ws.xlgvessel.vs_open')}</th>{out.template ? <th>{t('ws.xlgvessel.ntp_computed')}</th> : null}</tr></thead>
          <tbody>{entries.map((e, i) => <tr key={e.id || i} data-testid="f154-row"><td>{e.name}</td><td>{dt(e.res.makespan)}</td><td>{i ? signed(e.res.makespan - base) + ' d' : '-'}</td>{out.template ? <td>{i ? ntpOf(i) : '-'}</td> : null}</tr>)}</tbody></table>
      </div>
    </Sec>
    <div className="c4-note" data-testid="f154-file">{t('ws.xlgvessel.book_file', { name, n: sheets.length, kb: Math.round(out.buf.byteLength / 1024) })}</div>
    <div className="c4-note">{t('ws.xlgvessel.book_rule')}</div>
    <div className="c4-row" style={{ flexWrap: 'wrap' }}>
      <Btn onClick={() => api.open('F153', { cmd: 'compare' })} data-testid="f154-compare">{t('ws.xlgvessel.compare_title')}</Btn>
      <span className="c4-grow" />
      <Delivery test="f154-present" count={entries.length - 1} make={() => fromEntries(app, entries)} />
      <Btn kind="primary" onClick={() => downloadBytes(api, name, out.buf, out.template ? 'application/vnd.ms-excel.sheet.macroEnabled.12' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')} data-testid="f154-download">{t('ws.xlgvessel.download', { name })}</Btn>
    </div>
  </>);
}
