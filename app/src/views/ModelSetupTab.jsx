import React from 'react';
import { tr } from '../i18n/index.js';
import { modelLabel } from '../agent/models.js';
import { Input, Select, StatusPill, Table, Tabs, Th } from '../design/ui/index.jsx';
import './models-page.css';

// Models tab: who answers the chat, with which model, and whether each
// provider is ready. Keys are write-only here: the page only ever sees
// "key saved · abcd…wxyz"; a blank key field on Save keeps the stored key.
const CUSTOM = '__custom__';
const statusOf = (p) => (p.ready ? ['ok', tr('modelsetuptab.connected')] : p.kind === 'claude-cli' ? ['warn', tr('modelsetuptab.not_connected')] : p.keySet || !p.needsKey ? ['warn', tr('modelsetuptab.not_tested')] : ['', tr('modelsetuptab.no_key')]);

function ProviderCard({ p, hidden }) {
  const fields = (form) => {
    const fd = new FormData(form);
    return { baseUrl: String(fd.get('baseUrl') || ''), apiKey: String(fd.get('apiKey') || ''), model: String(fd.get('model') || '') };
  };
  const t = p.test || {}, ping = t.ping || {}, cli = p.kind === 'claude-cli'; // Claude (login): no base URL and no key, Connect instead of Save & test
  // Model: a real dropdown of the models the provider listed (the saved one always included); pick one and it is saved at once. "Custom id…" opens a free field.
  const models = [...new Set([p.model, ...(p.models || [])].filter(Boolean))];
  const [custom, setCustom] = React.useState(false);
  const [tone, status] = statusOf(p);
  return (
    <form data-testid={'model-card-' + p.id} className="md-form" hidden={hidden} aria-label={tr('ws.asst.settings', { name: p.name })}
      onSubmit={e => { e.preventDefault(); (cli ? p.onConnect : p.onTest)(fields(e.currentTarget)); }}>
      <div className="md-form-head">
        <span className={'md-dot ' + tone} aria-hidden="true" />
        <b>{p.name}</b>
        {p.active ? <StatusPill tone="ok" dot={false}>{tr('modelsetuptab.chat_default')}</StatusPill> : null}
        <span className="md-meta">{status}</span>
      </div>
      <div className="md-form-body">
        <div className="md-note">{p.note}</div>
        <div className="md-rows">
          {cli ? null : <label className="md-fld long">{tr('modelsetuptab.base_url')}<Input name="baseUrl" defaultValue={p.baseUrl} placeholder={tr('modelsetuptab.https_host_v1')} /></label>}
          {p.kind !== 'ollama' && !cli ? (
            <label className="md-fld long">{tr('modelsetuptab.api_key_2')}<Input name="apiKey" type="password" autoComplete="off" aria-label={tr('modelsetuptab.api_key', { name: p.name })}
                placeholder={p.keySet ? tr('modelsetuptab.saved_blank_keeps_it', { keyHint: p.keyHint }) : p.needsKey ? tr('modelsetuptab.required') : tr('modelsetuptab.optional')} />
            </label>
          ) : null}
          {p.kind !== 'ollama' && !cli && p.storedIn ? (
            <div data-testid={'model-key-storage-' + p.id} className="md-ind">
              {tr(p.storedIn === 'hosted' ? 'models.key_stored_hosted' : p.storedIn === 'server' ? 'models.key_stored_server' : p.keyStore === 'session' ? 'models.key_stored_session' : 'models.key_stored_browser')}
            </div>
          ) : null}
          {p.kind !== 'ollama' && !cli && p.storedIn === 'browser' ? ( // QA-07: static build only; remember (localStorage) is the default, session only uses sessionStorage
            <label className="md-fld long" title={tr('models.key_keep_tip')}>{tr('models.key_keep')}
              <div className="md-two">
                <Select value={p.keyStore === 'session' ? 'session' : 'remember'} data-testid={'model-keystore-' + p.id} aria-label={tr('models.key_keep')} onChange={e => p.onSave({ keyStore: e.target.value })}
                  options={[{ value: 'remember', label: tr('models.key_remember') }, { value: 'session', label: tr('models.key_session') }]} />
                {p.keySet && p.onForget ? <button type="button" className="btn sm ghost" onClick={p.onForget} data-testid={'model-forget-' + p.id} title={tr('models.key_forget_tip')}>{tr('models.key_forget')}</button> : null}
              </div>
            </label>
          ) : null}
          <label className="md-fld long">{tr('modelsetuptab.model')}
            <div className="md-two">
              <Select name={custom ? undefined : 'model'} value={custom ? CUSTOM : (p.model || '')} data-testid={'model-pick-' + p.id} aria-label={tr('modelsetuptab.model')}
                onChange={e => { const m = e.target.value; if (m === CUSTOM) { setCustom(true); return; } setCustom(false); if (m && m !== p.model) p.onSave({ model: m }); }}>
                {!p.model && !custom ? <option value="">{tr('modelsetuptab.model_id')}</option> : null}
                {models.map(m => <option key={m} value={m}>{modelLabel(m)}</option>)}
                <option value={CUSTOM}>{tr('modelsetuptab.custom_model')}</option>
              </Select>
              {custom ? <Input name="model" autoFocus defaultValue={p.model} placeholder={tr('modelsetuptab.model_id')} aria-label={tr('modelsetuptab.model_id')} data-testid={'model-custom-' + p.id}
                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); } }} // Enter saves the id; it must not submit the form (Save & test)
                onBlur={e => { const m = e.target.value.trim(); if (m && m !== p.model) p.onSave({ model: m }); }} /> : null}
            </div>
          </label>
          {p.saved && p.saved.model === p.model ? <div role="status" data-testid={'model-saved-' + p.id} className="md-ind md-ok">
            {tr('modelsetuptab.model_saved', { time: new Date(p.saved.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) })}{(p.models || []).length && !(p.models || []).includes(p.model) ? ' · ' + tr('modelsetuptab.model_unlisted') : ''}
          </div> : null}
          {models.length > 1 ? <div className="md-ind">{tr('modelsetuptab.models_available', { count: models.length })}</div> : null}
        </div>
        {t.busy ? <div role="status" className="md-meta">{tr(cli ? 'modelsetuptab.login_wait' : 'modelsetuptab.testing')}</div>
          : t.ok === true ? <div className="md-ok">{[tr('modelsetuptab.connected_models_listed', { count: t.count }), t.account, new Date(t.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })].filter(Boolean).join(' · ')}</div>
          : t.ok === false ? <div role="alert" className="md-bad">{t.detail}</div> : null}
        {ping.busy ? <div role="status" className="md-meta">{tr('modelsetuptab.testing')}</div>
          : 'ok' in ping ? <div role={ping.ok ? 'status' : 'alert'} data-testid={'model-ping-msg-' + p.id} data-ok={ping.ok ? '1' : '0'} className={ping.ok ? 'md-ok' : 'md-bad'}>{ping.ok ? tr('modelsetuptab.chat_ok', { model: modelLabel(p.model), s: ping.s, text: ping.text }) : ping.detail}</div> : null}
        <div className="md-acts">
          <button type="submit" className="btn sm primary" disabled={t.busy} data-testid={'model-connect-' + p.id}>{tr(cli ? 'modelsetuptab.connect' : 'modelsetuptab.save_test')}</button>
          <button type="button" className="btn sm ghost" onClick={e => p.onSave(fields(e.currentTarget.form))}>{tr('modelsetuptab.save')}</button>
          {p.ready && p.onPing ? <button type="button" className="btn sm" disabled={ping.busy} onClick={p.onPing} data-testid={'model-ping-' + p.id} title={tr('modelsetuptab.test_chat_tip')}>{tr('modelsetuptab.test_chat')}</button> : null}
          {p.ready && !p.active && p.onUse ? <button type="button" className="btn sm primary" onClick={p.onUse} data-testid={'model-use-' + p.id} title={tr('modelsetuptab.use_for_chat_tip')}>{tr('modelsetuptab.use_for_chat')}</button> : null}
          <span className="md-gap" />
          {p.keySet || p.connected ? <button type="button" className="btn sm ghost md-bad-btn" onClick={p.onDisconnect}>{tr('modelsetuptab.disconnect')}</button> : null}
        </div>
      </div>
    </form>
  );
}

