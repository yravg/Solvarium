// Sign-in accounts (Orca Phase A): /api/model-setup/accounts/*; secrets write-only; no fake usage.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { tr } from '../../i18n/index.js';
import { Card, Toggle } from './parts.tsx';
import type { LoginVendor } from './model.ts';
import { bestEffort } from '../../util/safe.ts';

interface ManagedAccountRow {
  id: string;
  label?: string;
  email?: string;
  org?: string;
  addedAt?: string;
  active?: boolean;
  host?: string;
  provider?: string;
  type?: string;
}

interface AccountRecord {
  id: string;
  status?: string;
  command?: string;
  email?: string;
  empty?: string;
  rows?: ManagedAccountRow[];
  usagePolling?: boolean;
  switchSessions?: string;
  geminiCliOAuthEnabled?: boolean;
  oauthCredsPresent?: boolean;
  instruction?: string;
  installed?: boolean;
  workspaceId?: string;
  keySet?: boolean;
  keyHint?: string;
  cookieSet?: boolean;
  consoleUrl?: string;
  endpoint?: string;
  groupId?: string;
  usageModels?: string;
  docsUrl?: string;
  dashboardUrl?: string;
  getKeyUrl?: string;
  site?: string;
}

interface ManagedApiResponse {
  phase: string;
  error?: string;
  revision?: number;
}

interface ProviderLoginEntry {
  id: string;
  onLogin?: (vendor: LoginVendor) => void;
}

export interface SignInAccountsMs {
  providers?: ProviderLoginEntry[];
}

export interface SignInAccountsProps {
  ms: SignInAccountsMs;
  local?: boolean;
}

interface AccountSectionProps {
  a: AccountRecord;
  ms: SignInAccountsMs;
  refresh: (id: string) => Promise<void>;
  put: (id: string, body: Record<string, unknown>) => Promise<void>;
  saveAgy: () => Promise<void>;
  busy: string;
}

const SETTLED = new Set(['signedIn', 'failed', 'cancelled']);
const api = async <T = Record<string, unknown>>(path: string, init?: RequestInit): Promise<T> => {
  const r = await fetch(path, { ...init, headers: { 'Content-Type': 'application/json', ...(init && init.headers) } });
  const j = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status);
  return j;
};
const managedApi = (action: string, body?: Record<string, unknown>): Promise<ManagedApiResponse> =>
  api<ManagedApiResponse>('/api/model-setup/accounts/managed/' + action, { method: 'POST', body: JSON.stringify(body || {}) });

function formatAdded(iso: string | undefined): string {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  } catch {
    return String(iso).slice(0, 10);
  }
}

