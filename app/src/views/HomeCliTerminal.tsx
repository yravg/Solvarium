import type { ChangeEvent, CSSProperties, FormEvent, KeyboardEvent, ReactElement } from 'react';
import React, { useEffect, useMemo, useRef, useState } from 'react'; // HOD-035..040 (board HM23): the CLI Terminal Studio; a real PTY through app/cliPty.mjs, drawn by homeCli.parseAnsi
import { tr } from '../i18n/index.js';
import { G as RawG } from '../workspace/shell/glyphs.jsx';
import { Select } from '../design/ui/index.jsx';
import { parseAnsi, slashCommandsFor, formatTermSelectionForChat, stripAnsiPlain } from '../workspace/logic/homeCli.js';
import { detectTermMenu, buildTermMenuKeys } from '../workspace/logic/cliMenu.js';
import { useDesk, deskJson, copyText } from './homeDesk.js';
import { useCliTerminal } from './useCliTerminal.ts';

const G = RawG as (props: { n: string; s?: number; style?: CSSProperties; cls?: string }) => ReactElement | null;

interface DeskCliEntry {
  id: string;
  name: string;
  installed?: boolean;
}

interface DeskGrant {
  path: string;
  name?: string;
  ok?: boolean;
}

interface TermLine {
  spans: Array<{ cls?: string; text: string }>;
}

interface TermMenuItem {
  index: number;
  label: string;
  selected?: boolean;
}

interface TermMenu {
  selectedIndex: number;
  byLine: Record<number, TermMenuItem | undefined>;
}

const INSTALL: Record<string, string> = { claude: 'npm install -g @anthropic-ai/claude-code', codex: 'npm install -g @openai/codex', gemini: 'npm install -g @google/gemini-cli', opencode: 'npm install -g opencode-ai' };
const KEYS: Record<string, string> = { Enter: '\r', Backspace: '\x7f', Tab: '\t', Escape: '\x1b', ArrowUp: '\x1b[A', ArrowDown: '\x1b[B', ArrowRight: '\x1b[C', ArrowLeft: '\x1b[D', Home: '\x1b[H', End: '\x1b[F', Delete: '\x1b[3~', PageUp: '\x1b[5~', PageDown: '\x1b[6~' };

export function keyToPty(e: { key: string; ctrlKey?: boolean; altKey?: boolean; metaKey?: boolean }): string {
  if (e.ctrlKey && !e.altKey && !e.metaKey && /^[a-z]$/i.test(e.key)) return String.fromCharCode(e.key.toUpperCase().charCodeAt(0) - 64);
  if (KEYS[e.key]) return KEYS[e.key];
  return !e.ctrlKey && !e.metaKey && e.key.length === 1 ? e.key : '';
}

export interface HomeCliTerminalProps {
  app: { setState: (fn: () => Record<string, unknown>) => void };
  scheduleName?: string;
  initialCli?: string;
  onRunning?: (name: string | null) => void;
  onToChat?: () => void;
}

