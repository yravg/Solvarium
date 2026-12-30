// Spider "Select fields" window of the Activity Gantt (Columns... in the table menu, the ribbon's Columns): groups of fields on the left (All standard
// and its eight groups, then the project's own objects), the fields of the group with their Spider code, sort by code or name, find, Show / Hide,
// and the Expenditure type, Comparison and Risk analysis frames. Writes `gantt.fieldCols` (logic/spiderFieldList.js reads it for the table).
import { useEffect, useMemo, useState } from 'react';
import type { ChangeEvent, Dispatch, KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent, ReactElement, SetStateAction } from 'react';
import { createPortal } from 'react-dom';
import { tr } from '../i18n/index.js';
import { normalizeSettings } from '../analysis/gantt/settings.js';
import { catalog } from '../workspace/logic/tableEngine.ts';
import { removeField } from '../workspace/logic/userFields.js';
import { TREE, STANDARD, selectFieldRows, listFor, fieldSource, hasCmp, expModsOf, hasRisk, columnIds } from '../workspace/logic/spiderFieldList.js';

const EXP = ['remaining', 'actual', 'cumulative', 'fixed', 'perHour', 'perVolume', 'profile'] as const;
const CMPS = ['current', 'baseline', 'compared', 'difference'] as const;
const RISK = ['critical', 'target', 'prob3', 'probMC', 'mc'] as const;

interface SelectFieldRow {
  code: string;
  name: string;
  group: string;
  src: string;
  field?: { name?: string; uf?: { code: string } };
}

export interface GanttSelectFieldsProps {
  app: {
    project?: { ext?: { F49?: unknown }; [key: string]: unknown } | null;
    state: { gantt?: Record<string, unknown> };
    gtSet: (key: string, value: string[]) => void;
    wsApi?: () => { setExt: (fid: string, data: unknown, msg: string) => { ok?: boolean; error?: string } | null };
    wsOpen?: (fid: string) => void;
  };
  at?: string | null;
  onClose: () => void;
}