function RemoveDialog({ testid, onConfirm, onClose }: { testid: string; onConfirm: () => void; onClose: () => void }): ReactElement {
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    if (first.current) first.current.focus();
    const esc = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', esc, true);
    return () => {
      window.removeEventListener('keydown', esc, true);
      if (prev && typeof prev.focus === 'function') prev.focus();
    };
  }, [onClose]);
  return createPortal(
    <div className="ws-modal-scrim" data-testid={testid + '-scrim'} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="ws-modal" role="dialog" aria-modal="true" aria-labelledby={testid + '-t'} aria-describedby={testid + '-b'} data-testid={testid}>
        <h3 id={testid + '-t'}>{tr('ws.acct.remove_title')}</h3>
        <p id={testid + '-b'}>{tr('ws.acct.remove_body')}</p>
        <div className="acts">
          <button type="button" ref={first} className="s-bt sm" data-testid={testid + '-cancel'} onClick={onClose}>{tr('ws.acct.cancel')}</button>
          <button type="button" className="s-bt sm bad" data-testid={testid + '-ok'} onClick={onConfirm}>{tr('ws.acct.remove')}</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function useManaged(vendor: string, refresh: (id: string) => Promise<void>) {
  const [st, setSt] = useState({ phase: '', error: '', busy: false });
  const [removeId, setRemoveId] = useState<string | null>(null);
  const run = async (action: string, body: Record<string, unknown>): Promise<ManagedApiResponse> => {
    setSt((s) => ({ ...s, busy: true, error: '', phase: action === 'start' ? 'starting' : s.phase }));
    try {
      let r = await managedApi(action, body);
      if (action === 'start') {
        let n = 0;
        while (!SETTLED.has(r.phase) && n++ < 60) {
          setSt({ phase: r.phase, error: r.error || '', busy: true });
          r = await managedApi('status', { afterRevision: r.revision || 0, vendor });
        }
        setSt({ phase: r.phase, error: r.error || '', busy: false });
        if (r.phase === 'signedIn') await refresh(vendor);
        return r;
      }
      setSt({ phase: '', error: '', busy: false });
      await refresh(vendor);
      return r;
    } catch (e: unknown) {
      setSt({ phase: 'failed', error: e instanceof Error ? e.message : String(e), busy: false });
      throw e;
    }
  };
  return {
    ...st,
    removeId,
    setRemoveId,
    add: () => run('start', { vendor }),
    again: (accountId: string) => run('start', { vendor, accountId }),
    select: (accountId: string) => run('select', { vendor, accountId }),
    remove: (accountId: string) => run('remove', { vendor, accountId }),
    cancel: () => managedApi('cancel', {}).then(() => setSt({ phase: 'cancelled', error: '', busy: false })),
  };
}

// Clean scheduling-relevant CLI sign-in rows only (AHR32: coding-only vendors removed).
const ACCOUNT_IDS = ['claude', 'codex', 'gemini-cli'];

function useAccounts(local: boolean) {
  const [st, setSt] = useState<{ byId: Record<string, AccountRecord>; err: string; busy: string }>({ byId: {}, err: '', busy: '' });
  const load = useCallback(() => {
    if (!local) return;
    api<{ accounts?: AccountRecord[] }>('/api/model-setup/accounts').then(
      (j) => setSt((s) => ({ ...s, byId: Object.fromEntries((j.accounts || []).map((a) => [a.id, a])), err: '' })),
      (e: unknown) => setSt((s) => ({ ...s, err: e instanceof Error ? e.message : String(e) })),
    );
  }, [local]);
  useEffect(load, [load]);
  const refresh = (id: string): Promise<void> => {
    setSt((s) => ({ ...s, busy: id }));
    return api<AccountRecord>('/api/model-setup/accounts/' + id + '/refresh', { method: 'POST', body: '{}' }).then(
      (a) => setSt((s) => ({ ...s, byId: { ...s.byId, [id]: a }, busy: '', err: '' })),
      (e: unknown) => setSt((s) => ({ ...s, busy: '', err: e instanceof Error ? e.message : String(e) })),
    );
  };
  const put = (id: string, body: Record<string, unknown>): Promise<void> => {
    setSt((s) => ({ ...s, busy: id }));
    return api<AccountRecord>('/api/model-setup/accounts/' + id, { method: 'PUT', body: JSON.stringify(body) }).then(
      (a) => setSt((s) => ({ ...s, byId: { ...s.byId, [id]: a }, busy: '', err: '' })),
      (e: unknown) => setSt((s) => ({ ...s, busy: '', err: e instanceof Error ? e.message : String(e) })),
    );
  };
  const saveAgy = (): Promise<void> => {
    setSt((s) => ({ ...s, busy: 'antigravity' }));
    return api<Partial<AccountRecord>>('/api/model-setup/accounts/antigravity/save', { method: 'POST', body: '{}' }).then(
      (a) => setSt((s) => ({ ...s, byId: { ...s.byId, antigravity: { ...(s.byId.antigravity || { id: 'antigravity' }), ...a } }, busy: '', err: '' })),
      (e: unknown) => setSt((s) => ({ ...s, busy: '', err: e instanceof Error ? e.message : String(e) })),
    );
  };
  return { ...st, load, refresh, put, saveAgy };
}

function CopyCmd({ id, command }: { id: string; command: string }): ReactElement {
  const [copied, setCopied] = useState(false);
  return (
    <div className="s-two">
      <code className="s-mono s-in w" data-testid={'acct-' + id + '-cmd'}>{command}</code>
      <button
        type="button"
        className="s-bt sm"
        data-testid={'acct-' + id + '-copy'}
        aria-label={tr('ws.acct.copy')}
        onClick={() => {
          navigator.clipboard.writeText(command).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          });
        }}
      >
        {copied ? tr('ws.acct.copied') : tr('ws.acct.copy')}
      </button>
    </div>
  );
}

