// Open Layout dialog (P6BP-230, board PB22): one list grouped by the app a layout comes from.
import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { tr, addStrings } from '../../i18n/index.ts';
import pack from '../../i18n/ws/p6bp230.json' with { type: 'json' };
import pack232 from '../../i18n/ws/p6bp232.json' with { type: 'json' };
import { useDialog } from './dlg.ts';
import Confirm from './Confirm.tsx';
import { SugCard } from '../shell/Favs.jsx';
import { layoutGroups, canDelete, openStep, visibleIds, moveSel, groupOf, recommendLayout, spiderModesOf, copySpiderModes, readShowProject, writeShowProject, userLabel, projectKeyOf, recDismissed, writeRecOff } from './openLayout.ts';
import type { LayoutGroup, SpiderModeRow } from './openLayout.ts';
import { modesOf } from '../../dashboard/panes.js';
import { openHelp } from '../../help/open.js';
import './openLayout.css';
import { bestEffort } from '../../util/safe.ts';

addStrings(pack);
addStrings(pack232);

export interface OpenLayoutProps {
  app?: Record<string, any> | null;
  cur?: string;
  custom?: Array<{ id: string; name: string }>;
  presets?: Array<{ id: string; name: string }>;
  request: (id: string, done: (() => void) | null) => void;
  onDelete: (id: string) => void;
  onImport: () => void;
  onExport: (id: string) => void;
  impErr?: string | null;
  onClose: () => void;
  user?: string;
  source?: string;
  onDismissRec?: (info: Record<string, any>) => void;
}

interface PickerProject {
  id: string | number;
  name: string;
  modes: SpiderModeRow[];
}

interface PickerState {
  busy: boolean;
  error: boolean;
  projects: PickerProject[];
  on: Record<string, boolean>;
}

const Card = SugCard as (props: Record<string, any>) => React.ReactElement | null;
const optId = (id: string): string => 'ol-opt-' + String(id).replace(/[^\w-]/g, '_');
const store = (): Storage | null => { try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; } };

