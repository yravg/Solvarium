// F31 Undo list and logbook. The undo table lists every labelled step (edit, calculation, import, accepted proposal) of the open version; a click
// selects a row and "Revert here" restores the state before it; Redo walks forward. The logbook shows who / when / object / field / before / after
// from the append-only audit trail (last N rows, N in this window), with a read-only link to the whole log. State: state/history.js.
import React, { useState } from 'react';
import type { ReactElement } from 'react';
import { tr } from '../../i18n/index.js';
import { useWatch, useAppRev, Btn, Chip, Sec, Tabs, hhmm, stamp } from './c08kit.tsx';
import RawAuditLogView from '../../views/AuditLogView.tsx';
const AuditLogView = RawAuditLogView as unknown as (props: { project: string; onClose: () => void }) => ReactElement | null;
import { restoreRows, normDepth } from '../logic/undoHistory.ts';
import { projectHash } from '../logic/refBooks.js';
import { keyActivate } from '../../util/keyActivate.ts';

const KIND_CHIP: Record<string, string> = { calc: 'warn', accept: 'good', alert: 'bad', import: 'na', edit: '', data: '' };

interface HistRow {
  id: string;
  index: number;
  label: string;
  kind: string;
  at: number;
  applied: boolean;
}

interface HistInfo {
  count: number;
  cursor: number;
  unsaved: number;
  canUndo: boolean;
  canRedo: boolean;
  label?: string;
  redoLabel?: string;
  cleared?: { steps: number } | null;
}

interface HistSnap {
  display?: string;
  before?: number | null;
  leveled?: { usage?: unknown; makespan?: number } | null;
  project?: unknown;
}

interface LogbookRow {
  at: number;
  user: string;
  obj: string;
  field: string;
  before: string;
  after: string;
  step: string;
}

export interface F31WindowProps {
  api: {
    t: (k: string, v?: Record<string, unknown>) => string;
    ext: (id: string) => { depth?: number; [k: string]: unknown } | null | undefined;
    setExt: (id: string, val: unknown, label?: string) => unknown;
    app: {
      state: { display?: string };
      _hist: { steps: { snap?: HistSnap }[] };
      leveled?: { usage?: unknown; makespan?: number } | null;
      project?: unknown;
      histInfo: () => HistInfo;
      histRows: () => HistRow[];
      histLogbook: (depth: number) => LogbookRow[];
      histProjectKey: () => string;
      undo: () => void;
      redo: () => void;
      undoTo: (index: number) => void;
      unit?: () => string;
      overloadCount: (o: { usage: unknown; makespan?: number }) => number;
      span?: (s: unknown) => number | null;
      curSchedule: () => unknown;
    };
  };
}

