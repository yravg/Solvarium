import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { tr, useLocale } from '../../i18n/index.js';
import {
  DESKTOP_MCP_TOOLS,
  MCP_CLIENT_TARGETS,
  MCP_SAFETY_MODES,
  appendAuditEntry,
  buildDesktopMcpConfig,
  copyTextReliable,
  evaluateToolPolicy,
  loadMcpSafetyState,
  saveMcpSafetyState,
} from './mcpTypes.ts';
import type {
  McpAuditEntry,
  McpClientTarget,
  McpSafetyMode,
  McpSafetyState,
  McpToolDescriptor,
} from './mcpTypes.ts';
import './mcp-safety.css';

export interface McpSafetyPanelProps {
  onNotify?: (message: string) => void;
}

const MODE_META: Record<
  McpSafetyMode,
  { titleKey: string; descKey: string; pillKey: string; tone: 'ok' | 'warn' | 'bad' }
> = {
  'read-only': {
    titleKey: 'ws.f215.dmcp_mode_ro_t',
    descKey: 'ws.f215.dmcp_mode_ro_d',
    pillKey: 'ws.f215.dmcp_pill_ro',
    tone: 'ok',
  },
  'propose-only': {
    titleKey: 'ws.f215.dmcp_mode_po_t',
    descKey: 'ws.f215.dmcp_mode_po_d',
    pillKey: 'ws.f215.dmcp_pill_po',
    tone: 'warn',
  },
  apply: {
    titleKey: 'ws.f215.dmcp_mode_ap_t',
    descKey: 'ws.f215.dmcp_mode_ap_d',
    pillKey: 'ws.f215.dmcp_pill_ap',
    tone: 'bad',
  },
};

function formatAuditTime(iso: string): string {
  if (!iso) return '—';
  const t = iso.indexOf('T');
  if (t >= 0 && iso.length >= t + 9) return iso.slice(t + 1, t + 9);
  return iso.slice(0, 19);
}