export default function GanttSelectFields({ app, at, onClose }: GanttSelectFieldsProps): ReactElement {
  const p = app.project;
  const rows = useMemo<SelectFieldRow[]>(() => (
    p ? (selectFieldRows(catalog('activities', p, { invest: true })) as SelectFieldRow[]).map(r => ({ ...r, src: fieldSource(r, p) as string })) : []
  ), [p]);
  const [node, setNode] = useState('all');
  const [open, setOpen] = useState(true);
  const [by, setBy] = useState<'name' | 'code'>('name');
  const [find, setFind] = useState('');
  const [sel, setSel] = useState<Set<string>>(() => new Set());
  const [anchor, setAnchor] = useState<number | null>(null);
  const [cmp, setCmp] = useState<Set<string>>(() => new Set(['current']));
  const [exp, setExp] = useState<Set<string>>(() => new Set(['cumulative']));
  const [risk, setRisk] = useState<Set<string>>(() => new Set());
  const [delAsk, setDelAsk] = useState(false);
  const [msg, setMsg] = useState('');
  const [alt, setAlt] = useState(false);
  const [help, setHelp] = useState(false);
  const list = listFor(rows, { node, find, by }) as SelectFieldRow[];
  const shown = (normalizeSettings(app.state.gantt || {}) as { fieldCols: string[] }).fieldCols;
  const shownCodes = new Set(shown.map(id => id.split('|')[0]));
  const picked = rows.filter(r => sel.has(r.code));

  const show = (): void => {
    const buildColumnIds = columnIds as (p: SelectFieldRow[], o: { cmp: string[]; exp: string[]; risk: string[] }) => string[];
    const ids = buildColumnIds(picked, { cmp: CMPS.filter(k => cmp.has(k)), exp: EXP.filter(k => exp.has(k)), risk: RISK.filter(k => risk.has(k)) });
    const add = ids.filter(id => !shown.includes(id));
    if (!add.length) return;
    const atId = typeof at === 'string' && at.startsWith('sp_f:') ? at.slice(5) : null;
    const i = atId ? shown.indexOf(atId) : -1;
    app.gtSet('fieldCols', i < 0 ? [...shown, ...add] : [...shown.slice(0, i), ...add, ...shown.slice(i)]);
  };
  const delRows = picked.filter(r => r.group === 'user' && r.field && r.field.uf);
  const del = (): void => {
    if (!delAsk) { setDelAsk(true); return; }
    setDelAsk(false);
    let q = p;
    for (const r of delRows) q = removeField(q, r.field!.uf!.code) as typeof p;
    const res = app.wsApi && q && q.ext ? app.wsApi().setExt('F49', q.ext.F49, tr('ws.gsf.deleted', { n: delRows.length })) : { ok: false };
    if (!res || !res.ok) { setMsg((res && res.error) || tr('ws.gsf.not_saved')); return; }
    const codes = new Set(delRows.map(r => r.code));
    app.gtSet('fieldCols', shown.filter(id => !codes.has(id.split('|')[0])));
    setSel(new Set());
    setMsg(tr('ws.gsf.deleted', { n: delRows.length }));
  };
  const hide = (): void => {
    const codes = new Set(picked.map(r => r.code));
    app.gtSet('fieldCols', shown.filter(id => !codes.has(id.split('|')[0])));
  };
  const pick = (e: ReactMouseEvent<HTMLDivElement>, r: SelectFieldRow, i: number): void => {
    if (e.shiftKey && anchor != null) {
      const [a, b] = [Math.min(anchor, i), Math.max(anchor, i)];
      setSel(new Set(list.slice(a, b + 1).map(x => x.code)));
      return;
    }
    setAnchor(i);
    setDelAsk(false);
    setSel(s => {
      if (!(e.ctrlKey || e.metaKey)) return new Set([r.code]);
      const n = new Set(s);
      if (n.has(r.code)) n.delete(r.code);
      else n.add(r.code);
      return n;
    });
  };
  const onListKey = (e: ReactKeyboardEvent<HTMLDivElement>): void => {
    if (e.key === 'Enter') { e.preventDefault(); show(); return; }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const i = Math.max(-1, Math.min(list.length - 1, (anchor == null ? -1 : anchor) + (e.key === 'ArrowDown' ? 1 : -1)));
    if (i >= 0) {
      setAnchor(i);
      setSel(new Set([list[i].code]));
      const el = document.querySelector('[data-testid="gsf-row-' + CSS.escape(list[i].code) + '"]');
      if (el) el.scrollIntoView({ block: 'nearest' });
    }
  };
  useEffect(() => {
    const h = (e: KeyboardEvent): void => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', h);
    return () => document.removeEventListener('keydown', h);
  }, [onClose]);

  const canCmp = picked.length ? picked.some(r => Boolean(hasCmp(r))) : true;
  const expOk = new Set(picked.flatMap(r => expModsOf(r) as string[]));
  const canExp = expOk.size > 0;
  const canRisk = picked.some(r => Boolean(hasRisk(r)));
  const tick = (set: Dispatch<SetStateAction<Set<string>>>) => (k: string) => (e: ChangeEvent<HTMLInputElement>): void =>
    set(s => {
      const n = new Set(s);
      if (e.target.checked) n.add(k);
      else n.delete(k);
      return n;
    });
  const isUser = node === 'user';
  const grp = (g: string, child?: boolean): ReactElement => (
    <button key={g} type="button" role="treeitem" aria-selected={node === g} className={'gsf-node' + (child ? ' child' : '') + (node === g ? ' on' : '')} data-testid={'gsf-group-' + g}
      onClick={() => { setNode(g); setSel(new Set()); setAnchor(null); setDelAsk(false); }}>{tr('ws.gsf.g_' + g)}</button>
  );
  return createPortal(
    <div className="gsf-back" data-testid="gantt-select-fields" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <style>{SHEET_CSS}</style>
      <div className="gsf" role="dialog" aria-modal="true" aria-label={tr('ws.gsf.title')}>
        <div className="gsf-bar">{tr('ws.gsf.title')}<button type="button" className="gsf-x" aria-label={tr('ws.gsf.close')} onClick={onClose}>×</button></div>
        <div className="gsf-body">
          <div className="gsf-tree">
            <div className="gsf-lbl">{tr('ws.gsf.groups')}</div>
            <div className="gsf-box" role="tree" aria-label={tr('ws.gsf.groups')}>
              <div className="gsf-rowtree">
                <button type="button" className="gsf-tog" aria-expanded={open} aria-label={tr('ws.gsf.g_all')} onClick={() => setOpen(o => !o)}>{open ? '⊟' : '⊞'}</button>{grp('all')}
              </div>
              {open ? (STANDARD as string[]).map(g => grp(g, true)) : null}
              {(TREE as string[]).slice(STANDARD.length + 1).map(g => grp(g))}
            </div>
          </div>
          <div className="gsf-mid">
            <div className="gsf-list" role="listbox" aria-multiselectable="true" aria-label={tr('ws.gsf.title')} tabIndex={0} onKeyDown={onListKey} data-testid="gsf-list">
              <div className="gsf-head"><span>{tr('ws.gsf.name')}</span><span>{tr('ws.gsf.code')}</span>{alt ? <span>{tr('ws.gsf.alt')}</span> : null}</div>
              {list.length ? list.map((r, i) => (
                <div key={r.code} role="option" aria-selected={sel.has(r.code)} className={'gsf-item' + (sel.has(r.code) ? ' on' : '') + (r.src === 'none' ? ' dim' : '')} data-testid={'gsf-row-' + r.code}
                  title={r.src === 'none' ? tr('ws.gsf.no_value') : r.src === 'file' ? tr('ws.gsf.from_file') : undefined}
                  onMouseDown={e => { e.preventDefault(); pick(e, r, i); }} onDoubleClick={show}>
                  <span>{shownCodes.has(r.code) ? <b aria-label={tr('ws.gsf.shown')}>✓ </b> : null}{r.name}</span><span className="mono">{r.code}</span>{alt ? <span>{r.field && r.field.name !== r.name ? r.field.name : ''}</span> : null}
                </div>)) : <div className="gsf-empty" data-testid="gsf-empty">{tr('ws.gsf.empty', { g: tr('ws.gsf.g_' + node).toLowerCase() })}</div>}
            </div>
            <div className="gsf-find">
              <label><input type="radio" name="gsf-by" checked={by === 'code'} onChange={() => setBy('code')} data-testid="gsf-by-code" />{tr('ws.gsf.code')}</label>
              <label><input type="radio" name="gsf-by" checked={by === 'name'} onChange={() => setBy('name')} data-testid="gsf-by-name" />{tr('ws.gsf.name')}</label>
              <input className="gsf-in" value={find} onChange={e => setFind(e.target.value)} aria-label={tr('ws.gsf.find')} placeholder={tr('ws.gsf.find')} data-testid="gsf-find" />
            </div>
            <div className="gsf-btns">
              <button type="button" className="gsf-btn" disabled={!picked.length} onClick={show} data-testid="gsf-show">{tr('ws.gsf.show')}</button>
              <button type="button" className="gsf-btn" disabled={!picked.some(r => shownCodes.has(r.code))} onClick={hide} data-testid="gsf-hide">{tr('ws.gsf.hide')}</button>
              <button type="button" className={'gsf-btn' + (delAsk ? ' warn' : '')} disabled={!delRows.length} title={delRows.length ? undefined : tr('ws.gsf.delete_na')} onClick={del} data-testid="gsf-delete">{delAsk ? tr('ws.gsf.delete_confirm', { n: delRows.length }) : tr('ws.gsf.delete')}</button>
              <button type="button" className="gsf-btn" disabled={!isUser || !app.wsOpen} title={tr('ws.gsf.create_t')} onClick={() => { if (app.wsOpen) app.wsOpen('F49'); onClose(); }} data-testid="gsf-create">{tr('ws.gsf.create')}</button>
            </div>
            <div className="gsf-note" role="status">{msg || tr('ws.gsf.count', { n: list.length, s: shown.length })}</div>
          </div>
          <div className="gsf-side">
            <fieldset className="gsf-fs" disabled={!canExp} title={canExp ? undefined : tr('ws.gsf.exp_std')}><legend>{tr('ws.gsf.exp')}</legend>
              {EXP.map(k => <label key={k}><input type="checkbox" checked={exp.has(k)} disabled={!expOk.has(k)} onChange={tick(setExp)(k)} data-testid={'gsf-exp-' + k} />{tr('ws.gsf.e_' + k)}</label>)}
            </fieldset>
            <fieldset className="gsf-fs" disabled={!canCmp} title={canCmp ? undefined : tr('ws.gsf.cmp_na')}><legend>{tr('ws.gsf.cmp')}</legend>
              {CMPS.map(k => <label key={k}><input type="checkbox" checked={cmp.has(k)} data-testid={'gsf-cmp-' + k}
                onChange={tick(setCmp)(k)} />{tr('ws.gsf.c_' + k)}</label>)}
            </fieldset>
            <fieldset className="gsf-fs" disabled={!canRisk} title={canRisk ? undefined : tr('ws.gsf.risk_std')}><legend>{tr('ws.gsf.risk')}</legend>
              {RISK.map(k => <label key={k} style={k === 'mc' ? { marginTop: 6 } : undefined}><input type="checkbox" checked={risk.has(k)} onChange={tick(setRisk)(k)} data-testid={'gsf-risk-' + k} />{tr('ws.gsf.r_' + k)}</label>)}
            </fieldset>
          </div>
        </div>
        {help ? <div className="gsf-help" data-testid="gsf-help-text">{tr('ws.gsf.help_text')}</div> : null}
        <div className="gsf-foot">
          <button type="button" className="gsf-btn wide" onClick={() => { show(); onClose(); }} data-testid="gsf-show-close">{tr('ws.gsf.show_close')}</button>
          <button type="button" className="gsf-btn" onClick={onClose} data-testid="gsf-close">{tr('ws.gsf.close')}</button>
          <label className="gsf-alt"><input type="checkbox" checked={alt} onChange={e => setAlt(!!e.target.checked)} data-testid="gsf-alt" />{tr('ws.gsf.alt_names')}</label>
          <button type="button" className="gsf-btn gsf-helpbtn" aria-expanded={help} onClick={() => setHelp(h => !h)} data-testid="gsf-help">{tr('ws.gsf.help')}</button>
        </div>
      </div>
    </div>, document.body);
}

