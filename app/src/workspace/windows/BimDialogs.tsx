// F187 dialogs (IFC / BIM 3D step 4): Find Elements (BM14, BIM-133), Project Information and Rename Project (BM18, BIM-170), General
// Settings, Viewport Settings and Units (BM25, BIM-207), Link by Rule (BM05, BIM-041). Find > Create Selection Set opens the set dialog (B2). All on the shared modal (imexKit Dialog: Escape closes, focus returns).
import { TEXTURES, TEX_SIZES, TEX_PX, texturePixels } from '../../bim/textures.js';
import React from 'react';
import { tr } from '../../i18n/index.js';
import { Dialog } from './imexKit.tsx';
import { BACKGROUNDS, UNIT_SYSTEMS, QTY_KINDS, SHOW_AS, cleanSettings, modelStats, unitOf } from '../../bim/panes.js';
import { RULE_FIELDS, RULE_OPS, previewRule } from '../../bim/links.js';
import { setsOf } from '../../bim/sets.js';
import type { WinApi, WinWindowProps } from './winApi.ts';

const FIELDS = ['Name', 'GlobalId', 'Family', 'Property'];
const OPS = [['contains', 'Contains'], ['equals', 'Equals'], ['starts', 'Starts With'], ['exists', 'Has Value']];
const Row = ({ label, children }: any) => <label className="bim-fr"><span>{label}</span>{children}</label>;
const Btns = ({ children }: any) => <div className="bim-acts">{children}</div>;

export function FindDialog({ index, selected, onFind, onSelect, onCreate, createWhy, onClose }: any) {
  const cats = React.useMemo(() => [...new Set(index.map((e: any) => e.cls))].sort(), [index]);
  const byId = React.useMemo(() => new Map(index.map((e: any) => [e.id, e])), [index]);
  const blank = { source: 'all', cls: '', field: 'Name', prop: '', op: 'contains', value: '' };
  const [q, setQ] = React.useState(blank), [res, setRes] = React.useState<any>(null), [busy, setBusy] = React.useState(false), [err, setErr] = React.useState('');
  const set = (k: any) => (e: any) => setQ((x: any) => ({ ...x, [k]: e.target.value }));
  const need = q.op !== 'exists' && !q.value.trim(), needProp = q.field === 'Property' && !q.prop.trim();
  const find = async (e: any) => {
    e.preventDefault();
    if (need || needProp || busy) return;
    setBusy(true); setErr('');
    try {
      const ids = await onFind(q.source === 'sel' ? selected : index.map((x: any) => x.id), { cls: q.cls, field: q.field, prop: q.prop, op: q.op, value: q.value });
      setRes(ids); onSelect(ids);
    } catch (x) { setErr((x && (x as any).message) || String(x)); } finally { setBusy(false); }
  };
  return (
    <Dialog title={tr('ws.bim.t_find_elements')} onClose={onClose} width={520} testid="bim-find">
      <form className="bim-form" onSubmit={find}>
        <Row label={tr('ws.bim.t_source')}><select value={q.source} onChange={set('source')} data-testid="bim-find-source"><option value="all">{tr('ws.bim.t_entire_project')}</option><option value="sel" disabled={!selected.length}>{tr('ws.bim.find_sel', { n: selected.length })}</option></select></Row>
        <Row label={tr('ws.bim.t_category')}><select value={q.cls} onChange={set('cls')} data-testid="bim-find-cls"><option value="">{tr('ws.bim.t_all')}</option>{cats.map((c: any) => <option key={c} value={c}>{c}</option>)}</select></Row>
        <div className="bim-rule">
          <select aria-label={tr('ws.bim.find_field')} value={q.field} onChange={(e: any) => setQ((x: any) => ({ ...x, field: e.target.value }))} data-testid="bim-find-field">{FIELDS.map((f: any) => <option key={f}>{f}</option>)}</select>
          {q.field === 'Property' ? <input aria-label={tr('ws.bim.find_prop')} placeholder={tr('ws.bim.find_prop')} value={q.prop} onChange={set('prop')} data-testid="bim-find-prop" /> : null}
          <select aria-label={tr('ws.bim.find_op')} value={q.op} onChange={set('op')} data-testid="bim-find-op">{OPS.map(([v, l]: any) => <option key={v} value={v}>{l}</option>)}</select>
          {q.op !== 'exists' ? <input aria-label={tr('ws.bim.find_value')} placeholder={tr('ws.bim.find_value')} value={q.value} onChange={set('value')} data-testid="bim-find-value" /> : null}
        </div>
        {need || needProp ? <p className="bim-note">{tr(needProp ? 'ws.bim.find_need_prop' : 'ws.bim.find_need_value')}</p> : null}
        <Btns>
          <button type="button" className="bim-btn" onClick={() => { setQ(blank); setRes(null); setErr(''); }} data-testid="bim-find-new">{tr('ws.bim.t_new_search')}</button>
          <button type="submit" className="bim-btn primary" aria-disabled={need || needProp || busy ? 'true' : undefined} data-testid="bim-find-go">{tr('ws.bim.t_find')}</button>
          <button type="button" className="bim-btn" data-testid="bim-find-create" aria-disabled={onCreate && res && res.length ? undefined : 'true'} title={!onCreate ? createWhy : !res || !res.length ? tr('ws.bim.find_first') : tr('ws.bim.t_create_set')} onClick={onCreate && res && res.length ? () => onCreate(res) : undefined}>{tr('ws.bim.t_create_set')}</button>
        </Btns>
      </form>
      {err ? <p className="bim-err" role="alert">{err}</p> : null}
      {busy ? <p className="bim-note" role="status">{tr('ws.bim.finding')}</p> : null}
      {res ? (
        <div className="bim-res" data-testid="bim-find-res">
          <p role="status"><b>{tr('ws.bim.found', { n: res.length })}</b>{res.length ? ' · ' + tr('ws.bim.found_sel') : ''}</p>
          {res.length ? <table className="bim-kv"><thead><tr><th>{tr('ws.bim.t_name')}</th><th>{tr('ws.bim.t_category')}</th><th>{tr('ws.bim.t_family')}</th></tr></thead><tbody>
            {res.slice(0, 200).map((id: any) => { const e = byId.get(id) || { id, cls: '', family: '' }; return <tr key={id}><td><button type="button" className="bim-link" onClick={() => onSelect([id])}>{(e as any).name || (e as any).cls.replace(/^Ifc/, '') + ' #' + id}</button></td><td>{(e as any).cls}</td><td>{(e as any).family}</td></tr>; })}
          </tbody></table> : null}
          {res.length > 200 ? <p className="bim-note">{tr('ws.bim.found_more', { n: res.length - 200 })}</p> : null}
        </div>
      ) : null}
    </Dialog>
  );
}

