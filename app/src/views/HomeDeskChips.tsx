// HOD-010 / 012 / 014 (board HM20): Local CLIs in the model picker, folder grants and the solv.* MCP chip; local desk only (homeDesk.js probe).
import type { CSSProperties, MutableRefObject, ReactElement, ReactNode } from 'react';
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { tr } from '../i18n/index.js';
import { G as RawG } from '../workspace/shell/glyphs.jsx';
import { LOGIN_PRESET } from '../agent/models.js';
import { cliPickRows } from '../workspace/logic/homeCli.ts';
import { useAbove } from './chat/ModelPicker.tsx';
import { useDesk, deskJson, mcpOn, setMcpOn, copyText } from './homeDesk.ts';

const G = RawG as (props: { n: string; s?: number; style?: CSSProperties; cls?: string }) => ReactElement | null;

interface CliPickRow {
  id: string;
  name: string;
  installed?: boolean;
  ready?: boolean;
  active?: boolean;
  provider?: string;
  badge: { tone: string; key: string };
}

export interface LocalCliSectionProps {
  clis: unknown[];
  agChat?: { options?: unknown; value?: unknown; onProvider?: (provider: string) => void } | null;
  onSetup?: () => void;
  onOpenCli?: (id: string) => void;
  close: (refocus?: boolean) => void;
}

export function LocalCliSection({ clis, agChat, onSetup, onOpenCli, close }: LocalCliSectionProps) {
  const rows = cliPickRows(clis, agChat && agChat.options, agChat && agChat.value, LOGIN_PRESET) as CliPickRow[];
  if (!rows.length) return null;
  const use = (r: CliPickRow) => {
    if (!r.installed) return;
    if (r.ready && r.provider && agChat && agChat.onProvider) { agChat.onProvider(r.provider); close(); return; }
    close(false); if (onSetup) onSetup();
  };
  return (
    <div className="hc-cli" role="group" aria-label={tr('ws.home.od.cli_title')} data-testid="hc-pk-clis">
      <div className="hc-cli-h"><span className="hc-cap">{tr('ws.home.od.cli_title')}</span><span className="hc-cli-n">{tr('ws.home.od.cli_ready', { n: rows.filter(r => r.installed).length })}</span></div>
      {rows.map(r => (
        <div key={r.id} className="hc-cli-wrap">
          <button type="button" className={'hc-cli-r' + (r.active ? ' on' : '')} aria-pressed={r.active} aria-disabled={!r.installed || undefined} data-testid={'hc-pk-cli-' + r.id}
            title={r.installed ? tr(r.ready ? 'ws.home.od.cli_use' : 'ws.home.od.cli_setup') : tr('ws.home.od.cli_install')} onClick={() => use(r)}>
            <b>{r.name}</b><i className={'home-strip-pill ' + (r.badge.tone === 'mute' ? '' : r.badge.tone)} data-testid={'hc-pk-cli-badge-' + r.id}>{tr(r.badge.key)}</i>
          </button>
          {r.installed && onOpenCli ? (
            <button type="button" className="hc-cli-term" data-testid={'hc-pk-cli-term-' + r.id} title={tr('ws.home.od.cli_term')} aria-label={tr('ws.home.od.cli_term')}
              onClick={() => { close(false); onOpenCli(r.id); }}><G n="term" s={13} /></button>
          ) : null}
        </div>))}
    </div>
  );
}

interface PopProps {
  open: boolean;
  setOpen: (next: boolean) => void;
  chip: MutableRefObject<HTMLButtonElement | null>;
  label: string;
  testid: string;
  children?: ReactNode;
}

function Pop({ open, setOpen, chip, label, testid, children }: PopProps) {
  const wrap = useRef<HTMLDivElement | null>(null);
  const above = useAbove(open, chip, 420);
  useEffect(() => {
    if (!open) return undefined;
    const out = (e: MouseEvent) => { const target = e.target as Node | null; if (wrap.current && !wrap.current.contains(target) && chip.current && !chip.current.contains(target)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); if (chip.current) chip.current.focus(); } };
    document.addEventListener('mousedown', out); document.addEventListener('keydown', esc, true);
    return () => { document.removeEventListener('mousedown', out); document.removeEventListener('keydown', esc, true); };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!open || !above) return null;
  return createPortal(
    <div ref={wrap} className="hc-pk hc-desk" style={{ ...above, width: 420, zIndex: 120 }} role="dialog" aria-label={label} data-testid={testid}>{children}</div>,
    document.body,
  );
}

interface FolderGrant {
  path: string;
  name: string;
  ok?: boolean;
}

interface GrantsResponse {
  grants?: FolderGrant[];
  cancelled?: boolean;
  error?: string;
}

