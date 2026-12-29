// F187 Custom Breakdowns (IFC / BIM 3D stage B2, board BM15; matrix BIM-140, BIM-141, BIM-063): the left dock pane (breakdown list,
// toolbar New / Edit / Edit Legend / Delete / Templates, Group by, the tree with colours and counts), the breakdown dialog (nested
// rules: Category, Family, Building Level, Property with a substring, Property Range with a step; Discrete or Gradient colours) and
// Edit Legend. The colour-coded view tabs paint the model from the active breakdown (bim/breakdowns.js); the legend sits in the view.
import React, { useState, useMemo } from 'react';
import type { KeyboardEvent, ReactElement, ReactNode } from 'react';
import { tr } from '../../i18n/index.js';
import { G as RawG } from '../shell/glyphs.jsx';
const G = RawG as unknown as (p: { n: string; s?: number; style?: unknown; cls?: string }) => ReactElement | null;
import { Dialog } from './imexKit.tsx';
import { rows as flatRows, dot } from '../../bim/explorer.ts';
import { GROUP_BY, COLOUR_RULES } from '../../bim/breakdowns.ts';

export interface BreakdownRule {
  by: string;
  prop: string;
  start: number;
  len: number;
  step: number;
}

export interface BreakdownItem {
  id: string;
  name: string;
  colour: string;
  rules: BreakdownRule[];
  legend: Record<string, string>;
}

export interface BreakdownNode {
  key: string;
  label: string;
  kind?: string;
  colour?: string;
  ids: string[];
  children: BreakdownNode[];
}

export interface BreakdownTree {
  root: BreakdownNode;
}

interface FlatTreeRow {
  node: BreakdownNode;
  depth: number;
}

export interface BreakdownLeaf {
  key: string;
  colour: string;
  ids: string[];
}

export interface BimBreakdownsProps {
  list: BreakdownItem[];
  active: string;
  onActive: (id: string) => void;
  tree: BreakdownTree | null;
  loading: boolean;
  hidden: Set<string>;
  onHidden: (next: Set<string>) => void;
  onSelect: (ids: string[]) => void;
  canEdit: boolean;
  offWhy: string;
  onRun: (tool: string) => void;
  onQuick: (by: string) => void;
}

const slug = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const Row = ({ label, children }: { label: ReactNode; children: ReactNode }) => <label className="bim-fr"><span>{label}</span>{children}</label>;
const TOOLS: readonly [string, string][] = [['New', 'add'], ['Edit', 'g-sliders'], ['Edit Legend', 'g-tag'], ['Delete', 'delete']];
const QUICK: readonly string[] = ['Category', 'Family', 'Building Level'];

