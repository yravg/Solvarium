// F87 Knowledge base (PlanLab parity: KB-001..006). Wiki pages with history and comments, facts extracted from documents and minutes with their citation,
// conflicting sources kept side by side until a person settles them, an errata index searched by the wrong text, and links from a specification fact to
// an activity. Pure logic in logic/wiki.js; the store is the browser's localStorage (airl.wiki.v1), shared with the Skills window (F86).
import React, { useState, useEffect, useReducer } from 'react';
import { Btn, Chip, Sec, Tabs } from './c04kit.tsx';
import * as W from '../logic/wiki.ts';

interface WikiPage {
  id: string;
  space: string;
  title: string;
  body: string;
  rev: number;
}

interface WikiTreeNode {
  page: WikiPage;
  children: WikiTreeNode[];
}

interface WikiFact {
  id: string;
  label: string;
  value: string;
}

interface WikiConflict {
  key: string;
  question: string;
  decision?: { by: string; factId: string } | null;
  versions: { factId: string; value: string; label: string }[];
}

interface WikiStore {
  facts: WikiFact[];
  links: { id: string; activityId: string; factId?: string; pageId?: string; note?: string }[];
  [k: string]: unknown;
}

export interface F87Api {
  t: (k: string, v?: Record<string, unknown>) => string;
  project: () => { activities: { id: string; name?: string }[] };
  tip: (text: string) => Record<string, unknown>;
  app: {
    _viewWiki?: string;
    viewWiki?: (id: string) => void;
    [k: string]: unknown;
  };
}

export interface F87WindowProps {
  api: F87Api;
  props?: { tab?: string };
}

const me = { type: 'human', name: 'user' };
const nowIso = (): string => new Date().toISOString();

function PageTree({ nodes, selId, onPick, depth = 0 }: { nodes: WikiTreeNode[]; selId: string | null; onPick: (p: WikiPage) => void; depth?: number }) {
  return <>{nodes.map(n => (
    <div key={n.page.id}>
      <button type="button" className={'c4-btn' + (n.page.id === selId ? ' primary' : '')} style={{ marginLeft: depth * 14 }} onClick={() => onPick(n.page)} data-testid={'f87-page-' + n.page.id}>{n.page.title}</button>
      {n.children.length ? <PageTree nodes={n.children} selId={selId} onPick={onPick} depth={depth + 1} /> : null}
    </div>
  ))}</>;
}

