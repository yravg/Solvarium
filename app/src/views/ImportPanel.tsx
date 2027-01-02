// @ts-nocheck
import React from 'react';
import { tr } from '../i18n/index.js';
import { bestEffort } from '../util/safe.ts';
import HelpDot from '../help/HelpDot.tsx';
import { IMPORT_TEMPLATES, downloadImportTemplate } from '../io/importTemplates.ts';
import { buildImportLogText, normalizeWarnings } from '../io/importSummary.ts';
import { downloadFile } from '../util/download.ts';

const GUIDE = { SPJ: 'import-spider', XLSX: 'import-excel', CSV: 'import-excel' };

function copyTextFallback(text) {
  if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
    return navigator.clipboard.writeText(text).catch(() => copyExec(text));
  }
  return Promise.resolve(copyExec(text));
}

function copyExec(text) {
  if (typeof document === 'undefined') return;
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  try { document.execCommand('copy'); } catch (e) { bestEffort('import log clipboard fallback')(e); }
  document.body.removeChild(ta);
}

export function ImportTemplatesMenu({ project = null }) {
  const [open, setOpen] = React.useState(false);
  const go = (id) => { try { downloadImportTemplate(id, { project }); } catch (e) { console.warn('template download failed', e); } setOpen(false); };
  return (
    <span style={{ position: 'relative', display: 'inline-block' }} data-testid="import-templates">
      <button type="button" className="imp-btn" onClick={() => setOpen(o => !o)} aria-haspopup="menu" aria-expanded={open} data-testid="import-templates-btn" title={tr('import.tpl_hint')}>
        {tr('import.tpl_menu')} ▾
      </button>
      {open ? (
        <div role="menu" data-testid="import-templates-list"
          style={{ position: 'absolute', right: 0, top: '100%', marginTop: 4, minWidth: 210, zIndex: 20, background: 'var(--surface)', border: '1px solid var(--line-2)', borderRadius: 'var(--radius-md, 8px)', boxShadow: 'var(--shadow-pop)', padding: 4 }}
          onKeyDown={e => { if (e.key === 'Escape') setOpen(false); }}>
          <div style={{ fontSize: 'var(--fs-2xs, 10px)', color: 'var(--muted)', padding: '4px 8px 6px', lineHeight: 1.35 }}>{tr('import.tpl_hint')}</div>
          {IMPORT_TEMPLATES.map(t => (
            <button key={t.id} type="button" role="menuitem" data-testid={'import-template-' + t.id} onClick={() => go(t.id)}
              style={{ display: 'block', width: '100%', textAlign: 'left', border: 'none', background: 'transparent', color: 'var(--text)', fontSize: 'var(--fs-xs, 12px)', padding: '5px 8px', borderRadius: 'var(--radius-sm, 5px)', cursor: 'pointer' }}>
              {tr(t.label)}{t.needsProject && !project ? <span style={{ color: 'var(--muted)' }}> · {tr('import.tpl_blank')}</span> : null}
            </button>
          ))}
        </div>
      ) : null}
    </span>
  );
}

