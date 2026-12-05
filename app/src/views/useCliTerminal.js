import React from 'react'; // HOD-035..040: the CLI Terminal's sessions over /api/agents/cli (app/cliPty.mjs); contract in home-opendesign-cores.md#useclitermjs
import { bestEffort } from '../util/safe.js';
import { mergeTermBuffer } from '../workspace/logic/homeCli.js';
import { deskJson, mcpOn } from './homeDesk.js';

const SID_KEY = 'solvarium.home.pty.sid';
const readSid = () => { try { return sessionStorage.getItem(SID_KEY) || ''; } catch (e) { bestEffort('no session storage: a reload does not reconnect')(e); return ''; } };
const saveSid = (sid) => { try { if (sid) sessionStorage.setItem(SID_KEY, sid); else sessionStorage.removeItem(SID_KEY); } catch (e) { bestEffort('no session storage: a reload does not reconnect')(e); } };
const post = (url, body) => deskJson(url, { method: 'POST', body: JSON.stringify(body || {}) });

export function useCliTerminal({ enabled }) {
  const [sessions, setSessions] = React.useState([]), [sid, setSid] = React.useState(readSid), [buf, setBuf] = React.useState('');
  const [err, setErr] = React.useState(''), [busy, setBusy] = React.useState(false);
  const es = React.useRef(null), pend = React.useRef(''), raf = React.useRef(0), size = React.useRef({ rows: 30, cols: 110 });
  const refresh = React.useCallback(() => deskJson('/api/agents/cli/sessions').then(j => { setSessions(j.sessions || []); return j.sessions || []; }).catch(e => { setErr(e.message); return []; }), []);
  const flush = () => { raf.current = 0; const p = pend.current; pend.current = ''; if (p) setBuf(b => mergeTermBuffer(b, p)); };
  const queue = (t) => { pend.current += t; if (!raf.current) raf.current = requestAnimationFrame(flush); };
  const detach = () => { if (es.current) { es.current.close(); es.current = null; } };
  const attach = React.useCallback((id) => {
    detach(); setBuf(''); pend.current = '';
    if (!id) return;
    const src = new EventSource('/api/agents/cli/sessions/' + encodeURIComponent(id) + '/stream?after=0');
    es.current = src;
    src.addEventListener('snapshot', (e) => { const d = JSON.parse(e.data); pend.current = ''; setBuf(mergeTermBuffer('', d.data || '')); });
    src.addEventListener('out', (e) => queue(JSON.parse(e.data).data || ''));
    src.addEventListener('exit', () => { src.close(); if (es.current === src) es.current = null; refresh(); });
    src.onerror = () => { if (src.readyState === EventSource.CLOSED) refresh(); };
  }, [refresh]); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => {
    if (!enabled) return undefined;
    refresh().then(list => { const keep = list.find(x => x.sid === sid); if (keep) attach(sid); else { setSid(''); saveSid(''); } });
    return () => { detach(); if (raf.current) cancelAnimationFrame(raf.current); };
  }, [enabled]); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = (id) => { setSid(id); saveSid(id); attach(id); };
  const start = (cli, cwd, addDirs = []) => { // addDirs: the other granted folders, so an @path the CLI is given there is readable (--add-dir)
    setBusy(true); setErr('');
    return post('/api/agents/cli/sessions', { cli, cwd: cwd || '', rows: size.current.rows, cols: size.current.cols, mcp: mcpOn(), ...(addDirs.length ? { addDirs } : {}) })
      .then(j => { pick(j.session.sid); return refresh(); }).catch(e => setErr(e.message)).finally(() => setBusy(false));
  };
  const send = (data) => (sid ? post('/api/agents/cli/sessions/' + encodeURIComponent(sid) + '/input', { data }).catch(e => setErr(e.message)) : Promise.resolve());
  const resize = (rows, cols) => {
    if (rows === size.current.rows && cols === size.current.cols) return;
    size.current = { rows, cols };
    if (sid) post('/api/agents/cli/sessions/' + encodeURIComponent(sid) + '/resize', { rows, cols }).catch(bestEffort('resize refused: the terminal keeps its size'));
  };
  const stop = () => {
    if (!sid) return Promise.resolve();
    const id = sid;
    return deskJson('/api/agents/cli/sessions/' + encodeURIComponent(id), { method: 'DELETE' }).catch(e => setErr(e.message))
      .then(() => refresh()).then(list => { const next = list.find(x => x.state === 'running'); if (next) pick(next.sid); else { detach(); setSid(''); saveSid(''); setBuf(''); } });
  };
  const cur = sessions.find(x => x.sid === sid) || null;
  return { sessions, sid, cur, buf, err, busy, size, start, send, resize, stop, pick, clear: () => setBuf(''), refresh };
}
