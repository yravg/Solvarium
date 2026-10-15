// Wave D / scripts: Script properties (Code, Group, Notes, URL, Execute after ..., File path, Load / Insert from file, Save as) and the Scripts window
// (groups, Put into group, Execute group, multi-select, Script history, library as a file list). Logic: logic/scriptHooks.js. Stored on the script (user scripts with
// the user, project scripts in ext.F71); only PROJECT scripts run as hooks (help: the Scripts Table is the project's).
import React from 'react';
import { Btn, Sec, Row, Check, Chip, Lab, download } from './c11kit.jsx';
import { TRIGGERS, groupsOf, inGroup, sameCode, fileListText, loadFileList, historyRepeat } from '../logic/scriptHooks.js';

const base = (p) => String(p).split(/[\\/]/).pop();

/** cur: the selected script or null; patch(fields); setText(text, fileName?); text/caret: the editor's */
export function ScriptProps({ api, cur, lib, patch, text, setText, caret, admin }) {
  const h = (k, v) => api.t('ws.hwd.' + k, v);
  if (!cur) return <Sec title={h('props')} testid="hwd-props"><div className="c11-note">{h('props_none')}</div></Sec>;
  const hooks = cur.hooks || {}, project = cur.scope === 'project', clash = sameCode(lib, cur.id, cur.code);
  const pick = (then) => (e) => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) f.text().then(tx => then(tx, f.name)); };
  return (
    <Sec title={h('props')} testid="hwd-props">
      <Row>
        <Lab label={h('code')}><input type="text" value={cur.code || ''} onChange={e => patch({ code: e.target.value })} data-testid="hwd-code" aria-invalid={clash} /></Lab>
        <Lab label={h('group')}><input type="text" list="hwd-groups" value={cur.group || ''} onChange={e => patch({ group: e.target.value })} data-testid="hwd-group" /></Lab>
        <datalist id="hwd-groups">{groupsOf(lib).map(g => <option key={g} value={g} />)}</datalist>
        <Lab label={h('url')}><input type="text" value={cur.url || ''} onChange={e => patch({ url: e.target.value })} data-testid="hwd-url" /></Lab>
        {clash ? <Chip kind="bad" testid="hwd-code-clash">{h('code_clash')}</Chip> : null}
      </Row>
      <Row><Lab label={h('notes')}><input type="text" value={cur.notes || ''} onChange={e => patch({ notes: e.target.value })} data-testid="hwd-notes" style={{ width: 360 }} /></Lab></Row>
      <Row>{TRIGGERS.map(k => <Check key={k} checked={!!hooks[k]} off={!project} onChange={v => patch({ hooks: { ...hooks, [k]: v } })} label={h('after_' + k)} testid={'hwd-hook-' + k} />)}</Row>
      <div className="c11-note" data-testid="hwd-hook-note">{project ? h('hook_note') : h('hook_user')}</div>
      <Row>
        <Lab label={h('file')}><input type="text" value={cur.filePath || ''} onChange={e => patch({ filePath: e.target.value })} data-testid="hwd-file" style={{ width: 300 }} /></Lab>
        <label className="c11-btn">{h('load')}<input type="file" accept=".spd,.txt,.pscript,.scr" style={{ display: 'none' }} data-testid="hwd-load" onChange={pick((tx, name) => setText(tx, name))} /></label>
        <label className="c11-btn">{h('insert')}<input type="file" accept=".spd,.txt,.pscript,.scr" style={{ display: 'none' }} data-testid="hwd-insert" onChange={pick((tx) => setText(text.slice(0, caret) + tx + text.slice(caret)))} /></label>
        <Btn onClick={() => download(api, (cur.name || 'script').replace(/[^\w.-]+/g, '-') + '.txt', text, 'text/plain')} testid="hwd-saveas">{h('saveas')}</Btn>
      </Row>
      {!admin && project ? <div className="c11-note">{h('admin_only')}</div> : null}
    </Sec>
  );
}

