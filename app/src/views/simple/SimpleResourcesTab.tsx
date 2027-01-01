import { useEffect, useMemo, useState } from 'react';
import { buildCalendarWeekLoad, compareMitigations } from '../../workspace/logic/simpleMitigation.ts';
import { moneyText } from '../../util/money.ts';
import { L } from './simpleLabels.ts';
import './simple-workflows.css';

export interface SimpleResourcesTabProps {
  project: any;
  cpm: any;
  startISO?: string;
  schedule: any;
  order?: any;
  onUpdateCap: (resId: string, cap: number) => void;
  onAssignResource: (actId: string, resId: string, units: number) => void;
  onLevelWasm?: () => void | Promise<void>;
  onApplyLeveled?: (leveledCpm: any) => void;
  onUndo?: () => void;
  onAskSkedy?: (cmd: string, context: string) => void;
}

// MONEY-01: cost deltas render through the canonical money notation (util/money.ts)
// - the project's currency code labels the amount, grouped digits, fixed decimals.
function fmtCostDelta(n: unknown, cur: string): string {
  return moneyText(n == null || Number(n) === 0 ? 0 : +Number(n), cur);
}

export default function SimpleResourcesTab({
  project, cpm, startISO = '2026-06-15', schedule, order,
  onUpdateCap, onAssignResource, onLevelWasm, onApplyLeveled, onUndo, onAskSkedy,
}: SimpleResourcesTabProps) {
  const resources: any[] = (project && project.resources) || [];
  // MONEY-01: canonical money notation keyed on the project's currency code.
  const cur = String((project && (project as any).currency) || '');
  const acts: any[] = (project && project.activities) || [];
  const [selRes, setSelRes] = useState<string>(resources[0] ? resources[0].id : '');
  const [selWeek, setSelWeek] = useState<any>(null);
  const [assignAct, setAssignAct] = useState<string>(acts[0] ? acts[0].id : '');
  const [assignUnits, setAssignUnits] = useState('4');
  const [mitigation, setMitigation] = useState<any>(null);
  const [mitBusy, setMitBusy] = useState(false);
  const [previewLevel, setPreviewLevel] = useState<any>(null);
  const [lastAction, setLastAction] = useState('');

  const weekLoad = useMemo(() => buildCalendarWeekLoad(project, cpm, startISO), [project, cpm, startISO]);
  const resStats: any[] = weekLoad.byResource;
  const activeId: string = resStats.some((r) => r.id === selRes)
    ? selRes
    : ((weekLoad.topBottleneck && weekLoad.topBottleneck.resId) || (resStats[0] ? resStats[0].id : ''));
  const activeStat = resStats.find((r) => r.id === activeId) || resStats[0] || null;
  const activeRes = resources.find((r) => r.id === activeId) || null;
  const topAlert = weekLoad.topBottleneck;

  const overloadedResCount = resStats.filter((r) => r.overWeeks > 0).length;
  const totalAffected = new Set(acts.filter((a) => Object.values(a.req || {}).some((u: any) => u > 0)).map((a) => a.id)).size;

  useEffect(() => {
    setSelWeek(null);
    setPreviewLevel(null);
  }, [activeId, project]);

  useEffect(() => {
    let cancelled = false;
    if (!project || !activeStat) { setMitigation(null); return undefined; }
    setMitBusy(true);
    compareMitigations(project, cpm, schedule, activeStat.id, Math.max(1, activeStat.suggestedAdd || 2), startISO, order)
      .then((res: any) => { if (!cancelled) { setMitigation(res); setMitBusy(false); } })
      .catch(() => { if (!cancelled) setMitBusy(false); });
    return () => { cancelled = true; };
  }, [project, cpm, schedule, activeStat, startISO, order]);

  const handleApplyAddCrew = () => {
    if (!mitigation || !mitigation.optionAddCrew) return;
    onUpdateCap(mitigation.resId, mitigation.optionAddCrew.nextCap);
    setLastAction(mitigation.optionAddCrew.label);
  };

  const handlePreviewLevelled = async () => {
    if (mitigation && mitigation.optionLevel && mitigation.optionLevel.leveledCpm) {
      setPreviewLevel(mitigation.optionLevel);
      return;
    }
    if (onLevelWasm) await onLevelWasm();
  };

  const handleApplyLevelled = () => {
    if (!previewLevel || !previewLevel.leveledCpm) return;
    if (typeof onApplyLeveled === 'function') {
      onApplyLeveled(previewLevel.leveledCpm);
      setLastAction(L.crewLeveledMsg);
      setPreviewLevel(null);
    } else if (onLevelWasm) {
      onLevelWasm();
    }
  };

  const handleUndoMitigation = () => {
    if (typeof onUndo === 'function') onUndo();
    setLastAction('');
    setPreviewLevel(null);
  };

  return (
    <div className="smw-scroll" data-screen="S10" data-testid="smw-resources-tab">
      <div className="smw-bar" style={{ border: '1px solid var(--line-2)', borderRadius: 'var(--radius-m)' }}>
        <span style={{ fontWeight: 600 }}>{L.resHead}</span>
        <span style={{ marginLeft: 'auto', display: 'inline-flex', gap: 6, flexWrap: 'wrap' }}>
          {lastAction && typeof onUndo === 'function' ? (
            <button type="button" className="smw-btn sm" data-testid="smw-mitigation-undo-btn" onClick={handleUndoMitigation}>
              {L.crewUndoLast}
            </button>
          ) : null}
          {typeof onAskSkedy === 'function' ? (
            <button
              type="button"
              className="smw-btn sm"
              data-testid="smw-crew-ask-skedy"
              data-feature="SMW64"
              onClick={() => onAskSkedy('/resource-loading-review', topAlert ? topAlert.callout : L.crewNoAlert)}
            >
              {L.askSkedyF217}
            </button>
          ) : null}
          <button type="button" className="smw-btn pri" data-testid="smw-level-wasm-btn" data-feature="SMW16" onClick={onLevelWasm}>
            {L.levelWasm}
          </button>
        </span>
      </div>

      <div
        className={'smw-wf-alert ' + (topAlert ? 'bad' : 'ok')}
        data-testid="smw-crew-alert"
        data-feature="SMW59"
      >
        <span>
          <b>{L.crewAlertLabel}</b>{' '}
          {topAlert ? topAlert.callout : L.crewNoAlert}
        </span>
        {topAlert ? (
          <span className="smw-pill bad" style={{ marginLeft: 'auto' }}>{`${topAlert.peakPct}% Peak`}</span>
        ) : (
          <span className="smw-pill ok" style={{ marginLeft: 'auto' }}>{L.withinLim}</span>
        )}
      </div>

      <div className="smw-grid4" data-feature="SMW13">
        <div className="smw-card"><span className="smw-kpi-l">{L.totRes}</span><span className="smw-kpi-v">{resources.length}</span><span>{L.activePools}</span></div>
        <div className="smw-card"><span className="smw-kpi-l">{L.overPools}</span><span className="smw-kpi-v">{overloadedResCount}</span><span>{L.exceedLim}</span></div>
        <div className="smw-card"><span className="smw-kpi-l">{L.peakLim}</span><span className="smw-kpi-v">{activeStat ? `${activeStat.peak} / ${activeStat.cap}` : '—'}</span><span>{activeStat ? `${activeStat.id} (${activeStat.peakPct}%)` : L.none}</span></div>
        <div className="smw-card"><span className="smw-kpi-l">{L.resLoaded}</span><span className="smw-kpi-v">{totalAffected}</span><span>{`${L.across} ${acts.length}`}</span></div>
      </div>

      <div className="smw-grid2">
        <div className="smw-card" data-feature="SMW58" data-testid="smw-res-cal-hist">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <b>{activeStat ? `${activeStat.id} · ${activeStat.name} (Cap ${activeStat.cap}/d)` : L.noRes}</b>
            {activeStat ? (
              <span className={'smw-pill ' + (activeStat.overWeeks > 0 ? 'bad' : 'ok')}>
                {activeStat.overWeeks > 0 ? `${activeStat.overWeeks} over` : L.withinLim}
              </span>
            ) : null}
          </div>
          {activeStat ? (
            <>
              <div className="smw-hist" data-testid="smw-res-histogram">
                <div className="smw-hist-line" style={{ bottom: Math.min(92, Math.round((activeStat.cap / Math.max(activeStat.peak, activeStat.cap, 1)) * 85)) + '%' }}>
                  {`${activeStat.cap}/d`}
                </div>
                {activeStat.weeks.map((w: any) => {
                  const pct = Math.min(100, Math.round((w.demand / Math.max(activeStat.peak, activeStat.cap, 1)) * 85));
                  return (
                    <button
                      key={w.idx}
                      type="button"
                      className="smw-hist-col"
                      data-testid={'smw-wk-bar-' + w.weekNo}
                      onClick={() => setSelWeek(w)}
                      title={`${w.label}: ${w.demand}/${w.cap}/d (${w.pct}%)`}
                    >
                      <div className={'smw-hist-bar' + (w.over ? ' over' : '')} style={{ height: Math.max(4, pct) + '%' }} />
                      <span className="smw-hist-lbl">{w.shortLabel}</span>
                    </button>
                  );
                })}
              </div>
              <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-2)' }} data-testid="smw-wk-detail">
                {selWeek ? (
                  <>
                    <b>{`${selWeek.label} — ${selWeek.demand}/${selWeek.cap}/d (${selWeek.pct}%): `}</b>
                    {selWeek.drivers.length
                      ? selWeek.drivers.map((d: any) => `${d.id} ${d.name} (${d.units}/d, ${d.startISO}..${d.finishISO})`).join(' · ')
                      : L.none}
                  </>
                ) : (
                  activeStat.worstWeek ? (
                    <>
                      <b>{`${activeStat.worstWeek.label} (${activeStat.worstWeek.demand}/${activeStat.cap}/d): `}</b>
                      {activeStat.worstWeek.drivers.map((d: any) => `${d.id} (${d.units}/d)`).join(', ') || L.clickHist}
                    </>
                  ) : L.clickHist
                )}
              </div>
            </>
          ) : null}
        </div>

        <div className="smw-card" data-feature="SMW60" data-testid="smw-mitigation-compare">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <b>{L.crewMitCompare}</b>
            {mitBusy ? <span className="smw-pill acc">WASM…</span> : null}
          </div>
          {mitigation ? (
            <>
              <div className="smw-wf-card-sub">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                  <b>{mitigation.optionAddCrew.label}</b>
                  <span className={'smw-pill ' + (mitigation.optionAddCrew.resOverWeeksAfter === 0 ? 'ok' : 'warn')}>
                    {mitigation.optionAddCrew.slipDays === 0 ? '0d slip' : `${mitigation.optionAddCrew.slipDays > 0 ? '+' : ''}${mitigation.optionAddCrew.slipDays}d`}
                  </span>
                </div>
                <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-2)' }}>
                  {`Finish ${mitigation.optionAddCrew.finishISO} · ${mitigation.optionAddCrew.overloadsAfter} overloads · Est. ${fmtCostDelta(mitigation.optionAddCrew.estCostDelta, cur)}`}
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    className="smw-btn sm"
                    data-testid="smw-apply-add-crew"
                    onClick={handleApplyAddCrew}
                  >
                    {`Apply +${mitigation.addUnits} Crew`}
                  </button>
                </div>
              </div>

              <div className="smw-wf-card-sub">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                  <b>{mitigation.optionLevel.label}</b>
                  <span className={'smw-pill ' + (mitigation.optionLevel.overloadsAfter === 0 ? 'ok' : 'warn')}>
                    {`${mitigation.optionLevel.movedCount} moved`}
                  </span>
                </div>
                <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-2)' }}>
                  {`Finish ${mitigation.optionLevel.finishISO} (${mitigation.optionLevel.slipDays >= 0 ? '+' : ''}${mitigation.optionLevel.slipDays}d) · ${mitigation.optionLevel.overloadsAfter} overloads · $0 crew cost`}
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="smw-btn pri sm"
                    data-testid="smw-preview-level-btn"
                    onClick={handlePreviewLevelled}
                  >
                    {L.crewPreviewBtn}
                  </button>
                  <button
                    type="button"
                    className="smw-btn sm"
                    data-testid="smw-open-diff-btn"
                    onClick={onLevelWasm}
                  >
                    {L.crewOpenDiff}
                  </button>
                </div>
              </div>

              {previewLevel ? (
                <div className="smw-wf-alert ok" data-testid="smw-level-preview-box">
                  <span>
                    <b>{`Preview: ${mitigation.finishBeforeISO} → ${previewLevel.finishISO}`}</b>
                    {` (${previewLevel.slipDays >= 0 ? '+' : ''}${previewLevel.slipDays}d, ${previewLevel.movedCount} tasks moved, ${previewLevel.overloadsAfter} overloads)`}
                  </span>
                  <span style={{ marginLeft: 'auto', display: 'inline-flex', gap: 6 }}>
                    <button type="button" className="smw-btn pri sm" data-testid="smw-apply-level-btn" onClick={handleApplyLevelled}>
                      {L.crewApplyLevel}
                    </button>
                    <button type="button" className="smw-btn sm" data-testid="smw-discard-level-btn" onClick={() => setPreviewLevel(null)}>
                      {L.crewDiscardLevel}
                    </button>
                  </span>
                </div>
              ) : null}
            </>
          ) : (
            <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--muted)' }}>{L.noRes}</div>
          )}
        </div>
      </div>

      <div className="smw-card" data-feature="SMW15">
        <b>{L.resLimits}</b>
        <div className="smw-grid2">
          {resStats.map((r) => (
            <div
              key={r.id}
              onClick={() => { setSelRes(r.id); setSelWeek(null); }}
              style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '6px 8px',
                border: '1px solid ' + (r.id === activeId ? 'var(--accent)' : 'var(--line)'),
                borderRadius: 'var(--radius-s)', cursor: 'pointer', background: r.id === activeId ? 'var(--accent-soft)' : 'var(--surface)',
              }}
            >
              <div>
                <b>{r.id}</b> · {r.name}
                <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--muted)' }}>{`Peak ${r.peak}/d (${r.peakPct}%) · ${r.assignedCount} acts`}</div>
              </div>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }} onClick={(e) => e.stopPropagation()}>
                <input
                  type="number"
                  min="1"
                  className="smw-input"
                  style={{ width: 58, textAlign: 'right' }}
                  aria-label={r.id}
                  data-testid={'smw-cap-' + r.id}
                  key={`${r.id}-${r.cap}`}
                  defaultValue={r.cap}
                  onBlur={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v) && v > 0 && v !== r.cap) onUpdateCap(r.id, v);
                  }}
                />
                <span className={'smw-pill ' + (r.overWeeks > 0 ? 'bad' : 'ok')}>{r.overWeeks > 0 ? `${r.overWeeks} over` : 'OK'}</span>
              </div>
            </div>
          ))}
        </div>

        {activeRes && acts.length > 0 ? (
          <div style={{ display: 'flex', gap: 6, paddingTop: 6, borderTop: '1px solid var(--line)', alignItems: 'center' }}>
            <select className="smw-input" style={{ flex: 1 }} aria-label={L.assignAria} value={assignAct} onChange={(e) => setAssignAct(e.target.value)}>
              {acts.slice(0, 60).map((a) => <option key={a.id} value={a.id}>{`${a.id} — ${a.name}`}</option>)}
            </select>
            <input className="smw-input" type="number" min="0" style={{ width: 52 }} aria-label={L.unitsAria} value={assignUnits} onChange={(e) => setAssignUnits(e.target.value)} />
            <button type="button" className="smw-btn sm" data-testid="smw-assign-btn" onClick={() => onAssignResource(assignAct, activeRes.id, Number(assignUnits))}>{L.assign}</button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