// One row of the connections list; models-health reads the role=img dot and its data-on.
function ProviderRow({ p, on, onPick }) {
  const [tone, status] = statusOf(p), label = p.name + ' — ' + tr(p.ready ? 'modelsetuptab.connected' : 'modelsetuptab.not_connected');
  return (
    <button type="button" className="md-pr" aria-current={on ? 'true' : undefined} onClick={onPick} title={label} data-testid={'model-row-' + p.id}>
      <span role="img" aria-label={label} data-on={p.ready ? '1' : '0'} className={'md-dot ' + tone} />
      <span>{p.name}</span>
      <span className="md-meta">{status}</span>
    </button>
  );
}

function Score({ label, r, hint }) {
  if (!r) return null;
  return (
    <tr className={'md-score ' + (r.pct >= 95 ? 'ok' : r.pct >= 75 ? 'warn' : 'bad')}>
      <td title={label}><b>{label}</b></td>
      <td className="wrap">{hint}</td>
      <td className="num">{r.pass}/{r.total}</td>
      <td className="num">{r.pct}%</td>
    </tr>
  );
}

function Misses({ title, r }) {
  const bad = r ? r.rows.filter(x => !x.pass) : [];
  if (!bad.length) return null;
  return (
    <details>
      <summary>{tr('modelsetuptab.missed', { title, length: bad.length })}</summary>
      {bad.map(x => <div key={x.q} className="md-miss">{x.q}<small>{x.why}</small></div>)}
    </details>
  );
}