/** lib: visible scripts; executeGroup(group | null, ids | null) -> { rows, exit }; putGroup(ids, name); onRepeat(entry); addScripts([{ name, text, filePath }]) */
export function ScriptsTab({ api, lib, sel, openScript, executeGroup, putGroup, history, onRepeat, addScripts, runHooks }) {
  const h = (k, v) => api.t('ws.hwd.' + k, v);
  const [grp, setGrp] = React.useState(''), [pick, setPick] = React.useState([]), [name, setName] = React.useState(''), [out, setOut] = React.useState(null), [miss, setMiss] = React.useState([]);
  const shown = inGroup(lib, grp), groups = groupsOf(lib);
  const toggle = (id) => setPick(p => (p.includes(id) ? p.filter(x => x !== id) : [...p, id]));
  const loadList = async (e) => {
    const fs = [...(e.target.files || [])]; e.target.value = '';
    const list = fs.find(f => /\.lst$/i.test(f.name)); if (!list) { setMiss([h('fl_nolist')]); return; }
    const byName = {}; for (const f of fs) if (f !== list) byName[f.name.toLowerCase()] = await f.text();
    const r = loadFileList(await list.text(), (p) => byName[base(p).toLowerCase()] ?? null);
    setMiss(r.missing); if (r.scripts.length) addScripts(r.scripts);
  };
  return (
    <>
      <Sec title={h('scripts')} testid="hwd-scripts">
        <Row>
          <Lab label={h('group')}><select value={grp} onChange={e => setGrp(e.target.value)} data-testid="hwd-gsel"><option value="">{h('all')}</option>{groups.map(g => <option key={g} value={g}>{g}</option>)}</select></Lab>
          <Btn onClick={() => setOut(executeGroup(grp, null))} disabled={!grp} testid="hwd-exec-group">{h('exec_group')}</Btn>
          {TRIGGERS.map(k => <Btn key={k} onClick={() => { const rows = runHooks(k); setOut({ rows, exit: rows.reduce((m, r) => Math.max(m, r.exit), 0) }); }} testid={'hwd-run-hooks-' + k}>{h('run_hooks')}: {h('short_' + k)}</Btn>)}
          <Btn onClick={() => setOut(executeGroup(null, pick))} disabled={!pick.length} testid="hwd-exec-sel">{h('exec_sel', { n: pick.length })}</Btn>
          <Lab label={h('put_name')}><input type="text" value={name} onChange={e => setName(e.target.value)} data-testid="hwd-put-name" /></Lab>
          <Btn onClick={() => putGroup(pick, name)} disabled={!pick.length} testid="hwd-put">{h('put')}</Btn>
        </Row>
        <table className="c11-tbl" data-testid="hwd-table"><thead><tr><th /><th>{h('name')}</th><th>{h('code')}</th><th>{h('group')}</th><th>{h('hooks')}</th><th>{h('file')}</th></tr></thead>
          <tbody>{shown.map(s => (
            <tr key={s.id} data-testid={'hwd-row-' + s.id} aria-selected={s.id === sel} style={{ background: s.id === sel ? '#F2EBDB' : undefined }}>
              <td><input type="checkbox" checked={pick.includes(s.id)} onChange={() => toggle(s.id)} aria-label={h('pick', { name: s.name })} data-testid={'hwd-pick-' + s.id} /></td>
              <td><button type="button" className="c11-chip" onClick={() => openScript(s.id)}>{s.name}</button></td><td className="c11-mono">{s.code || ''}</td><td>{s.group || ''}</td>
              <td>{TRIGGERS.filter(k => s.hooks && s.hooks[k]).map(k => h('short_' + k)).join(' ') || '-'}</td><td className="c11-mono">{s.filePath || ''}</td></tr>))}</tbody></table>
        {out ? <div data-testid="hwd-out"><Chip kind={['good', 'warn', 'bad'][out.exit]}>{h('out', { n: out.rows.length, x: out.exit })}</Chip> {out.rows.map(r => r.name + ' (' + r.exit + ')').join(', ')}</div> : null}
      </Sec>
      <Sec title={h('history')} testid="hwd-history">
        {history.length ? <table className="c11-tbl" data-testid="hwd-hist-table"><thead><tr><th>{h('time')}</th><th>{h('script')}</th><th>{h('exit')}</th><th /></tr></thead>
          <tbody>{history.slice(0, 50).map((e, i) => <tr key={i} data-testid={'hwd-hist-' + i}><td className="c11-mono">{e.at}</td><td>{e.name}{e.trigger ? ' [' + h('short_' + e.trigger) + ']' : ''}</td><td>{e.exit}</td>
            <td><Btn onClick={() => onRepeat(historyRepeat(history, i))} testid={'hwd-hist-repeat-' + i}>{h('repeat')}</Btn></td></tr>)}</tbody></table> : <div className="c11-note" data-testid="hwd-hist-none">{h('hist_none')}</div>}
      </Sec>
      <Sec title={h('filelist')} testid="hwd-filelist">
        <div className="c11-note">{h('filelist_note')}</div>
        <Row>
          <Btn onClick={() => download(api, 'script-library.lst', fileListText(lib), 'text/plain')} disabled={!lib.some(s => s.filePath)} testid="hwd-fl-save">{h('fl_save')}</Btn>
          <label className="c11-btn">{h('fl_load')}<input type="file" multiple accept=".lst,.spd,.txt,.pscript,.scr" style={{ display: 'none' }} data-testid="hwd-fl-load" onChange={loadList} /></label>
        </Row>
        {miss.length ? <div className="c11-note" data-testid="hwd-fl-miss">{h('fl_miss', { list: miss.join(', ') })}</div> : null}
      </Sec>
    </>
  );
}
