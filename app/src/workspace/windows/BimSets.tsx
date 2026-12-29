// F187 Selection Sets (IFC / BIM 3D stage B2, board BM14; matrix BIM-020, BIM-021, BIM-130 to BIM-132, BIM-134): the left dock pane
// (tree Structure > Selection Sets (N groups) > folders > sets with counts, visibility dot, lock, status dot for smart sets), the set
// dialog (path, name, description; rules for a smart set with a live count) and the Manage Selection Sets window. Data: bim/sets.js on
// the project (ext.F187.sets); every change is one undo step through onSave. Keys on the tree as the Building Explorer.
import React, { useState, useEffect, useMemo, useRef } from 'react';
import type { ReactElement, ReactNode, FormEvent, KeyboardEvent, DragEvent } from 'react';
import { tr } from '../../i18n/index.js';
import { G as RawG } from '../shell/glyphs.jsx';
const G = RawG as unknown as (p: { n: string; s?: number; style?: unknown; cls?: string }) => ReactElement | null;
import { Dialog } from './imexKit.tsx';
import { rows as flatRows, dot } from '../../bim/explorer.js';
import { RULE_MODES, SET_FIELDS, SET_OPS, ruleIds, setTree } from '../../bim/sets.js';

export interface BimRule {
  mode: string;
  field: string;
  value: string;
  prop: string;
  op: string;
}

export interface BimSetItem {
  id: string;
  kind: 'set' | 'smart' | 'folder';
  name: string;
  desc: string;
  parent: string;
  locked?: boolean;
  rules: BimRule[];
  guids: string[];
}

interface SetTreeNode {
  key: string;
  kind: string;
  label: string;
  ids: string[];
  children: SetTreeNode[];
  set?: BimSetItem;
  missing?: number;
  stale?: boolean;
}

interface FlatTreeRow {
  node: SetTreeNode;
  depth: number;
}