export default function ImportPanel({ s, onClose, onOpenGantt, onTryAnother, onAction, onScorecard, onLogic, project = null }: Record<string, any>) {
  const [logOpen, setLogOpen] = React.useState(false);
  const [copied, setCopied] = React.useState(false);
  React.useEffect(() => { setLogOpen(false); setCopied(false); }, [s]);
  React.useEffect(() => {
    if (!s || !onClose) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [s, onClose]);
  if (!s) return null;

  const isError = s.status === 'error';
  const logText = s.logText || buildImportLogText(s);
  const warningItems = Array.isArray(s.warningItems) ? s.warningItems : normalizeWarnings(s.warnings || []);
  const changes = Array.isArray(s.changes) ? s.changes : [];

  const onCopyLog = () => {
    copyTextFallback(logText).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1800); });
  };
  const onDownloadLog = () => {
    const base = String(s.name || 'import').replace(/\.[^.]+$/, '');
    downloadFile(base + '-import-log.txt', new Blob([logText], { type: 'text/plain;charset=utf-8' }), 'text/plain');
  };

  return (
    <div className="import-panel" data-testid="import-panel" role={isError ? 'alert' : 'region'} aria-label={tr(isError ? 'import.panel_failed' : 'import.panel_summary')}>
      <div className="imp-head">
        <span className={isError ? 'imp-badge err' : 'imp-badge'} data-testid="import-panel-badge">{isError ? 'ERROR' : s.kind}</span>
        <span className="imp-name" title={s.name}>{s.name}</span>
        {!isError ? <HelpDot to={(GUIDE[s.kind] || 'import-xer') + '#panel'} /> : null}
        {!isError ? <ImportTemplatesMenu project={project} /> : null}
        {s.parseMs ? <span className="imp-ms">{s.parseMs} ms</span> : null}
        <button type="button" className="imp-close" onClick={onClose} title={tr('import.close_panel')} aria-label={tr('import.close_panel')} data-testid="import-panel-close">×</button>
      </div>

      {isError ? (
        <div className="imp-err-box" data-testid="import-error-view">
          <div className="imp-err-head" data-testid="import-error-headline">{s.headline || tr('import.err_default')}</div>
          <div className="imp-err-prob" data-testid="import-error-problem">{s.problem}</div>
          {Array.isArray(s.whatToDo) && s.whatToDo.length ? (
            <div>
              <div className="imp-sec-title err">{tr('import.sec_what_to_do')}</div>
              <ol className="imp-steps" data-testid="import-error-steps">
                {s.whatToDo.map((step, i) => <li key={i}>{step}</li>)}
              </ol>
            </div>
          ) : null}
        </div>
      ) : (
        <>
          <div className="imp-grid" data-testid="import-summary-counts">
            {(s.rows || []).map(([k, val]) => (
              <React.Fragment key={k}>
                <span className="imp-k">{k}</span>
                <span className="imp-v">{val}</span>
              </React.Fragment>
            ))}
          </div>

          {s.flags && s.flags.length ? (
            <div className="imp-flags">
              {s.flags.map(f => <span key={f} className="imp-flag">{f}</span>)}
            </div>
          ) : null}

          {changes.length ? (
            <div className="imp-sec" data-testid="import-changes">
              <div className="imp-sec-title">{tr('import.sec_changes', { n: changes.length })}</div>
              <div className="imp-list">
                {changes.slice(0, 12).map((c, i) => (
                  <div key={i} className="imp-item">
                    <div>{c.what}</div>
                    <div className="imp-item-sub">{c.why}</div>
                  </div>
                ))}
                {changes.length > 12 ? <div className="imp-item-sub">{tr('import.more_in_log', { n: changes.length - 12 })}</div> : null}
              </div>
            </div>
          ) : null}

          {s.action && onAction ? (
            <div className="imp-sec">
              <button type="button" className="imp-btn" onClick={onAction} data-testid="import-action" title={s.actionTitle || tr('import.action_hint')}>{s.action}</button>
            </div>
          ) : null}

          {onLogic ? (
            <div className="imp-sec">
              <div className="imp-item-sub" style={{ marginBottom: 4 }}>{tr('logic.banner')}</div>
              <button type="button" className="imp-btn" onClick={onLogic} data-testid="import-logic-repair">{tr('logic.open')}</button>
            </div>
          ) : null}

          {warningItems.length ? (
            <div className="imp-sec" data-testid="import-warnings">
              <div className="imp-sec-title warn">{tr('import.sec_warnings', { n: warningItems.length })}</div>
              <div className="imp-list">
                {warningItems.slice(0, 25).map((w, i) => (
                  <div key={i} className="imp-item">
                    <div>· {w.message}</div>
                    {w.fix ? <div className="imp-fix">{tr('import.fix_prefix')} {w.fix}</div> : null}
                  </div>
                ))}
                {warningItems.length > 25 ? <div className="imp-item-sub">{tr('import.more_in_log', { n: warningItems.length - 25 })}</div> : null}
              </div>
            </div>
          ) : (
            <div className="imp-sec">
              <div className="imp-item-sub" data-testid="import-no-warnings">{tr('import.no_warnings_line')}</div>
            </div>
          )}
        </>
      )}

      <div className="imp-actions">
        {!isError && onOpenGantt ? (
          <button type="button" className="imp-btn primary" onClick={onOpenGantt} data-testid="import-open-gantt">{tr('import.open_gantt')}</button>
        ) : null}
        {isError && onTryAnother ? (
          <button type="button" className="imp-btn primary" onClick={onTryAnother} data-testid="import-try-another">{tr('import.try_another')}</button>
        ) : null}
        <button type="button" className="imp-btn" onClick={() => setLogOpen(o => !o)} aria-expanded={logOpen} data-testid="import-view-log">
          {logOpen ? tr('ws.ph.imp_hide_log') : tr('ws.ph.imp_view_log')}
        </button>
        {!isError && onScorecard ? (
          <button type="button" className="imp-btn" onClick={onScorecard} data-testid="import-open-scorecard">{tr('import.open_scorecard')}</button>
        ) : null}
      </div>

      {logOpen ? (
        <div className="imp-log" data-testid="import-log-view">
          <div className="imp-log-bar">
            <span className="imp-sec-title" style={{ margin: 0 }}>{tr('ws.ph.imp_log_title')}</span>
            <span style={{ display: 'flex', gap: 6 }}>
              <button type="button" className="imp-btn" onClick={onCopyLog} data-testid="import-log-copy">{copied ? tr('ws.ph.imp_copied') : tr('ws.ph.imp_copy')}</button>
              <button type="button" className="imp-btn" onClick={onDownloadLog} data-testid="import-log-download">{tr('import.log_download')}</button>
            </span>
          </div>
          <pre data-testid="import-log-text">{logText}</pre>
        </div>
      ) : null}
    </div>
  );
}
