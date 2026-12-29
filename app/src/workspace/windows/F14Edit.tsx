// F14 Resource Gantt editing (Spider help: add / edit / delete / move departments and resources, resource and group pop-up menus, Replace assignments,
// enclose into a group). The rows of the department view, the right-click menus and the small dialogs. Data model: logic/propsKit.js (departments, groups,
// Replace assignments) and resMaster.js (resources). Every change is one saveProject, so Undo reverts it.
import React, { useState, useEffect } from 'react';
import type { Dispatch, KeyboardEvent, ReactNode, SetStateAction } from 'react';
import * as PK from '../logic/propsKit.ts';
import * as MST from '../logic/resMaster.js';
import * as LD from '../logic/loading.js';
import { S, mono, Btn, Sel, saveProject } from './c05ui.tsx';
import type { C05Api } from './c05ui.tsx';

type TranslateFn = (k: string, v?: Record<string, unknown>) => string;

export interface F14ResourceSeries {
  id: string;
  name: string;
  color?: string;
  capAtPeak: number;
  counted?: boolean;
  deficit: number;
  peak: number;
  overDays: number;
  series: unknown;
  avail: unknown;
}

export interface F14Row {
  id: string;
  dept?: string;
  deptKind?: string;
  name: string;
  sub: string;
  color?: string;
  cap: number;
  deficit: number;
  peak: number;
  over: number;
  series: unknown;
  avail: unknown;
  group?: boolean;
  counted?: boolean;
  res?: F14ResourceSeries;
  depth: number;
  inDept?: string | null;
}

export interface F14ViewFilter {
  hidden: Set<string>;
  only: Set<string> | null;
  over: boolean;
}

export interface F14DlgState {
  kind: 'msg' | 'res' | 'dept' | 'enclose' | 'replace' | 'delres';
  tone?: 'ok' | 'bad';
  text?: string;
  dept?: string | null;
  parent?: string | null;
  sameLevelAs?: string | null;
  ids?: string[];
  from?: string;
  err?: string;
}

export interface F14Project {
  resources: { id: string; name: string; color?: string }[];
  [k: string]: unknown;
}

export interface F14Api extends C05Api {
  open: (id: string, props?: unknown) => void;
  project: () => F14Project;
}

type RunFn = (r: { error?: string; project?: unknown; n?: number } | null | undefined, label: string, okText?: string) => boolean;

// the colour and the cut set live for the session, like the Spider clipboard
const clip: { color: string | null; cut: string[] | null } = { color: null, cut: null };

/** department view rows: each department (indented by level) with its own resources under it, then the resources that are in none */
export function deptTreeRows(p: F14Project, cur: { res: F14ResourceSeries[] }, _t?: TranslateFn): F14Row[] {
  void _t;
  const dr = PK.deptRows(p) as { id: string; kind: string; name: string; short?: string; color?: string; ids: string[]; own: string[]; depth: number }[];
  const byId = new Map<string, F14ResourceSeries>(cur.res.map(r => [r.id, r])), placed = new Set<string>();
  const out: F14Row[] = [];
  for (const d of dr) {
    const rs = cur.res.filter(r => d.ids.includes(r.id)), g = LD.sumGroup(rs);
    out.push({ id: 'd:' + d.id, dept: d.id, deptKind: d.kind, name: d.name, sub: d.short || String(d.ids.length), color: d.color || (d.kind === 'group' ? '#7D5BA6' : '#171717'), cap: g.cap, deficit: g.deficit, peak: g.peak, over: g.overDays, series: g.series, avail: g.avail, group: true, depth: d.depth });
    for (const id of d.own) { const r = byId.get(id); if (!r) continue; placed.add(id); out.push(resRow(r, d.depth + 1, d.id)); }
  }
  for (const r of cur.res) if (!placed.has(r.id)) out.push(resRow(r, 0, null));
  return out;
}
const resRow = (r: F14ResourceSeries, depth: number, inDept: string | null): F14Row => ({ id: r.id, name: r.name, sub: r.id, color: r.color, cap: r.capAtPeak, deficit: r.counted ? r.deficit : 0, peak: r.peak, over: r.counted ? r.overDays : 0, series: r.series, avail: r.avail, counted: r.counted, res: r, depth, inDept });