function Sec({
  id,
  title,
  desc,
  srow,
  children,
  status,
  err,
}: {
  id: string;
  title: ReactNode;
  desc?: ReactNode;
  srow?: string;
  children?: ReactNode;
  status?: string;
  err?: string;
}): ReactElement {
  return (
    <Card title={title} desc={desc} testid={'acct-' + id} cls="s-acct-sec">
      <div data-srow={srow || 'ac_' + id.replace(/-/g, '_')}>
        {status ? <div className="s-ind" role="status" data-testid={'acct-' + id + '-status'}>{status}</div> : null}
        {err ? <div role="alert" className="s-ind bad" data-testid={'acct-' + id + '-err'}>{err}</div> : null}
        {children}
      </div>
    </Card>
  );
}

function OpenCodeSec({ a, refresh, busy }: AccountSectionProps): ReactElement {
  return (
    <Sec id="opencode" title={tr('ws.acct.opencode')} desc={tr('ws.acct.opencode_d')} status={a.status}>
      <CopyCmd id="opencode" command={a.command || 'opencode auth login'} />
      <div className="s-acts">
        <button type="button" className="s-bt sm" data-testid="acct-opencode-refresh" disabled={busy === 'opencode'} onClick={() => refresh('opencode')}>{tr('ws.acct.refresh')}</button>
      </div>
      <ul className="s-fb" data-testid="acct-opencode-rows">
        {(a.rows || []).map((r) => (
          <li key={r.id}>
            <b>{r.label || r.provider}</b>
            {r.type ? <span className="s-mu"> · {r.type}</span> : null}
            {r.active ? <span className="s-pl ok">{tr('ws.acct.active')}</span> : null}
          </li>
        ))}
      </ul>
    </Sec>
  );
}

function DevinSec({ a, refresh, busy }: AccountSectionProps): ReactElement {
  return (
    <Sec id="devin" title={tr('ws.acct.devin')} desc={tr('ws.acct.devin_d')} status={a.status}>
      <CopyCmd id="devin" command={a.command || 'devin auth login --force-manual-token-flow'} />
      <div className="s-acts">
        <button type="button" className="s-bt sm" data-testid="acct-devin-refresh" disabled={busy === 'devin'} onClick={() => refresh('devin')}>{tr('ws.acct.refresh')}</button>
      </div>
    </Sec>
  );
}