const INFO_TABS = ['General', 'Project Information', 'Statistics', 'Cost'];
export function InfoDialog({ name, model, project, onClose }: any) {
  const [tab, setTab] = React.useState('General');
  const st = React.useMemo(() => modelStats(model.data), [model]);
  const acts = project ? (project.activities || []).length : 0;
  const rows = {
    General: [['Name', name], ['Source', model.name], ['Schema', model.schema], ['IFC project', (model.data.spatial && model.data.spatial.name) || ''], ['Opened', model.opened]],
    'Project Information': project ? [['Schedule', project.name || ''], ['Activities', acts]] : null,
    Statistics: [['Sources', '1 (' + model.name + ', ' + model.schema + ')'], ['Elements', st.elements], ['Buildings / storeys', st.buildings + ' / ' + st.storeys], ['Categories / families', st.categories + ' / ' + st.families], ['Systems', st.systems],
      ['Selection sets', setsOf(project).filter((s: any) => s.kind !== 'folder').length], ['Schedules', project ? tr('ws.bim.info_sched', { n: acts }) : '0']],
  };
  return (
    <Dialog title={tr('ws.bim.t_project_information')} onClose={onClose} width={460} testid="bim-info">
      <div className="bim-be-tabs" role="tablist" aria-label={tr('ws.bim.t_project_information')}>{INFO_TABS.map((t: any) => <button type="button" key={t} role="tab" aria-selected={t === tab} data-testid={'bim-info-' + t.toLowerCase().replace(/ /g, '-')} onClick={() => setTab(t)}>{t}</button>)}</div>
      <div role="tabpanel" className="bim-info-b" data-testid="bim-info-body">
        {tab === 'Cost' ? <p className="bim-note">{tr('ws.bim.info_cost')}</p>
          : (rows as any)[tab] ? <table className="bim-kv"><tbody>{(rows as any)[tab].map(([k, v]: any) => <tr key={k}><th scope="row">{k}</th><td>{String(v)}</td></tr>)}</tbody></table>
          : <p className="bim-note">{tr('ws.bim.info_noproj')}</p>}
      </div>
      <Btns><button type="button" className="bim-btn" onClick={onClose} data-testid="bim-info-close">{tr('ws.bim.t_close')}</button></Btns>
    </Dialog>
  );
}