export interface BimSetsProps {
  sets: BimSetItem[];
  index: unknown;
  sig: string;
  hidden: Set<string>;
  onHidden: (next: Set<string>) => void;
  selected: string[];
  onSelect: (ids: string[]) => void;
  active: string;
  onActive: (key: string) => void;
  canEdit: boolean;
  offWhy: string;
  onRun: (cmd: string) => void;
  onSave: (next: BimSetItem[], label: string) => void;
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const Row = ({ label, children }: { label: string; children: ReactNode }) => <label className="bim-fr"><span>{label}</span>{children}</label>;
const TOOLS: Array<[string, string]> = [['New Selection Set', 'add'], ['New Smart Set', 'filter'], ['New Folder', 'wbs'], ['Manage Selection Sets', 'details'], ['Update All', 'refresh'], ['Update Selected', 'refresh']];
const countText = (n: SetTreeNode) => (n.kind === 'set' ? tr('ws.bim.ss_n_el', { n: n.ids.length }) : tr('ws.bim.ss_n_gr', { n: n.children.length }));

/** "Selection Sets / A / B" for each folder, in tree order */
function folderPaths(sets: BimSetItem[]): Array<[string, string]> {
  const out: Array<[string, string]> = [['', 'Selection Sets']];
  const go = (parent: string, path: string) => { for (const s of sets) if (s.kind === 'folder' && s.parent === parent) { out.push([s.id, path + ' / ' + s.name]); go(s.id, path + ' / ' + s.name); } };
  go('', 'Selection Sets');
  return out;
}

export default function BimSets({ sets, index, sig, hidden, onHidden, selected, onSelect, active, onActive, canEdit, offWhy, onRun, onSave }: BimSetsProps) {
  const tree = useMemo(() => setTree(sets, index, sig), [sets, index, sig]);
  const [open, setOpen] = useState(() => new Set(['root']));
  const [filter, setFilter] = useState('');
  const list = useMemo<FlatTreeRow[]>(() => flatRows(tree, open, filter), [tree, open, filter]);
  const box = useRef<HTMLDivElement | null>(null);
  const act = list.find(r => r.node.key === active);
  const toggle = (n: SetTreeNode) => setOpen(o => { const s = new Set(o); if (s.has(n.key)) s.delete(n.key); else s.add(n.key); return s; });
  const pick = (n: SetTreeNode) => { onActive(n.key); onSelect(n.ids); };
  const flip = (n: SetTreeNode) => { const h = new Set(hidden); if (dot(n, hidden) === 'hidden') n.ids.forEach(i => h.delete(i)); else n.ids.forEach(i => h.add(i)); onHidden(h); };
  const lock = (n: SetTreeNode) => { if (canEdit && n.set) onSave(sets.map(s => (s.id === n.key ? { ...s, locked: !s.locked } : s)), tr(n.set.locked ? 'ws.bim.ss_unlock_l' : 'ws.bim.ss_lock_l', { s: n.label })); };
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = Math.max(0, list.findIndex(r => r.node.key === active)), r = list[i];
    if (!r) return;
    const go = (j: number) => onActive(list[Math.min(list.length - 1, Math.max(0, j))].node.key), k = e.key;
    if (k === 'ArrowDown') go(act ? i + 1 : 0);
    else if (k === 'ArrowUp') go(i - 1);
    else if (k === 'Home') go(0);
    else if (k === 'End') go(list.length - 1);
    else if (k === 'ArrowRight') { if (r.node.children.length && !open.has(r.node.key)) toggle(r.node); else go(i + 1); }
    else if (k === 'ArrowLeft') { if (open.has(r.node.key)) toggle(r.node); else { const p = list.slice(0, i).reverse().find(x => x.depth < r.depth); if (p) go(list.indexOf(p)); } }
    else if (k === ' ') flip(r.node);
    else if (k === 'Enter') pick(r.node);
    else return;
    e.preventDefault();
  };
  const off = (t: string) => (!canEdit && t !== 'Manage Selection Sets' ? offWhy : t === 'New Selection Set' && !selected.length ? tr('ws.bim.need_sel', { c: t }) : '');
  return (
    <div className="bim-be" data-testid="bim-ss">
      <div className="bim-be-tools" role="toolbar" aria-label={tr('ws.bim.t_selection_sets')}>
        {TOOLS.map(([t, i]) => <button type="button" key={t} className="bim-ib" data-testid={'bim-ss-' + slug(t)} aria-disabled={off(t) ? 'true' : undefined} title={off(t) || t} aria-label={t} onClick={off(t) ? undefined : () => onRun(t)}><G n={'p6:' + i} s={14} /></button>)}
        <label className="bim-be-find"><G n="p6:filter" s={13} /><input type="search" value={filter} placeholder={tr('ws.bim.be_filter')} aria-label={tr('ws.bim.be_filter')} data-testid="bim-ss-filter" onChange={e => setFilter(e.target.value)} /></label>
      </div>
      <p className="bim-se-sum">{tr('ws.bim.t_structure')}</p>
      <div ref={box} className="bim-be-tree" role="tree" tabIndex={0} aria-label={tr('ws.bim.t_selection_sets')} aria-activedescendant={act ? 'bim-ss-r-' + act.node.key : undefined} data-testid="bim-ss-tree" onKeyDown={key}>
        {list.map(r => {
          const n = r.node, d = dot(n, hidden), isOpen = open.has(n.key) || !!filter, s = n.set;
          return (
            <div key={n.key} id={'bim-ss-r-' + n.key} role="treeitem" aria-level={r.depth + 1} aria-selected={n.key === active} aria-expanded={n.children.length ? isOpen : undefined}
              className={'bim-be-row st' + (n.key === active ? ' act' : '')} style={{ paddingLeft: 4 + r.depth * 14 }} data-testid={'bim-ss-row-' + slug(n.label)} data-dot={d} onClick={() => pick(n)}>
              <span className={'bim-be-tw' + (n.children.length ? '' : ' none')} aria-hidden="true" onClick={e => { e.stopPropagation(); if (n.children.length) toggle(n); }}>{n.children.length ? (isOpen ? '▾' : '▸') : ''}</span>
              <span className={'bim-dot ' + d} aria-hidden="true" title={tr('ws.bim.dot_' + d)} data-testid="bim-ss-dot" onClick={e => { e.stopPropagation(); flip(n); }} />
              <span className="bim-be-l" title={s && s.desc ? n.label + ': ' + s.desc : n.label}>{n.label}</span><em>({countText(n)})</em>
              {n.missing ? <span className="bim-warn" title={tr('ws.bim.ss_missing', { n: n.missing })}>!</span> : null}
              {s ? <span className="bim-ss-end">
                {s.kind === 'smart' ? <span className={'bim-sdot' + (n.stale ? ' stale' : '')} data-testid="bim-ss-status" data-stale={n.stale ? '1' : '0'} title={tr(n.stale ? 'ws.bim.ss_stale' : 'ws.bim.ss_fresh')} /> : null}
                <button type="button" className={'bim-ib lk' + (s.locked ? ' on' : '')} aria-pressed={!!s.locked} aria-label={tr(s.locked ? 'ws.bim.ss_unlock' : 'ws.bim.ss_lock', { s: n.label })} title={tr(s.locked ? 'ws.bim.ss_unlock' : 'ws.bim.ss_lock', { s: n.label })} data-testid="bim-ss-lock" onClick={e => { e.stopPropagation(); lock(n); }}><G n="p6:g-lock" s={11} /></button>
              </span> : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}

const blankRule: BimRule = { mode: 'Inclusive', field: 'Category', value: '', prop: '', op: 'equals' };

export interface SetDialogForm {
  kind: 'set' | 'smart' | 'folder';
  id?: string;
  parent?: string;
  ids?: string[];
  name?: string;
  rules?: BimRule[];
}

export interface SetDialogProps {
  form: SetDialogForm;
  sets: BimSetItem[];
  ctx: { index: Array<{ cls: string }>; levels: Map<unknown, string> };
  onSave: (val: { name: string; desc: string; parent: string; rules: BimRule[]; ids?: string[] }) => void;
  onClose: () => void;
}

/** form = { kind, id?, parent, ids?, name?, rules? }: a new set from ids (selection or a Find), a new smart set or folder, or an edit of item `id` */
export function SetDialog({ form, sets, ctx, onSave, onClose }: SetDialogProps) {
  const item = form.id ? sets.find(s => s.id === form.id) : null, kind = item ? item.kind : form.kind;
  const [v, setV] = useState(() => ({ name: item ? item.name : form.name || '', desc: item ? item.desc : '', parent: item ? item.parent : form.parent || '', rules: item && item.rules.length ? item.rules : form.rules || [blankRule] }));
  const [n, setN] = useState<string[] | null>(null);
  const cats = useMemo(() => [...new Set(ctx.index.map(e => e.cls))].sort(), [ctx.index]);
  const levels = useMemo(() => [...new Set(ctx.levels.values())].sort(), [ctx.levels]);
  const paths = folderPaths(sets).filter(([id]) => !item || item.kind !== 'folder' || id !== item.id);
  useEffect(() => {
    if (kind !== 'smart') return undefined;
    let live = true; setN(null);
    ruleIds(v.rules, ctx as never).then((ids: string[]) => { if (live) setN(ids); }, () => { if (live) setN([]); });
    return () => { live = false; };
  }, [kind, v.rules, ctx]);
  const name = v.name.trim(), bad = !name ? tr('ws.bim.ss_need_name') : kind === 'smart' && n && !n.length ? tr('ws.bim.ss_no_match') : '';
  const setRule = (i: number, patch: Partial<BimRule>) => setV(x => ({ ...x, rules: x.rules.map((r, j) => (j === i ? { ...r, ...patch } : r)) }));
  const ok = (e: FormEvent) => { e.preventDefault(); if (bad || (kind === 'smart' && !n)) return; onSave({ ...v, name, ids: kind === 'smart' ? n! : form.ids }); onClose(); };
  const title = item ? tr('ws.bim.ss_edit_t', { s: item.name }) : kind === 'folder' ? 'New Folder' : 'Create Selection Set';
  return (
    <Dialog title={title} onClose={onClose} width={560} testid="bim-ss-dlg">
      <form className="bim-form" onSubmit={ok}>
        <Row label={tr('ws.bim.t_path')}><select value={v.parent} onChange={e => setV(x => ({ ...x, parent: e.target.value }))} data-testid="bim-ss-path">{paths.map(([id, l]) => <option key={id} value={id}>{l}</option>)}</select></Row>
        <Row label={tr('ws.bim.t_name')}><input value={v.name} maxLength={120} autoFocus onChange={e => setV(x => ({ ...x, name: e.target.value }))} aria-invalid={!name} data-testid="bim-ss-name" /></Row>
        <Row label={tr('ws.bim.t_description')}><input value={v.desc} maxLength={500} onChange={e => setV(x => ({ ...x, desc: e.target.value }))} data-testid="bim-ss-desc" /></Row>
        {kind === 'smart' ? <fieldset className="bim-ss-rules"><legend>{tr('ws.bim.t_rules')}</legend>
          {v.rules.map((r, i) => (
            <div className="bim-rule" key={i} data-testid={'bim-ss-rule-' + i}>
              <select aria-label={tr('ws.bim.ss_mode', { n: i + 1 })} value={r.mode} onChange={e => setRule(i, { mode: e.target.value })} data-testid={'bim-ss-mode-' + i}>{(RULE_MODES as string[]).map(m => <option key={m}>{m}</option>)}</select>
              <select aria-label={tr('ws.bim.ss_field', { n: i + 1 })} value={r.field} onChange={e => setRule(i, { field: e.target.value, value: '' })} data-testid={'bim-ss-field-' + i}>{(SET_FIELDS as string[]).map(m => <option key={m}>{m}</option>)}</select>
              {r.field === 'Property' ? <>
                <input aria-label={tr('ws.bim.find_prop')} placeholder={tr('ws.bim.find_prop')} value={r.prop} onChange={e => setRule(i, { prop: e.target.value })} data-testid={'bim-ss-prop-' + i} />
                <select aria-label={tr('ws.bim.find_op')} value={r.op} onChange={e => setRule(i, { op: e.target.value })} data-testid={'bim-ss-op-' + i}>{(SET_OPS as Array<[string, string]>).map(([o, l]) => <option key={o} value={o}>{l}</option>)}</select>
                {r.op !== 'exists' ? <input aria-label={tr('ws.bim.find_value')} placeholder={tr('ws.bim.find_value')} value={r.value} onChange={e => setRule(i, { value: e.target.value })} data-testid={'bim-ss-value-' + i} /> : null}
              </> : <select aria-label={tr('ws.bim.find_value')} value={r.value} onChange={e => setRule(i, { value: e.target.value })} data-testid={'bim-ss-value-' + i}>
                <option value="">{tr('ws.bim.ss_choose')}</option>{(r.field === 'Category' ? cats : levels).map(c => <option key={c}>{c}</option>)}</select>}
              <button type="button" className="bim-ib" aria-label={tr('ws.bim.ss_rule_del', { n: i + 1 })} title={tr('ws.bim.ss_rule_del', { n: i + 1 })} aria-disabled={v.rules.length < 2 ? 'true' : undefined} onClick={v.rules.length < 2 ? undefined : () => setV(x => ({ ...x, rules: x.rules.filter((_, j) => j !== i) }))}><G n="p6:delete" s={13} /></button>
            </div>
          ))}
          <button type="button" className="bim-btn" data-testid="bim-ss-addrule" onClick={() => setV(x => ({ ...x, rules: [...x.rules, { ...blankRule, mode: 'Intersect' }] }))}>{tr('ws.bim.t_new_rule')}</button>
        </fieldset> : null}
        <p className="bim-note" role="status" data-testid="bim-ss-count">{kind === 'smart' ? (n ? tr('ws.bim.ss_matches', { n: n.length }) : tr('ws.bim.finding')) : kind === 'folder' ? tr('ws.bim.ss_folder_note') : item ? tr('ws.bim.ss_n_el', { n: item.guids.length }) : tr('ws.bim.ss_from', { n: (form.ids || []).length })}</p>
        {bad ? <p className="bim-note" data-testid="bim-ss-bad">{bad}</p> : null}
        <div className="bim-acts"><button type="submit" className="bim-btn primary" aria-disabled={bad || (kind === 'smart' && !n) ? 'true' : undefined} data-testid="bim-ss-ok">OK</button><button type="button" className="bim-btn" onClick={onClose}>{tr('ws.bim.t_cancel')}</button></div>
      </form>
    </Dialog>
  );
}

export interface ManageDialogProps {
  sets: BimSetItem[];
  index: unknown;
  sig: string;
  active: string;
  onActive: (key: string) => void;
  canEdit: boolean;
  offWhy: string;
  hasSel: boolean;
  clip: unknown;
  onCmd: (cmd: string) => void;
  onMove: (id: string, parentId: string) => void;
  onClose: () => void;
}

/** Manage Selection Sets (BIM-132): every folder and set with its element count; New Set / Folder, Edit, Delete, Copy, Paste, Search;
 *  rows move by drag only while Allow Moving is ticked (Edit > Path moves them by keyboard). */
export function ManageDialog({ sets, index, sig, active, onActive, canEdit, offWhy, hasSel, clip, onCmd, onMove, onClose }: ManageDialogProps) {
  const tree = useMemo(() => setTree(sets, index, sig), [sets, index, sig]);
  const [q, setQ] = useState('');
  const [moving, setMoving] = useState(false);
  const drag = useRef('');
  const all = new Set(['root', ...sets.map(s => s.id)]);
  const list = (flatRows(tree, all, q) as FlatTreeRow[]).filter(r => r.node.kind !== 'root');
  const cur = sets.find(s => s.id === active), lockedWhy = cur && cur.locked ? tr('ws.bim.ss_is_locked', { s: cur.name }) : '';
  const btn = (c: string, why: string) => <button type="button" className="bim-btn" key={c} data-testid={'bim-ssm-' + slug(c)} aria-disabled={why ? 'true' : undefined} title={why || c} onClick={why ? undefined : () => onCmd(c)}>{c}</button>;
  const ro = !canEdit ? offWhy : '', need = !cur ? tr('ws.bim.ss_pick') : '';
  const move = (k: string) => (e: DragEvent) => { e.preventDefault(); const id = drag.current; drag.current = ''; if (id && id !== k) onMove(id, k === 'root' ? '' : k); };
  return (
    <Dialog title={tr('ws.bim.t_manage_selection_sets')} onClose={onClose} width={620} testid="bim-ssm">
      <div className="bim-acts start">
        {btn('New Selection Set', ro || (!hasSel ? tr('ws.bim.need_sel', { c: 'New Selection Set' }) : ''))}{btn('New Selection Set Folder', ro)}
        {btn('Edit', ro || need || lockedWhy)}{btn('Delete', ro || need || lockedWhy)}{btn('Copy', need)}{btn('Paste', ro || (!clip ? tr('ws.bim.ss_clip_empty') : ''))}
      </div>
      <div className="bim-acts start">
        <label className="bim-be-find"><G n="p6:find" s={13} /><input type="search" placeholder={tr('ws.bim.t_search')} aria-label={tr('ws.bim.t_search')} value={q} onChange={e => setQ(e.target.value)} data-testid="bim-ssm-search" /></label>
        <label className="bim-ck"><input type="checkbox" checked={moving} disabled={!canEdit} onChange={e => setMoving(e.target.checked)} data-testid="bim-ssm-moving" />{tr('ws.bim.t_allow_moving')}</label>
      </div>
      <div className="bim-res">
        <table className="bim-kv bim-ssm-t" onDragOver={moving ? (e: DragEvent) => e.preventDefault() : undefined} onDrop={moving ? move('root') : undefined}>
          <thead><tr><th>{tr('ws.bim.t_selection_set')}</th><th>{tr('ws.bim.t_element_count')}</th></tr></thead>
          <tbody>
            {list.map(r => (
              <tr key={r.node.key} tabIndex={0} aria-selected={r.node.key === active} data-testid={'bim-ssm-row-' + slug(r.node.label)} draggable={moving && !r.node.set?.locked}
                onClick={() => onActive(r.node.key)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onActive(r.node.key); } }}
                onDragStart={() => { drag.current = r.node.key; }} onDragOver={moving && r.node.kind === 'group' ? (e: DragEvent) => { e.preventDefault(); e.stopPropagation(); } : undefined} onDrop={moving && r.node.kind === 'group' ? (e: DragEvent) => { e.stopPropagation(); move(r.node.key)(e); } : undefined}>
                <th scope="row"><span className="bim-ssm-n" style={{ paddingLeft: (r.depth - 1) * 14 }}>{r.node.kind === 'group' ? <G n="p6:wbs" s={12} /> : null}{r.node.label}{r.node.set?.locked ? ' ' + tr('ws.bim.ss_locked_mark') : ''}</span></th>
                <td className="n">{r.node.ids.length}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!list.length ? <p className="bim-note">{tr(sets.length ? 'ws.bim.ss_none_match' : 'ws.bim.ss_none')}</p> : null}
      </div>
      <div className="bim-acts"><button type="button" className="bim-btn" onClick={onClose} data-testid="bim-ssm-close">{tr('ws.bim.t_close')}</button></div>
    </Dialog>
  );
}
