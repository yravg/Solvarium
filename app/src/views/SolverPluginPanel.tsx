import React, { useEffect, useMemo, useState } from 'react';
import { tr } from '../i18n/index.js';
import { Select } from '../design/ui/index.jsx';
import {
  BUILTIN_BROWSER_PLUGINS,
  buildCleanRoomBenchSchedule,
  fetchServerSolverPlugins,
  runSolverPluginHeadToHead,
} from '../plugins/solverPluginClient.ts';
import {
  buildSolverRequestPreview,
  compareSchedulesParity,
  formatSolverRequestJson,
  solverContractInfo,
  validateSolverRequest,
  type ScheduledActivityItem,
  type ScheduleParityResult,
  type SolverPluginMeta,
} from '../plugins/solverPluginContract.ts';

type HeadToHeadResult = {
  plugin?: SolverPluginMeta;
  feasible?: boolean;
  violations?: Array<{ kind?: string; message?: string }>;
  kpis?: { makespan?: number };
  schedule?: ScheduledActivityItem[];
  baseline?: { makespan?: number; durationMs?: number; schedule?: ScheduledActivityItem[] };
  solverDurationMs?: number;
  totalRoundTripMs?: number;
};

type ComparisonRow = {
  key: string;
  pluginId: string;
  pluginName: string;
  transport: string;
  preset: string;
  priorityRule: string;
  feasible: boolean;
  makespan: number | null;
  baselineMakespan: number | null;
  deltaMakespan: number | null;
  solverDurationMs: number;
  totalRoundTripMs: number;
  parity: ScheduleParityResult | null;
};

const PRIORITY_RULES = ['LFT', 'EST', 'SPT', 'MTS'];

function toComparisonRow(
  plugin: SolverPluginMeta,
  preset: string,
  priorityRule: string,
  out: HeadToHeadResult,
): ComparisonRow {
  const makespan = out.kpis && Number.isFinite(Number(out.kpis.makespan)) ? Number(out.kpis.makespan) : null;
  const baselineMakespan = out.baseline && Number.isFinite(Number(out.baseline.makespan)) ? Number(out.baseline.makespan) : null;
  const deltaMakespan = makespan != null && baselineMakespan != null ? makespan - baselineMakespan : null;
  const parity = out.schedule && out.baseline && out.baseline.schedule
    ? compareSchedulesParity(out.schedule, out.baseline.schedule)
    : null;
  return {
    key: `${plugin.id}:${preset}:${priorityRule}`,
    pluginId: plugin.id,
    pluginName: plugin.name,
    transport: String(plugin.transport || 'unknown'),
    preset,
    priorityRule,
    feasible: Boolean(out.feasible),
    makespan,
    baselineMakespan,
    deltaMakespan,
    solverDurationMs: Number(out.solverDurationMs || 0),
    totalRoundTripMs: Number(out.totalRoundTripMs || 0),
    parity,
  };
}

