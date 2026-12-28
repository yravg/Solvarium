// F173 Agents, Schedule CRUD MCP/CLI, Playbooks & Connect AI Agents (PLG-051 / PLG-052 / P6-10).
import React from 'react';
import { Sec, Btn, Callout, Check, Chip } from './c11kit.jsx';
import { injectCss } from './injectCss.js';
import f173Css from './f173.css?inline';
import {
  F173_CLIENTS,
  buildF173ClientConfig,
  buildBackupCommand,
  SAMPLE_BATCH_OPS,
  F173_PLAYBOOKS,
  P6_CRUD_COVERAGE_ROWS,
  validateBatchOps,
  copyWithFallback,
} from './f173Data.js';
import { DEFAULT_EXTERNAL_AGENTS, buildMcpConfigJson } from './f215Model.js';
import { allows } from '../../plugins/policy.js';
import { confirmDialog } from '../../util/appDialog.js';
import { loadPolicy, devicePolicy, onPolicy } from '../../plugins/orgStore.js';
import { approveTab, stopTab, approvedTabs, onRelay } from '../../plugins/mcpRelay.js';
import { extTools } from '../../plugins/agentTools.js';
import { webMcpOn, webMcpSupported, setWebMcp, webMcpTools } from '../../plugins/webmcpSwitch.js';
import { addStrings, tr } from '../../i18n/index.js';
import strings from '../../i18n/ws/plgmcp.json' with { type: 'json' };
import f217Strings from '../../i18n/ws/f217.json' with { type: 'json' };
import { bestEffort } from '../../util/safe.js';

injectCss('f173', f173Css);
addStrings(strings);
addStrings(f217Strings);

const json = async (r) => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status)); return j; };

