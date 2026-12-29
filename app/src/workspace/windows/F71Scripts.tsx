// Wave D / scripts: Script properties (Code, Group, Notes, URL, Execute after ..., File path, Load / Insert from file, Save as) and the Scripts window
// (groups, Put into group, Execute group, multi-select, Script history, library as a file list). Logic: logic/scriptHooks.js. Stored on the script (user scripts with
// the user, project scripts in ext.F71); only PROJECT scripts run as hooks (help: the Scripts Table is the project's).
import React, { useState } from 'react';
import type { ChangeEvent, CSSProperties, ReactElement, ReactNode } from 'react';
import { Btn as RawBtn, Sec as RawSec, Row as RawRow, Check as RawCheck, Chip as RawChip, Lab as RawLab, download } from './c11kit.tsx';
import { TRIGGERS, groupsOf, inGroup, sameCode, fileListText, loadFileList, historyRepeat } from '../logic/scriptHooks.js';

const Btn = RawBtn as (props: { kind?: string; children?: ReactNode; testid?: string; disabled?: boolean; onClick?: () => void }) => ReactElement | null;
const Sec = RawSec as (props: { title?: ReactNode; kind?: string; right?: ReactNode; children?: ReactNode; testid?: string }) => ReactElement | null;
const Row = RawRow as (props: { children?: ReactNode; style?: CSSProperties }) => ReactElement | null;
const Check = RawCheck as (props: { checked?: boolean; onChange?: (v: boolean) => void; label?: ReactNode; sub?: ReactNode; off?: boolean; testid?: string }) => ReactElement | null;
const Chip = RawChip as (props: { kind?: string; children?: ReactNode; testid?: string; title?: string; onClick?: () => void; pressed?: boolean }) => ReactElement | null;
const Lab = RawLab as (props: { label?: ReactNode; children?: ReactNode }) => ReactElement | null;

const base = (p: string) => String(p).split(/[\\/]/).pop() || '';

export interface ScriptRecord {
  id: string;
  name: string;
  code?: string;
  group?: string;
  notes?: string;
  url?: string;
  filePath?: string;
  scope?: string;
  hooks?: Record<string, boolean>;
}

export interface ScriptRunRow {
  name: string;
  exit: number;
}

export interface ScriptHistoryEntry {
  at: string;
  name: string;
  trigger?: string;
  exit: number;
}

interface ScriptApi {
  t: (key: string, params?: Record<string, unknown>) => string;
}

export interface ScriptPropsProps {
  api: ScriptApi;
  cur: ScriptRecord | null;
  lib: ScriptRecord[];
  patch: (fields: Partial<ScriptRecord>) => void;
  text: string;
  setText: (text: string, fileName?: string) => void;
  caret: number;
  admin?: boolean;
}

