// F14 Resource Gantt editing (Spider help: add / edit / delete / move departments and resources, resource and group pop-up menus, Replace assignments,
// enclose into a group). The rows of the department view, the right-click menus and the small dialogs. Data model: logic/propsKit.js (departments, groups,
// Replace assignments) and resMaster.js (resources). Every change is one saveProject, so Undo reverts it.
import React from 'react';
import * as PK from '../logic/propsKit.js';
import * as MST from '../logic/resMaster.js';
import * as LD from '../logic/loading.js';
import { S, mono, Btn, Sel, saveProject } from './c05ui.jsx';

// the colour and the cut set live for the session, like the Spider clipboard
const clip = { color: null, cut: null };

/** department view rows: each department (indented by level) with its own resources under it, then the resources that are in none */
export function deptTreeRows(p, cur, t) {
  const dr = PK.deptRows(p), byId = new Map(cur.res.map(r => [r.id, r])), placed = new Set();
  const out = [];
  for (const d of dr) {
    const rs = cur.res.filter(r => d.ids.includes(r.id)), g = LD.sumGroup(rs);
    out.push({ id: 'd:' + d.id, dept: d.id, deptKind: d.kind, name: d.name, sub: d.short || String(d.ids.length), color: d.color || (d.kind === 'group' ? '#7D5BA6' : '#14332C'), cap: g.cap, deficit: g.deficit, peak: g.peak, over: g.overDays, series: g.series, avail: g.avail, group: true, depth: d.depth });
    for (const id of d.own) { const r = byId.get(id); if (!r) continue; placed.add(id); out.push(resRow(r, d.depth + 1, d.id)); }
  }
  for (const r of cur.res) if (!placed.has(r.id)) out.push(resRow(r, 0, null));
  return out;
}
const resRow = (r, depth, inDept) => ({ id: r.id, name: r.name, sub: r.id, color: r.color, cap: r.capAtPeak, deficit: r.counted ? r.deficit : 0, peak: r.peak, over: r.counted ? r.overDays : 0, series: r.series, avail: r.avail, counted: r.counted, res: r, depth, inDept });

/** the pop-up for one row; sel = ids of the selected rows (the row itself when it was not selected) */
export function rowMenu({ api, t, p, row, sel, view, setView, setDlg, run, bump }) {
  const tt = (k, v) => t('ws.pr.' + k, v);
  const ids = sel.includes(row.id) ? sel : [row.id];
  const resIds = ids.filter(i => !i.startsWith('d:') && !i.startsWith('c:')), deptIds = ids.filter(i => i.startsWith('d:')).map(i => i.slice(2));
  const items = [];
  const add = (id, label, fn, extra) => items.push({ id, label, run: fn, ...extra });
  if (row.res) {
    add('props', tt('g_props'), () => api.open('F104', { kind: 'res', ids: resIds }));
    add('report', tt('g_table_report'), () => api.open('F17', { id: row.id }));
  } else if (row.dept) {
    add('props', tt('g_props'), () => api.open('F104', { kind: 'dept', ids: deptIds }));
    add('new_same', tt('g_new_dept_same'), () => setDlg({ kind: 'dept', sameLevelAs: row.dept }));
    add('new_sub', tt('g_new_dept_sub'), () => setDlg({ kind: 'dept', parent: row.dept }));
  }
  const colorOf = (id) => (id.startsWith('d:') ? (PK.readDepts(p).find(d => d.id === id.slice(2)) || {}).color : (p.resources.find(r => r.id === id) || {}).color);
  add('copycolor', tt('g_copy_color'), () => { clip.color = colorOf(row.id) || row.color; });
  add('pastecolor', tt('g_paste_color'), () => {
    if (!clip.color) return setDlg({ kind: 'msg', tone: 'bad', text: tt('g_no_color') });
    let q = api.project();
    for (const id of ids) { const r = id.startsWith('d:') ? PK.setDept(q, id.slice(2), { color: clip.color }) : PK.setProps(q, 'res', [id], { color: clip.color }); if (r.error) return setDlg({ kind: 'msg', tone: 'bad', text: tt('g_err', { why: r.error }) }); q = r.project; }
    run({ project: q }, tt('g_paste_color'), tt('g_pasted_color'));
  }, { disabled: !clip.color });
  add('only', tt('g_only_selected'), () => setView(v => ({ ...v, only: new Set(ids) })));
  add('hide', tt('g_hide'), () => setView(v => ({ ...v, hidden: new Set([...v.hidden, ...ids]) })));
  add('over', tt('g_only_over'), () => setView(v => ({ ...v, over: true })));
  if (view.only || view.hidden.size || view.over) add('showall', tt('g_show_all'), () => setView({ hidden: new Set(), only: null, over: false }));
  if (resIds.length) {
    add('cut', tt('g_cut'), () => { clip.cut = resIds; });
    add('copy', tt('g_copy'), () => { clip.cut = resIds; });
    add('enclose', tt('g_enclose'), () => setDlg({ kind: 'enclose', ids: resIds }));
    add('replace', tt('g_replace'), () => setDlg({ kind: 'replace', from: resIds[0] }));
    if (row.inDept) add('exclude', tt('g_exclude'), () => run(PK.excludeFromStructure(api.project(), resIds), tt('g_exclude')));
    add('delres', tt('g_delete'), () => setDlg({ kind: 'delres', ids: resIds }));
  }
  if (row.dept) {
    add('paste', tt('g_paste'), () => run(PK.moveToDept(api.project(), clip.cut || [], row.dept), tt('g_paste')), { disabled: !clip.cut });
    add('top', tt('g_move_to_top'), () => run(PK.moveDept(api.project(), row.dept, null), tt('g_move_to_top')));
    add('deldept', tt('g_delete_dept'), () => run(PK.removeDept(api.project(), row.dept), tt('g_delete_dept')));
  }
  return items;
}

