import React from 'react';
import { tr } from '../i18n/index.js';
import { modelLabel } from '../agent/models.js';

// Models tab: who answers the chat, with which model, and whether each
// provider is ready. Keys are write-only here: the page only ever sees
// "key saved · abcd…wxyz"; a blank key field on Save keeps the stored key.
const mono = "var(--font-mono)";
const card = { background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 8 };
const secLbl = { fontFamily: mono, fontSize: 10, fontWeight: 600, letterSpacing: '.13em', color: 'var(--muted)' };
const head = { padding: '10px 12px 7px', borderBottom: '1px solid var(--line)', display: 'flex', alignItems: 'center', gap: 8 };
const input = { width: '100%', boxSizing: 'border-box', fontSize: 11.5, padding: '5px 8px', borderRadius: 5, border: '1px solid var(--line-2)', background: 'var(--surface)', color: 'var(--text)', fontFamily: 'inherit' };
const lbl = { display: 'grid', gridTemplateColumns: '72px 1fr', alignItems: 'center', gap: 8, fontSize: 11.5, color: 'var(--muted)' };
const dot = (c) => ({ width: 8, height: 8, borderRadius: '50%', background: c, flex: 'none' });
const CUSTOM = '__custom__';

function ProviderCard({ p }) {
  const fields = (form) => {
    const fd = new FormData(form);
    return { baseUrl: String(fd.get('baseUrl') || ''), apiKey: String(fd.get('apiKey') || ''), model: String(fd.get('model') || '') };
  };
  const t = p.test || {}, ping = t.ping || {}, cli = p.kind === 'claude-cli'; // Claude (login): no base URL and no key, Connect instead of Save & test
  // Model: a real dropdown of the models the provider listed (the saved one always included); pick one and it is saved at once. "Custom id…" opens a free field.
  const models = [...new Set([p.model, ...(p.models || [])].filter(Boolean))];
  const [custom, setCustom] = React.useState(false);
  const status = p.ready ? ['#2F6B4F', tr('modelsetuptab.connected')] : cli ? ['#C88A2D', tr('modelsetuptab.not_connected')] : p.keySet || !p.needsKey ? ['#C88A2D', tr('modelsetuptab.not_tested')] : ['#B3A88C', tr('modelsetuptab.no_key')];
  return (
    <form data-testid={'model-card-' + p.id} style={{ ...card, display: 'flex', flexDirection: 'column' }}
      onSubmit={e => { e.preventDefault(); (cli ? p.onConnect : p.onTest)(fields(e.currentTarget)); }}>
      <div style={head}>
        <span style={dot(status[0])} />
        <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)', flex: 1 }}>{p.name}</span>
        {p.active ? <span style={{ fontFamily: mono, fontSize: 9, letterSpacing: '.08em', padding: '2px 8px', borderRadius: 10, background: '#EFF5EE', color: 'var(--ok-ink)' }}>{tr('modelsetuptab.chat_default')}</span> : null}
        <span style={{ fontFamily: mono, fontSize: 9.5, color: status[0] }}>{status[1]}</span>
      </div>
      <div style={{ padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 7, flex: 1 }}>
        <div style={{ fontSize: 11, lineHeight: 1.5, color: 'var(--muted)' }}>{p.note}</div>
        {cli ? null : <label style={lbl}>{tr('modelsetuptab.base_url')}<input name="baseUrl" defaultValue={p.baseUrl} placeholder={tr('modelsetuptab.https_host_v1')} style={input} /></label>}
        {p.kind !== 'ollama' && !cli ? (
          <label style={lbl}>{tr('modelsetuptab.api_key_2')}<input name="apiKey" type="password" autoComplete="off" style={input} aria-label={tr('modelsetuptab.api_key', { name: p.name })}
              placeholder={p.keySet ? tr('modelsetuptab.saved_blank_keeps_it', { keyHint: p.keyHint }) : p.needsKey ? tr('modelsetuptab.required') : tr('modelsetuptab.optional')} />
          </label>
        ) : null}
        {p.kind !== 'ollama' && !cli && p.storedIn ? (
          <div data-testid={'model-key-storage-' + p.id} style={{ fontFamily: mono, fontSize: 9.5, color: 'var(--muted)', marginLeft: 80 }}>
            {tr(p.storedIn === 'hosted' ? 'models.key_stored_hosted' : p.storedIn === 'server' ? 'models.key_stored_server' : p.keyStore === 'session' ? 'models.key_stored_session' : 'models.key_stored_browser')}
          </div>
        ) : null}
        {p.kind !== 'ollama' && !cli && p.storedIn === 'browser' ? ( // QA-07: static build only; remember (localStorage) is the default, session only uses sessionStorage
          <label style={lbl} title={tr('models.key_keep_tip')}>{tr('models.key_keep')}
            <div style={{ display: 'flex', gap: 6, minWidth: 0 }}>
              <select value={p.keyStore === 'session' ? 'session' : 'remember'} className="grant-add" style={{ flex: 1, minWidth: 0 }} data-testid={'model-keystore-' + p.id} aria-label={tr('models.key_keep')}
                onChange={e => p.onSave({ keyStore: e.target.value })}>
                <option value="remember">{tr('models.key_remember')}</option>
                <option value="session">{tr('models.key_session')}</option>
              </select>
              {p.keySet && p.onForget ? <button type="button" className="btn sm ghost" onClick={p.onForget} data-testid={'model-forget-' + p.id} title={tr('models.key_forget_tip')}>{tr('models.key_forget')}</button> : null}
            </div>
          </label>
        ) : null}
        <label style={lbl}>{tr('modelsetuptab.model')}
          <div style={{ display: 'flex', gap: 6, minWidth: 0 }}>
            <select name={custom ? undefined : 'model'} value={custom ? CUSTOM : (p.model || '')} className="grant-add" style={{ flex: 1, minWidth: 0 }} data-testid={'model-pick-' + p.id} aria-label={tr('modelsetuptab.model')}
              onChange={e => { const m = e.target.value; if (m === CUSTOM) { setCustom(true); return; } setCustom(false); if (m && m !== p.model) p.onSave({ model: m }); }}>
              {!p.model && !custom ? <option value="">{tr('modelsetuptab.model_id')}</option> : null}
              {models.map(m => <option key={m} value={m}>{modelLabel(m)}</option>)}
              <option value={CUSTOM}>{tr('modelsetuptab.custom_model')}</option>
            </select>
            {custom ? <input name="model" autoFocus defaultValue={p.model} placeholder={tr('modelsetuptab.model_id')} style={{ ...input, flex: 1 }} data-testid={'model-custom-' + p.id}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); } }} // Enter saves the id; it must not submit the form (Save & test)
              onBlur={e => { const m = e.target.value.trim(); if (m && m !== p.model) p.onSave({ model: m }); }} /> : null}
          </div>
        </label>
        {p.saved && p.saved.model === p.model ? <div role="status" data-testid={'model-saved-' + p.id} style={{ fontFamily: mono, fontSize: 9.5, color: '#2F6B4F', marginLeft: 80 }}>
          {tr('modelsetuptab.model_saved', { time: new Date(p.saved.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) })}{(p.models || []).length && !(p.models || []).includes(p.model) ? ' · ' + tr('modelsetuptab.model_unlisted') : ''}
        </div> : null}
        {models.length > 1 ? <div style={{ fontFamily: mono, fontSize: 9.5, color: 'var(--muted)', marginLeft: 80 }}>{tr('modelsetuptab.models_available', { count: models.length })}</div> : null}
        {t.busy ? <div role="status" style={{ fontSize: 11, color: 'var(--muted)' }}>{tr(cli ? 'modelsetuptab.login_wait' : 'modelsetuptab.testing')}</div>
          : t.ok === true ? <div style={{ fontSize: 11, color: '#2F6B4F' }}>{[tr('modelsetuptab.connected_models_listed', { count: t.count }), t.account, new Date(t.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })].filter(Boolean).join(' · ')}</div>
          : t.ok === false ? <div role="alert" style={{ fontSize: 11, color: '#B4451F', lineHeight: 1.45 }}>{t.detail}</div> : null}
        {ping.busy ? <div role="status" style={{ fontSize: 11, color: 'var(--muted)' }}>{tr('modelsetuptab.testing')}</div>
          : 'ok' in ping ? <div role={ping.ok ? 'status' : 'alert'} data-testid={'model-ping-msg-' + p.id} data-ok={ping.ok ? '1' : '0'} style={{ fontSize: 11, color: ping.ok ? 'var(--ok-ink)' : 'var(--bad-ink)', lineHeight: 1.45 }}>{ping.ok ? tr('modelsetuptab.chat_ok', { model: modelLabel(p.model), s: ping.s, text: ping.text }) : ping.detail}</div> : null}
        <div style={{ flex: 1 }} />
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <button type="submit" className="btn sm primary" style={{ boxShadow: 'none' }} disabled={t.busy} data-testid={'model-connect-' + p.id}>{tr(cli ? 'modelsetuptab.connect' : 'modelsetuptab.save_test')}</button>
          <button type="button" className="btn sm ghost" onClick={e => p.onSave(fields(e.currentTarget.form))}>{tr('modelsetuptab.save')}</button>
          {p.ready && p.onPing ? <button type="button" className="btn sm ghost" disabled={ping.busy} onClick={p.onPing} data-testid={'model-ping-' + p.id} title={tr('modelsetuptab.test_chat_tip')}>{tr('modelsetuptab.test_chat')}</button> : null}
          {p.ready && !p.active && p.onUse ? <button type="button" className="btn sm primary" style={{ boxShadow: 'none' }} onClick={p.onUse} data-testid={'model-use-' + p.id} title={tr('modelsetuptab.use_for_chat_tip')}>{tr('modelsetuptab.use_for_chat')}</button> : null}
          <div style={{ flex: 1 }} />
          {p.keySet || p.connected ? <button type="button" className="btn sm ghost" onClick={p.onDisconnect} style={{ color: 'var(--bad-ink)' }}>{tr('modelsetuptab.disconnect')}</button> : null}
        </div>
      </div>
    </form>
  );
}

