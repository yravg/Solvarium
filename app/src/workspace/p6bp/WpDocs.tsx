import React, { useId, useState } from 'react';
import type { CSSProperties } from 'react';
import { tr, addStrings } from '../../i18n/index.ts';
import strings from '../../i18n/ws/p6bp5.json' with { type: 'json' };
import extra from '../../i18n/ws/p6bp13b.json' with { type: 'json' };
import { selectedIds } from '../shell/adapter.js';
import { panelLocked, selectedActivity } from './generalStatus.js';
import { projectShort } from './tabs.ts';
import { DOC_COLS, EXT, removeDoc, rowOf } from './w5.js';
import { addDocFields, detailFields, docGroups, launchUrl, projectBand } from './w13b.js';
import Confirm from './Confirm.tsx';
import { keyActivate } from '../../util/keyActivate.ts';

addStrings(strings);
addStrings(extra);

export interface WpDocsProps {
  app: Record<string, any>;
}

interface WpDocDraft {
  title: string;
  status: string;
  wp: boolean;
  url: string;
  category: string;
}

const box: CSSProperties = { padding: '3px 6px', border: '1px solid var(--line-2)', borderRadius: 6, background: 'var(--surface)', color: 'var(--text)', fontSize: 12, fontFamily: 'var(--font-sans)' };

const blank: WpDocDraft = { title: '', status: '', wp: false, url: '', category: '' };

const DETAIL: Array<[string, string]> = [
  ['title', 'ws.p6bp5.col_title'], ['ref', 'ws.p6bp13b.ref'], ['author', 'ws.p6bp13b.author'], ['version', 'ws.p6bp13b.version'],
  ['date', 'ws.p6bp13b.date'], ['category', 'ws.p6bp13b.category'], ['status', 'ws.p6bp13b.status'], ['deliverable', 'ws.p6bp13b.deliverable'],
  ['description', 'ws.p6bp13b.description'],
];

function openLaunch(raw: string): void {
  const href = launchUrl(raw);
  if (!href || typeof window === 'undefined') return;
  window.open(href, '_blank', 'noopener');
}