export default function SolverPluginPanel() {
  const [plugins, setPlugins] = useState<SolverPluginMeta[]>(BUILTIN_BROWSER_PLUGINS as SolverPluginMeta[]);
  const [serverEnabled, setServerEnabled] = useState(false);
  const [selectedId, setSelectedId] = useState(BUILTIN_BROWSER_PLUGINS[0].id);
  const [preset, setPreset] = useState('riverside-rcpsp');
  const [priorityRule, setPriorityRule] = useState('LFT');
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<HeadToHeadResult | null>(null);
  const [rows, setRows] = useState<ComparisonRow[]>([]);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let alive = true;
    fetchServerSolverPlugins().then((info: { plugins?: SolverPluginMeta[]; serverPluginsEnabled?: boolean }) => {
      if (!alive) return;
      if (info.plugins && info.plugins.length) setPlugins(info.plugins);
      setServerEnabled(Boolean(info.serverPluginsEnabled));
    });
    return () => { alive = false; };
  }, []);

  const selectedPlugin = useMemo(
    () => plugins.find((p) => p.id === selectedId) || plugins[0],
    [plugins, selectedId],
  );

  const contract = useMemo(() => solverContractInfo(plugins), [plugins]);
  const preview = useMemo(() => buildSolverRequestPreview(preset, 42, priorityRule), [preset, priorityRule]);
  const previewJson = useMemo(() => formatSolverRequestJson(preview), [preview]);
  const validation = useMemo(() => validateSolverRequest(preview), [preview]);

  const pluginOptions = useMemo(
    () => plugins.map((p) => ({
      value: p.id,
      label: `${p.name} (${p.transport}${p.enabled ? '' : ' — off'})`,
    })),
    [plugins],
  );

  const presetOptions = useMemo(
    () => [
      { value: 'riverside-rcpsp', label: tr('solverPlugin.preset_riverside') },
      { value: 'multi-industry-24', label: tr('solverPlugin.preset_multi') },
    ],
    [],
  );

  const ruleOptions = useMemo(
    () => PRIORITY_RULES.map((r) => ({ value: r, label: r })),
    [],
  );

  const handleCopyJson = () => {
    const text = previewJson;
    const done = () => { setCopied(true); setTimeout(() => setCopied(false), 1500); };
    if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(() => fallbackCopy(text, done));
      return;
    }
    fallbackCopy(text, done);
  };

  const upsertRow = (row: ComparisonRow) => {
    setRows((prev) => {
      const idx = prev.findIndex((r) => r.key === row.key);
      if (idx === -1) return [...prev, row];
      const next = [...prev];
      next[idx] = row;
      return next;
    });
  };

  const handleRun = async () => {
    setRunning(true);
    setError('');
    try {
      if (!validation.ok) {
        setError(validation.errors.join(' '));
        return;
      }
      if (selectedPlugin && selectedPlugin.enabled === false) {
        setError(tr('solverPlugin.plugin_off'));
        return;
      }
      const project = buildCleanRoomBenchSchedule(preset);
      const out = await runSolverPluginHeadToHead({
        plugin: selectedPlugin,
        project,
        seed: 42,
        priorityRule,
      }) as HeadToHeadResult;
      setResult(out);
      if (selectedPlugin) upsertRow(toComparisonRow(selectedPlugin, preset, priorityRule, out));
      if (!contract.hasExternal) setError('');
    } catch (err) {
      const msg = String((err as Error)?.message || err);
      setError(msg);
    } finally {
      setRunning(false);
    }
  };

  const handleRunAll = async () => {
    setRunning(true);
    setError('');
    try {
      if (!validation.ok) {
        setError(validation.errors.join(' '));
        return;
      }
      const project = buildCleanRoomBenchSchedule(preset);
      const enabledPlugins = plugins.filter((p) => p.enabled !== false);
      const errors: string[] = [];
      let lastOut: HeadToHeadResult | null = null;
      for (const p of enabledPlugins) {
        try {
          const out = await runSolverPluginHeadToHead({
            plugin: p,
            project,
            seed: 42,
            priorityRule,
          }) as HeadToHeadResult;
          lastOut = out;
          upsertRow(toComparisonRow(p, preset, priorityRule, out));
        } catch (err) {
          errors.push(`${p.id}: ${String((err as Error)?.message || err)}`);
        }
      }
      if (lastOut) setResult(lastOut);
      if (errors.length) setError(errors.join(' | '));
    } finally {
      setRunning(false);
    }
  };

  const makespanDelta = useMemo(() => {
    if (!result || !result.kpis || !result.baseline) return null;
    const d = Number(result.kpis.makespan) - Number(result.baseline.makespan);
    if (!Number.isFinite(d)) return null;
    return `${d >= 0 ? '+' : ''}${d.toFixed(2)}`;
  }, [result]);

  const maxRowMs = useMemo(
    () => Math.max(0.01, ...rows.map((r) => Math.max(r.solverDurationMs, r.totalRoundTripMs))),
    [rows],
  );

  return (
    <section className="bench-suite-card" data-testid="f212-solver-plugins">
      <div className="bench-hdr">
        <div className="bench-ttl-col">
          <div className="bench-ttl">
            <span className="bench-code">{'solvarium.solver.v1'}</span>
            <span>{tr('solverPlugin.title')}</span>
          </div>
          <div className="bench-sub">
            {serverEnabled ? tr('solverPlugin.server_on') : tr('solverPlugin.server_off')}
          </div>
          <div className="bench-sub" data-testid="solver-plugin-contract">
            {tr('solverPlugin.contract', { protocol: contract.protocol, n: contract.externalCount })}
          </div>
        </div>
        <div className="bench-actions">
          <Select
            aria-label={tr('solverPlugin.preset_label')}
            data-testid="solver-plugin-preset"
            value={preset}
            disabled={running}
            options={presetOptions}
            onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setPreset(e.target.value)}
          />
          <Select
            aria-label={tr('solverPlugin.select_label')}
            data-testid="solver-plugin-select"
            value={selectedId}
            disabled={running}
            options={pluginOptions}
            onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setSelectedId(e.target.value)}
          />
          <Select
            aria-label={tr('solverPlugin.rule_label')}
            data-testid="solver-plugin-rule"
            value={priorityRule}
            disabled={running}
            options={ruleOptions}
            onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setPriorityRule(e.target.value)}
          />
          <button
            type="button"
            className="bench-btn bench-btn-primary"
            data-testid="solver-plugin-run"
            disabled={running || !validation.ok}
            onClick={() => { void handleRun(); }}
          >
            {running ? tr('solverPlugin.running') : tr('solverPlugin.run')}
          </button>
          <button
            type="button"
            className="bench-btn"
            data-testid="solver-plugin-run-all"
            disabled={running || !validation.ok}
            aria-label={tr('ws.bench.run_all') + ': ' + (selectedPlugin ? selectedPlugin.name : '')}
            title={tr('ws.bench.run_all') + ': ' + (selectedPlugin ? selectedPlugin.name : '')}
            onClick={() => { void handleRunAll(); }}
          >
            {tr('ws.bench.run_all')}
          </button>
        </div>
      </div>

      {!contract.hasExternal ? (
        <div className="bench-banner" role="status" data-testid="solver-plugin-no-external">
          {tr('solverPlugin.no_external')}
        </div>
      ) : null}

      {validation.ok ? (
        <div className="bench-sub" data-testid="solver-plugin-valid">{tr('solverPlugin.validation_ok')}</div>
      ) : (
        <div className="bench-banner" role="alert" data-testid="solver-plugin-invalid">{validation.errors.join(' ')}</div>
      )}

      <details className="bench-sub" data-testid="solver-plugin-json-wrap">
        <summary>{tr('solverPlugin.json_preview')}</summary>
        <pre className="bench-json" data-testid="solver-plugin-json">{previewJson}</pre>
        <button type="button" className="bench-btn" data-testid="solver-plugin-copy-json" onClick={handleCopyJson}>
          {copied ? tr('solverPlugin.copied_json') : tr('solverPlugin.copy_json')}
        </button>
      </details>

      {error ? (
        <div className="bench-banner" role="alert" data-testid="solver-plugin-error">{error}</div>
      ) : null}

      {result ? (
        <div className="bench-kpis" data-testid="solver-plugin-result">
          <div className="bench-kpi">
            <span className="bench-kpi-lbl">{tr('solverPlugin.feasibility')}</span>
            <span
              className={result.feasible ? 'bench-pill bench-pill-pass' : 'bench-pill bench-pill-fail'}
              data-testid="solver-plugin-feasible"
            >
              {result.feasible
                ? tr('solverPlugin.feasible_ok')
                : tr('solverPlugin.feasible_bad', { n: (result.violations || []).length })}
            </span>
          </div>
          <div className="bench-kpi">
            <span className="bench-kpi-lbl">{tr('solverPlugin.makespan')}</span>
            <span className="bench-kpi-val" data-testid="solver-plugin-makespan">
              {result.kpis && Number.isFinite(Number(result.kpis.makespan)) ? `${result.kpis.makespan} d` : '-'}
              {result.baseline && makespanDelta ? ` (${tr('solverPlugin.vs_baseline')}: ${result.baseline.makespan} d, ${makespanDelta})` : ''}
            </span>
          </div>
          <div className="bench-kpi">
            <span className="bench-kpi-lbl">{tr('solverPlugin.runtime')}</span>
            <span className="bench-kpi-val" data-testid="solver-plugin-runtime">
              {`${Number(result.solverDurationMs || 0).toFixed(2)} ms / ${Number(result.totalRoundTripMs || 0).toFixed(2)} ms`}
            </span>
          </div>
          <div className="bench-kpi">
            <span className="bench-kpi-lbl">{tr('solverPlugin.baseline_runtime')}</span>
            <span className="bench-kpi-val">
              {result.baseline ? `${Number(result.baseline.durationMs || 0).toFixed(3)} ms` : '-'}
            </span>
          </div>
        </div>
      ) : null}

      {rows.length > 0 ? (
        <div className="bench-table-wrap" data-testid="solver-plugin-h2h-chart">
          <table className="bench-table" data-testid="solver-plugin-h2h-table">
            <thead>
              <tr>
                <th>{tr('solverPlugin.select_label')}</th>
                <th>{tr('ws.bench.col_suite')}</th>
                <th>{tr('solverPlugin.feasibility')}</th>
                <th className="num">{tr('solverPlugin.makespan')}</th>
                <th className="num">{tr('ws.bench.col_delta')}</th>
                <th>{tr('ws.bench.col_parity')}</th>
                <th className="num">{tr('solverPlugin.runtime')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const barPct = Math.max(4, Math.min(100, Math.round((row.solverDurationMs / maxRowMs) * 100)));
                return (
                  <tr key={row.key} data-testid={`solver-plugin-row-${row.pluginId}`}>
                    <td>{row.pluginName}</td>
                    <td><span className="bench-pill">{`${row.transport} / ${row.priorityRule}`}</span></td>
                    <td>
                      <span className={row.feasible ? 'bench-pill bench-pill-pass' : 'bench-pill bench-pill-fail'}>
                        {row.feasible ? tr('solverPlugin.feasible_ok') : 'FAIL'}
                      </span>
                    </td>
                    <td className="num">{row.makespan != null ? `${row.makespan} d` : '-'}</td>
                    <td className="num">
                      {row.deltaMakespan != null ? `${row.deltaMakespan >= 0 ? '+' : ''}${row.deltaMakespan.toFixed(2)} d` : '-'}
                    </td>
                    <td>
                      {row.parity ? (
                        <span className={row.parity.exact ? 'bench-pill bench-pill-pass' : 'bench-pill bench-pill-warn'}>
                          {`${row.parity.parityPct.toFixed(1)}% (${row.parity.matched}/${row.parity.total})`}
                        </span>
                      ) : '-'}
                    </td>
                    <td className="num">
                      <span className="bench-bar-track" aria-hidden="true">
                        <span className="bench-bar-fill" style={{ width: `${barPct}%` }} />
                      </span>
                      {`${row.solverDurationMs.toFixed(2)} / ${row.totalRoundTripMs.toFixed(2)} ms`}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}

      {result && result.violations && result.violations.length > 0 ? (
        <ul className="bench-sub" data-testid="solver-plugin-violations">
          {result.violations.slice(0, 5).map((v, idx) => (
            <li key={`${v.kind}-${idx}`}>{v.message}</li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function fallbackCopy(text: string, done: () => void) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  try { document.execCommand('copy'); } catch { /* ignore */ }
  ta.remove();
  done();
}
