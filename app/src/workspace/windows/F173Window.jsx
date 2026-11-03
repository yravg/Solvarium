// F173 Agents and MCP (PLG-051 / PLG-052, PRD 6.14). The connections of outside agents on the Solvarium server (app/mcpserver.mjs: a token shown
// once, only its hash kept), Revoke, and "Allow in this tab": the tab relays that connection's tool calls through the guarded host
// (plugins/mcpRelay.js). Below, the agent tools the installed extensions offer to the chat and to MCP (plugins/agentTools.js).
import React from 'react';
import { Sec, Btn, Callout, Check, Chip } from './c11kit.jsx';
import { allows } from '../../plugins/policy.js';
import { loadPolicy, devicePolicy, onPolicy } from '../../plugins/orgStore.js';
import { approveTab, stopTab, approvedTabs, onRelay } from '../../plugins/mcpRelay.js';
import { extTools } from '../../plugins/agentTools.js';
import { webMcpOn, webMcpSupported, setWebMcp, webMcpTools } from '../../plugins/webmcpSwitch.js';
import { addStrings } from '../../i18n/index.js';
import strings from '../../i18n/ws/plgmcp.js';
import { bestEffort } from '../../util/safe.js';
addStrings(strings);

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
  const refresh = React.useCallback(() => fetch('/api/mcp/connections').then(json).then(j => { setList(j.connections); setNoServer(false); }).catch(() => setNoServer(true)), []);
  React.useEffect(() => { refresh(); }, [refresh]);
  const on = allows(policy, 'agents').ok;
  const tools = extTools(api.app);
  const [wm, setWm] = React.useState(webMcpOn), [wmTools, setWmTools] = React.useState(webMcpTools);
  const toggleWm = (v) => { const r = setWebMcp(api.app, v); setWm(v); setWmTools(r.ok ? r.tools || [] : []); };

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
    if (!window.confirm(t('revoke_q', { name: c.name }))) return;
    stopTab(c.id);
    try { await fetch('/api/mcp/connections/' + encodeURIComponent(c.id), { method: 'DELETE' }).then(json); } catch (e) { setErr(t('failed', { error: e.message })); }
    refresh();
  };
  const allow = (c) => { if (window.confirm(t('allow_q', { name: c.name }))) approveTab(api.app, { id: c.id, name: c.name, readOnly: c.readOnly || viewer }); };
  const copy = async (text) => { try { await navigator.clipboard.writeText(text); api.toast(t('copied')); } catch (e) { bestEffort('clipboard: the text stays on screen to copy by hand')(e); } };

  return (
    <div className="c11" data-testid="f173">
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
    </div>
  );
}