export default function BimBreakdowns({ list, active, onActive, tree, loading, hidden, onHidden, onSelect, canEdit, offWhy, onRun, onQuick }: BimBreakdownsProps) {
  const [open, setOpen] = useState<Set<string>>(() => new Set(['root']));
  const [cur, setCur] = useState<string>('');
  const all = useMemo(() => { const k = new Set<string>(['root']); const go = (n: BreakdownNode) => { k.add(n.key); n.children.forEach(go); }; if (tree) go(tree.root); return k; }, [tree]);
  const shown = useMemo(() => new Set([...all].filter(k => !open.has('closed:' + k))), [all, open]);
  const rows: FlatTreeRow[] = tree ? flatRows(tree.root, shown, '') as FlatTreeRow[] : [];
  const bd = list.find(b => b.id === active);
  const off = (t: string): string => (!canEdit ? offWhy : t !== 'New' && !bd ? tr('ws.bim.bd_pick') : '');
  const toggle = (k: string) => setOpen(o => { const s = new Set(o); if (s.has('closed:' + k)) s.delete('closed:' + k); else s.add('closed:' + k); return s; });
  const flip = (n: BreakdownNode) => { const h = new Set(hidden); if (dot(n, hidden) === 'hidden') n.ids.forEach(i => h.delete(i)); else n.ids.forEach(i => h.add(i)); onHidden(h); };
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = Math.max(0, rows.findIndex(r => r.node.key === cur)), r = rows[i];
    if (!r) return;
    const go = (j: number) => setCur(rows[Math.min(rows.length - 1, Math.max(0, j))].node.key), k = e.key;
    if (k === 'ArrowDown') go(cur ? i + 1 : 0);
    else if (k === 'ArrowUp') go(i - 1);
    else if (k === 'Home') go(0);
    else if (k === 'End') go(rows.length - 1);
    else if (k === 'ArrowRight' || k === 'ArrowLeft') { if (r.node.children.length && (k === 'ArrowLeft') === shown.has(r.node.key)) toggle(r.node.key); }
    else if (k === ' ') flip(r.node);
    else if (k === 'Enter') onSelect(r.node.ids);
    else return;
    e.preventDefault();
  };
  return (
    <div className="bim-be" data-testid="bim-bd">
      <div className="bim-be-tools" role="toolbar" aria-label={tr('ws.bim.t_custom_breakdowns')}>
        {TOOLS.map(([t, i]) => <button type="button" key={t} className="bim-ib" data-testid={'bim-bd-' + slug(t)} aria-disabled={off(t) ? 'true' : undefined} title={off(t) || t} aria-label={t} onClick={off(t) ? undefined : () => onRun(t)}><G n={'p6:' + i} s={14} /></button>)}
        <button type="button" className="bim-ib" aria-disabled="true" aria-label={tr('ws.bim.t_templates')} title={tr('ws.bim.stage', { c: tr('ws.bim.t_templates'), s: 'B3', r: 'BIM-140' })}><G n="p6:step-templates" s={14} /></button>
        <select className="bim-bd-pick" aria-label={tr('ws.bim.bd_list')} value={active} onChange={e => onActive(e.target.value)} data-testid="bim-bd-pick">
          {!list.length ? <option value="">{tr('ws.bim.bd_none')}</option> : list.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
      </div>
      {!bd ? <p className="bim-note" data-testid="bim-bd-empty">{tr(canEdit ? 'ws.bim.bd_start' : 'ws.bim.bd_none')}</p>
        : loading || !tree ? <p className="bim-note" role="status">{tr('ws.bim.bd_loading')}</p> : (
          <div className="bim-be-tree" role="tree" tabIndex={0} aria-label={tree.root.label} aria-activedescendant={cur ? 'bim-bd-r-' + slug(cur) : undefined} data-testid="bim-bd-tree" onKeyDown={key}>
            {rows.map(r => {
              const n = r.node, d = dot(n, hidden), leaf = !n.children.length && n.kind !== 'root';
              return (
                <div key={n.key} id={'bim-bd-r-' + slug(n.key)} role="treeitem" aria-level={r.depth + 1} aria-selected={n.key === cur} aria-expanded={n.children.length ? shown.has(n.key) : undefined}
                  className={'bim-be-row st' + (n.key === cur ? ' act' : '')} style={{ paddingLeft: 4 + r.depth * 14 }} data-testid={'bim-bd-row-' + slug(n.key)} data-dot={d} onClick={() => { setCur(n.key); onSelect(n.ids); }}>
                  <span className={'bim-be-tw' + (n.children.length ? '' : ' none')} aria-hidden="true" onClick={e => { e.stopPropagation(); if (n.children.length) toggle(n.key); }}>{n.children.length ? (shown.has(n.key) ? '▾' : '▸') : ''}</span>
                  <span className={'bim-dot ' + d} aria-hidden="true" title={tr('ws.bim.dot_' + d)} data-testid="bim-bd-dot" onClick={e => { e.stopPropagation(); flip(n); }} />
                  {leaf ? <span className="bim-sw" style={{ background: n.colour }} aria-hidden="true" data-testid="bim-bd-sw" data-colour={n.colour} /> : null}
                  <span className="bim-be-l">{n.label}</span><em>({n.ids.length})</em>
                </div>
              );
            })}
          </div>
        )}
      {bd ? (
        <label className="bim-bd-quick">{tr('ws.bim.t_group_by')}
          <select value={bd.rules[0].by} disabled={!canEdit} onChange={e => onQuick(e.target.value)} data-testid="bim-bd-quick">
            {[...new Set([bd.rules[0].by, ...QUICK])].map(g => <option key={g}>{g}</option>)}
          </select>
        </label>
      ) : null}
    </div>
  );
}

