import React, { useMemo, useState } from 'react';
import { tr } from '../../i18n/index.js';
import { createScenarioEntry, hydrateScenarios } from './scenarioStore.ts';
import { buildMultiScenarioMatrix } from './scenarioMatrixModel.ts';
import { moneyText } from '../../util/money.ts';
import ScenarioPromoteModal from './ScenarioPromoteModal.tsx';
import type { AppLike, ScenarioEntry, ScheduleProject } from './scenarioTypes.ts';
import './scenario-workbench.css';

export interface ScenarioMatrixProps {
  app: AppLike;
  project: ScheduleProject;
  startISO: string;
  selectedIds: string[];
  onChangeSelectedIds: (ids: string[]) => void;
  onCommit?: (label: string, mutator: (p: ScheduleProject) => void) => unknown;
  onToast: (msg: string) => void;
  onChanged?: () => void;
}

// MONEY-01: scenario matrix cells render through the canonical money notation
// (util/money.ts); the component-scoped helpers below key on the project's currency code.

function fmtSignedDays(n: number | null): string {
  if (n == null || !Number.isFinite(n)) return '—';
  if (n === 0) return '0d';
  return (n > 0 ? '+' : '') + `${Math.round(n)}d`;
}

export default function ScenarioMatrix({
  app,
  project,
  startISO,
  selectedIds,
  onChangeSelectedIds,
  onCommit,
  onToast,
  onChanged,
}: ScenarioMatrixProps) {
  // MONEY-01: the one on-screen money notation (util/money.ts) - the project's currency code labels the amount.
  const cur = String((project && (project as any).currency) || '');
  const fmtCurrency = (n: number | null) => (n == null || !Number.isFinite(n) ? '—' : moneyText(n, cur));
  const fmtSignedCurrency = (n: number | null) => {
    if (n == null || !Number.isFinite(n)) return '—';
    if (n === 0) return moneyText(0, cur);
    return (n > 0 ? '+' : '') + moneyText(n, cur);
  };
  const [onlyChanged, setOnlyChanged] = useState(false);
  const [includeLive, setIncludeLive] = useState(true);
  const [promoteTarget, setPromoteTarget] = useState<ScenarioEntry | null>(null);

  const scenRev = Number((app && app.state && app.state.scenRev) || 0);
  const allScenarios = useMemo(() => {
    void scenRev;
    return hydrateScenarios(app);
  }, [app, scenRev]);

  const effectiveIds = useMemo(() => {
    const valid = selectedIds.filter((id) => allScenarios.some((s) => s.id === id));
    if (valid.length >= 2) return valid.slice(0, 4);
    if (valid.length === 1 && allScenarios.length >= 2) {
      const extra = allScenarios.find((s) => s.id !== valid[0]);
      return extra ? [valid[0], extra.id] : valid;
    }
    return allScenarios.slice(0, 4).map((s) => s.id);
  }, [selectedIds, allScenarios]);

  const chosenScenarios = useMemo(
    () =>
      effectiveIds
        .map((id) => allScenarios.find((s) => s.id === id))
        .filter((s): s is ScenarioEntry => Boolean(s)),
    [effectiveIds, allScenarios],
  );

  const schedule = app && typeof app.schedule === 'function' ? app.schedule() : null;

  const matrix = useMemo(() => {
    const solveFn = schedule && typeof schedule.cpm === 'function' ? (p: ScheduleProject) => schedule.cpm(p) : undefined;
    const costFn =
      schedule && typeof schedule.costs === 'function'
        ? (p: ScheduleProject, r: unknown) => {
            const c = schedule.costs!(p, r as Parameters<NonNullable<typeof schedule.costs>>[1]);
            return c && Number.isFinite(c.total) ? c.total : null;
          }
        : undefined;
    return buildMultiScenarioMatrix(chosenScenarios, project, startISO, {
      includeLiveReference: includeLive,
      liveLabel: tr('ws.f219.scn_live_ref'),
      solveFn,
      costFn,
      maxGanttRows: 40,
      maxDrivers: 10,
    });
  }, [chosenScenarios, project, startISO, includeLive, schedule]);

  const togglePick = (id: string) => {
    if (effectiveIds.includes(id)) {
      if (effectiveIds.length <= 1) return;
      onChangeSelectedIds(effectiveIds.filter((x) => x !== id));
    } else if (effectiveIds.length < 4) {
      onChangeSelectedIds([...effectiveIds, id]);
    }
  };

  const visibleGanttRows = useMemo(
    () => (onlyChanged ? matrix.ganttRows.filter((r) => r.changed) : matrix.ganttRows),
    [matrix.ganttRows, onlyChanged],
  );

  const totalSpan = Math.max(1, matrix.maxDay - matrix.minDay);

  const saveCurrentAsScenario = () => {
    const entry = createScenarioEntry(app, { source: 'user', startISO });
    if (!entry) return;
    onToast(tr('ws.f219.scn_saved_toast', { name: entry.name }));
    onChangeSelectedIds([entry.id]);
    if (onChanged) onChanged();
  };

  if (!allScenarios.length) {
    return (
      <div className="swb-root" data-testid="scn-matrix-empty">
        <div className="swb-card">
          <div className="swb-empty swb-empty-cta">
            <div>{tr('ws.f219.scn_matrix_empty')}</div>
            <button
              type="button"
              className="smw-btn pri"
              data-testid="scn-matrix-save-current"
              onClick={saveCurrentAsScenario}
            >
              {tr('ws.f219.scn_save_live_btn')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="swb-root" data-testid="scn-matrix-root">
      <div className="swb-card">
        <div className="swb-head">
          <div>
            <h3 className="swb-title">{tr('ws.f219.scn_matrix_title')}</h3>
            <div className="swb-sub">{tr('ws.f219.scn_matrix_sub')}</div>
          </div>
          <label className="swb-chip">
            <input
              type="checkbox"
              data-testid="scn-matrix-include-live"
              checked={includeLive}
              onChange={(e) => setIncludeLive(e.target.checked)}
            />
            <span>{tr('ws.f219.scn_include_live')}</span>
          </label>
        </div>

        <div className="swb-picker" data-testid="scn-matrix-picker">
          {allScenarios.map((s) => {
            const on = effectiveIds.includes(s.id);
            const col = matrix.columns.find((c) => c.id === s.id);
            return (
              <button
                key={s.id}
                type="button"
                className={'swb-chip' + (on ? ' on' : '')}
                aria-pressed={on}
                data-testid={'scn-matrix-pick-' + s.id}
                onClick={() => togglePick(s.id)}
              >
                {on && col ? <i className={'swb-dot swb-s' + col.colorIndex} /> : null}
                <span>{s.name}</span>
              </button>
            );
          })}
        </div>

        <div className="swb-tbl-wrap" data-testid="scn-matrix-kpi-table">
          <table className="swb-tbl">
            <thead>
              <tr>
                <th>{tr('ws.f219.scn_col_name')}</th>
                <th>{tr('ws.f219.scn_col_finish')}</th>
                <th>{tr('ws.f219.scn_col_delta')}</th>
                <th>{tr('ws.f219.scn_col_cp')}</th>
                <th>{tr('ws.f219.scn_col_float')}</th>
                <th>{tr('ws.f219.scn_col_peak')}</th>
                <th>{tr('ws.f219.scn_col_cost')}</th>
                <th>{tr('ws.f219.scn_col_ev')}</th>
                <th>{tr('ws.f219.scn_col_action')}</th>
              </tr>
            </thead>
            <tbody>
              {matrix.columns.map((col) => {
                const scObj = allScenarios.find((s) => s.id === col.id) || null;
                const deltaCls =
                  col.finishDelta < 0
                    ? 'swb-delta-good'
                    : col.finishDelta > 0
                      ? 'swb-delta-bad'
                      : 'swb-delta-flat';
                return (
                  <tr key={col.id} data-testid={'scn-kpi-row-' + col.id}>
                    <td>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <i className={'swb-dot swb-s' + col.colorIndex} />
                        <b>{col.name}</b>
                        {col.isReference ? (
                          <span className="swb-badge accent">{tr('ws.f219.scn_ref_badge')}</span>
                        ) : null}
                      </span>
                    </td>
                    <td className="swb-num">
                      <b>{col.finishISO}</b>
                      <div className="swb-sub">{`${col.makespan}d`}</div>
                    </td>
                    <td className={'swb-num ' + deltaCls} data-testid={'scn-kpi-delta-' + col.id}>
                      {col.isReference ? '—' : fmtSignedDays(col.finishDelta)}
                    </td>
                    <td className="swb-num">
                      {`${col.criticalCount}`}
                      {!col.isReference && col.cpFlipCount > 0 ? (
                        <div className="swb-sub">
                          {tr('ws.f219.scn_cp_flips_short', {
                            add: col.cpAddedCount,
                            rem: col.cpRemovedCount,
                          })}
                        </div>
                      ) : null}
                    </td>
                    <td className="swb-num">
                      {`${col.minFloat}d / ${col.avgFloat}d`}
                    </td>
                    <td className="swb-num">
                      {`${col.resourcePeak}`}
                      {col.overloadDays > 0 ? (
                        <div className="swb-delta-bad">{`${col.overloadDays}d ov`}</div>
                      ) : null}
                    </td>
                    <td className="swb-num">
                      {fmtCurrency(col.cost)}
                      {col.costDelta != null ? (
                        <div className="swb-sub">{fmtSignedCurrency(col.costDelta)}</div>
                      ) : null}
                    </td>
                    <td className="swb-num">
                      {fmtCurrency(col.expectedV)}
                      {col.deltaEV != null ? (
                        <div className="swb-sub">{fmtSignedCurrency(col.deltaEV)}</div>
                      ) : null}
                    </td>
                    <td>
                      {scObj ? (
                        <button
                          type="button"
                          className="smw-btn pri sm"
                          data-testid={'scn-matrix-promote-' + scObj.id}
                          onClick={() => setPromoteTarget(scObj)}
                        >
                          {tr('ws.f219.scn_promote_short')}
                        </button>
                      ) : (
                        <span className="swb-sub">{tr('ws.f219.scn_live_badge')}</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {matrix.milestones.length > 0 ? (
        <div className="swb-card" data-testid="scn-matrix-milestones">
          <div className="swb-head">
            <h3 className="swb-title">{tr('ws.f219.scn_milestones_title')}</h3>
            <span className="swb-sub">{`${matrix.milestones.length}`}</span>
          </div>
          <div className="swb-tbl-wrap">
            <table className="swb-tbl">
              <thead>
                <tr>
                  <th>{tr('ws.f219.col_ms')}</th>
                  {matrix.columns.map((c) => (
                    <th key={c.id}>{c.name}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {matrix.milestones.map((m) => (
                  <tr key={m.id} data-testid={'scn-ms-row-' + m.id}>
                    <td>
                      <b>{m.id}</b> · {m.name}
                    </td>
                    {m.values.map((v, idx) => (
                      <td key={v.scenarioId} className="swb-num">
                        <span>{v.finishISO}</span>
                        {idx > 0 && v.deltaDays != null && v.deltaDays !== 0 ? (
                          <span
                            className={v.deltaDays < 0 ? ' swb-delta-good' : ' swb-delta-bad'}
                            style={{ marginLeft: 6 }}
                          >
                            {fmtSignedDays(v.deltaDays)}
                          </span>
                        ) : null}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      <div className="swb-card" data-testid="scn-matrix-gantt">
        <div className="swb-head">
          <div>
            <h3 className="swb-title">{tr('ws.f219.scn_gantt_title')}</h3>
            <div className="swb-sub">{tr('ws.f219.scn_gantt_sub')}</div>
          </div>
          <div className="swb-toolbar">
            {matrix.columns.map((c) => (
              <span key={c.id} className="swb-badge">
                <i className={'swb-dot swb-s' + c.colorIndex} />
                {c.name}
              </span>
            ))}
            <label className="swb-chip">
              <input
                type="checkbox"
                data-testid="scn-gantt-only-changed"
                checked={onlyChanged}
                onChange={(e) => setOnlyChanged(e.target.checked)}
              />
              <span>{tr('ws.f219.scn_only_changed')}</span>
            </label>
          </div>
        </div>

        <div className="swb-gantt">
          <div className="swb-gantt-head">
            <div className="swb-gantt-head-lbl">{tr('ws.f219.scn_gantt_act_col')}</div>
            <div className="swb-gantt-axis">
              {matrix.ticks.map((tk, i) => (
                <span
                  key={tk.day + '-' + i}
                  className={
                    'swb-gantt-tick' +
                    (i === 0 ? ' first' : i === matrix.ticks.length - 1 ? ' last' : '')
                  }
                  style={{ left: `${tk.pct}%` }}
                >
                  {tk.iso}
                </span>
              ))}
            </div>
          </div>

          {!visibleGanttRows.length ? (
            <div className="swb-empty">{tr('ws.f219.scn_gantt_no_diff')}</div>
          ) : (
            visibleGanttRows.map((row) => (
              <div
                key={row.id}
                className={'swb-gantt-row' + (row.changed ? ' changed' : '')}
                data-testid={'scn-gantt-row-' + row.id}
              >
                <div className="swb-gantt-act">
                  <span className="swb-gantt-act-id">{`${row.id} · ${row.name}`}</span>
                  <span className="swb-gantt-act-sub">
                    {row.maxFinishSpread > 0
                      ? tr('ws.f219.scn_spread_days', { d: row.maxFinishSpread })
                      : row.wbs}
                  </span>
                </div>
                <div className="swb-gantt-bars">
                  {row.bars.map((bar) => {
                    const leftPct = Math.max(0, Math.min(100, ((bar.start - matrix.minDay) / totalSpan) * 100));
                    const widthPct = Math.max(
                      1.2,
                      Math.min(100 - leftPct, ((Math.max(bar.finish - bar.start, 0.5)) / totalSpan) * 100),
                    );
                    const tip = `${bar.scenarioName}: ${bar.startISO} → ${bar.finishISO} (${bar.dur}d, ${fmtSignedDays(bar.finishDelta)})`;
                    return (
                      <div key={bar.scenarioId} className="swb-gantt-lane" title={tip}>
                        {row.isMilestone ? (
                          <span
                            className={'swb-gantt-diamond swb-s' + bar.colorIndex}
                            style={{ left: `${leftPct}%` }}
                            data-testid={`scn-bar-${row.id}-${bar.scenarioId}`}
                          />
                        ) : (
                          <span
                            className={'swb-gantt-bar swb-s' + bar.colorIndex + (bar.isCritical ? ' crit' : '')}
                            style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                            data-testid={`scn-bar-${row.id}-${bar.scenarioId}`}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      <div className="swb-card" data-testid="scn-matrix-tornado">
        <div className="swb-head">
          <div>
            <h3 className="swb-title">{tr('ws.f219.scn_tornado_title')}</h3>
            <div className="swb-sub">{tr('ws.f219.scn_tornado_sub')}</div>
          </div>
        </div>
        {!matrix.tornadoDrivers.length ? (
          <div className="swb-empty">{tr('ws.f219.scn_tornado_empty')}</div>
        ) : (
          <div className="swb-tornado">
            {matrix.tornadoDrivers.map((dr) => (
              <div key={dr.id} className="swb-tornado-row" data-testid={'scn-tornado-row-' + dr.id}>
                <span className="swb-tornado-name" title={`${dr.id} · ${dr.name}`}>
                  {`${dr.id} · ${dr.name}`}
                </span>
                <div className="swb-tornado-track">
                  <div
                    className={'swb-tornado-fill' + (dr.criticalFlip ? ' flip' : '')}
                    style={{ width: `${dr.barPct}%` }}
                  />
                </div>
                <span className="swb-tornado-val">
                  {tr('ws.f219.scn_tornado_metric', {
                    d: dr.spreadDays,
                    c: dr.criticalAcross,
                    n: dr.totalScenarios,
                  })}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {promoteTarget ? (
        <ScenarioPromoteModal
          app={app}
          liveProject={project}
          scenario={promoteTarget}
          startISO={startISO}
          onCommit={onCommit}
          onPromoted={(msg) => {
            onToast(msg);
            if (onChanged) onChanged();
          }}
          onClose={() => setPromoteTarget(null)}
        />
      ) : null}
    </div>
  );
}