/** the small dialogs above the Gantt: new resource / department, enclose, Replace assignments, delete resource, a message */
export function EditDialog({ api, t, p, dlg, setDlg, run, selActs }) {
  const tt = (k, v) => t('ws.pr.' + k, v);
  const [a, setA] = React.useState(''), [b, setB] = React.useState('');
  const [to, setTo] = React.useState(''), [scope, setScope] = React.useState('all');
  React.useEffect(() => { setA(''); setB(''); setTo(''); setScope('all'); }, [dlg && dlg.kind, dlg && dlg.from]);
  if (!dlg) return null;
  const close = () => setDlg(null);
  const box = (children, tid) => <div style={{ ...S.card, padding: 10, margin: '0 14px 8px', display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }} role="group" data-testid={tid}>{children}</div>;
  const field = (label, val, set, tid, w = 120) => <label style={{ display: 'flex', gap: 4, alignItems: 'center' }}><span style={S.lbl}>{label}</span><input data-testid={tid} value={val} onChange={e => set(e.target.value)} style={{ ...S.input, width: w }} /></label>;
  const why = (e) => tt('e_' + e, {}) !== 'ws.pr.e_' + e ? tt('e_' + e) : e;
  const key = (go) => ({ onKeyDown: (e) => { if (e.key === 'Enter') go(); else if (e.key === 'Escape') close(); } });
  if (dlg.kind === 'msg') return box(<><span style={dlg.tone === 'bad' ? { color: 'var(--bad-ink)' } : { color: 'var(--ok-ink)' }} role="status" data-testid="f14e-msg">{dlg.text}</span><Btn onClick={close}>{tt('g_cancel')}</Btn></>, 'f14e-box');
  if (dlg.kind === 'res') {
    const go = () => {
      let r = MST.addResource(api.project(), { id: a, name: b, cap: 1, perHour: 0 });
      if (r.error) return setDlg({ ...dlg, err: why(r.error) });
      if (dlg.dept) r = PK.moveToDept(r.project, [a.trim()], dlg.dept);
      if (run(r, tt('g_new_res'))) close();
    };
    return box(<span {...key(go)} style={{ display: 'contents' }}>{field(tt('g_code'), a, setA, 'f14e-code', 80)}{field(tt('g_name'), b, setB, 'f14e-name', 200)}<Btn kind="primary" onClick={go} testid="f14e-go">{tt('g_add')}</Btn><Btn onClick={close}>{tt('g_cancel')}</Btn>{dlg.err ? <span style={{ color: 'var(--bad-ink)' }} role="alert">{dlg.err}</span> : null}</span>, 'f14e-box');
  }
  if (dlg.kind === 'dept') {
    const go = () => {
      const r = PK.addDept(api.project(), { name: a, parent: dlg.parent || null, sameLevelAs: dlg.sameLevelAs || null });
      if (r.error) return setDlg({ ...dlg, err: why(r.error) });
      if (run(r, tt('g_new_dept'))) close();
    };
    return box(<span {...key(go)} style={{ display: 'contents' }}>{field(tt('g_name'), a, setA, 'f14e-dname', 220)}<Btn kind="primary" onClick={go} testid="f14e-go">{tt('g_add')}</Btn><Btn onClick={close}>{tt('g_cancel')}</Btn>{dlg.err ? <span style={{ color: 'var(--bad-ink)' }} role="alert">{dlg.err}</span> : null}</span>, 'f14e-box');
  }
  if (dlg.kind === 'enclose') {
    const go = () => { const r = PK.encloseResources(api.project(), dlg.ids, a); if (r.error) return setDlg({ ...dlg, err: why(r.error) }); if (run(r, tt('g_enclose'))) close(); };
    return box(<span {...key(go)} style={{ display: 'contents' }}>{field(tt('g_group_name'), a, setA, 'f14e-gname', 220)}<Btn kind="primary" onClick={go} testid="f14e-go">{tt('g_add')}</Btn><Btn onClick={close}>{tt('g_cancel')}</Btn>{dlg.err ? <span style={{ color: 'var(--bad-ink)' }} role="alert">{dlg.err}</span> : null}</span>, 'f14e-box');
  }
  if (dlg.kind === 'replace') {
    const opts = p.resources.map(r => ({ value: r.id, label: r.id + ' ' + r.name }));
    const from = dlg.from || p.resources[0].id, tgt = to || (p.resources.find(r => r.id !== from) || {}).id;
    const go = () => {
      const r = PK.replaceAssignments(api.project(), { from, to: tgt, acts: scope === 'sel' ? selActs : null });
      if (r.error) return setDlg({ ...dlg, err: r.error === 'none' ? tt('g_rep_none') : r.error === 'same' ? tt('g_rep_same') : tt('g_err', { why: r.error }) });
      if (run(r, tt('g_replace'), tt('g_rep_done', { n: r.n }))) close();
    };
    return box(<>
      <span style={S.lbl}>{tt('g_rep_from')}</span><Sel value={from} onChange={(v) => setDlg({ ...dlg, from: v })} options={opts} testid="f14e-from" label={tt('g_rep_from')} />
      <span style={S.lbl}>{tt('g_rep_to')}</span><Sel value={tgt} onChange={setTo} options={opts} testid="f14e-to" label={tt('g_rep_to')} />
      <span style={S.lbl}>{tt('g_rep_scope')}</span><Sel value={scope} onChange={setScope} options={[{ value: 'all', label: tt('g_rep_all') }, ...(selActs.length ? [{ value: 'sel', label: tt('g_rep_sel', { n: selActs.length }) }] : [])]} testid="f14e-scope" label={tt('g_rep_scope')} />
      <Btn kind="primary" onClick={go} testid="f14e-go">{tt('g_rep_go')}</Btn><Btn onClick={close}>{tt('g_cancel')}</Btn>{dlg.err ? <span style={{ color: 'var(--bad-ink)' }} role="alert">{dlg.err}</span> : null}</>, 'f14e-box');
  }
  if (dlg.kind === 'delres') {
    const n = dlg.ids.reduce((s, id) => s + (MST.removeResource(p, id).n || 0), 0);
    const go = () => {
      let q = p;
      for (const id of dlg.ids) { q = PK.excludeFromStructure(q, [id]).project || q; const r = MST.removeResource(q, id, { withAssignments: true }); if (r.error) return setDlg({ ...dlg, err: r.error }); q = r.project; }
      if (run({ project: q }, tt('g_delete'))) close();
    };
    return box(<><span role="alert" data-testid="f14e-del-text">{n ? tt('g_in_use', { n }) : dlg.ids.join(', ') + ' ?'}</span><Btn kind="primary" onClick={go} testid="f14e-go">{tt('g_confirm')}</Btn><Btn onClick={close}>{tt('g_cancel')}</Btn></>, 'f14e-box');
  }
  return null;
}