function ManagedRows({
  vendor,
  a,
  refresh,
  ms,
}: {
  vendor: LoginVendor;
  a: AccountRecord;
  refresh: (id: string) => Promise<void>;
  ms: SignInAccountsMs;
}): ReactElement {
  const m = useManaged(vendor, refresh);
  const rows: ManagedAccountRow[] = a.rows || [{ id: 'system', label: tr('ws.acct.system_default'), email: a.email, active: true, host: 'host' }];
  const waiting = m.busy && (m.phase === 'starting' || m.phase === 'waiting');
  const tid = (kind: string, id?: string): string => 'acct-' + vendor + '-' + kind + (id != null ? '-' + id : '');
  const loginProvider = (ms.providers || []).find((p) => p.id === (vendor === 'claude' ? 'claude-login' : 'codex-login'));
  return (
    <>
      <div className="s-acts">
        <b className="s-mu">{tr('ws.acct.accounts_card')}</b>
        <button type="button" className="s-bt sm" data-testid={tid('add')} disabled={m.busy} onClick={() => m.add().catch(bestEffort('the error shows in the row alert'))}>{tr('ws.acct.add')}</button>
        {waiting ? <button type="button" className="s-bt sm gh" data-testid={tid('cancel')} onClick={() => m.cancel()}>{tr('ws.acct.cancel')}</button> : null}
      </div>
      {waiting ? <div className="s-ind" role="status" data-testid={tid('waiting')}>{tr('ws.acct.waiting')}</div> : null}
      {m.error ? <div role="alert" className="s-ind bad" data-testid={tid('err')}>{m.error}</div> : null}
      {rows.map((r) => {
        const isSys = r.id === 'system';
        const meta = [r.org, formatAdded(r.addedAt)].filter(Boolean).join(' · ');
        return (
          <div key={r.id} className={'s-r' + (r.active ? ' on' : '')} data-testid={tid('row', r.id)}>
            <div className="s-rt">
              <b>{isSys ? (a.email || r.email ? tr('ws.acct.system_default') + ': ' + (a.email || r.email) : tr('ws.acct.system_default')) : r.email || r.label}</b>
              <span>{isSys ? (vendor === 'claude' ? tr('ws.acct.claude_current') : a.empty || '—') : meta}</span>
            </div>
            <div className="s-rc">
              {r.host ? <span className="s-pl">{tr('ws.acct.host')}</span> : null}
              {r.active ? (
                <span className="s-pl ok">{tr('ws.acct.active')}</span>
              ) : (
                <button type="button" className="s-bt sm" data-testid={tid('select', r.id)} disabled={m.busy} onClick={() => m.select(r.id).catch(bestEffort('the error shows in the row alert'))}>{tr('ws.acct.select')}</button>
              )}
              {!isSys ? (
                <>
                  <button type="button" className="s-bt sm" data-testid={tid('again', r.id)} disabled={m.busy} onClick={() => m.again(r.id).catch(bestEffort('the error shows in the row alert'))}>{tr('ws.set.login_again')}</button>
                  <button type="button" className="s-bt sm gh bad" data-testid={tid('remove', r.id)} disabled={m.busy} onClick={() => m.setRemoveId(r.id)}>{tr('ws.acct.remove')}</button>
                </>
              ) : (
                <>
                  {loginProvider && loginProvider.onLogin ? (
                    <button type="button" className="s-bt sm" data-testid={tid('again')} onClick={() => loginProvider.onLogin!(vendor)}>{tr('ws.set.login_again')}</button>
                  ) : null}
                </>
              )}
            </div>
          </div>
        );
      })}
      {m.removeId ? (
        <RemoveDialog
          testid={tid('remove-dlg')}
          onClose={() => m.setRemoveId(null)}
          onConfirm={() => {
            const id = m.removeId!;
            m.setRemoveId(null);
            m.remove(id).catch(bestEffort('the error shows in the row alert'));
          }}
        />
      ) : null}
    </>
  );
}

function ClaudeSec({ a, put, busy, ms, refresh }: AccountSectionProps): ReactElement {
  return (
    <Sec id="claude" title={tr('ws.acct.claude')} desc={tr('ws.acct.claude_d')} status={a.status}>
      <ManagedRows vendor="claude" a={a} refresh={refresh} ms={ms} />
      <div className="s-r" data-srow="ac_claude_poll">
        <div className="s-rt"><b>{tr('ws.acct.claude_poll')}</b><span>{tr('ws.acct.claude_poll_d')}</span></div>
        <div className="s-rc">
          <Toggle on={!!a.usagePolling} label={tr('ws.acct.claude_poll')} testid="acct-claude-poll" onChange={(on) => put('claude', { usagePolling: on })} />
        </div>
      </div>
      <div className="s-pf" data-srow="ac_claude_switch">
        <span id="acct-claude-switch-l">{tr('ws.acct.claude_switch')}</span>
        <select className="s-sl" aria-labelledby="acct-claude-switch-l" data-testid="acct-claude-switch" disabled={busy === 'claude'} value={a.switchSessions || 'ask'} onChange={(e) => put('claude', { switchSessions: e.target.value })}>
          <option value="ask">{tr('ws.acct.switch_ask')}</option>
          <option value="restart">{tr('ws.acct.switch_restart')}</option>
          <option value="keep">{tr('ws.acct.switch_keep')}</option>
        </select>
        <div className="s-mu">{tr('ws.acct.claude_switch_d')}</div>
      </div>
    </Sec>
  );
}