const SHEET_CSS = `
.gsf-back{position:fixed;inset:0;z-index:9000;background:color-mix(in srgb, var(--ink) 45%, transparent);display:flex;align-items:center;justify-content:center}
.gsf{width:min(1000px,96vw);max-height:94vh;display:flex;flex-direction:column;background:var(--panel);border:1px solid var(--line-2);border-radius:10px;box-shadow:var(--shadow-pop);font:13px/1.35 var(--font-sans);color:var(--text)}
.gsf-bar{display:flex;align-items:center;gap:8px;padding:10px 14px;background:var(--ink);color:var(--on-ink-2);font-size:15px;font-weight:600;border-radius:10px 10px 0 0}
.gsf-x{margin-left:auto;border:0;background:none;color:inherit;font-size:22px;cursor:pointer;line-height:1}
.gsf-body{display:grid;grid-template-columns:220px minmax(0,1fr) 210px;gap:12px;padding:12px 14px;min-height:0;flex:1}
.gsf-lbl{font-weight:600;margin-bottom:4px}
.gsf-box{border:1px solid var(--line-2);border-radius:6px;background:var(--card);padding:4px;height:360px;overflow:auto}
.gsf-rowtree{display:flex;align-items:center}
.gsf-tog{border:0;background:none;cursor:pointer;color:var(--muted);font-size:14px;padding:0 2px}
.gsf-node{display:block;width:100%;text-align:left;border:0;background:none;padding:3px 6px;border-radius:4px;cursor:pointer;font:inherit;color:var(--text)}
.gsf-node.child{padding-left:26px}.gsf-node:hover{background:var(--accent-soft)}.gsf-node.on{background:var(--accent);color:var(--on-accent)}
.gsf-mid{display:flex;flex-direction:column;gap:8px;min-width:0}
.gsf-list{border:1px solid var(--line-2);border-radius:6px;background:var(--card);height:300px;overflow:auto;outline-offset:2px}
.gsf-head,.gsf-item{display:grid;grid-template-columns:minmax(0,1.6fr) minmax(0,1fr);gap:8px;padding:3px 8px}
.gsf-head:has(span:nth-child(3)),.gsf-item:has(span:nth-child(3)){grid-template-columns:minmax(0,1.4fr) minmax(0,.9fr) minmax(0,1fr)}
.gsf-head{position:sticky;top:0;background:var(--panel);font-weight:600;border-bottom:1px solid var(--line)}
.gsf-item{cursor:default;user-select:none}.gsf-item span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.gsf-item:hover{background:var(--accent-soft)}.gsf-item.on{background:var(--accent);color:var(--on-accent)}.gsf-item.dim:not(.on){color:var(--muted)}
.gsf-item .mono{font-family:var(--font-mono,monospace);font-size:12px}
.gsf-empty{padding:16px;color:var(--muted);text-align:center}
.gsf-find{display:flex;align-items:center;gap:12px}.gsf-find label{display:flex;align-items:center;gap:4px}
.gsf-in{flex:1;min-width:0;padding:5px 8px;border:1px solid var(--line-2);border-radius:6px;background:var(--card);color:var(--text);font:inherit}
.gsf-btns{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}
.gsf-btn{padding:6px 10px;background:var(--card);border:1px solid var(--line-2);border-radius:6px;cursor:pointer;font:inherit;color:var(--text)}
.gsf-btn.warn{border-color:var(--bad);color:var(--bad)}
.gsf-btn:hover:not(:disabled){border-color:var(--accent);background:var(--accent-soft)}.gsf-btn:disabled{color:var(--dim);opacity:.6;cursor:default}
.gsf-note{color:var(--muted);font-size:12px}
.gsf-side{display:flex;flex-direction:column;gap:8px}
.gsf-fs{border:1px solid var(--line);border-radius:8px;margin:0;padding:4px 10px 8px;background:var(--card)}.gsf-fs legend{font-weight:600;padding:0 4px}
.gsf-fs label{display:flex;align-items:center;gap:6px;margin:3px 0}.gsf-fs:disabled{color:var(--dim)}
.gsf-fs input,.gsf-find input,.gsf-alt input{accent-color:var(--accent)}
.gsf-help{margin:0 14px;padding:8px 10px;border:1px solid var(--line);border-radius:6px;background:var(--card);color:var(--muted)}
.gsf-foot{display:flex;align-items:center;gap:10px;padding:10px 14px 12px}
.gsf-btn.wide{min-width:150px}.gsf-alt{display:flex;align-items:center;gap:6px;margin-left:24px}.gsf-helpbtn{margin-left:auto;min-width:96px}
@media (max-width:760px){.gsf-body{grid-template-columns:1fr}.gsf-box{height:auto;max-height:180px}.gsf-list{height:220px}}
`;
