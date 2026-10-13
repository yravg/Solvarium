// Small shared pieces of the c05 windows (F11 F14 F17 F51 F57): live re-render, committed cells, buttons, tabs. Plain React, inline styles on the
// app's CSS variables (styles.css), so a theme change reaches the windows. No state of its own beyond a cell's draft text.
import React from 'react';
import { tr } from '../../i18n/index.js';
import { fmtNum, parseNum } from '../../i18n/format.js';

export const mono = "'IBM Plex Mono', monospace";
export const S = {
  root: { display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0, background: 'var(--panel)', color: 'var(--text)', fontFamily: 'var(--font-sans)', fontSize: 12.5 },
  bar: { display: 'flex', alignItems: 'center', gap: 10, padding: '9px 14px', borderBottom: '1px solid var(--line)', flexWrap: 'wrap' },
  title: { fontWeight: 700, fontSize: 14 },
  sub: { color: 'var(--muted)', fontSize: 11.5 },
  card: { background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 8 },
  lbl: { fontFamily: mono, fontSize: 9.5, letterSpacing: '.1em', color: 'var(--muted)', textTransform: 'uppercase' },
  th: { fontFamily: mono, fontSize: 9.5, letterSpacing: '.08em', color: 'var(--muted)', textTransform: 'uppercase', fontWeight: 600, padding: '6px 6px', whiteSpace: 'nowrap' },
  td: { padding: '3px 6px', fontSize: 12 },
  input: { font: 'inherit', fontSize: 12, padding: '3px 6px', borderRadius: 5, border: '1px solid var(--line-2)', background: 'var(--panel)', color: 'var(--text)', minWidth: 0 },
  num: { textAlign: 'right', fontFamily: mono, fontSize: 11.5 },
  warn: { background: 'rgba(200,138,45,.13)', border: '1px solid rgba(200,138,45,.45)', borderRadius: 6, padding: '6px 10px', fontSize: 11.5 },
  bad: { background: 'rgba(217,72,43,.10)', border: '1px solid rgba(217,72,43,.45)', borderRadius: 6, padding: '6px 10px', fontSize: 11.5, color: 'var(--bad-ink)' },
  good: { background: 'rgba(47,107,79,.10)', border: '1px solid rgba(47,107,79,.4)', borderRadius: 6, padding: '6px 10px', fontSize: 11.5, color: 'var(--ok-ink)' },
};

/** Re-render when the open project or the plan on screen changes (works in any host: no dependence on who re-renders the window). */
export function useLive(api, ms = 250) {
  const [, tick] = React.useReducer(n => n + 1, 0);
  const last = React.useRef(null);
  React.useEffect(() => {
    const check = () => {
      const a = api.app, st = a.state || {};
      const sig = [api.project(), a.leveled, a.baseline, st.editRev, st.calcRev, st.display];
      const prev = last.current;
      if (!prev || sig.some((x, i) => x !== prev[i])) { last.current = sig; tick(); }
    };
    check();
    const id = setInterval(check, ms);
    return () => clearInterval(id);
  }, [api.app]);
  return tick; // call after a commit: the window shows the new project at once instead of at the next poll
}

export const Btn = ({ children, onClick, kind, disabled, title, testid, style }) => (
  <button type="button" className={'btn sm' + (kind ? ' ' + kind : '')} onClick={onClick} disabled={disabled} title={title} data-testid={testid} style={style}>{children}</button>
);
export const Pill = ({ children, tone, title, testid }) => {
  const c = { ok: 'var(--ok-ink)', warn: 'var(--warn-ink)', bad: 'var(--bad-ink)' }[tone] || 'var(--muted)';
  return <span title={title} data-testid={testid} style={{ fontFamily: mono, fontSize: 10, fontWeight: 600, padding: '1px 7px', borderRadius: 10, border: '1px solid ' + c, color: c, whiteSpace: 'nowrap' }}>{children}</span>;
};
export const Tabs = ({ items, value, onChange, testid }) => (
  <div role="tablist" aria-label={tr('ws.a11y.sections')} style={{ display: 'flex', gap: 2, flexWrap: 'wrap' }} data-testid={testid}>
    {items.map(it => (
      <button key={it.id} type="button" role="tab" aria-selected={value === it.id} disabled={it.disabled} data-testid={(testid || 'tab') + '-' + it.id} onClick={() => onChange(it.id)}
        style={{ font: 'inherit', fontSize: 12, fontWeight: 600, padding: '5px 11px', borderRadius: 7, border: '1px solid ' + (value === it.id ? 'var(--accent)' : 'transparent'), background: value === it.id ? 'var(--accent-soft)' : 'transparent', color: it.disabled ? 'var(--dim)' : 'var(--text)', cursor: it.disabled ? 'default' : 'pointer' }}>
        {it.label}{it.count != null ? <span style={{ color: 'var(--muted)', fontFamily: mono, fontSize: 10.5, marginLeft: 6 }}>{it.count}</span> : null}
      </button>
    ))}
  </div>
);

