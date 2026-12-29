// F26 Bulk editing: search and replace (scope column / table / project, match case, whole cell / word, count before Replace all, F3 repeat),
// group properties with "mixed" values and a before / after preview, fill / propagate / distribute / series, clipboard (rows with internal
// links, paste at the same level, text from Excel), new row / delete rows (bridging) / new phase. The rows: the table's selection (F09), else the
// Gantt selection, or a typed list ("A4..A9, A12"). Every operation is ONE api.commit = one undo step. Logic: workspace/logic/bulkEdit.js.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { tr } from '../../i18n/index.js';
import { useC01Css } from '../components/c01css.ts';
import { bus } from '../components/useBus.js';
import { parseIds, textFields, searchMatches, replaceMatches, GROUP_FIELDS, groupValues, applyGroup, fill, propagateDown, distribute, dragFill, copyRows, cutRows, pasteRows, pasteText, rowsToTsv, insertRow, insertAtPhaseLevel, deleteRows, newPhase } from '../logic/bulkEdit.js';
import { catalog } from '../logic/tableEngine.js';
import type { WinApi, WinWindowProps } from './winApi.ts';

const DAY0 = Date.UTC(2024, 6, 15);
const TABS = ['search', 'group', 'fill', 'clipboard', 'rows'];

export default function F26Window({ api, props, close }: WinWindowProps) {
  useC01Css();
  const T = (k: any, v?: any) => api.t('ws.f26.' + k, v);
  const [, setTick] = useState(0);
  useEffect(() => { const h = setInterval(() => setTick((n: any) => n + 1), 400); return () => clearInterval(h); }, []);
  const project = api.project();
  const [tab, setTab] = useState((props && props.tab) || 'search');
  const [selText, setSelText] = useState('');
  const [find, setFind] = useState(''), [repl, setRepl] = useState(''), [scope, setScope] = useState('project'), [field, setField] = useState((props && props.field) || 'name');
  const [matchCase, setMatchCase] = useState(false), [whole, setWhole] = useState('none'), [cursor, setCursor] = useState(-1);
  const [group, setGroup] = useState({});
  const [fillKey, setFillKey] = useState('dur'), [fillVal, setFillVal] = useState(''), [mode, setMode] = useState('increment');
  const [tsv, setTsv] = useState(''), [tsvKeys, setTsvKeys] = useState('name, dur');
  const [msg, setMsg] = useState('');
  const [rc, setRc] = useState({ prefix: '', postfix: '', volK: '', durK: '', fromN: '', repl: '' }); // Change activity and phase codes (on paste)
  const recode = Object.values(rc).some((v: any) => v !== '') ? rc : undefined;
  const repeatRef = useRef(!!(props && props.repeat));
  const day0 = api.app && api.app.startUTC ? api.app.startUTC() : DAY0;
  const ctx = { E: api.engine(), cpm: api.cpm(), day0, spider: !!(project && project.spiderSource) };
  const fields = useMemo(() => (project ? catalog('activities', project, ctx).filter((f: any) => f.editable) : []), [project]);
  if (!project) return <div className="c01" style={{ padding: 16 }}>{T('no_project')}</div>;
  const ro = api.role() === 'viewer';
  const tableSel = bus.get('tableSel');
  const typed = selText.trim() ? parseIds(selText, project) : null;
  const ids = typed ? typed.ids : tableSel && tableSel.view === 'activities' && tableSel.ids.length ? tableSel.ids : api.selection().filter((id: any) => project.activities.some((a: any) => a.id === id));
  const tableIds = (() => { const f = bus.get('filter'); return f && f.ids ? f.ids : project.activities.map((a: any) => a.id); })();
  const commit = (p: any, label?: any, note?: any) => {
    if (!p || p === project) { setMsg(T('nothing')); return false; }
    const r = api.commit(p, label);
    if (r && r.ok) { setMsg(note || T('done', { l: label })); return true; }
    setMsg(T('failed', { e: (r && r.error) || '' })); return false;
  };
  const done = (r: any, label?: any) => { if (r.errors && r.errors.length) { setMsg(r.errors.slice(0, 3).join(' · ')); return; } commit(r.project, label); };

  // ---- search
  const opts = { find, replace: repl, scope, field, ids: scope === 'project' ? null : tableIds, matchCase, whole };
  const matches = find ? searchMatches(project, opts) : [];
  const findNext = () => { if (!matches.length) { setMsg(T('no_match')); return; } const i = (cursor + 1) % matches.length; setCursor(i); api.select([matches[i].id]); setMsg(T('match_at', { i: i + 1, n: matches.length, id: matches[i].id })); };
  if (repeatRef.current && matches.length) { repeatRef.current = false; setTimeout(findNext, 0); } // opened with F3 from the table
  const onKey = (e: any) => { if (e.key === 'F3' || ((e.ctrlKey || e.metaKey) && (e.key === 'n' || e.key === 'N'))) { e.preventDefault(); findNext(); } };

  // ---- group properties
  const gv = ids.length ? groupValues(project, ids, ctx) : {};
  const gEdits = Object.fromEntries(Object.entries(group).filter(([, v]: any) => v !== undefined));
  const gPreview = Object.keys(gEdits).length && ids.length ? applyGroup(project, ids, gEdits, ctx) : null;
  const gField = (k: any, label?: any, kind?: any) => {
    const v = (gv as any)[k] || {}, edited = k in group, val = edited ? (group as any)[k] : v.mixed ? '' : (v.value ?? '');
    const set = (x: any) => setGroup({ ...group, [k]: x });
    const cls = 'c01-in' + (edited ? ' edited' : '');
    return (
      <div className="c01-f" key={k}><label>{label}{edited ? <button type="button" className="btn sm ghost" style={{ padding: '0 4px', marginLeft: 4 }} onClick={() => { const g = { ...group }; delete (g as any)[k]; setGroup(g); }}>↺</button> : null}</label>
        {kind === 'cal' ? <select className={cls} value={val} disabled={ro} data-testid={'f26-g-' + k} onChange={(e: any) => set(e.target.value)}>{v.mixed && !edited ? <option value="">{T('mixed')}</option> : null}{Object.values(project.calendars).map((c: any) => <option key={c.id} value={c.id}>{c.id + ' · ' + (c.name || '')}</option>)}</select>
          : kind === 'alap' ? <select className={cls} value={String(val)} disabled={ro} data-testid={'f26-g-' + k} onChange={(e: any) => set(e.target.value === 'true')}>{v.mixed && !edited ? <option value="">{T('mixed')}</option> : null}<option value="false">ASAP</option><option value="true">ALAP</option></select>
            : kind === 'dph' ? <select className={cls} value={val} disabled={ro} data-testid={'f26-g-' + k} onChange={(e: any) => set(e.target.value)}>{v.mixed && !edited ? <option value="">{T('mixed')}</option> : null}{['Duration', 'Productivity', 'Milestone', 'Hammock'].map((x: any) => <option key={x}>{x}</option>)}</select>
              : <input className={cls} value={val} placeholder={v.mixed ? T('mixed') : ''} disabled={ro} type={kind === 'date' ? 'date' : 'text'} data-testid={'f26-g-' + k} onChange={(e: any) => set(e.target.value)} />}
      </div>
    );
  };

  const selBox = (
    <div className="c01-row" style={{ marginBottom: 10 }}>
      <span className="c01-chip ink" data-testid="f26-nsel">{T('n_rows', { n: ids.length })}</span>
      <span className="c01-muted" style={{ maxWidth: 360, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{ids.join(', ') || T('select_hint')}</span>
      <input className="c01-in" style={{ width: 200 }} placeholder="A4..A9, A12" value={selText} data-testid="f26-sel" onChange={(e: any) => setSelText(e.target.value)} aria-label={T('typed_sel')} />
      {typed && typed.unknown.length ? <span className="c01-msg">{T('unknown', { list: typed.unknown.join(', ') })}</span> : null}
    </div>
  );
  const body = {
    search: () => (
      <>
        <div className="c01-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
          <div className="c01-f"><label>{T('find')}</label><input className="c01-in" value={find} aria-label={T('find')} data-testid="f26-find" onChange={(e: any) => { setFind(e.target.value); setCursor(-1); }} autoFocus /></div>
          <div className="c01-f"><label>{T('replace_with')}</label><input className="c01-in" value={repl} disabled={ro} aria-label={T('replace_with')} data-testid="f26-replace" onChange={(e: any) => setRepl(e.target.value)} /></div>
        </div>
        <div className="c01-row" style={{ margin: '10px 0' }}>
          <span className="c01-lbl">{T('scope')}</span>
          <span className="c01-seg">{['column', 'table', 'project'].map((s: any) => <button key={s} type="button" className={scope === s ? 'on' : ''} data-testid={'f26-scope-' + s} onClick={() => setScope(s)}>{T('scope_' + s)}</button>)}</span>
          {scope === 'column' ? <select className="c01-in" style={{ width: 160 }} value={field} onChange={(e: any) => setField(e.target.value)} data-testid="f26-field">{textFields(project).map((f: any) => <option key={f.key} value={f.key}>{f.label}</option>)}</select> : null}
          <label className="c01-check"><input type="checkbox" checked={matchCase} onChange={(e: any) => setMatchCase(e.target.checked)} data-testid="f26-case" />{T('match_case')}</label>
          <select className="c01-in" style={{ width: 150 }} value={whole} onChange={(e: any) => setWhole(e.target.value)} aria-label={tr('ws.au.whole')} data-testid="f26-whole"><option value="none">{T('w_none')}</option><option value="cell">{T('w_cell')}</option><option value="word">{T('w_word')}</option></select>
        </div>
        <table className="c01-tbl" data-testid="f26-matches"><thead><tr><th>ID</th><th>{T('field')}</th><th>{T('before')}</th><th>{T('after')}</th></tr></thead>
          <tbody>{matches.slice(0, 200).map((m: any, i?: any) => <tr key={m.id + m.field} style={i === cursor ? { background: 'var(--accent-soft)' } : null}><td className="c01-mono">{m.id}</td><td>{m.label}</td><td>{m.before}</td><td><b>{m.after}</b></td></tr>)}</tbody></table>
        <div className="c01-box" style={{ marginTop: 8, padding: '6px 10px' }}>{T('protected')}</div>
      </>
    ),
    group: () => (
      <>
        {selBox}
        {ids.length ? <div className="c01-grid">
          {gField('dur', T('f_dur'))}{gField('cal', T('f_cal'), 'cal')}{gField('alap', T('f_alap'), 'alap')}
          {gField('dph', T('f_dph'), 'dph')}{gField('priority', T('f_priority'))}{gField('volUnit', T('f_volunit'))}
          {gField('wbs', T('f_wbs'))}{gField('shortName', T('f_shortname'))}{gField('color', T('f_color'))}
          {gField('snet', T('f_snet'), 'date')}{gField('fnlt', T('f_fnlt'), 'date')}{gField('notes', T('f_notes'))}
          {(project.resources || []).map((r: any) => gField('req.' + r.id, r.id + ' ' + T('units')))}
        </div> : <p className="c01-muted">{T('select_hint')}</p>}
        {gPreview ? <div style={{ marginTop: 10 }}>
          <div className="c01-lbl" style={{ marginBottom: 4 }}>{T('preview', { n: gPreview.rows.length })}</div>
          {gPreview.errors.length ? <div className="c01-banner bad">{gPreview.errors.slice(0, 4).join(' · ')}</div> : null}
          <table className="c01-tbl" data-testid="f26-gpreview"><thead><tr><th>ID</th><th>{T('before')}</th><th>{T('after')}</th></tr></thead><tbody>{gPreview.rows.slice(0, 60).map((r: any) => <tr key={r.id}><td className="c01-mono">{r.id}</td><td>{r.before}</td><td><b>{r.after}</b></td></tr>)}</tbody></table>
        </div> : null}
      </>
    ),
    fill: () => (
      <>
        {selBox}
        <div className="c01-row" style={{ marginBottom: 8 }}>
          <span className="c01-lbl">{T('column')}</span>
          <select className="c01-in" style={{ width: 200 }} value={fillKey} onChange={(e: any) => setFillKey(e.target.value)} data-testid="f26-fill-key">{fields.map((f: any) => <option key={f.key} value={f.key}>{f.name}</option>)}</select>
          <input className="c01-in" style={{ width: 160 }} placeholder={T('value')} value={fillVal} onChange={(e: any) => setFillVal(e.target.value)} data-testid="f26-fill-val" />
        </div>
        <div className="c01-row">
          <button type="button" className="btn sm" disabled={ro || !ids.length} data-testid="f26-fill" onClick={() => done(fill('activities', project, ids, fillKey, fillVal, ctx), T('l_fill', { n: ids.length }))}>{T('fill_sel')} <span className="c01-kbd">Ctrl+D</span></button>
          <button type="button" className="btn sm" disabled={ro || ids.length < 2} data-testid="f26-propagate" onClick={() => done(propagateDown('activities', project, ids, fillKey, ctx), T('l_propagate'))}>{T('propagate')}</button>
          <button type="button" className="btn sm" disabled={ro || !ids.length} data-testid="f26-distribute" onClick={() => done(distribute('activities', project, ids, fillKey, fillVal, ctx), T('l_distribute'))}>{T('distribute')} <span className="c01-kbd">Alt+D</span></button>
          <span className="c01-seg">{['increment', 'repeat'].map((m: any) => <button key={m} type="button" className={mode === m ? 'on' : ''} onClick={() => setMode(m)}>{T('m_' + m)}</button>)}</span>
          <button type="button" className="btn sm" disabled={ro || ids.length < 2} data-testid="f26-series" onClick={() => done(dragFill('activities', project, ids, fillKey, 1, mode, ctx), T('l_series'))}>{T('series')}</button>
        </div>
        <p className="c01-muted" style={{ marginTop: 8 }}>{T('fill_note')}</p>
      </>
    ),
    clipboard: () => {
      const clip = bus.get('clip');
      const pasteWith = (o: any) => { const r = pasteRows(project, clip, ids[ids.length - 1], { ...o, recode }); if (r.error) { setMsg(T('recode_dup')); return; } commit(r.project, T('l_paste', { n: r.ids.length }), T('pasted', { ids: r.ids.join(', ') })); };
      return (
        <>
          {selBox}
          <div className="c01-row" style={{ marginBottom: 8 }}>
            <button type="button" className="btn sm ink" disabled={!ids.length} data-testid="f26-copy" onClick={() => { bus.set('clip', copyRows(project, ids)); const t = rowsToTsv(project, ids, ['id', 'name', 'dur', 'preds'], ctx); bus.set('clipText', t); try { const r = navigator.clipboard.writeText(t); if (r && r.catch) r.catch(() => {}); } catch { /* blocked */ } setMsg(T('copied', { ids: ids.join(', ') })); }}>{T('copy')} <span className="c01-kbd">Ctrl+C</span></button>
            <button type="button" className="btn sm" disabled={ro || !ids.length} data-testid="f26-cut" onClick={() => { const r = cutRows(project, ids); bus.set('clip', r.payload); bus.set('clipText', rowsToTsv(project, ids, ['id', 'name', 'dur', 'preds'], ctx)); commit(r.project, T('l_cut', { n: ids.length }), T('cut_done', { ids: ids.join(', ') })); }}>{T('cut')} <span className="c01-kbd">Ctrl+X</span></button>
            <button type="button" className="btn sm" disabled={ro || !clip || !ids.length} data-testid="f26-paste" onClick={() => pasteWith({})}>{T('paste')} <span className="c01-kbd">Ctrl+V</span></button>
            <button type="button" className="btn sm" disabled={ro || !clip || !ids.length} data-testid="f26-paste-level" onClick={() => pasteWith({ sameLevel: true })}>{T('paste_level')} <span className="c01-kbd">Ctrl+D</span></button>
          </div>
          <details style={{ marginBottom: 8 }} data-testid="f26-recode"><summary>{T('recode')}</summary>
            <div className="c01-row" style={{ gap: 6, flexWrap: 'wrap' }}>{[['prefix', 70], ['postfix', 70], ['volK', 60], ['durK', 60], ['fromN', 50], ['repl', 70]].map(([k, w]: any) => <label key={k}>{T('rc_' + k)} <input className="c01-in" style={{ width: w }} value={(rc as any)[k]} data-testid={'f26-rc-' + k} onChange={(e: any) => setRc((o: any) => ({ ...o, [k]: e.target.value }))} /></label>)}</div>
          </details>
          {clip ? <table className="c01-tbl" data-testid="f26-clip"><thead><tr><th>ID</th><th>{T('activity')}</th><th>{T('preds')}</th><th className="num">{T('dur')}</th></tr></thead>
            <tbody>{clip.acts.map((a: any) => <tr key={a.id}><td className="c01-mono">{a.id}</td><td>{a.name}</td><td className="c01-mono">{a.preds.map((l: any) => l.id + (l.type !== 'FS' ? l.type : '') + (l.lag ? '+' + l.lag : '')).join(', ') || '—'}</td><td className="num">{a.dur}</td></tr>)}</tbody></table> : <p className="c01-muted">{T('clip_empty')}</p>}
          <p className="c01-muted">{T('clip_note')}</p>
          <div className="c01-lbl" style={{ margin: '10px 0 4px' }}>{T('paste_text')}</div>
          <div className="c01-row" style={{ alignItems: 'flex-start', flexWrap: 'nowrap' }}>
            <textarea className="c01-code" style={{ minHeight: 70 }} value={tsv} onChange={(e: any) => setTsv(e.target.value)} placeholder={'Zone A\t8\nZone B\t7'} data-testid="f26-tsv" aria-label={T('paste_text')} />
            <div style={{ width: 220 }}><div className="c01-f"><label>{T('columns')}</label><input className="c01-in" value={tsvKeys} onChange={(e: any) => setTsvKeys(e.target.value)} data-testid="f26-tsv-keys" /></div>
              <button type="button" className="btn sm" style={{ marginTop: 6 }} disabled={ro || !ids.length || !tsv} data-testid="f26-tsv-apply" onClick={() => { const r = pasteText('activities', project, ids, tsvKeys.split(/[,\s]+/).filter(Boolean), tsv, ctx); if (r.filled) commit(r.project, T('l_paste_text', { n: r.filled }), T('pasted_text', { n: r.filled, s: r.skipped }) + (r.errors.length ? ' · ' + r.errors[0] : '')); else setMsg(T('pasted_text', { n: 0, s: r.skipped }) + (r.errors.length ? ' · ' + r.errors[0] : '')); }}>{T('paste_cells')}</button></div>
          </div>
        </>
      );
    },
    rows: () => {
      const anchor = ids[ids.length - 1];
      const prev = ids.length ? deleteRows(project, ids).bridged : [];
      return (
        <>
          {selBox}
          <table className="c01-tbl"><tbody>
            <tr><td><span className="c01-kbd">Ins</span></td><td><b>{T('new_row')}</b><div className="c01-muted">{T('new_row_hint')}</div></td><td><button type="button" className="btn sm" disabled={ro} data-testid="f26-ins" onClick={() => { const r = insertRow(project, anchor); commit(r.project, T('l_new', { id: r.id }), T('inserted', { id: r.id })); }}>{T('do')}</button></td></tr>
            <tr><td></td><td><b>{T('ins_level')}</b><div className="c01-muted">{T('ins_level_hint')}</div></td><td><button type="button" className="btn sm" disabled={ro || !anchor} data-testid="f26-ins-level" onClick={() => { const r = insertAtPhaseLevel(project, anchor); if ((r as any).error) return api.toast(T('ins_level_top')); commit((r as any).project, T('l_new', { id: (r as any).id }), T('inserted', { id: (r as any).id })); }}>{T('do')}</button></td></tr>
            <tr><td><span className="c01-kbd">Del</span></td><td><b>{T('delete_rows')}</b><div className="c01-muted">{T('delete_hint')}</div></td><td><button type="button" className="btn sm" disabled={ro || !ids.length} data-testid="f26-del" onClick={() => { const r = deleteRows(project, ids); commit(r.project, T('l_delete', { n: ids.length }), T('deleted', { ids: ids.join(', ') })); }}>{T('do')}</button></td></tr>
            <tr><td><span className="c01-kbd">Alt+Ins</span></td><td><b>{T('phase_same')}</b><div className="c01-muted">{T('phase_hint')}</div></td><td><button type="button" className="btn sm" disabled={ro || !anchor} data-testid="f26-phase" onClick={() => { const r = newPhase(project, anchor, 'same'); commit(r.project, T('l_phase', { w: r.wbs }), T('phase_done', { w: r.wbs, id: r.id })); }}>{T('do')}</button></td></tr>
            <tr><td><span className="c01-kbd">Ctrl+Alt+Ins</span></td><td><b>{T('phase_below')}</b><div className="c01-muted">{T('phase_hint')}</div></td><td><button type="button" className="btn sm" disabled={ro || !anchor} data-testid="f26-phase-below" onClick={() => { const r = newPhase(project, anchor, 'below'); commit(r.project, T('l_phase', { w: r.wbs }), T('phase_done', { w: r.wbs, id: r.id })); }}>{T('do')}</button></td></tr>
          </tbody></table>
          {prev.length ? <div className="c01-box" style={{ marginTop: 10 }} data-testid="f26-bridge">{prev.map((b: any) => <div key={b.id} className="c01-mono" style={{ fontSize: 11.5 }}>{T('bridge', { id: b.id, was: b.was.join(', ') || '—', succ: b.succ.join(', ') || '—' })}</div>)}</div> : null}
        </>
      );
    },
  };
  const foot = {
    search: <><button type="button" className="btn sm" onClick={findNext} data-testid="f26-next">{T('find_next')} <span className="c01-kbd">F3</span></button>
      <button type="button" className="btn sm" disabled={ro || cursor < 0 || !matches[cursor]} onClick={() => commit(replaceMatches(project, [matches[cursor]]).project, T('l_replace', { n: 1 }))}>{T('replace')}</button>
      <button type="button" className="btn sm primary" disabled={ro || !matches.length} data-testid="f26-replace-all" onClick={() => { const r = replaceMatches(project, matches); if (r.errors.length) setMsg(r.errors.join(' · ')); else commit(r.project, T('l_replace', { n: r.changed }), T('replaced', { n: r.changed })); }}>{T('replace_all', { n: matches.length })}</button></>,
    group: <button type="button" className="btn sm primary" disabled={ro || !gPreview || !gPreview.rows.length || gPreview.errors.length > 0} data-testid="f26-g-apply" onClick={() => { if (commit(gPreview!.project, T('l_group', { n: gPreview!.rows.length }))) setGroup({}); }}>{T('apply_group', { n: gPreview ? gPreview.rows.length : 0 })}</button>,
  };
  return (
    <div className="c01" tabIndex={0} onKeyDown={onKey} data-testid="f26">
      <div className="c01-head"><b>{T('title')}</b><span className="sub">{T('sub')}</span><span className="grow" />{close ? <button type="button" className="x" aria-label={T('close')} onClick={close}>×</button> : null}</div>
      <div className="c01-tb"><span className="c01-seg" role="tablist" aria-label={tr('ws.a11y.sections')}>{TABS.map((t: any) => <button key={t} type="button" role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} data-testid={'f26-tab-' + t} onClick={() => setTab(t)}>{T('tab_' + t)}</button>)}</span>
        {ro ? <span className="c01-chip warn">{T('viewer')}</span> : null}</div>
      <div className="c01-page">{(body as any)[tab]()}</div>
      <div className="c01-foot"><span className="note" data-testid="f26-msg">{tab === 'search' ? (find ? T('count', { n: matches.length }) + ' · ' : '') + msg : msg}</span>{(foot as any)[tab] || null}</div>
    </div>
  );
}
