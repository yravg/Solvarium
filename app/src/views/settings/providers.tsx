// Settings › AI Provider Accounts (CH09, CHS-220..231): the Models tab's connections, one column (D10). Each provider is a row (mark, name,
// short line, status pill, Connect / Manage); its form opens in place under the row. Every form stays mounted (hidden when closed), so text
// typed in one provider survives opening another. Moved from ModelSetupTab.jsx: the same fields, buttons, test ids and calls (p.onTest,
// p.onSave, p.onConnect, p.onPing, p.onUse, p.onForget, p.onDisconnect). Keys are write-only: the page only sees "saved · abcd…wxyz".
import React, { useState } from 'react';
import type { FormEvent, ReactElement } from 'react';
import { tr } from '../../i18n/index.js';
import { modelLabel } from '../../agent/models.js';
import { groupProviders, statusOf, toneOf, loginVendorOf, isCliLoginKind } from './model.ts';
import type { LoginVendor, ProviderLike, SettingsIconName } from './model.ts';
import { Banner, Ic, Pill } from './parts.tsx';
import { SignInAccounts } from './accountsPage.tsx';
import type { AiCapController } from './aiPages.tsx';
import anthropic from './marks/vendor-anthropic.svg';
import openai from './marks/vendor-openai.svg';
import gemini from './marks/vendor-gemini.svg';
import openrouter from './marks/vendor-openrouter.svg';
import deepseek from './marks/vendor-deepseek.svg';

interface ProviderPingState {
  busy?: boolean;
  ok?: boolean;
  s?: string | number;
  text?: string;
  detail?: string;
}

interface ProviderTestState {
  busy?: boolean;
  ok?: boolean;
  count?: number;
  account?: string;
  at?: number | string;
  detail?: string;
  ping?: ProviderPingState;
}

interface ProviderLoginState {
  email?: string;
  busy?: boolean;
  phase?: string;
  error?: string;
}

export interface ProviderFields {
  baseUrl: string;
  apiKey: string;
  model: string;
}

export interface ProviderItem extends ProviderLike {
  name: string;
  note?: string;
  baseUrl?: string;
  keyHint?: string;
  storedIn?: 'hosted' | 'server' | 'browser' | string;
  keyStore?: 'session' | 'remember' | string;
  model?: string;
  models?: string[];
  rev?: number | string;
  email?: string;
  saved?: { model: string; at: number | string } | null;
  test?: ProviderTestState;
  login?: ProviderLoginState;
  onTest: (fields: ProviderFields) => void;
  onConnect: (fields: ProviderFields) => void;
  onSave: (patch: Partial<ProviderFields & { keyStore: string }>) => void;
  onPing?: () => void;
  onUse?: () => void;
  onForget?: () => void;
  onDisconnect: () => void;
  onLogin?: (vendor: LoginVendor) => void;
  onLogout?: (vendor: LoginVendor) => void;
}

export interface AccountsPageProps {
  ms: { providers: ProviderItem[] };
  aic: AiCapController;
  local?: boolean;
  go: (page: string) => void;
}

const CUSTOM = '__custom__';
// D12: the real vendor mark in a white tile; no official mark = a plain glyph or the first letter, never an invented logo
const MARK: Record<string, readonly [string, string]> = {
  claude: [anthropic, 'Anthropic'],
  'claude-login': [anthropic, 'Anthropic'],
  'codex-login': [openai, 'OpenAI'],
  'gemini-login': [gemini, 'Google Gemini'],
  openai: [openai, 'OpenAI'],
  gemini: [gemini, 'Google Gemini'],
  openrouter: [openrouter, 'OpenRouter'],
  deepseek: [deepseek, 'DeepSeek'],
};
const GLYPH: Record<string, SettingsIconName> = { '9router': 'globe', typesafe: 'check', custom: 'key' };

function Mark({ p }: { p: ProviderItem }): ReactElement {
  const m = MARK[p.id];
  if (m) return <span className="s-tile v"><img src={m[0]} alt={m[1]} /></span>;
  return <span className="s-tile" aria-hidden="true">{GLYPH[p.id] ? <Ic n={GLYPH[p.id]} s={15} /> : String(p.name || '?')[0]}</span>;
}