/** A number cell that commits on blur / Enter and reverts on Escape. value null = empty. onCommit(number | null). */
export function NumCell({ value, onCommit, digits = 4, width = 62, disabled, title, testid, placeholder = '', blankOk = true, bad }) {
  const shown = value == null ? '' : fmtNum(value, { digits, min: 0 });
  const [draft, setDraft] = React.useState(null);
  const text = draft == null ? shown : draft;
  const commit = () => {
    if (draft == null) return;
    const t = draft.trim(); setDraft(null);
    if (t === '') { if (blankOk && value != null) onCommit(null); return; }
    const n = parseNum(t);
    if (Number.isFinite(n) && n !== value) onCommit(n); else if (!Number.isFinite(n)) onCommit(NaN);
  };
  return (
    <input value={text} disabled={disabled} title={title} data-testid={testid} placeholder={placeholder} inputMode="decimal" aria-invalid={bad ? 'true' : undefined}
      onChange={e => setDraft(e.target.value)} onBlur={commit}
      onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); else if (e.key === 'Escape') { setDraft(null); e.currentTarget.blur(); } }}
      style={{ ...S.input, ...S.num, width, ...(disabled ? { opacity: .55 } : null), ...(bad ? { borderColor: 'var(--accent)' } : null) }} />
  );
}
export function TextCell({ value, onCommit, width = 70, disabled, title, testid, placeholder = '', upper }) {
  const [draft, setDraft] = React.useState(null);
  const text = draft == null ? (value || '') : draft;
  const commit = () => { if (draft == null) return; const t = upper ? draft.trim().toUpperCase() : draft.trim(); setDraft(null); if (t !== (value || '')) onCommit(t); };
  return (
    <input value={text} disabled={disabled} title={title} data-testid={testid} placeholder={placeholder}
      onChange={e => setDraft(e.target.value)} onBlur={commit}
      onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); else if (e.key === 'Escape') { setDraft(null); e.currentTarget.blur(); } }}
      style={{ ...S.input, width }} />
  );
}
export const Check = ({ checked, onChange, disabled, title, testid }) => (
  <input type="checkbox" checked={!!checked} disabled={disabled} title={title} data-testid={testid} onChange={e => onChange(e.target.checked)} />
);
export const Sel = ({ value, onChange, options, width, disabled, testid, title, label }) => (
  <select aria-label={label} value={value} disabled={disabled} data-testid={testid} title={title} onChange={e => onChange(e.target.value)} style={{ ...S.input, width, padding: '3px 4px' }}>
    {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
  </select>
);

export const n0 = (x) => (x == null ? '—' : fmtNum(x, { digits: 0 }));
export const n1 = (x) => (x == null ? '—' : fmtNum(x, { digits: 1, min: 0 }));
export const n2 = (x) => (x == null ? '—' : fmtNum(x, { digits: 2, min: 0 }));
export const n3 = (x) => (x == null ? '—' : fmtNum(x, { digits: 3, min: 0 }));
export const money = (x, cur = '') => (x == null ? '—' : cur + fmtNum(x, { digits: 0 }));

/**
 * Save an edited project made by a c05 logic function: a change of the schedule goes through api.commit (undo snapshot, Spider source follows,
 * CPM re-solved), a change of feature data only through api.setExt. Returns { ok, error? }.
 */
export function saveProject(api, before, after, label) {
  const sched = after.activities !== before.activities || after.resources !== before.resources || after.spiderSource !== before.spiderSource || after.calendars !== before.calendars;
  if (sched) return api.commit(after, label);
  const keys = new Set([...Object.keys(before.ext || {}), ...Object.keys(after.ext || {})]);
  let ok = true;
  for (const k of keys) {
    const a = (before.ext || {})[k], b = (after.ext || {})[k];
    if (a === b) continue;
    ok = api.setExt(k, b == null ? null : b, label).ok !== false && ok;
  }
  return { ok };
}
