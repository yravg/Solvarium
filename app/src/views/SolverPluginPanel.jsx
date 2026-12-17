import React, { useEffect, useMemo, useState } from 'react';
import { tr } from '../i18n/index.js';
import { Select } from '../design/ui/index.jsx';
import {
  BUILTIN_BROWSER_PLUGINS,
  buildCleanRoomBenchSchedule,
  fetchServerSolverPlugins,
  runSolverPluginHeadToHead,
} from '../plugins/solverPluginClient.js';

export default function SolverPluginPanel() {
  const [plugins, setPlugins] = useState(BUILTIN_BROWSER_PLUGINS);
  const [serverEnabled, setServerEnabled] = useState(false);
  const [selectedId, setSelectedId] = useState(BUILTIN_BROWSER_PLUGINS[0].id);
  const [preset, setPreset] = useState('riverside-rcpsp');
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    fetchServerSolverPlugins().then((info) => {
      if (!alive) return;
      if (info.plugins && info.plugins.length) {
        setPlugins(info.plugins);
      }
      setServerEnabled(Boolean(info.serverPluginsEnabled));
    });
    return () => { alive = false; };
  }, []);

  const selectedPlugin = useMemo(
    () => plugins.find((p) => p.id === selectedId) || plugins[0],
    [plugins, selectedId],
  );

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

  const handleRun = async () => {
    setRunning(true);
    setError('');
    try {
      const project = buildCleanRoomBenchSchedule(preset);
      const out = await runSolverPluginHeadToHead({
        plugin: selectedPlugin,
        project,
        seed: 42,
      });
      setResult(out);
    } catch (err) {
      setError(String(err && err.message ? err.message : err));
    } finally {
      setRunning(false);
    }
  };

  const makespanDelta = useMemo(() => {
    if (!result || !result.kpis || !result.baseline) return null;
    const d = result.kpis.makespan - result.baseline.makespan;
    return `${d >= 0 ? '+' : ''}${d.toFixed(2)}`;
  }, [result]);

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
        </div>
        <div className="bench-actions">
          <Select
            aria-label={tr('solverPlugin.preset_label')}
            data-testid="solver-plugin-preset"
            value={preset}
            disabled={running}
            options={presetOptions}
            onChange={(e) => setPreset(e.target.value)}
          />
          <Select
            aria-label={tr('solverPlugin.select_label')}
            data-testid="solver-plugin-select"
            value={selectedId}
            disabled={running}
            options={pluginOptions}
            onChange={(e) => setSelectedId(e.target.value)}
          />
          <button
            type="button"
            className="bench-btn bench-btn-primary"
            data-testid="solver-plugin-run"
            disabled={running}
            onClick={handleRun}
          >
            {running ? tr('solverPlugin.running') : tr('solverPlugin.run')}
          </button>
        </div>
      </div>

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
              {result.kpis ? `${result.kpis.makespan} d` : '-'}
              {result.baseline ? ` (${tr('solverPlugin.vs_baseline')}: ${result.baseline.makespan} d, ${makespanDelta})` : ''}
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
