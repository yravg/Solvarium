import React from 'react'; // Home composer @mentions (local desk: /api/fs/grants + /api/fs/list, as F202) and files sent with the message; rules in logic/chatMentions.js
import { tr, addStrings } from '../i18n/index.js';
import strings from '../i18n/ws/mentions.json' with { type: 'json' };
import { G } from '../workspace/shell/glyphs.jsx';
import * as M from '../workspace/logic/chatMentions.js';
import { deskJson } from './homeDesk.js';
import { bestEffort } from '../util/safe.js';
import './home-mentions.css';

addStrings(strings);

export function useAttach(local) {
  const [files, setFiles] = React.useState([]), [men, setMen] = React.useState(null), [note, setNote] = React.useState(null);
  const filesRef = React.useRef(files); filesRef.current = files;
  const seq = React.useRef(0), grants = React.useRef(null), lists = React.useRef(new Map());
  const listOf = (dir) => (lists.current.has(dir) ? Promise.resolve(lists.current.get(dir))
    : deskJson('/api/fs/list?path=' + encodeURIComponent(dir)).then(j => { lists.current.set(dir, j.entries || []); return j.entries || []; }));
  const rowsFor = async (query) => {
    const t = M.listTarget(query);
    if (t.dir) return M.pickList(await listOf(t.dir), t.dir, t.filter);
    if (!grants.current) grants.current = deskJson('/api/fs/grants').then(j => j.grants || []);
    const gs = (await grants.current).slice(0, 5), rows = [];
    for (const g of gs) {
      const f = t.filter.toLowerCase(), name = M.baseName(g.path);
      if (name.toLowerCase().includes(f)) rows.push({ name, dir: true, path: g.path });
      rows.push(...M.pickList(await listOf(g.path).catch(() => []), g.path, t.filter));
    }
    return rows.slice(0, M.MENTION.list);
  };
  const onText = (text, caret) => {
    const at = local ? M.mentionAt(text, caret) : null;
    const n = ++seq.current;
    if (!at) { setMen(null); return; }
    setMen(m => ({ at, rows: m ? m.rows : [], sel: 0, loading: true }));
    rowsFor(at.query).then(rows => { if (n === seq.current) setMen({ at, rows, sel: 0, loading: false }); })
      .catch(e => { bestEffort('the @ list could not be read: the picker shows nothing')(e); if (n === seq.current) setMen({ at, rows: [], sel: 0, loading: false }); });
  };
  const pick = (row, text, put) => { // put(text, caret): the composer writes the box and puts the caret back
    if (!men) return;
    const out = M.insertMention(text, men.at, row.path, row.dir);
    put(out.text, out.caret);
    if (row.dir) onText(out.text, out.caret); else { seq.current++; setMen(null); }
  };
  const key = (e, text, put) => { // true when the picker took the key
    if (!men || !men.rows.length) { if (men && e.key === 'Escape') { setMen(null); return true; } return false; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const d = e.key === 'ArrowDown' ? 1 : -1; setMen(m => ({ ...m, sel: (m.sel + d + m.rows.length) % m.rows.length })); return true; }
    if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); pick(men.rows[men.sel], text, put); return true; }
    if (e.key === 'Escape') { e.preventDefault(); seq.current++; setMen(null); return true; }
    return false;
  };
  const add = async (list) => {
    for (const f of list) {
      const why = M.checkAdd(filesRef.current, f);
      if (why) { setNote({ key: why === 'too_many' ? 'ws.chat.att_too_many' : 'ws.chat.att_too_large', vals: { name: f.name } }); continue; }
      try {
        const data = M.b64(new Uint8Array(await f.arrayBuffer()));
        const item = { name: f.name, size: f.size, type: f.type, data };
        setFiles(cur => (M.checkAdd(cur, f) ? cur : [...cur, item])); setNote(null); // functional: two picks in flight (a drop, a sniffed .txt) never drop each other
      } catch (e) { bestEffort('a picked file could not be read')(e); setNote({ key: 'ws.chat.att_read_failed', vals: { name: f.name } }); }
    }
  };
  const remove = (i) => setFiles(fs => fs.filter((_, k) => k !== i));
  const clear = () => { setFiles([]); setNote(null); };
  return { files, men, note, onText, pick, key, add, remove, clear, close: () => { seq.current++; setMen(null); } };
}

export function FileChips({ att, server }) {
  if (!att.files.length && !att.note) return null;
  return (
    <div className="hm-att" data-testid="home-cmp-afiles">
      {att.files.length ? <div className="hm-att-list" role="list" aria-label={tr('ws.chat.att_files')}>
        {att.files.map((f, i) => (
          <span key={f.name + i} role="listitem" className="hm-att-chip" data-testid="home-cmp-afile">
            <G n="attach" s={14} /><b>{f.name}</b>
            <button type="button" className="hm-att-x" aria-label={tr('ws.chat.att_remove', { name: f.name })} title={tr('ws.chat.att_remove', { name: f.name })}
              data-testid="home-cmp-afile-remove" onClick={() => att.remove(i)}><G n="x" s={12} /></button>
          </span>))}
      </div> : null}
      {att.note ? <p className="hm-att-note" role="alert" data-testid="home-cmp-afile-note">{tr(att.note.key, att.note.vals)}</p>
        : !server && att.files.length ? <p className="hm-att-note" data-testid="home-cmp-afile-auto">{tr('ws.chat.att_auto')}</p> : null}
    </div>
  );
}

export function MentionList({ att, text, put }) {
  const m = att.men;
  if (!m) return null;
  return (
    <div className="hm-men-host">
      <ul className="hm-men" role="listbox" id="home-men-list" aria-label={tr('ws.chat.men_list')} data-testid="home-cmp-mentions">
        {m.rows.length ? m.rows.map((r, i) => (
          <li key={r.path} role="option" aria-selected={i === m.sel} className="hm-men-row" data-testid="home-cmp-mention"
            onMouseDown={(e) => { e.preventDefault(); att.pick(r, text, put); }}>
            <G n={r.dir ? 'folder' : 'doc'} s={14} /><span className="hm-men-name">{r.name}</span><span className="hm-men-path">{r.path}</span>
          </li>)) : <li className="hm-men-empty" role="presentation" data-testid="home-cmp-mention-empty">{tr(m.loading ? 'ws.chat.men_loading' : 'ws.chat.men_empty')}</li>}
      </ul>
    </div>
  );
}
