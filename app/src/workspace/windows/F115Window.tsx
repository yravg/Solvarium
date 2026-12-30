// F115 Workbook viewer (XLG-5, design board 2): the imported vessel workbook as Solvarium writes it now (Gantt sheet rewritten, names followed,
// milestone sheets computed: the bytes Save workbook in F114 downloads), read-only: sheet tabs, name box and formula bar ("computed by Solvarium"
// on the cells it worked out), cells changed against the original file shaded, negative numbers red. Dates change through the Gantt, not here.
// XLG-7: "Scenario book" shows the book the chat exports (logic/chatWire.js chatBook): one Gantt sheet and one milestone sheet per scenario.
import React, { useEffect, useMemo, useState } from 'react';
import { useAppRev } from './c08kit.tsx';
import { readBook, changedCells, cellText } from '../logic/xlgView.ts';
import { chatBook } from '../logic/chatWire.ts';
import { projectToGanttWorkbook, colToIdx, idxToCol } from '../../io/xlsxGantt.js';
import { addStrings } from '../../i18n/index.js';
import xlgsync from '../../i18n/ws/xlgsync.json' with { type: 'json' };
import gridcraft from '../../i18n/ws/gridcraft.json' with { type: 'json' };
addStrings(xlgsync); addStrings(gridcraft);

// ponytail: plain DOM grid capped at 300 rows x 120 columns (the day columns of a long campaign run past it); virtualise if planners need the whole sheet here
const MAX_R = 300, MAX_C = 120;
const CHANGED = '#FCE8C8', COMPUTED = '#E3EEE6';

interface SheetCell {
  ref: string;
  f?: string;
  v?: unknown;
}

interface SheetData {
  name: string;
  hidden?: boolean;
  cells: SheetCell[];
}

interface BookView {
  bytes?: Uint8Array;
  now?: SheetData[];
  changed?: Map<string, Set<string>>;
  computed?: Map<string, Set<string>>;
  error?: string;
}

export interface F115WindowProps {
  api: {
    t: (k: string, v?: Record<string, unknown>) => string;
    project: () => { key?: string; [k: string]: unknown } | null;
    cpm: () => { ok?: boolean; [k: string]: unknown } | null;
    open: (id: string, props?: Record<string, unknown>) => void;
    app: {
      _custom?: { kind?: string; raw?: Uint8Array; name?: string; meta: { day0: string; [k: string]: unknown } } | null;
      exportRes?: () => unknown;
    };
  };
}

