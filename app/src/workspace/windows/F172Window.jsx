// F172 Extensions policy (PLG-041, PRD 6.13). Policy: the switches of plugins/policy.js (organisation policy from the server when signed in,
// else the policy of this computer); an administrator edits, everyone else reads. Not started: the installed extensions the policy or the
// kill list refuses, with the reason, and the server's kill list. Audit: the extension rows of the organisation's audit trail. Hooks (PLG-042):
// the proposals extension hooks left (Accept = one undo step, the F71 path) and the confirmation cards of hooks above T1. Connectors (PLG-063):
// F172Connectors.jsx.
import React from 'react';
import { Sec, Btn, Tabs, Check, Radio } from './c08kit.jsx';
import { normalizePolicy, refusal, trustOf } from '../../plugins/policy.js';
import { orgStore, loadPolicy, setDevicePolicy } from '../../plugins/orgStore.js';
import { pendingHooks, onHooks, dropHook, runHook, acceptHook } from '../../plugins/hooks.js';
import { getRole } from '../../projects/role.js';
import { addStrings } from '../../i18n/index.js';
import strings from '../../i18n/ws/plgpol.json' with { type: 'json' };
import F172Connectors from './F172Connectors.jsx';
addStrings(strings);

// every switch is enforced: devTools / versionsOnly by Dev Tools F170, approval / publicStore by the Store F171, engineRules / agents by boot.js
// effectiveManifest (engine rules and agent tools dropped) and the MCP server (F173)
const SWITCHES = ['devTools', 'agents', 'versionsOnly', 'approval', 'publicStore', 'engineRules', 'blockT3'];
const linesOf = (s) => String(s || '').split(/[\n,]+/).map(x => x.trim()).filter(Boolean);

