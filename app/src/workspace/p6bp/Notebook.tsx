import React, { useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { tr, addStrings } from '../../i18n/index.ts';
import extra from '../../i18n/ws/p6bp13b.json' with { type: 'json' };
import { selectedIds } from '../shell/adapter.js';
import { addTopic, deleteTopic, notebookOf, p6bpExt, pickedActivity, setTopicText, withMemos } from './w4.ts';
import Confirm from './Confirm.tsx';
import { editorApply, richTree, sanitizeHtml, topicChoices } from './w13b.ts';
import PaneSplit from './PaneSplit.tsx';

addStrings(extra);

export interface NotebookProps {
  app: Record<string, any>;
}

function copyText(text: string): Promise<void> {
  const clip = typeof navigator !== 'undefined' && navigator.clipboard;
  if (clip && clip.writeText) return clip.writeText(text);
  return Promise.resolve();
}

const TAG: Record<string, string> = { b: 'b', strong: 'strong', i: 'i', em: 'em', u: 'u', p: 'p', div: 'div', span: 'span', ul: 'ul', ol: 'ol', li: 'li', table: 'table', thead: 'thead', tbody: 'tbody', tr: 'tr', th: 'th', td: 'td', blockquote: 'blockquote' };

function cssOf(style?: string): CSSProperties {
  const o: CSSProperties = {};
  const align = /text-align:\s*(left|center|right)/.exec(style || '');
  if (align) o.textAlign = align[1] as CSSProperties['textAlign'];
  const font = /font-family:\s*([^;]+)/.exec(style || '');
  if (font) o.fontFamily = font[1].trim();
  const ml = /margin-left:\s*(\d+)px/.exec(style || '');
  if (ml) o.marginLeft = ml[1] + 'px';
  return o;
}

function draw(list: any[] | undefined): ReactNode {
  return (list || []).map((n, i) => {
    if (n.t === '#') return n.v;
    if (n.t === 'br') return <br key={i} />;
    const kids = draw(n.c);
    if (n.t === 'a') return <a key={i} href={n.a.href}>{kids}</a>;
    const tag = TAG[n.t];
    if (!tag) return <span key={i}>{kids}</span>;
    return React.createElement(tag, { key: i, style: cssOf(n.a.style) }, kids);
  });
}
const CMDS: Array<[string, string, string?]> = [
  ['font', 'ws.p6bp13b.font'], ['align', 'ws.p6bp13b.align_left', 'left'], ['align', 'ws.p6bp13b.align_center', 'center'],
  ['align', 'ws.p6bp13b.align_right', 'right'], ['bullets', 'ws.p6bp13b.bullets'], ['numbering', 'ws.p6bp13b.numbering'],
  ['indent', 'ws.p6bp13b.indent'], ['outdent', 'ws.p6bp13b.outdent'], ['image', 'ws.p6bp13b.image'],
  ['link', 'ws.p6bp13b.link'], ['table', 'ws.p6bp13b.table'],
];

export default function Notebook({ app }: NotebookProps) {
  const ids = selectedIds(app);
  const a = pickedActivity(app.project, ids);
  const [sel, setSel] = useState<string | null>(null);
  const [assign, setAssign] = useState(false);
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState('');
  const [editor, setEditor] = useState(false);
  const [draft, setDraft] = useState('');
  const [arg, setArg] = useState('');
  const [ask, setAsk] = useState<string | false>(false);
  if (!a) return <div className="p6bp-locked" data-testid="bp-no-sel" aria-disabled="true">{ids.length > 1 ? tr('ws.bp.sel_many', { n: ids.length }) : tr('ws.bp.sel_none')}</div>;
  const api = app.wsApi(), ro = api.role() === 'viewer', ext = p6bpExt(app.project);
  const rows: any[] = notebookOf(app.project, a.id);
  const cur = rows.find(r => r.id === sel) || null;
  const save = (next: any) => api.setExt('P6BP', withMemos(ext, a.id, next), 'Notebook');
  const html = cur ? sanitizeHtml(cur.text) : '';
  const choices: string[] = topicChoices(q, [...(ext.topics || []), ...rows.map(r => r.topic)]);
  const take = (topic: string) => {
    const name = String(topic || '').trim();
    if (!name) return;
    const id = 'n' + rows.length + '-' + name;
    const next = addTopic(rows, name, id);
    if (next !== rows) { save(next); setSel(id); }
    setAssign(false);
    setQ('');
    setPicked('');
  };
  return (
    <div className="p6bp4" data-testid="p6bp4-notebook">
      <PaneSplit id="notebook" testId="p6bp-note-split" left={(
        <div className="p6bp4-side">
          <h3>{tr('ws.p6bp4.topic')}</h3>
          <ul className="p6bp4-list" data-testid="p6bp4-topics">
            {rows.map(r => (
              <li key={r.id}><button type="button" aria-selected={r.id === sel ? 'true' : 'false'} data-testid={'p6bp4-topic-' + r.id} onClick={() => { setSel(r.id); setEditor(false); setDraft(r.text); }}>{r.topic}</button></li>
            ))}
          </ul>
          <div className="p6bp-actions">
            <button type="button" disabled={ro} data-testid="p6bp4-topic-add" onClick={() => setAssign(true)}>{tr('ws.p6bp4.add')}</button>
            <button type="button" disabled={ro || !cur} data-testid="p6bp4-topic-del" onClick={() => setAsk('notebook.delete')}>{tr('ws.p6bp4.delete')}</button>
          </div>
        </div>
      )} right={(
        <div className="p6bp4-main">
          <h3>{cur ? cur.topic : tr('ws.p6bp4.detail')}</h3>
          {cur ? <div className="p6bp4-text" data-testid="p6bp4-note-text" style={{ fontFamily: 'serif' }}>{draw(richTree(cur.text))}</div> : <div className="p6bp4-note" data-testid="p6bp4-note-empty">{tr('ws.p6bp4.no_topic')}</div>}
          <div className="p6bp-actions">
            <button type="button" disabled={ro || !cur} data-testid="p6bp4-note-mod" onClick={() => { if (!cur) return; setDraft(cur.text || ''); setEditor(true); }}>{tr('ws.p6bp4.modify')}</button>
            <button type="button" data-testid="p6bp4-note-print" onClick={() => { if (typeof window !== 'undefined' && window.print) window.print(); }}>{tr('ws.p6bp4.print')}</button>
            <button type="button" disabled={!cur} data-testid="p6bp4-note-copy" onClick={() => copyText(html)}>{tr('ws.p6bp4.copy')}</button>
          </div>
        </div>
      )} />
      {assign ? (
        <div role="dialog" aria-modal="true" aria-label={tr('ws.p6bp13b.assign_topic')} data-testid="p6bp4-topic-dlg">
          <div>{tr('ws.p6bp13b.assign_topic')}</div>
          <div>{tr('ws.p6bp13b.topics')}</div>
          <label>{tr('ws.p6bp13b.search')}<input aria-label={tr('ws.p6bp13b.search')} data-testid="p6bp4-topic-search" value={q} onChange={e => { setQ(e.target.value); setPicked(''); }} /></label>
          <ul>
            {choices.map(t => (
              <li key={t}><button type="button" aria-selected={picked === t ? 'true' : 'false'} data-testid={'p6bp4-topic-pick-' + t} onClick={() => setPicked(t)}>{t}</button></li>
            ))}
          </ul>
          <button type="button" disabled={ro || !picked} data-testid="p6bp4-topic-assign" onClick={() => take(picked)}>{tr('ws.p6bp4.assign')}</button>
          <button type="button" onClick={() => setAssign(false)}>{tr('ws.p6bp13b.cancel')}</button>
        </div>
      ) : null}
      {editor && cur ? (
        <div role="dialog" aria-modal="true" aria-label={tr('ws.p6bp13b.editor', { activity: a.name || a.id, topic: cur.topic })} data-testid="p6bp4-note-editor">
          <div>{tr('ws.p6bp13b.editor', { activity: a.name || a.id, topic: cur.topic })}</div>
          <div role="toolbar" aria-label={tr('ws.p6bp4.modify')}>
            {CMDS.map(([cmd, key, val]) => (
              <button type="button" key={key} onClick={() => setDraft(d => editorApply(d, cmd, cmd === 'align' ? val : arg))}>{tr(key)}</button>
            ))}
          </div>
          <label>{tr('ws.p6bp13b.url')}<input aria-label={tr('ws.p6bp13b.url')} data-testid="p6bp4-note-arg" value={arg} onChange={e => setArg(e.target.value)} /></label>
          <textarea aria-label={tr('ws.p6bp4.detail')} data-testid="p6bp4-note-edit" value={draft} disabled={ro} onChange={e => setDraft(e.target.value)} />
          <button type="button" disabled={ro} data-testid="p6bp4-note-ok" onClick={() => { save(setTopicText(rows, sel, sanitizeHtml(draft))); setEditor(false); }}>{tr('ws.p6bp13b.ok')}</button>
          <button type="button" onClick={() => setEditor(false)}>{tr('ws.p6bp13b.cancel')}</button>
        </div>
      ) : null}
      {ask ? <Confirm action={ask} onAnswer={(yes) => { setAsk(false); if (yes) { save(deleteTopic(rows, sel)); setSel(null); setEditor(false); } }} /> : null}
      {ro ? <div className="p6bp4-note">{tr('ws.insp.read_only')}</div> : null}
    </div>
  );
}
