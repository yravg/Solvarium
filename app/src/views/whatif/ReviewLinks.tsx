import { Select } from '../../design/ui';
import React, { useState } from 'react';
import { authConfig, pickOrg, savedOrg, readAccount } from '../../projects/account.js';
import './reviewLinks.css';

interface AuthProvidersConfig {
  mail?: boolean;
  google?: boolean;
}

interface ReviewLinkRecord {
  id: string;
  title: string;
  domain?: string;
  expires: string;
}

export interface ReviewLinkPage {
  title: string;
  items: unknown[];
}

export interface ReviewLinksProps {
  title: string;
  pages: ReviewLinkPage[];
}

const text = {
  remember: 'Remember domain on this browser',
  saved: 'Company domain saved on this browser.',
  unavailable: 'Work email verification is off on this server. Ask the administrator to configure sign-in email or verified Google sign-in.',
  google: 'Recipients must sign in with Google on this server before opening this link.',
  share: 'Share presentation',
  company: 'Verified work email',
  anyone: 'Anyone with the link',
  domain: 'Company domain',
  create: 'Create link',
  copy: 'Copy link',
  revoke: 'Revoke',
  confirm: 'Confirm revoke',
  cancel: 'Cancel',
  scope: 'Visible slides only. No notes, workbook or replay files. Links expire in 7 days.',
  warning: 'Anyone who receives this link can view and forward it.',
  desk: 'This private server is only reachable on its network.',
  offline: 'Open the hosted app and sign in to share.',
  required: 'Enter a company domain.',
  active: 'My active links',
  copied: 'Link copied',
  manual: 'Select and copy this address',
  waiting: 'Working…',
  failed: 'Could not manage links. Check your account or connection.',
};

const url = (id: string): string => location.origin + '/review.html#' + id;

async function request<T>(path: string, method = 'GET', data?: unknown): Promise<T> {
  const response = await fetch(path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: data ? JSON.stringify(data) : undefined,
    cache: 'no-store',
  });
  const body = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!response.ok || !body) throw new Error(body?.error || text.failed);
  return body;
}