function CodexSec({ a, ms, refresh }: AccountSectionProps): ReactElement {
  return (
    <Sec id="codex" title={tr('ws.acct.codex')} desc={tr('ws.acct.codex_d')} status={a.status || a.empty}>
      <ManagedRows vendor="codex" a={a} refresh={refresh} ms={ms} />
      {!(a.rows || []).some((r) => r.id !== 'system') && a.empty ? <div className="s-mu" data-testid="acct-codex-empty">{a.empty}</div> : null}
      <div className="s-mu" data-testid="acct-codex-store">{tr('ws.acct.codex_store')}</div>
    </Sec>
  );
}

function GeminiSec({ a, put }: AccountSectionProps): ReactElement {
  return (
    <Sec id="gemini-cli" title={tr('ws.acct.gemini')} desc={tr('ws.acct.gemini_d')} status={a.status}>
      <div className="s-r" data-srow="ac_gemini_cli">
        <div className="s-rt"><b>{tr('ws.acct.gemini_switch')}</b><span>{tr('ws.acct.gemini_switch_d')}</span></div>
        <div className="s-rc">
          <Toggle on={!!a.geminiCliOAuthEnabled} label={tr('ws.acct.gemini_switch')} testid="acct-gemini-cli-key" onChange={(on) => put('gemini-cli', { geminiCliOAuthEnabled: on })} />
        </div>
      </div>
      <div className="s-mu" data-testid="acct-gemini-cli-oauth">{a.oauthCredsPresent ? tr('ws.acct.gemini_file_yes') : tr('ws.acct.gemini_file_no')}</div>
    </Sec>
  );
}

function AntigravitySec({ a, refresh, saveAgy, busy }: AccountSectionProps): ReactElement {
  return (
    <Sec id="antigravity" title={tr('ws.acct.agy')} desc={tr('ws.acct.agy_d')} status={a.status}>
      <div className="s-mu">{a.instruction || tr('ws.acct.agy_instruction')}</div>
      <div className="s-acts">
        <button type="button" className="s-bt sm" data-testid="acct-antigravity-refresh" disabled={busy === 'antigravity'} onClick={() => refresh('antigravity')}>{tr('ws.acct.refresh')}</button>
        <button type="button" className="s-bt sm pri" data-testid="acct-antigravity-save" disabled={busy === 'antigravity' || !a.installed} onClick={saveAgy}>{tr('ws.acct.agy_save')}</button>
        <a className="s-lk" href="https://antigravity.google/docs/cli/install/" target="_blank" rel="noopener noreferrer" data-testid="acct-antigravity-docs">{tr('ws.acct.agy_docs')}</a>
      </div>
    </Sec>
  );
}

