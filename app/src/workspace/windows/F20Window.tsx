// F20 Selector bar and saved layouts: the full selector bar (drives the Gantt and every table) and the layout manager (name, owner, scope,
// project, last used; load, rename, duplicate, save to file, publish to the project for admins, delete) with what the selected layout stores.
import React, { useEffect, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, ReactElement } from 'react';
import { useC01Css } from '../components/c01css.ts';
import RawSelectorBar from '../components/SelectorBar.jsx';
import * as LA from '../components/layoutActions.ts';
import { managerRows, layoutContents } from '../logic/selectorBar.js';
import { keyActivate } from '../../util/keyActivate.ts';
import { promptDialog } from '../../util/appDialog.ts';

const SelectorBar = RawSelectorBar as unknown as (props: { api: unknown; onMsg: (msg: string) => void; onManage: () => void }) => ReactElement | null;

interface LayoutItem {
  id: string;
  name: string;
  builtin?: boolean;
  scope?: string;
  settings?: unknown;
}

interface ManagerRow {
  id: string;
  name: string;
  owner: string;
  scope: string;
  shared?: boolean;
  builtin?: boolean;
  project?: string;
  lastUsed?: number;
  mine?: boolean;
}

export interface F20WindowProps {
  api: {
    t: (key: string, vars?: Record<string, unknown>) => string;
    project: () => unknown;
    prefs: (id: string) => { get: (k: string, def?: unknown) => unknown };
    role: () => string;
    open: (id: string) => void;
    app?: { gtSet?: (key: string, val: number) => void };
    [key: string]: unknown;
  };
  close?: () => void;
}

