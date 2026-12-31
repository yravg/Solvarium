import React, { useMemo, useState } from 'react';
import {
  computeBaselineVarianceRows,
  computeFullBaselineEvm,
  type BaselineSlotKey,
  type SCurveBucket,
} from '../../analysis/baselines/baselineSync.ts';
import { moneyText } from '../../util/money.ts';

export interface F209ComparePanelProps {
  project: Record<string, any>;
  startIso?: string;
  initialSlot?: BaselineSlotKey;
}

const COMPARE_SLOTS: Array<{ key: BaselineSlotKey; label: string }> = [
  { key: 'primary', label: 'Primary (BL1)' },
  { key: 'secondary', label: 'Secondary (BL2)' },
  { key: 'tertiary', label: 'Tertiary (BL3)' },
  { key: 'project', label: 'Project Baseline' },
];

// MONEY-01: the one on-screen money notation (util/money.ts); the panel threads the project's currency code through every amount.
const fmtMoney = (v: number | null | undefined, cur = ''): string => moneyText(v, cur);

const fmtIdx = (v: number | null | undefined): string => (v == null || !Number.isFinite(v) ? '—' : v.toFixed(2));

const fmtDays = (v: number): string => (v > 0 ? `+${v}d` : `${v}d`);

function MiniSCurve({ buckets, mode, cur = '' }: { buckets: SCurveBucket[]; mode: 'cum' | 'per' | 'both'; cur?: string }) {
  const W = 680;
  const H = 188;
  const L = 54;
  const R = 14;
  const T = 14;
  const B = 24;
  const plotW = W - L - R;
  const plotH = H - T - B;
  const n = Math.max(1, buckets.length - 1);
  const maxCum = Math.max(1, ...buckets.map((b) => Math.max(b.cumPv, b.cumEv ?? 0, b.cumAc ?? 0)));
  const maxPer = Math.max(1, ...buckets.map((b) => Math.max(b.perPv, b.perEv ?? 0, b.perAc ?? 0)));
  const yMax = mode === 'per' ? maxPer * 1.12 : maxCum * 1.08;
  const xAt = (i: number) => L + (plotW * i) / n;
  const yAt = (v: number) => T + plotH - (plotH * Math.max(0, v)) / yMax;

  const pvPts = buckets.map((b, i) => `${xAt(i).toFixed(1)},${yAt(b.cumPv).toFixed(1)}`).join(' ');
  const evBuckets = buckets.filter((b) => b.cumEv != null);
  const evPts = evBuckets.map((b) => `${xAt(b.index).toFixed(1)},${yAt(b.cumEv ?? 0).toFixed(1)}`).join(' ');
  const acBuckets = buckets.filter((b) => b.cumAc != null);
  const acPts = acBuckets.map((b) => `${xAt(b.index).toFixed(1)},${yAt(b.cumAc ?? 0).toFixed(1)}`).join(' ');
  const barW = Math.max(6, Math.min(20, plotW / (buckets.length * 2.8)));

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      style={{ width: '100%', maxWidth: 960, height: 'auto', display: 'block' }}
      role="img"
      aria-label="Baseline EVM S-Curve"
      data-testid="f209-scurve-svg"
    >
      {[0, 0.5, 1].map((f) => {
        const val = yMax * f;
        const y = yAt(val);
        return (
          <g key={f}>
            <line x1={L} x2={W - R} y1={y} y2={y} stroke="var(--line)" strokeDasharray="3 3" />
            <text x={L - 6} y={y + 3} textAnchor="end" fill="var(--muted)">
              {fmtMoney(val, cur)}
            </text>
          </g>
        );
      })}
      {mode !== 'cum'
        ? buckets.map((b) => {
            const cx = xAt(b.index);
            const hPv = Math.max(0, plotH - (yAt(b.perPv) - T));
            const hEv = b.perEv != null ? Math.max(0, plotH - (yAt(b.perEv) - T)) : 0;
            return (
              <g key={`bar-${b.index}`}>
                <rect
                  x={cx - barW}
                  y={T + plotH - hPv}
                  width={barW * 0.9}
                  height={hPv}
                  fill="var(--ok)"
                  opacity={mode === 'both' ? 0.28 : 0.65}
                  data-testid={`f209-per-pv-${b.index}`}
                />
                {b.perEv != null ? (
                  <rect
                    x={cx}
                    y={T + plotH - hEv}
                    width={barW * 0.9}
                    height={hEv}
                    fill="var(--accent)"
                    opacity={mode === 'both' ? 0.4 : 0.85}
                    data-testid={`f209-per-ev-${b.index}`}
                  />
                ) : null}
              </g>
            );
          })
        : null}
      {mode !== 'per' ? (
        <>
          <polyline points={pvPts} fill="none" stroke="var(--ok)" strokeWidth="2.2" data-testid="f209-cum-pv" />
          {evBuckets.length >= 2 ? (
            <polyline points={evPts} fill="none" stroke="var(--accent)" strokeWidth="2.4" data-testid="f209-cum-ev" />
          ) : null}
          {acBuckets.length >= 2 ? (
            <polyline points={acPts} fill="none" stroke="var(--bad)" strokeWidth="2" strokeDasharray="5 3" data-testid="f209-cum-ac" />
          ) : null}
          {evBuckets.map((b) => (
            <circle key={`ev-${b.index}`} cx={xAt(b.index)} cy={yAt(b.cumEv ?? 0)} r="3.2" fill="var(--accent)" />
          ))}
          {acBuckets.map((b) => (
            <circle key={`ac-${b.index}`} cx={xAt(b.index)} cy={yAt(b.cumAc ?? 0)} r="2.8" fill="var(--bad)" />
          ))}
        </>
      ) : null}
      {buckets
        .filter((_, i) => i % 2 === 0 || i === n)
        .map((b) => (
          <text key={`lbl-${b.index}`} x={xAt(b.index)} y={H - 6} textAnchor="middle" fill="var(--muted)">
            {b.label}
          </text>
        ))}
    </svg>
  );
}

