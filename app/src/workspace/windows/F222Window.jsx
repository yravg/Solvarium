import React, { useState, useMemo } from 'react';
import { useAppRev } from './c08kit.jsx';
import { Chip, Btn, Sec, Kpi, Tabs } from './c07kit.jsx';
import {
  SOLAR_VBP_GOLDEN,
  computeSdpmLifecycleState,
  hydrateValueSpec,
} from '../../analysis/value/valueFunction.js';

const fmtMoney = (n) => {
  const v = Number(n) || 0;
  const sign = v < 0 ? '-' : '';
  const abs = Math.abs(v);
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${sign}$${Math.round(abs / 1e3)}k`;
  return `${sign}$${Math.round(abs)}`;
};

const fmtSigned = (n) => {
  const v = Number(n) || 0;
  return (v > 0 ? '+' : '') + fmtMoney(v);
};

function ValueGaugeSvg({ angle, zone, deltaV }) {
  const rad = ((angle - 90) * Math.PI) / 180;
  const nx = 110 + Math.cos(rad) * 62;
  const ny = 100 + Math.sin(rad) * 62;
  return (
    <svg viewBox="0 0 220 120" width="220" height="120" role="img" aria-label="Value Creation vs Destruction Gauge" data-testid="f222-value-gauge">
      <path d="M 30 100 A 80 80 0 0 1 82 25" fill="none" stroke="var(--bad)" strokeWidth="14" strokeLinecap="round" />
      <path d="M 86 23 A 80 80 0 0 1 134 23" fill="none" stroke="var(--muted)" strokeWidth="14" strokeLinecap="round" />
      <path d="M 138 25 A 80 80 0 0 1 190 100" fill="none" stroke="var(--ok)" strokeWidth="14" strokeLinecap="round" />
      <line x1="110" y1="100" x2={nx} y2={ny} stroke="var(--text)" strokeWidth="3" strokeLinecap="round" />
      <circle cx="110" cy="100" r="5" fill="var(--text)" />
      <text x="110" y="116" textAnchor="middle" fontSize="11" fill="var(--text)">{`${zone.toUpperCase()} · ${fmtSigned(deltaV)}`}</text>
    </svg>
  );
}

function NpvDistSvg({ bins, p50V, p80V }) {
  const maxC = Math.max(1, ...bins.map((b) => b.count));
  return (
    <svg viewBox="0 0 280 120" width="280" height="120" role="img" aria-label="Project Value NPV Distribution" data-testid="f222-npv-curve">
      {bins.map((b, i) => {
        const h = Math.max(4, Math.round((b.count / maxC) * 78));
        const x = 14 + i * 21;
        const y = 94 - h;
        return <rect key={b.idx} x={x} y={y} width="17" height={h} rx="2" fill="var(--accent)" opacity="0.82" />;
      })}
      <line x1="14" y1="95" x2="266" y2="95" stroke="var(--line)" strokeWidth="1" />
      <text x="14" y="111" fontSize="10" fill="var(--muted)">{`P80: ${fmtMoney(p80V)}`}</text>
      <text x="266" y="111" textAnchor="end" fontSize="10" fill="var(--text)">{`P50: ${fmtMoney(p50V)}`}</text>
    </svg>
  );
}

function FeverChartSvg({ points }) {
  const coords = points.map((pt) => {
    const x = 24 + Math.min(100, Math.max(0, pt.scopePct)) * 2.2;
    const y = 100 - Math.min(120, Math.max(0, pt.bufferPct)) * 0.72;
    return { ...pt, x, y };
  });
  const poly = coords.map((c) => `${c.x},${c.y}`).join(' ');
  return (
    <svg viewBox="0 0 260 120" width="260" height="120" role="img" aria-label="SDPM Fever Chart" data-testid="f222-fever-chart">
      <rect x="24" y="14" width="220" height="28" fill="var(--bad)" opacity="0.16" />
      <rect x="24" y="42" width="220" height="29" fill="var(--warn)" opacity="0.18" />
      <rect x="24" y="71" width="220" height="29" fill="var(--ok)" opacity="0.16" />
      <polyline fill="none" stroke="var(--accent)" strokeWidth="2.5" points={poly} />
      {coords.map((c) => (
        <g key={c.period}>
          <circle cx={c.x} cy={c.y} r="4" fill="var(--text)" />
          <text x={c.x} y={Math.max(12, c.y - 6)} textAnchor="middle" fontSize="9" fill="var(--text)">{c.period}</text>
        </g>
      ))}
      <text x="134" y="115" textAnchor="middle" fontSize="10" fill="var(--muted)">Scope Done (%) vs Buffer Consumed (%)</text>
    </svg>
  );
}

export default function F222Window({ api, props }) {
  useAppRev(api);
  const project = api.project() || { name: 'Schedule', activities: [] };
  const cpm = api.cpm ? api.cpm() : null;
  const locked = api.role && api.role() === 'viewer';
  const savedExt = (api.ext && api.ext('F222')) || {};
  const initSpec = hydrateValueSpec(project, savedExt);

  const [stage, setStage] = useState((props && props.stage) || 's1_tender');
  const [projection, setProjection] = useState(initSpec.projection || 'joint');
  const [valuePerDay, setValuePerDay] = useState(initSpec.valuePerDay);
  const [confidence, setConfidence] = useState(Math.round(initSpec.targetConfidence * 100));
  const [selectedBranchId, setSelectedBranchId] = useState('B1_CrashTopPDrag');
  const [banner, setBanner] = useState('');

  const life = useMemo(
    () => computeSdpmLifecycleState(project, cpm, {
      ...savedExt,
      projection,
      valuePerDay: Number(valuePerDay) || 250000,
      targetConfidence: Math.max(0.5, Math.min(0.95, Number(confidence) / 100)),
    }),
    [project, cpm, savedExt, projection, valuePerDay, confidence]
  );

  const activeBranch = life.opt.branches.find((b) => b.id === selectedBranchId) || life.opt.best;

  const onLockBaseline = () => {
    if (locked || !api.setExt) return;
    const nextExt = {
      ...savedExt,
      projection,
      valuePerDay: Number(valuePerDay) || 250000,
      targetConfidence: Number(confidence) / 100,
      baselineFinishWd: life.evalNow.finishWd,
      targetFinishWd: life.dist.targetWd,
    };
    api.setExt('F222', nextExt, 'Lock SDPM Targets & Value per Day');
    setBanner(`Locked Baseline ${life.evalNow.finishWd} wd, Fixed Target ${life.dist.targetWd} wd, and Vd ${fmtMoney(nextExt.valuePerDay)}/day.`);
  };

  return (
    <div className="c7" data-testid="f222" data-screen="S01" data-feature="SDV07">
      <div className="c7-head">
        <span className="c7-title">Value &amp; SDPM Lifecycle</span>
        <span className="c7-sub">{`${project.name || 'Project'} · One Project Value Function`}</span>
        <span className="c7-grow" />
        <Chip kind="info" testid="f222-badge">F222 · SDV01..14</Chip>
        <Btn onClick={() => api.open && api.open('F80')} data-testid="f222-open-f80" data-feature="SDV15">What-If Studio (F80)</Btn>
        <Btn onClick={() => api.open && api.open('F192')} data-testid="f222-open-f192" data-feature="SDV16">Pareto (F192)</Btn>
      </div>

      <Tabs
        tabs={life.stages.map((s) => [s.id, `${s.label} (${s.badge})`])}
        value={stage}
        onChange={setStage}
        testid="f222-stage-rail"
      />

      <div className="c7-row" style={{ padding: '6px 12px', gap: 10, flexWrap: 'wrap', borderBottom: '1px solid var(--line)' }} data-feature="SDV06">
        <div className="c7-row" style={{ gap: 4 }}>
          {[['client', 'Client (NPV / COD)'], ['contractor', 'Contractor (Margin / LD)'], ['joint', 'Joint Convergence']].map(([k, lbl]) => (
            <Btn key={k} kind={projection === k ? 'primary' : undefined} onClick={() => setProjection(k)} data-testid={'f222-proj-' + k}>{lbl}</Btn>
          ))}
        </div>
        <label className="c7-lab">
          Value / Day (Vd $)
          <input type="number" style={{ width: 108 }} value={valuePerDay} onChange={(e) => setValuePerDay(Number(e.target.value) || 0)} data-testid="f222-vd-input" />
        </label>
        <label className="c7-lab">
          SDPM Confidence ({confidence}%)
          <input type="range" min="50" max="95" step="5" value={confidence} onChange={(e) => setConfidence(Number(e.target.value))} data-testid="f222-conf-slider" />
        </label>
        <span className="c7-grow" />
        <Btn kind="primary" disabled={locked} onClick={onLockBaseline} data-testid="f222-lock-targets" data-feature="SDV09">Lock SDPM Targets &amp; Vd</Btn>
      </div>

      {banner ? <div className="c7-note" data-testid="f222-banner" style={{ padding: '4px 12px' }}>{banner}</div> : null}

      <div className="c7-body">
        <div className="c7-kpis" style={{ marginBottom: 10 }}>
          <Kpi label="Active Projection V" value={fmtMoney(life.evalNow.value)} testid="f222-kpi-value" />
          <Kpi label="Expected E[V]" value={fmtMoney(life.dist.expectedV)} testid="f222-kpi-ev" />
          <Kpi label="Client NPV" value={fmtMoney(life.evalNow.projections.client.npv)} />
          <Kpi label="Contractor Margin" value={fmtMoney(life.evalNow.projections.contractor.margin)} />
          <Kpi label="P(Hit Target)" value={life.dist.pTarget + '%'} testid="f222-kpi-ptarget" />
          <Kpi label="Buffer Used" value={`${life.dist.bufferConsumedPct}% (${life.dist.bufferZone})`} testid="f222-kpi-buffer" />
          <Kpi label="Total pDRAG" value={`${life.impact.totalPDragWd}d (${fmtMoney(life.impact.totalDeltaV)})`} testid="f222-kpi-pdrag" />
        </div>

        {(stage === 's1_tender' || stage === 's2_baseline') ? (
          <div data-testid={'f222-panel-' + stage} data-feature={stage === 's1_tender' ? 'SDV08' : 'SDV09'}>
            <Sec title="One Value Function, Many Projections & Value Needle" testid="f222-sec-projections">
              <div className="c7-row" style={{ gap: 16, flexWrap: 'wrap', alignItems: 'center' }}>
                <ValueGaugeSvg angle={life.evalNow.projections.joint.needleAngle} zone={life.evalNow.projections.joint.needleZone} deltaV={life.evalNow.projections.joint.netDeltaVsBaseline} />
                <NpvDistSvg bins={life.dist.bins} p50V={life.dist.p50V} p80V={life.dist.p80V} />
                <div>
                  <div className="c7-mono">{`Forecast Finish: ${life.evalNow.finishWd} wd · Reserve @ ${confidence}%: ${life.dist.recommendedReserveWd} wd · Target: ${life.dist.targetWd} wd`}</div>
                  <div className="c7-mono">{`Solar VBP Golden Benchmark (Vd=$250k/d): Act A pDRAG=7d -> $1.75M · Act B pDRAG=1d -> $250k`}</div>
                  <div className="c7-mono">{`LD Exposure: ${fmtMoney(life.evalNow.projections.contractor.ldExposure)} · Early Bonus: ${fmtMoney(life.evalNow.projections.contractor.earlyBonus)}`}</div>
                </div>
              </div>
            </Sec>

            <Sec title="Five-Step Activity Value Impact (dVi = pDRAGi x Vd)" testid="f222-sec-pdrag">
              <table className="c7-tbl" data-testid="f222-pdrag-table" data-feature="SDV04">
                <thead>
                  <tr><th>ID</th><th>Activity</th><th>DRAG (d)</th><th>CI</th><th>pDRAG (d)</th><th>Vd ($/d)</th><th>Expected dV ($)</th><th>1d Accel ROI</th><th>Buffer (d)</th></tr>
                </thead>
                <tbody>
                  {life.impact.rows.slice(0, 12).map((r) => (
                    <tr key={r.id} data-testid={'f222-pdrag-row-' + r.id}>
                      <td className="c7-mono">{r.id}</td>
                      <td>{r.name}{r.isValueCritical ? ' ' : null}{r.isValueCritical ? <Chip kind="warn">Value-Critical</Chip> : null}</td>
                      <td className="c7-mono">{r.dragWd}</td>
                      <td className="c7-mono">{r.ci.toFixed(2)}</td>
                      <td className="c7-mono"><b>{r.pDragWd}</b></td>
                      <td className="c7-mono">{fmtMoney(r.valuePerDay)}</td>
                      <td className="c7-mono"><b>{fmtMoney(r.deltaV)}</b></td>
                      <td className="c7-mono">{fmtSigned(r.accelNetRoi)}</td>
                      <td className="c7-mono">{r.bufferShareWd}</td>
                    </tr>
                  ))}
                  {life.impact.rows.length === 0 ? SOLAR_VBP_GOLDEN.activities.map((g) => (
                    <tr key={g.id}>
                      <td className="c7-mono">{g.id}</td>
                      <td>{g.name}</td>
                      <td className="c7-mono">{g.dragWd}</td>
                      <td className="c7-mono">{g.ci.toFixed(2)}</td>
                      <td className="c7-mono">{g.expectedPDrag}</td>
                      <td className="c7-mono">{fmtMoney(SOLAR_VBP_GOLDEN.valuePerDay)}</td>
                      <td className="c7-mono">{fmtMoney(g.expectedDeltaV)}</td>
                      <td className="c7-mono">—</td>
                      <td className="c7-mono">—</td>
                    </tr>
                  )) : null}
                </tbody>
              </table>
            </Sec>
          </div>
        ) : null}

        {stage === 's3_fever' ? (
          <div data-testid="f222-panel-s3_fever" data-feature="SDV10">
            <Sec title="SDPM Execution Fever Chart & NPV Distribution" testid="f222-sec-fever">
              <div className="c7-row" style={{ gap: 16, flexWrap: 'wrap', alignItems: 'center' }}>
                <FeverChartSvg points={life.feverPoints} />
                <NpvDistSvg bins={life.dist.bins} p50V={life.dist.p50V} p80V={life.dist.p80V} />
                <ValueGaugeSvg angle={life.evalNow.projections.joint.needleAngle} zone={life.evalNow.projections.joint.needleZone} deltaV={life.evalNow.projections.joint.netDeltaVsBaseline} />
              </div>
              <table className="c7-tbl" style={{ marginTop: 8 }}>
                <thead><tr><th>Period</th><th>Scope Done (%)</th><th>Buffer Used (%)</th><th>Expected Value E[V]</th></tr></thead>
                <tbody>
                  {life.feverPoints.map((pt) => (
                    <tr key={pt.period}>
                      <td className="c7-mono">{pt.period}</td>
                      <td className="c7-mono">{pt.scopePct}%</td>
                      <td className="c7-mono">{pt.bufferPct}%</td>
                      <td className="c7-mono">{fmtMoney(pt.expectedV)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Sec>
          </div>
        ) : null}

        {stage === 's4_recovery' ? (
          <div data-testid="f222-panel-s4_recovery" data-feature="SDV11">
            <Sec title="Counterfactual What-If & RCPSP-RL Value Recovery Branches" testid="f222-sec-recovery">
              <table className="c7-tbl" data-testid="f222-branches-table">
                <thead>
                  <tr><th>Branch</th><th>Engine</th><th>Finish (wd)</th><th>Extra Cost</th><th>Joint Value V</th><th>Net dV vs BL</th><th>Audit</th><th>Inspect</th></tr>
                </thead>
                <tbody>
                  {life.opt.branches.map((b) => (
                    <tr key={b.id} data-testid={'f222-branch-' + b.id}>
                      <td><b>{b.label}</b></td>
                      <td className="c7-mono">{b.engine}</td>
                      <td className="c7-mono">{b.finishWd}</td>
                      <td className="c7-mono">{fmtMoney(b.extraDirectCost)}</td>
                      <td className="c7-mono"><b>{fmtMoney(b.eval.projections.joint.value)}</b></td>
                      <td className="c7-mono">{fmtSigned(b.diff.deltaV)}</td>
                      <td><Chip kind={b.verified ? 'ok' : 'bad'}>{b.verified ? 'Verified' : 'Fail'}</Chip></td>
                      <td><Btn onClick={() => setSelectedBranchId(b.id)} data-testid={'f222-pick-' + b.id}>Waterfall</Btn></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Sec>

            {activeBranch ? (
              <Sec title={`6-Bar Value Creation / Destruction Waterfall · ${activeBranch.label}`} testid="f222-sec-waterfall" data-feature="SDV17">
                <table className="c7-tbl">
                  <thead><tr><th>Value Driver</th><th>Delta ($)</th><th>Direction</th></tr></thead>
                  <tbody>
                    {activeBranch.diff.bars.map((bar) => (
                      <tr key={bar.key}>
                        <td>{bar.label}</td>
                        <td className="c7-mono">{fmtSigned(bar.delta)}</td>
                        <td><Chip kind={bar.delta > 0 ? 'ok' : (bar.delta < 0 ? 'bad' : 'info')}>{bar.delta > 0 ? 'Creation' : (bar.delta < 0 ? 'Destruction' : 'Neutral')}</Chip></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Sec>
            ) : null}
          </div>
        ) : null}

        {stage === 's5_rfsu' ? (
          <div data-testid="f222-panel-s5_rfsu" data-feature="SDV12">
            <Sec title="Commissioning, COD & RFSU Turnover Readiness Gate" testid="f222-sec-rfsu">
              <table className="c7-tbl">
                <thead><tr><th>Milestone ID</th><th>Name</th><th>Forecast (wd)</th><th>Target (wd)</th><th>Slip (wd)</th><th>Value at Stake</th><th>Gate</th></tr></thead>
                <tbody>
                  {life.milestones.length ? life.milestones.map((m) => (
                    <tr key={m.id} data-testid={'f222-rfsu-' + m.id}>
                      <td className="c7-mono">{m.id}</td>
                      <td>{m.name}</td>
                      <td className="c7-mono">{m.forecastWd}</td>
                      <td className="c7-mono">{m.targetWd}</td>
                      <td className="c7-mono">{m.slipWd}</td>
                      <td className="c7-mono">{fmtMoney(m.valueAtStake)}</td>
                      <td><Chip kind={m.gateStatus === 'Ready' ? 'ok' : (m.gateStatus === 'Watch' ? 'warn' : 'bad')}>{m.gateStatus}</Chip></td>
                    </tr>
                  )) : (
                    <tr><td colSpan={7}>No 0-day milestones tagged yet; project finish forecast is {life.evalNow.finishWd} wd vs target {life.dist.targetWd} wd.</td></tr>
                  )}
                </tbody>
              </table>
            </Sec>
          </div>
        ) : null}

        {stage === 's6_handover' ? (
          <div data-testid="f222-panel-s6_handover" data-feature="SDV13">
            <Sec title={life.handoverDossier.title} testid="f222-sec-handover">
              <table className="c7-tbl">
                <thead><tr><th>Citation</th><th>Engine Source</th><th>Verified Close-Out Statement</th></tr></thead>
                <tbody>
                  {life.handoverDossier.citations.map((c) => (
                    <tr key={c.id} data-testid={'f222-cite-' + c.id}>
                      <td className="c7-mono">{`[${c.id}]`}</td>
                      <td className="c7-mono">{c.source}</td>
                      <td>{c.text}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Sec>
          </div>
        ) : null}
      </div>
    </div>
  );
}