export default function WpDocs({ app }: WpDocsProps) {
  const uid = useId();
  const api = app.wsApi();
  const act = selectedActivity(app.project, selectedIds(app));
  const locked = panelLocked(app.project, selectedIds(app), api.role());
  const bag = api.ext(EXT) || {};
  const docs: any[] = act ? (rowOf(bag, act.id).docs || []) : [];
  const [pick, setPick] = useState('');
  const [draft, setDraft] = useState<WpDocDraft>(blank);
  const [err, setErr] = useState('');
  const [details, setDetails] = useState(false);
  const [win, setWin] = useState(false);
  const [ask, setAsk] = useState<string | false>(false);
  const cur = docs.find((d) => d.id === pick) || null;
  const view: Record<string, any> | null = cur ? detailFields(cur) : null;
  const band = projectBand(projectShort(app.project), docs);
  const assign = () => {
    if (locked || !act) return;
    const res = addDocFields(bag, act.id, draft);
    if (!res || res.error) { setErr((res && res.error) || 'ws.p6bp5.err_act'); return; }
    setErr('');
    setDraft(blank);
    setWin(false);
    api.setExt(EXT, res.bag, tr('ws.p6bp5.assign'));
  };
  return (
    <div className="ws-bp-main" data-testid="p6bp-wpdocs" style={{ padding: 8 }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8, alignItems: 'end' }}>
        <button type="button" className="btn sm" disabled={locked} data-testid="p6bp-doc-assign-open" onClick={() => setWin(true)}>{tr('ws.p6bp5.assign')}</button>
        <button type="button" className="btn sm" disabled={locked || !pick} data-testid="p6bp-doc-remove" onClick={() => setAsk('wpdocs.remove')}>{tr('ws.p6bp5.remove')}</button>
        <button type="button" className="btn sm" disabled={locked || !pick} data-testid="p6bp-doc-details-btn" onClick={() => setDetails(true)}>{tr('ws.p6bp5.details')}</button>
      </div>
      {err ? <p role="alert" data-testid="p6bp-doc-err">{tr(err)}</p> : null}
      {ask ? <Confirm action={ask} onAnswer={(yes) => { setAsk(false); if (yes && act) { const next = removeDoc(bag, act.id, pick); if (next) api.setExt(EXT, next, tr('ws.p6bp5.remove')); setPick(''); setDetails(false); } }} /> : null}
      <table>
        <thead><tr>{DOC_COLS.map((c: any) => <th key={c.field} scope="col">{tr(c.key)}</th>)}</tr></thead>
        {docGroups(docs).map((g: any) => (
          <tbody key={g.category || 'none'}>
            <tr><th scope="colgroup" colSpan={3}>{g.category || tr('ws.p6bp13b.uncat')}</th></tr>
            {g.rows.map((d: any) => (
              <tr key={d.id} data-testid={'p6bp-doc-' + d.id} aria-selected={pick === d.id ? 'true' : 'false'} style={pick === d.id ? { background: 'var(--accent-soft)' } : undefined} onClick={() => { setPick(d.id); setDetails(false); }} tabIndex={0} onKeyDown={keyActivate(() => { setPick(d.id); setDetails(false); })}>
                <td>{d.url ? <a href={d.url} target="_blank" rel="noopener noreferrer">{d.title}</a> : d.title}</td>
                <td>{d.status}</td>
                <td>{d.wp ? tr('ws.p6bp5.yes') : tr('ws.p6bp5.no')}</td>
              </tr>
            ))}
          </tbody>
        ))}
      </table>
      {win ? (
        <div role="dialog" aria-modal="true" aria-label={tr('ws.p6bp5.assign')} data-testid="p6bp-doc-assign-dlg">
          <div>{tr('ws.p6bp13b.proj_band', { name: band.name })}</div>
          <label>{tr('ws.p6bp5.col_title')}<br /><input id={uid + 'title'} value={draft.title} disabled={locked} data-testid="p6bp-doc-title" aria-label={tr('ws.p6bp5.col_title')} style={box} onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></label>
          <label>{tr('ws.p6bp5.col_dstat')}<br /><input value={draft.status} disabled={locked} data-testid="p6bp-doc-status" aria-label={tr('ws.p6bp5.col_dstat')} style={box} onChange={(e) => setDraft({ ...draft, status: e.target.value })} /></label>
          <label>{tr('ws.p6bp13b.category')}<br /><input value={draft.category} disabled={locked} data-testid="p6bp-doc-cat" aria-label={tr('ws.p6bp13b.category')} style={box} onChange={(e) => setDraft({ ...draft, category: e.target.value })} /></label>
          <label><input type="checkbox" checked={!!draft.wp} disabled={locked} data-testid="p6bp-doc-wp" aria-label={tr('ws.p6bp5.col_wp')} onChange={(e) => setDraft({ ...draft, wp: e.target.checked })} /> {tr('ws.p6bp5.col_wp')}</label>
          <label>{tr('ws.p6bp5.link')}<br /><input value={draft.url} disabled={locked} data-testid="p6bp-doc-url" aria-label={tr('ws.p6bp5.link')} style={box} onChange={(e) => setDraft({ ...draft, url: e.target.value })} /></label>
          <button type="button" className="btn sm" disabled={locked} data-testid="p6bp-doc-assign" onClick={assign}>{tr('ws.p6bp5.assign')}</button>
          <button type="button" onClick={() => setWin(false)}>{tr('ws.p6bp13b.cancel')}</button>
        </div>
      ) : null}
      {view && details ? (
        <fieldset data-testid="p6bp-doc-details" style={{ marginTop: 8, border: '1px solid var(--line)' }}>
          <legend>{tr('ws.p6bp13b.details')}</legend>
          {DETAIL.map(([key, label]) => (
            <div key={key}><span>{tr(label)}</span> <span>{key === 'deliverable' ? tr(view.deliverable ? 'ws.p6bp5.yes' : 'ws.p6bp5.no') : view[key]}</span></div>
          ))}
          <div>
            <span>{tr('ws.p6bp13b.private_loc')}</span> <span>{view.privateLoc}</span>
            <button type="button" data-testid="p6bp-doc-launch-private" disabled={!launchUrl(view.privateLoc)} onClick={() => openLaunch(view.privateLoc)}>{tr('ws.p6bp13b.launch')}</button>
          </div>
          <div>
            <span>{tr('ws.p6bp13b.public_loc')}</span> <span>{view.publicLoc}</span>
            <button type="button" data-testid="p6bp-doc-launch-public" disabled={!launchUrl(view.publicLoc)} onClick={() => openLaunch(view.publicLoc)}>{tr('ws.p6bp13b.launch')}</button>
          </div>
        </fieldset>
      ) : null}
    </div>
  );
}