export function RenameDialog({ name, onSave, onClose }: any) {
  const [v, setV] = React.useState(name), t = v.trim(), bad = !t || t.length > 120;
  return (
    <Dialog title={tr('ws.bim.t_rename_project')} onClose={onClose} width={400} testid="bim-rename">
      <form className="bim-form" onSubmit={(e: any) => { e.preventDefault(); if (!bad) { onSave(t); onClose(); } }}>
        <Row label={tr('ws.bim.t_name')}><input value={v} maxLength={160} autoFocus onChange={(e: any) => setV(e.target.value)} aria-invalid={bad} data-testid="bim-rename-input" /></Row>
        {bad ? <p className="bim-note" role="status">{tr('ws.bim.rename_bad')}</p> : null}
        <Btns><button type="submit" className="bim-btn primary" aria-disabled={bad ? 'true' : undefined} data-testid="bim-rename-ok">OK</button><button type="button" className="bim-btn" onClick={onClose}>{tr('ws.bim.t_cancel')}</button></Btns>
      </form>
    </Dialog>
  );
}

export function SettingsDialog({ kind, settings, onSave, onClose }: any) {
  const [s, setS] = React.useState(settings);
  const put = (patch: any) => setS((x: any) => cleanSettings({ ...x, ...patch }));
  const check = (k: any, label?: any) => <label className="bim-ck"><input type="checkbox" checked={s[k]} onChange={(e: any) => put({ [k]: e.target.checked })} data-testid={'bim-set-' + k} />{label}</label>;
  return (
    <Dialog title={kind} onClose={onClose} width={420} testid="bim-settings">
      <form className="bim-form" onSubmit={(e: any) => { e.preventDefault(); onSave(s); onClose(); }}>
        {kind === 'General Settings' ? <>{check('tooltip', tr('ws.bim.set_tooltip'))}{check('zoomOnSelect', tr('ws.bim.set_zoom'))}</> : null}
        {kind === 'Viewport Settings' ? <>
          <Row label={tr('ws.bim.t_background')}><select value={s.background} onChange={(e: any) => put({ background: e.target.value })} data-testid="bim-set-background">{BACKGROUNDS.map((b: any) => <option key={b}>{b}</option>)}</select></Row>
          <Row label={tr('ws.bim.t_selection_colour')}><input type="color" value={s.selection} onChange={(e: any) => put({ selection: e.target.value })} data-testid="bim-set-selection" /></Row>
          {check('edges', tr('ws.bim.set_edges'))}
        </> : null}
        {kind === 'Units' ? <>
          <Row label={tr('ws.bim.t_system')}><select value={s.system} onChange={(e: any) => put({ system: e.target.value })} data-testid="bim-set-system">{UNIT_SYSTEMS.map((u: any) => <option key={u}>{u}</option>)}</select></Row>
          <table className="bim-kv"><thead><tr><th>{tr('ws.bim.t_quantity')}</th><th>{tr('ws.bim.t_unit')}</th><th>{tr('ws.bim.t_decimals')}</th></tr></thead><tbody>
            {QTY_KINDS.map((k: any) => <tr key={k}><th scope="row">{k}</th><td>{unitOf(s.system, k)}</td><td><input type="number" min="0" max="6" step="1" value={s.decimals[k]} aria-label={k + ' decimals'} data-testid={'bim-set-dec-' + k.toLowerCase()}
              onChange={(e: any) => put({ decimals: { ...s.decimals, [k]: Number(e.target.value) } })} /></td></tr>)}
          </tbody></table>
        </> : null}
        {kind === 'Schedule Settings' ? <>
          <Row label={tr('ws.bim.t_in_progress')}><input type="color" value={s.animProgress} onChange={(e: any) => put({ animProgress: e.target.value })} data-testid="bim-set-animProgress" /></Row>
          <label className="bim-ck"><input type="checkbox" checked={!!s.animDone} onChange={(e: any) => put({ animDone: e.target.checked ? '#16A34A' : '' })} data-testid="bim-set-animDoneOn" />{tr('ws.bim.set_done')}</label>
          {s.animDone ? <Row label={tr('ws.bim.t_done')}><input type="color" value={s.animDone} onChange={(e: any) => put({ animDone: e.target.value })} data-testid="bim-set-animDone" /></Row> : null}
          <Row label={tr('ws.bim.t_not_started')}><select value={s.animFuture} onChange={(e: any) => put({ animFuture: e.target.value })} data-testid="bim-set-animFuture">{SHOW_AS.map((x: any) => <option key={x}>{x}</option>)}</select></Row>
          <Row label={tr('ws.bim.t_not_linked')}><select value={s.animUnlinked} onChange={(e: any) => put({ animUnlinked: e.target.value })} data-testid="bim-set-animUnlinked">{SHOW_AS.map((x: any) => <option key={x}>{x}</option>)}</select></Row>
        </> : null}
        <Btns><button type="submit" className="bim-btn primary" data-testid="bim-set-ok">OK</button><button type="button" className="bim-btn" onClick={onClose}>{tr('ws.bim.t_cancel')}</button></Btns>
      </form>
    </Dialog>
  );
}