function OpenCodeGoSec({ a, put, busy }: AccountSectionProps): ReactElement {
  const [key, setKey] = useState('');
  const [cookie, setCookie] = useState('');
  const [ws, setWs] = useState(a.workspaceId || '');
  useEffect(() => {
    setWs(a.workspaceId || '');
  }, [a.workspaceId]);
  return (
    <Sec id="opencode-go" title={tr('ws.acct.ocgo')} desc={tr('ws.acct.ocgo_d')} status={a.status}>
      <label className="s-pf">
        {tr('ws.acct.ocgo_key')}
        <input className="s-in w" type="password" autoComplete="off" data-testid="acct-opencode-go-key" value={key} onChange={(e) => setKey(e.target.value)} placeholder={a.keySet ? tr('ws.acct.blank_keeps', { hint: a.keyHint }) : tr('ws.acct.ocgo_key_ph')} />
      </label>
      <div className="s-mu">{tr('ws.acct.ocgo_key_help')}</div>
      <div className="s-acts">
        <button type="button" className="s-bt sm pri" data-testid="acct-opencode-go-save" disabled={busy === 'opencode-go' || !key.trim()} onClick={() => put('opencode-go', { apiKey: key }).then(() => setKey(''))}>{a.keySet ? tr('ws.acct.replace') : tr('ws.acct.save')}</button>
        {a.keySet ? <button type="button" className="s-bt sm gh" data-testid="acct-opencode-go-clear" onClick={() => put('opencode-go', { clear: ['apiKey'] })}>{tr('ws.acct.clear')}</button> : null}
      </div>
      <label className="s-pf">
        {tr('ws.acct.ocgo_cookie')}
        <input className="s-in w" type="password" autoComplete="off" data-testid="acct-opencode-go-cookie" value={cookie} onChange={(e) => setCookie(e.target.value)} placeholder={tr('ws.acct.ocgo_cookie_ph')} />
      </label>
      <div className="s-mu">{tr('ws.acct.ocgo_cookie_help')}</div>
      <div className="s-acts">
        <button type="button" className="s-bt sm" disabled={busy === 'opencode-go' || !cookie.trim()} onClick={() => put('opencode-go', { cookie }).then(() => setCookie(''))}>{tr('ws.acct.save')}</button>
        {a.cookieSet ? <button type="button" className="s-bt sm gh" onClick={() => put('opencode-go', { clear: ['cookie'] })}>{tr('ws.acct.clear')}</button> : null}
      </div>
      <label className="s-pf">
        {tr('ws.acct.ocgo_ws')}
        <input className="s-in w" data-testid="acct-opencode-go-ws" value={ws} onChange={(e) => setWs(e.target.value)} placeholder={tr('ws.acct.ocgo_ws_ph')} />
      </label>
      <div className="s-mu">{tr('ws.acct.ocgo_ws_help')}</div>
      <div className="s-acts">
        <button type="button" className="s-bt sm" disabled={busy === 'opencode-go'} onClick={() => put('opencode-go', { workspaceId: ws })}>{tr('ws.acct.save')}</button>
        {a.workspaceId ? <button type="button" className="s-bt sm gh" onClick={() => put('opencode-go', { clear: ['workspaceId'] })}>{tr('ws.acct.clear')}</button> : null}
      </div>
      <div className="s-ind">{tr('ws.acct.usage_na')}</div>
    </Sec>
  );
}

