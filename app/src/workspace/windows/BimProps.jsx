// F187 right dock Properties (IFC / BIM 3D step 4 and B2, board BM17): the four property tabs. Properties lists the attributes, property
// sets and quantity sets of the one selected element (read in the IFC worker). Right-click a property (or Shift+F10 / the menu key on its
// row, BIM-161): Add to / Remove from Favorites, Select Elements With this Property, Select by Value, View Values, Copy Value (and Sum,
// Average, Min, Max over the model's elements that have it), Create Selection Set. Favorite Properties shows each favourite for the
// selection: the value of one element, or the distinct values, sum and average of many. Relations and Sub-element Properties stay B1.
import React from 'react';
import { tr } from '../../i18n/index.js';
import { fmtQty } from '../../bim/panes.js';
import { Dialog } from './imexKit.jsx';
import BimMenu from './BimMenu.jsx';

const TABS = [['Properties', 'built'], ['Favorite Properties', 'built'], ['Relations', 'B1', 'BIM-160'], ['Sub-element Properties', 'B1', 'BIM-160']];
const show = (v) => (v == null ? '' : typeof v === 'number' ? String(Math.round(v * 1e6) / 1e6) : String(v));
const MENU = ['Add to Favorites', 'Select Elements With this Property', 'Select by Value', 'View Values', 'Copy Value', 'Copy Sum', 'Copy Average', 'Copy Min', 'Copy Max', 'Create Selection Set'];
const AGG = { 'Copy Sum': (a) => a.reduce((s, x) => s + x, 0), 'Copy Average': (a) => a.reduce((s, x) => s + x, 0) / a.length, 'Copy Min': (a) => Math.min(...a), 'Copy Max': (a) => Math.max(...a) };
const nums = (vals) => Object.values(vals).map(Number).filter(Number.isFinite);

function Table({ title, rows, onMenu }) {
  return (
    <table className="bim-kv">
      <caption>{title}</caption>
      <tbody>{rows.map(([k, v, raw], i) => (
        <tr key={k + i} tabIndex={onMenu ? 0 : undefined} data-testid={onMenu ? 'bim-prop-' + k.toLowerCase().replace(/[^a-z0-9]+/g, '-') : undefined}
          onContextMenu={onMenu ? (e) => { e.preventDefault(); onMenu(k, raw, [e.clientX, e.clientY]); } : undefined}
          onKeyDown={onMenu ? (e) => { if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) { e.preventDefault(); const b = e.currentTarget.getBoundingClientRect(); onMenu(k, raw, [b.left + 24, b.bottom]); } } : undefined}>
          <th scope="row">{k}</th><td>{show(v)}</td>
        </tr>
      ))}</tbody>
    </table>
  );
}