/** cur: the selected script or null; patch(fields); setText(text, fileName?); text/caret: the editor's */
export function ScriptProps({ api, cur, lib, patch, text, setText, caret, admin }: ScriptPropsProps) {
  const h = (k: string, v?: Record<string, unknown>) => api.t('ws.hwd.' + k, v);
  if (!cur) return <Sec title={h('props')} testid="hwd-props"><div className="c11-note">{h('props_none')}</div></Sec>;
  const hooks = cur.hooks || {};
  const project = cur.scope === 'project';
  const clash = Boolean(sameCode(lib, cur.id, cur.code));
  const pick = (then: (tx: string, name: string) => void) => (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (f) f.text().then((tx) => then(tx, f.name));
  };
  return (
    <Sec title={h('props')} testid="hwd-props">
      <Row>
        <Lab label={h('code')}><input type="text" value={cur.code || ''} onChange={(e) => patch({ code: e.target.value })} data-testid="hwd-code" aria-invalid={clash} /></Lab>
        <Lab label={h('group')}><input type="text" list="hwd-groups" value={cur.group || ''} onChange={(e) => patch({ group: e.target.value })} data-testid="hwd-group" /></Lab>
        <datalist id="hwd-groups">{(groupsOf(lib) as string[]).map((g) => <option key={g} value={g} />)}</datalist>
        <Lab label={h('url')}><input type="text" value={cur.url || ''} onChange={(e) => patch({ url: e.target.value })} data-testid="hwd-url" /></Lab>
        {clash ? <Chip kind="bad" testid="hwd-code-clash">{h('code_clash')}</Chip> : null}
      </Row>
      <Row><Lab label={h('notes')}><input type="text" value={cur.notes || ''} onChange={(e) => patch({ notes: e.target.value })} data-testid="hwd-notes" style={{ width: 360 }} /></Lab></Row>
      <Row>{(TRIGGERS as string[]).map((k) => <Check key={k} checked={!!hooks[k]} off={!project} onChange={(v: boolean) => patch({ hooks: { ...hooks, [k]: v } })} label={h('after_' + k)} testid={'hwd-hook-' + k} />)}</Row>
      <div className="c11-note" data-testid="hwd-hook-note">{project ? h('hook_note') : h('hook_user')}</div>
      <Row>
        <Lab label={h('file')}><input type="text" value={cur.filePath || ''} onChange={(e) => patch({ filePath: e.target.value })} data-testid="hwd-file" style={{ width: 300 }} /></Lab>
        <label className="c11-btn">{h('load')}<input type="file" accept=".spd,.txt,.pscript,.scr" style={{ display: 'none' }} data-testid="hwd-load" onChange={pick((tx, name) => setText(tx, name))} /></label>
        <label className="c11-btn">{h('insert')}<input type="file" accept=".spd,.txt,.pscript,.scr" style={{ display: 'none' }} data-testid="hwd-insert" onChange={pick((tx) => setText(text.slice(0, caret) + tx + text.slice(caret)))} /></label>
        <Btn onClick={() => download(api, (cur.name || 'script').replace(/[^\w.-]+/g, '-') + '.txt', text, 'text/plain')} testid="hwd-saveas">{h('saveas')}</Btn>
      </Row>
      {!admin && project ? <div className="c11-note">{h('admin_only')}</div> : null}
    </Sec>
  );
}

export interface ScriptsTabProps {
  api: ScriptApi;
  lib: ScriptRecord[];
  sel: string | null;
  openScript: (id: string) => void;
  executeGroup: (group: string | null, ids: string[] | null) => { rows: ScriptRunRow[]; exit: number };
  putGroup: (ids: string[], name: string) => void;
  history: ScriptHistoryEntry[];
  onRepeat: (entry: unknown) => void;
  addScripts: (scripts: { name: string; text: string; filePath?: string }[]) => void;
  runHooks: (trigger: string) => ScriptRunRow[];
}