export default function HomeCliTerminal({ app, scheduleName, initialCli, onRunning, onToChat }: HomeCliTerminalProps) {
  const desk = useDesk() as { local: boolean; clis: DeskCliEntry[]; refresh: () => void };
  const t = useCliTerminal({ enabled: desk.local });
  const [cli, setCli] = useState(initialCli || ''), [cwd, setCwd] = useState(''), [grants, setGrants] = useState<DeskGrant[]>([]), [line, setLine] = useState(''), [note, setNote] = useState('');
  const hist = useRef<string[]>([]), hi = useRef(-1), screen = useRef<HTMLDivElement | null>(null), probe = useRef<HTMLSpanElement | null>(null), inputRef = useRef<HTMLInputElement | null>(null), menuBusy = useRef(false);
  const installed = desk.clis.filter(c => c.installed);
  useEffect(() => { if (initialCli && installed.some(c => c.id === initialCli)) setCli(initialCli); else if (!cli && installed.length) setCli(installed[0].id); }, [initialCli, installed.length]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (desk.local) deskJson('/api/fs/grants').then((j: { grants?: DeskGrant[] }) => setGrants((j.grants || []).filter(g => g.ok))).catch(() => setGrants([])); }, [desk.local]);
  const running = t.cur && t.cur.state === 'running' ? t.cur : null;
  useEffect(() => { if (onRunning) onRunning(running ? running.name : null); }, [running && running.sid]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const el = screen.current, m = probe.current;
    if (!el || !m || typeof ResizeObserver === 'undefined') return undefined;
    const fit = () => { const r = m.getBoundingClientRect(); if (!r.width) return; t.resize(Math.max(5, Math.floor((el.clientHeight - 16) / r.height)), Math.max(20, Math.floor((el.clientWidth - 20) / r.width))); };
    const ro = new ResizeObserver(fit); ro.observe(el); fit();
    return () => ro.disconnect();
  }, [t.sid]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const el = screen.current; if (el) el.scrollTop = el.scrollHeight; }, [t.buf]);
  const lines = useMemo(() => parseAnsi(t.buf, t.size.current) as TermLine[], [t.buf]); // eslint-disable-line react-hooks/exhaustive-deps
  const termMenu = useMemo(() => (running ? detectTermMenu(lines) as TermMenu | null : null), [running, lines]);
  if (!desk.local) return null;
  const rescan = () => deskJson('/api/agents/cli/rescan', { method: 'POST', body: '{}' }).then(() => desk.refresh()).catch((e: unknown) => setNote(e instanceof Error ? e.message : String(e)));
  if (!installed.length) {
    return (
      <section className="hct hct-none" aria-label={tr('ws.home.od.term_title')} data-testid="hct-none">
        <b>{tr('ws.home.od.term_none')}</b><p>{tr('ws.home.od.term_none_body')}</p>
        <ul>{desk.clis.map(c => <li key={c.id}><span>{c.name}</span><code>{INSTALL[c.id] || ''}</code>
          <button type="button" className="home-strip-btn" data-testid={'hct-copy-install-' + c.id} onClick={() => copyText(INSTALL[c.id] || '').then((ok: boolean) => setNote(tr(ok ? 'ws.home.od.copied' : 'ws.home.od.copy_failed')))}>{tr('ws.home.od.term_copy')}</button></li>)}</ul>
        <button type="button" className="home-strip-btn pri" data-testid="hct-rescan" onClick={rescan}>{tr('ws.home.od.term_rescan')}</button>
        {note ? <p className="hc-desk-p" role="status">{note}</p> : null}
      </section>
    );
  }
  const chips = slashCommandsFor(t.cur ? t.cur.cli : cli, scheduleName) as Array<{ id: string; titleKey: string; send: string; label: string }>;
  const submit = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); if (!running) return; hist.current = [line, ...hist.current.filter(x => x !== line)].slice(0, 50); hi.current = -1; t.send(line + '\r'); setLine(''); };
  const lineKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'c' && e.ctrlKey) { e.preventDefault(); t.send('\x03'); return; }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); t.send('\x1b'); return; }
    if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && running && !line && termMenu) {
      e.preventDefault(); t.send(e.key === 'ArrowUp' ? '\x1b[A' : '\x1b[B'); return;
    }
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      const h = hist.current; if (!h.length) return;
      e.preventDefault(); hi.current = Math.max(-1, Math.min(h.length - 1, hi.current + (e.key === 'ArrowUp' ? 1 : -1))); setLine(hi.current < 0 ? '' : h[hi.current]);
    }
  };
  const pickMenu = async (item: TermMenuItem) => {
    if (!running || !termMenu || !item || menuBusy.current) return;
    if (window.getSelection && window.getSelection()?.toString()) return;
    menuBusy.current = true;
    try {
      const keys = buildTermMenuKeys(termMenu.selectedIndex, item.index, item.label) as string[];
      for (let i = 0; i < keys.length; i += 1) {
        if (i) await new Promise(r => setTimeout(r, 75));
        await t.send(keys[i]);
      }
    } finally { menuBusy.current = false; }
    if (inputRef.current) inputRef.current.focus();
  };
  const screenKey = (e: KeyboardEvent<HTMLDivElement>) => { if (!running) return; const d = keyToPty(e); if (d) { e.preventDefault(); e.stopPropagation(); t.send(d); } };
  const toChat = () => { const q = formatTermSelectionForChat(t.cur ? t.cur.name : '', t.cur ? t.cur.cwd : '', t.buf); if (q) { app.setState(() => ({ homePrefill: q })); if (onToChat) onToChat(); } };
  const screenPaste = {
    onPaste: (e: React.SyntheticEvent<HTMLDivElement>) => {
      const cb = (e as unknown as ClipboardEvent).clipboardData;
      if (running && cb) { e.preventDefault(); t.send(cb.getData('text')); }
    },
  } as Record<string, unknown>;
  return (
    <section className="hct" aria-label={tr('ws.home.od.term_title')} data-testid="hct">
      <div className="hct-head">
        {t.sessions.length ? (
          <span className="hct-sess" role="group" aria-label={tr('ws.home.od.term_sessions')}>
            {t.sessions.map(x => <button key={x.sid} type="button" aria-pressed={x.sid === t.sid} data-testid={'hct-sess-' + x.sid} onClick={() => t.pick(x.sid)}>{x.name}<i className={'hct-dot ' + (x.state === 'running' ? 'on' : '')} />{x.mcp ? <em>MCP</em> : null}</button>)}
          </span>) : null}
        <span className="hc-sp" />
        {running ? <>
          <button type="button" className="home-strip-btn" data-testid="hct-stop" onClick={t.stop}>{tr('ws.home.od.term_stop')}</button>
          <button type="button" className="home-strip-btn" data-testid="hct-clear" onClick={t.clear}>{tr('ws.home.od.term_clear')}</button>
        </> : t.cur ? <button type="button" className="home-strip-btn" data-testid="hct-close" onClick={t.stop}>{tr('ws.home.od.term_close')}</button> : null}
        {t.cur ? <>
          <button type="button" className="home-strip-btn" data-testid="hct-copy" onClick={() => copyText(stripAnsiPlain(t.buf)).then((ok: boolean) => setNote(tr(ok ? 'ws.home.od.copied' : 'ws.home.od.copy_failed')))}>{tr('ws.home.od.term_copy')}</button>
          <button type="button" className="home-strip-btn pri" disabled={!t.buf} data-testid="hct-to-chat" onClick={toChat}>{tr('ws.home.od.term_to_chat')}</button>
        </> : null}
      </div>
      <div className="hct-start">
        <Select value={cli} onChange={(e: ChangeEvent<HTMLSelectElement>) => setCli(e.target.value)} aria-label={tr('ws.home.od.term_cli')} data-testid="hct-cli">{installed.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
        <span className="hct-cwd"><G n="folder" s={13} />
          <Select value={cwd} onChange={(e: ChangeEvent<HTMLSelectElement>) => setCwd(e.target.value)} aria-label={tr('ws.home.od.term_cwd')} data-testid="hct-cwd">
            <option value="">{tr('ws.home.od.term_home')}</option>{grants.map(g => <option key={g.path} value={g.path}>{g.path}</option>)}
          </Select></span>
        <button type="button" className="home-strip-btn pri" disabled={t.busy || !cli} data-testid="hct-new" onClick={() => t.start(cli, cwd, grants.map(g => g.path).filter(g => g !== cwd))}>{tr(t.sessions.length ? 'ws.home.od.term_new' : 'ws.home.od.term_start')}</button>
      </div>
      {t.cur ? <p className="hct-path" data-testid="hct-path" title={t.cur.cwd}><G n="folder" s={12} />{t.cur.cwd}</p> : null}
      {running ? <div className="hct-chips" role="group" aria-label={tr('ws.home.od.term_chips')}>
        {chips.map(c => <button key={c.id} type="button" title={tr(c.titleKey)} data-testid={'hct-chip-' + c.id} onClick={() => t.send(c.send)}>{c.label}</button>)}
      </div> : null}
      <div className="hct-screen" ref={screen} tabIndex={0} role="log" aria-live="off" aria-label={tr('ws.home.od.term_screen')} data-testid="hct-screen" onKeyDown={screenKey} {...screenPaste}>
        <span className="hct-probe" ref={probe} aria-hidden="true">M</span>
        {t.cur ? lines.map((l, i) => {
          const item = termMenu ? termMenu.byLine[i] : null;
          return (
            <div key={i} className={'hct-ln' + (item ? ' is-menu-opt' : '') + (item && item.selected ? ' is-menu-selected' : '')}
              role={item ? 'button' : undefined} tabIndex={item ? 0 : undefined} aria-current={item && item.selected ? 'true' : undefined}
              data-testid={item ? 'hct-menu-opt' : undefined}
              onClick={item ? (e) => { e.stopPropagation(); pickMenu(item); } : undefined}
              onKeyDown={item ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); pickMenu(item); } } : undefined}>
              {l.spans.map((s, k) => <span key={k} className={s.cls || undefined}>{s.text}</span>)}
            </div>
          );
        }) : <p className="hct-em">{tr('ws.home.od.term_empty')}</p>}
        {t.cur && !running ? <p className="hct-em" data-testid="hct-ended">{tr('ws.home.od.term_ended', { code: t.cur.exit_code == null ? '-' : t.cur.exit_code })}</p> : null}
      </div>
      <form className="hct-in" onSubmit={submit}>
        <span aria-hidden="true">&gt;</span>
        <input ref={inputRef} value={line} onChange={e => setLine(e.target.value)} onKeyDown={lineKey} disabled={!running} placeholder={tr('ws.home.od.term_type')} aria-label={tr('ws.home.od.term_type')} data-testid="hct-line" spellCheck={false} />
        <button type="submit" className="home-strip-btn pri" disabled={!running} data-testid="hct-send">{tr('ws.home.od.term_send')}</button>
      </form>
      {t.err || note ? <p className={t.err ? 'hc-desk-err' : 'hc-desk-p'} role={t.err ? 'alert' : 'status'} data-testid="hct-msg">{t.err || note}</p> : null}
    </section>
  );
}
