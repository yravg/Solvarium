// Shared bits of the c08 windows (versions, progress, control): the c04 kit plus a polling hook for state the App keeps outside React state
// (the undo timeline, the open version's store row) and small formatters.
import React from 'react';
import './c08.css';
export * from './c04kit.jsx';

/** re-render when `read()` returns another string (polls every 250 ms: the timeline and the store are not React state) */
export function useWatch(read) {
  const [, tick] = React.useReducer(n => n + 1, 0);
  const last = React.useRef(null);
  React.useEffect(() => {
    last.current = read();
    const h = setInterval(() => { const s = read(); if (s !== last.current) { last.current = s; tick(); } }, 250);
    return () => clearInterval(h);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return tick;
}
/** every stored version of the open project, oldest first, with its project loaded; the open version stands in with the working state.
 *  -> { versions: null (loading) | [{ id, ver, label, cutoff, project, startDate, records }], vers (same, working state in the open one) } */
export function useVersionList(api, { records = [] } = {}) {
  const app = api.app, store = app.projApi, active = app.projActive ? app.projActive() : null, rows = app.state.projRows || [];
  const [versions, setVersions] = React.useState(null);
  React.useEffect(() => { app.projLoad && app.projLoad(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => {
    let dead = false;
    (async () => {
      if (!active) { setVersions([]); return; }
      const out = [];
      for (const c of active.project.cutoffs.slice().sort((a, b) => a.cutoff_date.localeCompare(b.cutoff_date) || a.ver - b.ver)) {
        try {
          const v = await store.loadVersion(c.id), rec = {};
          for (const k of records) { try { rec[k] = store.loadRecords(c.id, k); } catch { rec[k] = []; } }
          out.push({ id: c.id, ver: c.ver, label: c.label, cutoff: c.cutoff_date, project: v.project, startDate: v.startDate || app.state.startDate, records: rec });
        } catch { /* an unreadable version is left out */ }
      }
      if (!dead) setVersions(out);
    })();
    return () => { dead = true; };
  }, [active && active.cutoff.id, rows.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const project = api.project();
  const vers = (versions || []).map(v => (active && v.id === active.cutoff.id ? { ...v, project } : v));
  return { versions, vers, active };
}
export const hhmm =(ms) => { const d = new Date(ms); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
export const stamp = (ms) => { const d = new Date(ms); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') + ' ' + hhmm(ms); };
/** a promise-returning action with a visible error: `const [run, err] = useRun()`; run(fn) sets err to the message of a throw */
export function useRun() {
  const [err, setErr] = React.useState('');
  const run = React.useCallback(async (fn) => { try { setErr(''); return await fn(); } catch (e) { setErr((e && e.message) || String(e)); return null; } }, []);
  return [run, err, setErr];
}
export const downloadText = (api, name, text, type = 'text/csv') => {
  if (api.app.downloadText) return api.app.downloadText(name, text, type);
  const url = URL.createObjectURL(new Blob([text], { type })); const a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
};
