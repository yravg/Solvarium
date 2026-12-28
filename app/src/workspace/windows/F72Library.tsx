// F72 "From schedule" tab: make a time-location chart from where the schedule already records positions (UDFs, then codes, then names), show the mapping used,
// save it to the chart library as a new chart, open one in the chart tab, rename or delete it, and write its positions back as UDFs (one named, undoable change).
// Maths and rules: analysis/tlchart/derive.js. A schedule with no position data gets a refusal and one question, never an invented axis.
import React, { useState } from 'react';
import type { ChangeEvent, CSSProperties, ReactElement } from 'react';
import { parseGeometry, deriveChart, libraryOf, addChart, removeChart, renameChart, toF72, writeBackUdfs } from '../../analysis/tlchart/derive.js';
import { Section as RawSection, Badge as RawBadge, C, thStyle, tdStyle, inputStyle } from './c03ui.tsx';

const Section = RawSection as unknown as (props: Record<string, unknown>) => ReactElement | null;
const Badge = RawBadge as unknown as (props: Record<string, unknown>) => ReactElement | null;

interface DerivedMappingRow {
  id: string;
  name: string;
  source: string;
  token: string;
  xs: string | number;
  xf: string | number;
}

interface DerivedExcludedRow {
  id: string;
  reason: string;
}

interface DeriveChartResult {
  ok: boolean;
  message?: string;
  summary?: string;
  dataSource?: string;
  mapping: DerivedMappingRow[];
  excluded: DerivedExcludedRow[];
}

interface LibraryChart {
  id: string;
  name: string;
  dataSource?: string;
}

interface ChartLibrary {
  charts: LibraryChart[];
}

interface StatusMsg {
  tone: 'ok' | 'warn' | 'bad';
  s: string;
}

export interface F72LibraryProps {
  api: {
    t: (key: string, vars?: Record<string, unknown>) => string;
    setExt: (id: string, next: unknown, label?: string) => void;
    commit: (project: unknown, label?: string) => { ok?: boolean; error?: unknown } | null | undefined;
  };
  project: { ext?: Record<string, unknown>; [key: string]: unknown } | null;
  viewer?: boolean;
  onOpened: () => void;
}