export interface RowMenuArgs {
  api: F14Api;
  t: TranslateFn;
  p: F14Project;
  row: F14Row;
  sel: string[];
  view: F14ViewFilter;
  setView: Dispatch<SetStateAction<F14ViewFilter>>;
  setDlg: Dispatch<SetStateAction<F14DlgState | null>>;
  run: RunFn;
  bump?: () => void;
}

/** the pop-up for one row; sel = ids of the selected rows (the row itself when it was not selected) */
export function rowMenu({ api, t, p, row, sel, view, setView, setDlg, run }: RowMenuArgs) {
  const tt = (k: string, v?: Record<string, unknown>) => t('ws.pr.' + k, v);
  const ids = sel.includes(row.id) ? sel : [row.id];
  const resIds = ids.filter(i => !i.startsWith('d:') && !i.startsWith('c:')), deptIds = ids.filter(i => i.startsWith('d:')).map(i => i.slice(2));
  const items: { id: string; label: string; run: () => void; disabled?: boolean }[] = [];
  const add = (id: string, label: string, fn: () => void, extra?: { disabled?: boolean }) => items.push({ id, label, run: fn, ...extra });
  if (row.res) {
    add('props', tt('g_props'), () => api.open('F104', { kind: 'res', ids: resIds }));
    add('report', tt('g_table_report'), () => api.open('F17', { id: row.id }));
  } else if (row.dept) {
    add('props', tt('g_props'), () => api.open('F104', { kind: 'dept', ids: deptIds }));
    add('new_same', tt('g_new_dept_same'), () => setDlg({ kind: 'dept', sameLevelAs: row.dept }));
    add('new_sub', tt('g_new_dept_sub'), () => setDlg({ kind: 'dept', parent: row.dept }));
  }
  const colorOf = (id: string): string | undefined => (id.startsWith('d:') ? ((PK.readDepts(p) as { id: string; color?: string }[]).find(d => d.id === id.slice(2)) || {}).color : (p.resources.find(r => r.id === id) || {}).color);
  add('copycolor', tt('g_copy_color'), () => { clip.color = colorOf(row.id) || row.color || null; });
  add('pastecolor', tt('g_paste_color'), () => {
    if (!clip.color) { setDlg({ kind: 'msg', tone: 'bad', text: tt('g_no_color') }); return; }
    let q = api.project();
    for (const id of ids) { const r = id.startsWith('d:') ? PK.setDept(q, id.slice(2), { color: clip.color }) : PK.setProps(q, 'res', [id], { color: clip.color }); if (r.error) { setDlg({ kind: 'msg', tone: 'bad', text: tt('g_err', { why: r.error }) }); return; } q = r.project; }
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

export interface EditDialogProps {
  api: F14Api;
  t: TranslateFn;
  p: F14Project;
  dlg: F14DlgState | null;
  setDlg: Dispatch<SetStateAction<F14DlgState | null>>;
  run: RunFn;
  selActs: string[];
}

/** the small dialogs above the Gantt: new resource / department, enclose, Replace assignments, delete resource, a message */
export function EditDialog({ api, t, p, dlg, setDlg, run, selActs }: EditDialogProps) {
  const tt = (k: string, v?: Record<string, unknown>) => t('ws.pr.' + k, v);
  const [a, setA] = useState<string>('');
  const [b, setB] = useState<string>('');
  const [to, setTo] = useState<string>('');
  const [scope, setScope] = useState<string>('all');
  useEffect(() => { setA(''); setB(''); setTo(''); setScope('all'); }, [dlg && dlg.kind, dlg && dlg.from]);
  if (!dlg) return null;
  const close = () => setDlg(null);
  const box = (children: ReactNode, tid: string) => <div style={{ ...S.card, padding: 10, margin: '0 14px 8px', display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }} role="group" data-testid={tid}>{children}</div>;
  const field = (label: string, val: string, set: (v: string) => void, tid: string, w = 120) => <label style={{ display: 'flex', gap: 4, alignItems: 'center' }}><span style={S.lbl}>{label}</span><input data-testid={tid} value={val} onChange={e => set(e.target.value)} style={{ ...S.input, width: w }} /></label>;
  const why = (e: string) => (tt('e_' + e, {}) !== 'ws.pr.e_' + e ? tt('e_' + e) : e);
  const key = (go: () => void) => ({ onKeyDown: (e: KeyboardEvent<HTMLSpanElement>) => { if (e.key === 'Enter') go(); else if (e.key === 'Escape') close(); } });
  if (dlg.kind === 'msg') return box(<><span style={dlg.tone === 'bad' ? { color: 'var(--bad-ink)' } : { color: 'var(--ok-ink)' }} role="status" data-testid="f14e-msg">{dlg.text}</span><Btn onClick={close}>{tt('g_cancel')}</Btn></>, 'f14e-box');
  if (dlg.kind === 'res') {
    const go = () => {
      let r = MST.addResource(api.project(), { id: a, name: b, cap: 1, perHour: 0, color: undefined });
      if (r.error) { setDlg({ ...dlg, err: why(r.error) }); return; }
      if (dlg.dept) r = PK.moveToDept(r.project, [a.trim()], dlg.dept);
      if (run(r, tt('g_new_res'))) close();
    };
    return box(<span {...key(go)} style={{ display: 'contents' }}>{field(tt('g_code'), a, setA, 'f14e-code', 80)}{field(tt('g_name'), b, setB, 'f14e-name', 200)}<Btn kind="primary" onClick={go} testid="f14e-go">{tt('g_add')}</Btn><Btn onClick={close}>{tt('g_cancel')}</Btn>{dlg.err ? <span style={{ color: 'var(--bad-ink)' }} role="alert">{dlg.err}</span> : null}</span>, 'f14e-box');
  }
  if (dlg.kind === 'dept') {
    const go = () => {
      const r = PK.addDept(api.project(), { name: a, parent: (dlg.parent || null) as never, sameLevelAs: (dlg.sameLevelAs || null) as never });
      if (r.error) { setDlg({ ...dlg, err: why(r.error) }); return; }
      if (run(r, tt('g_new_dept'))) close();
    };
    return box(<span {...key(go)} style={{ display: 'contents' }}>{field(tt('g_name'), a, setA, 'f14e-dname', 220)}<Btn kind="primary" onClick={go} testid="f14e-go">{tt('g_add')}</Btn><Btn onClick={close}>{tt('g_cancel')}</Btn>{dlg.err ? <span style={{ color: 'var(--bad-ink)' }} role="alert">{dlg.err}</span> : null}</span>, 'f14e-box');
  }
  if (dlg.kind === 'enclose') {
    const go = () => { const r = PK.encloseResources(api.project(), dlg.ids || [], a) as { error?: string; project?: unknown }; if (r.error) { setDlg({ ...dlg, err: why(r.error) }); return; } if (run(r, tt('g_enclose'))) close(); };
    return box(<span {...key(go)} style={{ display: 'contents' }}>{field(tt('g_group_name'), a, setA, 'f14e-gname', 220)}<Btn kind="primary" onClick={go} testid="f14e-go">{tt('g_add')}</Btn><Btn onClick={close}>{tt('g_cancel')}</Btn>{dlg.err ? <span style={{ color: 'var(--bad-ink)' }} role="alert">{dlg.err}</span> : null}</span>, 'f14e-box');
  }
  if (dlg.kind === 'replace') {
    const opts = p.resources.map(r => ({ value: r.id, label: r.id + ' ' + r.name }));
    const from = dlg.from || (p.resources[0] && p.resources[0].id) || '', tgt = to || (p.resources.find(r => r.id !== from) || { id: '' }).id;
    const go = () => {
      const r = PK.replaceAssignments(api.project(), { from, to: tgt, acts: (scope === 'sel' ? selActs : null) as never });
      if (r.error) { setDlg({ ...dlg, err: r.error === 'none' ? tt('g_rep_none') : r.error === 'same' ? tt('g_rep_same') : tt('g_err', { why: r.error }) }); return; }
      if (run(r, tt('g_replace'), tt('g_rep_done', { n: r.n }))) close();
    };
    return box(<>
      <span style={S.lbl}>{tt('g_rep_from')}</span><Sel value={from} onChange={(v) => setDlg({ ...dlg, from: v })} options={opts} testid="f14e-from" label={tt('g_rep_from')} />
      <span style={S.lbl}>{tt('g_rep_to')}</span><Sel value={tgt} onChange={setTo} options={opts} testid="f14e-to" label={tt('g_rep_to')} />
      <span style={S.lbl}>{tt('g_rep_scope')}</span><Sel value={scope} onChange={setScope} options={[{ value: 'all', label: tt('g_rep_all') }, ...(selActs.length ? [{ value: 'sel', label: tt('g_rep_sel', { n: selActs.length }) }] : [])]} testid="f14e-scope" label={tt('g_rep_scope')} />
      <Btn kind="primary" onClick={go} testid="f14e-go">{tt('g_rep_go')}</Btn><Btn onClick={close}>{tt('g_cancel')}</Btn>{dlg.err ? <span style={{ color: 'var(--bad-ink)' }} role="alert">{dlg.err}</span> : null}</>, 'f14e-box');
  }
  if (dlg.kind === 'delres') {
    const ids = dlg.ids || [];
    const n = ids.reduce((s, id) => s + (MST.removeResource(p, id).n || 0), 0);
    const go = () => {
      let q: F14Project = p;
      for (const id of ids) { q = PK.excludeFromStructure(q, [id]).project || q; const r = MST.removeResource(q, id, { withAssignments: true }); if (r.error) { setDlg({ ...dlg, err: r.error }); return; } q = r.project; }
      if (run({ project: q }, tt('g_delete'))) close();
    };
    return box(<><span role="alert" data-testid="f14e-del-text">{n ? tt('g_in_use', { n }) : ids.join(', ') + ' ?'}</span><Btn kind="primary" onClick={go} testid="f14e-go">{tt('g_confirm')}</Btn><Btn onClick={close}>{tt('g_cancel')}</Btn></>, 'f14e-box');
  }
  return null;
}

export interface EditBarProps {
  t: TranslateFn;
  setDlg: Dispatch<SetStateAction<F14DlgState | null>>;
  view: F14ViewFilter;
  setView: Dispatch<SetStateAction<F14ViewFilter>>;
  selDept: string | null;
  nSel: number;
}

/** toolbar of the Gantt tab: New resource, New department, Replace assignments, and the hidden-rows notice */
export function EditBar({ t, setDlg, view, setView, selDept, nSel }: EditBarProps) {
  const tt = (k: string, v?: Record<string, unknown>) => t('ws.pr.' + k, v);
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
export function makeRun(api: F14Api, t: TranslateFn, setDlg: Dispatch<SetStateAction<F14DlgState | null>>, bump: () => void): RunFn {
  return (r, label, okText) => {
    const tt = (k: string, v?: Record<string, unknown>) => t('ws.pr.' + k, v);
    if (!r || r.error) { setDlg({ kind: 'msg', tone: 'bad', text: tt('g_err', { why: r ? r.error : '?' }) }); return false; }
    const res = saveProject(api, api.project() as never, r.project as never, label);
    bump();
    if (res && res.ok === false) { setDlg({ kind: 'msg', tone: 'bad', text: res.error || tt('err_commit') }); return false; }
    setDlg({ kind: 'msg', tone: 'ok', text: okText || tt('g_done') });
    return true;
  };
}