function MiniMaxSec({ a, put, busy }: AccountSectionProps): ReactElement {
  const [cookie, setCookie] = useState('');
  const [key, setKey] = useState('');
  const [groupId, setGroupId] = useState(a.groupId || '');
  const [models, setModels] = useState(a.usageModels || 'general');
  return (
    <Sec id="minimax" title={tr('ws.acct.minimax')} desc={tr('ws.acct.minimax_d')} status={a.status}>
      <div className="s-acts"><a className="s-lk" href={a.consoleUrl || 'https://platform.minimax.io'} target="_blank" rel="noopener noreferrer" data-testid="acct-minimax-console">{tr('ws.acct.open_console')}</a></div>
      <div className="s-pf">
        <span id="acct-mm-ep">{tr('ws.acct.minimax_endpoint')}</span>
        <select className="s-sl" aria-labelledby="acct-mm-ep" data-testid="acct-minimax-endpoint" value={a.endpoint || ''} onChange={(e) => put('minimax', { endpoint: e.target.value })}>
          <option value="https://platform.minimax.io">{tr('ws.acct.minimax_overseas')}</option>
          <option value="https://platform.minimaxi.com">{tr('ws.acct.minimax_china')}</option>
        </select>
        <div className="s-mu">{tr('ws.acct.minimax_endpoint_d')}</div>
      </div>
      <label className="s-pf">
        {tr('ws.acct.cookie')}
        <input className="s-in w" type="password" autoComplete="off" data-testid="acct-minimax-cookie" value={cookie} onChange={(e) => setCookie(e.target.value)} placeholder={a.cookieSet ? tr('ws.acct.saved') : tr('ws.acct.cookie_ph')} />
      </label>
      <div className="s-acts">
        <button type="button" className="s-bt sm" data-testid="acct-minimax-save" disabled={busy === 'minimax' || !cookie.trim()} onClick={() => put('minimax', { cookie }).then(() => setCookie(''))}>{tr('ws.acct.save')}</button>
      </div>
      <label className="s-pf">
        {tr('ws.acct.api_key')}
        <input className="s-in w" type="password" autoComplete="off" data-testid="acct-minimax-key" value={key} onChange={(e) => setKey(e.target.value)} placeholder={a.keySet ? tr('ws.acct.blank_keeps', { hint: a.keyHint }) : tr('ws.acct.api_key_ph')} />
      </label>
      <div className="s-acts">
        <button type="button" className="s-bt sm" disabled={busy === 'minimax' || !key.trim()} onClick={() => put('minimax', { apiKey: key }).then(() => setKey(''))}>{tr('ws.acct.save')}</button>
        {a.keySet ? <button type="button" className="s-bt sm gh" data-testid="acct-minimax-clear" onClick={() => put('minimax', { clear: ['apiKey'] })}>{tr('ws.acct.forget_key')}</button> : null}
      </div>
      <details className="s-mu">
        <summary>{tr('ws.acct.advanced')}</summary>
        <label className="s-pf">{tr('ws.acct.group_id')}<input className="s-in w" value={groupId} onChange={(e) => setGroupId(e.target.value)} onBlur={() => put('minimax', { groupId })} placeholder={tr('ws.acct.group_id_ph')} /></label>
        <label className="s-pf">{tr('ws.acct.usage_models')}<input className="s-in w" value={models} onChange={(e) => setModels(e.target.value)} onBlur={() => put('minimax', { usageModels: models })} placeholder="general" /></label>
      </details>
    </Sec>
  );
}

function GrokSec({ a, refresh, busy }: AccountSectionProps): ReactElement {
  return (
    <Sec id="grok" title={tr('ws.acct.grok')} desc={tr('ws.acct.grok_d')} status={a.status}>
      <div className="s-acts">
        <button type="button" className="s-bt sm" data-testid="acct-grok-refresh" disabled={busy === 'grok'} onClick={() => refresh('grok')}>{tr('ws.acct.refresh_usage')}</button>
        <a className="s-lk" href={a.docsUrl || 'https://docs.x.ai'} target="_blank" rel="noopener noreferrer" data-testid="acct-grok-docs">{tr('ws.acct.grok_docs')}</a>
      </div>
    </Sec>
  );
}

function CursorSec({ a, refresh, busy }: AccountSectionProps): ReactElement {
  return (
    <Sec id="cursor" title={tr('ws.acct.cursor')} desc={tr('ws.acct.cursor_d')} status={a.status}>
      <div className="s-acts">
        <button type="button" className="s-bt sm" data-testid="acct-cursor-refresh" disabled={busy === 'cursor'} onClick={() => refresh('cursor')}>{tr('ws.acct.refresh')}</button>
        <a className="s-lk" href={a.dashboardUrl || 'https://cursor.com/dashboard'} target="_blank" rel="noopener noreferrer" data-testid="acct-cursor-dash">{tr('ws.acct.cursor_dash')}</a>
      </div>
    </Sec>
  );
}