export default function F209ComparePanel({ project, startIso = '2026-06-15', initialSlot = 'primary' }: F209ComparePanelProps) {
  const cur = String((project && (project as any).currency) || '');
  const [slot, setSlot] = useState<BaselineSlotKey>(initialSlot);
  const [curveMode, setCurveMode] = useState<'cum' | 'per' | 'both'>('both');

  const variance = useMemo(() => computeBaselineVarianceRows(project, slot, startIso), [project, slot, startIso]);
  const evm = useMemo(() => computeFullBaselineEvm(project, slot), [project, slot]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }} data-testid="f209-compare-panel">
      <section className="p6w2-card">
        <div className="p6w2-ctitle">
          <span>Baseline Variance &amp; EVM Tie-Out</span>
          <div className="p6w2-acts">
            <select
              aria-label="Compare baseline slot"
              value={slot}
              onChange={(e) => setSlot(e.target.value as BaselineSlotKey)}
              data-testid="f209-compare-slot"
            >
              {COMPARE_SLOTS.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.label}
                </option>
              ))}
            </select>
            <div style={{ display: 'inline-flex', gap: 4 }}>
              {(['cum', 'per', 'both'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  className={'btn sm' + (curveMode === m ? ' pri' : '')}
                  onClick={() => setCurveMode(m)}
                  data-testid={`f209-curve-mode-${m}`}
                >
                  {m === 'cum' ? 'Cumulative' : m === 'per' ? 'Periodic' : 'Both'}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="p6w2-grid2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))' }} data-testid="f209-evm-kpis">
          <div className="p6w2-kpi"><span>BAC</span><b data-testid="f209-kpi-bac">{fmtMoney(evm.bac, cur)}</b><small>{evm.baselineId || 'Current'}</small></div>
          <div className="p6w2-kpi"><span>PV (BCWS)</span><b data-testid="f209-kpi-pv">{fmtMoney(evm.bcws, cur)}</b><small>{`SV ${fmtMoney(evm.sv, cur)}`}</small></div>
          <div className="p6w2-kpi"><span>EV (BCWP)</span><b data-testid="f209-kpi-ev">{fmtMoney(evm.bcwp, cur)}</b><small>{`SPI ${fmtIdx(evm.spi)}`}</small></div>
          <div className="p6w2-kpi"><span>AC (ACWP)</span><b data-testid="f209-kpi-ac">{evm.hasActualCost ? fmtMoney(evm.acwp, cur) : '—'}</b><small>{`CPI ${fmtIdx(evm.cpi)}`}</small></div>
          <div className="p6w2-kpi"><span>EAC / ETC</span><b data-testid="f209-kpi-eac">{fmtMoney(evm.eac, cur)}</b><small>{`ETC ${fmtMoney(evm.etc, cur)}`}</small></div>
          <div className="p6w2-kpi"><span>VAC / CV</span><b data-testid="f209-kpi-vac">{fmtMoney(evm.vac, cur)}</b><small>{`CV ${fmtMoney(evm.cv, cur)}`}</small></div>
        </div>

        <div style={{ marginTop: 8 }}>
          <MiniSCurve buckets={evm.scurve} mode={curveMode} cur={cur} />
        </div>
      </section>

      <section className="p6w2-card" data-testid="f209-variance-section">
        <div className="p6w2-ctitle">
          <span>{variance.baseline ? `Activity Variance vs ${variance.baseline.id} (${variance.baseline.name})` : 'No baseline assigned to this slot'}</span>
          <span className="p6w2-pill">{`${variance.rows.length} activities`}</span>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table className="p6w2-tbl" data-testid="f209-variance-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Activity</th>
                <th>BL Start</th>
                <th>BL Finish</th>
                <th>Cur Start</th>
                <th>Cur Finish</th>
                <th className="p6w2-num">Start Var</th>
                <th className="p6w2-num">Finish Var</th>
              </tr>
            </thead>
            <tbody>
              {variance.rows.length === 0 ? (
                <tr>
                  <td colSpan={8}>Capture and assign a baseline to compare Start / Finish variance.</td>
                </tr>
              ) : (
                variance.rows.map((r) => (
                  <tr key={r.id} data-testid={`f209-var-row-${r.id}`}>
                    <td className="p6w2-mono">{r.id}</td>
                    <td>{r.name}</td>
                    <td className="p6w2-mono">{r.blStartIso}</td>
                    <td className="p6w2-mono">{r.blFinishIso}</td>
                    <td className="p6w2-mono">{r.curStartIso}</td>
                    <td className="p6w2-mono">{r.curFinishIso}</td>
                    <td className="p6w2-num p6w2-mono" data-testid={`f209-svar-${r.id}`}>{fmtDays(r.startVarDays)}</td>
                    <td className="p6w2-num p6w2-mono" data-testid={`f209-fvar-${r.id}`}>
                      <span className={'p6w2-pill ' + (r.finishVarDays > 0 ? 'bad' : 'ok')}>{fmtDays(r.finishVarDays)}</span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
