import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { useAppRev } from './c08kit.tsx';
import { Chip, Btn, Sec, Kpi, Tabs } from './c07kit.tsx';
import { tr, useLocale } from '../../i18n/index.js';
import { createAuditLog } from '../../projects/auditLog.ts';
import { solveRcpspRlJs } from '../../engine/rcpspRl.ts';
import { loadEvents } from '../../analysis/forensics/tia.ts';
import { loadRegister } from '../../analysis/forensics/eot.ts';
import {
  SOLAR_VBP_GOLDEN,
  computeSdpmLifecycleState,
  hydrateValueSpec,
  lockSdpmTargets,
  normalizeProjectForEngine,
} from '../../analysis/value/valueFunction.ts';
import type { WinWindowProps } from './winApi.ts';

const fmtMoney: any = (n: any) => {
  const v: any = Number(n) || 0;
  const sign: any = v < 0 ? '-' : '';
  const abs: any = Math.abs(v);
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${sign}$${Math.round(abs / 1e3)}k`;
  return `${sign}$${Math.round(abs)}`;
};

const fmtSigned: any = (n: any) => {
  const v: any = Number(n) || 0;
  return (v > 0 ? '+' : '') + fmtMoney(v);
};

function ValueGaugeSvg({ angle, zone, deltaV, t }: any) {
  const rad: any = ((angle - 90) * Math.PI) / 180;
  const nx: any = 110 + Math.cos(rad) * 62;
  const ny: any = 100 + Math.sin(rad) * 62;
  return (
    <svg viewBox="0 0 220 120" width="220" height="120" role="img" aria-label={t('ws.vbp.gauge_aria')} data-testid="f222-value-gauge">
      <path d="M 30 100 A 80 80 0 0 1 82 25" fill="none" stroke="var(--bad)" strokeWidth="14" strokeLinecap="round" />
      <path d="M 86 23 A 80 80 0 0 1 134 23" fill="none" stroke="var(--muted)" strokeWidth="14" strokeLinecap="round" />
      <path d="M 138 25 A 80 80 0 0 1 190 100" fill="none" stroke="var(--ok)" strokeWidth="14" strokeLinecap="round" />
      <line x1="110" y1="100" x2={nx} y2={ny} stroke="var(--text)" strokeWidth="3" strokeLinecap="round" />
      <circle cx="110" cy="100" r="5" fill="var(--text)" />
      <text x="110" y="116" textAnchor="middle" fontSize="11" fill="var(--text)">{`${zone.toUpperCase()} · ${fmtSigned(deltaV)}`}</text>
    </svg>
  );
}

function NpvDistSvg({ bins, p50V, p80V, t }: any) {
  const maxC: any = Math.max(1, ...bins.map((b: any) => b.count));
  return (
    <svg viewBox="0 0 280 120" width="280" height="120" role="img" aria-label={t('ws.vbp.npv_aria')} data-testid="f222-npv-curve">
      {bins.map((b: any, i: any) => {
        const h: any = Math.max(4, Math.round((b.count / maxC) * 78));
        const x: any = 14 + i * 21;
        const y: any = 94 - h;
        return <rect key={b.idx} x={x} y={y} width="17" height={h} rx="2" fill="var(--accent)" opacity="0.82" />;
      })}
      <line x1="14" y1="95" x2="266" y2="95" stroke="var(--line)" strokeWidth="1" />
      <text x="14" y="111" fontSize="10" fill="var(--muted)">{`P80: ${fmtMoney(p80V)}`}</text>
      <text x="266" y="111" textAnchor="end" fontSize="10" fill="var(--text)">{`P50: ${fmtMoney(p50V)}`}</text>
    </svg>
  );
}

function FeverChartSvg({ points, t }: any) {
  const coords: any = points.map((pt: any) => {
    const x: any = 24 + Math.min(100, Math.max(0, pt.scopePct)) * 2.2;
    const y: any = 100 - Math.min(120, Math.max(0, pt.bufferPct)) * 0.72;
    return { ...pt, x, y };
  });
  const poly: any = coords.map((c: any) => `${c.x},${c.y}`).join(' ');
  return (
    <svg viewBox="0 0 260 120" width="260" height="120" role="img" aria-label={t('ws.vbp.fever_aria')} data-testid="f222-fever-chart">
      <rect x="24" y="14" width="220" height="28" fill="var(--bad)" opacity="0.16" />
      <rect x="24" y="42" width="220" height="29" fill="var(--warn)" opacity="0.18" />
      <rect x="24" y="71" width="220" height="29" fill="var(--ok)" opacity="0.16" />
      {coords.length > 1 ? <polyline fill="none" stroke="var(--accent)" strokeWidth="2.5" points={poly} /> : null}
      {coords.map((c: any) => (
        <g key={c.period}>
          <circle cx={c.x} cy={c.y} r="4" fill="var(--text)" />
          <text x={c.x} y={Math.max(12, c.y - 6)} textAnchor="middle" fontSize="9" fill="var(--text)">{c.period}</text>
        </g>
      ))}
      <text x="134" y="115" textAnchor="middle" fontSize="10" fill="var(--muted)">{t('ws.vbp.fever_axis')}</text>
    </svg>
  );
}

export default function F222Window({ api, props }: WinWindowProps) {
  useLocale();
  useAppRev(api);
  const t: any = api && api.t ? api.t : tr;
  const app: any = api && api.app ? api.app : null;
  const project: any = (api && api.project && api.project()) || { name: '', activities: [] };
  const cpm: any = api && api.cpm ? api.cpm() : null;
  const locked: any = Boolean(api && api.role && api.role() === 'viewer');

  const rawExt: any = api && api.ext ? api.ext('F222') : null;
  const extKey: any = JSON.stringify(rawExt || null);
  const savedExt: any = useMemo(() => JSON.parse(extKey) || {}, [extKey]);

  const projKey: any = useMemo(() => {
    if (app && typeof app.wsProjectKey === 'function') return String(app.wsProjectKey() || 'default');
    if (app && typeof app.histProjectKey === 'function') return String(app.histProjectKey() || 'default');
    return String(project.id || project.code || project.name || 'default');
  }, [app, project.id, project.code, project.name]);

  const initSpec: any = useMemo(() => hydrateValueSpec(project, savedExt), [project, savedExt]);

  const readSavedStage: any = useCallback(() => {
    if (props && props.stage) return props.stage;
    if (api && typeof api.prefs === 'function') {
      const val: any = api.prefs('F222').get('stage:' + projKey, null);
      if (val) return val;
    }
    return 's1_tender';
  }, [api, projKey, props]);

  const [stage, setStageState] = useState(readSavedStage);
  const [projection, setProjection] = useState(initSpec.projection || 'joint');
  const [valuePerDay, setValuePerDay] = useState(initSpec.valuePerDay);
  const [confidence, setConfidence] = useState(Math.round(initSpec.targetConfidence * 100));
  const [selectedBranchId, setSelectedBranchId] = useState('B1_CrashTopPDrag');
  const [selectedMilestoneId, setSelectedMilestoneId] = useState<any>(null);
  const [versions, setVersions] = useState<any>(null);
  const [banner, setBanner] = useState('');

  useEffect(() => {
    setStageState(readSavedStage());
  }, [projKey, readSavedStage]);

  useEffect(() => {
    setValuePerDay(initSpec.valuePerDay);
    setConfidence(Math.round(initSpec.targetConfidence * 100));
    setProjection(initSpec.projection || 'joint');
  }, [projKey, extKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let cancelled: any = false;
    const active: any = app && typeof app.projActive === 'function' ? app.projActive() : null;
    const cuts: any = active && active.project && Array.isArray(active.project.cutoffs)
      ? [...active.project.cutoffs].sort((a: any, b: any) => String(a.cutoff_date || '').localeCompare(String(b.cutoff_date || '')))
      : [];
    if (cuts.length <= 1 || !app || !app.projApi || typeof app.projApi.loadVersion !== 'function') {
      setVersions(null);
      return () => { cancelled = true; };
    }
    (async () => {
      try {
        const list: any = [];
        for (const c of cuts) {
          const loaded: any = active.cutoff && active.cutoff.id === c.id
            ? { project, startDate: project.startDate }
            : await app.projApi.loadVersion(c.id);
          const verProj: any = loaded && loaded.project;
          if (verProj) {
            list.push({
              id: c.id,
              label: c.label,
              period: c.label,
              cutoffDate: c.cutoff_date,
              startDate: loaded.startDate || verProj.startDate || project.startDate,
              project: verProj,
            });
          }
        }
        if (!cancelled) setVersions(list.length > 1 ? list : null);
      } catch {
        if (!cancelled) setVersions(null);
      }
    })();
    return () => { cancelled = true; };
  }, [app, project, projKey]);

  const handleStageChange: any = useCallback((nextStage: any) => {
    if (!nextStage || nextStage === stage) return;
    const prevStage: any = stage;
    setStageState(nextStage);
    if (api && typeof api.prefs === 'function') {
      api.prefs('F222').set('stage:' + projKey, nextStage);
    }
    const auditProj: any = app && typeof app.histProjectKey === 'function'
      ? app.histProjectKey()
      : (project.code || project.id || project.name || null);
    createAuditLog().append({
      action: 'edit',
      project: auditProj,
      subject: 'F222',
      text: `F222 stage ${prevStage} -> ${nextStage}`,
      before: prevStage,
      after: nextStage,
      changes: [{ id: 'F222', obj: 'F222', field: 'stage', before: prevStage, after: nextStage }],
    });
  }, [api, app, projKey, project.code, project.id, project.name, stage]);

  const rlOut: any = useMemo(() => {
    const acts: any = (project && project.activities) || [];
    const res: any = (project && project.resources) || [];
    if (acts.length < 2 || res.length < 1) return null;
    const normProj: any = normalizeProjectForEngine(project);
    return solveRcpspRlJs(normProj, { seed: 20261218, schedules: 96 });
  }, [project]);

  const forensicData: any = useMemo(() => {
    const active: any = app && typeof app.projActive === 'function' ? app.projActive() : null;
    const cid: any = active && active.cutoff ? active.cutoff.id : null;
    const canLoad: any = Boolean(cid && app && app.projApi && typeof app.projApi.loadRecords === 'function');
    let tiaEvents: any = [];
    let eotRegister: any = null;
    if (canLoad) {
      try { tiaEvents = app.projApi.loadRecords(cid, 'tia-event') || []; } catch { tiaEvents = []; }
      try {
        const ms: any = app.projApi.loadRecords(cid, 'contract-milestone') || [];
        if (ms.length > 0) eotRegister = { milestones: ms };
      } catch { eotRegister = null; }
    }
    if (!tiaEvents.length) {
      try { tiaEvents = loadEvents(projKey) || []; } catch { tiaEvents = []; }
    }
    if (!eotRegister) {
      try { eotRegister = loadRegister(projKey, project, project.startDate); } catch { eotRegister = null; }
    }
    return { tiaEvents, eotRegister };
  }, [app, project, projKey]);

  const parsedVd: any = Number.isFinite(Number(valuePerDay)) ? Math.max(0, Number(valuePerDay)) : 0;
  const parsedConf: any = Math.max(0.5, Math.min(0.95, (Number(confidence) || 75) / 100));

  const life: any = useMemo(
    () => computeSdpmLifecycleState(
      project,
      cpm,
      {
        ...savedExt,
        projection,
        valuePerDay: parsedVd,
        targetConfidence: parsedConf,
      },
      {
        rlOut,
        ...(versions ? { versions } : {}),
        ...(forensicData.tiaEvents.length ? { tiaEvents: forensicData.tiaEvents } : {}),
        ...(forensicData.eotRegister ? { eotRegister: forensicData.eotRegister } : {}),
      }
    ),
    [project, cpm, savedExt, projection, parsedVd, parsedConf, rlOut, versions, forensicData]
  );

  const activeBranch: any = life.opt.branches.find((b: any) => b.id === selectedBranchId) || life.opt.best;
  const activeMilestone: any = life.milestones.find((m: any) => m.id === selectedMilestoneId) || life.milestones[0] || null;
  const canUndo: any = Boolean(app && typeof app.undo === 'function' && ((typeof app.histInfo === 'function' && app.histInfo().undo > 0) || app._undo));

  const onLockBaseline: any = () => {
    if (locked) return;
    const lockedRes: any = lockSdpmTargets(
      project,
      {
        ...savedExt,
        projection,
        valuePerDay: parsedVd,
        targetConfidence: parsedConf,
      },
      { plan: cpm }
    );
    if (!lockedRes.ok) {
      setBanner(String(lockedRes.error || ''));
      return;
    }
    if (api && typeof api.commit === 'function') {
      const r: any = api.commit(lockedRes.project, t('ws.vbp.lock_commit'));
      if (r && r.ok === false) {
        setBanner(String(r.error || ''));
        return;
      }
    } else if (api && typeof api.setExt === 'function') {
      api.setExt('F222', lockedRes.project.ext.F222, t('ws.vbp.lock_commit'));
    }
    setBanner(t('ws.vbp.lock_banner', {
      bl: lockedRes.baselineFinishWd,
      tgt: lockedRes.targetFinishWd,
      blId: lockedRes.provenance.baselineId,
      vd: fmtMoney(parsedVd),
    }));
  };

  const onUndoLock: any = () => {
    if (!locked && app && typeof app.undo === 'function') {
      app.undo();
      setBanner('');
    }
  };

  const onExportDossier: any = () => {
    if (app && typeof app.downloadText === 'function') {
      const baseName: any = (project.code || project.name || 'schedule').replace(/[^\w.-]+/g, '_');
      app.downloadText(`${baseName}-sdpm-handover.md`, life.handoverDossier.handoverDraft, 'text/markdown');
    }
  };

  const projName: any = project.name || t('ws.vbp.project_fb');
  const prov: any = savedExt && savedExt.provenance ? savedExt.provenance : null;

  return (
    <div className="c7" data-testid="f222" data-screen="S01" data-feature="SDV07">
      <div className="c7-head">
        <span className="c7-title">{t('ws.vbp.title')}</span>
        <span className="c7-sub">{t('ws.vbp.sub', { name: projName })}</span>
        <span className="c7-grow" />
        {life.spec.isAssumed ? (
          <Chip kind="warn" testid="f222-assumed-chip">
            {t('ws.vbp.assumed_chip', { fields: life.spec.assumptions.join(', ') })}
          </Chip>
        ) : null}
        <Chip kind="info" testid="f222-badge">{t('ws.vbp.badge')}</Chip>
        <Btn onClick={() => api.open && api.open('F80')} data-testid="f222-open-f80" data-feature="SDV15">{t('ws.vbp.open_f80')}</Btn>
        <Btn onClick={() => api.open && api.open('F192')} data-testid="f222-open-f192" data-feature="SDV16">{t('ws.vbp.open_f192')}</Btn>
      </div>

      <Tabs
        tabs={life.stages.map((s: any) => [s.id, `${t(s.labelKey || 'ws.vbp.stage_s1')} (${t('ws.vbp.badge_' + s.badge)})`])}
        value={stage}
        onChange={handleStageChange}
        testid="f222-stage-rail"
      />

      <div className="c7-row" style={{ padding: '6px 12px', gap: 10, flexWrap: 'wrap', borderBottom: '1px solid var(--line)' }} data-feature="SDV06">
        <div className="c7-row" style={{ gap: 4 }}>
          {[
            ['client', t('ws.vbp.proj_client')],
            ['contractor', t('ws.vbp.proj_contractor')],
            ['joint', t('ws.vbp.proj_joint')],
          ].map(([k, lbl]: any) => (
            <Btn key={k} kind={projection === k ? 'primary' : undefined} onClick={() => setProjection(k)} data-testid={'f222-proj-' + k}>{lbl}</Btn>
          ))}
        </div>
        <label className="c7-lab">
          {t('ws.vbp.vd_label')}
          <input type="number" style={{ width: 108 }} value={valuePerDay} onChange={(e: any) => setValuePerDay(e.target.value === '' ? 0 : Number(e.target.value))} data-testid="f222-vd-input" />
        </label>
        <label className="c7-lab">
          {t('ws.vbp.conf_label', { pct: confidence })}
          <input type="range" min="50" max="95" step="5" value={confidence} onChange={(e: any) => setConfidence(Number(e.target.value))} data-testid="f222-conf-slider" />
        </label>
        <span className="c7-grow" />
        {canUndo ? (
          <Btn disabled={locked} onClick={onUndoLock} data-testid="f222-undo-lock">{t('ws.vbp.undo_btn')}</Btn>
        ) : null}
        <Btn kind="primary" disabled={locked} onClick={onLockBaseline} data-testid="f222-lock-targets" data-feature="SDV09">{t('ws.vbp.lock_btn')}</Btn>
      </div>

      {banner ? <div className="c7-note" data-testid="f222-banner" style={{ padding: '4px 12px' }}>{banner}</div> : null}

      <div className="c7-body">
        <div className="c7-kpis" style={{ marginBottom: 10 }}>
          <Kpi label={t('ws.vbp.kpi_active_v')} value={fmtMoney(life.evalNow.value)} testid="f222-kpi-value" />
          <Kpi label={t('ws.vbp.kpi_ev')} value={fmtMoney(life.dist.expectedV)} testid="f222-kpi-ev" />
          <Kpi label={t('ws.vbp.kpi_client_npv')} value={fmtMoney(life.evalNow.projections.client.npv)} />
          <Kpi label={t('ws.vbp.kpi_margin')} value={fmtMoney(life.evalNow.projections.contractor.margin)} />
          <Kpi label={t('ws.vbp.kpi_ptarget')} value={life.dist.pTarget + '%'} testid="f222-kpi-ptarget" />
          <Kpi label={t('ws.vbp.kpi_buffer')} value={`${life.dist.bufferConsumedPct}% (${life.dist.bufferZone})`} testid="f222-kpi-buffer" />
          <Kpi label={t('ws.vbp.kpi_pdrag')} value={`${life.impact.totalPDragWd}d (${fmtMoney(life.impact.totalDeltaV)})`} testid="f222-kpi-pdrag" />
        </div>

        {(stage === 's1_tender' || stage === 's2_baseline') ? (
          <div data-testid={'f222-panel-' + stage} data-feature={stage === 's1_tender' ? 'SDV08' : 'SDV09'}>
            <Sec title={t('ws.vbp.sec_projections')} testid="f222-sec-projections">
              <div className="c7-row" style={{ gap: 16, flexWrap: 'wrap', alignItems: 'center' }}>
                <ValueGaugeSvg t={t} angle={life.evalNow.projections.joint.needleAngle} zone={life.evalNow.projections.joint.needleZone} deltaV={life.evalNow.projections.joint.netDeltaVsBaseline} />
                <NpvDistSvg t={t} bins={life.dist.bins} p50V={life.dist.p50V} p80V={life.dist.p80V} />
                <div>
                  <div className="c7-mono">{t('ws.vbp.forecast_line', { fin: life.evalNow.finishWd, conf: confidence, res: life.dist.recommendedReserveWd, tgt: life.dist.targetWd })}</div>
                  <div className="c7-mono">{t('ws.vbp.golden_line')}</div>
                  <div className="c7-mono">{t('ws.vbp.ld_line', { ld: fmtMoney(life.evalNow.projections.contractor.ldExposure), bonus: fmtMoney(life.evalNow.projections.contractor.earlyBonus) })}</div>
                  {prov ? (
                    <div className="c7-mono" data-testid="f222-provenance">
                      {t('ws.vbp.prov_line', { blId: prov.baselineId || 'BL', dd: prov.dataDate || 0, prob: prov.prob || confidence, model: prov.model || 'spider' })}
                    </div>
                  ) : null}
                </div>
              </div>
            </Sec>

            <Sec title={t('ws.vbp.sec_pdrag')} testid="f222-sec-pdrag">
              <table className="c7-tbl" data-testid="f222-pdrag-table" data-feature="SDV04">
                <thead>
                  <tr>
                    <th>{t('ws.vbp.col_id')}</th>
                    <th>{t('ws.vbp.col_act')}</th>
                    <th>{t('ws.vbp.col_drag')}</th>
                    <th>{t('ws.vbp.col_ci')}</th>
                    <th>{t('ws.vbp.col_pdrag')}</th>
                    <th>{t('ws.vbp.col_vd')}</th>
                    <th>{t('ws.vbp.col_exp_dv')}</th>
                    <th>{t('ws.vbp.col_accel_roi')}</th>
                    <th>{t('ws.vbp.col_buffer_d')}</th>
                  </tr>
                </thead>
                <tbody>
                  {life.impact.rows.slice(0, 12).map((r: any) => (
                    <tr key={r.id} data-testid={'f222-pdrag-row-' + r.id}>
                      <td className="c7-mono">{r.id}</td>
                      <td>
                        {r.name}
                        {r.isValueCritical ? ' ' : null}
                        {r.isValueCritical ? <Chip kind="warn">{t('ws.vbp.val_crit')}</Chip> : null}
                      </td>
                      <td className="c7-mono">{r.dragWd}</td>
                      <td className="c7-mono">
                        {r.ci.toFixed(2)}
                        {r.ciEstimated ? ' ' : null}
                        {r.ciEstimated ? <Chip kind="info" testid={'f222-ci-est-' + r.id}>{t('ws.vbp.ci_est_tag')}</Chip> : null}
                      </td>
                      <td className="c7-mono"><b>{r.pDragWd}</b></td>
                      <td className="c7-mono">{fmtMoney(r.valuePerDay)}</td>
                      <td className="c7-mono"><b>{fmtMoney(r.deltaV)}</b></td>
                      <td className="c7-mono">{fmtSigned(r.accelNetRoi)}</td>
                      <td className="c7-mono">{r.bufferShareWd}</td>
                    </tr>
                  ))}
                  {life.impact.rows.length === 0 ? SOLAR_VBP_GOLDEN.activities.map((g: any) => (
                    <tr key={g.id}>
                      <td className="c7-mono">{g.id}</td>
                      <td>{g.name}</td>
                      <td className="c7-mono">{g.dragWd}</td>
                      <td className="c7-mono">{g.ci.toFixed(2)}</td>
                      <td className="c7-mono">{g.expectedPDrag}</td>
                      <td className="c7-mono">{fmtMoney(SOLAR_VBP_GOLDEN.valuePerDay)}</td>
                      <td className="c7-mono">{fmtMoney(g.expectedDeltaV)}</td>
                      <td className="c7-mono">{'—'}</td>
                      <td className="c7-mono">{'—'}</td>
                    </tr>
                  )) : null}
                </tbody>
              </table>
            </Sec>
          </div>
        ) : null}

        {stage === 's3_fever' ? (
          <div data-testid="f222-panel-s3_fever" data-feature="SDV10">
            <Sec title={t('ws.vbp.sec_fever')} testid="f222-sec-fever">
              <div className="c7-row" style={{ gap: 16, flexWrap: 'wrap', alignItems: 'center' }}>
                <FeverChartSvg t={t} points={life.feverPoints} />
                <NpvDistSvg t={t} bins={life.dist.bins} p50V={life.dist.p50V} p80V={life.dist.p80V} />
                <ValueGaugeSvg t={t} angle={life.evalNow.projections.joint.needleAngle} zone={life.evalNow.projections.joint.needleZone} deltaV={life.evalNow.projections.joint.netDeltaVsBaseline} />
              </div>
              <table className="c7-tbl" style={{ marginTop: 8 }}>
                <thead>
                  <tr>
                    <th>{t('ws.vbp.col_period')}</th>
                    <th>{t('ws.vbp.col_scope_pct')}</th>
                    <th>{t('ws.vbp.col_buf_pct')}</th>
                    <th>{t('ws.vbp.col_ev')}</th>
                  </tr>
                </thead>
                <tbody>
                  {life.feverPoints.map((pt: any) => (
                    <tr key={pt.period}>
                      <td className="c7-mono">{pt.period}</td>
                      <td className="c7-mono">{pt.scopePct + '%'}</td>
                      <td className="c7-mono">{pt.bufferPct + '%'}</td>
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
            <Sec title={t('ws.vbp.sec_recovery')} testid="f222-sec-recovery">
              <table className="c7-tbl" data-testid="f222-branches-table">
                <thead>
                  <tr>
                    <th>{t('ws.vbp.col_branch')}</th>
                    <th>{t('ws.vbp.col_engine')}</th>
                    <th>{t('ws.vbp.col_finish_wd')}</th>
                    <th>{t('ws.vbp.col_extra_cost')}</th>
                    <th>{t('ws.vbp.col_joint_v')}</th>
                    <th>{t('ws.vbp.col_net_dv')}</th>
                    <th>{t('ws.vbp.col_audit')}</th>
                    <th>{t('ws.vbp.col_inspect')}</th>
                  </tr>
                </thead>
                <tbody>
                  {life.opt.branches.map((b: any) => (
                    <tr key={b.id} data-testid={'f222-branch-' + b.id}>
                      <td><b>{b.label}</b></td>
                      <td className="c7-mono">{b.engine}</td>
                      <td className="c7-mono">{b.finishWd}</td>
                      <td className="c7-mono">{fmtMoney(b.extraDirectCost)}</td>
                      <td className="c7-mono"><b>{fmtMoney(b.eval.projections.joint.value)}</b></td>
                      <td className="c7-mono">{fmtSigned(b.diff.deltaV)}</td>
                      <td><Chip kind={b.verified ? 'ok' : 'bad'}>{b.verified ? t('ws.vbp.verified') : t('ws.vbp.fail')}</Chip></td>
                      <td><Btn onClick={() => setSelectedBranchId(b.id)} data-testid={'f222-pick-' + b.id}>{t('ws.vbp.waterfall_btn')}</Btn></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Sec>

            {activeBranch ? (
              <Sec title={t('ws.vbp.sec_waterfall', { label: activeBranch.label })} testid="f222-sec-waterfall" data-feature="SDV17">
                <table className="c7-tbl">
                  <thead>
                    <tr>
                      <th>{t('ws.vbp.col_driver')}</th>
                      <th>{t('ws.vbp.col_delta')}</th>
                      <th>{t('ws.vbp.col_dir')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeBranch.diff.bars.map((bar: any) => (
                      <tr key={bar.key}>
                        <td>{bar.label}</td>
                        <td className="c7-mono">{fmtSigned(bar.delta)}</td>
                        <td>
                          <Chip kind={bar.delta > 0 ? 'ok' : (bar.delta < 0 ? 'bad' : 'info')}>
                            {bar.delta > 0 ? t('ws.vbp.dir_creation') : (bar.delta < 0 ? t('ws.vbp.dir_destruction') : t('ws.vbp.dir_neutral'))}
                          </Chip>
                        </td>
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
            <Sec title={t('ws.vbp.sec_rfsu')} testid="f222-sec-rfsu">
              <table className="c7-tbl" data-testid="f222-rfsu-table">
                <thead>
                  <tr>
                    <th>{t('ws.vbp.col_ms_id')}</th>
                    <th>{t('ws.vbp.col_name')}</th>
                    <th>{t('ws.vbp.col_fcst_wd')}</th>
                    <th>{t('ws.vbp.col_tgt_wd')}</th>
                    <th>{t('ws.vbp.col_slip_wd')}</th>
                    <th>{t('ws.vbp.col_buf_hrs')}</th>
                    <th>{t('ws.vbp.col_exposure')}</th>
                    <th>{t('ws.vbp.col_gate')}</th>
                    <th>{t('ws.vbp.col_inspect')}</th>
                  </tr>
                </thead>
                <tbody>
                  {life.milestones.length ? life.milestones.map((m: any) => {
                    const isSel: any = activeMilestone && activeMilestone.id === m.id;
                    return (
                      <tr
                        key={m.id}
                        aria-selected={isSel}
                        onClick={() => setSelectedMilestoneId(m.id)}
                        style={{ cursor: 'pointer', background: isSel ? 'var(--card)' : undefined }}
                        data-testid={'f222-rfsu-' + m.id}
                      >
                        <td className="c7-mono">{m.id}</td>
                        <td><b>{m.name}</b></td>
                        <td className="c7-mono">{m.forecastWd}</td>
                        <td className="c7-mono">{m.targetWd}</td>
                        <td className="c7-mono">{m.slipWd}</td>
                        <td className="c7-mono">{m.bufferHours}</td>
                        <td className="c7-mono">{fmtMoney(m.dollarExposure)}</td>
                        <td><Chip kind={m.gateStatus === 'Ready' ? 'ok' : (m.gateStatus === 'Watch' ? 'warn' : 'bad')}>{m.gateStatus}</Chip></td>
                        <td><Btn kind={isSel ? 'primary' : undefined} onClick={() => setSelectedMilestoneId(m.id)} data-testid={'f222-rfsu-pick-' + m.id}>{t('ws.vbp.inspect_ms')}</Btn></td>
                      </tr>
                    );
                  }) : (
                    <tr>
                      <td colSpan={9}>
                        {t('ws.vbp.no_milestones', { fin: life.evalNow.finishWd, tgt: life.dist.targetWd })}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </Sec>

            {activeMilestone ? (
              <Sec title={t('ws.vbp.sec_ms_detail', { id: activeMilestone.id, name: activeMilestone.name })} testid="f222-sec-ms-detail">
                <div className="c7-mono" style={{ marginBottom: 8 }} data-testid="f222-ms-exposure">
                  {t('ws.vbp.ms_summary', {
                    hrs: activeMilestone.bufferHours,
                    wd: activeMilestone.bufferWd,
                    cod: fmtMoney(activeMilestone.valueAtStake),
                    ld: fmtMoney(activeMilestone.ldExposure),
                    tot: fmtMoney(activeMilestone.dollarExposure),
                  })}
                </div>
                <table className="c7-tbl" data-testid="f222-ms-preds-table">
                  <thead>
                    <tr>
                      <th>{t('ws.vbp.col_id')}</th>
                      <th>{t('ws.vbp.col_act')}</th>
                      <th>{t('ws.vbp.col_drag')}</th>
                      <th>{t('ws.vbp.col_ci')}</th>
                      <th>{t('ws.vbp.col_pdrag')}</th>
                      <th>{t('ws.vbp.col_buffer_h')}</th>
                      <th>{t('ws.vbp.col_exp_dv')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeMilestone.drivingPredecessors.length ? activeMilestone.drivingPredecessors.map((pr: any) => (
                      <tr key={pr.id} data-testid={'f222-ms-pred-' + pr.id}>
                        <td className="c7-mono">{pr.id}</td>
                        <td>{pr.name}</td>
                        <td className="c7-mono">{pr.dragWd}</td>
                        <td className="c7-mono">{pr.ci.toFixed(2)}</td>
                        <td className="c7-mono"><b>{pr.pDragWd}</b></td>
                        <td className="c7-mono">{pr.bufferHours}</td>
                        <td className="c7-mono">{fmtMoney(pr.deltaV)}</td>
                      </tr>
                    )) : (
                      <tr><td colSpan={7}>{t('ws.vbp.no_preds')}</td></tr>
                    )}
                  </tbody>
                </table>
              </Sec>
            ) : null}
          </div>
        ) : null}

        {stage === 's6_handover' ? (
          <div data-testid="f222-panel-s6_handover" data-feature="SDV13">
            <Sec title={t('ws.vbp.sec_lifecycle_bridge')} testid="f222-sec-lifecycle">
              <div className="c7-kpis" style={{ marginBottom: 8 }}>
                <Kpi label={t('ws.vbp.kpi_tender_ev0')} value={fmtMoney(life.handoverDossier.lifecycle.tenderEV0)} testid="f222-kpi-tender-ev0" />
                <Kpi label={t('ws.vbp.kpi_locked_bl_v')} value={fmtMoney(life.handoverDossier.lifecycle.lockedBaselineV)} testid="f222-kpi-locked-v" />
                <Kpi label={t('ws.vbp.kpi_final_v')} value={fmtMoney(life.handoverDossier.lifecycle.finalV)} testid="f222-kpi-final-v" />
                <Kpi label={t('ws.vbp.kpi_net_life_dv')} value={fmtSigned(life.handoverDossier.lifecycle.netLifecycleDeltaV)} testid="f222-kpi-life-dv" />
                <Kpi label={t('ws.vbp.kpi_entitlement')} value={fmtMoney(life.delaySplit.totalEntitlementUsd)} testid="f222-kpi-entitlement" />
              </div>
              <table className="c7-tbl" data-testid="f222-lifecycle-bridge">
                <thead>
                  <tr>
                    <th>{t('ws.vbp.col_stage')}</th>
                    <th>{t('ws.vbp.col_finish_wd')}</th>
                    <th>{t('ws.vbp.col_client_npv')}</th>
                    <th>{t('ws.vbp.col_contractor_m')}</th>
                    <th>{t('ws.vbp.col_joint_v')}</th>
                    <th>{t('ws.vbp.col_cite')}</th>
                  </tr>
                </thead>
                <tbody>
                  {life.handoverDossier.lifecycleBridge.map((row: any) => (
                    <tr key={row.stage} data-testid={'f222-bridge-' + row.stage}>
                      <td><b>{t(row.labelKey)}</b></td>
                      <td className="c7-mono">{row.finishWd}</td>
                      <td className="c7-mono">{fmtMoney(row.clientNpv)}</td>
                      <td className="c7-mono">{fmtMoney(row.contractorMargin)}</td>
                      <td className="c7-mono"><b>{fmtMoney(row.jointValue)}</b></td>
                      <td className="c7-mono">{row.cite}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Sec>

            <Sec
              title={t('ws.vbp.sec_delay_split')}
              testid="f222-sec-delay-split"
              right={(
                <div className="c7-row" style={{ gap: 6 }}>
                  <Btn onClick={() => api.open && api.open('F112')} data-testid="f222-open-f112">{t('ws.vbp.open_f112')}</Btn>
                  <Btn onClick={() => api.open && api.open('F113')} data-testid="f222-open-f113">{t('ws.vbp.open_f113')}</Btn>
                </div>
              )}
            >
              <div className="c7-mono" style={{ marginBottom: 8 }} data-testid="f222-eot-summary">
                {t('ws.vbp.eot_summary', {
                  f112: life.delaySplit.methods.f112,
                  f113: life.delaySplit.methods.f113,
                  claimed: life.delaySplit.eotClaimedWd,
                  awarded: life.delaySplit.eotAwardedWd,
                  tgt: life.delaySplit.effectiveTargetWd,
                })}
              </div>
              <table className="c7-tbl" data-testid="f222-delay-split-table">
                <thead>
                  <tr>
                    <th>{t('ws.vbp.col_delay_cat')}</th>
                    <th>{t('ws.vbp.col_days_wd')}</th>
                    <th>{t('ws.vbp.col_fin_impact')}</th>
                    <th>{t('ws.vbp.col_method')}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr data-testid="f222-delay-gross">
                    <td><b>{t('ws.vbp.delay_gross')}</b></td>
                    <td className="c7-mono"><b>{life.delaySplit.grossDelayWd}</b></td>
                    <td className="c7-mono">{fmtMoney(-life.delaySplit.grossLdExposure)}</td>
                    <td className="c7-mono">{life.delaySplit.methods.f112}</td>
                  </tr>
                  <tr data-testid="f222-delay-exc-comp">
                    <td>{t('ws.vbp.delay_exc_comp')}</td>
                    <td className="c7-mono">{life.delaySplit.excusableCompensableWd}</td>
                    <td className="c7-mono">{fmtSigned(life.delaySplit.prolongationRecoveryUsd)}</td>
                    <td className="c7-mono">{life.delaySplit.methods.f113}</td>
                  </tr>
                  <tr data-testid="f222-delay-exc-noncomp">
                    <td>{t('ws.vbp.delay_exc_noncomp', { conc: life.delaySplit.concurrentWd })}</td>
                    <td className="c7-mono">{life.delaySplit.excusableNonCompensableWd}</td>
                    <td className="c7-mono">{fmtSigned(life.delaySplit.ldReliefUsd)}</td>
                    <td className="c7-mono">{life.delaySplit.methods.window}</td>
                  </tr>
                  <tr data-testid="f222-delay-nonexc">
                    <td>{t('ws.vbp.delay_nonexc')}</td>
                    <td className="c7-mono">{life.delaySplit.nonExcusableWd}</td>
                    <td className="c7-mono">{fmtMoney(-life.delaySplit.adjustedLdExposure)}</td>
                    <td className="c7-mono">{life.delaySplit.methods.eot}</td>
                  </tr>
                </tbody>
              </table>
              {life.delaySplit.tiaRows.length > 0 ? (
                <table className="c7-tbl" style={{ marginTop: 8 }} data-testid="f222-tia-events-table">
                  <thead>
                    <tr>
                      <th>{t('ws.vbp.col_id')}</th>
                      <th>{t('ws.vbp.col_event')}</th>
                      <th>{t('ws.vbp.col_party')}</th>
                      <th>{t('ws.vbp.col_window')}</th>
                      <th>{t('ws.vbp.col_impact_wd')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {life.delaySplit.tiaRows.map((ev: any) => (
                      <tr key={ev.id} data-testid={'f222-tia-row-' + ev.id}>
                        <td className="c7-mono">{ev.id}</td>
                        <td>{ev.title}</td>
                        <td><Chip kind={ev.party === 'employer' ? 'ok' : (ev.party === 'neutral' ? 'info' : 'warn')}>{t('ws.vbp.party_' + ev.party)}</Chip></td>
                        <td className="c7-mono">{ev.windowLabel}</td>
                        <td className="c7-mono"><b>{ev.impactWd}</b></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : null}
            </Sec>

            <Sec
              title={t('ws.vbp.sec_dossier_title', { name: projName })}
              testid="f222-sec-handover"
              right={app && typeof app.downloadText === 'function' ? (
                <Btn onClick={onExportDossier} data-testid="f222-export-dossier">{t('ws.vbp.export_dossier')}</Btn>
              ) : null}
            >
              <table className="c7-tbl">
                <thead>
                  <tr>
                    <th>{t('ws.vbp.col_cite')}</th>
                    <th>{t('ws.vbp.col_src')}</th>
                    <th>{t('ws.vbp.col_stmt')}</th>
                  </tr>
                </thead>
                <tbody>
                  {life.handoverDossier.citations.map((c: any) => (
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
