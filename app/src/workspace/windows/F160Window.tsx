// F160 Activity log (XLG-235, board 25): every add-in write and edit of this schedule, newest first (logic/activityLog.js over the undo timeline, the
// audit log and the scenarios; no store of its own). Filter by who and kind, pick a row for its field changes, Undo to here on a step of the live undo
// timeline (app.undoTo: Redo brings it back), Export log as CSV.
import React, { useMemo, useState } from 'react';
import type { CSSProperties } from 'react';
import { useAppRev, Btn } from './c08kit.tsx';
import { createAuditLog, auditUser } from '../../projects/auditLog.js';
import { activityRows, filterRows, counts, laterSteps, logCsv, KINDS } from '../logic/activityLog.js';
import { whenText } from '../logic/exportCenter.js';
import { addStrings } from '../../i18n/index.js';
import xlgrep from '../../i18n/ws/xlgrep.json' with { type: 'json' };
addStrings(xlgrep);

const LINE = '1px solid #D4D4D4';
const MUTED: CSSProperties = { fontSize: 11, color: 'var(--muted)' };
const TH: CSSProperties = { textAlign: 'left', padding: '3px 6px', borderBottom: LINE, background: 'var(--card)', fontSize: 11, position: 'sticky', top: 0 };
const TD: CSSProperties = { padding: '3px 6px', borderBottom: LINE, fontSize: 12, verticalAlign: 'top', overflowWrap: 'anywhere' };

interface ActivityChange {
  obj: string;
  field: string;
  before: string;
  after: string;
}

interface ActivityLogRow {
  id: string;
  at: string;
  user: string;
  kind: string;
  text: string;
  before: string;
  after: string;
  artefact: string;
  changes: ActivityChange[];
  undo?: number | null;
}

interface ActivityCounts {
  who: Map<string, number>;
  kind: Map<string, number>;
}

export interface F160WindowProps {
  api: {
    t: (key: string, params?: Record<string, unknown>) => string;
    role: () => string;
    app: {
      histProjectKey?: () => string | null;
      histFlush?: () => void;
      histRows?: () => unknown[];
      histInfo?: () => { cursor: number };
      scenarios?: unknown[];
      undoTo?: (idx: number) => boolean | void;
      downloadText?: (name: string, text: string, mime: string) => void;
      exportBase?: () => string;
    };
  };
  props?: { inHost?: boolean };
}

