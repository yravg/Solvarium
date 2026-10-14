// The command palette (F28 SP-17-02): one search box over every command of the registry (built-ins, every feature screen, the View
// menu, the main views, saved projects). Each row shows the command, its menu path and its shortcut; Enter runs, Esc closes; a
// command that cannot run stays visible and greyed with the reason. Empty query: recent screens and a few suggestions.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { tr } from '../../i18n/index.js';
import { G } from '../shell/glyphs.jsx';
import { searchPalette, stateOf } from '../logic/commands.js';
import { effectiveKeys, formatCombo } from '../logic/keys.js';

const SUGGEST = ['goto', 'find', 'cpm', 'level', 'save-version', 'hotkeys', 'focus-mode', 'undo'];

function Mark({ text, q }) {
  const t = String(text), i = q ? t.toLowerCase().indexOf(q.toLowerCase().split(/\s+/)[0]) : -1;
  if (i < 0 || !q.trim()) return t;
  const n = q.toLowerCase().split(/\s+/)[0].length;
  return <>{t.slice(0, i)}<mark>{t.slice(i, i + n)}</mark>{t.slice(i + n)}</>;
}

export default function Palette({ cmds, app, keymap, platform, onClose }) {
  const [q, setQ] = useState('');
  const [at, setAt] = useState(0);
  const [flash, setFlash] = useState('');
  const inp = useRef(null), list = useRef(null);
  useEffect(() => { if (inp.current) inp.current.focus(); }, []);
  const role = (app.wsRole && app.wsRole()) || 'planner';

  const rows = useMemo(() => {
    if (q.trim()) return searchPalette(cmds, q, platform, app.project);
    const byId = new Map(cmds.map(c => [c.id, c]));
    const recent = (app.wsRecent ? app.wsRecent() : []).map(id => byId.get('open:' + id)).filter(Boolean).slice(0, 5);
    const sug = SUGGEST.map(id => byId.get(id)).filter(Boolean);
    return [...recent.map(cmd => ({ cmd, head: tr('ws.pal.recent') })), ...sug.map(cmd => ({ cmd, head: tr('ws.pal.suggested') }))].filter((r, i, a) => a.findIndex(x => x.cmd === r.cmd) === i);
  }, [q, cmds, platform, app.project]);
  useEffect(() => { setAt(0); setFlash(''); }, [q]);
  useEffect(() => { const el = list.current && list.current.querySelector('[data-at="1"]'); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' }); }, [at, rows]);

  const run = (cmd) => {
    if (!cmd) return;
    const st = stateOf(cmd, app);
    if (!st.ok) { setFlash(st.reason); return; }
    onClose();
    if (cmd.run) setTimeout(() => cmd.run(app), 0); // after the palette unmounted, so a command that opens a window or an overlay keeps focus
  };
  const onKey = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setAt(a => Math.min(rows.length - 1, a + 1)); } else if (e.key === 'ArrowUp') { e.preventDefault(); setAt(a => Math.max(0, a - 1)); } else if (e.key === 'Enter') { e.preventDefault(); run(rows[at] && rows[at].cmd); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); }
  };
  const nCmd = cmds.length;
  let lastHead = null;
  return (
    <div className="wq-scrim" data-testid="wq-palette-scrim" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="wq-pal" role="dialog" aria-modal="true" aria-label={tr('ws.pal.title')} data-testid="wq-palette" onKeyDown={onKey}>
        <div className="wq-pal-top">
          <span className="wq-pal-ico" aria-hidden="true">&#9906;</span>
          <input ref={inp} value={q} onChange={e => setQ(e.target.value)} placeholder={tr('ws.pal.placeholder')} aria-label={tr('ws.pal.placeholder')} data-testid="wq-palette-input" role="combobox" aria-expanded="true" aria-controls="wq-pal-list" aria-activedescendant={rows[at] ? 'wq-pal-' + at : undefined} />
          <span className="wq-pal-role" data-testid="wq-palette-role">{tr('ws.pal.role_' + role)}</span>
          <kbd>Esc</kbd>
        </div>
        <div className="wq-pal-list" id="wq-pal-list" role="listbox" ref={list} data-testid="wq-palette-list">
          {rows.length === 0 ? <div className="wq-pal-empty" data-testid="wq-palette-none">{tr('ws.pal.none', { q })}</div> : null}
          {rows.map((r, i) => {
            const c = r.cmd, st = stateOf(c, app), keys = effectiveKeys(c, keymap);
            const head = r.head && r.head !== lastHead ? r.head : null; lastHead = r.head || lastHead;
            return (
              <React.Fragment key={c.id}>
                {head ? <div className="wq-pal-head">{head}</div> : null}
                <div id={'wq-pal-' + i} role="option" aria-selected={i === at ? 'true' : 'false'} aria-disabled={st.ok ? undefined : 'true'} data-tip={c.lock ? c.lock.tip : undefined} data-at={i === at ? '1' : '0'} data-testid={'wq-pal-row-' + c.id}
                  className={'wq-pal-row' + (i === at ? ' at' : '') + (st.ok ? '' : ' off')} onMouseMove={() => setAt(i)} onClick={() => run(c)}>
                  <span className="nm"><Mark text={c.label} q={q} /></span>
                  <span className="path">{c.groupLabel}</span>
                  <span className="sp" />
                  {c.lock ? <span className="lockw" data-testid={'wq-pal-lock-' + c.id} title={c.lock.tip}><G n="lock" s={10} />{c.lock.tag}</span> : null}
                  {!st.ok ? <span className="why" data-testid={'wq-pal-why-' + c.id}>{st.reason}</span> : null}
                  {keys.slice(0, 2).map(k => <kbd key={k}>{formatCombo(k, platform)}</kbd>)}
                </div>
              </React.Fragment>
            );
          })}
        </div>
        <div className="wq-pal-foot">
          <span><kbd>&uarr;</kbd><kbd>&darr;</kbd> {tr('ws.pal.move')}</span><span><kbd>Enter</kbd> {tr('ws.pal.run')}</span><span><kbd>Esc</kbd> {tr('ws.pal.close')}</span>
          <span className="sp" />
          {flash ? <span className="flash" role="status" data-testid="wq-palette-flash">{flash}</span> : null}
          <span data-testid="wq-palette-count">{q.trim() ? tr('ws.pal.n_of', { n: rows.length, m: nCmd }) : tr('ws.pal.n_cmds', { n: nCmd })}</span>
        </div>
      </div>
    </div>
  );
}