function AgentRow({ a, onMention }) {
  const [open, setOpen] = React.useState(false);
  const pk = a.pack, app = a.kind === 'app';
  return (
    <tbody data-testid={'agent-row-' + a.id}>
      <tr>
        <td title={a.name}><b>{a.name}</b></td>
        <td title={'@' + a.id}>@{a.id}</td>
        <td>{app ? <StatusPill tone="ok" dot={false}>{tr('roster.in_app')}</StatusPill> : <StatusPill dot={false}>{tr('roster.hermes_only')}</StatusPill>}</td>
        <td title={a.role}>{a.role}</td>
        <td><div className="md-acts-cell">
          <button type="button" className="btn sm ghost" data-testid={'agent-memory-' + a.id} aria-expanded={open} onClick={() => setOpen(o => !o)}>{open ? tr('roster.hide_memory') : tr('roster.memory')}</button>
          <button type="button" className="btn sm" data-testid={'agent-mention-' + a.id} onClick={() => onMention(a.id)}>{tr('roster.mention')}</button>
        </div></td>
      </tr>
      {open ? (
        <tr className="ui-fold-panel"><td colSpan={5}>
          <div data-testid={'agent-memory-body-' + a.id} className="md-mem">
            <div>{a.role}{a.brand ? <span className="md-meta"> {a.brand}</span> : null}</div>
            <div><b>{tr('roster.helps')}:</b> {a.helps.join(' · ')}</div>
            <div className="md-meta">{a.memory}</div>
            {pk ? <>
              <div className="md-meta"><b>{tr('roster.pack')}:</b> {pk.version} · {tr('roster.refreshed')} {pk.refreshed} · {pk.chars.toLocaleString()} {tr('roster.chars')} · {pk.sections.length} {tr('roster.sections')}</div>
              <div className="md-meta"><b>{tr('roster.contains')}:</b> {pk.sections.join(' · ')}</div>
              <div className="md-meta"><b>{tr('roster.sources')}:</b> {pk.sources.join(' · ')}</div>
              <div className="md-meta"><b>{tr('roster.not_remember')}:</b> {tr('roster.not_remember_body')}</div>
              <div className="md-meta"><b>{tr('roster.updated')}:</b> {tr('roster.updated_body')}</div>
            </> : a.kind === 'hermes' ? <div className="md-meta">{tr('roster.hermes_note')}</div> : null}
            <div className="md-meta"><b>{tr('roster.ask_for')}:</b></div>
            {a.examples.map(e => <div key={e} className="md-meta">· {e}</div>)}
          </div>
        </td></tr>
      ) : null}
    </tbody>
  );
}