export default function OpenLayout({ app, cur = '', custom, presets, request, onDelete, onImport, onExport, impErr, onClose, user = '', source = '', onDismissRec }: OpenLayoutProps) {
  const [showProject, setShowProject] = useState(() => readShowProject(store()));
  const groups = useMemo(() => layoutGroups({ presets, spider: modesOf(app && app.project), custom, showProject }), [presets, custom, app, showProject]);
  const [shut, setShut] = useState<Record<string, boolean>>({});
  const [sel, setSel] = useState<string>(() => (groupOf(groups, cur) ? cur : ((groups.find(g => g.id === 'p6')?.items[0] || { id: '' }).id)));
  const [asking, setAsking] = useState(false);
  const recKey = useMemo(() => { try { const a = app && app.projActive && app.projActive(); return projectKeyOf(app && app.project, a && a.project && a.project.id); } catch { return projectKeyOf(app && app.project, null); } }, [app]);
  const [recOff, setRecOff] = useState(() => recDismissed(store(), recKey));
  const [pick, setPick] = useState<PickerState | null>(null);
  const rec = useMemo(() => recommendLayout(app && app.project, source), [app, source]);
  const closeOrPick = () => { if (pick) { setPick(null); return; } onClose(); };
  const ref = useDialog(true, closeOrPick);
  const ids = visibleIds(groups, shut);
  const group = groupOf(groups, sel);
  useEffect(() => { const el = document.getElementById(optId(sel)); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' }); }, [sel]);

  const go = (action: string) => {
    if (action === 'cancel') { onClose(); return; }
    if (!sel || !group) return;
    request(sel, openStep(action, false).close ? onClose : null);
  };
  const onKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Enter') { e.preventDefault(); go('open'); return; }
    if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && group) { e.preventDefault(); setShut(s => ({ ...s, [group]: e.key === 'ArrowLeft' })); return; }
    const next = moveSel(ids, ids.includes(sel) ? sel : '', e.key);
    if (next !== sel || /^(Arrow|Home|End)/.test(e.key)) { e.preventDefault(); setSel(next); }
  };
  const del = (yes: boolean) => {
    setAsking(false);
    if (!yes || !canDelete(group)) return;
    const i = ids.indexOf(sel);
    onDelete(sel);
    setSel(ids[i + 1] || ids[i - 1] || '');
  };
  const gLabel = (g: LayoutGroup): string => (g.id === 'user' ? tr('ws.p6bp230.g_user', { name: userLabel(user, tr('ws.p6bp230.you')) }) : tr('ws.p6bp230.g_' + g.id, { name: (app && app.project && app.project.name) || '' }));
  const btn = (id: string, label: string, onClick: () => void, extra: Record<string, any> = {}) => <button type="button" className={'btn sm' + (id === 'ol-open' ? ' primary' : '')} data-testid={id} onClick={onClick} {...extra}>{label}</button>;

  const openPicker = () => {
    setPick({ busy: true, error: false, projects: [], on: {} });
    if (!app || !app.projApi || !app.projApi.projects || !app.projApi.loadVersion) { setPick({ busy: false, error: true, projects: [], on: {} }); return; }
    let me: any = null;
    try { const a = app.projActive && app.projActive(); me = a && a.project && a.project.id; } catch { me = null; }
    (async () => {
      const rows = (await app.projApi.projects()).filter((p: any) => p && typeof p === 'object' && p.id !== me && !p.archived_at);
      const out: PickerProject[] = [];
      for (const p of rows) {
        const cutoff = (Array.isArray(p.cutoffs) ? p.cutoffs : []).reduce((a: any, b: any) => (!a || String((b && b.cutoff_date) || '') > String((a && a.cutoff_date) || '') ? b : a), null);
        if (!cutoff || cutoff.id == null) continue;
        try {
          const v = await app.projApi.loadVersion(cutoff.id);
          const modes = spiderModesOf(v && v.project);
          if (modes.length) out.push({ id: p.id, name: String(p.name || p.code || 'Project').slice(0, 80), modes });
        } catch (e) { bestEffort('one unreadable version does not stop the picker')(e); }
      }
      setPick({ busy: false, error: false, projects: out, on: {} });
    })().catch(() => setPick({ busy: false, error: true, projects: [], on: {} }));
  };
  const togglePick = (k: string) => setPick(p => (p ? { ...p, on: { ...p.on, [k]: !p.on[k] } } : p));
  const pickRows = (all: boolean): SpiderModeRow[] => (pick ? pick.projects.flatMap(p => p.modes.filter(m => all || pick.on[p.id + '|' + m.code])) : []);
  const importRows = (rows: SpiderModeRow[]) => {
    const api = app && app.wsApi && app.wsApi();
    if (!api || !api.setExt) return;
    const r = copySpiderModes(app!.project, rows);
    if (r.copied.length) api.setExt('SPMODES', r.value, tr('ws.p6bp232.copied', { n: r.copied.length }));
    setPick(null);
  };
  const picked = pick ? Object.keys(pick.on).filter(k => pick.on[k]).length : 0;

  return createPortal(
    <div className="p6bp-layer" data-testid="ol-layer">
      <div className="p6bp-back" onClick={closeOrPick} />
      <div className="ol-dlg" role="dialog" aria-modal="true" aria-labelledby="ol-title" ref={ref} data-testid="ol-dialog">
        <div className="dt"><span id="ol-title">{tr('ws.p6bp230.title')}</span><span className="sp" /><button type="button" className="x" data-testid="ol-x" aria-label={tr('ws.p6bp230.close')} title={tr('ws.p6bp230.close')} onClick={onClose}>✕</button></div>
        {rec && !recOff ? <div className="ol-recwrap"><Card className="inl" id="ol-rec" title={tr('ws.p6bp232.rec_title')} text={tr(rec.reason, { n: rec.n })}
          note={tr('ws.p6bp232.rec_note')} primary={{ id: 'ol-rec-use', label: tr('ws.p6bp232.use'), onClick: () => request(rec.id, onClose) }}
          dismissId="ol-rec-dismiss" dismissLabel={tr('ws.p6bp232.dismiss')} onDismiss={() => { setRecOff(true); writeRecOff(store(), recKey); if (onDismissRec) onDismissRec({ ...rec, key: recKey }); }} /></div> : null}
        <div className="db">
          <div className="olist">
            <div className="olh" aria-hidden="true">{tr('ws.p6bp230.col')}</div>
            <div className="sc" role="listbox" tabIndex={0} aria-label={tr('ws.p6bp230.list')} aria-activedescendant={sel && ids.includes(sel) ? optId(sel) : undefined} data-testid="ol-list" onKeyDown={onKey}>
              {groups.map(g => (
                <div key={g.id} role="group" aria-labelledby={'ol-g-' + g.id}>
                  <div id={'ol-g-' + g.id} className={'r g' + (shut[g.id] ? ' shut' : '')} data-testid={'ol-group-' + g.id} data-open={shut[g.id] ? 'false' : 'true'}
                    onClick={() => setShut(s => ({ ...s, [g.id]: !s[g.id] }))}>{gLabel(g)}<span className="n">{g.items.length}</span></div>
                  {!shut[g.id] && g.id === 'spider' ? <button type="button" className="r ol-copy" data-testid="ol-copy-spider" onClick={openPicker}>{tr('ws.p6bp232.copy_other')}</button> : null}
                  {shut[g.id] ? null : g.items.map(i => (
                    <div key={i.id} id={optId(i.id)} role="option" aria-selected={sel === i.id ? 'true' : 'false'} className={'r' + (sel === i.id ? ' sel' : '')} data-testid={'ol-item-' + i.id}
                      onClick={() => setSel(i.id)} onDoubleClick={() => { setSel(i.id); request(i.id, onClose); }}>{i.name}</div>
                  ))}
                  {!shut[g.id] && g.id === 'spider' && !g.items.length ? <div className="r none" role="presentation" data-testid="ol-spider-none">{tr('ws.p6bp230.spider_none')}</div> : null}
                </div>
              ))}
            </div>
            <label className="ol-opt" data-testid="ol-show-project"><input type="checkbox" checked={showProject} onChange={(e) => { const on = e.target.checked; setShowProject(on); writeShowProject(store(), on); }} /> {tr('ws.p6bp232.show_project')}</label>
          </div>
          <div className="obtn">
            {btn('ol-open', tr('ws.p6bp230.open'), () => go('open'), { 'data-default': 'true', disabled: !group })}
            {btn('ol-cancel', tr('ws.p6bp230.cancel'), () => go('cancel'))}
            {btn('ol-apply', tr('ws.p6bp230.apply'), () => go('apply'), { disabled: !group })}
            {btn('ol-delete', tr('ws.p6bp230.delete'), () => setAsking(true), { disabled: !canDelete(group) })}
            {btn('ol-import', tr('ws.p6bp230.import'), onImport, { className: 'btn sm gap' })}
            {btn('ol-export', tr('ws.p6bp230.export'), () => onExport(sel), { disabled: !group })}
            {btn('ol-help', tr('ws.p6bp230.help'), () => { onClose(); (openHelp as any)('help', 'layouts#open-layout'); })}
          </div>
        </div>
        {impErr ? <div className="ebanner" role="alert" data-testid="ol-import-error">{tr('ws.p6bp10.import_' + impErr)} {tr('ws.p6bp230.unchanged')}</div> : null}
        {pick ? (
          <div className="ol-picker" data-testid="ol-picker">
            <div className="ph"><b>{tr('ws.p6bp232.pick_title')}</b><span className="sp" />
              <button type="button" className="x" aria-label={tr('ws.p6bp230.close')} title={tr('ws.p6bp230.close')} data-testid="ol-pick-x" onClick={() => setPick(null)}>✕</button></div>
            <div className="pb">
              {pick.busy ? <div className="none" data-testid="ol-pick-busy">{tr('ws.p6bp232.pick_loading')}</div>
                : pick.error ? <div className="none err" role="alert" data-testid="ol-pick-error">{tr('ws.p6bp232.pick_error')}</div>
                : !pick.projects.length ? <div className="none" data-testid="ol-pick-none">{tr('ws.p6bp232.pick_none')}</div>
                : pick.projects.map(p => (
                  <div key={p.id} className="pg">
                    <div className="pn">{p.name}</div>
                    {p.modes.map(m => {
                      const k = p.id + '|' + m.code;
                      return <label key={k} className="pr"><input type="checkbox" checked={!!pick.on[k]} data-testid={'ol-pick-' + k} onChange={() => togglePick(k)} /><span>{m.name}</span><code>{m.code}</code></label>;
                    })}
                  </div>
                ))}
            </div>
            <div className="pfoot">
              {btn('ol-pick-all', tr('ws.p6bp232.pick_all'), () => importRows(pickRows(true)), { disabled: pick.busy || !pick.projects.length })}
              {btn('ol-pick-import', tr('ws.p6bp232.pick_import'), () => importRows(pickRows(false)), { disabled: pick.busy || !picked })}
              {btn('ol-pick-cancel', tr('ws.p6bp232.pick_cancel'), () => setPick(null))}
            </div>
          </div>
        ) : null}
      </div>
      {asking ? <Confirm action="layout.delete" onAnswer={del} /> : null}
    </div>, document.body);
}