export default function F31Window({ api }: F31WindowProps) {
  const t = api.t, app = api.app;
  useAppRev(api);
  useWatch(() => { const i = app.histInfo(); return i.count + '|' + i.cursor + '|' + i.unsaved; });
  const info = app.histInfo(), rows = app.histRows();
  const [tab, setTab] = useState('undo');
  const [sel, setSel] = useState<number | null>(null);
  const [q, setQ] = useState('');
  const [kind, setKind] = useState('all');
  const [audit, setAudit] = useState(false);
  const rec = api.ext('F31') || {}, depth = (rec.depth || 0) > 0 ? rec.depth! : 200;
  const unit = app.unit ? app.unit() : 'wd';
  const shown = rows.filter(r => (kind === 'all' || r.kind === kind) && (!q || r.label.toLowerCase().includes(q.toLowerCase())));
  const stepOf = (r: HistRow) => app._hist.steps[r.index];
  const restores = (r: HistRow) => { const s = stepOf(r).snap; return s && s.before != null ? (s.display === 'airl' ? t('ws.undo.levelled') : 'CPM') + ' ' + s.before + ' ' + unit : ''; };
  const selRow = rows.find(r => r.index === sel);
  const revert = () => { if (selRow) { app.undoTo(selRow.index); setSel(null); } };
  const total = rows.length, kinds = ['all', 'edit', 'calc', 'accept', 'alert', 'import'];
  const log = tab === 'log' ? app.histLogbook(depth) : [];
  const setDepth = (v: string | number) => { api.setExt('F31', { ...rec, depth: normDepth(v) }, t('ws.undo.depth_label')); };
  const proj = app.histProjectKey();
  // what restoring the selected step brings back, next to the live state (display, finish, overloaded days, logic hash)
  const facts = (o: HistSnap) => { let over: number | null = null; try { if (o.leveled && o.leveled.usage) over = app.overloadCount({ usage: o.leveled.usage, makespan: o.leveled.makespan }); } catch { over = null; } return { display: o.display === 'airl' ? t('ws.undo.levelled') : 'CPM', finish: o.before != null ? o.before + ' ' + unit : null, overloaded: over, logic: o.project ? (projectHash(o.project) as string) : null }; };
  const checkRows = selRow && stepOf(selRow).snap ? restoreRows(facts(stepOf(selRow).snap!), facts({ display: app.state.display, before: app.span ? app.span(app.curSchedule()) : null, leveled: app.leveled, project: app.project })) : [];

  return (
    <div className="c4" data-testid="f31">
      <div className="c4-head">
        <span className="c4-title">{t('ws.undo.title')}</span>
        <span className="c4-sub" data-testid="f31-count">{t('ws.undo.held', { n: info.count })}{' · '}<span data-testid="f31-used">{t('ws.undo.used', { n: info.count, d: depth })}</span>{info.unsaved ? ' · ' + t('ws.undo.unsaved', { n: info.unsaved }) : ''}</span>
        <span className="c4-grow" />
        <Btn onClick={() => app.undo()} disabled={!info.canUndo} data-testid="f31-undo" title="Ctrl+Z · Alt+Backspace">{t('ws.undo.undo')}{info.label ? ' · ' + info.label : ''}</Btn>
        <Btn onClick={() => app.redo()} disabled={!info.canRedo} data-testid="f31-redo" title="Ctrl+Y">{t('ws.undo.redo')}{info.redoLabel ? ' · ' + info.redoLabel : ''}</Btn>
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ v: 'undo', label: t('ws.undo.tab_undo') }, { v: 'log', label: t('ws.undo.tab_log') }]} />
      <div className="c4-body">
        {info.cleared && !info.count ? <div className="c8-banner" data-testid="f31-cleared">{t('ws.undo.cleared', { n: info.cleared.steps })}</div> : null}
        {tab === 'undo' ? (
          <>
            <div className="c8-bar">
              <input type="search" value={q} placeholder={t('ws.undo.filter')} aria-label={t('ws.undo.filter')} onChange={e => setQ(e.target.value)} data-testid="f31-filter" />
              {kinds.map(k => <button key={k} type="button" className={'c4-btn' + (kind === k ? ' primary' : '')} onClick={() => setKind(k)} data-testid={'f31-kind-' + k}>{t('ws.undo.k_' + k)}{k === 'all' ? ' ' + total : ''}</button>)}
            </div>
            {selRow ? (
              <div className="c8-banner" data-testid="f31-banner">
                <b>{t('ws.undo.row', { n: rows.length - rows.indexOf(selRow) })}</b>
                <span>{t('ws.undo.revert_note', { label: selRow.label, from: selRow.index + 1, to: total, n: total - selRow.index })}</span>
                <span className="c4-grow" />
                <Btn kind="primary" onClick={revert} data-testid="f31-revert">{t('ws.undo.revert')}</Btn>
                <Btn onClick={() => setSel(null)}>{t('ws.undo.clear_sel')}</Btn>
              </div>
            ) : null}
            {checkRows.length ? (
              <table className="c4-tbl" data-testid="f31-check" style={{ marginBottom: 6 }}>
                <thead><tr><th>{t('ws.undo.check')}</th><th>{t('ws.undo.check_then')}</th><th>{t('ws.undo.check_now')}</th><th aria-label={tr('ws.au.col_actions')} /></tr></thead>
                <tbody>{checkRows.map(r => <tr key={r.key} data-testid={'f31-check-' + r.key}><td>{t('ws.undo.check_' + r.key)}</td><td className="c4-mono">{r.then}</td><td className="c4-mono">{r.now}</td><td>{r.same ? <Chip kind="good">{t('ws.undo.check_same')}</Chip> : <Chip kind="na">{t('ws.undo.check_diff')}</Chip>}</td></tr>)}</tbody>
              </table>
            ) : null}
            <div className="c8-scroll" style={{ flex: 1, minHeight: 120 }}>
              <table className="c4-tbl" data-testid="f31-table">
                <thead><tr><th className="n">#</th><th>{t('ws.undo.step')}</th><th>{t('ws.undo.kind')}</th><th>{t('ws.undo.time')}</th><th>{t('ws.undo.restores')}</th></tr></thead>
                <tbody>
                  {shown.map(r => (
                    <tr key={r.id} className={'c8-click' + (r.applied ? '' : ' c8-off') + (sel === r.index ? ' c8-sel' : '')} onClick={() => setSel(sel === r.index ? null : r.index)} data-testid={'f31-row-' + (r.index + 1)} tabIndex={0} onKeyDown={keyActivate(() => setSel(sel === r.index ? null : r.index))} aria-selected={sel === r.index}>
                      <td className="n">{r.index + 1}</td><td className="c8-lbl"><b>{r.label}</b></td>
                      <td><Chip kind={KIND_CHIP[r.kind]}>{t('ws.undo.k_' + r.kind)}</Chip></td><td className="c4-mono">{hhmm(r.at)}</td><td className="c4-muted">{restores(r)}</td>
                    </tr>
                  ))}
                  {!shown.length ? <tr><td colSpan={5} className="c4-muted" data-testid="f31-empty">{t('ws.undo.none')}</td></tr> : null}
                </tbody>
              </table>
            </div>
            <Sec title={t('ws.undo.switch_title')} kind="warn" testid="f31-switch">
              <div className="c4-note">{t('ws.undo.switch_note', { n: info.count, unsaved: info.unsaved })}</div>
            </Sec>
          </>
        ) : (
          <>
            <div className="c8-bar">
              <label className="c4-sub" htmlFor="f31-depth">{t('ws.undo.depth')}</label>
              <input id="f31-depth" type="number" min="1" max="100000" defaultValue={depth} key={depth} onBlur={e => { if (+e.target.value !== depth) setDepth(e.target.value); }} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} style={{ width: 80 }} data-testid="f31-depth" />
              <span className="c4-sub">{t('ws.undo.depth_note')}</span>
              <span className="c4-grow" />
              <Btn onClick={() => setAudit(true)} data-testid="f31-audit">{t('ws.undo.audit')}</Btn>
            </div>
            <div className="c8-scroll" style={{ flex: 1, minHeight: 120 }}>
              <table className="c4-tbl" data-testid="f31-log">
                <thead><tr><th>{t('ws.undo.time')}</th><th>{t('ws.undo.user')}</th><th>{t('ws.undo.object')}</th><th>{t('ws.undo.field')}</th><th>{t('ws.undo.before')}</th><th>{t('ws.undo.after')}</th><th>{t('ws.undo.step')}</th></tr></thead>
                <tbody>
                  {log.map((r, i) => (
                    <tr key={i} data-testid="f31-log-row"><td className="c4-mono">{stamp(r.at)}</td><td>{r.user}</td><td className="c4-mono">{r.obj}</td><td>{r.field}</td><td className="c4-muted">{r.before}</td><td><b>{r.after}</b></td><td className="c4-muted">{r.step}</td></tr>
                  ))}
                  {!log.length ? <tr><td colSpan={7} className="c4-muted">{t('ws.undo.log_none')}</td></tr> : null}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
      {audit ? <AuditLogView project={proj} onClose={() => setAudit(false)} /> : null}
    </div>
  );
}