export default function F115Window({ api }: F115WindowProps) {
  const t = api.t, app = api.app, rev = useAppRev(api);
  const [sheet, setSheet] = useState(0), [sel, setSel] = useState('A1'), [diff, setDiff] = useState(true), [src, setSrc] = useState('now'), [book, setBook] = useState<BookView | null>(null);
  const project = api.project(), cpm = api.cpm();
  const c = app._custom && project && project.key === 'custom' && app._custom.kind === 'XLSX' && app._custom.raw ? app._custom : null;
  const data = useMemo<BookView | null>(() => {
    if (!c || !cpm || !cpm.ok) return null;
    try {
      const report: { ntp?: { sheet: string; computed?: string[] }[] } = {};
      const bytes = projectToGanttWorkbook(project, app.exportRes ? app.exportRes() : cpm, { day0: c.meta.day0, meta: c.meta, template: c.raw, report, strictTemplate: true }) as unknown as Uint8Array;
      const now = readBook(bytes) as SheetData[], was = readBook(c.raw) as SheetData[];
      return { bytes, now, changed: changedCells(was, now) as Map<string, Set<string>>, computed: new Map((report.ntp || []).map(n => [n.sheet, new Set(n.computed || [])])) };
    } catch (e) { return { error: (e instanceof Error && e.message) || String(e) }; }
  }, [rev, !!c]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (src !== 'book' || !c) return undefined;
    let live = true; setBook(null);
    const report: { scenarios?: { sheet: string; from: string; ntp: { sheet: string; from: string; computed?: string[] }[] }[] } = {};
    (chatBook(app, report) as unknown as Promise<{ error?: string; out: { buf: Uint8Array } }>).then(b => {
      if (!live) return;
      if (b.error) { setBook({ error: t(b.error) }); return; }
      // a scenario sheet is compared with the sheet it copies (the Gantt sheet, the milestone sheet); the table sheets are new and not shaded
      const now = readBook(b.out.buf) as SheetData[], was = readBook(c.raw) as SheetData[], sc = report.scenarios || [];
      const from = new Map<string, string>(sc.flatMap(x => [[x.sheet, x.from] as [string, string], ...x.ntp.map(n => [n.sheet, n.from] as [string, string])]));
      const alias = now.map(sh => { const w = was.find(x => x.name === (from.get(sh.name) || sh.name)); return w ? { ...w, name: sh.name } : null; }).filter((x): x is SheetData => Boolean(x));
      const ch = changedCells(alias, now) as Map<string, Set<string>>;
      setBook({ now, changed: new Map([...ch].filter(([n]) => alias.some(x => x.name === n))), computed: new Map((report.scenarios || []).flatMap(x => x.ntp).map(n => [n.sheet, new Set(n.computed || [])])) });
    }).catch((e: unknown) => { if (live) setBook({ error: t('ws.xlgsync.err_save', { error: (e instanceof Error && e.message) || String(e) }) }); });
    return () => { live = false; };
  }, [src, rev, !!c]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!c) return <div className="c4" data-testid="f115" data-help="F115" role="status" style={{ padding: 16 }}>{t('ws.xlgsync.no_book')}</div>;
  if (!data) return <div className="c4" data-testid="f115" data-help="F115" role="alert" style={{ padding: 16 }}>{t('ws.xlgsync.unsolved')}</div>;
  const pickSrc = (v: string) => { setSrc(v); setSheet(0); setSel('A1'); };
  const srcBar = (
    <div role="radiogroup" aria-label={t('ws.xlgview.source')} style={{ display: 'flex', gap: 4 }}>
      {['now', 'book'].map(k => <button key={k} type="button" role="radio" aria-checked={src === k} onClick={() => pickSrc(k)} data-testid={'f115-src-' + k}
        style={{ padding: '2px 8px', border: '1px solid #D4D4D4', borderRadius: 4, background: src === k ? '#3F76A6' : '#FFF', color: src === k ? '#FFF' : '#171717', cursor: 'pointer' }}>{t('ws.xlgview.src_' + k)}</button>)}
    </div>
  );
  if (src === 'book' && (!book || book.error)) return <div className="c4" data-testid="f115" data-help="F115" style={{ padding: 16, display: 'grid', gap: 8, alignContent: 'start' }}>{srcBar}<span role={book ? 'alert' : 'status'} data-testid="f115-book-msg">{book ? book.error : t('ws.xlgview.building')}</span></div>;
  if (src === 'now' && data.error) return <div className="c4" data-testid="f115" data-help="F115" role="alert" style={{ padding: 16 }}>{t('ws.xlgsync.err_save', { error: data.error })}</div>;

  const view = src === 'book' ? book! : data;
  const viewNow = view.now!;
  const sh = viewNow[Math.min(sheet, viewNow.length - 1)];
  const byRef = new Map(sh.cells.map(x => [x.ref, x]));
  const changed = view.changed?.get(sh.name) || new Set<string>(), computed = view.computed?.get(sh.name) || new Set<string>();
  let maxR = 1, maxC = 1;
  for (const x of sh.cells) { const m = /^([A-Z]+)(\d+)$/.exec(x.ref); if (m) { maxR = Math.max(maxR, +m[2]); maxC = Math.max(maxC, colToIdx(m[1]) as number); } }
  const nR = Math.min(maxR, MAX_R), nC = Math.min(maxC, MAX_C);
  const cur = byRef.get(sel);
  const cols = Array.from({ length: nC }, (_, i) => idxToCol(i + 1) as string);

  return (
    <div className="c4" data-testid="f115" data-help="F115" style={{ display: 'grid', gridTemplateRows: 'auto 1fr auto', gap: 6, height: '100%', minHeight: 0, padding: 10, boxSizing: 'border-box', fontSize: 12 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'auto 80px 1fr auto auto', gap: 6, alignItems: 'center' }}>
        {srcBar}
        <span data-testid="f115-namebox" aria-label={t('ws.xlgview.namebox')} style={{ border: '1px solid var(--line-2)', padding: '3px 6px', fontFamily: 'monospace' }}>{sel}</span>
        <span data-testid="f115-formula" style={{ border: '1px solid var(--line-2)', padding: '3px 6px', fontFamily: 'monospace', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {cur ? (cur.f ? '=' + cur.f : (cellText(cur) as string)) : ''}
          {cur && computed.has(sel) ? <b style={{ marginLeft: 8, color: 'var(--text)', fontFamily: 'inherit' }}>{t('ws.xlgview.computed')}</b> : null}
        </span>
        {src === 'now' ? <button type="button" className="c4-btn" data-testid="f115-gridcraft" title={t('ws.gridcraft.from_viewer_tip')} onClick={() => api.open('F182', { name: (String(c.name || 'Workbook').replace(/.xls[xm]$/i, '') || 'Workbook') + '.xlsx', bytes: data.bytes, token: Date.now() })}>{t('ws.gridcraft.from_viewer')}</button> : <span />}
        <label style={{ display: 'flex', gap: 4, alignItems: 'center' }}><input type="checkbox" checked={diff} onChange={e => setDiff(e.target.checked)} data-testid="f115-diff" />{t('ws.xlgview.diff')}</label>
      </div>
      <div style={{ overflow: 'auto', border: '1px solid var(--line-2)', background: '#FFF', minHeight: 0 }}>
        <table data-testid="f115-grid" style={{ borderCollapse: 'collapse', fontSize: 11 }}>
          <thead><tr><th style={{ position: 'sticky', top: 0, left: 0, zIndex: 2, background: 'var(--card)' }} />{cols.map(cl => <th key={cl} scope="col" style={{ position: 'sticky', top: 0, background: 'var(--card)', padding: '0 4px', fontWeight: 500 }}>{cl}</th>)}</tr></thead>
          <tbody>
            {Array.from({ length: nR }, (_, r) => (
              <tr key={r}>
                <th scope="row" style={{ position: 'sticky', left: 0, background: 'var(--card)', padding: '0 4px', fontWeight: 500 }}>{r + 1}</th>
                {cols.map(cl => {
                  const ref = cl + (r + 1), x = byRef.get(ref), text = x ? (cellText(x) as string) : '';
                  const bg = diff && changed.has(ref) ? CHANGED : computed.has(ref) ? COMPUTED : undefined;
                  return <td key={ref} onClick={() => setSel(ref)} data-ref={ref} data-changed={diff && changed.has(ref) ? '1' : undefined}
                    style={{ border: '1px solid var(--line)', padding: '0 4px', minWidth: 28, maxWidth: 160, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', cursor: 'cell',
                      background: bg, outline: sel === ref ? '2px solid #3F76A6' : undefined, color: typeof (x && x.v) === 'number' && (x!.v as number) < 0 ? '#9B2C1F' : undefined }}>{text}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div style={{ display: 'flex', gap: 4, alignItems: 'center', flexWrap: 'wrap' }} role="tablist" aria-label={t('ws.xlgview.sheets')}>
        {viewNow.map((s, i) => (
          <button key={s.name} type="button" role="tab" aria-selected={s === sh} onClick={() => { setSheet(i); setSel('A1'); }} data-testid={'f115-tab-' + i}
            style={{ padding: '3px 10px', border: '1px solid #D4D4D4', borderTop: 0, background: s === sh ? '#FFF' : '#F0F0F0', fontStyle: s.hidden ? 'italic' : undefined, cursor: 'pointer' }}>
            {s.name}{(view.changed?.get(s.name) || new Set()).size ? ' *' : ''}
          </button>
        ))}
        {maxR > MAX_R || maxC > MAX_C ? <span style={{ marginLeft: 'auto', color: 'var(--muted)' }}>{t('ws.xlgview.capped', { r: nR, c: nC, rows: maxR, cols: maxC })}</span> : null}
      </div>
    </div>
  );
}
