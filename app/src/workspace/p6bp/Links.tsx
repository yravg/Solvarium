// Predecessors and Successors (P6BP-060..070). Relationships reuses this with the relationships column set.
import React, { useState } from 'react';
import type { CSSProperties } from 'react';
import { addStrings } from '../../i18n/index.ts';
import pack from '../../i18n/ws/p6bp3.json' with { type: 'json' };
import Grid from './Grid.tsx';
import type { GridFieldSpec } from './Grid.tsx';
import { linkRows, editRelation, assignRelation, removeRelation, assignGroups } from './links.ts';
import Confirm from './Confirm.tsx';

addStrings(pack);

export interface LinksProps {
  api: Record<string, any>;
  side?: 'pred' | 'succ';
  gridId?: string;
  prefKey?: string;
  testId?: string;
}

const bar: CSSProperties = { display: 'flex', gap: 6, alignItems: 'center', marginBottom: 6, flexWrap: 'wrap' };
const TYPES = ['FS', 'SS', 'FF', 'SF'];

function useAct(api: Record<string, any>) {
  const project = (api.project && api.project()) || { activities: [] };
  const ids: string[] = api.selection ? api.selection() : [];
  const act = ids.length === 1 ? (project.activities || []).find((a: any) => a.id === ids[0]) || null : null;
  return { project, act, locked: !act || api.role() === 'viewer' };
}

interface AssignDialogProps {
  api: Record<string, any>;
  project: Record<string, any>;
  act: Record<string, any>;
  side: 'pred' | 'succ';
  commit: (r: any, label: string) => any;
  onClose: () => void;
}

