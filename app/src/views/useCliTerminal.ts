import { useCallback, useEffect, useRef, useState } from 'react'; // HOD-035..040: the CLI Terminal's sessions over /api/agents/cli (app/cliPty.mjs); contract in home-opendesign-cores.md#useclitermjs
import type { MutableRefObject } from 'react';
import { bestEffort } from '../util/safe.js';
import { mergeTermBuffer } from '../workspace/logic/homeCli.js';
import { deskJson, mcpOn } from './homeDesk.js';

export interface CliSessionItem {
  sid: string;
  cli: string;
  name: string;
  cwd: string;
  state: string;
  mcp?: boolean;
  exit_code?: number | null;
}

export interface CliTermSize {
  rows: number;
  cols: number;
}

export interface CliTerminalHandle {
  sessions: CliSessionItem[];
  sid: string;
  cur: CliSessionItem | null;
  buf: string;
  err: string;
  busy: boolean;
  size: MutableRefObject<CliTermSize>;
  start: (cli: string, cwd: string, addDirs?: string[]) => Promise<unknown>;
  send: (data: string) => Promise<unknown>;
  resize: (rows: number, cols: number) => void;
  stop: () => Promise<unknown>;
  pick: (id: string) => void;
  clear: () => void;
  refresh: () => Promise<CliSessionItem[]>;
}

const SID_KEY = 'solvarium.home.pty.sid';
const readSid = (): string => { try { return sessionStorage.getItem(SID_KEY) || ''; } catch (e) { bestEffort('no session storage: a reload does not reconnect')(e); return ''; } };
const saveSid = (sid: string): void => { try { if (sid) sessionStorage.setItem(SID_KEY, sid); else sessionStorage.removeItem(SID_KEY); } catch (e) { bestEffort('no session storage: a reload does not reconnect')(e); } };
const post = (url: string, body?: Record<string, unknown>): Promise<Record<string, unknown>> => deskJson(url, { method: 'POST', body: JSON.stringify(body || {}) }) as Promise<Record<string, unknown>>;

export function useCliTerminal({ enabled }: { enabled: boolean }): CliTerminalHandle {
  const [sessions, setSessions] = useState<CliSessionItem[]>([]), [sid, setSid] = useState<string>(readSid), [buf, setBuf] = useState('');
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const es = useRef<EventSource | null>(null), pend = useRef(''), raf = useRef(0), size = useRef<CliTermSize>({ rows: 30, cols: 110 });
  const refresh = useCallback((): Promise<CliSessionItem[]> => deskJson('/api/agents/cli/sessions').then((j: { sessions?: CliSessionItem[] }) => { setSessions(j.sessions || []); return j.sessions || []; }).catch((e: unknown) => { setErr(e instanceof Error ? e.message : String(e)); return []; }), []);
  const flush = () => { raf.current = 0; const p = pend.current; pend.current = ''; if (p) setBuf(b => mergeTermBuffer(b, p)); };
  const queue = (t: string) => { pend.current += t; if (!raf.current) raf.current = requestAnimationFrame(flush); };
  const detach = () => { if (es.current) { es.current.close(); es.current = null; } };
  const attach = useCallback((id: string) => {
    detach(); setBuf(''); pend.current = '';
    if (!id) return;
    const src = new EventSource('/api/agents/cli/sessions/' + encodeURIComponent(id) + '/stream?after=0');
    es.current = src;
    src.addEventListener('snapshot', (e: Event) => { const d = JSON.parse((e as MessageEvent).data) as { data?: string }; pend.current = ''; setBuf(mergeTermBuffer('', d.data || '')); });
    src.addEventListener('out', (e: Event) => queue((JSON.parse((e as MessageEvent).data) as { data?: string }).data || ''));
    src.addEventListener('exit', () => { src.close(); if (es.current === src) es.current = null; refresh(); });
    src.onerror = () => { if (src.readyState === EventSource.CLOSED) refresh(); };
  }, [refresh]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!enabled) return undefined;
    refresh().then(list => { const keep = list.find(x => x.sid === sid); if (keep) attach(sid); else { setSid(''); saveSid(''); } });
    return () => { detach(); if (raf.current) cancelAnimationFrame(raf.current); };
  }, [enabled]); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = (id: string) => { setSid(id); saveSid(id); attach(id); };
  const start = (cli: string, cwd: string, addDirs: string[] = []) => { // addDirs: the other granted folders, so an @path the CLI is given there is readable (--add-dir)
    setBusy(true); setErr('');
    return post('/api/agents/cli/sessions', { cli, cwd: cwd || '', rows: size.current.rows, cols: size.current.cols, mcp: mcpOn(), ...(addDirs.length ? { addDirs } : {}) })
      .then((j) => { pick((j.session as { sid: string }).sid); return refresh(); }).catch((e: unknown) => setErr(e instanceof Error ? e.message : String(e))).finally(() => setBusy(false));
  };
  const send = (data: string) => (sid ? post('/api/agents/cli/sessions/' + encodeURIComponent(sid) + '/input', { data }).catch((e: unknown) => setErr(e instanceof Error ? e.message : String(e))) : Promise.resolve());
  const resize = (rows: number, cols: number) => {
    if (rows === size.current.rows && cols === size.current.cols) return;
    size.current = { rows, cols };
    if (sid) post('/api/agents/cli/sessions/' + encodeURIComponent(sid) + '/resize', { rows, cols }).catch(bestEffort('resize refused: the terminal keeps its size'));
  };
  const stop = () => {
    if (!sid) return Promise.resolve();
    const id = sid;
    return deskJson('/api/agents/cli/sessions/' + encodeURIComponent(id), { method: 'DELETE' }).catch((e: unknown) => setErr(e instanceof Error ? e.message : String(e)))
      .then(() => refresh()).then(list => { const next = list.find(x => x.state === 'running'); if (next) pick(next.sid); else { detach(); setSid(''); saveSid(''); setBuf(''); } });
  };
  const cur = sessions.find(x => x.sid === sid) || null;
  return { sessions, sid, cur, buf, err, busy, size, start, send, resize, stop, pick, clear: () => setBuf(''), refresh };
}
