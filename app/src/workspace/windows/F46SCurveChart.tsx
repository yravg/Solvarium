import React, { useMemo, useState } from 'react';

export interface F46SeriesPoint {
  dd: number;
  bcwp: number;
  acwp: number | null;
  label?: string;
}

export interface F46SCurveChartProps {
  curve: { t: number[]; pv: number[] };
  dd: number;
  bac: number;
  currentEv: number;
  currentAc: number | null;
  series: F46SeriesPoint[];
  startDate: string;
  isoOfDay: (day: number, start: string) => string;
  dataDateLabel: string;
  paneLabel: string;
}

const dmy = (iso: string): string => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(2, 4)}` : '—');
const nf0 = (v: number): string => Math.round(v).toLocaleString('en-GB');

export default function F46SCurveChart({
  curve,
  dd,
  bac,
  currentEv,
  currentAc,
  series,
  startDate,
  isoOfDay,
  dataDateLabel,
  paneLabel,
}: F46SCurveChartProps) {
  const [mode, setMode] = useState<'both' | 'cum' | 'per'>('both');

  const W = 760;
  const Hh = 240;
  const L = 58;
  const R = 10;
  const B = 28;
  const T = 14;

  const planEnd = curve.pv.findIndex((v) => v >= bac - 1e-9);
  const tMax = Math.max(1, Math.min(Math.max(1, curve.t.length - 1), Math.max(planEnd < 0 ? curve.t.length : planEnd, dd) + 10));

  const mergedSeries = useMemo(() => {
    const byDd = new Map<number, F46SeriesPoint>();
    byDd.set(0, { dd: 0, bcwp: 0, acwp: currentAc != null && currentAc > 0 ? 0 : null, label: 'Start' });
    for (const s of series || []) {
      if (Number.isFinite(s.dd)) byDd.set(s.dd, s);
    }
    byDd.set(dd, { dd, bcwp: currentEv, acwp: currentAc != null && currentAc > 0 ? currentAc : null, label: 'Current' });
    return [...byDd.values()].sort((a, b) => a.dd - b.dd);
  }, [series, dd, currentEv, currentAc]);

  const buckets = useMemo(() => {
    const count = 8;
    const out: Array<{ idx: number; day: number; perPv: number; perEv: number | null; perAc: number | null }> = [];
    let prevPv = 0;
    let prevEv = 0;
    let prevAc = 0;
    const pvAtDay = (d: number) => {
      const clamped = Math.max(0, Math.min(curve.pv.length - 1, Math.round(d)));
      return curve.pv[clamped] ?? 0;
    };
    const interpSeries = (d: number, key: 'bcwp' | 'acwp'): number | null => {
      if (d > dd) return null;
      const pts = mergedSeries.filter((p) => p[key] != null);
      if (!pts.length) return null;
      if (d <= pts[0].dd) return pts[0][key] as number;
      for (let i = 1; i < pts.length; i++) {
        if (d <= pts[i].dd) {
          const span = Math.max(1, pts[i].dd - pts[i - 1].dd);
          const frac = (d - pts[i - 1].dd) / span;
          return (pts[i - 1][key] as number) + frac * ((pts[i][key] as number) - (pts[i - 1][key] as number));
        }
      }
      return pts[pts.length - 1][key] as number;
    };
    for (let i = 1; i <= count; i++) {
      const day = Math.round((tMax * i) / count);
      const pv = pvAtDay(day);
      const ev = interpSeries(day, 'bcwp');
      const ac = interpSeries(day, 'acwp');
      out.push({
        idx: i,
        day,
        perPv: Math.max(0, pv - prevPv),
        perEv: ev == null ? null : Math.max(0, ev - prevEv),
        perAc: ac == null ? null : Math.max(0, ac - prevAc),
      });
      prevPv = pv;
      if (ev != null) prevEv = ev;
      if (ac != null) prevAc = ac;
    }
    return out;
  }, [curve.pv, tMax, dd, mergedSeries]);

  const maxCum = Math.max(1, bac, currentEv, currentAc ?? 0);
  const maxPer = Math.max(1, ...buckets.map((b) => Math.max(b.perPv, b.perEv ?? 0, b.perAc ?? 0)));
  const yMax = (mode === 'per' ? maxPer : maxCum) * 1.08;

  const sx = (d: number) => L + (Math.max(0, Math.min(tMax, d)) / tMax) * (W - L - R);
  const sy = (v: number) => Hh - B - (Math.max(0, v) / yMax) * (Hh - B - T);

  const pvLine = curve.t
    .filter((d) => d <= tMax)
    .map((d, i) => `${sx(d).toFixed(1)},${sy(curve.pv[i]).toFixed(1)}`)
    .join(' ');
  const lineOf = (key: 'bcwp' | 'acwp') =>
    mergedSeries
      .filter((s) => s[key] != null)
      .map((s) => `${sx(s.dd).toFixed(1)},${sy(s[key] as number).toFixed(1)}`)
      .join(' ');

  const hasAcSeries = mergedSeries.some((s) => s.acwp != null && s.acwp > 0);
  const barW = Math.max(8, Math.min(20, (W - L - R) / (buckets.length * 3.2)));

  return (
    <div>
      <div className="c8-bar" style={{ marginBottom: 6 }}>
        <span className="c4-note">Series view:</span>
        {(['both', 'cum', 'per'] as const).map((m) => (
          <button
            key={m}
            type="button"
            className={'btn sm' + (mode === m ? ' pri' : '')}
            onClick={() => setMode(m)}
            data-testid={`f46-scurve-mode-${m}`}
          >
            {m === 'both' ? 'Cumulative + Periodic' : m === 'cum' ? 'Cumulative' : 'Periodic'}
          </button>
        ))}
      </div>
      <svg
        className="c8-svg"
        viewBox={`0 0 ${W} ${Hh}`}
        style={{ width: '100%', maxWidth: 1000, height: 'auto' }}
        role="img"
        aria-label={paneLabel}
        data-testid="f46-svg"
      >
        {[0, 0.25, 0.5, 0.75, 1].map((f) => {
          const val = (yMax / 1.08) * f;
          const y = sy(val);
          return (
            <g key={f}>
              <line x1={L} x2={W - R} y1={y} y2={y} stroke="var(--track)" />
              <text x={L - 4} y={y + 3} textAnchor="end">
                {nf0(val)}
              </text>
            </g>
          );
        })}

        {mode !== 'cum'
          ? buckets.map((b) => {
              const cx = sx(b.day);
              const hPv = Math.max(0, Hh - B - sy(b.perPv));
              const hEv = b.perEv != null ? Math.max(0, Hh - B - sy(b.perEv)) : 0;
              return (
                <g key={`p-${b.idx}`}>
                  <rect
                    x={cx - barW}
                    y={Hh - B - hPv}
                    width={barW * 0.9}
                    height={hPv}
                    fill="var(--ok)"
                    opacity={mode === 'both' ? 0.22 : 0.65}
                    data-testid={`f46-per-pv-${b.idx}`}
                  />
                  {b.perEv != null ? (
                    <rect
                      x={cx}
                      y={Hh - B - hEv}
                      width={barW * 0.9}
                      height={hEv}
                      fill="var(--bad)"
                      opacity={mode === 'both' ? 0.3 : 0.8}
                      data-testid={`f46-per-ev-${b.idx}`}
                    />
                  ) : null}
                </g>
              );
            })
          : null}

        {mode !== 'per' ? (
          <>
            <polyline points={pvLine} fill="none" stroke="var(--ok)" strokeWidth="2.2" data-testid="f46-bcws-line" />
            {mergedSeries.length >= 2 ? (
              <polyline points={lineOf('bcwp')} fill="none" stroke="var(--bad)" strokeWidth="2.2" data-testid="f46-bcwp-line" />
            ) : null}
            {hasAcSeries ? (
              <polyline points={lineOf('acwp')} fill="none" stroke="var(--accent)" strokeWidth="2" data-testid="f46-acwp-line" />
            ) : null}
            {mergedSeries.map((s, i) => (
              <g key={i}>
                <circle cx={sx(s.dd)} cy={sy(s.bcwp)} r="3.2" fill="var(--bad)" data-testid={s.dd === dd ? 'f46-bcwp-now' : undefined} />
                {s.acwp != null && s.acwp > 0 ? (
                  <circle cx={sx(s.dd)} cy={sy(s.acwp)} r="3" fill="var(--accent)" data-testid={s.dd === dd ? 'f46-acwp-now' : undefined} />
                ) : null}
              </g>
            ))}
          </>
        ) : null}

        <line x1={sx(dd)} x2={sx(dd)} y1={8} y2={Hh - B} stroke="var(--ink)" strokeDasharray="4 3" data-testid="f46-dd-line" />
        <text x={Math.min(W - 64, sx(dd) + 4)} y={16}>
          {dmy(isoOfDay(dd, startDate))}
        </text>
        <text x={L} y={Hh - 8}>
          {dmy(startDate)}
        </text>
        <text x={W - R} y={Hh - 8} textAnchor="end">
          {dmy(isoOfDay(tMax, startDate))}
        </text>
      </svg>
      <div className="c8-legend">
        <span><i style={{ background: 'var(--accent)' }} />ACWP (AC)</span>
        <span><i style={{ background: 'var(--bad)' }} />BCWP (EV)</span>
        <span><i style={{ background: 'var(--ok)' }} />BCWS (PV)</span>
        <span><i style={{ background: 'var(--ink)' }} />{dataDateLabel}</span>
      </div>
    </div>
  );
}
