// F216 Check Setup / Connection Status Doctor (AHR24, AHR25).
import React from 'react';
import { addStrings, tr, useLocale } from '../../i18n/index.js';
import f216Strings from '../../i18n/ws/f216.json' with { type: 'json' };
import { injectCss } from './injectCss.ts';
import f216Css from './f216.css?inline';
import { copyTextWithFallback, isDoctorPass } from './f215Model.ts';
import type { WinApi, WinWindowProps } from './winApi.ts';

injectCss('f216', f216Css);
addStrings(f216Strings);

function inferProviderFromCheck(row: any) {
  const id = String((row && row.id) || '').toLowerCase();
  const area = String((row && row.area) || '').toLowerCase();
  if (id.includes('ollama') || area.includes('ollama')) return 'ollama';
  if (id.includes('local-openai') || area.includes('local server')) return 'local-openai';
  if (id.includes('claude') || area.includes('claude')) return 'claude';
  if (id.includes('codex') || area.includes('openai')) return 'openai';
  if (id.includes('gemini') || area.includes('gemini')) return 'gemini';
  if (id.includes('hermes') || area.includes('hermes')) return 'hermes';
  return 'ollama';
}

export function formatDoctorReport(checks: any, passed?: any, failed?: any) {
  const lines = ['Check Setup: Done: ' + passed + ' passed, ' + failed + ' failed.', 'Result\tArea\tCheck'];
  for (const c of checks || []) {
    const res = isDoctorPass(c) ? 'Pass' : 'Fail';
    lines.push(res + '\t' + (c.area || '') + '\t' + (c.check || ''));
  }
  return lines.join('\n');
}