export default function F72Library({ api, project, viewer, onOpened }: F72LibraryProps) {
  const t = api.t;
  const ext = (project && project.ext) || {};
  const lib = libraryOf(ext) as ChartLibrary;
  const [text, setText] = useState<string>('');
  const [draft, setDraft] = useState<DeriveChartResult | null>(null);
  const [msg, setMsg] = useState<StatusMsg | null>(null);
  const [rename, setRename] = useState<Record<string, string | undefined>>({});
  const th: CSSProperties = { ...(thStyle as CSSProperties), textAlign: 'left' };
  const td: CSSProperties = { ...(tdStyle as CSSProperties), textAlign: 'left', fontFamily: 'inherit', fontSize: 12 };
  const make = () => {
    let geometry: unknown = null;
    if (text.trim()) { geometry = parseGeometry(text); if (!geometry) { setDraft(null); setMsg({ tone: 'bad', s: t('ws.f72.lib_bad_geometry') }); return; } }
    const r = deriveChart(project, { geometry }) as DeriveChartResult;
    setDraft(r);
    setMsg(r.ok ? null : { tone: 'warn', s: r.message || '' });
  };
  const save = () => {
    const r = addChart(lib, draft) as { lib: unknown; name: string };
    api.setExt('TLC', r.lib, t('ws.f72.lib_save_label', { name: r.name }));
    setMsg({ tone: 'ok', s: t('ws.f72.lib_saved', { name: r.name }) });
    setDraft(null);
  };
  const open = (c: LibraryChart) => { api.setExt('F72', toF72(c), t('ws.f72.lib_open_label', { name: c.name })); onOpened(); };
  const write = (c: LibraryChart) => {
    const w = writeBackUdfs(project, c) as { project: unknown; label: string; written: number };
    const r = api.commit(w.project, w.label);
    setMsg(r && r.ok === false ? { tone: 'bad', s: String(r.error) } : { tone: 'ok', s: t('ws.f72.lib_written', { n: w.written }) });
  };
  return (
    <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '12px 16px' }} data-testid="f72-library">
      <Section title={t('ws.f72.lib_make')} hint={t('ws.f72.lib_make_hint')}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <input style={{ ...(inputStyle as CSSProperties), flex: 1, minWidth: 260 }} value={text} onChange={(e: ChangeEvent<HTMLInputElement>) => setText(e.target.value)} placeholder={t('ws.f72.lib_geometry_ph')} aria-label={t('ws.f72.lib_geometry')} data-testid="f72-geometry" />
          <button type="button" className="btn ink" onClick={make} disabled={viewer} data-testid="f72-make">{t('ws.f72.lib_create')}</button>
        </div>
        {msg ? <div role="status" style={{ marginTop: 8, color: msg.tone === 'bad' ? '#B4451F' : (C as { text: string }).text }} data-testid="f72-lib-msg"><Badge tone={msg.tone}>{t('ws.f72.lib_note')}</Badge> {msg.s}</div> : null}
      </Section>
      {draft && draft.ok ? (
        <Section title={t('ws.f72.lib_draft')} hint={draft.summary} right={<button type="button" className="btn ink" onClick={save} disabled={viewer} data-testid="f72-lib-save">{t('ws.f72.lib_save')}</button>}>
          <div style={{ marginBottom: 6 }}><Badge tone={draft.dataSource === 'udf' ? 'ok' : 'warn'} testid="f72-draft-source">{t('ws.f72.lib_source_' + (draft.dataSource === 'udf' ? 'udf' : 'internal'))}</Badge></div>
          <table style={{ borderCollapse: 'collapse', width: '100%' }} data-testid="f72-mapping">
            <thead><tr><th style={th}>{t('ws.f72.col_id')}</th><th style={th}>{t('ws.f72.col_name')}</th><th style={th}>{t('ws.f72.lib_from')}</th><th style={th}>{t('ws.f72.lib_pos')}</th></tr></thead>
            <tbody>{draft.mapping.slice(0, 200).map((m) => <tr key={m.id}><td style={td}><b>{m.id}</b></td><td style={td}>{m.name}</td><td style={td}>{m.source}: {m.token}</td><td style={td}>{m.xs} → {m.xf}</td></tr>)}</tbody>
          </table>
          {draft.excluded.length ? <div style={{ marginTop: 6, color: (C as { muted: string }).muted }} data-testid="f72-excluded">{t('ws.f72.lib_excluded', { n: draft.excluded.length })}: {draft.excluded.slice(0, 12).map((x) => x.id + ' (' + x.reason + ')').join(', ')}{draft.excluded.length > 12 ? ', …' : ''}</div> : null}
        </Section>
      ) : null}
      <Section title={t('ws.f72.lib_title')} hint={t('ws.f72.lib_hint')}>
        {lib.charts.length ? (
          <table style={{ borderCollapse: 'collapse', width: '100%' }} data-testid="f72-lib-list">
            <thead><tr><th style={th}>{t('ws.f72.col_name')}</th><th style={th}>{t('ws.f72.lib_source')}</th><th style={th} /></tr></thead>
            <tbody>{lib.charts.map((c) => (
              <tr key={c.id} data-testid={'f72-lib-' + c.id}>
                <td style={td}><input style={{ ...(inputStyle as CSSProperties), width: '100%' }} value={rename[c.id] ?? c.name} aria-label={t('ws.f72.lib_rename')} disabled={viewer} onChange={(e: ChangeEvent<HTMLInputElement>) => setRename({ ...rename, [c.id]: e.target.value })}
                  onBlur={() => { const next = rename[c.id]; if (next != null && next !== c.name) api.setExt('TLC', renameChart(lib, c.id, next), t('ws.f72.lib_rename')); setRename({ ...rename, [c.id]: undefined }); }} /></td>
                <td style={td}>{t('ws.f72.lib_source_' + (c.dataSource === 'udf' ? 'udf' : 'internal'))}</td>
                <td style={{ ...td, whiteSpace: 'nowrap' }}>
                  <button type="button" className="btn" onClick={() => open(c)} disabled={viewer} data-testid={'f72-lib-open-' + c.id}>{t('ws.f72.lib_open')}</button>{' '}
                  <button type="button" className="btn" onClick={() => write(c)} disabled={viewer} title={t('ws.f72.lib_write_tip')} data-testid={'f72-lib-write-' + c.id}>{t('ws.f72.lib_write')}</button>{' '}
                  <button type="button" className="btn" onClick={() => api.setExt('TLC', removeChart(lib, c.id), t('ws.f72.lib_delete'))} disabled={viewer} data-testid={'f72-lib-del-' + c.id}>{t('ws.f72.lib_delete')}</button>
                </td>
              </tr>))}</tbody>
          </table>
        ) : <div style={{ color: (C as { muted: string }).muted }} data-testid="f72-lib-empty">{t('ws.f72.lib_empty')}</div>}
      </Section>
    </div>
  );
}
