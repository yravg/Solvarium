import React, { useMemo, useState } from 'react';
import {
  DAYS_OF_WEEK,
  IMPORT_FORMATS,
  TRIGGER_KIND_LABELS,
  WATCHDOG_METRICS,
  computeWatchdogMetrics,
  evaluateWatchdogRule,
  formatTriggerSummary,
} from './triggerTypes.ts';
import type {
  BlueprintTriggerKind,
  BlueprintTriggerRule,
  CadenceUnit,
  ImportFormatKind,
  WatchdogLogEntry,
  WatchdogMetricKind,
} from './triggerTypes.ts';
import type { SyncStatus } from './workflowTypes.ts';
import './drive-triggers.css';

export interface WorkflowTriggerPanelProps {
  bpId: string;
  bpLabel: string;
  org: string | number | null;
  syncStatus: SyncStatus;
  rules: BlueprintTriggerRule[];
  logs: WatchdogLogEntry[];
  project: Record<string, any> | null;
  cpm: Record<string, any> | null;
  kpis: Record<string, any> | null;
  health: Array<Record<string, any>>;
  running: boolean;
  onAddRule: (rule: BlueprintTriggerRule) => void;
  onToggleRule: (ruleId: string, enabled: boolean) => void;
  onDeleteRule: (ruleId: string) => void;
  onTestTrigger: (rule: BlueprintTriggerRule) => void | Promise<void>;
  onPollOrgTriggers?: () => void | Promise<void>;
  onOpenRun?: (runId: string) => void;
  onOpenInbox?: () => void;
}