// Link by rule (BM05, BIM-041): the activity name on the left, one or two conditions over the element; the preview lists each activity's
// elements and the activities with no match; Apply makes the preview's links in one undo step. An element two activities match stays unlinked.
export function RuleDialog({ activities, index, levels, onApply, onClose }: any) {
  const [c1, setC1] = React.useState({ op: 'contains', field: 'Class word' }), [two, setTwo] = React.useState(true), [c2, setC2] = React.useState({ op: 'ends with', field: 'Level' });
  const pv = React.useMemo(() => previewRule(activities, index, levels, two ? [c1, c2] : [c1]), [activities, index, levels, c1, c2, two]);
  const cond = (c: any, set?: any, n?: any) => (
    <div className="bim-rule" data-testid={'bim-rule-c' + n}>
      <span className="bim-rule-l">{tr('ws.bim.t_activity_name')}</span>
      <select aria-label={tr('ws.bim.rule_op', { n })} value={c.op} onChange={(e: any) => set((x: any) => ({ ...x, op: e.target.value }))} data-testid={'bim-rule-op' + n}>{RULE_OPS.map((o: any) => <option key={o}>{o}</option>)}</select>
      <select aria-label={tr('ws.bim.rule_field', { n })} value={c.field} onChange={(e: any) => set((x: any) => ({ ...x, field: e.target.value }))} data-testid={'bim-rule-field' + n}>{RULE_FIELDS.map((f: any) => <option key={f}>{f}</option>)}</select>
    </div>
  );
  return (
    <Dialog title={tr('ws.bim.t_link_by_rule')} onClose={onClose} width={520} testid="bim-rule">
      <div className="bim-form">
        {cond(c1, setC1, 1)}
        <label className="bim-ck"><input type="checkbox" checked={two} onChange={(e: any) => setTwo(e.target.checked)} data-testid="bim-rule-two" />{tr('ws.bim.rule_and')}</label>
        {two ? cond(c2, setC2, 2) : null}
        <div className="bim-res" data-testid="bim-rule-preview" aria-live="polite">
          <table className="bim-kv"><caption>{tr('ws.bim.rule_preview')}</caption><tbody>
            {pv.rows.map((r: any) => <tr key={r.id}><th>{r.id} {r.name}</th><td>{tr('ws.bim.n_el', { n: r.ids.length })}</td></tr>)}
            {pv.unmatched.map((r: any) => <tr key={r.id} className="bim-nomatch"><th>{r.id} {r.name}</th><td>{tr('ws.bim.rule_nomatch')}</td></tr>)}
          </tbody></table>
          {pv.ambiguous ? <p className="bim-note" data-testid="bim-rule-amb">{tr('ws.bim.rule_amb', { n: pv.ambiguous })}</p> : null}
        </div>
        <Btns>
          <button type="button" className="bim-btn primary" aria-disabled={pv.total ? undefined : 'true'} data-testid="bim-rule-apply" onClick={pv.total ? () => { onApply(pv); onClose(); } : undefined}>{tr('ws.bim.rule_apply', { n: pv.total })}</button>
          <button type="button" className="bim-btn" onClick={onClose}>{tr('ws.bim.t_cancel')}</button>
        </Btns>
      </div>
    </Dialog>
  );
}

