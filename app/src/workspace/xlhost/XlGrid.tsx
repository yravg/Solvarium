// XLG-231 / XLG-5: one sheet of a workbook (logic/xlgView.js readBook) as Excel's grid. Read-only.
import React from 'react';
import { tr } from '../../i18n/index.js';
import { cellText } from '../logic/xlgView.ts';
import { colToIdx, idxToCol } from '../../io/xlsxGantt.js';

export interface XlCell {
  ref: string;
  v?: unknown;
  date?: boolean;
  [key: string]: any;
}

export interface XlSheet {
  cells: XlCell[];
  [key: string]: any;
}

export interface XlSheetSize {
  rows: number;
  cols: number;
  r: number;
  c: number;
}

export interface XlGridProps {
  sheet: XlSheet | null;
  changed?: Set<string> | null;
  computed?: Set<string> | null;
  sel?: string | null;
  onSel: (ref: string) => void;
  label?: string;
  testid?: string;
}

export const MAX_R = 300, MAX_C = 120;

export function sheetSize(sh: XlSheet): XlSheetSize {
  let rows = 1, cols = 1;
  for (const x of sh.cells) { const m = /^([A-Z]+)(\d+)$/.exec(x.ref); if (m) { rows = Math.max(rows, +m[2]); cols = Math.max(cols, colToIdx(m[1])); } }
  return { rows, cols, r: Math.min(rows, MAX_R), c: Math.min(cols, MAX_C) };
}

export default function XlGrid({ sheet, changed, computed, sel, onSel, label, testid }: XlGridProps) {
  const cells = sheet ? sheet.cells : [];
  const byRef = React.useMemo(() => new Map(cells.map(x => [x.ref, x])), [cells]);
  if (!sheet) return null;
  const { r: nR, c: nC } = sheetSize(sheet);
  const cols = Array.from({ length: nC }, (_, i) => idxToCol(i + 1));
  const selCol = /^[A-Z]+/.exec(sel || '')?.[0], selRow = +(/\d+$/.exec(sel || '') || [0])[0];
  return (
    <table className="xlh-sh" data-testid={testid} aria-label={label}>
      <thead><tr><th className="rn" scope="col" aria-label={tr('ws.gen.row')} />{cols.map(cl => <th key={cl} scope="col" style={cl === selCol ? { color: 'var(--ink)', boxShadow: 'inset 0 -2px 0 var(--accent)' } : undefined}>{cl}</th>)}</tr></thead>
      <tbody>
        {Array.from({ length: nR }, (_, r) => (
          <tr key={r}>
            <th scope="row" className="rn" style={r + 1 === selRow ? { color: 'var(--ink)', boxShadow: 'inset -2px 0 0 var(--accent)' } : undefined}>{r + 1}</th>
            {cols.map(cl => {
              const ref = cl + (r + 1), x = byRef.get(ref), num = x && typeof x.v === 'number' && !x.date;
              const cls = [changed && changed.has(ref) ? 'chg' : computed && computed.has(ref) ? 'cmp' : '', num ? 'n' : '', num && (x.v as number) < 0 ? 'neg' : '', sel === ref ? 'sel' : ''].filter(Boolean).join(' ');
              return <td key={ref} className={cls || undefined} data-ref={ref} data-changed={changed && changed.has(ref) ? '1' : undefined} onClick={() => onSel(ref)}>{x ? cellText(x) : ''}</td>;
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
