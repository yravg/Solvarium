import type { CSSProperties } from 'react';
import React from 'react';
import { tr } from '../i18n/index.js';

// Round-trip check (F03): the exported .xer read back as raw rows, side by side with the app's computed plan (result.against 'plan', decision #16);
// P6 / MS Project XML read back through their importer, side by side with the source version. result = { state: 'ok' | 'diff' | 'unreadable', checked, rows: [{ id, field, source, file }], error, against }.

export type RoundTripState = 'ok' | 'diff' | 'unreadable';

export interface RoundTripRow {
  id: string;
  field: string;
  source: string;
  file: string;
}

export interface RoundTripResult {
  state: RoundTripState;
  checked: number;
  rows?: RoundTripRow[];
  error?: string;
  against?: string;
}

export const MOCK_ROUNDTRIP: Record<RoundTripState, RoundTripResult> = {
  ok: { state: 'ok', checked: 30, rows: [] },
  diff: { state: 'diff', checked: 30, rows: [
    { id: 'A12', field: 'remain', source: '2', file: '3' },
    { id: 'A14', field: 'actFinish', source: '2024-10-11', file: '—' },
    { id: 'A17', field: 'status', source: 'Active', file: 'NotStart' },
  ] },
  unreadable: { state: 'unreadable', checked: 0, rows: [], error: 'not an XER file (missing ERMHDR)' },
};

const mono: CSSProperties = { fontFamily: 'var(--font-mono)' };
const TONE: Record<RoundTripState, string> = { ok: '#2F6B4F', diff: '#8A5A12', unreadable: '#B4451F' };

export interface RoundTripCheckProps {
  result?: RoundTripResult | null;
}

export default function RoundTripCheck({ result }: RoundTripCheckProps) {
  if (!result) return null;
  const { state, rows = [] } = result, plan = result.against === 'plan';
  return (
    <div data-testid={'roundtrip-' + state} style={{ borderTop: '1px solid var(--line)', paddingTop: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
      <b style={{ color: TONE[state] }}>
        {state === 'ok' ? tr(plan ? 'export.rt_ok_plan' : 'export.rt_ok', { n: result.checked }) : state === 'diff' ? tr('export.rt_diff', { n: rows.length, m: result.checked }) : tr('export.rt_unreadable')}
      </b>
      {state === 'unreadable' ? <span style={{ ...mono, fontSize: 10.5 }}>{result.error}</span> : null}
      {rows.length ? (
        <table style={{ borderCollapse: 'collapse', fontSize: 11 }}>
          <thead><tr style={{ ...mono, fontSize: 9.5, textAlign: 'left' }}>
            <th>{tr('export.rt_activity')}</th><th>{tr('export.rt_field')}</th><th>{tr(plan ? 'export.rt_app' : 'export.rt_source')}</th><th>{tr('export.rt_file')}</th>
          </tr></thead>
          <tbody>{rows.slice(0, 200).map((r, i) => (
            <tr key={i} data-testid="roundtrip-row" style={{ ...mono, borderTop: '1px solid var(--line)' }}>
              <td>{r.id}</td><td>{r.field}</td><td>{r.source}</td><td style={{ color: TONE.diff }}>{r.file}</td>
            </tr>
          ))}</tbody>
        </table>
      ) : null}
    </div>
  );
}