export default function F20Window({ api, close }: F20WindowProps) {
  useC01Css();
  const T = (k: string, v?: Record<string, unknown>) => api.t('ws.f20.' + k, v);
  const [, setTick] = useState<number>(0);
  useEffect(() => { const h = setInterval(() => setTick((n) => n + 1), 400); return () => clearInterval(h); }, []);
  const [msg, setMsg] = useState<string>('');
  const [selId, setSelId] = useState<string | null>(null);
  const project = api.project();
  if (!project) return <div className="c01" style={{ padding: 16 }}>{T('no_project')}</div>;
  const all = LA.layouts(api as never) as LayoutItem[];
  const sc = LA.scopeOf(api as never) as { user: string };
  const admin = LA.isAdmin(api as never);
  const rows = managerRows(all, api.prefs('F20').get('lastUsed', {}), sc.user) as ManagerRow[];
  const sel = all.find((l) => l.id === (selId || LA.currentId(api as never))) || null;
  const selRow = sel ? rows.find((r) => r.id === sel.id) || null : null;
  const ask = (q: string, d: string) => promptDialog({ title: api.t('ws.dlg.layout_name_title'), message: q, defaultValue: d, confirmLabel: api.t('ws.dlg.save'), testid: 'f20-name' });
  const run = (fn: () => void, ok?: string) => { try { fn(); if (ok) setMsg(ok); } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); } };
  const when = (ms?: number) => (ms ? new Date(ms).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
  const onKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S')) { e.preventDefault(); run(() => LA.saveAs(api as never, { mode: 'current' }), T('saved')); }
    else if (e.key === 'F2' && sel && !sel.builtin) { e.preventDefault(); ask(T('name_prompt'), sel.name).then((n) => { if (n) run(() => LA.rename(api as never, sel.id, n), T('renamed')); }); }
    else if (e.altKey && /^[1-9]$/.test(e.key) && api.app && api.app.gtSet) { e.preventDefault(); api.app.gtSet('expandLevel', +e.key); }
  };
  return (
    <div className="c01" tabIndex={0} onKeyDown={onKey} data-testid="f20">
      <div className="c01-head"><b>{T('title')}</b><span className="sub">{T('sub')}</span><span className="grow" />{close ? <button type="button" className="x" aria-label={T('close')} onClick={close}>×</button> : null}</div>
      <SelectorBar api={api} onMsg={setMsg} onManage={() => setSelId(LA.currentId(api as never) || null)} />
      <div className="c01-page" style={{ padding: '10px 14px' }}>
        <h3>{T('manager')}<small>{T('manager_sub')}</small></h3>
        <table className="c01-tbl" data-testid="f20-list">
          <thead><tr><th>{T('name')}</th><th>{T('owner_h')}</th><th>{T('scope')}</th><th>{T('project_h')}</th><th>{T('last_used')}</th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.id} onClick={() => setSelId(r.id)} style={{ cursor: 'pointer', background: sel && sel.id === r.id ? 'var(--accent-soft)' : undefined }} data-testid={'f20-row-' + r.name} tabIndex={0} onKeyDown={keyActivate(() => setSelId(r.id))}>
              <td><b>{r.name}</b>{LA.currentId(api as never) === r.id ? <span className="c01-chip ok" style={{ marginLeft: 6 }}>{T('active')}</span> : null}</td><td>{r.owner}</td>
              <td><span className={'c01-chip' + (r.shared ? ' ink' : '')}>{r.builtin ? T('builtin') : T(r.scope)}</span></td><td className="c01-mono">{r.project || '—'}</td><td className="c01-mono">{when(r.lastUsed)}</td>
            </tr>))}</tbody>
        </table>
        {sel ? <div className="c01-box" style={{ marginTop: 10 }} data-testid="f20-contents">
          <div className="c01-lbl" style={{ marginBottom: 6 }}>{T('stores', { n: sel.name })}</div>
          <div className="c01-row">{(layoutContents(sel.settings) as Array<{ label: string }>).map((c, i) => <span key={i} className="c01-chip">{c.label}</span>)}</div>
          <div className="c01-row" style={{ marginTop: 10 }}>
            <button type="button" className="btn sm ink" data-testid="f20-load" onClick={() => run(() => LA.applyLayout(api as never, sel.id), T('loaded'))}>{T('load')}</button>
            <button type="button" className="btn sm" disabled={!!(sel.builtin || (sel.scope === 'project' && !admin) || (sel.scope === 'user' && (!selRow || !selRow.mine)))} data-testid="f20-row-rename" onClick={async () => { const n = await ask(T('name_prompt'), sel.name); if (n) run(() => LA.rename(api as never, sel.id, n), T('renamed')); }}>{T('rename')}</button>
            <button type="button" className="btn sm" data-testid="f20-duplicate" onClick={() => run(() => { const r = LA.duplicate(api as never, sel.id) as { id?: string } | null; setSelId((r && r.id) || null); }, T('duplicated'))}>{T('duplicate')}</button>
            <button type="button" className="btn sm" onClick={() => run(() => LA.toFile(api as never, sel.id), T('file_saved'))}>{T('save_file')}</button>
            <button type="button" className="btn sm" disabled={!admin || sel.scope === 'project'} title={admin ? '' : T('admin_only')} data-testid="f20-row-publish" onClick={() => run(() => LA.publish(api as never, sel.id), T('published'))}>{T('publish')}</button>
            <button type="button" className="btn sm ghost" disabled={!selRow || !selRow.mine} data-testid="f20-delete" onClick={() => run(() => { LA.remove(api as never, sel.id); setSelId(null); }, T('deleted'))}>{T('delete')}</button>
          </div>
          {!admin ? <div className="c01-muted" style={{ marginTop: 6 }}>{T('admin_note', { r: api.role() })}</div> : null}
        </div> : null}
        <div className="c01-row" style={{ marginTop: 12 }}><span className="c01-muted">{T('tables_note')}</span><button type="button" className="btn sm" onClick={() => api.open('F09')}>{T('open_table')}</button></div>
      </div>
      <div className="c01-foot"><span className="note" data-testid="f20-msg">{msg}</span></div>
    </div>
  );
}
