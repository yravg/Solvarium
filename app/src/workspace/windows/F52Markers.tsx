// F52 > Marker table and Marker properties (Spider help "Markers"): dated lines / hatched bars on the Gantt, optionally recurring. Rows are kept in
// project.ext.F52.markerTable (saved with every version); the Gantt draws them through analysis/gantt/markers.js. Display only: no engine reads them.
import React, { useState } from 'react';
import type { ChangeEvent, CSSProperties, ReactElement } from 'react';
import * as MK from '../../analysis/gantt/markers.js';
import { Field as RawField, NumInput as RawNumInput, Badge as RawBadge, Section as RawSection, C, mono, inputStyle, thStyle, tdStyle } from './c03ui.jsx';
import { keyActivate } from '../../util/keyActivate.js';

const Field = RawField as unknown as (props: Record<string, unknown>) => ReactElement | null;
const NumInput = RawNumInput as unknown as (props: Record<string, unknown>) => ReactElement | null;
const Badge = RawBadge as unknown as (props: Record<string, unknown>) => ReactElement | null;
const Section = RawSection as unknown as (props: Record<string, unknown>) => ReactElement | null;

interface MarkerRepeat {
  every: number;
  unit: string;
}

interface MarkerRow {
  id: string;
  code: string;
  name: string;
  start: string;
  finish: string;
  line: string;
  hatch: string;
  thickness: number;
  density: number;
  color: string;
  display: boolean;
  repeat: MarkerRepeat | null;
}

export interface F52MarkersProps {
  api: {
    t: (key: string, vars?: Record<string, unknown>) => string;
    app: { startUTC?: () => number };
  };
  f52: { markerTable?: unknown[] };
  save: (patch: { markerTable: MarkerRow[] }, label?: string) => void;
  viewer?: boolean;
}