export function FolderPick() {
  const desk = useDesk() as { local: boolean };
  const [open, setOpen] = useState(false), [grants, setGrants] = useState<FolderGrant[] | null>(null), [paste, setPaste] = useState(''), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  const chip = useRef<HTMLButtonElement | null>(null);
  const run = (p: Promise<GrantsResponse>) => { setBusy(true); setMsg(''); return p.then(j => { if (j.grants) setGrants(j.grants); if (j.cancelled && j.error) setMsg(j.error); return j; }).catch((e: unknown) => { setMsg(e instanceof Error ? e.message : String(e)); return null; }).finally(() => setBusy(false)); };
  useEffect(() => { if (desk.local && grants === null) run(deskJson('/api/fs/grants') as Promise<GrantsResponse>); }, [desk.local]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!desk.local) return null;
  const list = grants || [];
  return (
    <span className="hc-anchor">
      <button type="button" ref={chip} className="home-cmp-ch" aria-haspopup="dialog" aria-expanded={open} title={tr('ws.home.od.folders_tip')} data-testid="home-cmp-folders" onClick={() => setOpen(o => !o)}>
        <G n="folder" s={14} /><span className="home-cmp-nm">{list.length === 1 ? tr('ws.home.od.folders_1') : list.length ? tr('ws.home.od.folders_n', { n: list.length }) : tr('ws.home.od.folders')}</span>
      </button>
      <Pop open={open} setOpen={setOpen} chip={chip} label={tr('ws.home.od.folders_title')} testid="home-folders">
        <div className="hc-pkh"><span className="hc-cap">{tr('ws.home.od.folders_title')}</span><span className="hc-cli-n">{tr('ws.home.od.folders_granted', { n: list.length })}</span></div>
        <ul className="hc-desk-ls">
          {list.map(g => (
            <li key={g.path} data-testid="home-folder-row"><G n="folder" s={14} /><b>{g.name}</b><span className="hc-desk-mu" title={g.path}>{g.path}</span>
              {g.ok ? null : <i className="home-strip-pill warn">{tr('ws.home.od.folder_gone')}</i>}
              <button type="button" className="home-strip-btn" disabled={busy} data-testid="home-folder-revoke" onClick={() => run(deskJson('/api/fs/grants?path=' + encodeURIComponent(g.path), { method: 'DELETE' }) as Promise<GrantsResponse>)}>{tr('ws.home.od.revoke')}</button></li>))}
          {!list.length ? <li className="home-strip-em">{tr('ws.home.od.folders_none')}</li> : null}
        </ul>
        <span className="hc-cap">{tr('ws.home.od.folder_add')}</span>
        <button type="button" className="home-strip-rw" disabled={busy} data-testid="home-folder-choose" onClick={() => run(deskJson('/api/fs/pick-folder', { method: 'POST', body: '{}' }) as Promise<GrantsResponse>)}>
          <G n="folder" s={14} /><b>{tr('ws.home.od.folder_choose')}</b><span className="home-strip-mu">{tr('ws.home.od.folder_choose_sub')}</span></button>
        <form className="hc-desk-paste" onSubmit={(e) => { e.preventDefault(); if (paste.trim()) run(deskJson('/api/fs/grants', { method: 'POST', body: JSON.stringify({ path: paste.trim() }) }) as Promise<GrantsResponse>).then(j => { if (j && j.grants) setPaste(''); }); }}>
          <input value={paste} onChange={e => setPaste(e.target.value)} placeholder={tr('ws.home.od.folder_paste')} aria-label={tr('ws.home.od.folder_paste')} data-testid="home-folder-paste" />
          <button type="submit" className="home-strip-btn pri" disabled={busy || !paste.trim()} data-testid="home-folder-grant">{tr('ws.home.od.grant')}</button>
        </form>
        {msg ? <p className="hc-desk-err" role="alert" data-testid="home-folder-msg">{msg}</p> : null}
      </Pop>
    </span>
  );
}

interface McpInfo {
  tools?: number;
  version?: string;
  config?: unknown;
  error?: string;
}

export function SolvMcpChip({ app }: { app: { wsOpen?: (id: string) => void } }) {
  const desk = useDesk() as { local: boolean };
  const [open, setOpen] = useState(false), [on, setOn] = useState<boolean>(mcpOn), [info, setInfo] = useState<McpInfo | null>(null), [note, setNote] = useState('');
  const chip = useRef<HTMLButtonElement | null>(null);
  useEffect(() => { if (desk.local && !info) (deskJson('/api/agents/cli/mcp') as Promise<McpInfo>).then(setInfo).catch((e: unknown) => setInfo({ error: e instanceof Error ? e.message : String(e) })); }, [desk.local]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!desk.local) return null;
  const n = info && info.tools;
  const flip = () => { setOn(!on); setMcpOn(!on); };
  return (
    <span className="hc-anchor">
      <button type="button" ref={chip} className={'home-cmp-ch hc-mcp' + (on && n ? ' on' : '')} aria-haspopup="dialog" aria-expanded={open} title={tr('ws.home.od.mcp_tip')} data-testid="home-cmp-mcp" onClick={() => setOpen(o => !o)}>
        <span className="home-cmp-nm">{n ? tr('ws.home.od.mcp_chip', { n }) : tr('ws.home.od.mcp_chip0')}</span>
      </button>
      <Pop open={open} setOpen={setOpen} chip={chip} label={tr('ws.home.od.mcp_title')} testid="home-mcp">
        <div className="hc-pkh"><span className="hc-cap">{tr('ws.home.od.mcp_title')}</span>
          <button type="button" className="hc-sw" role="switch" aria-checked={on} data-testid="home-mcp-switch" onClick={flip}>{tr('ws.home.od.mcp_inject')}<i aria-hidden="true" /></button></div>
        <p className="hc-desk-p">{info && info.error ? tr('ws.home.od.mcp_err', { e: info.error }) : n ? tr('ws.home.od.mcp_body', { n, v: info?.version }) : tr('ws.home.od.mcp_loading')}</p>
        <div className="hc-ra">
          <button type="button" className="hc-bt" data-testid="home-mcp-open" onClick={() => { setOpen(false); if (app.wsOpen) app.wsOpen('F173'); }}>{tr('ws.home.od.mcp_open')}</button>
          <button type="button" className="hc-bg" disabled={!info || !info.config} data-testid="home-mcp-copy"
            onClick={() => copyText(JSON.stringify(info?.config, null, 2)).then((ok: boolean) => setNote(tr(ok ? 'ws.home.od.copied' : 'ws.home.od.copy_failed')))}>{tr('ws.home.od.mcp_copy')}</button>
        </div>
        {note ? <p className="hc-desk-p" role="status" data-testid="home-mcp-note">{note}</p> : null}
      </Pop>
    </span>
  );
}