export default function ReviewLinks({ title, pages }: ReviewLinksProps) {
  const [config, configure] = useState<AuthProvidersConfig>({});
  const [preference, setPreference] = useState<string>('');
  const [path, setPath] = useState<string>('');
  const [links, setLinks] = useState<ReviewLinkRecord[]>([]);
  const [domain, setDomain] = useState<string>('');
  const [open, setOpen] = useState<boolean>(false);
  const [company, setCompany] = useState<boolean>(true);
  const [busy, setBusy] = useState<boolean>(false);
  const [message, setMessage] = useState<string>('');
  const [pending, setPending] = useState<string>('');
  const [address, setAddress] = useState<string>('');

  const scope = company ? domain.trim().replace(/^@/, '').toLowerCase() : '';
  const valid =
    scope.length <= 253 &&
    scope.includes('.') &&
    scope.split('.').every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label));

  async function act(fn: () => Promise<void>): Promise<void> {
    setBusy(true);
    setMessage('');
    setAddress('');
    setPending('');
    try {
      await fn();
    } catch (e: unknown) {
      setMessage((e instanceof Error ? e.message : String(e)) || text.failed);
    } finally {
      setBusy(false);
    }
  }

  function remember(): void {
    void act(async () => {
      if (!valid) throw new Error(text.required);
      localStorage.setItem(preference, scope);
      setDomain(scope);
      setMessage(text.saved);
    });
  }

  function toggle(e: React.SyntheticEvent<HTMLDetailsElement>): void {
    const isOpen = Boolean(e.currentTarget.open);
    setOpen(isOpen);
    if (isOpen) {
      void act(async () => {
        setLinks([]);
        setPath('');
        setCompany(true);
        const { me } = (await readAccount()) as { me: { user: { id: string } } };
        const org = pickOrg(me, savedOrg(localStorage)) as { id: string } | null;
        if (!org) throw new Error(text.offline);
        const base = '/api/orgs/' + encodeURIComponent(org.id) + '/review-links';
        const [data, providers] = await Promise.all([
          request<{ links: ReviewLinkRecord[] }>(base),
          authConfig() as Promise<AuthProvidersConfig | null>,
        ]);
        configure(providers || {});
        const key = 'solv.shareDomain.v1:' + me.user.id + ':' + org.id;
        setPreference(key);
        setDomain(localStorage.getItem(key) || '');
        setLinks(data.links);
        setPath(base);
      });
    }
  }

  function create(): void {
    void act(async () => {
      if (company && !config.mail && !config.google) throw new Error(text.unavailable);
      if (company && !valid) throw new Error(text.required);
      const item = await request<ReviewLinkRecord>(path, 'POST', {
        title,
        domain: scope,
        pages: pages.map(({ title: t, items }) => ({ title: t, items })),
      });
      setLinks([{ ...item, title, domain: scope }, ...links]);
      setAddress(url(item.id));
    });
  }

  function copy(id: string): void {
    void act(async () => {
      const link = url(id);
      setAddress(link);
      try {
        await navigator.clipboard.writeText(link);
        setMessage(text.copied);
      } catch {
        setMessage(text.manual);
      }
    });
  }

  function revoke(id: string): void {
    void act(async () => {
      await request(path + '/' + id, 'DELETE');
      setLinks(links.filter((x) => x.id !== id));
    });
  }

  return (
    <details className="sd-links" onToggle={toggle}>
      <summary>{text.share}</summary>
      {open && path && (
        <>
          <p>{text.scope}</p>
          {/\.ts\.net$|^localhost$|^127\./.test(location.hostname) && <p className="sd-warning">{text.desk}</p>}
          <Select
            aria-label={text.share}
            value={company ? 'company' : 'anyone'}
            onChange={(e: React.ChangeEvent<HTMLSelectElement>) => {
              setCompany(e.target.value === 'company');
              setAddress('');
              setMessage('');
            }}
            disabled={busy}
          >
            <option value="company">{text.company}</option>
            <option value="anyone">{text.anyone}</option>
          </Select>
          {company ? (
            <label>
              {text.domain}
              <input
                value={domain}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
                  setDomain(e.target.value);
                  setAddress('');
                  setMessage('');
                }}
                disabled={busy}
                autoComplete="off"
              />
            </label>
          ) : (
            <p className="sd-warning">{text.warning}</p>
          )}
          {company && <button type="button" disabled={busy || !valid} onClick={remember}>{text.remember}</button>}
          {company && !config.mail && <p className="sd-warning">{config.google ? text.google : text.unavailable}</p>}
          <button type="button" className="sd-primary" disabled={busy || (company && (!valid || (!config.mail && !config.google)))} onClick={create}>
            {text.create}
          </button>
        </>
      )}
      {(busy || message) && <p role="status">{busy ? text.waiting : message}</p>}
      {address && <input aria-label={text.manual} readOnly value={address} onFocus={(e: React.SyntheticEvent<HTMLInputElement>) => e.target.select()} />}
      {links.length > 0 && (
        <section>
          <small>{text.active}</small>
          {links.map((l) => (
            <div key={l.id}>
              <b>{l.title}</b>
              <p>{(l.domain ? '@' + l.domain : text.anyone) + ' · ' + new Date(l.expires).toLocaleDateString()}</p>
              {pending === l.id ? (
                <>
                  <button type="button" onClick={() => revoke(l.id)}>{text.confirm}</button>
                  <button type="button" onClick={() => setPending('')}>{text.cancel}</button>
                </>
              ) : (
                <>
                  <button type="button" disabled={busy} onClick={() => copy(l.id)}>{text.copy}</button>
                  <button type="button" disabled={busy} onClick={() => setPending(l.id)}>{text.revoke}</button>
                </>
              )}
            </div>
          ))}
        </section>
      )}
    </details>
  );
}