// Screenshot (BIM-154): PNG or JPG of the view at 1, 2 or 4 times its size, over the view's background, white, dark or none (PNG)
export const SHOT_BGS = ['Current', 'White', 'Dark', 'Transparent'];
export function ShotDialog({ onShot, onClose }: any) {
  const [v, setV] = React.useState({ type: 'png', scale: 2, bg: 'Current', map: false });
  const bgs = SHOT_BGS.filter((b: any) => b !== 'Transparent' || v.type === 'png');
  return (
    <Dialog title={tr('ws.bim.t_screenshot')} onClose={onClose} width={400} testid="bim-shot">
      <form className="bim-form" onSubmit={(e: any) => { e.preventDefault(); onShot({ ...v, bg: bgs.includes(v.bg) ? v.bg : 'Current' }); onClose(); }}>
        <Row label={tr('ws.bim.t_format')}><select value={v.type} onChange={(e: any) => setV((x: any) => ({ ...x, type: e.target.value }))} data-testid="bim-shot-type"><option value="png">PNG</option><option value="jpeg">JPG</option></select></Row>
        <Row label={tr('ws.bim.t_resolution')}><select value={v.scale} onChange={(e: any) => setV((x: any) => ({ ...x, scale: Number(e.target.value) }))} data-testid="bim-shot-scale">{[1, 2, 4].map((n: any) => <option key={n} value={n}>{tr('ws.bim.shot_scale', { n })}</option>)}</select></Row>
        <Row label={tr('ws.bim.t_background')}><select value={bgs.includes(v.bg) ? v.bg : 'Current'} onChange={(e: any) => setV((x: any) => ({ ...x, bg: e.target.value }))} data-testid="bim-shot-bg">{bgs.map((b: any) => <option key={b}>{b}</option>)}</select></Row>
        <label className="bim-ck"><input type="checkbox" checked={v.map} onChange={(e: any) => setV((x: any) => ({ ...x, map: e.target.checked }))} data-testid="bim-shot-map" />{tr('ws.bim.shot_map')}</label>
        <p className="bim-note">{tr('ws.bim.shot_note')}</p>
        <Btns><button type="submit" className="bim-btn primary" data-testid="bim-shot-ok">{tr('ws.bim.t_save')}</button><button type="button" className="bim-btn" onClick={onClose}>{tr('ws.bim.t_cancel')}</button></Btns>
      </form>
    </Dialog>
  );
}

// Element Colors (BIM-171): a colour for the selected elements, the default grey, or back to the source (IFC) colour; Reset All drops every one
export const DEFAULT_COLOUR = '#BFBFBF';
export function ColoursDialog({ count, total, onApply, onClose }: any) {
  const [c, setC] = React.useState('#2563EB');
  const off = !count ? tr('ws.bim.need_sel', { c: 'Element Colors' }) : '';
  const btn = (id: any, label?: any, run?: any, why?: any) => <button type="button" className="bim-btn" data-testid={'bim-col-' + id} aria-disabled={why ? 'true' : undefined} title={why || label} onClick={why ? undefined : () => { run(); onClose(); }}>{label}</button>;
  return (
    <Dialog title={tr('ws.bim.t_element_colors')} onClose={onClose} width={420} testid="bim-col">
      <div className="bim-form">
        <p className="bim-note" role="status">{tr('ws.bim.col_sel', { n: count })}</p>
        <Row label={tr('ws.bim.t_colour')}><input type="color" value={c} onChange={(e: any) => setC(e.target.value)} data-testid="bim-col-pick" /></Row>
        <Btns>
          {btn('apply', tr('ws.bim.col_apply'), () => onApply('set', c), off)}
          {btn('default', tr('ws.bim.col_default'), () => onApply('set', DEFAULT_COLOUR), off)}
          {btn('source', tr('ws.bim.col_source'), () => onApply('source'), off)}
          {btn('reset', tr('ws.bim.col_reset', { n: total }), () => onApply('reset'), total ? '' : tr('ws.bim.col_none'))}
          <button type="button" className="bim-btn" onClick={onClose}>{tr('ws.bim.t_cancel')}</button>
        </Btns>
      </div>
    </Dialog>
  );
}