function Score({ label, r, hint }) {
  if (!r) return null;
  const c = r.pct >= 95 ? '#2F6B4F' : r.pct >= 75 ? '#C88A2D' : '#B4451F';
  return (
    <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, padding: '4px 0', borderBottom: '1px dotted var(--line)' }}>
      <span style={{ fontSize: 12, color: 'var(--text-2)', flex: 1 }}>{label}<span style={{ display: 'block', fontSize: 10.5, color: 'var(--muted)' }}>{hint}</span></span>
      <span style={{ fontFamily: mono, fontSize: 12, fontWeight: 700, color: c }}>{r.pass}/{r.total}</span>
      <span style={{ fontFamily: mono, fontSize: 10.5, color: c, width: 36, textAlign: 'right' }}>{r.pct}%</span>
    </div>
  );
}

function Misses({ title, r }) {
  const bad = r ? r.rows.filter(x => !x.pass) : [];
  if (!bad.length) return null;
  return (
    <details style={{ marginTop: 6 }}>
      <summary style={{ fontSize: 11, color: 'var(--muted)', cursor: 'pointer' }}>{tr('modelsetuptab.missed', { title, length: bad.length })}</summary>
      {bad.map(x => (
        <div key={x.q} style={{ fontSize: 11, padding: '3px 0 3px 10px', borderBottom: '1px solid var(--line)' }}>
          <span style={{ color: 'var(--text)' }}>{x.q}</span>
          <span style={{ display: 'block', fontFamily: mono, fontSize: 10, color: 'var(--bad-ink)' }}>{x.why}</span>
        </div>
      ))}
    </details>
  );
}

