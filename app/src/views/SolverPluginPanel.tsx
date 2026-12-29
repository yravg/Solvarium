import React, { useEffect, useMemo, useState } from 'react';
import { tr } from '../i18n/index.js';
import { Select } from '../design/ui/index.jsx';
import {
  BUILTIN_BROWSER_PLUGINS,
  buildCleanRoomBenchSchedule,
  fetchServerSolverPlugins,
  runSolverPluginHeadToHead,
} from '../plugins/solverPluginClient.js';
import {
  buildSolverRequestPreview,
  formatSolverRequestJson,
  solverContractInfo,
  validateSolverRequest,
  type SolverPluginMeta,
} from '../plugins/solverPluginContract.ts';

type HeadToHeadResult = {
  feasible?: boolean;
  violations?: Array<{ kind?: string; message?: string }>;
  kpis?: { makespan?: number };
  baseline?: { makespan?: number; durationMs?: number };
  solverDurationMs?: number;
  totalRoundTripMs?: number;
};

export default function SolverPluginPanel() {
  const [plugins, setPlugins] = useState<SolverPluginMeta[]>(BUILTIN_BROWSER_PLUGINS as SolverPluginMeta[]);
  const [serverEnabled, setServerEnabled] = useState(false);
  const [selectedId, setSelectedId] = useState(BUILTIN_BROWSER_PLUGINS[0].id);
  const [preset, setPreset] = useState('riverside-rcpsp');
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<HeadToHeadResult | null>(null);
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
  const preview = useMemo(() => buildSolverRequestPreview(preset, 42, 'LFT'), [preset]);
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

  const handleCopyJson = () => {
    const text = previewJson;
    const done = () => { setCopied(true); setTimeout(() => setCopied(false), 1500); };
    if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(() => fallbackCopy(text, done));
      return;
    }
    fallbackCopy(text, done);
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
      }) as HeadToHeadResult;
      setResult(out);
      if (!contract.hasExternal) setError('');
    } catch (err) {
      const msg = String((err as Error)?.message || err);
      setError(msg);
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
          <button
            type="button"
            className="bench-btn bench-btn-primary"
            data-testid="solver-plugin-run"
            disabled={running || !validation.ok}
            onClick={() => { void handleRun(); }}
          >
            {running ? tr('solverPlugin.running') : tr('solverPlugin.run')}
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
