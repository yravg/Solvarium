// F187 right dock Properties (IFC / BIM 3D step 4, board BM17): the four property tabs; Properties is built (attributes, property sets
// and quantity sets of the one selected element, read in the IFC worker), the other three stay disabled with their stage.
import React from 'react';
import { tr } from '../../i18n/index.js';
import { fmtQty } from '../../bim/panes.js';

const TABS = [['Properties', 'built'], ['Favorite Properties', 'B2', 'BIM-161'], ['Relations', 'B1', 'BIM-160'], ['Sub-element Properties', 'B1', 'BIM-160']];
const show = (v) => (v == null ? '' : typeof v === 'number' ? String(Math.round(v * 1e6) / 1e6) : String(v));

function Table({ title, rows }) {
  return (
    <table className="bim-kv">
      <caption>{title}</caption>
      <tbody>{rows.map(([k, v], i) => <tr key={k + i}><th scope="row">{k}</th><td>{show(v)}</td></tr>)}</tbody>
    </table>
  );
}

export default function BimProps({ selected, read, units, settings }) {
  const [state, setState] = React.useState({ el: null, props: null, err: '' });
  const one = selected.length === 1 ? selected[0] : null;
  React.useEffect(() => {
    if (one == null) { setState({ el: null, props: null, err: '' }); return undefined; }
    let live = true;
    setState({ el: one, props: null, err: '' });
    read(one).then(p => { if (live) setState({ el: one, props: p, err: '' }); }, e => { if (live) setState({ el: one, props: null, err: (e && e.message) || String(e) }); });
    return () => { live = false; };
  }, [one, read]);

  let body;
  if (!selected.length) body = <p className="bim-note">{tr('ws.bim.props_none')}</p>;
  else if (one == null) body = <p className="bim-note">{tr('ws.bim.props_many', { n: selected.length })}</p>;
  else if (state.err) body = <p className="bim-err" role="alert">{tr('ws.bim.props_err', { m: state.err })}</p>;
  else if (!state.props) body = <p className="bim-note" role="status">{tr('ws.bim.props_loading')}</p>;
  else {
    const p = state.props;
    body = <>
      <Table title={tr('ws.bim.attributes')} rows={Object.entries(p.attributes)} />
      {p.psets.map((s, i) => <Table key={'p' + i} title={s.name} rows={s.props.map(x => [x.name, x.value])} />)}
      {p.qsets.map((s, i) => <Table key={'q' + i} title={s.name} rows={s.props.map(x => [x.name, fmtQty(x.kind, x.value, units ? units[x.kind] : 1, settings)])} />)}
    </>;
  }
  return (
    <div className="bim-props" data-testid="bim-props">
      <div className="bim-be-tabs" role="tablist" aria-label={tr('ws.bim.props')}>
        {TABS.map(([t, s, r]) => <button type="button" key={t} role="tab" aria-selected={t === 'Properties'} aria-disabled={s === 'built' ? undefined : 'true'} title={s === 'built' ? t : tr('ws.bim.stage', { c: t, s, r })}>{t}</button>)}
      </div>
      <div className="bim-props-b" data-testid="bim-props-body">{body}</div>
    </div>
  );
}