export default function F52Markers({ api, f52, save, viewer }: F52MarkersProps) {
  const t = api.t;
  const list = (f52.markerTable || []).map((m) => MK.normalizeMarker(m as Record<string, unknown>)) as MarkerRow[];
  const [sel, setSel] = useState<string | null>(null);
  const [sortKey, setSortKey] = useState<string>('start');
  const cur = list.find((m) => m.id === sel) || null;
  const errors = (cur ? MK.validate(cur, list) : []) as string[];
  const put = (next: MarkerRow[], label?: string) => save({ markerTable: next }, label || t('ws.wc.mk_title'));
  const patch = (p: Partial<MarkerRow>) => put(list.map((m) => (m.id === sel ? { ...m, ...p } : m)));
  const add = () => {
    const day0 = api.app.startUTC ? api.app.startUTC() : Date.UTC(2024, 6, 15);
    const code = 'MRK' + String(list.length + 1).padStart(2, '0');
    const next = MK.addMarker(list, { code, name: '', start: new Date(day0).toISOString().slice(0, 10) + 'T00:00' }) as MarkerRow[];
    put(next, t('ws.wc.mk_new'));
    setSel(next[next.length - 1].id);
  };
  const del = () => { put(MK.removeMarker(list, sel) as MarkerRow[], t('ws.wc.mk_delete')); setSel(null); };
  const th: CSSProperties = { ...(thStyle as CSSProperties), textAlign: 'left' };
  const td: CSSProperties = { ...(tdStyle as CSSProperties), textAlign: 'left', fontFamily: 'inherit', fontSize: 12 };
  const rows = MK.sorted(list, sortKey) as MarkerRow[];
  const per = (m: MarkerRow) => (m.repeat ? m.repeat.every + ' ' + t('ws.wc.mk_u_' + m.repeat.unit) : '');
  const dt = (m: MarkerRow, k: 'start' | 'finish', label: string, tid: string) => <Field label={label}><input type="datetime-local" data-testid={tid} disabled={viewer} value={m[k]} onChange={(e: ChangeEvent<HTMLInputElement>) => patch({ [k]: e.target.value })} style={inputStyle as CSSProperties} /></Field>;
  const pick = (m: MarkerRow, k: 'line' | 'hatch', opts: string[], label: string, tid: string) => <Field label={label}><select data-testid={tid} disabled={viewer} value={m[k]} onChange={(e: ChangeEvent<HTMLSelectElement>) => patch({ [k]: e.target.value })} style={inputStyle as CSSProperties}>{opts.map((o) => <option key={o} value={o}>{t('ws.wc.mk_' + k + '_' + o)}</option>)}</select></Field>;
  return (
    <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '12px 14px' }} data-testid="f52-mtable">
      <Section title={t('ws.wc.mk_title')} hint={t('ws.wc.mk_hint')} right={<><button type="button" className="btn" data-testid="f52-mk-new" disabled={viewer} onClick={add}>{t('ws.wc.mk_new')}</button>
        <button type="button" className="btn" data-testid="f52-mk-delete" disabled={viewer || !cur} onClick={del}>{t('ws.wc.mk_delete')}</button></>}>
        {list.length ? (
          <table style={{ borderCollapse: 'collapse', width: '100%' }}>
            <thead><tr>{[['id', 'mk_id'], ['code', 'mk_code'], ['name', 'mk_name'], ['start', 'mk_start'], ['finish', 'mk_finish']].map(([k, l]) => <th key={k} style={{ ...th, cursor: 'pointer' }} onClick={() => setSortKey(k)} aria-sort={sortKey === k ? 'ascending' : undefined}>{t('ws.wc.' + l)}</th>)}
              <th style={th}>{t('ws.wc.mk_period')}</th><th style={th}>{t('ws.wc.mk_line')}</th><th style={th}>{t('ws.wc.mk_hatch')}</th><th style={th}>{t('ws.wc.mk_display')}</th><th style={th}>{t('ws.wc.mk_color')}</th></tr></thead>
            <tbody>{rows.map((m) => (
              <tr key={m.id} data-testid={'f52-mkrow-' + m.code} aria-selected={m.id === sel} onClick={() => setSel(m.id)} style={{ cursor: 'pointer', background: m.id === sel ? (C as { card2: string }).card2 : undefined }} tabIndex={0} onKeyDown={keyActivate(() => setSel(m.id))}>
                <td style={{ ...td, fontFamily: mono as string }}>{m.id}</td><td style={{ ...td, fontFamily: mono as string, fontWeight: 600 }}>{m.code}</td><td style={td}>{m.name}</td><td style={{ ...td, fontFamily: mono as string }}>{m.start.replace('T', ' ')}</td><td style={{ ...td, fontFamily: mono as string }}>{m.finish.replace('T', ' ')}</td>
                <td style={td}>{per(m)}</td><td style={td}>{t('ws.wc.mk_line_' + m.line)}</td><td style={td}>{t('ws.wc.mk_hatch_' + m.hatch)}</td><td style={td}>{m.display ? '✓' : ''}</td>
                <td style={td}><span aria-label={m.color} style={{ display: 'inline-block', width: 14, height: 14, background: m.color, border: '1px solid ' + (C as { line2: string }).line2, borderRadius: 3 }} /></td>
              </tr>))}</tbody>
          </table>) : <div style={{ color: (C as { muted: string }).muted, fontSize: 12.5 }} data-testid="f52-mk-empty">{t('ws.wc.mk_empty')}</div>}
      </Section>
      {cur ? (
        <Section title={t('ws.wc.mk_props')} hint={t('ws.wc.mk_props_hint')}>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }} data-testid="f52-mk-props">
            <Field label={t('ws.wc.mk_code')}><input data-testid="f52-mk-code" disabled={viewer} value={cur.code} onChange={(e: ChangeEvent<HTMLInputElement>) => patch({ code: e.target.value })} style={{ ...(inputStyle as CSSProperties), width: 96 }} /></Field>
            <Field label={t('ws.wc.mk_name')} grow><input data-testid="f52-mk-name" disabled={viewer} value={cur.name} onChange={(e: ChangeEvent<HTMLInputElement>) => patch({ name: e.target.value })} style={{ ...(inputStyle as CSSProperties), width: '100%' }} /></Field>
            {dt(cur, 'start', t('ws.wc.mk_start'), 'f52-mk-start')}{dt(cur, 'finish', t('ws.wc.mk_finish'), 'f52-mk-finish')}
            {pick(cur, 'line', MK.LINES as string[], t('ws.wc.mk_line'), 'f52-mk-line')}{pick(cur, 'hatch', MK.HATCHES as string[], t('ws.wc.mk_hatch'), 'f52-mk-hatch')}
            <Field label={t('ws.wc.mk_thickness')}><NumInput value={cur.thickness} min={1} max={6} step={1} width={56} testid="f52-mk-thickness" onCommit={(v: number | null) => v != null && patch({ thickness: v })} /></Field>
            <Field label={t('ws.wc.mk_density')}><NumInput value={cur.density} min={1} max={10} step={1} width={56} testid="f52-mk-density" onCommit={(v: number | null) => v != null && patch({ density: v })} /></Field>
            <Field label={t('ws.wc.mk_color')}><input type="color" data-testid="f52-mk-color" disabled={viewer} value={cur.color} onChange={(e: ChangeEvent<HTMLInputElement>) => patch({ color: e.target.value })} aria-label={t('ws.wc.mk_color')} /></Field>
            <Field label={t('ws.wc.mk_repeat')}>
              <span style={{ display: 'inline-flex', gap: 4 }}>
                <NumInput value={cur.repeat ? cur.repeat.every : ''} min={1} max={999} step={1} width={56} testid="f52-mk-every" placeholder="-" onCommit={(v: number | null) => patch({ repeat: v != null && v >= 1 ? { every: v, unit: cur.repeat ? cur.repeat.unit : 'week' } : null })} />
                <select data-testid="f52-mk-unit" disabled={viewer || !cur.repeat} value={cur.repeat ? cur.repeat.unit : 'week'} onChange={(e: ChangeEvent<HTMLSelectElement>) => cur.repeat && patch({ repeat: { every: cur.repeat.every, unit: e.target.value } })} style={inputStyle as CSSProperties} aria-label={t('ws.wc.mk_repeat')}>{(MK.UNITS as string[]).map((u) => <option key={u} value={u}>{t('ws.wc.mk_u_' + u)}</option>)}</select>
              </span>
            </Field>
            <label style={{ display: 'flex', gap: 6, fontSize: 12.5, alignItems: 'center' }}><input type="checkbox" data-testid="f52-mk-display" disabled={viewer} checked={cur.display} onChange={(e: ChangeEvent<HTMLInputElement>) => patch({ display: !!e.target.checked })} />{t('ws.wc.mk_display')}</label>
          </div>
          {errors.length ? <div role="alert" style={{ marginTop: 8, color: 'var(--bad-ink)', fontSize: 12.5 }} data-testid="f52-mk-errors">{errors.map((e) => t('ws.wc.mk_err_' + e)).join(' ')}</div> : null}
          <div style={{ marginTop: 8 }}><Badge tone="muted">{t('ws.wc.mk_display_only')}</Badge></div>
        </Section>) : null}
    </div>
  );
}