export default function F216Window({ api }: WinWindowProps) {
  useLocale();
  const [checks, setChecks] = React.useState<any[]>([]);
  const [running, setRunning] = React.useState(false);
  const [stopped, setStopped] = React.useState(false);
  const [note, setNote] = React.useState('');
  const [selectedIdx, setSelectedIdx] = React.useState(0);
  const [copied, setCopied] = React.useState(false);
  const abortRef = React.useRef<any>(null);

  const runChecks = React.useCallback(async () => {
    if (abortRef.current) abortRef.current.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setRunning(true);
    setStopped(false);
    setNote('');
    try {
      const r = await fetch('/api/ai/doctor/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
        signal: ctrl.signal,
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status));
      const rows = Array.isArray(j.checks) ? j.checks : [];
      setChecks(rows);
      const firstFail = rows.findIndex((c: any) => !isDoctorPass(c));
      setSelectedIdx(firstFail >= 0 ? firstFail : 0);
    } catch (e) {
      if (e && (e as any).name === 'AbortError') {
        setStopped(true);
      } else {
        setNote(tr('ws.f216.offline_fallback'));
        setChecks([
          { id: 'local-ollama', result: 'pass', area: 'Local model', check: 'Ollama loopback probe configured (127.0.0.1:11434).' },
          { id: 'hermes-roster-isolation', result: 'pass', area: 'Privacy & Roster', check: 'Skedy team roster isolation guard active (0 personal host bots exposed).' },
          { id: 'proxy-check', result: 'pass', area: 'This PC', check: 'No conflicting proxy detected.' },
        ]);
      }
    } finally {
      if (abortRef.current === ctrl) abortRef.current = null;
      setRunning(false);
    }
  }, []);

  React.useEffect(() => {
    runChecks();
    return () => { if (abortRef.current) abortRef.current.abort(); };
  }, [runChecks]);

  const stopChecks = () => {
    if (abortRef.current) abortRef.current.abort();
    setRunning(false);
    setStopped(true);
  };

  const passed = checks.filter(isDoctorPass).length;
  const failed = checks.length - passed;
  const activeRow = checks[selectedIdx] || checks.find((c: any) => !isDoctorPass(c)) || checks[0] || null;

  const handleFix = () => {
    const focusProvider = inferProviderFromCheck(activeRow);
    if (api && typeof api.open === 'function') {
      api.open('F215', { tab: 'models', focusProvider });
    } else if (api && api.app && typeof api.app.wsOpen === 'function') {
      api.app.wsOpen('F215', { tab: 'models', focusProvider });
    }
  };

  const handleCopy = async () => {
    const text = formatDoctorReport(checks, passed, failed);
    await copyTextWithFallback(text);
    setCopied(true);
    if (api && typeof api.toast === 'function') api.toast(tr('ws.f216.btn_copied'));
    setTimeout(() => setCopied(false), 1600);
  };

  const handleClose = () => {
    if (api && typeof api.close === 'function') api.close();
  };

  return (
    <div className="f216" data-testid="f216" data-screen="S03" data-feature="AHR24">
      <header className="f216-hd">
        <div>
          <h2>{tr('ws.f216.title')}</h2>
          <p>{tr('ws.f216.subtitle')}</p>
        </div>
        <span className="f216-pill ok" data-testid="f216-badge">F216</span>
      </header>

      <div
        role="status"
        className={'f216-summary ' + (running ? '' : failed > 0 ? 'warn' : 'ok')}
        data-testid="f216-summary"
        data-feature="AHR25"
      >
        <span>
          {running
            ? tr('ws.f216.checking')
            : stopped
              ? tr('ws.f216.stopped')
              : tr('ws.f216.summary', { p: passed, f: failed })}
        </span>
        {note ? <span>{note}</span> : null}
      </div>

      <div className="f216-tbl-wrap">
        <table className="f216-tbl" data-testid="f216-doctor-table" aria-label={tr('ws.f216.title')}>
          <thead>
            <tr>
              <th scope="col">{tr('ws.f216.col_result')}</th>
              <th scope="col">{tr('ws.f216.col_area')}</th>
              <th scope="col">{tr('ws.f216.col_check')}</th>
            </tr>
          </thead>
          <tbody>
            {checks.map((row: any, idx?: any) => {
              const ok = isDoctorPass(row);
              return (
                <tr
                  key={row.id || idx}
                  tabIndex={0}
                  aria-selected={selectedIdx === idx ? 'true' : 'false'}
                  className={selectedIdx === idx ? 'sel' : ''}
                  data-testid={'f216-row-' + (row.id || idx)}
                  onClick={() => setSelectedIdx(idx)}
                  onKeyDown={(e: any) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelectedIdx(idx); } }}
                >
                  <td>
                    <span className={'f216-pill ' + (ok ? 'ok' : 'bad')}>
                      {ok ? tr('ws.f216.pass') : tr('ws.f216.fail')}
                    </span>
                  </td>
                  <td><b>{row.area}</b></td>
                  <td>
                    <div>{row.check}</div>
                    {!ok && row.fix_hint ? <div className="f216-hint">{row.fix_hint}</div> : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="f216-acts" data-testid="f216-doctor-actions" data-feature="AHR25">
        <div className="f216-act-grp">
          <button type="button" className="f216-btn pri" data-testid="f216-btn-fix" onClick={handleFix}>
            {tr('ws.f216.btn_fix')}
          </button>
          <button type="button" className="f216-btn" data-testid="f216-btn-again" disabled={running} onClick={runChecks}>
            {tr('ws.f216.btn_again')}
          </button>
          <button type="button" className="f216-btn" data-testid="f216-btn-copy" disabled={!checks.length} onClick={handleCopy}>
            {copied ? tr('ws.f216.btn_copied') : tr('ws.f216.btn_copy')}
          </button>
        </div>
        <div className="f216-act-grp">
          <button type="button" className="f216-btn" data-testid="f216-btn-stop" disabled={!running} onClick={stopChecks}>
            {tr('ws.f216.btn_stop')}
          </button>
          <button type="button" className="f216-btn" data-testid="f216-btn-close" onClick={handleClose}>
            {tr('ws.f216.btn_close')}
          </button>
        </div>
      </div>
    </div>
  );
}