export default function F172Window({ api, props }) {
  const t = api.t, k = (s, v) => t('ws.plgpol.' + s, v);
  const [tab, setTab] = React.useState((props && props.tab) || 'policy');
  const [state, setState] = React.useState(null); // { policy, killList, source }
  const [draft, setDraft] = React.useState(null);
  const [msg, setMsg] = React.useState('');
  const [blocked, setBlocked] = React.useState(null);
  const [audit, setAudit] = React.useState(null);
  const store = React.useMemo(() => orgStore(), []);
  const [hooks, setHooks] = React.useState(pendingHooks);
  React.useEffect(() => onHooks(() => setHooks(pendingHooks())), []);
  const accept = (p) => acceptHook(api, p);
  const confirm = async (c) => { dropHook(c.id); try { await runHook(api, c.hook, {}, 'planner'); } catch (e) { api.toast(k('hook_failed', { name: c.name, error: e.message })); } };
  React.useEffect(() => {
    let live = true;
    loadPolicy().then(s => { if (live) { setState(s); setDraft({ ...s.policy, pinsText: Object.entries(s.policy.pins).map(([a, b]) => a + '@' + b).join('\n'), disabledText: s.policy.disabled.join('\n') }); } });
    return () => { live = false; };
  }, []);
  React.useEffect(() => {
    if (!state || tab !== 'blocked') return undefined;
    let live = true;
    import('../../plugins/localRegistry.js').then(m => m.openRegistry().list()).catch(() => []).then(rs => {
      if (live) setBlocked(rs.filter(r => r.enabled).map(r => ({ r, no: refusal(r.manifest, state.policy, { ...trustOf(r), killList: state.killList }) })).filter(x => x.no));
    });
    return () => { live = false; };
  }, [state, tab]);
  React.useEffect(() => {
    if (tab !== 'audit' || !store.connected) return undefined;
    let live = true;
    store.audit().then(r => { if (live) setAudit(r.status === 200 ? (r.body.rows || []) : []); });
    return () => { live = false; };
  }, [tab, store]);

  const canEdit = state && state.source === 'org' ? getRole() === 'owner' : api.role() === 'admin'; // the server lets only an org owner save
  const save = async () => {
    const pins = {};
    for (const l of linesOf(draft.pinsText)) { const i = l.lastIndexOf('@'); if (i > 0) pins[l.slice(0, i)] = l.slice(i + 1); }
    const next = normalizePolicy({ ...draft, pins, disabled: linesOf(draft.disabledText) });
    if (state.source === 'org') {
      const r = await store.setPolicy(next);
      if (r.status !== 200) { setMsg(k('save_failed', { error: (r.body && r.body.error) || r.status })); return; }
      setState({ ...state, policy: r.body.policy });
    } else setState({ ...state, policy: setDevicePolicy(next) });
    setMsg(k('saved'));
  };
  const wrap = (body) => <div className="c4" data-testid="f172" data-help="F172"><div className="c4-head"><span className="c4-title">{k('title')}</span></div><div className="c4-body">{body}</div></div>;
  if (!state || !draft) return wrap(<div className="c4-note" role="status">{k('loading')}</div>);
  const off = !canEdit, set = (key) => (v) => setDraft({ ...draft, [key]: v });
  return wrap(<>
    <Tabs tabs={[{ v: 'policy', label: k('tab_policy') }, { v: 'blocked', label: k('tab_blocked') }, { v: 'audit', label: k('tab_audit') }, { v: 'hooks', label: k('tab_hooks') + (hooks.length ? ' (' + hooks.length + ')' : '') }, { v: 'connectors', label: k('tab_connectors') }]} value={tab} onChange={setTab} />
    {tab === 'policy' ? <>
      <div className="c4-note" data-testid="f172-source">{k(state.unavailable ? 'src_unavailable' : state.stale ? 'src_stale' : state.source === 'org' ? 'src_org' : 'src_device')}{off && state.source !== 'org' ? ' ' + k('read_only') : ''}</div>
      <Sec title={k('surfaces')} testid="f172-switches">
        {SWITCHES.map(s => <Check key={s} checked={draft[s]} off={off} onChange={set(s)} label={k(s)} testid={'f172-' + s} />)}
      </Sec>
      <Sec title={k('allow')}><Radio value={draft.allow} onChange={off ? () => {} : set('allow')} testid="f172-allow" options={['all', 'verified', 'company'].map(v => ({ v, label: k('allow_' + v), no: off }))} /></Sec>
      <Sec title={k('ceiling')}><Radio value={draft.scopeCeiling} onChange={off ? () => {} : set('scopeCeiling')} testid="f172-ceiling" options={['T0', 'T1', 'T2', 'T3'].map(v => ({ v, label: v, no: off }))} /></Sec>
      <Sec title={k('pins')}><textarea className="c4-in" rows={3} style={{ width: '100%' }} aria-label={k('pins')} disabled={off} value={draft.pinsText} onChange={(e) => set('pinsText')(e.target.value)} data-testid="f172-pins" /></Sec>
      <Sec title={k('disabled')}><textarea className="c4-in" rows={3} style={{ width: '100%' }} aria-label={k('disabled')} disabled={off} value={draft.disabledText} onChange={(e) => set('disabledText')(e.target.value)} data-testid="f172-disabled" /></Sec>
      {msg ? <div className="c4-note" role="status" data-testid="f172-msg">{msg}</div> : null}
      {canEdit && !state.unavailable ? <div className="c4-row"><span className="c4-grow" /><Btn kind="primary" onClick={save} data-testid="f172-save">{k('save')}</Btn></div> : null}
    </> : null}
    {tab === 'blocked' ? <>
      {!blocked ? <div className="c4-note" role="status">{k('loading')}</div> : !blocked.length ? <div className="c4-note" data-testid="f172-blocked-none">{k('blocked_none')}</div> : <>
        <div className="c4-note">{k('blocked_lead')}</div>
        <ul data-testid="f172-blocked">{blocked.map(({ r, no }) => <li key={r.key} data-testid="f172-blocked-row"><b>{r.manifest.name || r.key}</b> {r.version}: {no.message}</li>)}</ul>
      </>}
      <Sec title={k('kill_list')} testid="f172-kill">
        {state.killList.length ? <ul>{state.killList.map(x => <li key={x.key + '@' + x.version}>{x.key} {x.version || k('kill_every')}{x.reason ? ': ' + x.reason : ''}</li>)}</ul> : <div className="c4-note">{k('kill_none')}</div>}
      </Sec>
    </> : null}
    {tab === 'audit' ? (!store.connected ? <div className="c4-note" data-testid="f172-audit-offline">{k('audit_offline')}</div>
      : !audit ? <div className="c4-note" role="status">{k('loading')}</div>
        : !audit.length ? <div className="c4-note">{k('audit_none')}</div>
          : <table className="c4-tbl" data-testid="f172-audit"><tbody>{audit.map((x, i) => <tr key={x.id || i}><td>{String(x.at || '').slice(0, 16)}</td><td>{x.user}</td><td>{x.subject}</td></tr>)}</tbody></table>) : null}
    {tab === 'connectors' ? <F172Connectors k={k} /> : null}
    {tab === 'hooks' ? <>
      <div className="c4-note">{k('hooks_lead')}</div>
      {!hooks.length ? <div className="c4-note" data-testid="f172-hooks-none">{k('hooks_none')}</div> : hooks.map(h => (
        <div className="c4-row" key={h.id} data-testid={'f172-hook-' + h.kind} style={{ flexWrap: 'wrap' }}>
          <span>{h.kind === 'card' ? k('hook_card', { name: h.name, tier: h.hook.tier }) : k('hook_rows', { name: h.name, n: h.rows.length })}</span>
          <span className="c4-grow" />
          {h.kind === 'card' ? <Btn kind="primary" onClick={() => confirm(h)} data-testid="f172-hook-confirm">{k('hook_confirm')}</Btn> : <Btn kind="primary" onClick={() => accept(h)} data-testid="f172-hook-accept">{k('hook_accept')}</Btn>}
          <Btn onClick={() => dropHook(h.id)} data-testid="f172-hook-dismiss">{k('hook_dismiss')}</Btn>
        </div>))}
    </> : null}
  </>);
}
