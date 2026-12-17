import React, { useMemo, useState } from 'react';
import { tr, addStrings } from '../../i18n/index.js';
import benchStrings from '../../i18n/ws/benchmark.json' with { type: 'json' };
import {
  ALL_SUITE_IDS,
  ALL_SUITE_META,
  SLV_SUITE_META,
  compareToBaseline,
  formatReportMarkdown,
  runAllBenchSuites,
} from '../../analysis/benchmark/engineBench.js';
import { BENCH_BASELINE, BENCH_FIXTURES } from '../../analysis/benchmark/fixturesBrowser.js';
import SolverPluginPanel from '../../views/SolverPluginPanel.jsx';
import './benchmarkTab.css';

addStrings(benchStrings);
const CLI_CMD = 'npm run bench';
const CLI_GATE_CMD = 'npm run bench:engine:gate';

function copyText(text) {
  if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
    return;
  }
  fallbackCopy(text);
}

function fallbackCopy(text) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  try { document.execCommand('copy'); } catch { void 0; }
  ta.remove();
}

function downloadJson(filename, obj) {
  const text = JSON.stringify(obj, null, 2) + '\n';
  try {
    const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  } catch {
    fallbackCopy(text);
  }
}

function formatSize(size, unit) {
  if (unit === 'bytes') return (size / 1024).toFixed(1) + ' KB';
  return size.toLocaleString() + ' ' + unit;
}

function statusPillClass(status) {
  if (status === 'PASS') return 'bench-pill bench-pill-pass';
  if (status === 'WARN') return 'bench-pill bench-pill-warn';
  if (status === 'FAIL') return 'bench-pill bench-pill-fail';
  return 'bench-pill';
}

