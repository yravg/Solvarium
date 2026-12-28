// W19 (G45): the Area density tab of Resource loading. People per work area per day and the areas above a limit. Core: ../logic/areaDensity.js.
// The limit (one number for every area) is kept in ext.F14.areaLimit through api.setExt, one undo step.
import React, { useMemo } from 'react';
import type { CSSProperties, ReactElement } from 'react';
import { areaDensity } from '../logic/areaDensity.js';
import { S as RawS, Pill as RawPill, NumCell as RawNumCell } from './c05ui.jsx';

const S = RawS as Record<string, CSSProperties>;
const Pill = RawPill as unknown as (props: Record<string, unknown>) => ReactElement | null;
const NumCell = RawNumCell as unknown as (props: {
  value: number | null;
  onCommit: (v: number | null) => void;
  digits?: number;
  width?: number;
  title?: string;
  testid?: string;
  placeholder?: string;
}) => ReactElement | null;

const SRC: Record<string, string> = { site: 'ws.f14.area_src_site', code: 'ws.f14.area_src_code', wbs: 'ws.f14.area_src_wbs' };

interface BarsProps {
  perDay: number[];
  limit: number | null;
  max: number;
  title: string;
}

function Bars({ perDay, limit, max, title }: BarsProps) {
  const w = Math.max(1, perDay.length);
  const h = 28;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" width="100%" height={h} role="img" aria-label={title}>
      {perDay.map((v, d) => v > 0 ? <rect key={d} x={d} y={h - (v / max) * h} width={0.85} height={(v / max) * h} fill={limit != null && v > limit ? 'var(--bad-ink)' : 'var(--muted)'} /> : null)}
      {limit != null && limit <= max ? <line x1={0} x2={w} y1={h - (limit / max) * h} y2={h - (limit / max) * h} stroke="var(--accent)" strokeWidth={1} vectorEffect="non-scaling-stroke" strokeDasharray="3 2" /> : null}
    </svg>
  );
}

interface AreaRow {
  area: string;
  peak: number;
  peakDay: number;
  overDays: number;
  perDay: number[];
  over: boolean;
}

interface AreaDensityResult {
  source: string;
  type?: string;
  areas: AreaRow[];
}

export interface AreaTabProps {
  t: (key: string, vars?: Record<string, unknown>) => string;
  p: unknown;
  api: {
    ext: (id: string) => Record<string, unknown> | null | undefined;
    setExt: (id: string, next: unknown, label?: string) => void;
  };
  cur: { S: Record<string, number>; F: Record<string, number> } | null;
  df: (day: number) => string;
  bump: () => void;
}

export default function AreaTab({ t, p, api, cur, df, bump }: AreaTabProps) {
  const x14 = (api.ext('F14') || {}) as { areaLimit?: number; [key: string]: unknown };
  const limit = Number.isFinite(x14.areaLimit) ? (x14.areaLimit as number) : null;
  const d = useMemo<AreaDensityResult | null>(() => (cur ? areaDensity(p, { S: cur.S, F: cur.F }, { limit }) : null), [p, cur, limit]);
  const setLimit = (v: number | null) => { if (v !== null && !(v > 0)) return; api.setExt('F14', { ...x14, areaLimit: v }, t('ws.f14.area_label')); bump(); };
  if (!d || !d.areas.length) return <div style={{ ...S.card, padding: 12, color: 'var(--muted)' }} data-testid="f14-area-empty">{t('ws.f14.area_empty')}</div>;
  const max = Math.max(1, limit || 0, ...d.areas.map((r) => r.peak));
  const nOver = d.areas.filter((r) => r.over).length;
  return (
    <div style={{ ...S.card, padding: 12 }} data-testid="f14-area">
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 8 }}>
        <span style={S.lbl}>{t('ws.f14.area_limit')}</span>
        <NumCell value={limit} onCommit={setLimit} digits={0} width={64} title={t('ws.f14.area_limit_tip')} testid="f14-area-limit" placeholder="—" />
        <span style={{ color: 'var(--muted)', fontSize: 11 }} data-testid="f14-area-source">{t(SRC[d.source], { type: d.type || '' })}</span>
        <span style={{ flex: 1 }} />
        {limit != null ? <Pill tone={nOver ? 'bad' : 'ok'} testid="f14-area-flag">{nOver ? t('ws.f14.area_over_n', { n: nOver }) : t('ws.f14.area_within')}</Pill> : null}
      </div>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
        <thead><tr><th style={{ ...S.th, textAlign: 'left' }}>{t('ws.f14.area_col')}</th><th style={{ ...S.th, textAlign: 'right' }}>{t('ws.f14.area_peak')}</th>
          <th style={{ ...S.th, textAlign: 'left' }}>{t('ws.f14.area_peak_day')}</th><th style={{ ...S.th, textAlign: 'right' }}>{t('ws.f14.area_days_over')}</th>
          <th style={{ ...S.th, textAlign: 'left', width: '46%' }}>{t('ws.f14.area_per_day')}</th><th style={S.th} /></tr></thead>
        <tbody>
          {d.areas.map((r) => (
            <tr key={r.area} style={{ borderTop: '1px solid var(--track)' }} data-testid={'f14-area-' + r.area}>
              <td style={{ ...S.td, fontWeight: 700 }}>{r.area}</td>
              <td style={{ ...S.td, ...S.num }}>{r.peak}</td>
              <td style={S.td}>{df(r.peakDay)}</td>
              <td style={{ ...S.td, ...S.num }}>{limit != null ? r.overDays : '—'}</td>
              <td style={S.td}><Bars perDay={r.perDay} limit={limit} max={max} title={t('ws.f14.area_bars', { a: r.area, p: r.peak })} /></td>
              <td style={S.td}>{r.over ? <Pill tone="bad" testid={'f14-area-over-' + r.area}>{t('ws.f14.area_over')}</Pill> : null}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