// Texture Editor (BIM-171): a procedural texture (pattern and tile size in metres) for the selected elements, tinted by their own
// colour; Remove takes it off the selection, Remove all off every element. The swatch draws the same pixels the 3D view uses.
export function TextureDialog({ count, total, onApply, onClose }: any) {
  const [t, setT] = React.useState({ p: TEXTURES[0], s: 1 });
  const sw = React.useRef<any>(null);
  React.useEffect(() => { const c = sw.current, g = c && c.getContext && c.getContext('2d'); if (g) g.putImageData(new ImageData(new Uint8ClampedArray(texturePixels(t.p)), TEX_PX, TEX_PX), 0, 0); }, [t.p]);
  const off = !count ? tr('ws.bim.need_sel', { c: 'Texture Editor' }) : '';
  const btn = (id: any, label?: any, run?: any, why?: any) => <button type="button" className="bim-btn" data-testid={'bim-tex-' + id} aria-disabled={why ? 'true' : undefined} title={why || label} onClick={why ? undefined : () => { run(); onClose(); }}>{label}</button>;
  return (
    <Dialog title={tr('ws.bim.t_texture_editor')} onClose={onClose} width={420} testid="bim-tex">
      <div className="bim-form">
        <p className="bim-note" role="status">{tr('ws.bim.col_sel', { n: count })}</p>
        <Row label={tr('ws.bim.tex_pattern')}><select value={t.p} onChange={(e: any) => setT((x: any) => ({ ...x, p: e.target.value }))} data-testid="bim-tex-pattern">{TEXTURES.map((p: any) => <option key={p} value={p}>{tr('ws.bim.tex_' + p.toLowerCase())}</option>)}</select></Row>
        <Row label={tr('ws.bim.tex_size')}><select value={t.s} onChange={(e: any) => setT((x: any) => ({ ...x, s: Number(e.target.value) }))} data-testid="bim-tex-size">{TEX_SIZES.map((s: any) => <option key={s} value={s}>{tr('ws.bim.tex_m', { n: s })}</option>)}</select></Row>
        <Row label={tr('ws.bim.tex_preview')}><canvas ref={sw} width={TEX_PX} height={TEX_PX} style={{ width: 64, height: 64, border: '1px solid var(--line, #D4D4D4)', imageRendering: 'pixelated' }} role="img" aria-label={tr('ws.bim.tex_' + t.p.toLowerCase())} data-testid="bim-tex-swatch" /></Row>
        <p className="bim-note">{tr('ws.bim.tex_note')}</p>
        <Btns>
          {btn('apply', tr('ws.bim.col_apply'), () => onApply('set', t), off)}
          {btn('remove', tr('ws.bim.tex_remove'), () => onApply('remove'), off)}
          {btn('reset', tr('ws.bim.tex_reset', { n: total }), () => onApply('reset'), total ? '' : tr('ws.bim.tex_none'))}
          <button type="button" className="bim-btn" onClick={onClose}>{tr('ws.bim.t_cancel')}</button>
        </Btns>
      </div>
    </Dialog>
  );
}

