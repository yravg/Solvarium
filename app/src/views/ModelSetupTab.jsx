import React from 'react';
import { tr } from '../i18n/index.js';

// Models tab: who answers the chat, with which model, and whether each
// provider is ready. Keys are write-only here: the page only ever sees
// "key saved · abcd…wxyz"; a blank key field on Save keeps the stored key.
const mono = "'IBM Plex Mono',monospace";
const card = { background: '#FBF7EE', border: '1px solid #E0D6C2', borderRadius: 8 };
const secLbl = { fontFamily: mono, fontSize: 10, fontWeight: 600, letterSpacing: '.13em', color: '#5C6B60' };
const head = { padding: '10px 12px 7px', borderBottom: '1px solid #EAE0CC', display: 'flex', alignItems: 'center', gap: 8 };
const input = { width: '100%', boxSizing: 'border-box', fontSize: 11.5, padding: '5px 8px', borderRadius: 5, border: '1px solid #D8CDB8', background: '#FFFDF6', color: '#16261F', fontFamily: 'inherit' };
const lbl = { display: 'grid', gridTemplateColumns: '72px 1fr', alignItems: 'center', gap: 8, fontSize: 11.5, color: '#5C6B60' };
const dot = (c) => ({ width: 8, height: 8, borderRadius: '50%', background: c, flex: 'none' });

function ProviderCard({ p }) {
  const fields = (form) => {
    const fd = new FormData(form);
    return { baseUrl: String(fd.get('baseUrl') || ''), apiKey: String(fd.get('apiKey') || ''), model: String(fd.get('model') || '') };
  };
  const t = p.test || {};
  const status = p.ready ? ['#2F6B4F', 'Connected'] : p.keySet || !p.needsKey ? ['#C88A2D', 'Not tested'] : ['#B3A88C', 'No key'];
  return (
    <form data-testid={'model-card-' + p.id} style={{ ...card, display: 'flex', flexDirection: 'column' }}
      onSubmit={e => { e.preventDefault(); p.onTest(fields(e.currentTarget)); }}>
      <div style={head}>
        <span style={dot(status[0])} />
        <span style={{ fontSize: 13, fontWeight: 700, color: '#16261F', flex: 1 }}>{p.name}</span>
        {p.active ? <span style={{ fontFamily: mono, fontSize: 9, letterSpacing: '.08em', padding: '2px 8px', borderRadius: 10, background: '#EFF5EE', color: '#2F6B4F' }}>CHAT DEFAULT</span> : null}
        <span style={{ fontFamily: mono, fontSize: 9.5, color: status[0] }}>{status[1]}</span>
      </div>
      <div style={{ padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 7, flex: 1 }}>
        <div style={{ fontSize: 11, lineHeight: 1.5, color: '#8A8264' }}>{p.note}</div>
        <label style={lbl}>Base URL<input name="baseUrl" defaultValue={p.baseUrl} placeholder="https://host/v1" style={input} /></label>
        {p.kind !== 'ollama' ? (
          <label style={lbl}>API key
            <input name="apiKey" type="password" autoComplete="off" style={input} aria-label={p.name + ' API key'}
              placeholder={p.keySet ? 'saved · ' + p.keyHint + ' — blank keeps it' : p.needsKey ? 'required' : 'optional'} />
          </label>
        ) : null}
        {p.kind !== 'ollama' && p.storedIn ? (
          <div data-testid={'model-key-storage-' + p.id} style={{ fontFamily: mono, fontSize: 9.5, color: '#8A8264', marginLeft: 80 }}>
            {tr(p.storedIn === 'server' ? 'models.key_stored_server' : 'models.key_stored_browser')}
          </div>
        ) : null}
        <label style={lbl}>Model
          <input name="model" list={'models-' + p.id} defaultValue={p.model} placeholder="model id" style={input} />
          <datalist id={'models-' + p.id}>{p.models.map(m => <option key={m} value={m} />)}</datalist>
        </label>
        {t.busy ? <div style={{ fontSize: 11, color: '#8A8264' }}>Testing…</div>
          : t.ok === true ? <div style={{ fontSize: 11, color: '#2F6B4F' }}>Connected · {t.count} models listed.</div>
          : t.ok === false ? <div role="alert" style={{ fontSize: 11, color: '#B4451F', lineHeight: 1.45 }}>{t.detail}</div> : null}
        <div style={{ flex: 1 }} />
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <button type="submit" className="btn sm primary" style={{ boxShadow: 'none' }} disabled={t.busy}>Save &amp; test</button>
          <button type="button" className="btn sm ghost" onClick={e => p.onSave(fields(e.currentTarget.form))}>Save</button>
          <div style={{ flex: 1 }} />
          {p.keySet || p.connected ? <button type="button" className="btn sm ghost" onClick={p.onDisconnect} style={{ color: '#B4451F' }}>Disconnect</button> : null}
        </div>
      </div>
    </form>
  );
}