function ProviderCard({ p, hidden }: { p: ProviderItem; hidden: boolean }): ReactElement {
  const fields = (form: HTMLFormElement): ProviderFields => {
    const fd = new FormData(form);
    return { baseUrl: String(fd.get('baseUrl') || ''), apiKey: String(fd.get('apiKey') || ''), model: String(fd.get('model') || '') };
  };
  // Model: a real dropdown of the models the provider listed (the saved one always included); pick one and it is saved at once. "Custom id…" opens a free field.
  const t = p.test || {};
  const ping = t.ping || {};
  const cli = isCliLoginKind(p.kind); // login provider: no base URL and no key, Connect instead of Save & test
  const vendor = loginVendorOf(p.id);
  const login = p.login || {};
  const models = [...new Set([p.model, ...(p.models || [])].filter((m): m is string => Boolean(m)))];
  const [custom, setCustom] = useState(false);
  const keyField = p.kind !== 'ollama' && !cli;
  return (
    <form
      id={'pv-' + p.id}
      data-testid={'model-card-' + p.id}
      className="s-px"
      hidden={hidden}
      aria-label={tr('ws.asst.settings', { name: p.name })}
      onSubmit={(e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        (cli ? p.onConnect : p.onTest)(fields(e.currentTarget));
      }}
    >
      <div className="s-mu s-pnote">{p.note}</div>
      {cli ? null : (
        <label className="s-pf">
          {tr('modelsetuptab.base_url')}
          <input className="s-in w" name="baseUrl" defaultValue={p.baseUrl} placeholder={tr('modelsetuptab.https_host_v1')} />
        </label>
      )}
      {keyField ? (
        <label className="s-pf">
          {tr('modelsetuptab.api_key_2')}
          <input
            className="s-in w"
            name="apiKey"
            type="password"
            autoComplete="off"
            aria-label={tr('modelsetuptab.api_key', { name: p.name })}
            placeholder={p.keySet ? tr('modelsetuptab.saved_blank_keeps_it', { keyHint: p.keyHint }) : p.needsKey ? tr('modelsetuptab.required') : tr('modelsetuptab.optional')}
          />
        </label>
      ) : null}
      {keyField && p.storedIn ? (
        <div data-testid={'model-key-storage-' + p.id} className="s-ind">
          {tr(p.storedIn === 'hosted' ? 'models.key_stored_hosted' : p.storedIn === 'server' ? 'models.key_stored_server' : p.keyStore === 'session' ? 'models.key_stored_session' : 'models.key_stored_browser')}
        </div>
      ) : null}
      {keyField && p.storedIn === 'browser' ? ( // QA-07: static build only; remember (localStorage) is the default, session only uses sessionStorage
        <div className="s-pf" title={tr('models.key_keep_tip')}>
          <span id={'pv-keep-' + p.id}>{tr('models.key_keep')}</span>
          <div className="s-two">
            <select className="s-sl" value={p.keyStore === 'session' ? 'session' : 'remember'} data-testid={'model-keystore-' + p.id} aria-labelledby={'pv-keep-' + p.id} onChange={(e) => p.onSave({ keyStore: e.target.value })}>
              <option value="remember">{tr('models.key_remember')}</option>
              <option value="session">{tr('models.key_session')}</option>
            </select>
            {p.keySet && p.onForget ? <button type="button" className="s-bt gh sm" onClick={p.onForget} data-testid={'model-forget-' + p.id} title={tr('models.key_forget_tip')}>{tr('models.key_forget')}</button> : null}
          </div>
        </div>
      ) : null}
      <div className="s-pf">
        <span id={'pv-model-' + p.id}>{tr('modelsetuptab.model')}</span>
        <div className="s-two">
          <select
            className="s-sl"
            name={custom ? undefined : 'model'}
            value={custom ? CUSTOM : p.model || ''}
            data-testid={'model-pick-' + p.id}
            aria-labelledby={'pv-model-' + p.id}
            onChange={(e) => {
              const m = e.target.value;
              if (m === CUSTOM) {
                setCustom(true);
                return;
              }
              setCustom(false);
              if (m && m !== p.model) p.onSave({ model: m });
            }}
          >
            {!p.model && !custom ? <option value="">{tr('modelsetuptab.model_id')}</option> : null}
            {models.map((m) => <option key={m} value={m}>{modelLabel(m)}</option>)}
            <option value={CUSTOM}>{tr('modelsetuptab.custom_model')}</option>
          </select>
          {custom ? (
            <input
              className="s-in w mono"
              name="model"
              autoFocus
              defaultValue={p.model}
              placeholder={tr('modelsetuptab.model_id')}
              aria-label={tr('modelsetuptab.model_id')}
              data-testid={'model-custom-' + p.id}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  e.currentTarget.blur();
                }
              }} // Enter saves the id; it must not submit the form (Save & test)
              onBlur={(e) => {
                const m = e.target.value.trim();
                if (m && m !== p.model) p.onSave({ model: m });
              }}
            />
          ) : null}
        </div>
      </div>
      {p.saved && p.saved.model === p.model ? (
        <div role="status" data-testid={'model-saved-' + p.id} className="s-ind ok">
          {tr('modelsetuptab.model_saved', { time: new Date(p.saved.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) })}
          {(p.models || []).length && p.model && !(p.models || []).includes(p.model) ? ' · ' + tr('modelsetuptab.model_unlisted') : ''}
        </div>
      ) : null}
      {models.length > 1 ? <div className="s-ind">{tr('modelsetuptab.models_available', { count: models.length })}</div> : null}
      {t.busy ? (
        <div role="status" className="s-ind">{tr(cli ? 'modelsetuptab.login_wait' : 'modelsetuptab.testing')}</div>
      ) : t.ok === true ? (
        <div className="s-ind ok">
          {[tr('modelsetuptab.connected_models_listed', { count: t.count }), t.account, t.at ? new Date(t.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''].filter(Boolean).join(' · ')}
        </div>
      ) : t.ok === false ? (
        <Banner tone="bad" icon="x"><span>{t.detail}</span></Banner>
      ) : null}
      {ping.busy ? (
        <div role="status" className="s-ind">{tr('modelsetuptab.testing')}</div>
      ) : 'ok' in ping ? (
        <div role={ping.ok ? 'status' : 'alert'} data-testid={'model-ping-msg-' + p.id} data-ok={ping.ok ? '1' : '0'} className={'s-ind ' + (ping.ok ? 'ok' : 'bad')}>
          {ping.ok ? tr('modelsetuptab.chat_ok', { model: modelLabel(p.model), s: ping.s, text: ping.text }) : ping.detail}
        </div>
      ) : null}
      {vendor && p.onLogin ? <LoginActions p={p} vendor={vendor} login={login} /> : null}
      <div className="s-acts">
        <button type="submit" className="s-bt pri" disabled={t.busy} data-testid={'model-connect-' + p.id}>{tr(cli ? 'modelsetuptab.connect' : 'modelsetuptab.save_test')}</button>
        <button type="button" className="s-bt gh" data-testid={'model-save-' + p.id} onClick={(e) => { if (e.currentTarget.form) p.onSave(fields(e.currentTarget.form)); }}>{tr('modelsetuptab.save')}</button>
        {p.ready && p.onPing ? <button type="button" className="s-bt" disabled={ping.busy} onClick={p.onPing} data-testid={'model-ping-' + p.id} title={tr('modelsetuptab.test_chat_tip')}>{tr('modelsetuptab.test_chat')}</button> : null}
        {p.ready && !p.active && p.onUse ? <button type="button" className="s-bt pri" onClick={p.onUse} data-testid={'model-use-' + p.id} title={tr('modelsetuptab.use_for_chat_tip')}>{tr('modelsetuptab.use_for_chat')}</button> : null}
        <span className="s-sp" />
        {p.keySet || p.connected ? <button type="button" className="s-bt gh bad" data-testid={'model-disconnect-' + p.id} onClick={p.onDisconnect}>{tr('modelsetuptab.disconnect')}</button> : null}
      </div>
    </form>
  );
}

