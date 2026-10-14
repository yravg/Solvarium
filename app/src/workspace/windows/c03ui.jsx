// Small shared pieces of the c03 windows (F06 F07 F22 F39 F52 F53 F55 F72): the app's own palette (styles.css variables), no new dependency.
import React from 'react';
import { getRole, useRole } from '../../projects/role.js';

export const mono = "'IBM Plex Mono',monospace";
export const C = { ink: '#14332C', text: '#16261F', muted: '#8A8264', dim: '#B3A88C', line: '#E0D6C2', line2: '#D8CDB8', card: '#F6F0E2', card2: '#EFE6D4', panel: '#FBF7EE', red: '#D9482B', amber: '#C88A2D', green: '#2F6B4F', soft: '#5C6B60' };

export function Seg({ options, value, onChange, testid }) {
  return (
    <div className="seg" data-testid={testid} role="group" style={{ flexWrap: 'wrap', maxWidth: '100%' }}>
      {options.map(o => (
        <button key={String(o.value)} type="button" className={'pill' + (o.value === value ? ' on' : '')} aria-pressed={o.value === value} data-testid={testid ? testid + '-' + o.value : undefined}
          disabled={o.disabled} title={o.title} onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  );
}

export function Field({ label, children, grow }) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: grow ? 1 : 'none', minWidth: 0 }}>
      <span style={{ fontFamily: mono, fontSize: 9.5, letterSpacing: '.12em', textTransform: 'uppercase', color: C.muted }}>{label}</span>
      {children}
    </label>
  );
}

export const inputStyle = { font: 'inherit', fontSize: 12.5, padding: '5px 8px', border: '1px solid ' + C.line2, borderRadius: 6, background: '#FFFDF7', color: C.text, boxSizing: 'border-box' };

// A number the user types: committed on blur or Enter so a keystroke is not an undo step.
export function NumInput({ value, onCommit, min, max, step, width = 72, testid, placeholder, label, invalid }) {
  const [txt, setTxt] = React.useState(String(value));
  React.useEffect(() => { setTxt(String(value)); }, [value]);
  const commit = () => { const n = parseFloat(txt); if (Number.isFinite(n) && n !== value) onCommit(Math.max(min == null ? -Infinity : min, Math.min(max == null ? Infinity : max, n))); else setTxt(String(value)); };
  return <input type="number" data-testid={testid} aria-label={label} placeholder={placeholder} aria-invalid={invalid || undefined} style={{ ...inputStyle, width, ...(invalid ? { borderColor: '#B4451F', borderWidth: 2 } : null) }} value={txt} min={min} max={max} step={step} onChange={e => setTxt(e.target.value)} onBlur={commit} onKeyDown={e => { if (e.key === 'Enter') commit(); }} />;
}

export function Badge({ tone = 'muted', children, title, testid }) {
  const t = { muted: [C.card2, C.soft, C.line2], ok: ['#E6EFE7', C.green, '#9FB8A6'], warn: ['#FBF1DF', '#7A5314', C.amber], bad: ['#FBEDE8', '#B4451F', C.red], ink: [C.ink, '#F2EBDD', C.ink] }[tone] || [];
  return <span title={title} data-testid={testid} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11, fontWeight: 600, padding: '3px 9px', borderRadius: 999, background: t[0], color: t[1], border: '1px solid ' + t[2], whiteSpace: 'nowrap' }}>{children}</span>;
}

export const Section = ({ title, hint, children, right }) => (
  <section style={{ marginBottom: 14 }}>
    <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 6 }}>
      <h3 style={{ margin: 0, fontFamily: mono, fontSize: 10, letterSpacing: '.13em', textTransform: 'uppercase', color: C.soft }}>{title}</h3>
      {hint ? <span style={{ fontSize: 11, color: C.muted }}>{hint}</span> : null}
      <span style={{ flex: 1 }} />{right}
    </div>
    {children}
  </section>
);

export const WinFrame = ({ children, testid }) => (
  <div data-testid={testid} style={{ height: '100%', display: 'flex', flexDirection: 'column', background: C.panel, color: C.text, fontFamily: "'Space Grotesk',sans-serif", fontSize: 12.5, minHeight: 0 }}>{children}</div>
);

export const thStyle = { position: 'sticky', top: 0, background: C.card, textAlign: 'right', padding: '6px 8px', fontFamily: mono, fontSize: 9.5, letterSpacing: '.06em', fontWeight: 600, color: C.soft, borderBottom: '1px solid ' + C.line2, whiteSpace: 'nowrap', zIndex: 1 };
export const tdStyle = { padding: '4px 8px', textAlign: 'right', fontFamily: mono, fontSize: 11, borderBottom: '1px solid ' + C.line, whiteSpace: 'nowrap' };

// Windows re-render when the App does: one hook on the instance's componentDidUpdate (installed once), plus a slow poll as a fallback for
// changes made without setState (the project object is replaced, then editRev bumped, so the hook sees them).
function appSubscribe(app, fn) {
  if (!app.__c03Subs) {
    const subs = new Set(), orig = app.componentDidUpdate;
    app.componentDidUpdate = function (...a) { if (orig) orig.apply(app, a); subs.forEach(f => f()); };
    app.__c03Subs = subs;
  }
  app.__c03Subs.add(fn);
  return () => app.__c03Subs.delete(fn);
}

/** A value that follows the app: re-renders the window when the project object, the edit counter or the profile change. */
export function useAppRev(api) {
  const [, tick] = React.useReducer(n => n + 1, 0);
  React.useEffect(() => {
    let last = null;
    const check = () => {
      const app = api.app, st = app.state || {}, key = [app.project, st.editRev, st.calcRev, app.baseline, st.gantt, st.selection, st.tab, app.leveled, st.role, st.an && st.an.timecost];
      if (!last || key.some((k, i) => k !== last[i])) { last = key; tick(); }
    };
    const off = appSubscribe(api.app, check);
    const id = setInterval(check, 1000);
    check();
    return () => { off(); clearInterval(id); };
  }, [api.app]);
  return [api.app.project, api.app.state && api.app.state.editRev];
}

export const startDateOf = (api) => (api.app.state && api.app.state.startDate) || '2024-07-15';

/** A viewer (the project role of projects/role.js, or the workspace api's role) may look but not change anything. */
export const isViewer = (api) => getRole() === 'viewer' || api.role() === 'viewer';
/** isViewer as a hook: follows the role, so a role change shows without reopening the window. */
export function useViewer(api) {
  const r = useRole();
  return r === 'viewer' || api.role() === 'viewer';
}