function AssignDialog({ api, project, act, side, commit, onClose }: AssignDialogProps) {
  const t = api.t;
  const [q, setQ] = useState('');
  const [sel, setSel] = useState('');
  const groups = assignGroups(project, { q, skip: act.id });
  const title = t(side === 'succ' ? 'ws.p6bp3.assign_succ' : 'ws.p6bp3.assign_pred');
  const go = () => {
    if (!sel) return;
    const pred = side === 'succ' ? act.id : sel;
    const succ = side === 'succ' ? sel : act.id;
    commit(assignRelation(project, pred, succ), t('ws.p6bp3.commit_addlink'));
  };
  return (
    <div role="dialog" aria-modal="true" aria-label={title} style={{ border: '1px solid var(--line)', background: 'var(--panel)', color: 'var(--text)', padding: 8, marginTop: 8 }}>
      <div style={bar}>
        <label style={{ fontSize: 12, fontFamily: 'var(--font-sans)' }}>
          {t('ws.p6bp3.display')}
          <select aria-label={t('ws.p6bp3.display')} defaultValue="all">
            <option value="all">{t('ws.p6bp3.all_act')}</option>
          </select>
        </label>
        <input aria-label={t('ws.p6bp3.search')} placeholder={t('ws.p6bp3.search')} value={q} onChange={e => setQ(e.target.value)} />
      </div>
      {groups.map(g => (
        <div key={g.wbs || 'w'}>
          <div style={{ fontWeight: 600, fontSize: 11, fontFamily: 'var(--font-mono)', color: 'var(--muted)' }}>{g.wbs || t('ws.p6bp3.wbs')}</div>
          <table style={{ borderCollapse: 'collapse', width: '100%' }}>
            <thead><tr><th scope="col">{t('ws.p6bp3.act_id')}</th><th scope="col">{t('ws.p6bp3.act_name')}</th></tr></thead>
            <tbody>
              {g.rows.map(r => (
                <tr key={r.id} aria-selected={sel === r.id} tabIndex={0} onClick={() => setSel(r.id)} onKeyDown={e => { if (e.key === 'Enter') setSel(r.id); }} style={{ background: sel === r.id ? 'var(--accent-soft)' : 'transparent' }}>
                  <td>{r.id}</td>
                  <td>{r.name}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
      <div style={bar}>
        <button type="button" className="btn sm" disabled={!sel} onClick={go}>{t('ws.p6bp3.assign')}</button>
        <button type="button" className="btn sm" onClick={onClose}>{t('ws.p6bp3.close')}</button>
      </div>
    </div>
  );
}

export default function Links({ api, side = 'pred', gridId, prefKey, testId }: LinksProps) {
  const t = api.t;
  const which = side === 'succ' ? 'successors' : 'predecessors';
  const catalogue = gridId || which;
  const { project, act, locked } = useAct(api);
  const [picked, setPicked] = useState<string | null>(null);
  const [dlg, setDlg] = useState(false);
  const [ask, setAsk] = useState<string | false>(false);
  const [note, setNote] = useState('');
  const raw = act ? linkRows(project, act.id, side === 'succ' ? 'succ' : 'pred', api.cpm ? api.cpm() : null) : [];
  const rows = raw.map(r => ({ ...r, key: r.pred + '>' + r.succ + ':' + r.type }));
  const row = rows.find(r => r.key === picked) || null;
  const yn = (v: boolean) => (v ? t('ws.p6bp3.yes') : t('ws.p6bp3.no'));
  const commit = (r: any, label: string) => {
    if (!r || r.error) { const e = (r && r.error) || ''; setNote(e); if (e) api.toast(e); return null; }
    const c = api.commit(r.project, label);
    if (!c || !c.ok) { const e = (c && c.error) || ''; setNote(e); if (e) api.toast(e); return null; }
    setNote('');
    return r;
  };
  const fields: Record<string, GridFieldSpec> = {
    actId: { get: r => r.actId },
    actName: { get: r => r.actName },
    type: {
      get: r => r.type,
      options: TYPES.map(v => ({ value: v, label: v })),
      set: (r, v) => { const out = commit(editRelation(project, r.pred, r.succ, r.type, { type: v }), t('ws.p6bp3.commit_link')); if (out) setPicked(r.pred + '>' + r.succ + ':' + v); },
    },
    lag: { get: r => r.lag, set: (r, v) => commit(editRelation(project, r.pred, r.succ, r.type, { lag: v }), t('ws.p6bp3.commit_link')) },
    status: { get: r => r.status },
    primaryRes: { get: r => r.primaryRes },
    resName: { get: r => r.resName },
    projId: { get: r => r.projId },
    wbs: { get: r => r.wbs },
    start: { get: r => r.start },
    finish: { get: r => r.finish },
    origDur: { get: r => r.origDur },
    remDur: { get: r => r.remDur },
    float: { get: r => r.float },
    freeFloat: { get: r => r.freeFloat },
    pct: { get: r => r.pct },
    driving: { get: r => yn(r.driving) },
    critical: { get: r => yn(r.critical) },
  };
  return (
    <div data-testid={testId || ('p6bp-' + which)}>
      {!act ? <p role="status">{t('ws.p6bp3.need_one')}</p> : null}
      <div role="toolbar" aria-label={t('ws.p6bp3.grid_' + which)} style={bar}>
        <button type="button" className="btn sm" disabled={locked} onClick={() => setDlg(true)}>{t('ws.p6bp3.assign')}</button>
        <button type="button" className="btn sm" disabled={locked || !row} data-testid="p6bp-link-remove" onClick={() => setAsk('links.remove')}>{t('ws.p6bp3.remove')}</button>
        <button type="button" className="btn sm" disabled={!row} onClick={() => row && api.select([row.actId])}>{t('ws.p6bp3.goto')}</button>
      </div>
      <Grid api={api} gridId={catalogue} prefKey={prefKey || catalogue} menuKey={'ws.p6bp3.grid_' + which} rows={rows} fields={fields} picked={picked} onPick={setPicked} disabled={locked} testId={(testId || ('p6bp-' + which)) + '-grid'} />
      {note ? <p role="status">{note}</p> : null}
      {dlg && act ? <AssignDialog api={api} project={project} act={act} side={side === 'succ' ? 'succ' : 'pred'} commit={commit} onClose={() => setDlg(false)} /> : null}
      {ask && row ? <Confirm action={ask} onAnswer={(yes) => { setAsk(false); if (yes && commit(removeRelation(project, row.pred, row.succ, row.type), t('ws.p6bp3.commit_unlink'))) setPicked(null); }} /> : null}
    </div>
  );
}