function LoginActions({ p, vendor, login }: { p: ProviderItem; vendor: LoginVendor; login: ProviderLoginState }): ReactElement {
  const email = login.email || p.email || '';
  const busy = !!login.busy || login.phase === 'starting' || login.phase === 'waiting';
  const signed = !!(email && (p.connected || login.phase === 'signedIn' || (isCliLoginKind(p.kind) && p.ready)));
  return (
    <div className="s-acts" data-testid={'model-login-row-' + p.id}>
      {busy ? <div role="status" className="s-ind">{tr('ws.set.login_waiting')}</div> : null}
      {login.error ? <div role="alert" className="s-ind bad">{login.error}</div> : null}
      {!busy && email ? <div role="status" className="s-ind ok">{tr('ws.set.login_signed_in', { email })}</div> : null}
      {!signed ? (
        <button type="button" className="s-bt pri" disabled={busy} data-testid={'model-login-' + p.id} aria-label={tr('ws.set.login_aria_connect', { name: p.name })} onClick={() => p.onLogin && p.onLogin(vendor)}>{tr('ws.set.login_connect')}</button>
      ) : (
        <>
          <button type="button" className="s-bt gh" disabled={busy} data-testid={'model-login-' + p.id} aria-label={tr('ws.set.login_aria_again', { name: p.name })} onClick={() => p.onLogin && p.onLogin(vendor)}>{tr('ws.set.login_again')}</button>
          <button type="button" className="s-bt gh bad" disabled={busy} data-testid={'model-logout-' + p.id} aria-label={tr('ws.set.login_aria_disconnect', { name: p.name })} onClick={() => p.onLogout && p.onLogout(vendor)}>{tr('ws.set.login_disconnect')}</button>
        </>
      )}
    </div>
  );
}