export default function BimProps({ selected, read, units, settings, model, favs, onFavs, onSelect, onMsg, onCreateSet }) {
  const [tab, setTab] = React.useState('Properties');
  const [state, setState] = React.useState({ el: null, props: null, err: '' });
  const [menu, setMenu] = React.useState(null), [view, setView] = React.useState(null), [favVals, setFavVals] = React.useState({});
  const one = selected.length === 1 ? selected[0] : null, all = React.useMemo(() => (model ? model.data.index.map(e => e.id) : []), [model]);
  React.useEffect(() => {
    if (one == null) { setState({ el: null, props: null, err: '' }); return undefined; }
    let live = true;
    setState({ el: one, props: null, err: '' });
    read(one).then(p => { if (live) setState({ el: one, props: p, err: '' }); }, e => { if (live) setState({ el: one, props: null, err: (e && e.message) || String(e) }); });
    return () => { live = false; };
  }, [one, read]);
  // Favorite Properties: the values of the selection, read in the worker
  React.useEffect(() => {
    if (tab !== 'Favorite Properties' || !model || !selected.length || !favs.length) { setFavVals({}); return undefined; }
    let live = true;
    Promise.all(favs.map(f => model.values(selected, f).then(v => [f, v]))).then(got => { if (live) setFavVals(Object.fromEntries(got)); }, (e) => { if (live) onMsg(tr('ws.bim.bd_err', { m: (e && e.message) || String(e) })); });
    return () => { live = false; };
  }, [tab, model, selected, favs]); // eslint-disable-line react-hooks/exhaustive-deps

  const copy = (txt, msg) => (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject(new Error('no clipboard'))).then(() => onMsg(msg), () => onMsg(tr('ws.bim.copy_bad')));
  const runMenu = async (m, { name, value }) => {
    setMenu(null);
    try {
      if (m === 'Add to Favorites') onFavs(favs.includes(name) ? favs.filter(f => f !== name) : [...favs, name]);
      else if (m === 'Select Elements With this Property' || m === 'Select by Value') onSelect(await model.find(all, { field: 'Property', prop: name, op: m === 'Select by Value' ? 'equals' : 'exists', value: show(value) }));
      else if (m === 'View Values') setView({ name, vals: await model.values(all, name) });
      else if (m === 'Copy Value') copy(show(value), tr('ws.bim.copied', { n: 1 }));
      else if (AGG[m]) { const a = nums(await model.values(all, name)); if (!a.length) onMsg(tr('ws.bim.pv_nonum', { p: name })); else copy(show(AGG[m](a)), tr('ws.bim.pv_copied', { c: m.replace('Copy ', ''), p: name, n: a.length, v: show(AGG[m](a)) })); }
      else if (m === 'Create Selection Set') onCreateSet(name, show(value));
    } catch (e) { onMsg(tr('ws.bim.bd_err', { m: (e && e.message) || String(e) })); }
  };
  const openMenu = (name, value, at) => setMenu({ at, name, value });

  let body;
  if (tab === 'Favorite Properties') {
    body = !favs.length ? <p className="bim-note" data-testid="bim-fav-empty">{tr('ws.bim.fav_none')}</p>
      : !selected.length ? <p className="bim-note">{tr('ws.bim.props_none')}</p>
      : <table className="bim-kv" data-testid="bim-fav"><tbody>{favs.map(f => {
        const v = favVals[f] || {}, list = Object.values(v), n = nums(v), distinct = [...new Set(list.map(show))];
        const text = !list.length ? tr('ws.bim.fav_noval') : selected.length === 1 ? show(list[0]) : distinct.length === 1 ? distinct[0] : tr('ws.bim.fav_many', { n: distinct.length });
        return (
          <tr key={f} data-testid={'bim-fav-' + f.toLowerCase().replace(/[^a-z0-9]+/g, '-')}>
            <th scope="row">{f}</th>
            <td>{text}{n.length > 1 ? <em> · {tr('ws.bim.fav_sum', { s: show(AGG['Copy Sum'](n)), a: show(AGG['Copy Average'](n)) })}</em> : null}</td>
            <td><button type="button" className="bim-link" aria-label={tr('ws.bim.fav_del', { p: f })} title={tr('ws.bim.fav_del', { p: f })} onClick={() => onFavs(favs.filter(x => x !== f))}>×</button></td>
          </tr>
        );
      })}</tbody></table>;
  } else if (!selected.length) body = <p className="bim-note">{tr('ws.bim.props_none')}</p>;
  else if (one == null) body = <p className="bim-note">{tr('ws.bim.props_many', { n: selected.length })}</p>;
  else if (state.err) body = <p className="bim-err" role="alert">{tr('ws.bim.props_err', { m: state.err })}</p>;
  else if (!state.props) body = <p className="bim-note" role="status">{tr('ws.bim.props_loading')}</p>;
  else {
    const p = state.props, live = model ? openMenu : null;
    body = <>
      <Table title={tr('ws.bim.attributes')} rows={Object.entries(p.attributes).map(([k, v]) => [k, v, v])} />
      {p.psets.map((s, i) => <Table key={'p' + i} title={s.name} rows={s.props.map(x => [x.name, x.value, x.value])} onMenu={live} />)}
      {p.qsets.map((s, i) => <Table key={'q' + i} title={s.name} rows={s.props.map(x => [x.name, fmtQty(x.kind, x.value, units ? units[x.kind] : 1, settings), x.value])} onMenu={live} />)}
      {live ? <p className="bim-note">{tr('ws.bim.prop_menu_hint')}</p> : null}
    </>;
  }
  return (
    <div className="bim-props" data-testid="bim-props">
      <div className="bim-be-tabs" role="tablist" aria-label={tr('ws.bim.props')}>
        {TABS.map(([t, s, r]) => <button type="button" key={t} role="tab" aria-selected={t === tab} data-testid={'bim-props-tab-' + t.toLowerCase().replace(/ /g, '-')} aria-disabled={s === 'built' ? undefined : 'true'} title={s === 'built' ? t : tr('ws.bim.stage', { c: t, s, r })} onClick={s === 'built' ? () => setTab(t) : undefined}>{t}</button>)}
      </div>
      <div className="bim-props-b" data-testid="bim-props-body">{body}</div>
      {menu ? <BimMenu at={menu.at} label={menu.name} testid="bim-prop-menu" prefix="bim-prop-m-" items={MENU.map(m => ({ label: m, text: m === 'Add to Favorites' && favs.includes(menu.name) ? tr('ws.bim.t_remove_from_favorites') : m }))} onPick={m => runMenu(m, menu)} onClose={() => setMenu(null)} /> : null}
      {view ? (
        <Dialog title={tr('ws.bim.pv_t', { p: view.name })} onClose={() => setView(null)} width={420} testid="bim-pv">
          <div className="bim-res">{(() => {
            const counts = new Map(); for (const v of Object.values(view.vals)) counts.set(show(v), (counts.get(show(v)) || 0) + 1);
            const rows = [...counts].sort((a, b) => b[1] - a[1]);
            return rows.length ? <table className="bim-kv"><thead><tr><th>{tr('ws.bim.t_value')}</th><th>{tr('ws.bim.t_elements')}</th></tr></thead><tbody>{rows.map(([v, n]) => <tr key={v}><td>{v}</td><td className="n">{n}</td></tr>)}</tbody></table> : <p className="bim-note">{tr('ws.bim.fav_noval')}</p>;
          })()}</div>
          <div className="bim-acts"><button type="button" className="bim-btn" onClick={() => setView(null)} data-testid="bim-pv-close">{tr('ws.bim.t_close')}</button></div>
        </Dialog>
      ) : null}
    </div>
  );
}