export default function McpSafetyPanel({ onNotify }: McpSafetyPanelProps) {
  useLocale();
  const [state, setState] = useState<McpSafetyState>(() => loadMcpSafetyState());
  const [copied, setCopied] = useState(false);

  const commit = useCallback((updater: (prev: McpSafetyState) => McpSafetyState) => {
    setState((prev) => {
      const next = saveMcpSafetyState({
        ...updater(prev),
        updatedAt: new Date().toISOString(),
      });
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('solv:desktop-mcp-changed', { detail: next }));
      }
      return next;
    });
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onSync = () => setState(loadMcpSafetyState());
    window.addEventListener('solv:desktop-mcp-changed', onSync);
    window.addEventListener('storage', onSync);
    return () => {
      window.removeEventListener('solv:desktop-mcp-changed', onSync);
      window.removeEventListener('storage', onSync);
    };
  }, []);

  const configSnippet = useMemo(
    () =>
      buildDesktopMcpConfig(state.client, {
        mode: state.mode,
        binaryPath: state.binaryPath,
        schedulePath: state.schedulePath,
      }),
    [state.client, state.mode, state.binaryPath, state.schedulePath],
  );

  const selectedClientMeta = useMemo(
    () => MCP_CLIENT_TARGETS.find((c) => c.id === state.client) ?? MCP_CLIENT_TARGETS[0],
    [state.client],
  );

  const handleModeChange = (mode: McpSafetyMode) => {
    if (mode === state.mode) return;
    commit((prev) => ({ ...prev, mode }));
    if (onNotify) onNotify(tr('ws.f215.dmcp_mode_saved', { mode }));
  };

  const handleClientChange = (client: McpClientTarget) => {
    commit((prev) => ({ ...prev, client }));
  };

  const handleCopyConfig = async () => {
    const ok = await copyTextReliable(configSnippet);
    if (ok) {
      setCopied(true);
      if (onNotify) onNotify(tr('ws.f215.dmcp_copied_toast'));
      setTimeout(() => setCopied(false), 1800);
    }
  };

  const handleSimulateTool = (tool: McpToolDescriptor) => {
    const verdict = evaluateToolPolicy(state.mode, tool.tier);
    const entry: McpAuditEntry = {
      id: 'mcp-sim-' + String(Date.now()),
      timestampIso: new Date().toISOString(),
      tool: tool.name,
      safetyMode: state.mode,
      decision: verdict.allowed ? 'allowed' : 'blocked',
      durationMs: verdict.allowed ? 3 : 1,
      summary: verdict.reason,
      backupPath:
        verdict.allowed && tool.tier === 'apply'
          ? '.solvarium-mcp-backups/schedule-pre-edit.json'
          : undefined,
    };
    commit((prev) => ({ ...prev, audit: appendAuditEntry(prev.audit, entry) }));
    if (onNotify) {
      onNotify(
        verdict.allowed
          ? tr('ws.f215.dmcp_sim_allowed', { tool: tool.name })
          : tr('ws.f215.dmcp_sim_blocked', { tool: tool.name, mode: state.mode }),
      );
    }
  };

  const handleClearAudit = () => {
    commit((prev) => ({ ...prev, audit: [] }));
  };

  const activeMeta = MODE_META[state.mode];

  return (
    <section
      className="dmcp-card"
      data-testid="desktop-mcp-panel"
      aria-label={tr('ws.f215.dmcp_title')}
    >
      <header className="dmcp-head">
        <div className="dmcp-head-copy">
          <h3>{tr('ws.f215.dmcp_title')}</h3>
          <p>{tr('ws.f215.dmcp_subtitle')}</p>
        </div>
        <div className="dmcp-status-wrap" data-testid="desktop-mcp-status">
          <span className={'dmcp-dot ' + activeMeta.tone} aria-hidden="true" />
          <span className={'dmcp-pill ' + activeMeta.tone} data-testid="desktop-mcp-mode-pill">
            {tr(activeMeta.pillKey)}
          </span>
          <span className="dmcp-pill" data-testid="desktop-mcp-binary-pill">
            solvarium-mcp · stdio
          </span>
        </div>
      </header>

      <div className="dmcp-section">
        <div className="dmcp-label-row">
          <span className="dmcp-label">{tr('ws.f215.dmcp_switch_lbl')}</span>
          <span className="dmcp-hint">{tr('ws.f215.dmcp_switch_hint')}</span>
        </div>
        <div
          className="dmcp-modes"
          role="radiogroup"
          aria-label={tr('ws.f215.dmcp_switch_lbl')}
          data-testid="desktop-mcp-mode-group"
        >
          {MCP_SAFETY_MODES.map((m) => {
            const meta = MODE_META[m];
            const active = state.mode === m;
            return (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={active ? 'true' : 'false'}
                className={'dmcp-mode-btn' + (active ? ' on ' + meta.tone : '')}
                data-testid={'desktop-mcp-mode-' + m}
                onClick={() => handleModeChange(m)}
              >
                <span className="dmcp-mode-top">
                  <strong>{tr(meta.titleKey)}</strong>
                  <span className={'dmcp-pill ' + (active ? meta.tone : '')}>{m}</span>
                </span>
                <span className="dmcp-mode-desc">{tr(meta.descKey)}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="dmcp-section">
        <div className="dmcp-label-row">
          <span className="dmcp-label">{tr('ws.f215.dmcp_cfg_title')}</span>
          <span className="dmcp-mono">{selectedClientMeta.configPath}</span>
        </div>
        <div className="dmcp-cfg-bar">
          <div className="dmcp-client-tabs" role="tablist" aria-label={tr('ws.f215.dmcp_cfg_title')}>
            {MCP_CLIENT_TARGETS.map((c) => {
              const on = state.client === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  role="tab"
                  aria-selected={on ? 'true' : 'false'}
                  className={'dmcp-tab' + (on ? ' on' : '')}
                  data-testid={'desktop-mcp-client-' + c.id}
                  onClick={() => handleClientChange(c.id)}
                >
                  {c.label}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            className="dmcp-btn pri"
            data-testid="desktop-mcp-copy-config"
            onClick={handleCopyConfig}
          >
            {copied ? tr('ws.f215.copied') : tr('ws.f215.dmcp_copy_cfg')}
          </button>
        </div>
        <pre className="dmcp-pre" data-testid="desktop-mcp-config-json">
          {configSnippet}
        </pre>
      </div>

      <div className="dmcp-section">
        <div className="dmcp-label-row">
          <span className="dmcp-label">{tr('ws.f215.dmcp_matrix_title')}</span>
          <span className="dmcp-hint">{tr('ws.f215.dmcp_matrix_hint')}</span>
        </div>
        <div className="dmcp-tbl-wrap">
          <table className="dmcp-tbl" aria-label={tr('ws.f215.dmcp_matrix_title')}>
            <thead>
              <tr>
                <th scope="col">{tr('ws.f215.dmcp_col_tool')}</th>
                <th scope="col">{tr('ws.f215.dmcp_col_tier')}</th>
                <th scope="col">{tr('ws.f215.dmcp_col_policy')}</th>
                <th scope="col">{tr('ws.f215.dmcp_col_check')}</th>
              </tr>
            </thead>
            <tbody>
              {DESKTOP_MCP_TOOLS.map((tool) => {
                const pol = evaluateToolPolicy(state.mode, tool.tier);
                return (
                  <tr key={tool.name} data-testid={'desktop-mcp-tool-' + tool.name}>
                    <td>
                      <code className="dmcp-code">{tool.name}</code>
                      <span className="dmcp-tool-desc">{tr(tool.summaryKey)}</span>
                    </td>
                    <td>
                      <span className="dmcp-pill">{tool.tier}</span>
                    </td>
                    <td>
                      <span
                        className={'dmcp-pill ' + (pol.allowed ? 'ok' : 'bad')}
                        data-testid={'desktop-mcp-policy-' + tool.name}
                      >
                        {pol.allowed ? tr('ws.f215.dmcp_allowed') : tr('ws.f215.dmcp_blocked')}
                      </span>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="dmcp-btn"
                        data-testid={'desktop-mcp-test-' + tool.name}
                        onClick={() => handleSimulateTool(tool)}
                      >
                        {tr('ws.f215.dmcp_btn_check')}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div className="dmcp-section">
        <div className="dmcp-label-row">
          <span className="dmcp-label">
            {tr('ws.f215.dmcp_audit_title')} ({state.audit.length})
          </span>
          <button
            type="button"
            className="dmcp-btn"
            data-testid="desktop-mcp-audit-clear"
            disabled={state.audit.length === 0}
            onClick={handleClearAudit}
          >
            {tr('ws.f215.dmcp_audit_clear')}
          </button>
        </div>
        {state.audit.length === 0 ? (
          <div className="dmcp-empty" data-testid="desktop-mcp-audit-empty">
            {tr('ws.f215.dmcp_audit_empty')}
          </div>
        ) : (
          <div className="dmcp-tbl-wrap">
            <table
              className="dmcp-tbl"
              data-testid="desktop-mcp-audit-table"
              aria-label={tr('ws.f215.dmcp_audit_title')}
            >
              <thead>
                <tr>
                  <th scope="col">{tr('ws.f215.dmcp_col_time')}</th>
                  <th scope="col">{tr('ws.f215.dmcp_col_tool')}</th>
                  <th scope="col">{tr('ws.f215.dmcp_col_mode')}</th>
                  <th scope="col">{tr('ws.f215.dmcp_col_decision')}</th>
                  <th scope="col">{tr('ws.f215.dmcp_col_summary')}</th>
                </tr>
              </thead>
              <tbody>
                {state.audit.slice(0, 12).map((row) => (
                  <tr key={row.id} data-testid="desktop-mcp-audit-row">
                    <td className="dmcp-mono">{formatAuditTime(row.timestampIso)}</td>
                    <td>
                      <code className="dmcp-code">{row.tool}</code>
                    </td>
                    <td>
                      <span className="dmcp-pill">{row.safetyMode}</span>
                    </td>
                    <td>
                      <span
                        className={
                          'dmcp-pill ' +
                          (row.decision === 'allowed'
                            ? 'ok'
                            : row.decision === 'blocked'
                              ? 'bad'
                              : 'warn')
                        }
                      >
                        {row.decision === 'allowed'
                          ? tr('ws.f215.dmcp_allowed')
                          : row.decision === 'blocked'
                            ? tr('ws.f215.dmcp_blocked')
                            : tr('ws.f215.dmcp_error')}
                      </span>
                    </td>
                    <td className="dmcp-summary-cell">
                      <span>{row.summary}</span>
                      {row.backupPath ? (
                        <span className="dmcp-mono"> · {row.backupPath}</span>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