// One provider row. The pill is the role=img status the header readout and models-health tests read (data-on).
function ProviderRow({ p, open, onToggle }: { p: ProviderItem; open: boolean; onToggle: () => void }): ReactElement {
  const st = statusOf(p);
  const label = p.name + ' — ' + tr(p.ready ? 'modelsetuptab.connected' : 'modelsetuptab.not_connected');
  const act = open ? 'ws.set.close' : st === 'connected' || st === 'not_tested' ? 'ws.set.manage' : 'ws.set.connect';
  const line = tr('ws.set.pv_' + p.id);
  const vendor = loginVendorOf(p.id);
  const login = p.login || {};
  const email = login.email || p.email || '';
  const busy = !!login.busy || login.phase === 'starting' || login.phase === 'waiting';
  const signed = !!(email && (p.connected || p.ready || login.phase === 'signedIn'));
  return (
    <div className={'s-r s-pvr' + (open ? ' open' : '')}>
      <Mark p={p} />
      <div className="s-rt">
        <b>{p.name}{p.active ? <> <Pill tone="ok">{tr('modelsetuptab.chat_default')}</Pill></> : null}</b>
        {line !== 'ws.set.pv_' + p.id ? <span>{line}</span> : null}
        {email ? <span>{email}</span> : null}
      </div>
      <div className="s-rc">
        <span role="img" aria-label={label} title={label} data-on={p.ready ? '1' : '0'} className={'s-pl ' + toneOf[st]}>{tr('modelsetuptab.' + st)}</span>
        {!open && vendor && p.onLogin && !signed ? (
          <button type="button" className="s-bt sm pri" disabled={busy} data-testid={'model-login-' + p.id} aria-label={tr('ws.set.login_aria_connect', { name: p.name })} onClick={() => p.onLogin && p.onLogin(vendor)}>{tr('ws.set.login_connect')}</button>
        ) : null}
        {!open && vendor && p.onLogout && signed ? (
          <button type="button" className="s-bt sm gh" disabled={busy} data-testid={'model-logout-' + p.id} aria-label={tr('ws.set.login_aria_disconnect', { name: p.name })} onClick={() => p.onLogout && p.onLogout(vendor)}>{tr('ws.set.login_disconnect')}</button>
        ) : null}
        <button type="button" className={'s-bt sm' + (act === 'ws.set.connect' ? ' pri' : '')} aria-expanded={open ? 'true' : 'false'} aria-controls={'pv-' + p.id} aria-label={tr(act) + ' ' + p.name} data-testid={'model-row-' + p.id} onClick={onToggle}>
          {tr(act)}{act === 'ws.set.connect' ? null : <Ic n={open ? 'up' : 'chev'} s={12} />}
        </button>
      </div>
    </div>
  );
}

