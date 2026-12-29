// E-03: "Delete to fit the edition cap". Opened from the read-only banner.
import React from 'react';
import { createPortal } from 'react-dom';
import { tr } from '../../i18n/index.ts';
import { readEdition, isMilestone } from '../logic/editions.js';
import { G as RawG } from './glyphs.jsx';
import { capState, fitRows, pickIds, fitPlan, fitReady, isBig } from '../logic/capFit.js';

const G = RawG as unknown as (props: { n: string; s?: number; cls?: string; style?: any }) => React.ReactElement | null;

export interface CapFitDialogProps {
  app: any;
  onClose: () => void;
}

interface CapFitRow {
  id: string;
  name: string;
  milestone?: boolean;
  status: string;
  links: number;
}

export default function CapFitDialog({ app, onClose }: CapFitDialogProps) {
  const project = app.project, onlyWork = readEdition(globalThis.localStorage).countMilestones === false;
  const st = React.useMemo(() => capState(readEdition(globalThis.localStorage), project), [project, onlyWork]);
  const [loaded, setLoaded] = React.useState<boolean>(() => !isBig(project));
  React.useEffect(() => { if (loaded) return undefined; const t = setTimeout(() => setLoaded(true), 0); return () => clearTimeout(t); }, [loaded]);
  const rows = React.useMemo(() => (loaded ? (fitRows(project) as CapFitRow[]) : []), [project, loaded]);
  const [sel, setSel] = React.useState<Set<string>>(() => new Set());
  const [err, setErr] = React.useState('');
  const first = React.useRef<HTMLButtonElement | null>(null);
  React.useEffect(() => { if (loaded && first.current) first.current.focus(); }, [loaded]);
  React.useEffect(() => {
    const esc = (e: KeyboardEvent): void => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); onClose(); } };
    window.addEventListener('keydown', esc, true);
    return () => window.removeEventListener('keydown', esc, true);
  }, []);
  const plan = React.useMemo(() => (loaded ? fitPlan(project, [...sel]) : { removed: 0, linksGone: 0, project: null }), [project, sel, loaded]);
  const msIds = React.useMemo(() => new Set<string>(project.activities.filter(isMilestone).map((a: { id: string }) => a.id)), [project]);
  const counted = onlyWork ? [...sel].filter((id) => !msIds.has(id)).length : sel.size;
  const { ready: fits, need } = fitReady(st, counted), ready = fits && loaded;
  const toggle = (id: string): void => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const pick = (kind: string): void => setSel(new Set(pickIds(project, kind, st.mustDelete, onlyWork)));
  const go = (): void => {
    const r = app.wsCommit(plan.project, tr('ws.cap.label', { n: plan.removed }));
    if (r && r.ok) { onClose(); return; }
    setErr(tr('ws.cap.failed') + (r && r.error ? ' ' + r.error : ''));
  };
  const status = (s: string): string => tr('ws.cap.st_' + (s === 'NotStart' ? 'notstart' : s === 'Active' ? 'active' : 'done'));
  return createPortal(
    <div className="ws-modal-scrim" data-testid="cap-fit-scrim">
      <div className="ws-modal ws-cap" role="dialog" aria-modal="true" aria-labelledby="cap-fit-title" data-testid="cap-fit">
        <div className="ws-cap-hd"><h3 id="cap-fit-title">{tr('ws.cap.title')}</h3><span className="ws-cap-proj">{project.name}</span>
          <button type="button" className="ws-cap-x" aria-label={tr('ws.cap.close')} data-testid="cap-close" onClick={onClose}><G n="close" s={14} /></button></div>
        <div className="ws-cap-kpis">
          <div><span>{tr('ws.cap.k_acts')}</span><b data-testid="cap-k-acts">{st.count}</b></div>
          <div><span>{tr('ws.cap.k_cap')}</span><b>{st.cap}</b></div>
          <div><span>{tr('ws.cap.k_must')}</span><b data-testid="cap-k-must">{st.mustDelete}</b></div>
          <div><span>{tr('ws.cap.k_sel')}</span><b data-testid="cap-k-sel">{tr('ws.cap.sel_of', { n: counted, m: st.mustDelete })}</b></div>
        </div>
        <div className={'ws-cap-bar' + (ready ? ' ok' : '')} role="progressbar" aria-label={tr('ws.cap.bar')} aria-valuemin={0} aria-valuemax={st.mustDelete} aria-valuenow={Math.min(counted, st.mustDelete)}>
          <i style={{ width: Math.min(100, st.mustDelete ? (counted / st.mustDelete) * 100 : 0) + '%' }} />
        </div>
        <p className="ws-cap-note" data-testid="cap-need">{need ? tr('ws.cap.need', { n: need }) : tr('ws.cap.enough')} {onlyWork ? tr('ws.cap.ms_off', { n: st.milestones }) : tr('ws.cap.ms', { n: st.milestones, m: st.count })}</p>
        <div className="ws-cap-picks">
          <span>{tr('ws.cap.pick')}</span>
          <button type="button" className="btn sm" ref={first} disabled={!loaded} data-testid="cap-pick-last" onClick={() => pick('last')}>{tr('ws.cap.p_last', { n: st.mustDelete })}</button>
          <button type="button" className="btn sm" disabled={!loaded} data-testid="cap-pick-notstarted" onClick={() => pick('notStarted')}>{tr('ws.cap.p_notstarted')}</button>
          <button type="button" className="btn sm" disabled={!loaded} data-testid="cap-pick-nopreds" onClick={() => pick('noPreds')}>{tr('ws.cap.p_nopreds')}</button>
          <button type="button" className="btn sm ghost" data-testid="cap-pick-clear" onClick={() => setSel(new Set())}>{tr('ws.cap.clear')}</button>
        </div>
        <div className="ws-cap-list" aria-busy={loaded ? undefined : 'true'}>
          {loaded ? null : <div className="ws-cap-skel" role="status" data-testid="cap-skeleton"><i /><i /><i /><span>{tr('ws.cap.counting')}</span></div>}
          <table aria-label={tr('ws.cap.list')}>
            <thead><tr><th><span className="sr-only">{tr('ws.cap.del')}</span></th><th>ID</th><th>{tr('ws.cap.c_act')}</th><th>{tr('ws.cap.c_status')}</th><th>{tr('ws.cap.c_links')}</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className={sel.has(r.id) ? 'sel' : ''}>
                  <td><input type="checkbox" checked={sel.has(r.id)} onChange={() => toggle(r.id)} aria-label={tr('ws.cap.del_id', { id: r.id })} data-testid={'cap-row-' + r.id} /></td>
                  <td className="m">{r.id}</td><td>{r.name}{r.milestone ? ' (' + tr('ws.cap.milestone') + ')' : ''}</td><td><span className={'ws-cap-pill ' + r.status}>{status(r.status)}</span></td><td className="n">{r.links}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="ws-cap-note ws-cap-info" role="note" data-testid="cap-impact">{loaded ? <><G n="info" s={14} /><span>{tr('ws.cap.impact', { n: plan.removed, l: plan.linksGone })}</span></> : ''}</p>
        {err ? <p className="ws-cap-err" role="alert" data-testid="cap-err"><G n="close" s={13} /><span>{err} {tr('ws.cap.unchanged')}</span></p> : null}
        <div className="acts">
          <span className="ws-cap-why" data-testid="cap-why">{ready ? '' : tr('ws.cap.need_more', { n: need })}</span>
          <button type="button" className="btn" data-testid="cap-cancel" onClick={onClose}>{tr('ws.un.cancel')}</button>
          <button type="button" className="btn" data-testid="cap-edition" onClick={() => { onClose(); app.wsOpen('F37'); }}>{tr('ws.cap.edition')}</button>
          <button type="button" className="btn primary" disabled={!ready} aria-disabled={!ready} data-testid="cap-delete" onClick={go}>{ready ? null : <G n="lock" s={12} />}{tr('ws.cap.delete', { n: ready ? sel.size : st.mustDelete })}</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