export default function F160Window({ api, props: given }: F160WindowProps) {
  const props = given || {};
  const t = api.t;
  const app = api.app;
  const rev = useAppRev(api);
  const [who, setWho] = useState('');
  const [kind, setKind] = useState('');
  const [sel, setSel] = useState<string | null>(null);
  const [ask, setAsk] = useState(false);
  const [msg, setMsg] = useState('');
  const project = app.histProjectKey ? app.histProjectKey() : null;
  const rows = useMemo<ActivityLogRow[]>(() => {
    if (app.histFlush) app.histFlush(); // the newest step's field changes reach the audit log first (as the F31 logbook does)
    // a file saved outside a schedule (no project) shows here too, as in F159
    const audit = (createAuditLog().list() as { project?: string }[]).filter((r) => !r.project || r.project === project);
    return (activityRows as unknown as (args: Record<string, unknown>) => ActivityLogRow[])({ steps: app.histRows ? app.histRows() : [], audit, scenarios: app.scenarios || [], me: auditUser() });
  }, [rev, project, msg]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = filterRows(rows, { who, kind }) as ActivityLogRow[];
  const c = counts(rows) as ActivityCounts;
  const row = rows.find((r) => r.id === sel) || null;
  const cursor = app.histInfo ? app.histInfo().cursor : 0;
  const canUndo = api.role() !== 'viewer';
  const undo = () => {
    if (!row || row.undo == null) return;
    const at = whenText(row.at);
    setAsk(false);
    if (app.undoTo && app.undoTo(row.undo) !== false) setMsg(t('ws.xlgrep.undone', { when: at }));
    setSel(null);
  };
  const csv = () => app.downloadText && app.downloadText((app.exportBase ? app.exportBase() : 'schedule') + '-activity-log.csv', logCsv(shown), 'text/csv');

  return (
    <div className="c4" data-testid="f160" data-help="F160" style={{ display: 'flex', flexDirection: 'column', gap: 8, height: '100%', minHeight: 0, ...(props.inHost ? { padding: 0 } : null) }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        <label style={{ fontSize: 12 }}>{t('ws.xlgrep.who')}{' '}
          <select value={who} onChange={(e) => setWho(e.target.value)} data-testid="f160-who">
            <option value="">{t('ws.xlgrep.everyone')}</option>
            {[...c.who].map(([u, n]) => <option key={u} value={u}>{(u || '—') + ' (' + n + ')'}</option>)}
          </select>
        </label>
        <label style={{ fontSize: 12 }}>{t('ws.xlgrep.kind')}{' '}
          <select value={kind} onChange={(e) => setKind(e.target.value)} data-testid="f160-kind">
            <option value="">{t('ws.xlgrep.every_kind')}</option>
            {(KINDS as string[]).map((k) => <option key={k} value={k}>{t('ws.xlgrep.k_' + k) + ' (' + (c.kind.get(k) || 0) + ')'}</option>)}
          </select>
        </label>
        <span data-testid="f160-count" style={MUTED}>{t('ws.xlgrep.n_events', { n: shown.length, m: rows.length })}</span>
        <Btn onClick={csv} disabled={!shown.length} data-testid="f160-csv">{t('ws.xlgrep.csv')}</Btn>
        {msg ? <span role="status" data-testid="f160-msg" style={{ fontSize: 12 }}>{msg}</span> : null}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, flex: 1, minHeight: 0 }}>
        <div style={{ flex: '3 1 380px', minWidth: 0, overflow: 'auto', maxHeight: '100%', border: LINE }}>
          {!rows.length ? <p style={{ ...MUTED, padding: 8 }} data-testid="f160-empty">{t('ws.xlgrep.empty_log')}</p>
            : !shown.length ? <p role="status" style={{ ...MUTED, padding: 8 }} data-testid="f160-nomatch">{t('ws.xlgrep.no_events')}</p> : (
            <table style={{ borderCollapse: 'collapse', width: '100%' }} data-testid="f160-table">
              <thead><tr>{['c_when', 'who', 'kind', 'c_event', 'c_before', 'c_after', 'c_artefact'].map((k) => <th key={k} scope="col" style={TH}>{t('ws.xlgrep.' + k)}</th>)}</tr></thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.id} aria-selected={r.id === sel} style={{ background: r.id === sel ? '#F0F0F0' : undefined }}>
                    <td style={{ ...TD, whiteSpace: 'nowrap' }}>{whenText(r.at)}</td>
                    <td style={TD}>{r.user}</td>
                    <td style={TD}>{t('ws.xlgrep.k_' + r.kind)}</td>
                    <td style={TD}><button type="button" onClick={() => { setSel(r.id); setAsk(false); }} data-testid={'f160-row-' + r.id} style={{ all: 'unset', cursor: 'pointer', textDecoration: 'underline dotted' }}>{r.text}</button></td>
                    <td style={TD}>{r.before}</td>
                    <td style={TD}>{r.after}</td>
                    <td style={TD}>{r.artefact}</td>
                  </tr>))}
              </tbody>
            </table>)}
        </div>
        <aside aria-label={t('ws.xlgrep.selected')} style={{ flex: '1 1 260px', minWidth: 0, display: 'grid', gap: 6, alignContent: 'start' }} data-testid="f160-detail">
          <b style={{ fontSize: 12 }}>{t('ws.xlgrep.selected')}</b>
          {!row ? <span style={MUTED}>{t('ws.xlgrep.pick')}</span> : <>
            <span style={{ fontSize: 12 }}><b>{t('ws.xlgrep.k_' + row.kind)}</b> · {whenText(row.at)} · {row.user}</span>
            <span style={{ fontSize: 12 }}>{row.text}</span>
            {row.changes.length ? (
              <table style={{ borderCollapse: 'collapse', width: '100%' }} data-testid="f160-changes">
                <thead><tr>{['c_obj', 'c_field', 'c_before', 'c_after'].map((k) => <th key={k} scope="col" style={TH}>{t('ws.xlgrep.' + k)}</th>)}</tr></thead>
                <tbody>{row.changes.slice(0, 200).map((x, i) => <tr key={i}><td style={TD}>{x.obj}</td><td style={TD}>{x.field}</td><td style={TD}>{x.before}</td><td style={TD}>{x.after}</td></tr>)}</tbody>
              </table>) : <span style={MUTED}>{row.artefact || t('ws.xlgrep.no_changes')}</span>}
            {row.undo == null ? <span style={MUTED}>{t('ws.xlgrep.no_undo')}</span>
              : !ask ? <Btn onClick={() => setAsk(true)} disabled={!canUndo} data-testid="f160-undo">{t('ws.xlgrep.undo_here')}</Btn>
                : <div role="alertdialog" aria-label={t('ws.xlgrep.undo_here')} style={{ border: LINE, borderRadius: 6, padding: 8, display: 'grid', gap: 6 }}>
                  <span style={{ fontSize: 12 }}>{t('ws.xlgrep.undo_ask', { n: laterSteps(row, cursor) })}</span>
                  <div style={{ display: 'flex', gap: 6 }}><Btn kind="primary" onClick={undo} data-testid="f160-undo-yes">{t('ws.xlgrep.undo_here')}</Btn><Btn onClick={() => setAsk(false)}>{t('ws.xlgrep.cancel')}</Btn></div>
                </div>}
          </>}
        </aside>
      </div>
    </div>
  );
}
