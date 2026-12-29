import React, { useState } from 'react';
import * as Engine from '../engine/engine.js';
import { tr, useLocale } from '../i18n/index.ts';
import { dragRows, dragCsv, NO_UPLOAD } from '../workspace/logic/publicDrag.ts';
import ui6 from '../i18n/ws/ui6.json' with { type: 'json' };
import { addStrings } from '../i18n/index.ts';
addStrings(ui6);

export interface DragRowEntry {
  id: string;
  name: string;
  dur: number;
  drag: number;
}

export interface DragResultState {
  name: string;
  makespan: number;
  rows: DragRowEntry[];
  n: number;
}

// DRG-004: public in-browser drag tool at /drag (no sign-in, no upload). Drop a schedule (.xer .xml .xlsx .json .sm), read it here with the same readers as the app,
// see which activities drag the finish and by how many days, copy the table as CSV. The file never leaves the tab: this module makes no network call.
export default function DragPage() {
  useLocale();
  const [s, setS] = useState<DragResultState | null>(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const read = async (file: File | null | undefined) => {
    if (!file) return;
    setErr(''); setBusy(true);
    try {
      const { readSchedule } = await import('../io/readSchedule.js');
      const r: any = readSchedule(await file.arrayBuffer(), file.name);
      const project = r.kind === 'SM' ? Engine.buildFromSMText(r.text, file.name) : r.project;
      setS({ name: file.name, ...dragRows(Engine, project, 'cpm'), n: project.activities.length });
    } catch (e: unknown) { setS(null); setErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };
  const copy = () => { if (!s) return; try { navigator.clipboard.writeText(dragCsv(s.rows)); } catch { /* clipboard blocked */ } };
  const csvHref = s ? 'data:text/csv;charset=utf-8,' + encodeURIComponent(dragCsv(s.rows)) : undefined;
  return (
    <main className="landing" style={{ maxWidth: 920, margin: '0 auto', padding: '32px 20px', fontFamily: 'inherit' }} data-testid="drag-page">
      <h1 style={{ margin: 0 }}>{tr('ws.ui6.drag_title')}</h1>
      <p>{tr('ws.ui6.drag_lead')}</p>
      <ul data-testid="drag-promise" style={{ paddingLeft: 18 }}>{NO_UPLOAD.map((x: string) => <li key={x}>{x}</li>)}</ul>
      <label className="btn primary" style={{ display: 'inline-block', cursor: 'pointer' }}>
        {busy ? tr('ws.ui6.drag_reading') : tr('ws.ui6.drag_choose')}
        <input type="file" accept=".xer,.xml,.xlsx,.xlsm,.csv,.json,.sm" data-testid="drag-file" style={{ display: 'none' }} onChange={(e) => { const f = e.target.files && e.target.files[0]; e.target.value = ''; read(f); }} />
      </label>
      {err ? <p role="alert" data-testid="drag-error" style={{ color: 'var(--bad-ink)' }}>{err}</p> : null}
      {s ? (
        <section data-testid="drag-result" style={{ marginTop: 18 }}>
          <p><b>{s.name}</b> · {tr('ws.ui6.drag_summary', { n: s.n, d: s.makespan })}</p>
          <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
            <button type="button" className="btn" data-testid="drag-copy" onClick={copy}>{tr('ws.ui6.drag_copy')}</button>
            <a className="btn" data-testid="drag-csv" href={csvHref} download="drag.csv">{tr('ws.ui6.drag_csv')}</a>
          </div>
          <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: 13 }}>
            <thead><tr>{['id', 'name', 'dur', 'drag'].map((h) => <th key={h} style={{ textAlign: 'left', borderBottom: '1px solid var(--line-2)', padding: '4px 6px' }}>{tr('ws.ui6.drag_col_' + h)}</th>)}</tr></thead>
            <tbody>{s.rows.slice(0, 200).map((r) => <tr key={r.id} style={r.drag > 0 ? { fontWeight: 600 } : { color: '#6B6650' }}><td style={{ padding: '3px 6px' }}>{r.id}</td><td style={{ padding: '3px 6px' }}>{r.name}</td><td style={{ padding: '3px 6px' }}>{r.dur}</td><td style={{ padding: '3px 6px' }} data-testid={'drag-' + r.id}>{r.drag}</td></tr>)}</tbody>
          </table>
          {s.rows.length > 200 ? <p>{tr('ws.ui6.drag_more', { n: s.rows.length - 200 })}</p> : null}
        </section>
      ) : null}
      <p style={{ marginTop: 28 }}><a href="/">{tr('ws.ui6.drag_open_app')}</a></p>
    </main>
  );
}