export default function WorkflowTriggerPanel({
  bpId,
  bpLabel,
  org,
  syncStatus,
  rules,
  logs,
  project,
  cpm,
  kpis,
  health,
  running,
  onAddRule,
  onToggleRule,
  onDeleteRule,
  onTestTrigger,
  onPollOrgTriggers,
  onOpenRun,
  onOpenInbox,
}: WorkflowTriggerPanelProps) {
  const [adding, setAdding] = useState(false);
  const [kind, setKind] = useState<BlueprintTriggerKind>('watchdog');
  const [label, setLabel] = useState('');
  const [formats, setFormats] = useState<ImportFormatKind[]>(['xer', 'sprj', 'slv']);
  const [cadence, setCadence] = useState<CadenceUnit>('weekly');
  const [dayOfWeek, setDayOfWeek] = useState<string>('Monday');
  const [timeOfDay, setTimeOfDay] = useState<string>('08:00');
  const [metric, setMetric] = useState<WatchdogMetricKind>('float_erosion_days');
  const [threshold, setThreshold] = useState<string>('3');
  const [polling, setPolling] = useState(false);

  const bpRules = useMemo(() => rules.filter((r) => r.bpId === bpId), [rules, bpId]);
  const bpLogs = useMemo(() => logs.filter((l) => l.bpId === bpId).slice(0, 10), [logs, bpId]);
  const liveMetrics = useMemo(
    () => computeWatchdogMetrics({ project, cpm, kpis, health }),
    [project, cpm, kpis, health],
  );

  const toggleFormat = (fmt: ImportFormatKind) => {
    setFormats((prev) => {
      if (prev.includes(fmt)) {
        const next = prev.filter((x) => x !== fmt);
        return next.length ? next : [fmt];
      }
      return [...prev, fmt];
    });
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const numericThr = Number(threshold);
    const rule: BlueprintTriggerRule = {
      id: 'trg_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6),
      bpId,
      label: label.trim(),
      kind,
      enabled: true,
      formats: kind === 'import' ? formats : undefined,
      cadence: kind === 'cadence' ? cadence : undefined,
      dayOfWeek: kind === 'cadence' ? dayOfWeek : undefined,
      timeOfDay: kind === 'cadence' ? timeOfDay : undefined,
      metric: kind === 'watchdog' ? metric : undefined,
      threshold: kind === 'watchdog' ? (Number.isFinite(numericThr) ? numericThr : 3) : undefined,
      createdAt: new Date().toISOString(),
    };
    if (!rule.label) rule.label = formatTriggerSummary(rule);
    onAddRule(rule);
    setLabel('');
    setAdding(false);
  };

  const handlePoll = async () => {
    if (!onPollOrgTriggers || polling) return;
    setPolling(true);
    try {
      await onPollOrgTriggers();
    } finally {
      setPolling(false);
    }
  };

  const syncText =
    syncStatus === 'synced'
      ? 'Org synced'
      : syncStatus === 'saving'
        ? 'Saving…'
        : syncStatus === 'offline'
          ? 'Local (offline)'
          : 'Local storage';

  return (
    <div className="wt-panel" data-testid="wf-triggers-panel">
      <div className="wt-head">
        <div>
          <div className="pw-sec-hd">
            <span>Triggers & Watchdogs</span>
            <span>{bpRules.length}</span>
          </div>
          <div className="wt-sub">{bpLabel} · {syncText}</div>
        </div>
        <div className="wt-head-actions">
          {org != null && onPollOrgTriggers ? (
            <button
              type="button"
              className="sd-btn"
              disabled={polling || running}
              data-testid="wf-trigger-poll"
              onClick={handlePoll}
            >
              {polling ? 'Syncing…' : 'Sync org events'}
            </button>
          ) : null}
          <button
            type="button"
            className="sd-btn is-pri"
            data-testid="wf-trigger-add-btn"
            onClick={() => setAdding((v) => !v)}
          >
            {adding ? 'Close' : '+ Add trigger'}
          </button>
        </div>
      </div>

      <div className="wt-telemetry" data-testid="wf-watchdog-telemetry">
        <div className="wt-stat">
          <span>Float erosion</span>
          <b>{liveMetrics.float_erosion_days}d</b>
        </div>
        <div className="wt-stat">
          <span>Finish slip</span>
          <b>{liveMetrics.finish_slip_days}d</b>
        </div>
        <div className="wt-stat">
          <span>Overloads</span>
          <b>{liveMetrics.resource_overloads}</b>
        </div>
        <div className="wt-stat">
          <span>DCMA</span>
          <b>{liveMetrics.dcma_score_below}</b>
        </div>
      </div>

      {adding && (
        <form className="wt-form" onSubmit={handleSave} data-testid="wf-trigger-form">
          <label className="sd-field">
            <span>Trigger type</span>
            <select
              className="sd-select"
              data-testid="wf-trigger-kind"
              value={kind}
              onChange={(e) => {
                const next = e.target.value as BlueprintTriggerKind;
                setKind(next);
              }}
            >
              <option value="import">{TRIGGER_KIND_LABELS.import}</option>
              <option value="schedule-update">{TRIGGER_KIND_LABELS['schedule-update']}</option>
              <option value="cadence">{TRIGGER_KIND_LABELS.cadence}</option>
              <option value="watchdog">{TRIGGER_KIND_LABELS.watchdog}</option>
            </select>
          </label>

          {kind === 'import' && (
            <div className="wt-fmt-row">
              {IMPORT_FORMATS.map((fmt) => (
                <label key={fmt} className="sd-inline-check">
                  <input
                    type="checkbox"
                    checked={formats.includes(fmt)}
                    data-testid={'wf-trigger-fmt-' + fmt}
                    onChange={() => toggleFormat(fmt)}
                  />
                  <span>.{fmt.toUpperCase()}</span>
                </label>
              ))}
            </div>
          )}

          {kind === 'cadence' && (
            <div className="wt-cadence-grid">
              <label className="sd-field">
                <span>Cadence</span>
                <select
                  className="sd-select"
                  data-testid="wf-trigger-cadence"
                  value={cadence}
                  onChange={(e) => setCadence(e.target.value as CadenceUnit)}
                >
                  <option value="hourly">Hourly</option>
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                  <option value="monthly">Monthly</option>
                </select>
              </label>
              {cadence === 'weekly' && (
                <label className="sd-field">
                  <span>Day</span>
                  <select
                    className="sd-select"
                    data-testid="wf-trigger-day"
                    value={dayOfWeek}
                    onChange={(e) => setDayOfWeek(e.target.value)}
                  >
                    {DAYS_OF_WEEK.map((d) => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </label>
              )}
              {cadence !== 'hourly' && (
                <label className="sd-field">
                  <span>Time</span>
                  <input
                    type="time"
                    className="sd-input"
                    data-testid="wf-trigger-time"
                    value={timeOfDay}
                    onChange={(e) => setTimeOfDay(e.target.value)}
                  />
                </label>
              )}
            </div>
          )}

          {kind === 'watchdog' && (
            <div className="wt-watchdog-grid">
              <label className="sd-field">
                <span>Watchdog condition</span>
                <select
                  className="sd-select"
                  data-testid="wf-trigger-metric"
                  value={metric}
                  onChange={(e) => {
                    const nextM = e.target.value as WatchdogMetricKind;
                    setMetric(nextM);
                    const meta = WATCHDOG_METRICS.find((m) => m.id === nextM);
                    if (meta) setThreshold(String(meta.defaultThreshold));
                  }}
                >
                  {WATCHDOG_METRICS.map((m) => (
                    <option key={m.id} value={m.id}>{m.label}</option>
                  ))}
                </select>
              </label>
              <label className="sd-field">
                <span>Threshold (N)</span>
                <input
                  type="number"
                  className="sd-input"
                  data-testid="wf-trigger-threshold"
                  value={threshold}
                  onChange={(e) => setThreshold(e.target.value)}
                  required
                />
              </label>
            </div>
          )}

          <label className="sd-field">
            <span>Custom name (optional)</span>
            <input
              type="text"
              className="sd-input"
              placeholder="Auto-filled from rule"
              data-testid="wf-trigger-label"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
            />
          </label>

          <div className="wt-form-actions">
            <button type="submit" className="sd-btn is-pri" data-testid="wf-trigger-save">
              Save trigger
            </button>
            <button type="button" className="sd-btn" onClick={() => setAdding(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="wt-list" data-testid="wf-trigger-list">
        {bpRules.length === 0 ? (
          <p className="sd-empty">
            No triggers attached to this blueprint yet. Add an import, schedule-save, cadence, or watchdog threshold trigger.
          </p>
        ) : (
          bpRules.map((rule) => {
            const evalRes =
              rule.kind === 'watchdog'
                ? evaluateWatchdogRule(rule, { project, cpm, kpis, health })
                : null;
            return (
              <div
                key={rule.id}
                className={'wt-card' + (!rule.enabled ? ' is-off' : '') + (evalRes?.triggered ? ' is-breach' : '')}
                data-testid="wf-trigger-card"
                data-trigger-kind={rule.kind}
              >
                <div className="wt-card-top">
                  <label className="sd-inline-check wt-card-title">
                    <input
                      type="checkbox"
                      checked={rule.enabled}
                      data-testid="wf-trigger-enable"
                      onChange={(e) => onToggleRule(rule.id, e.target.checked)}
                    />
                    <b>{rule.label || formatTriggerSummary(rule)}</b>
                  </label>
                  <span className={'sd-pill is-trg-' + rule.kind}>{rule.kind}</span>
                </div>
                <div className="wt-card-summary">{formatTriggerSummary(rule)}</div>
                {evalRes ? (
                  <div className={'wt-eval' + (evalRes.triggered ? ' is-breach' : ' is-ok')} data-testid="wf-trigger-eval">
                    Live: {evalRes.detail}
                  </div>
                ) : null}
                {rule.lastFiredAt ? (
                  <div className="wt-meta">Last fired: {rule.lastFiredAt.slice(0, 19).replace('T', ' ')}</div>
                ) : null}
                <div className="wt-card-actions">
                  <button
                    type="button"
                    className="sd-btn is-pri"
                    disabled={running}
                    data-testid="wf-trigger-test"
                    onClick={() => onTestTrigger(rule)}
                  >
                    {running ? 'Running…' : 'Test trigger now'}
                  </button>
                  <button
                    type="button"
                    className="sd-btn is-danger"
                    data-testid="wf-trigger-delete"
                    onClick={() => onDeleteRule(rule.id)}
                  >
                    Remove
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      <div className="wt-history" data-testid="wf-watchdog-history">
        <div className="pw-sec-hd">
          <span>Watchdog run history</span>
          <span>{bpLogs.length}</span>
        </div>
        {bpLogs.length === 0 ? (
          <p className="sd-empty">No watchdog runs logged yet. Click Test trigger now on any rule to run this blueprint.</p>
        ) : (
          bpLogs.map((entry) => (
            <div key={entry.id} className="wt-log-card" data-testid="wf-watchdog-log">
              <div className="wt-log-top">
                <b>{entry.triggerLabel}</b>
                <span className={'sd-pill ' + (entry.breached ? 'is-breach' : 'is-ok')}>
                  {entry.runStatus}
                </span>
              </div>
              <div className="wt-log-summary">{entry.summary}</div>
              <div className="wt-log-detail">{entry.detail}</div>
              <div className="wt-log-foot">
                <span>{entry.at ? entry.at.slice(0, 19).replace('T', ' ') : ''}</span>
                <div className="wt-log-links">
                  {entry.runId && onOpenRun ? (
                    <button type="button" className="sd-link-btn" onClick={() => onOpenRun(entry.runId)}>
                      View run
                    </button>
                  ) : null}
                  {onOpenInbox ? (
                    <button type="button" className="sd-link-btn" data-testid="wf-watchdog-open-inbox" onClick={onOpenInbox}>
                      Inbox
                    </button>
                  ) : null}
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