export default function F212Window() {
  const [runs, setRuns] = useState(3);
  const [suiteFilter, setSuiteFilter] = useState('all');
  const [running, setRunning] = useState(false);
  const [report, setReport] = useState(null);
  const [banner, setBanner] = useState('');

  const totalCaseCount = useMemo(
    () => ALL_SUITE_IDS.reduce((n, sid) => n + ALL_SUITE_META[sid].cases.length, 0),
    [],
  );

  const comparison = useMemo(
    () => (report ? compareToBaseline(report, BENCH_BASELINE) : null),
    [report],
  );

  const cmpById = useMemo(
    () => new Map(((comparison && comparison.rows) || []).map((r) => [r.id, r])),
    [comparison],
  );

  const allCases = useMemo(() => {
    const out = [];
    for (const sid of ALL_SUITE_IDS) {
      if (suiteFilter !== 'all' && suiteFilter !== sid) continue;
      for (const c of ALL_SUITE_META[sid].cases) {
        out.push({ ...c, suiteId: sid });
      }
    }
    return out;
  }, [suiteFilter]);

  const resultById = useMemo(
    () => new Map(((report && report.cases) || []).map((c) => [c.id, c])),
    [report],
  );

  const maxMedian = useMemo(() => {
    const vals = ((report && report.cases) || []).map((c) => c.stats.medianMs);
    return Math.max(0.001, ...vals);
  }, [report]);

  const scaleSummary = useMemo(() => {
    const r10 = resultById.get('slv-scale-10k');
    const r35 = resultById.get('slv-scale-35k');
    if (!r10 && !r35) return '-';
    const s10 = r10 ? `${r10.stats.medianMs.toFixed(1)} ms` : '-';
    const s35 = r35 ? `${r35.stats.medianMs.toFixed(1)} ms` : '-';
    return `${s10} / ${s35}`;
  }, [resultById]);

  const paritySummary = useMemo(() => {
    if (!report) return tr('ws.bench.idle');
    const checked = report.cases.filter((c) => c.parityOk !== undefined && c.parityOk !== null);
    if (!checked.length) return tr('ws.bench.idle');
    const okCount = checked.filter((c) => c.parityOk === true).length;
    return okCount === checked.length ? `PASS (${okCount}/${checked.length})` : `FAIL (${okCount}/${checked.length})`;
  }, [report]);

  const executeSuites = (suites) => {
    setRunning(true);
    setBanner('');
    setTimeout(async () => {
      try {
        const next = await runAllBenchSuites(BENCH_FIXTURES, { runs, warmup: 1, suites });
        setReport((prev) => {
          if (!prev || suites.length === ALL_SUITE_IDS.length) return next;
          const byId = new Map(prev.cases.map((c) => [c.id, c]));
          for (const c of next.cases) byId.set(c.id, c);
          const merged = [];
          for (const sid of ALL_SUITE_IDS) {
            for (const def of ALL_SUITE_META[sid].cases) {
              if (byId.has(def.id)) merged.push(byId.get(def.id));
            }
          }
          return { ...next, suites: [...new Set([...prev.suites, ...suites])], cases: merged };
        });
      } catch (err) {
        setBanner(String(err && err.message ? err.message : err));
      } finally {
        setRunning(false);
      }
    }, 16);
  };

  const handleCopyMd = () => {
    if (!report) return;
    copyText(formatReportMarkdown(report, comparison));
    setBanner(tr('ws.bench.copied'));
  };

  const handleExport = () => {
    if (!report) return;
    downloadJson('solvarium-engine-benchmark.json', { report, comparison });
  };

  const gateLabel = !comparison
    ? tr('ws.bench.idle')
    : comparison.ok
      ? `PASS (${comparison.passed}/${comparison.rows.length})`
      : `FAIL (${comparison.failed} failed)`;

  const scaleCases = SLV_SUITE_META['slv-scale'].cases;

  return (
    <div className="bench-wrap" data-screen="F212" data-testid="f212-root">
      <div className="bench-hdr">
        <div className="bench-ttl-col">
          <div className="bench-ttl">
            <span className="bench-code">{'F212'}</span>
            <span>{tr('ws.bench.title')}</span>
          </div>
          <div className="bench-sub">{tr('ws.bench.subtitle')}</div>
        </div>
        <div className="bench-actions">
          <label htmlFor="bench-runs-sel" className="bench-sub">{tr('ws.bench.runs')}</label>
          <select
            id="bench-runs-sel"
            className="bench-select"
            data-testid="bench-runs-select"
            value={runs}
            disabled={running}
            onChange={(e) => setRuns(Number(e.target.value) || 3)}
          >
            <option value={1}>{'1'}</option>
            <option value={3}>{'3'}</option>
            <option value={5}>{'5'}</option>
          </select>
          <button
            type="button"
            className="bench-btn bench-btn-primary"
            data-testid="bench-run-all"
            disabled={running}
            onClick={() => executeSuites([...ALL_SUITE_IDS])}
          >
            {running ? tr('ws.bench.running') : tr('ws.bench.run_all')}
          </button>
          <button
            type="button"
            className="bench-btn"
            data-testid="bench-copy-md"
            disabled={!report || running}
            onClick={handleCopyMd}
          >
            {tr('ws.bench.copy_md')}
          </button>
          <button
            type="button"
            className="bench-btn"
            data-testid="bench-export-json"
            disabled={!report || running}
            onClick={handleExport}
          >
            {tr('ws.bench.export_json')}
          </button>
          <button
            type="button"
            className="bench-btn"
            data-testid="bench-reset"
            disabled={!report || running}
            onClick={() => { setReport(null); setBanner(''); }}
          >
            {tr('ws.bench.reset')}
          </button>
        </div>
      </div>

      {banner ? <div className="bench-banner" role="status" data-testid="bench-banner">{banner}</div> : null}

      <div className="bench-kpis" data-testid="bench-kpis">
        <div className="bench-kpi">
          <span className="bench-kpi-lbl">{tr('ws.bench.kpi_cases')}</span>
          <span className="bench-kpi-val" data-testid="bench-kpi-cases">
            {`${report ? report.cases.length : 0} / ${totalCaseCount}`}
          </span>
        </div>
        <div className="bench-kpi">
          <span className="bench-kpi-lbl">{tr('ws.bench.kpi_gate')}</span>
          <span className="bench-kpi-val" data-testid="bench-kpi-gate">{gateLabel}</span>
        </div>
        <div className="bench-kpi">
          <span className="bench-kpi-lbl">{tr('ws.bench.kpi_scale')}</span>
          <span className="bench-kpi-val" data-testid="bench-kpi-scale">{scaleSummary}</span>
        </div>
        <div className="bench-kpi">
          <span className="bench-kpi-lbl">{tr('ws.bench.kpi_parity')}</span>
          <span className="bench-kpi-val" data-testid="bench-kpi-parity">{paritySummary}</span>
        </div>
        <div className="bench-kpi">
          <span className="bench-kpi-lbl">{tr('ws.bench.kpi_elapsed')}</span>
          <span className="bench-kpi-val" data-testid="bench-kpi-elapsed">
            {report ? `${report.totalMs.toFixed(1)} ms` : '-'}
          </span>
        </div>
      </div>

      <div className="bench-suites" data-testid="bench-suite-cards">
        {ALL_SUITE_IDS.map((sid) => {
          const meta = ALL_SUITE_META[sid];
          const active = suiteFilter === sid;
          const suiteRows = meta.cases.map((c) => cmpById.get(c.id)).filter(Boolean);
          const suiteStatus = !suiteRows.length
            ? null
            : suiteRows.some((r) => r.status === 'FAIL')
              ? 'FAIL'
              : suiteRows.some((r) => r.status === 'WARN')
                ? 'WARN'
                : suiteRows.every((r) => r.status === 'PASS')
                  ? 'PASS'
                  : 'SKIP';
          return (
            <div
              key={sid}
              className={'bench-suite-card' + (active ? ' is-active' : '')}
              data-testid={'bench-suite-' + sid}
            >
              <div className="bench-suite-top">
                <span className="bench-suite-name">{meta.name}</span>
                <div className="bench-suite-badges">
                  {suiteStatus ? (
                    <span className={statusPillClass(suiteStatus)} data-testid={'bench-suite-status-' + sid}>
                      {suiteStatus}
                    </span>
                  ) : null}
                  <span className="bench-pill">{`${meta.cases.length} ${meta.cases.length === 1 ? 'case' : 'cases'}`}</span>
                </div>
              </div>
              <div className="bench-suite-desc">{meta.description}</div>
              <div className="bench-suite-foot">
                <button
                  type="button"
                  className="bench-btn"
                  data-testid={'bench-filter-' + sid}
                  onClick={() => setSuiteFilter(active ? 'all' : sid)}
                >
                  {active ? tr('ws.bench.suite_all') : meta.short}
                </button>
                <button
                  type="button"
                  className="bench-btn"
                  data-testid={'bench-run-' + sid}
                  disabled={running}
                  onClick={() => executeSuites([sid])}
                >
                  {tr('ws.bench.run_suite')}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <div className="bench-scale-panel" data-testid="bench-slv-scale-panel">
        <div className="bench-scale-hdr">
          <div className="bench-ttl-col">
            <span className="bench-scale-title">{tr('ws.bench.scale_title')}</span>
            <span className="bench-sub">{tr('ws.bench.scale_sub')}</span>
          </div>
          <button
            type="button"
            className="bench-btn"
            data-testid="bench-run-slv-scale-quick"
            disabled={running}
            onClick={() => executeSuites(['slv-scale'])}
          >
            {tr('ws.bench.run_suite')}
          </button>
        </div>
        <div className="bench-table-wrap">
          <table className="bench-table" data-testid="bench-slv-scale-table">
            <thead>
              <tr>
                <th>{tr('ws.bench.col_scale')}</th>
                <th className="num">{tr('ws.bench.col_links')}</th>
                <th className="num">{tr('ws.bench.col_wasm_cpm')}</th>
                <th className="num">{tr('ws.bench.col_js_cpm')}</th>
                <th className="num">{tr('ws.bench.col_speedup')}</th>
                <th className="num">{tr('ws.bench.col_slv_rt')}</th>
                <th className="num">{tr('ws.bench.col_budget')}</th>
                <th>{tr('ws.bench.col_parity')}</th>
              </tr>
            </thead>
            <tbody>
              {scaleCases.map((def) => {
                const res = resultById.get(def.id);
                const d = res && res.digest;
                const budgetPass = res && def.budgetMs != null ? res.stats.medianMs <= def.budgetMs : null;
                const parityPass = res ? res.parityOk === true : null;
                const parityStatus = !res ? tr('ws.bench.idle') : parityPass ? 'PASS' : 'FAIL';
                return (
                  <tr key={def.id} data-testid={'bench-scale-row-' + def.id}>
                    <td>{def.label}</td>
                    <td className="num">{d && d.links != null ? d.links.toLocaleString() : '-'}</td>
                    <td className="num" data-testid={'bench-scale-wasm-' + def.id}>
                      {d && d.wasmCpmMs != null ? d.wasmCpmMs.toFixed(2) : '-'}
                    </td>
                    <td className="num">{d && d.jsOracleMs != null ? d.jsOracleMs.toFixed(2) : '-'}</td>
                    <td className="num">{d && d.speedup ? `${d.speedup.toFixed(2)}x` : '-'}</td>
                    <td className="num">
                      {d && d.slvRoundtripMs != null
                        ? `${d.slvRoundtripMs.toFixed(1)} (${((d.slvBytesLen || 0) / 1024).toFixed(1)} KB)`
                        : '-'}
                    </td>
                    <td className="num">
                      {def.budgetMs != null ? (
                        <span className={budgetPass == null ? 'bench-pill' : budgetPass ? 'bench-pill bench-pill-pass' : 'bench-pill bench-pill-fail'}>
                          {`< ${def.budgetMs} ms`}
                        </span>
                      ) : '-'}
                    </td>
                    <td>
                      <span
                        className={parityPass == null ? 'bench-pill' : parityPass ? 'bench-pill bench-pill-pass' : 'bench-pill bench-pill-fail'}
                        data-testid={'bench-parity-' + def.id}
                      >
                        {parityStatus}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {!report ? <div className="bench-sub" data-testid="bench-empty-hint">{tr('ws.bench.empty_hint')}</div> : null}

      <div className="bench-table-wrap">
        <table className="bench-table" data-testid="bench-results-table">
          <thead>
            <tr>
              <th>{tr('ws.bench.col_suite')}</th>
              <th>{tr('ws.bench.col_case')}</th>
              <th className="num">{tr('ws.bench.col_size')}</th>
              <th className="num">{tr('ws.bench.col_median')}</th>
              <th className="num">{tr('ws.bench.col_p95')}</th>
              <th className="num">{tr('ws.bench.col_throughput')}</th>
              <th className="num">{tr('ws.bench.col_baseline')}</th>
              <th className="num">{tr('ws.bench.col_delta')}</th>
              <th>{tr('ws.bench.col_status')}</th>
            </tr>
          </thead>
          <tbody>
            {allCases.map((def) => {
              const res = resultById.get(def.id);
              const cmp = cmpById.get(def.id);
              const baseCase = BENCH_BASELINE && BENCH_BASELINE.cases && BENCH_BASELINE.cases[def.id];
              const pct = res ? Math.min(100, Math.round((res.stats.medianMs / maxMedian) * 100)) : 0;
              const status = cmp ? cmp.status : tr('ws.bench.idle');
              const pillCls = cmp ? statusPillClass(cmp.status) : 'bench-pill';
              return (
                <tr key={def.id} data-testid={'bench-row-' + def.id}>
                  <td>{ALL_SUITE_META[def.suiteId].short}</td>
                  <td>{def.label}</td>
                  <td className="num">
                    {res ? formatSize(res.size, res.sizeUnit) : (baseCase ? formatSize(baseCase.size, baseCase.sizeUnit) : '-')}
                  </td>
                  <td className="num" data-testid={'bench-median-' + def.id}>
                    {res ? (
                      <>
                        <span className="bench-bar-track" aria-hidden="true">
                          <span className="bench-bar-fill" style={{ width: pct + '%' }} />
                        </span>
                        {res.stats.medianMs.toFixed(3)}
                      </>
                    ) : '-'}
                  </td>
                  <td className="num">{res ? res.stats.p95Ms.toFixed(3) : '-'}</td>
                  <td className="num">{res ? `${res.throughput.toLocaleString()} ${res.throughputUnit}` : '-'}</td>
                  <td className="num">{baseCase ? baseCase.medianMs.toFixed(3) : '-'}</td>
                  <td className="num">
                    {cmp && cmp.deltaPct != null ? `${cmp.deltaPct >= 0 ? '+' : ''}${cmp.deltaPct.toFixed(1)}%` : '-'}
                  </td>
                  <td>
                    <span className="bench-status-group">
                      <span className={pillCls} data-testid={'bench-status-' + def.id}>{status}</span>
                      {res && res.parityLabel ? (
                        <span className={res.parityOk ? 'bench-pill bench-pill-accent' : 'bench-pill bench-pill-fail'}>
                          {res.parityLabel}
                        </span>
                      ) : null}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <SolverPluginPanel />

      <div className="bench-foot">
        <span>
          {tr('ws.bench.cli_hint')}{' '}
          <code className="bench-cmd">{CLI_CMD}</code>{' '}
          <code className="bench-cmd">{CLI_GATE_CMD}</code>
        </span>
        <span>
          {BENCH_BASELINE && BENCH_BASELINE.generatedAt
            ? `Baseline: ${BENCH_BASELINE.generatedAt.slice(0, 10)} (${BENCH_BASELINE.environment?.platform}/${BENCH_BASELINE.environment?.arch})`
            : ''}
        </span>
      </div>
    </div>
  );
}