/** toolbar of the Gantt tab: New resource, New department, Replace assignments, and the hidden-rows notice */
export function EditBar({ t, setDlg, view, setView, selDept, nSel }) {
  const tt = (k, v) => t('ws.pr.' + k, v);
  const hid = view.hidden.size + (view.only ? 1 : 0) + (view.over ? 1 : 0);
  return (
    <div style={{ display: 'flex', gap: 6, padding: '0 14px 6px', alignItems: 'center', flexWrap: 'wrap' }} data-testid="f14e-bar">
      <Btn onClick={() => setDlg({ kind: 'res', dept: selDept })} testid="f14e-newres">{tt('g_new_res')}</Btn>
      <Btn onClick={() => setDlg({ kind: 'dept', parent: selDept || null })} testid="f14e-newdept">{tt('g_new_dept')}</Btn>
      <Btn onClick={() => setDlg({ kind: 'replace' })} testid="f14e-replace">{tt('g_replace')}</Btn>
      {nSel ? <span style={{ ...S.sub, fontFamily: mono }} data-testid="f14e-nsel">{tt('g_selected', { n: nSel })}</span> : null}
      {hid ? <Btn onClick={() => setView({ hidden: new Set(), only: null, over: false })} testid="f14e-unhide">{tt('g_unhide')}</Btn> : null}
    </div>
  );
}

/** commit helper shared by the F14 menus: result of a propsKit / resMaster call -> saveProject, message, bump. Returns true when saved. */
export function makeRun(api, t, setDlg, bump) {
  return (r, label, okText) => {
    const tt = (k, v) => t('ws.pr.' + k, v);
    if (!r || r.error) { setDlg({ kind: 'msg', tone: 'bad', text: tt('g_err', { why: r ? r.error : '?' }) }); return false; }
    const res = saveProject(api, api.project(), r.project, label);
    bump();
    if (res && res.ok === false) { setDlg({ kind: 'msg', tone: 'bad', text: res.error || tt('err_commit') }); return false; }
    setDlg({ kind: 'msg', tone: 'ok', text: okText || tt('g_done') });
    return true;
  };
}
