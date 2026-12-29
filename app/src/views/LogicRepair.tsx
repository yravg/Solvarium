import type { CSSProperties } from 'react';
import React from 'react';
import { tr } from '../i18n/index.js';
import { keyActivate } from '../util/keyActivate.js';

export interface LogicScore {
  openStarts: number;
  openEnds: number;
  continuousLongestPath?: boolean;
  longestPath: unknown[];
}

export interface LogicLink {
  from: string;
  type: string;
  to: string;
  rule?: string;
}

export interface LogicPass {
  links: LogicLink[];
  score?: LogicScore | null;
  reviewed?: boolean;
  note?: string;
}

export interface LogicRepairState {
  detect?: { openEnds: number; total: number } | null;
  depth: number;
  passes: number;
  running?: boolean;
  progress?: number;
  error?: string;
  before?: LogicScore | null;
  sel: number;
  result?: { passes: LogicPass[]; best: number } | null;
}

export interface LogicRepairApp {
  logicSet: (patch: Partial<LogicRepairState>) => void;
  logicRun: () => void;
  logicClose: () => void;
  logicSave: () => void;
}

export interface LogicRepairProps {
  L: LogicRepairState;
  app: LogicRepairApp;
}

const mono = 'var(--font-mono)';
const cell: CSSProperties = { fontFamily: mono, fontSize: 11 };

// AI logic repair dialog (T-23-13): pick depth and passes, generate, compare passes, then Save or try again.
// Nothing changes in the schedule until Save.
export default function LogicRepair({ L, app }: LogicRepairProps) {
  const r = L.result, p = r && r.passes[L.sel];
  const stat = (s?: LogicScore | null) => (s ? `${s.openStarts + s.openEnds} · ${s.continuousLongestPath ? s.longestPath.length : 0}` : '—');
  return (
    <div role="dialog" aria-modal="true" data-testid="logic-repair" style={{ position: 'fixed', inset: 0, zIndex: 410, background: 'rgba(20,51,44,.35)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ width: 520, maxWidth: 'calc(100vw - 32px)', maxHeight: '85vh', overflow: 'auto', background: 'var(--panel)', border: '1px solid var(--line-2)', borderRadius: 10, color: 'var(--text)', padding: 16 }}>
        <div style={{ fontFamily: mono, fontSize: 9.5, letterSpacing: '.12em', color: 'var(--muted)' }}>{tr('logic.title')}</div>
        <div style={{ fontSize: 12, margin: '6px 0 10px' }}>{tr('logic.banner')} {L.detect ? `(${L.detect.openEnds} / ${L.detect.total})` : ''}</div>
        <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
          <label style={cell}>{tr('logic.depth')} <select data-testid="logic-depth" value={L.depth} disabled={L.running} onChange={e => app.logicSet({ depth: +e.target.value })}>{[1, 2, 3].map(n => <option key={n} value={n}>{n}</option>)}</select></label>
          <label style={cell}>{tr('logic.passes')} <input data-testid="logic-passes" type="number" min="1" max="20" value={L.passes} disabled={L.running} onChange={e => app.logicSet({ passes: Math.max(1, Math.min(20, +e.target.value || 1)) })} style={{ width: 50 }} /></label>
          <button className="btn sm" data-testid="logic-run" disabled={L.running} onClick={app.logicRun}>{r ? tr('logic.again') : tr('logic.run')}</button>
          {L.running ? <span style={cell}>{L.progress || 0}/{L.passes}</span> : null}
        </div>
        {L.error ? <div style={{ color: 'var(--bad-ink)', fontSize: 11, marginTop: 8 }}>{L.error}</div> : null}
        {r ? (
          <div data-testid="logic-result" style={{ marginTop: 12 }}>
            <div style={{ ...cell, color: 'var(--muted)' }}>open ends · longest path length</div>
            <div style={cell}>{tr('logic.before')}: {stat(L.before)}</div>
            {r.passes.map((x, i) => (
              <div key={i} onClick={() => app.logicSet({ sel: i })} style={{ ...cell, cursor: 'pointer', padding: '2px 4px', background: i === L.sel ? '#EBEBEB' : 'transparent' }} role="button" tabIndex={0} onKeyDown={keyActivate(() => app.logicSet({ sel: i }))}>
                #{i + 1}{i === r.best ? ' ★' : ''} · {x.links.length} links · {stat(x.score)}{x.reviewed ? ' · AI' : ''}{x.note ? ' · ' + x.note : ''}
              </div>
            ))}
            {p ? <div style={{ ...cell, marginTop: 6, maxHeight: 140, overflow: 'auto' }}>{p.links.slice(0, 60).map((l, i) => <div key={i}>{l.from} →{l.type} {l.to} <span style={{ color: 'var(--muted)' }}>{l.rule}</span></div>)}</div> : null}
          </div>
        ) : null}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 14 }}>
          <button className="btn sm ghost" data-testid="logic-discard" onClick={app.logicClose}>{tr('logic.discard')}</button>
          <button className="btn sm" data-testid="logic-save" disabled={!p || L.running} onClick={app.logicSave}>{tr('logic.save')}</button>
        </div>
      </div>
    </div>
  );
}