/** lib: visible scripts; executeGroup(group | null, ids | null) -> { rows, exit }; putGroup(ids, name); onRepeat(entry); addScripts([{ name, text, filePath }]) */
export function ScriptsTab({ api, lib, sel, openScript, executeGroup, putGroup, history, onRepeat, addScripts, runHooks }: ScriptsTabProps) {
  const h = (k: string, v?: Record<string, unknown>) => api.t('ws.hwd.' + k, v);
  const [grp, setGrp] = useState('');
  const [pick, setPick] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [out, setOut] = useState<{ rows: ScriptRunRow[]; exit: number } | null>(null);
  const [miss, setMiss] = useState<string[]>([]);
  const shown = inGroup(lib, grp) as ScriptRecord[];
  const groups = groupsOf(lib) as string[];
  const toggle = (id: string) => setPick((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const loadList = async (e: ChangeEvent<HTMLInputElement>) => {
    const fs = Array.from(e.target.files || []);
    e.target.value = '';
    const list = fs.find((f) => /\.lst$/i.test(f.name));
    if (!list) { setMiss([h('fl_nolist')]); return; }
    const byName: Record<string, string> = {};
    for (const f of fs) if (f !== list) byName[f.name.toLowerCase()] = await f.text();
    const r = loadFileList(await list.text(), (p: string) => byName[base(p).toLowerCase()] ?? null) as { missing: string[]; scripts: { name: string; text: string; filePath?: string }[] };
    setMiss(r.missing);
    if (r.scripts.length) addScripts(r.scripts);
  };
  return (
    <>
      <Sec title={h('scripts')} testid="hwd-scripts">
        <Row>
          <Lab label={h('group')}><select value={grp} onChange={(e) => setGrp(e.target.value)} data-testid="hwd-gsel"><option value="">{h('all')}</option>{groups.map((g) => <option key={g} value={g}>{g}</option>)}</select></Lab>
          <Btn onClick={() => setOut(executeGroup(grp, null))} disabled={!grp} testid="hwd-exec-group">{h('exec_group')}</Btn>
          {(TRIGGERS as string[]).map((k) => <Btn key={k} onClick={() => { const rows = runHooks(k); setOut({ rows, exit: rows.reduce((m, r) => Math.max(m, r.exit), 0) }); }} testid={'hwd-run-hooks-' + k}>{h('run_hooks')}: {h('short_' + k)}</Btn>)}
          <Btn onClick={() => setOut(executeGroup(null, pick))} disabled={!pick.length} testid="hwd-exec-sel">{h('exec_sel', { n: pick.length })}</Btn>
          <Lab label={h('put_name')}><input type="text" value={name} onChange={(e) => setName(e.target.value)} data-testid="hwd-put-name" /></Lab>
          <Btn onClick={() => putGroup(pick, name)} disabled={!pick.length} testid="hwd-put">{h('put')}</Btn>
        </Row>
        <table className="c11-tbl" data-testid="hwd-table"><thead><tr><th /><th>{h('name')}</th><th>{h('code')}</th><th>{h('group')}</th><th>{h('hooks')}</th><th>{h('file')}</th></tr></thead>
          <tbody>{shown.map((s) => (
            <tr key={s.id} data-testid={'hwd-row-' + s.id} aria-selected={s.id === sel} style={{ background: s.id === sel ? '#F2EBDB' : undefined }}>
              <td><input type="checkbox" checked={pick.includes(s.id)} onChange={() => toggle(s.id)} aria-label={h('pick', { name: s.name })} data-testid={'hwd-pick-' + s.id} /></td>
              <td><button type="button" className="c11-chip" onClick={() => openScript(s.id)}>{s.name}</button></td><td className="c11-mono">{s.code || ''}</td><td>{s.group || ''}</td>
              <td>{(TRIGGERS as string[]).filter((k) => s.hooks && s.hooks[k]).map((k) => h('short_' + k)).join(' ') || '-'}</td><td className="c11-mono">{s.filePath || ''}</td></tr>))}</tbody></table>
        {out ? <div data-testid="hwd-out"><Chip kind={['good', 'warn', 'bad'][out.exit]}>{h('out', { n: out.rows.length, x: out.exit })}</Chip> {out.rows.map((r) => r.name + ' (' + r.exit + ')').join(', ')}</div> : null}
      </Sec>
      <Sec title={h('history')} testid="hwd-history">
        {history.length ? <table className="c11-tbl" data-testid="hwd-hist-table"><thead><tr><th>{h('time')}</th><th>{h('script')}</th><th>{h('exit')}</th><th /></tr></thead>
          <tbody>{history.slice(0, 50).map((e, i) => <tr key={i} data-testid={'hwd-hist-' + i}><td className="c11-mono">{e.at}</td><td>{e.name}{e.trigger ? ' [' + h('short_' + e.trigger) + ']' : ''}</td><td>{e.exit}</td>
            <td><Btn onClick={() => onRepeat(historyRepeat(history, i))} testid={'hwd-hist-repeat-' + i}>{h('repeat')}</Btn></td></tr>)}</tbody></table> : <div className="c11-note" data-testid="hwd-hist-none">{h('hist_none')}</div>}
      </Sec>
      <Sec title={h('filelist')} testid="hwd-filelist">
        <div className="c11-note">{h('filelist_note')}</div>
        <Row>
          <Btn onClick={() => download(api, 'script-library.lst', fileListText(lib), 'text/plain')} disabled={!lib.some((s) => s.filePath)} testid="hwd-fl-save">{h('fl_save')}</Btn>
          <label className="c11-btn">{h('fl_load')}<input type="file" multiple accept=".lst,.spd,.txt,.pscript,.scr" style={{ display: 'none' }} data-testid="hwd-fl-load" onChange={loadList} /></label>
        </Row>
        {miss.length ? <div className="c11-note" data-testid="hwd-fl-miss">{h('fl_miss', { list: miss.join(', ') })}</div> : null}
      </Sec>
    </>
  );
}