const blank: BreakdownRule = { by: 'Building Level', prop: '', start: 0, len: 0, step: 1 };

export interface BreakdownDialogProps {
  item?: BreakdownItem | null;
  onSave: (val: { name: string; colour: string; rules: BreakdownRule[] }) => void;
  onClose: () => void;
}

/** New or Edit a breakdown: name, nested rules (up to five), colour rule */
export function BreakdownDialog({ item, onSave, onClose }: BreakdownDialogProps) {
  const [v, setV] = useState<{ name: string; colour: string; rules: BreakdownRule[] }>(() => ({ name: item ? item.name : '', colour: item ? item.colour : 'Discrete', rules: item ? item.rules.map(r => ({ ...r })) : [{ ...blank }] }));
  const set = (i: number, patch: Partial<BreakdownRule>) => setV(x => ({ ...x, rules: x.rules.map((r, j) => (j === i ? { ...r, ...patch } : r)) }));
  const needProp = v.rules.some(r => (r.by === 'Property' || r.by === 'Property Range') && !String(r.prop).trim()), name = v.name.trim();
  const bad = !name ? tr('ws.bim.ss_need_name') : needProp ? tr('ws.bim.find_need_prop') : '';
  return (
    <Dialog title={item ? tr('ws.bim.ss_edit_t', { s: item.name }) : tr('ws.bim.t_new_breakdown')} onClose={onClose} width={560} testid="bim-bd-dlg">
      <form className="bim-form" onSubmit={(e) => { e.preventDefault(); if (!bad) { onSave({ ...v, name }); onClose(); } }}>
        <Row label={tr('ws.bim.t_name')}><input value={v.name} maxLength={120} autoFocus onChange={e => setV(x => ({ ...x, name: e.target.value }))} aria-invalid={!name} data-testid="bim-bd-name" /></Row>
        <fieldset className="bim-ss-rules"><legend>{tr('ws.bim.t_rules')}</legend>
          {v.rules.map((r, i) => (
            <div className="bim-rule" key={i} data-testid={'bim-bd-rule-' + i}>
              <select aria-label={tr('ws.bim.bd_by', { n: i + 1 })} value={r.by} onChange={e => set(i, { by: e.target.value })} data-testid={'bim-bd-by-' + i}>{(GROUP_BY as string[]).map(g => <option key={g}>{g}</option>)}</select>
              {r.by === 'Property' || r.by === 'Property Range' ? <input aria-label={tr('ws.bim.find_prop')} placeholder={tr('ws.bim.find_prop')} value={r.prop} onChange={e => set(i, { prop: e.target.value })} data-testid={'bim-bd-prop-' + i} /> : null}
              {r.by === 'Property' ? <>
                <input type="number" min="0" max="999" aria-label={tr('ws.bim.bd_sub_start')} title={tr('ws.bim.bd_sub_start')} placeholder={tr('ws.bim.t_start')} value={r.start || ''} onChange={e => set(i, { start: Number(e.target.value) })} className="bim-num" data-testid={'bim-bd-start-' + i} />
                <input type="number" min="0" max="999" aria-label={tr('ws.bim.bd_sub_len')} title={tr('ws.bim.bd_sub_len')} placeholder={tr('ws.bim.t_length')} value={r.len || ''} onChange={e => set(i, { len: Number(e.target.value) })} className="bim-num" data-testid={'bim-bd-len-' + i} />
              </> : null}
              {r.by === 'Property Range' ? <input type="number" min="0" step="any" aria-label={tr('ws.bim.bd_step')} title={tr('ws.bim.bd_step')} placeholder={tr('ws.bim.t_step')} value={r.step} onChange={e => set(i, { step: Number(e.target.value) })} className="bim-num" data-testid={'bim-bd-step-' + i} /> : null}
              <button type="button" className="bim-ib" aria-label={tr('ws.bim.ss_rule_del', { n: i + 1 })} title={tr('ws.bim.ss_rule_del', { n: i + 1 })} aria-disabled={v.rules.length < 2 ? 'true' : undefined} onClick={v.rules.length < 2 ? undefined : () => setV(x => ({ ...x, rules: x.rules.filter((_, j) => j !== i) }))}><G n="p6:delete" s={13} /></button>
            </div>
          ))}
          <button type="button" className="bim-btn" data-testid="bim-bd-addrule" aria-disabled={v.rules.length >= 5 ? 'true' : undefined} onClick={v.rules.length >= 5 ? undefined : () => setV(x => ({ ...x, rules: [...x.rules, { ...blank, by: 'Category' }] }))}>{tr('ws.bim.bd_add_level')}</button>
        </fieldset>
        <Row label={tr('ws.bim.t_colours')}><select value={v.colour} onChange={e => setV(x => ({ ...x, colour: e.target.value }))} data-testid="bim-bd-colour">{(COLOUR_RULES as string[]).map(c => <option key={c}>{c}</option>)}</select></Row>
        {bad ? <p className="bim-note" data-testid="bim-bd-bad">{bad}</p> : null}
        <div className="bim-acts"><button type="submit" className="bim-btn primary" aria-disabled={bad ? 'true' : undefined} data-testid="bim-bd-ok">OK</button><button type="button" className="bim-btn" onClick={onClose}>{tr('ws.bim.t_cancel')}</button></div>
      </form>
    </Dialog>
  );
}