export default function F87Window({ api, props }: F87WindowProps) {
  const t = api.t;
  const [w] = useState<WikiStore>(() => W.loadWiki() as WikiStore);
  const [, bump] = useReducer((n: number) => n + 1, 0);
  const touch = () => { W.saveWiki(w); bump(); };
  const [tab, setTab] = useState<string>((props && props.tab) || 'pages');
  const [msg, setMsg] = useState<string>('');
  const fail = (e: unknown) => setMsg(t('ws.kb.err', { error: (e as Error).message }));
  const project = api.project();

  // ---- pages
  const [space, setSpace] = useState<string>('workspace');
  const [q, setQ] = useState<string>('');
  const [title, setTitle] = useState<string>('');
  const [selId, setSelId] = useState<string | null>(null);
  const [body, setBody] = useState<string>('');
  const [cm, setCm] = useState<string>('');
  const want = api.app._viewWiki; // UI-002: the page a link names (state/viewUrl.js), also when the layout had this window open already
  useEffect(() => { const p = want && W.getPage(w, want) as WikiPage | null; if (p) { setSelId(p.id); setBody(p.body); } }, [want]);
  const sel = (selId ? W.getPage(w, selId) : null) as WikiPage | null;
  const pick = (p: WikiPage) => { setSelId(p.id); setBody(p.body); if (api.app.viewWiki) api.app.viewWiki(p.id); };
  const hits = q.trim() ? W.search(w, q, space) as WikiPage[] : null;
  const act = (fn: () => void) => { try { fn(); touch(); setMsg(''); } catch (e) { fail(e); } };

  // ---- sources
  const [doc, setDoc] = useState<{ name: string; revision: string; kind: string; meeting: string; text: string }>({ name: '', revision: 'A', kind: 'upload', meeting: '', text: '' });
  const ingest = () => act(() => { const f = W.ingestDocument(w, doc, nowIso()); setMsg(t('ws.kb.ingested', { n: f.length, name: doc.name, rev: doc.revision })); });

  // ---- conflicts, errata, specs
  const cf = W.conflicts(w) as WikiConflict[];
  const [eq, setEq] = useState<string>('');
  const [er, setEr] = useState<{ wrong: string; right: string }>({ wrong: '', right: '' });
  const [fix, setFix] = useState<{ factId: string; value: string }>({ factId: '', value: '' });
  const [sp, setSp] = useState<{ factId: string; activityId: string; note: string }>({ factId: '', activityId: '', note: '' });
  const factText = (f: WikiFact) => f.label + ': ' + f.value + ' (' + W.citeText(f) + ')';

  return (
    <div className="c4" data-testid="f87" data-help="F87">
      <div className="c4-head"><span className="c4-title">{t('ws.kb.title')}</span><span className="c4-sub">{t('ws.kb.sub')}</span>
        <span className="c4-grow" />{cf.some(c => !c.decision) ? <Chip kind="warn" testid="f87-open-conflicts">{t('ws.kb.cf_title', { n: cf.filter(c => !c.decision).length })}</Chip> : null}</div>
      <Tabs value={tab} onChange={setTab} tabs={['pages', 'sources', 'conflicts', 'errata', 'specs'].map(v => ({ v, label: t('ws.kb.tab_' + v) }))} />
      <div className="c4-body">
        {msg ? <div className="c4-note" role="status" data-testid="f87-msg">{msg}</div> : null}
        {tab === 'pages' ? (
          <>
            <Sec title={t('ws.kb.tab_pages')}>
              <div className="c4-row">
                <select value={space} onChange={e => { setSpace(e.target.value); setSelId(null); }} aria-label={t('ws.kb.tab_pages')} data-testid="f87-space">
                  <option value="workspace">{t('ws.kb.space_workspace')}</option><option value="personal">{t('ws.kb.space_personal')}</option>
                </select>
                <input type="search" value={q} placeholder={t('ws.kb.search')} aria-label={t('ws.kb.search')} onChange={e => setQ(e.target.value)} data-testid="f87-search" />
                <input type="text" value={title} placeholder={t('ws.kb.new_title')} aria-label={t('ws.kb.new_title')} onChange={e => setTitle(e.target.value)} data-testid="f87-title" />
                <Btn kind="primary" onClick={() => act(() => { const p = W.addPage(w, { space, title, parent: sel && sel.space === space ? sel.id : null }, me, nowIso()); setTitle(''); pick(p); })} data-testid="f87-add" {...api.tip(t('ws.kb.new_tip'))}>{t('ws.kb.new_btn')}</Btn>
              </div>
              {hits ? hits.map(p => <div key={p.id}><button type="button" className="c4-btn" onClick={() => pick(p)}>{p.title}</button></div>) : <PageTree nodes={W.tree(w, space)} selId={selId} onPick={pick} />}
            </Sec>
            {sel ? (
              <Sec title={sel.title + ' · ' + t('ws.kb.rev', { rev: sel.rev })}>
                <textarea rows={8} value={body} onChange={e => setBody(e.target.value)} aria-label={t('ws.kb.body')} data-testid="f87-body" style={{ width: '100%' }} />
                <div className="c4-row">
                  <Btn kind="primary" onClick={() => act(() => W.editPage(w, sel.id, { body }, me, nowIso()))} data-testid="f87-save">{t('ws.kb.save')}</Btn>
                  <Btn onClick={() => act(() => { W.deletePage(w, sel.id); setSelId(null); })} data-testid="f87-del" {...api.tip(t('ws.kb.delete_tip'))}>{t('ws.kb.delete')}</Btn>
                </div>
                <h5>{t('ws.kb.history')}</h5>
                {(W.pageHistory(w, sel.id) as { rev: number; by: string; at: string }[]).map(h => (
                  <div className="c4-row" key={h.rev}><span>{t('ws.kb.rev', { rev: h.rev })} · {h.by} · {String(h.at).slice(0, 16)}</span>
                    {h.rev !== sel.rev ? <Btn onClick={() => act(() => { W.restoreRevision(w, sel.id, h.rev, me, nowIso()); setBody(W.getPage(w, sel.id).body); })} data-testid={'f87-restore-' + h.rev}>{t('ws.kb.restore')}</Btn> : null}</div>
                ))}
                <h5>{t('ws.kb.comments')}</h5>
                {(W.commentsOf(w, sel.id) as { id: string; by: string; text: string }[]).map(c => <div key={c.id}>{c.by}: {c.text}</div>)}
                <div className="c4-row">
                  <input type="text" value={cm} placeholder={t('ws.kb.comment_ph')} aria-label={t('ws.kb.comment_ph')} onChange={e => setCm(e.target.value)} data-testid="f87-comment" />
                  <Btn onClick={() => act(() => { W.addComment(w, sel.id, cm, me, nowIso()); setCm(''); })}>{t('ws.kb.comment_btn')}</Btn>
                </div>
              </Sec>
            ) : <div className="c4-muted">{t('ws.kb.pick')}</div>}
          </>
        ) : null}
        {tab === 'sources' ? (
          <>
            <Sec title={t('ws.kb.ingest_title')}>
              <div className="c4-muted">{t('ws.kb.ingest_note')}</div>
              <div className="c4-row">
                <input type="text" value={doc.name} placeholder={t('ws.kb.doc_name')} aria-label={t('ws.kb.doc_name')} onChange={e => setDoc({ ...doc, name: e.target.value })} data-testid="f87-doc-name" />
                <input type="text" value={doc.revision} placeholder={t('ws.kb.doc_rev')} aria-label={t('ws.kb.doc_rev')} onChange={e => setDoc({ ...doc, revision: e.target.value })} style={{ width: 80 }} data-testid="f87-doc-rev" />
                <select value={doc.kind} onChange={e => setDoc({ ...doc, kind: e.target.value })} aria-label={t('ws.kb.doc_kind')}><option value="upload">{t('ws.kb.kind_upload')}</option><option value="minutes">{t('ws.kb.kind_minutes')}</option></select>
                {doc.kind === 'minutes' ? <input type="text" value={doc.meeting} placeholder={t('ws.kb.doc_meeting')} aria-label={t('ws.kb.doc_meeting')} onChange={e => setDoc({ ...doc, meeting: e.target.value })} /> : null}
              </div>
              <textarea rows={6} value={doc.text} aria-label={t('ws.kb.doc_text')} placeholder={t('ws.kb.doc_text')} onChange={e => setDoc({ ...doc, text: e.target.value })} data-testid="f87-doc-text" style={{ width: '100%' }} />
              <Btn kind="primary" onClick={ingest} data-testid="f87-ingest">{t('ws.kb.ingest_btn')}</Btn>
            </Sec>
            <Sec title={t('ws.kb.facts', { n: w.facts.length })}>
              {w.facts.length ? (
                <table className="c4-tbl" data-testid="f87-facts"><thead><tr><th>{t('ws.kb.col_fact')}</th><th>{t('ws.kb.col_value')}</th><th>{t('ws.kb.col_source')}</th></tr></thead>
                  <tbody>{w.facts.map(f => <tr key={f.id} data-testid={'f87-fact-' + f.id}><td>{f.label}</td><td>{f.value}</td><td>{W.citeText(f)}</td></tr>)}</tbody></table>
              ) : <div className="c4-muted">{t('ws.kb.facts_none')}</div>}
            </Sec>
          </>
        ) : null}
        {tab === 'conflicts' ? (
          <Sec title={t('ws.kb.cf_title', { n: cf.length })}>
            <div className="c4-muted">{t('ws.kb.cf_note')}</div>
            {cf.length ? cf.map(c => (
              <div key={c.key} className="c4-card" data-testid={'f87-cf-' + c.key.replace(/\s+/g, '-')}>
                <b>{c.question}</b>
                {c.decision ? <Chip kind="good">{t('ws.kb.cf_settled', { by: c.decision.by })}</Chip> : null}
                {c.versions.map(v => (
                  <div className="c4-row" key={v.factId}><span>{v.value} · {v.label}{c.decision && c.decision.factId === v.factId ? ' *' : ''}</span>
                    <Btn disabled={!!c.decision} onClick={() => act(() => W.decideConflict(w, c.key, v.factId, me, nowIso()))} data-testid={'f87-decide-' + v.factId}>{t('ws.kb.cf_pick')}</Btn></div>
                ))}
              </div>
            )) : <div className="c4-muted" data-testid="f87-cf-none">{t('ws.kb.cf_none')}</div>}
          </Sec>
        ) : null}
        {tab === 'errata' ? (
          <>
            <Sec title={t('ws.kb.er_title')}>
              <input type="search" value={eq} placeholder={t('ws.kb.er_search')} aria-label={t('ws.kb.er_search')} onChange={e => setEq(e.target.value)} data-testid="f87-er-search" />
              {eq.trim() ? ((W.searchErrata(w, eq) as { id: string; wrong: string; right: string }[]).length ? (W.searchErrata(w, eq) as { id: string; wrong: string; right: string }[]).map(e => <div key={e.id} data-testid="f87-er-hit">{e.wrong} {'→'} {e.right}</div>) : <div className="c4-muted">{t('ws.kb.er_none')}</div>) : null}
              <div className="c4-row">
                <input type="text" value={er.wrong} placeholder={t('ws.kb.er_wrong')} aria-label={t('ws.kb.er_wrong')} onChange={e => setEr({ ...er, wrong: e.target.value })} />
                <input type="text" value={er.right} placeholder={t('ws.kb.er_right')} aria-label={t('ws.kb.er_right')} onChange={e => setEr({ ...er, right: e.target.value })} />
                <Btn onClick={() => act(() => { W.addErratum(w, er, me, nowIso()); setEr({ wrong: '', right: '' }); })}>{t('ws.kb.er_add')}</Btn>
              </div>
            </Sec>
            <Sec title={t('ws.kb.er_correct')}>
              <div className="c4-row">
                <select value={fix.factId} onChange={e => setFix({ ...fix, factId: e.target.value })} aria-label={t('ws.kb.sp_fact')} data-testid="f87-fix-fact"><option value="">-</option>{w.facts.map(f => <option key={f.id} value={f.id}>{factText(f)}</option>)}</select>
                <input type="text" value={fix.value} placeholder={t('ws.kb.er_new_value')} aria-label={t('ws.kb.er_new_value')} onChange={e => setFix({ ...fix, value: e.target.value })} data-testid="f87-fix-value" />
                <Btn disabled={!fix.factId || !fix.value} onClick={() => act(() => { W.correctFact(w, fix.factId, fix.value, me, nowIso()); setFix({ factId: '', value: '' }); })} data-testid="f87-fix">{t('ws.kb.er_apply')}</Btn>
              </div>
            </Sec>
          </>
        ) : null}
        {tab === 'specs' ? (
          <Sec title={t('ws.kb.sp_title')}>
            <div className="c4-row">
              <select value={sp.factId} onChange={e => setSp({ ...sp, factId: e.target.value })} aria-label={t('ws.kb.sp_fact')} data-testid="f87-sp-fact"><option value="">-</option>{w.facts.map(f => <option key={f.id} value={f.id}>{factText(f)}</option>)}</select>
              <input type="text" list="f87-acts" value={sp.activityId} placeholder={t('ws.kb.sp_act')} aria-label={t('ws.kb.sp_act')} onChange={e => setSp({ ...sp, activityId: e.target.value })} data-testid="f87-sp-act" />
              <datalist id="f87-acts">{project.activities.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</datalist>
              <input type="text" value={sp.note} placeholder={t('ws.kb.sp_note')} aria-label={t('ws.kb.sp_note')} onChange={e => setSp({ ...sp, note: e.target.value })} />
              <Btn kind="primary" disabled={!sp.factId} onClick={() => { try { const l = W.linkSpec(w, sp, project); if (!l) setMsg(t('ws.kb.sp_dup')); else { touch(); setMsg(''); } } catch (e) { setMsg(t('ws.kb.sp_err', { error: (e as Error).message })); } }} data-testid="f87-sp-link">{t('ws.kb.sp_link')}</Btn>
            </div>
            {w.links.length ? w.links.map(l => { const f = l.factId ? w.facts.find(x => x.id === l.factId) : null; return (
              <div className="c4-row" key={l.id} data-testid={'f87-link-' + l.id}><b>{l.activityId}</b><span>{f ? factText(f) : l.pageId}</span><span className="c4-muted">{l.note}</span>
                <Btn onClick={() => act(() => W.unlinkSpec(w, l.id))}>{t('ws.kb.sp_unlink')}</Btn></div>); }) : <div className="c4-muted">{t('ws.kb.sp_none')}</div>}
          </Sec>
        ) : null}
      </div>
    </div>
  );
}