function GlmSec({ a, put, busy }: AccountSectionProps): ReactElement {
  const [key, setKey] = useState('');
  const note = "Sign in to use GLM as a coding agent. The quota API key above only monitors usage; ZCode owns its own sign-in and model selection. Choose browser sign-in for your plan site, or use ZCode's masked API-key setup. After signing in, start ZCode and use /model to choose a GLM model.";
  return (
    <Sec id="glm" title={tr('ws.acct.glm')} desc={tr('ws.acct.glm_d')} status={a.status}>
      <div className="s-acts"><a className="s-lk" href={a.getKeyUrl || 'https://z.ai'} target="_blank" rel="noopener noreferrer" data-testid="acct-glm-getkey">{tr('ws.acct.get_api_key')}</a></div>
      <div className="s-pf">
        <span id="acct-glm-site">{tr('ws.acct.glm_site')}</span>
        <select className="s-sl" aria-labelledby="acct-glm-site" data-testid="acct-glm-site" value={a.site || 'zai'} onChange={(e) => put('glm', { site: e.target.value })}>
          <option value="zai">Z.AI (z.ai)</option>
          <option value="bigmodel">BigModel</option>
        </select>
      </div>
      <label className="s-pf">
        {tr('ws.acct.api_key')}
        <input className="s-in w" type="password" autoComplete="off" data-testid="acct-glm-key" value={key} onChange={(e) => setKey(e.target.value)} placeholder={a.keySet ? tr('ws.acct.blank_keeps', { hint: a.keyHint }) : tr('ws.acct.glm_key_ph')} />
      </label>
      <div className="s-acts">
        <button type="button" className="s-bt sm pri" data-testid="acct-glm-save" disabled={busy === 'glm' || !key.trim()} onClick={() => put('glm', { apiKey: key }).then(() => setKey(''))}>{tr('ws.acct.save')}</button>
        {a.keySet ? <button type="button" className="s-bt sm gh" data-testid="acct-glm-clear" onClick={() => put('glm', { clear: ['apiKey'] })}>{tr('ws.acct.clear')}</button> : null}
      </div>
      <div className="s-r" data-srow="ac_glm_zcode"><div className="s-rt"><b>{tr('ws.acct.glm_zcode')}</b><span>{tr('ws.acct.glm_zcode_d')}</span></div></div>
      <div className="s-mu">{note}</div>
      <div className="s-acts">
        <a className="s-bt sm" href="https://z.ai" target="_blank" rel="noopener noreferrer" data-testid="acct-glm-zai">{tr('ws.acct.zai_signin')}</a>
        <a className="s-bt sm" href="https://bigmodel.cn" target="_blank" rel="noopener noreferrer" data-testid="acct-glm-bigmodel">{tr('ws.acct.bigmodel_signin')}</a>
        <button type="button" className="s-bt sm" data-testid="acct-glm-zcode-copy" onClick={() => navigator.clipboard.writeText(note)}>{tr('ws.acct.zcode_setup')}</button>
      </div>
    </Sec>
  );
}

const RENDER: Record<string, (props: AccountSectionProps) => ReactElement> = {
  opencode: OpenCodeSec,
  devin: DevinSec,
  claude: ClaudeSec,
  codex: CodexSec,
  'gemini-cli': GeminiSec,
  antigravity: AntigravitySec,
  'opencode-go': OpenCodeGoSec,
  minimax: MiniMaxSec,
  grok: GrokSec,
  cursor: CursorSec,
  glm: GlmSec,
};

export function SignInAccounts({ ms, local }: SignInAccountsProps): ReactElement {
  const acct = useAccounts(!!local);
  if (!local) {
    return (
      <div data-testid="acct-signin" className="s-ind">
        <h2 className="s-pg s-pgh">{tr('ws.acct.signin')}</h2>
        <div>{tr('ws.acct.local_only')}</div>
      </div>
    );
  }
  return (
    <div data-testid="acct-signin" data-srow="ac_signin">
      <h2 className="s-pg s-pgh">{tr('ws.acct.signin')}</h2>
      <div className="s-mu">{tr('ws.acct.signin_d')}</div>
      <div className="s-mu">{tr('ws.acct.linux_note')}</div>
      {acct.err ? <div role="alert" className="s-ind bad" data-testid="acct-err">{acct.err}</div> : null}
      {ACCOUNT_IDS.map((id) => {
        const Comp = RENDER[id];
        const a: AccountRecord = acct.byId[id] || { id };
        if (!Comp) return null;
        return <Comp key={id} a={a} ms={ms} refresh={acct.refresh} put={acct.put} saveAgy={acct.saveAgy} busy={acct.busy} />;
      })}
    </div>
  );
}