export default function ModelSetupTab({ v }) {
  const ms = v.ms;
  const chat = v.agChat;
  const b = ms.bench || {};
  const [benchId, setBenchId] = React.useState('');
  const ready = ms.providers.filter(p => p.ready && p.kind !== 'systemone'); // the benchmark list: a decision model is benchmarked by scripts/bench-jev.mjs
  // Connections: the login row and every provider already set up, then the rest to add
  const shown = ms.providers.filter(p => p.kind === 'claude-cli' || p.connected || p.keySet || p.active).sort((a, b) => (b.kind === 'claude-cli') - (a.kind === 'claude-cli'));
  const rest = ms.providers.filter(p => !shown.includes(p));
  const [tab, setTab] = React.useState('conn');
  const [pick, setPick] = React.useState(null);
  const cur = ms.providers.find(p => p.id === pick) || shown.find(p => p.active) || shown[0] || rest[0];
  const SOLVERS = ['cpm', 'level', 'opt', 'spider', 'gen'], agents = ms.agents || [];
  const tabs = [
    { value: 'conn', label: tr('modelsetuptab.connections'), count: ms.providers.length, testid: 'models-tab-conn' },
    { value: 'agents', label: tr('ws.asst.agents'), count: agents.length, testid: 'models-tab-agents' },
    { value: 'bench', label: tr('modelsetuptab.accuracy_benchmark'), testid: 'models-tab-bench' },
    { value: 'solvers', label: tr('ws.asst.solvers'), count: SOLVERS.length, testid: 'models-tab-solvers' },
  ];
  const row = (p) => <ProviderRow key={p.id} p={p} on={p === cur} onPick={() => setPick(p.id)} />;
  return (
    <div data-testid="models-tab" className="md-page">
      <aside className="md-left" aria-label={tr('ws.asst.who_answers')}>
        <div className="md-blk">
          <h3 className="md-sec">{tr('modelsetuptab.chat_default')}</h3>
          <label className="md-fld">{tr('modelsetuptab.answer_with')}<Select value={chat.value} onChange={e => chat.onProvider(e.target.value)} data-testid="models-default"
            options={chat.options.map(o => ({ value: o.id, label: o.label, disabled: !o.ok }))} /></label>
          {chat.value !== 'rules' ? (
            <label className="md-fld">{tr('modelsetuptab.model')}<Select value={chat.model} onChange={e => chat.onModel(e.target.value)} data-testid="models-default-model"
              options={chat.models.map(m => ({ value: m, label: modelLabel(m) }))} /></label>
          ) : null}
          <div className="md-meta">{tr('modelsetuptab.a_model_only_phrases_the_request_every')}</div>
        </div>
        {chat.onApply ? (
          <div className="md-blk">
            <label className="md-fld">{tr('modelsetuptab.apply_mode')}<Select value={chat.apply} onChange={e => chat.onApply(e.target.value)} data-testid="models-apply-mode"
              options={[{ value: 'accept', label: tr('agenttab.apply_accept') }, { value: 'auto', label: tr('agenttab.apply_auto') }]} /></label>
            <div className="md-meta">{tr('modelsetuptab.apply_explain')}</div>
          </div>
        ) : null}
        <div className="md-blk" data-testid="models-readiness">
          <h3 className="md-sec">{tr('modelsetuptab.readiness')}</h3>
          {ms.readiness.map(r => (
            <div key={r.label} className="md-chk">
              <span aria-hidden="true" data-ok={r.ok ? '1' : '0'}>{r.ok ? '✓' : '!'}</span>
              <span className="sr-only">{tr(r.ok ? 'ws.a11y.check_ok' : 'ws.a11y.check_bad')}: </span>
              <span><b>{r.label}</b><span className="md-meta">{r.detail}</span></span>
            </div>
          ))}
        </div>
      </aside>

      <main className="md-main">
        <div className="md-bar"><Tabs label={tr('ws.asst.models')} items={tabs} value={tab} onChange={setTab} /></div>

        {/* stays mounted, every form too: text typed in one provider survives picking another row or tab; fields() reads its own form */}
        <div className="md-conn" hidden={tab !== 'conn'}>
          <div className="md-list" data-testid="models-health">
            {shown.length ? <div className="md-grp">{tr('ws.asst.set_up')}</div> : null}
            {shown.map(row)}
            {rest.length ? <div className="md-grp" data-testid="models-add">{tr('modelsetuptab.add_connection')}</div> : null}
            {rest.map(row)}
          </div>
          {ms.providers.map(p => <ProviderCard key={p.id + ':' + p.rev} p={p} hidden={p !== cur} />)}
        </div>

        {tab === 'agents' ? (
          <div className="md-panel" data-testid="models-agents">
            <div className="md-meta md-intro">{tr('roster.intro')}</div>
            <Table label={tr('roster.title')} className="md-table">
              <colgroup><col style={{ width: 160 }} /><col style={{ width: 160 }} /><col style={{ width: 100 }} /><col /><col style={{ width: 200 }} /></colgroup>
              <thead><tr><Th>{tr('ws.asst.col_agent')}</Th><Th>{tr('ws.asst.col_mention')}</Th><Th>{tr('ws.asst.col_runs')}</Th><Th>{tr('ws.asst.col_role')}</Th><Th aria-label={tr('ws.asst.col_actions')} /></tr></thead>
              {agents.map(a => <AgentRow key={a.id} a={a} onMention={ms.onMention} />)}
            </Table>
          </div>
        ) : null}

        {tab === 'bench' ? (
          <div className="md-panel" data-testid="models-bench">
            <div className="md-bench">
              <div>{tr('modelsetuptab.planner_requests_on_the_riverside_depot', { benchCases: ms.benchCases })} {tr('modelsetuptab.broad_set', { core: ms.benchCases, broad: ms.broadCases })}</div>
              <div className="md-run">
                <Select value={benchId} onChange={e => setBenchId(e.target.value)} aria-label={tr('ws.asst.bench_model')}>
                  <option value="">{tr('modelsetuptab.rules_only')}</option>
                  {ready.map(p => <option key={p.id} value={p.id}>{p.name} · {modelLabel(p.model)}</option>)}
                </Select>
                <button type="button" className="btn sm primary" disabled={b.busy} onClick={() => ms.onBench(benchId)}>{b.busy ? tr('modelsetuptab.running') : tr('modelsetuptab.run')}</button>
              </div>
            </div>
            <Table label={tr('modelsetuptab.accuracy_benchmark')} className="md-table">
              <colgroup><col style={{ width: 220 }} /><col /><col style={{ width: 90 }} /><col style={{ width: 70 }} /></colgroup>
              <thead><tr><Th>{tr('ws.asst.col_set')}</Th><Th>{tr('ws.asst.col_what')}</Th><Th num>{tr('ws.asst.col_passed')}</Th><Th num>{tr('ws.asst.col_score')}</Th></tr></thead>
              <tbody>
                {!b.rules && !b.broad && !b.model && !b.pipeline ? <tr><td colSpan={4} className="md-meta">{tr('ws.asst.not_run')}</td></tr> : null}
                <Score label={tr('modelsetuptab.rule_parser')} hint={tr('modelsetuptab.built_in_offline')} r={b.rules} />
                <Score label={tr('modelsetuptab.broad_rules')} hint={b.broad ? tr('modelsetuptab.broad_hint', { pending: b.broad.pendingCount || 0 }) : ''} r={b.broad} />
                <Score label={tr('modelsetuptab.model_alone')} hint={tr('modelsetuptab.its_tool_call_before_any_rule_check')} r={b.model} />
                <Score label={tr('modelsetuptab.chat_pipeline')} hint={tr('modelsetuptab.model_rule_check_what_the_chat_proposes')} r={b.pipeline} />
              </tbody>
            </Table>
            {b.error ? <div role="alert" className="md-bad md-foot">{b.error}</div> : null}
            <div className="md-misses">
              <Misses title={tr('modelsetuptab.rule_parser')} r={b.rules} />
              <Misses title={tr('modelsetuptab.broad_rules')} r={b.broad ? { rows: b.broad.rows.filter(x => !x.pending) } : null} />
              <Misses title={tr('modelsetuptab.model_alone')} r={b.model} />
              <Misses title={tr('modelsetuptab.chat_pipeline')} r={b.pipeline} />
              {ms.autoresearch && ms.autoresearch.score != null ? <div data-testid="models-autoresearch" className="md-meta">{tr('modelsetuptab.autoresearch_best', { score: ms.autoresearch.score, date: String(ms.autoresearch.at || '').slice(0, 10) })}</div> : null}
            </div>
          </div>
        ) : null}

        {tab === 'solvers' ? (
          <div className="md-panel" data-testid="models-solvers">
            <div className="md-meta md-intro">{tr('modelsetuptab.solvers')}</div>
            <Table label={tr('ws.asst.solvers')}>
              <colgroup><col style={{ width: 320 }} /><col /></colgroup>
              <thead><tr><Th>{tr('ws.asst.col_solver')}</Th><Th>{tr('ws.asst.col_role')}</Th></tr></thead>
              <tbody>{SOLVERS.map(k => <tr key={k} data-testid={'models-solver-' + k}><td className="wrap"><b>{tr('modelsetuptab.solver_' + k)}</b></td><td className="wrap">{tr('modelsetuptab.solver_' + k + '_d')}</td></tr>)}</tbody>
            </Table>
          </div>
        ) : null}
      </main>
    </div>
  );
}