function Score({ label, r, hint }) {
  if (!r) return null;
  const c = r.pct >= 95 ? '#2F6B4F' : r.pct >= 75 ? '#C88A2D' : '#B4451F';
  return (
    <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, padding: '4px 0', borderBottom: '1px dotted #EAE0CC' }}>
      <span style={{ fontSize: 12, color: '#3E4B41', flex: 1 }}>{label}<span style={{ display: 'block', fontSize: 10.5, color: '#8A8264' }}>{hint}</span></span>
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
      <summary style={{ fontSize: 11, color: '#5C6B60', cursor: 'pointer' }}>{title}: {bad.length} missed</summary>
      {bad.map(x => (
        <div key={x.q} style={{ fontSize: 11, padding: '3px 0 3px 10px', borderBottom: '1px solid #F6F0E2' }}>
          <span style={{ color: '#16261F' }}>{x.q}</span>
          <span style={{ display: 'block', fontFamily: mono, fontSize: 10, color: '#B4451F' }}>{x.why}</span>
        </div>
      ))}
    </details>
  );
}

export default function ModelSetupTab({ v }) {
  const ms = v.ms;
  const chat = v.agChat;
  const b = ms.bench || {};
  const [benchId, setBenchId] = React.useState('');
  const ready = ms.providers.filter(p => p.ready);
  return (
    <div data-testid="models-tab" style={{ height: '100%', minHeight: 0, overflowY: 'auto', padding: '12px 18px', display: 'grid', gridTemplateColumns: 'minmax(260px,320px) 1fr', gap: 12, alignItems: 'start' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={card}>
          <div style={head}><span style={secLbl}>CHAT DEFAULT</span></div>
          <div style={{ padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 8 }}>
            <label style={lbl}>Answer with
              <select value={chat.value} onChange={e => chat.onProvider(e.target.value)} className="grant-add" style={{ width: '100%' }} data-testid="models-default">
                {chat.options.map(o => <option key={o.id} value={o.id} disabled={!o.ok}>{o.label}</option>)}
              </select>
            </label>
            {chat.value !== 'rules' ? (
              <label style={lbl}>Model
                <select value={chat.model} onChange={e => chat.onModel(e.target.value)} className="grant-add" style={{ width: '100%' }}>
                  {chat.models.map(m => <option key={m} value={m}>{m}</option>)}
                </select>
              </label>
            ) : null}
            <div style={{ fontSize: 11, lineHeight: 1.55, color: '#8A8264' }}>
              A model only phrases the request. Every edit still goes through the rule engine (agent.js), which checks the operation, the numbers and the activities against your wording before you Accept.
            </div>
          </div>
        </div>

        <div style={card} data-testid="models-readiness">
          <div style={head}><span style={secLbl}>READINESS</span></div>
          <div style={{ padding: '8px 12px 10px' }}>
            {ms.readiness.map(r => (
              <div key={r.label} style={{ display: 'flex', gap: 8, alignItems: 'baseline', padding: '4px 0' }}>
                <span style={{ ...dot(r.ok ? '#2F6B4F' : '#C88A2D'), transform: 'translateY(-1px)' }} />
                <span style={{ fontSize: 11.5, color: '#3E4B41' }}><b style={{ fontWeight: 600 }}>{r.label}</b><span style={{ display: 'block', fontSize: 10.5, color: '#8A8264', lineHeight: 1.45 }}>{r.detail}</span></span>
              </div>
            ))}
          </div>
        </div>

        <div style={card} data-testid="models-bench">
          <div style={head}><span style={secLbl}>ACCURACY BENCHMARK</span></div>
          <div style={{ padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ fontSize: 11, lineHeight: 1.5, color: '#8A8264' }}>{ms.benchCases} planner requests on the Riverside Depot demo. A pass needs the right operation, value and exact activities.</div>
            <div style={{ display: 'flex', gap: 6 }}>
              <select value={benchId} onChange={e => setBenchId(e.target.value)} className="grant-add" style={{ flex: 1 }}>
                <option value="">Rules only</option>
                {ready.map(p => <option key={p.id} value={p.id}>{p.name} · {p.model}</option>)}
              </select>
              <button type="button" className="btn sm primary" style={{ boxShadow: 'none' }} disabled={b.busy} onClick={() => ms.onBench(benchId)}>{b.busy ? 'Running…' : 'Run'}</button>
            </div>
            <Score label="Rule parser" hint="built in, offline" r={b.rules} />
            <Score label="Model alone" hint="its tool call, before any rule check" r={b.model} />
            <Score label="Chat pipeline" hint="model + rule check — what the chat proposes" r={b.pipeline} />
            {b.error ? <div role="alert" style={{ fontSize: 11, color: '#B4451F' }}>{b.error}</div> : null}
            <Misses title="Rule parser" r={b.rules} />
            <Misses title="Model alone" r={b.model} />
            <Misses title="Chat pipeline" r={b.pipeline} />
          </div>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(300px,1fr))', gap: 12 }}>
        {ms.providers.map(p => <ProviderCard key={p.id + ':' + p.rev} p={p} />)}
      </div>
    </div>
  );
}