function AgentRow({ a, onMention }) {
  const [open, setOpen] = React.useState(false);
  const pk = a.pack, app = a.kind === 'app';
  return (
    <div data-testid={'agent-row-' + a.id} style={{ borderTop: '1px solid var(--line)', padding: '9px 12px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text)' }}>{a.name}</span>
        <span style={{ fontFamily: mono, fontSize: 10, color: '#3E7CB1' }}>@{a.id}</span>
        <span style={{ fontFamily: mono, fontSize: 9, letterSpacing: '.06em', padding: '1px 7px', borderRadius: 9, background: app ? '#EFF5EE' : 'var(--card)', color: app ? 'var(--ok-ink)' : 'var(--muted)' }}>{app ? tr('roster.in_app') : tr('roster.hermes_only')}</span>
        {a.brand ? <span style={{ fontSize: 10, color: 'var(--muted)' }}>{a.brand}</span> : null}
        <span style={{ flex: 1 }} />
        <button type="button" className="btn sm" data-testid={'agent-memory-' + a.id} aria-expanded={open} onClick={() => setOpen(o => !o)}>{open ? tr('roster.hide_memory') : tr('roster.memory')}</button>
        <button type="button" className="btn sm primary" style={{ boxShadow: 'none' }} data-testid={'agent-mention-' + a.id} onClick={() => onMention(a.id)}>{tr('roster.mention')}</button>
      </div>
      <div style={{ fontSize: 11.5, color: 'var(--text-2)', marginTop: 3 }}>{a.role}</div>
      <div style={{ fontSize: 10.5, color: 'var(--muted)', marginTop: 2 }}>{tr('roster.helps')}: {a.helps.join(' · ')}</div>
      {open ? (
        <div data-testid={'agent-memory-body-' + a.id} style={{ marginTop: 7, padding: '8px 10px', background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 6, fontSize: 11, lineHeight: 1.55, color: 'var(--text-2)' }}>
          <div>{a.memory}</div>
          {pk ? (
            <div style={{ marginTop: 6 }}>
              <div><b>{tr('roster.pack')}:</b> {pk.version} · {tr('roster.refreshed')} {pk.refreshed} · {pk.chars.toLocaleString()} {tr('roster.chars')} · {pk.sections.length} {tr('roster.sections')}</div>
              <div><b>{tr('roster.contains')}:</b> {pk.sections.join(' · ')}</div>
              <div><b>{tr('roster.sources')}:</b> {pk.sources.join(' · ')}</div>
              <div><b>{tr('roster.not_remember')}:</b> {tr('roster.not_remember_body')}</div>
              <div><b>{tr('roster.updated')}:</b> {tr('roster.updated_body')}</div>
            </div>
          ) : <div style={{ marginTop: 6 }}>{tr('roster.hermes_note')}</div>}
          <div style={{ marginTop: 6 }}><b>{tr('roster.ask_for')}:</b></div>
          {a.examples.map(e => <div key={e} style={{ fontFamily: mono, fontSize: 10.5, color: 'var(--muted)' }}>· {e}</div>)}
        </div>
      ) : null}
    </div>
  );
}