// AI Assistant (BIM-137): a sentence selects elements. Offline rule reader (src/bim/assist.js): the dialog shows what it understood,
// what it did not, and how many elements match, before anything is selected.
const ASK_EXAMPLES = ['walls on Level 2', 'doors not linked', 'critical columns', 'all except windows'];
export function AskDialog({ run, noProject, onSelect, onClose }: any) {
  const [text, setText] = React.useState('');
  const r = React.useMemo(() => (text.trim() ? run(text) : null), [text]); // eslint-disable-line react-hooks/exhaustive-deps
  const got = r ? [...r.q.cls.map((c: any) => c.replace(/^Ifc/, '')), ...r.q.notCls.map((c: any) => tr('ws.bim.ask_not', { v: c.replace(/^Ifc/, '') })), ...r.q.storeys, r.q.name && tr('ws.bim.ask_name', { v: r.q.name }), r.q.family && tr('ws.bim.ask_family', { v: r.q.family }), r.q.linked === true && tr('ws.bim.ask_linked'), r.q.linked === false && tr('ws.bim.ask_unlinked'), r.q.critical && tr('ws.bim.ask_critical'), r.q.all && !r.q.cls.length && tr('ws.bim.ask_all')].filter(Boolean) : [];
  const why = !r ? tr('ws.bim.ask_empty') : !got.length ? tr('ws.bim.ask_none') : !r.ids.length ? tr('ws.bim.ask_zero') : '';
  return (
    <Dialog title={tr('ws.bim.t_ai_assistant')} onClose={onClose} width={460} testid="bim-ask">
      <form className="bim-form" onSubmit={(e: any) => { e.preventDefault(); if (!why) onSelect(r.ids); }}>
        <Row label={tr('ws.bim.ask_label')}><input type="text" value={text} autoFocus onChange={(e: any) => setText(e.target.value)} placeholder={ASK_EXAMPLES[0]} data-testid="bim-ask-text" /></Row>
        <p className="bim-note">{tr('ws.bim.ask_try')} {ASK_EXAMPLES.map((x: any, i?: any) => <React.Fragment key={x}>{i ? ' · ' : ''}<button type="button" className="bim-link" onClick={() => setText(x)}>{x}</button></React.Fragment>)}</p>
        <p className="bim-note" role="status" data-testid="bim-ask-got">{got.length ? tr('ws.bim.ask_got', { v: got.join(' · ') }) : ''}{r && r.q.unknown.length ? ' ' + tr('ws.bim.ask_unknown', { v: r.q.unknown.join(', ') }) : ''}</p>
        <p className="bim-note" data-testid="bim-ask-count">{r && got.length ? tr('ws.bim.ask_count', { n: r.ids.length }) : ''}{noProject && r && (r.q.linked != null || r.q.critical) ? ' ' + tr('ws.bim.ask_noproj') : ''}</p>
        <p className="bim-note">{tr('ws.bim.ask_note')}</p>
        <Btns><button type="submit" className="bim-btn primary" aria-disabled={why ? 'true' : undefined} title={why || undefined} data-testid="bim-ask-ok">{tr('ws.bim.ask_select')}</button><button type="button" className="bim-btn" onClick={onClose}>{tr('ws.bim.t_cancel')}</button></Btns>
      </form>
    </Dialog>
  );
}

// Keyboard Shortcuts (BIM-116): every key the BIM workspace answers, by area. Names of keys stay as printed on the keyboard.
const KEYS = [
  ['k_ribbon', [['← → Home End', 'k_tabs'], ['Tab, Enter', 'k_cmds']]],
  ['k_view', [['← → ↑ ↓', 'k_pan'], ['Home', 'k_iso'], ['F', 'k_fit'], ['Shift+F10', 'k_vmenu']]],
  ['k_tree', [['↑ ↓', 'k_move'], ['→ ←', 'k_open'], ['Enter', 'k_pick'], ['Space', 'k_dot'], ['Shift+F10', 'k_tmenu']]],
  ['k_sched', [['Enter, Space', 'k_task']]],
  ['k_anim', [['Space', 'k_play'], ['← →', 'k_step']]],
  ['k_dlg', [['Escape', 'k_close'], ['↑ ↓ Home End', 'k_menu']]],
];
export function KeysDialog({ onClose }: any) {
  return (
    <Dialog title={tr('ws.bim.t_keyboard_shortcuts')} onClose={onClose} width={480} testid="bim-keys-dlg">
      <div className="bim-res">
        {KEYS.map(([g, rows]: any) => <table key={g} className="bim-kv"><caption>{tr('ws.bim.' + g)}</caption><tbody>
          {rows.map(([k, d]: any) => <tr key={d}><th scope="row"><kbd>{k}</kbd></th><td>{tr('ws.bim.' + d)}</td></tr>)}
        </tbody></table>)}
      </div>
      <Btns><button type="button" className="bim-btn" onClick={onClose} data-testid="bim-keys-close">{tr('ws.bim.t_close')}</button></Btns>
    </Dialog>
  );
}