export interface LegendDialogProps {
  bd: BreakdownItem;
  leaves: BreakdownLeaf[];
  onSave: (legend: Record<string, string>) => void;
  onClose: () => void;
}

/** Edit Legend: a colour per leaf group; Reset goes back to the breakdown's colour rule */
export function LegendDialog({ bd, leaves, onSave, onClose }: LegendDialogProps) {
  const [m, setM] = useState<Record<string, string>>(() => Object.fromEntries(leaves.map(l => [l.key, l.colour])));
  return (
    <Dialog title={tr('ws.bim.t_edit_legend', { s: bd.name })} onClose={onClose} width={440} testid="bim-legend-dlg">
      <form className="bim-form" onSubmit={(e) => { e.preventDefault(); onSave(Object.fromEntries(leaves.filter(l => m[l.key] !== l.colour || bd.legend[l.key]).map(l => [l.key, m[l.key]]))); onClose(); }}>
        <div className="bim-res"><table className="bim-kv"><tbody>
          {leaves.map(l => <tr key={l.key}><th scope="row">{l.key} <em>({l.ids.length})</em></th><td><input type="color" value={m[l.key]} aria-label={tr('ws.bim.bd_colour_of', { g: l.key })} onChange={e => setM(x => ({ ...x, [l.key]: e.target.value }))} data-testid={'bim-legend-' + slug(l.key)} /></td></tr>)}
        </tbody></table></div>
        <div className="bim-acts">
          <button type="button" className="bim-btn" data-testid="bim-legend-reset" onClick={() => { onSave({}); onClose(); }}>{tr('ws.bim.bd_reset')}</button>
          <button type="submit" className="bim-btn primary" data-testid="bim-legend-ok">OK</button><button type="button" className="bim-btn" onClick={onClose}>{tr('ws.bim.t_cancel')}</button>
        </div>
      </form>
    </Dialog>
  );
}

export interface ViewLegendProps {
  title: string;
  leaves: BreakdownLeaf[];
}

/** the legend inside a colour-coded view (BIM-063) */
export function ViewLegend({ title, leaves }: ViewLegendProps) {
  return (
    <div className="bim-legend" data-testid="bim-legend" role="group" aria-label={title}>
      <b>{title}</b>
      <ul>{leaves.slice(0, 24).map(l => <li key={l.key}><span className="bim-sw" style={{ background: l.colour }} aria-hidden="true" />{l.key} <em>({l.ids.length})</em></li>)}</ul>
      {leaves.length > 24 ? <em>{tr('ws.bim.found_more', { n: leaves.length - 24 })}</em> : null}
    </div>
  );
}