// Local hosts (CHS-228): servers on the network the local model-setup server may call. Local server only.
export function HostsPanel({ hosts, error, save }: { hosts: readonly string[]; error: string; save: (hosts: string[]) => Promise<void> }): ReactElement {
  const [draft, setDraft] = useState('');
  const add = (e: FormEvent<HTMLFormElement>): void => {
    e.preventDefault();
    const h = draft.trim();
    if (h) save([...hosts, h]).then(() => setDraft(''));
  };
  return (
    <form className="s-hosts" data-testid="aic-hosts" data-srow="ac_hosts" onSubmit={add} aria-label={tr('ws.aic.hosts')}>
      <div className="s-pg">{tr('ws.aic.hosts')}</div>
      <div className="s-mu">{tr('ws.aic.hosts_intro')}</div>
      {hosts.length ? (
        hosts.map((h) => (
          <div key={h} className="s-host" data-testid={'aic-host-' + h}>
            <code className="s-mono">{h}</code>
            <button type="button" className="s-bt gh sm" aria-label={tr('ws.aic.host_remove', { host: h })} onClick={() => save(hosts.filter((x) => x !== h))}>×</button>
          </div>
        ))
      ) : (
        <div className="s-mu">{tr('ws.aic.hosts_none')}</div>
      )}
      <div className="s-two">
        <input className="s-in w" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={tr('ws.aic.host_ph')} aria-label={tr('ws.aic.host_ph')} data-testid="aic-host-input" />
        <button type="submit" className="s-bt sm" data-testid="aic-host-add">{tr('ws.aic.host_add')}</button>
      </div>
      {error ? <div role="alert" className="s-ind bad" data-testid="aic-hosts-err">{error}</div> : null}
    </form>
  );
}

export function AccountsPage({ ms, aic, local, go }: AccountsPageProps): ReactElement {
  const shown = ms.providers.filter((p) => isCliLoginKind(p.kind) || p.connected || p.keySet || p.active);
  const [pick, setPick] = useState<string | null | undefined>(undefined); // undefined = the default row open, null = every row closed
  const def = shown.find((p) => p.active) || shown.find((p) => !isCliLoginKind(p.kind)) || shown[0] || ms.providers[0];
  const openId = pick === undefined ? def && def.id : pick;
  const groups = groupProviders(ms.providers);
  return (
    <div data-testid="aic-accounts">
      <Banner testid="settings-paid">
        <span data-srow="ac_paid"><b>{tr('ws.set.paid_b')}</b> {tr('ws.set.paid')}</span>
        <span className="s-sp" />
        <button type="button" className="s-bt sm" data-testid="settings-paid-billing" onClick={() => go('billing')}>{tr('ws.set.open_billing')}</button>
      </Banner>
      <div data-testid="models-health" data-srow="ac_providers">
        {groups.map((g) => (
          <React.Fragment key={g.id}>
            <h2 className="s-pg s-pgh" data-testid={'settings-pv-group-' + g.id}>{tr('ws.set.pvg_' + g.id)}</h2>
            <section className="s-card s-pvc" aria-label={tr('ws.set.pvg_' + g.id)} data-srow={g.id === 'login' ? 'ac_login' : undefined}>
              {g.list.map((p) => (
                <React.Fragment key={p.id}>
                  <ProviderRow p={p} open={openId === p.id} onToggle={() => setPick(openId === p.id ? null : p.id)} />
                  <ProviderCard key={p.id + ':' + p.rev} p={p} hidden={openId !== p.id} />
                </React.Fragment>
              ))}
            </section>
            {g.id === 'local' && local ? <HostsPanel hosts={aic.cfg?.localHosts || []} error={aic.err} save={hosts => aic.save({ localHosts: hosts })} /> : null}
          </React.Fragment>
        ))}
      </div>
      <SignInAccounts ms={ms} local={local} />
    </div>
  );
}