export default function ModelSetupTab({ v }) {
  const ms = v.ms;
  const chat = v.agChat;
  const b = ms.bench || {};
  const [benchId, setBenchId] = React.useState('');
  const ready = ms.providers.filter(p => p.ready && p.kind !== 'systemone'); // the benchmark list: a decision model is benchmarked by scripts/bench-jev.mjs
  // Connections: the login card and every provider already set up; another one is added from the list
  const [added, setAdded] = React.useState([]);
  const shown = ms.providers.filter(p => p.kind === 'claude-cli' || p.connected || p.keySet || p.active || added.includes(p.id)).sort((a, b) => (b.kind === 'claude-cli') - (a.kind === 'claude-cli'));
  const rest = ms.providers.filter(p => !shown.includes(p));
  return (
    <div data-testid="models-tab" style={{ height: '100%', minHeight: 0, overflowY: 'auto', padding: '12px 18px', display: 'grid', gridTemplateColumns: 'minmax(260px,320px) 1fr', gap: 12, alignItems: 'start' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={card}>
          <div style={head}><span style={secLbl}>{tr('modelsetuptab.chat_default')}</span></div>
          <div style={{ padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 8 }}>
            <label style={lbl}>{tr('modelsetuptab.answer_with')}<select value={chat.value} onChange={e => chat.onProvider(e.target.value)} className="grant-add" style={{ width: '100%' }} data-testid="models-default">
                {chat.options.map(o => <option key={o.id} value={o.id} disabled={!o.ok}>{o.label}</option>)}
              </select>
            </label>
            {chat.value !== 'rules' ? (
              <label style={lbl}>{tr('modelsetuptab.model')}<select value={chat.model} onChange={e => chat.onModel(e.target.value)} className="grant-add" style={{ width: '100%' }} data-testid="models-default-model">
                  {chat.models.map(m => <option key={m} value={m}>{modelLabel(m)}</option>)}
                </select>
              </label>
            ) : null}
            <div style={{ fontSize: 11, lineHeight: 1.55, color: 'var(--muted)' }}>{tr('modelsetuptab.a_model_only_phrases_the_request_every')}</div>
          </div>
        </div>

        <div style={card} data-testid="models-readiness">
          <div style={head}><span style={secLbl}>{tr('modelsetuptab.readiness')}</span></div>
          <div style={{ padding: '8px 12px 10px' }}>
            {ms.readiness.map(r => (
              <div key={r.label} style={{ display: 'flex', gap: 8, alignItems: 'baseline', padding: '4px 0' }}>
                <span aria-hidden="true" data-ok={r.ok ? '1' : '0'} style={{ width: 12, flex: 'none', textAlign: 'center', fontSize: 11, fontWeight: 800, color: r.ok ? 'var(--ok-ink)' : 'var(--bad-ink)' }}>{r.ok ? '✓' : '!'}</span>
                <span className="sr-only">{tr(r.ok ? 'ws.a11y.check_ok' : 'ws.a11y.check_bad')}: </span>
                <span style={{ fontSize: 11.5, color: 'var(--text-2)' }}><b style={{ fontWeight: 600 }}>{r.label}</b><span style={{ display: 'block', fontSize: 10.5, color: 'var(--muted)', lineHeight: 1.45 }}>{r.detail}</span></span>
              </div>
            ))}
            {chat.onApply ? (
              <label style={{ ...lbl, display: 'block', marginTop: 8 }}>{tr('modelsetuptab.apply_mode')}<select value={chat.apply} onChange={e => chat.onApply(e.target.value)} className="grant-add" style={{ width: '100%' }} data-testid="models-apply-mode">
                  <option value="accept">{tr('agenttab.apply_accept')}</option>
                  <option value="auto">{tr('agenttab.apply_auto')}</option>
                </select>
                <span style={{ display: 'block', fontSize: 10.5, color: 'var(--muted)', lineHeight: 1.45, marginTop: 4 }}>{tr('modelsetuptab.apply_explain')}</span>
              </label>
            ) : null}
          </div>
        </div>

        <div style={card} data-testid="models-solvers">
          <div style={head}><span style={secLbl}>{tr('modelsetuptab.solvers')}</span></div>
          <div style={{ padding: '8px 12px 10px' }}>
            {['cpm', 'level', 'opt', 'spider', 'gen'].map(k => (
              <div key={k} data-testid={'models-solver-' + k} style={{ padding: '3px 0', fontSize: 11.5, color: 'var(--text-2)' }}><b style={{ fontWeight: 600 }}>{tr('modelsetuptab.solver_' + k)}</b><span style={{ display: 'block', fontSize: 10.5, color: 'var(--muted)', lineHeight: 1.45 }}>{tr('modelsetuptab.solver_' + k + '_d')}</span></div>
            ))}
          </div>
        </div>

        <div style={card} data-testid="models-bench">
          <div style={head}><span style={secLbl}>{tr('modelsetuptab.accuracy_benchmark')}</span></div>
          <div style={{ padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ fontSize: 11, lineHeight: 1.5, color: 'var(--muted)' }}>{tr('modelsetuptab.planner_requests_on_the_riverside_depot', { benchCases: ms.benchCases })} {tr('modelsetuptab.broad_set', { core: ms.benchCases, broad: ms.broadCases })}</div>
            <div style={{ display: 'flex', gap: 6 }}>
              <select value={benchId} onChange={e => setBenchId(e.target.value)} className="grant-add" style={{ flex: 1 }}>
                <option value="">{tr('modelsetuptab.rules_only')}</option>
                {ready.map(p => <option key={p.id} value={p.id}>{p.name} · {modelLabel(p.model)}</option>)}
              </select>
              <button type="button" className="btn sm primary" style={{ boxShadow: 'none' }} disabled={b.busy} onClick={() => ms.onBench(benchId)}>{b.busy ? tr('modelsetuptab.running') : tr('modelsetuptab.run')}</button>
            </div>
            <Score label={tr('modelsetuptab.rule_parser')} hint={tr('modelsetuptab.built_in_offline')} r={b.rules} />
            <Score label={tr('modelsetuptab.broad_rules')} hint={b.broad ? tr('modelsetuptab.broad_hint', { pending: b.broad.pendingCount || 0 }) : ''} r={b.broad} />
            <Score label={tr('modelsetuptab.model_alone')} hint={tr('modelsetuptab.its_tool_call_before_any_rule_check')} r={b.model} />
            <Score label={tr('modelsetuptab.chat_pipeline')} hint={tr('modelsetuptab.model_rule_check_what_the_chat_proposes')} r={b.pipeline} />
            {b.error ? <div role="alert" style={{ fontSize: 11, color: 'var(--bad-ink)' }}>{b.error}</div> : null}
            <Misses title={tr('modelsetuptab.rule_parser')} r={b.rules} />
            <Misses title={tr('modelsetuptab.broad_rules')} r={b.broad ? { rows: b.broad.rows.filter(x => !x.pending) } : null} />
            <Misses title={tr('modelsetuptab.model_alone')} r={b.model} />
            <Misses title={tr('modelsetuptab.chat_pipeline')} r={b.pipeline} />
            {ms.autoresearch && ms.autoresearch.score != null ? <div data-testid="models-autoresearch" style={{ fontFamily: mono, fontSize: 10, color: 'var(--muted)' }}>{tr('modelsetuptab.autoresearch_best', { score: ms.autoresearch.score, date: String(ms.autoresearch.at || '').slice(0, 10) })}</div> : null}
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ ...secLbl, flex: 1 }}>{tr('modelsetuptab.connections')}</span>
          {rest.length ? (
            <select value="" onChange={e => setAdded(a => [...a, e.target.value])} className="grant-add" data-testid="models-add" aria-label={tr('modelsetuptab.add_connection')}>
              <option value="">{tr('modelsetuptab.add_connection')}</option>
              {rest.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          ) : null}
        </div>
        <div data-testid="models-health" style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 14px', fontSize: 11.5, color: 'var(--muted)' }}>
          {ms.providers.map(p => { const s = p.name + ' — ' + tr(p.ready ? 'modelsetuptab.connected' : 'modelsetuptab.not_connected'); return (
            <span key={p.id} role="img" aria-label={s} title={s} data-on={p.ready ? '1' : '0'} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontWeight: p.ready ? 600 : 400 }}><span aria-hidden="true" style={{ fontSize: 10, fontWeight: 800, color: p.ready ? '#2F6B4F' : '#8A8264' }}>{p.ready ? '✓' : '○'}</span>{p.name.replace(/ \(.*/, p.kind === 'claude-cli' ? ' (login)' : '')}</span>
          ); })}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(300px,1fr))', gap: 12 }}>
          {shown.map(p => <ProviderCard key={p.id + ':' + p.rev} p={p} />)}
        </div>
        <div style={card} data-testid="models-agents">
          <div style={head}><span style={secLbl}>{tr('roster.title')}</span></div>
          <div style={{ padding: '8px 12px', fontSize: 11, lineHeight: 1.5, color: 'var(--muted)' }}>{tr('roster.intro')}</div>
          {(ms.agents || []).map(a => <AgentRow key={a.id} a={a} onMention={ms.onMention} />)}
        </div>
      </div>
    </div>
  );
}