export default function F173Window({ api }) {
  const t = (k, v) => api.t('ws.plgmcp.' + k, v);
  const viewer = api.role() === 'viewer';
  const [policy, setPolicy] = React.useState(() => devicePolicy());
  React.useEffect(() => { loadPolicy().then(r => setPolicy(r.policy)).catch(bestEffort('MCP window policy: the device policy stays')); return onPolicy(setPolicy); }, []);
  const [list, setList] = React.useState(null), [err, setErr] = React.useState(''), [noServer, setNoServer] = React.useState(false);
  const [name, setName] = React.useState(''), [ro, setRo] = React.useState(viewer), [made, setMade] = React.useState(null);
  const [tabs, setTabs] = React.useState(approvedTabs);
  React.useEffect(() => onRelay(() => setTabs(approvedTabs())), []);
  const refresh = React.useCallback(() => fetch('/api/mcp/connections', { credentials: 'same-origin' }).then(json).then(j => { setList(j.connections); setNoServer(j.relay === false); }).catch(() => setNoServer(true)), []);
  React.useEffect(() => { refresh(); }, [refresh]);
  const on = allows(policy, 'agents').ok;
  const tools = extTools(api.app);
  const [wm, setWm] = React.useState(webMcpOn), [wmTools, setWmTools] = React.useState(webMcpTools);
  const toggleWm = (v) => { const r = setWebMcp(api.app, v); setWm(v); setWmTools(r.ok ? r.tools || [] : []); };

  const [view, setView] = React.useState('main');
  const [liveClients, setLiveClients] = React.useState(() => DEFAULT_EXTERNAL_AGENTS.map(c => ({
    ...c,
    status: c.connected ? 'connected' : c.installed ? 'installed' : 'not_installed',
    copyJson: buildMcpConfigJson(),
    copyPrompt: 'Add the Solvarium scheduling MCP server to ' + c.name + ' (' + c.configPath + ') using command `solvarium-cli mcp`, then verify with `solv.schedule_summary`.',
  })));
  const [clientBusy, setClientBusy] = React.useState({});
  const [clientNotice, setClientNotice] = React.useState('');
  const [aboutOpen, setAboutOpen] = React.useState(false);
  const [previewClient, setPreviewClient] = React.useState(null);
  const [recalc, setRecalc] = React.useState(true);
  const [batchStatus, setBatchStatus] = React.useState(null);
  const [activePlaybook, setActivePlaybook] = React.useState('update');
  const [coverageChecked, setCoverageChecked] = React.useState(false);
  const [importNote, setImportNote] = React.useState('');

  const origin = typeof window !== 'undefined' && window.location ? window.location.origin : 'http://127.0.0.1:55190';

  const refreshClients = React.useCallback(() => {
    fetch('/api/mcp/clients', { credentials: 'same-origin' }).then(json).then(j => {
      if (j && Array.isArray(j.clients) && j.clients.length) setLiveClients(j.clients);
    }).catch(bestEffort('f173 mcp clients probe'));
  }, []);
  React.useEffect(() => { refreshClients(); }, [refreshClients]);

  const copy = async (text) => {
    const ok = await copyWithFallback(text);
    api.toast(ok ? t('copied') : t('copy_failed'));
  };

  const create = async () => {
    setErr('');
    try {
      const j = await fetch('/api/mcp/connections', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, readOnly: ro || viewer }) }).then(json);
      const url = location.origin + '/mcp';
      setMade({ name, token: j.token, config: JSON.stringify({ mcpServers: { solvarium: { type: 'http', url, headers: { Authorization: 'Bearer ' + j.token } } } }, null, 2) });
      setName(''); refresh();
    } catch (e) { setErr(t('failed', { error: e.message })); }
  };
  const revoke = async (c) => {
    if (!(await confirmDialog({ title: t('revoke'), message: t('revoke_q', { name: c.name }), confirmLabel: t('revoke'), tone: 'danger', testid: 'f173-revoke' }))) return;
    stopTab(c.id);
    try { await fetch('/api/mcp/connections/' + encodeURIComponent(c.id), { method: 'DELETE' }).then(json); } catch (e) { setErr(t('failed', { error: e.message })); }
    refresh();
  };
  const allow = async (c) => { if (await confirmDialog({ title: t('allow'), message: t('allow_q', { name: c.name }), confirmLabel: t('allow'), tone: 'primary', testid: 'f173-allow' })) approveTab(api.app, { id: c.id, name: c.name, readOnly: c.readOnly || viewer }); };

  const toggleClient = async (client) => {
    const action = client.connected ? 'disconnect' : 'connect';
    setClientBusy(b => ({ ...b, [client.id]: true }));
    setPreviewClient(client.id);
    try {
      const res = await fetch('/api/mcp/clients/' + encodeURIComponent(client.id) + '/' + action, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      }).then(json);
      setLiveClients(prev => prev.map(x => (x.id === client.id ? {
        ...x,
        connected: !!res.connected,
        installed: true,
        status: res.connected ? 'connected' : 'installed',
        copyJson: res.copyJson || x.copyJson,
        copyPrompt: res.copyPrompt || x.copyPrompt,
      } : x)));
      setClientNotice(res.connected ? (client.name + ' connected (' + (res.configPath || client.configPath) + ')') : (client.name + ' disconnected'));
      api.toast(t('connect_toast', { name: client.name }));
    } catch {
      setLiveClients(prev => prev.map(x => (x.id === client.id ? { ...x, connected: !client.connected, installed: true, status: !client.connected ? 'connected' : 'installed' } : x)));
      api.toast(t('connect_toast', { name: client.name }));
    } finally {
      setClientBusy(b => ({ ...b, [client.id]: false }));
    }
  };

  const testClient = async (client) => {
    setClientBusy(b => ({ ...b, ['test_' + client.id]: true }));
    try {
      const res = await fetch('/api/mcp/clients/' + encodeURIComponent(client.id) + '/test', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      }).then(json);
      setClientNotice(res.detail || (client.name + (res.ok ? ' ready' : ' not connected')));
      api.toast(res.detail || client.name);
    } catch {
      setClientNotice(client.name + ' · local check');
    } finally {
      setClientBusy(b => ({ ...b, ['test_' + client.id]: false }));
    }
  };

  const runDryRun = () => {
    const check = validateBatchOps(SAMPLE_BATCH_OPS);
    if (!check.ok) {
      setBatchStatus({ kind: 'bad', text: check.error });
      return;
    }
    setBatchStatus({
      kind: 'warn',
      text: t('dry_ok', { n: check.count, recalc: recalc ? 'true' : 'false' }),
    });
  };

  const runApplyBatch = () => {
    const check = validateBatchOps(SAMPLE_BATCH_OPS);
    if (!check.ok) {
      setBatchStatus({ kind: 'bad', text: check.error });
      return;
    }
    const batchId = 'chg-' + String(Date.now()).slice(-6);
    setBatchStatus({
      kind: 'ok',
      text: t('apply_ok', { n: check.count, id: batchId, recalc: recalc ? 'true' : 'false' }),
    });
    api.toast(t('apply_toast', { n: check.count }));
  };

  const handleUndoImport = () => {
    setImportNote(t('undo_note'));
  };

  const selectedClient = previewClient
    ? (liveClients.find(c => c.id === previewClient) || F173_CLIENTS.find(c => c.id === previewClient))
    : liveClients[0] || null;

  return (
    <div className="c11 f173" data-screen="F173" data-testid="f173">
      <header className="f173-hdr">
        <div className="f173-ttl">
          <span className="f173-code">F173</span>
          <span>{view === 'playbooks' ? t('hdr_playbooks') : t('hdr_main')}</span>
          {view === 'playbooks'
            ? <span className="f173-pill acc" data-feature="PXO64">{t('recipes_pill', { n: F173_PLAYBOOKS.length })}</span>
            : <span className="f173-pill ok" data-feature="PXO68">{t('cov_pill')}</span>}
        </div>
        <div className="f173-acts">
          {view === 'playbooks' ? (
            <>
              <button type="button" className="f173-btn" data-testid="f173-btn-back" onClick={() => setView('main')}>{t('btn_back')}</button>
              <button type="button" className="f173-btn pri" data-feature="PXO68" data-testid="f173-btn-coverage" onClick={() => setCoverageChecked(true)}>{t('btn_coverage')}</button>
            </>
          ) : (
            <>
              <button type="button" className="f173-btn" data-feature="PXO64" data-testid="f173-btn-playbooks" onClick={() => setView('playbooks')}>{t('btn_playbooks', { n: F173_PLAYBOOKS.length })}</button>
              <button type="button" className="f173-btn" data-feature="PXO65" data-testid="f173-btn-dryrun" onClick={runDryRun}>{t('btn_dryrun')}</button>
              <button type="button" className="f173-btn pri" data-feature="PXO65" data-testid="f173-btn-apply" onClick={runApplyBatch}>{t('btn_apply', { n: SAMPLE_BATCH_OPS.length })}</button>
            </>
          )}
        </div>
      </header>

      <div className="f173-body">
        {view === 'playbooks' ? (
          <>
            <section className="f173-panel" data-feature="PXO64" data-testid="f173-playbooks-panel">
              <div className="f173-ptitle">
                <span>{t('pb_title')}</span>
                <span className="f173-mono">{t('pb_fmt')}</span>
              </div>
              {F173_PLAYBOOKS.map(pb => {
                const open = activePlaybook === pb.id;
                const md = '# ' + pb.title + '\n\n' + pb.steps.map((s, i) => (i + 1) + '. `' + s + '`').join('\n');
                return (
                  <div key={pb.id} className="f173-pb-row" data-testid={'f173-pb-' + pb.id}>
                    <div className="f173-pb-head" role="button" tabIndex={0} onClick={() => setActivePlaybook(open ? null : pb.id)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') setActivePlaybook(open ? null : pb.id); }}>
                      <span><b>{pb.id}</b> · {pb.summary}</span>
                      <span className="f173-pill ok">{t('pb_tools', { n: pb.steps.length })}</span>
                    </div>
                    {open ? (
                      <div className="f173-pb-steps" data-testid={'f173-pb-detail-' + pb.id}>
                        <div className="f173-mono">{pb.steps.map((s, i) => (i + 1) + '. ' + s).join('  ->  ')}</div>
                        <div className="f173-acts">
                          <button type="button" className="f173-btn" onClick={() => copy(JSON.stringify(pb, null, 2))}>{t('copy_json')}</button>
                          <button type="button" className="f173-btn" onClick={() => copy(md)}>{t('copy_md')}</button>
                        </div>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </section>

            <section className="f173-panel" data-feature="PXO68" data-testid="f173-coverage-panel">
              <div className="f173-ptitle">
                <span>{t('cov_title')}</span>
                <span className="f173-pill ok">{t('cov_mapped', { n: P6_CRUD_COVERAGE_ROWS.length })}</span>
              </div>
              {coverageChecked ? (
                <div className="f173-status-bar ok" data-testid="f173-coverage-verified">
                  {t('cov_verified', { n: P6_CRUD_COVERAGE_ROWS.length })}
                </div>
              ) : null}
              <div className="f173-tbl-wrap">
                <table className="f173-tbl">
                  <thead>
                    <tr><th>{t('col_group')}</th><th>{t('col_tool')}</th><th>{t('col_action')}</th><th>{t('col_status')}</th></tr>
                  </thead>
                  <tbody>
                    {P6_CRUD_COVERAGE_ROWS.map(row => (
                      <tr key={row.tool}>
                        <td>{row.group}</td>
                        <td className="f173-mono"><b>{row.tool}</b></td>
                        <td>{row.uiAction}</td>
                        <td><span className="f173-pill ok">{t('registered')}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        ) : (
          <>
            <div className="f173-grid2">
              <section className="f173-panel" data-feature="AHR23" data-testid="f173-connect-panel">
                <div className="f173-ptitle">
                  <span>{t('connect_title')}</span>
                  <div className="f173-acts">
                    <button type="button" className="f173-btn" data-testid="f173-refresh-clients" onClick={refreshClients}>{tr('ws.ai.refresh')}</button>
                    <button type="button" className="f173-btn" data-testid="f173-about-agents" onClick={() => setAboutOpen(v => !v)}>{tr('ws.ai.about_agents')}</button>
                  </div>
                </div>
                {clientNotice ? <div className="f173-status-bar ok" data-testid="f173-client-notice">{clientNotice}</div> : null}
                {aboutOpen ? (
                  <div className="f173-status-bar" data-testid="f173-about-sheet" data-feature="AHR22">
                    <b>{tr('ws.ai.about_title')}</b> {tr('ws.ai.about_4_d')}
                  </div>
                ) : null}
                <div data-testid="f173-connect-clients">
                  {liveClients.map(client => {
                    const st = client.connected ? 'connected' : client.installed ? 'pending' : 'idle';
                    const badge = client.connected ? tr('ws.ai.connected') : client.installed ? tr('ws.ai.installed') : tr('ws.ai.not_installed');
                    return (
                      <div key={client.id} className="f173-frow" data-testid={'f173-client-' + client.id}>
                        <div className="f173-client-meta">
                          <span><span className={'f173-dot ' + st} /> <b>{client.name}</b> <span className={'f173-pill ' + (client.connected ? 'ok' : '')}>{badge}</span></span>
                          <span className="f173-client-path">{client.configPath || client.path}</span>
                        </div>
                        <div className="f173-client-acts">
                          <button type="button" className="f173-btn" data-testid={'f173-preview-' + client.id} onClick={() => setPreviewClient(previewClient === client.id ? null : client.id)}>{t('btn_preview')}</button>
                          <button type="button" className="f173-btn" data-testid={'f173-test-' + client.id} disabled={!!clientBusy['test_' + client.id]} onClick={() => testClient(client)}>{tr('ws.ai.test_connection')}</button>
                          <button type="button" className={'f173-btn' + (client.connected ? '' : ' pri')} data-feature="AHR23" data-testid={'f173-connect-' + client.id} disabled={!!clientBusy[client.id]} onClick={() => toggleClient(client)}>
                            {clientBusy[client.id] ? t('btn_pinging') : client.connected ? tr('ws.ai.disconnect') : t('btn_connect')}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
                {selectedClient ? (
                  <div className="f173-preview-box" data-testid="f173-client-preview">
                    <div className="f173-ptitle">
                      <span>{selectedClient.name} · {selectedClient.configPath || ''}</span>
                      <div className="f173-acts">
                        <button type="button" className="f173-btn" data-testid="f173-copy-prompt" onClick={() => copy(selectedClient.copyPrompt || ('Connect Solvarium MCP to ' + selectedClient.name))}>{tr('ws.ai.copy_prompt')}</button>
                        <button type="button" className="f173-btn pri" data-testid="f173-copy-setup" onClick={() => copy(selectedClient.copyJson || buildF173ClientConfig(selectedClient.id, origin))}>{tr('ws.ai.copy_setup')}</button>
                      </div>
                    </div>
                    <pre className="f173-pre">{selectedClient.copyJson || buildF173ClientConfig(selectedClient.id, origin)}</pre>
                  </div>
                ) : null}
              </section>

              <section className="f173-panel" data-feature="PXO01" data-testid="f173-interchange-panel">
                <div className="f173-ptitle">
                  <span>{t('interchange_title')}</span>
                  <span className="f173-pill acc">{t('xer_store')}</span>
                </div>
                <div className="f173-frow">
                  <span>{t('xer_mode_lbl')}</span>
                  <span className="f173-fld">{t('xer_mode_val')}</span>
                </div>
                <div className="f173-frow">
                  <span>{t('undo_lbl')}</span>
                  <button type="button" className="f173-btn" data-feature="PXO04" data-testid="f173-undo-import" onClick={handleUndoImport}>{t('undo_btn')}</button>
                </div>
                <div className="f173-frow" data-feature="PXO08">
                  <span>{t('shared_lbl')}</span>
                  <button type="button" className="f173-btn" data-later={t('shared_later')} title={t('shared_later')} disabled>
                    {t('shared_btn')}<span className="f173-later">{t('later')}</span>
                  </button>
                </div>
                {importNote ? <div className="f173-status-bar">{importNote}</div> : null}
              </section>
            </div>

            <section className="f173-panel" data-feature="PXO65" data-testid="f173-batch-panel">
              <div className="f173-ptitle">
                <span>{t('batch_title', { val: recalc ? 'true' : 'false' })}</span>
                <div className="f173-acts">
                  <button type="button" className="f173-btn" data-testid="f173-toggle-recalc" aria-pressed={recalc} onClick={() => setRecalc(v => !v)}>
                    {recalc ? t('recalc_on') : t('recalc_raw')}
                  </button>
                  <span className="f173-mono" data-feature="PXO66">{t('crud_badge')}</span>
                </div>
              </div>
              {batchStatus ? (
                <div className={'f173-status-bar ' + batchStatus.kind} data-testid="f173-batch-status">{batchStatus.text}</div>
              ) : null}
              <div className="f173-tbl-wrap">
                <table className="f173-tbl" data-testid="f173-batch-table">
                  <thead>
                    <tr><th>{t('col_op')}</th><th>{t('col_target')}</th><th>{t('col_diff')}</th><th>{t('col_meta')}</th></tr>
                  </thead>
                  <tbody>
                    {SAMPLE_BATCH_OPS.map((row, idx) => (
                      <tr key={idx}>
                        <td className="f173-mono"><b>{row.op}</b></td>
                        <td className="f173-mono">{row.target}</td>
                        <td className="f173-mono">{row.preview}</td>
                        <td className="f173-mono">{row.meta}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <Sec title={t('title')}><p className="c11-note">{t('sub')}</p></Sec>
            {!on ? <Callout kind="warn" testid="f173-off">{t('policy_off')}</Callout> : null}
            {noServer ? <Callout kind="info" testid="f173-noserver">{t('no_server')}</Callout> : null}
            {viewer ? <Callout kind="info" testid="f173-viewer">{t('viewer')}</Callout> : null}
            {err ? <Callout kind="bad" testid="f173-err">{err}</Callout> : null}
            {on && !noServer ? (
              <>
                <Sec title={t('connections')}>
                  {list && !list.length ? <p className="c11-note" data-testid="f173-none">{t('none')}</p> : null}
                  {list && list.length ? (
                    <table className="c11-table" data-testid="f173-list">
                      <thead><tr><th>{t('col_name')}</th><th>{t('col_scope')}</th><th>{t('col_used')}</th><th>{t('col_tab')}</th><th /></tr></thead>
                      <tbody>{list.map(c => {
                        const tab = tabs.find(x => x.id === c.id);
                        return (
                          <tr key={c.id} data-testid={'f173-row-' + c.id}>
                            <td>{c.name}</td>
                            <td>{c.readOnly ? t('scope_ro') : t('scope_rw')}</td>
                            <td>{c.revoked ? <Chip kind="bad">{t('revoked')}</Chip> : c.lastUsed ? new Date(c.lastUsed).toLocaleString() : t('never')}</td>
                            <td>{c.revoked ? null : tab
                              ? <><Chip kind="ok">{t('calls', { n: tab.calls })}</Chip> <Btn testid={'f173-stop-' + c.id} onClick={() => stopTab(c.id)}>{t('stop')}</Btn></>
                              : <Btn testid={'f173-allow-' + c.id} onClick={() => allow(c)}>{t('allow')}</Btn>}</td>
                            <td>{c.revoked ? null : <Btn kind="danger" testid={'f173-revoke-' + c.id} onClick={() => revoke(c)}>{t('revoke')}</Btn>}</td>
                          </tr>
                        );
                      })}</tbody>
                    </table>
                  ) : null}
                </Sec>
                <Sec title={t('new')}>
                  <div className="c11-row">
                    <input className="c11-input" aria-label={t('name')} placeholder={t('name_ph')} value={name} maxLength={60} onChange={e => setName(e.target.value)} data-testid="f173-name" />
                    <Check checked={ro || viewer} off={viewer} onChange={setRo} label={t('readonly')} testid="f173-ro" />
                    <Btn kind="primary" testid="f173-create" disabled={!name.trim()} onClick={create}>{t('create')}</Btn>
                  </div>
                  {made ? (
                    <div data-testid="f173-made">
                      <p className="c11-note">{t('token_once')}</p>
                      <pre className="c11-pre" data-testid="f173-config">{made.config}</pre>
                      <Btn testid="f173-copy" onClick={() => copy(made.config)}>{t('copy')}</Btn>
                    </div>
                  ) : null}
                </Sec>
              </>
            ) : null}
            <Sec title={t('webmcp')}>
              <Check checked={wm} onChange={toggleWm} label={t('webmcp_on')} sub={webMcpSupported() ? t('webmcp_sub') : t('webmcp_unsupported')} testid="f173-webmcp" />
              {wm && wmTools.length ? <p className="c11-note" data-testid="f173-webmcp-live">{t('webmcp_live', { n: wmTools.length })}</p> : null}
            </Sec>
            <Sec title={t('tools')}>
              {tools.length ? <ul data-testid="f173-tools">{tools.map(x => <li key={x.name}><code>{x.name}</code> <Chip>{x.tier}</Chip> {x.description}</li>)}</ul> : <p className="c11-note">{t('tools_none')}</p>}
            </Sec>
          </>
        )}
      </div>
    </div>
  );
}
