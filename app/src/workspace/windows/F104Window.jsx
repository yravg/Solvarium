// F104 Properties: one generic properties window for the objects of the Spider help (resource, assignment, team, material, material set / centre,
// cost period, link, department). The pages and fields come from the schema in logic/propsKit.js; a field no calculation reads says so
// ("Not used in calculation"). Several ids open the Group properties form: only the fields you fill in are applied, a blank one keeps its value.
// Opened with api.open('F104', { kind, ids: [...] }) from the owner windows (F17, F11, F51, F59, F15, F14).
import * as RP from '../logic/refPaths.js';
import React from 'react';
import * as PK from '../logic/propsKit.js';
import { S, mono, useLive, Btn, Pill, Tabs, saveProject } from './c05ui.jsx';

const inp = { ...S.input, width: '100%', boxSizing: 'border-box' };

export default function F104Window({ api, props }) {
  const bump = useLive(api);
  const t = (k, v) => api.t('ws.pr.' + k, v);
  const p = api.project();
  const kind = (props && props.kind) || 'res', ids = (props && props.ids) || [];
  const pages = PK.pagesOf(kind), multi = ids.length > 1;
  const [page, setPage] = React.useState(pages[0] ? pages[0].id : 'data');
  const [draft, setDraft] = React.useState({});
  const [msg, setMsg] = React.useState(null);
  React.useEffect(() => { setDraft({}); setMsg(null); setPage((PK.pagesOf(kind)[0] || {}).id); }, [kind, ids.join('|')]);
  if (!PK.SCHEMAS[kind] || !ids.length) return <div style={S.root} data-testid="f104-root"><div style={{ ...S.card, margin: 12, padding: 12, color: 'var(--muted)' }}>{t('none')}</div></div>;
  const cur = PK.readProps(p, kind, ids[0]);
  const val = (x) => (x.k in draft ? draft[x.k] : multi ? undefined : cur[x.k]);
  const set = (k, v) => setDraft(d => ({ ...d, [k]: v }));
  const unset = (k) => setDraft(d => { const n = { ...d }; delete n[k]; return n; }); // the Keep choice of a group form
  const calIds = Object.keys(p.calendars || {});
  const pg = pages.find(x => x.id === page) || pages[0];
  const dirty = Object.keys(draft).length > 0;

  const apply = () => {
    const patch = {};
    for (const k of Object.keys(draft)) { const x = PK.fieldInfo(kind, k); patch[k] = draft[k]; if (x.type === 'num' || x.type === 'int') patch[k] = draft[k] === '' ? null : Number(String(draft[k]).replace(',', '.')); }
    const r = PK.setProps(api.project(), kind, ids, patch);
    if (r.error) { const x = PK.fieldInfo(kind, r.error); setMsg({ tone: 'bad', text: r.error === 'unknown' ? t('err_unknown') : t('err_field', { f: x ? t('f_' + x.k) : r.error }) }); return; }
    const res = saveProject(api, api.project(), r.project, t('edit_label', { kind: t('k_' + kind) }));
    bump();
    if (res && res.ok === false) { setMsg({ tone: 'bad', text: res.error || t('err_commit') }); return; }
    setDraft({}); setMsg({ tone: 'ok', text: t('saved', { n: ids.length }) });
  };

  const field = (x) => {
    const v = val(x), id = 'f104-' + x.k, tid = 'f104-f-' + x.k;
    const label = <label htmlFor={id} style={{ ...S.lbl, display: 'block', marginBottom: 3 }}>{t('f_' + x.k)}</label>;
    const note = !x.calc && x.type !== 'ro' ? <span style={{ marginLeft: 6 }}><Pill tone="warn" title={t('not_used_tip')}>{t('not_used')}</Pill></span> : null;
    let ctl;
    if (x.type === 'bool') ctl = multi
      ? <select id={id} data-testid={tid} value={v === undefined ? '' : v ? '1' : '0'} onChange={e => (e.target.value === '' ? unset(x.k) : set(x.k, e.target.value === '1'))} style={inp}><option value="">{t('keep')}</option><option value="1">{t('yes')}</option><option value="0">{t('no')}</option></select>
      : <input id={id} data-testid={tid} type="checkbox" checked={!!v} onChange={e => set(x.k, e.target.checked)} />;
    else if (x.type === 'enum') ctl = <select id={id} data-testid={tid} value={v === undefined ? '' : v} onChange={e => (e.target.value === '' && !x.options.includes('') ? unset(x.k) : set(x.k, e.target.value))} style={inp}>{multi && v === undefined ? <option value="">{t('keep')}</option> : null}{x.options.map(o => <option key={o} value={o}>{o === '' ? '—' : t('o_' + o)}</option>)}</select>;
    else if (x.type === 'cal') ctl = <select id={id} data-testid={tid} value={v === undefined ? '__keep' : v} onChange={e => (e.target.value === '__keep' ? unset(x.k) : set(x.k, e.target.value))} style={inp}>{multi && v === undefined ? <option value="__keep">{t('keep')}</option> : null}<option value="">—</option>{calIds.map(c => <option key={c} value={c}>{c}</option>)}</select>;
    else if (x.type === 'color') ctl = <span style={{ display: 'flex', gap: 6 }}><input id={id} data-testid={tid} type="color" value={/^#[0-9a-f]{6}$/i.test(v || '') ? v : '#888888'} onChange={e => set(x.k, e.target.value)} /><input aria-label={t('f_' + x.k)} data-testid={tid + '-hex'} value={v === undefined ? '' : v} placeholder={multi ? t('keep') : ''} onChange={e => set(x.k, e.target.value)} style={{ ...inp, fontFamily: mono }} /></span>;
    else if (x.type === 'ro') ctl = <span id={id} data-testid={tid} style={{ fontFamily: mono }}>{cur[x.k]}</span>;
    else if (x.type === 'members') ctl = <MembersPick scope={(PK.readDepts(p, 'res').concat(PK.readDepts(p, 'mat')).find(d => d.id === ids[0]) || {}).scope} p={p} value={v === undefined ? cur.members : v} onChange={(l) => set(x.k, l)} t={t} />;
    else if (x.type === 'rows') ctl = <Rows cols={PK.colsOf(x.cols)} value={v === undefined ? cur[x.k] : v} onChange={(l) => set(x.k, l)} t={t} k={x.k} api={api} />;
    else if (x.multi) ctl = <textarea id={id} data-testid={tid} rows={3} value={v === undefined ? '' : v} placeholder={multi ? t('keep') : ''} onChange={e => set(x.k, e.target.value)} style={inp} />;
    else ctl = <input id={id} data-testid={tid} type="text" inputMode={x.type === 'num' || x.type === 'int' ? 'decimal' : undefined} value={v === undefined || v === null ? '' : v} placeholder={multi ? t('keep') : x.type === 'date' ? 'yyyy-mm-dd' : ''} onChange={e => set(x.k, e.target.value)} style={inp} />;
    return <div key={x.k} style={{ flex: x.type === 'rows' || x.multi || x.type === 'members' ? '1 1 100%' : '1 1 200px', minWidth: 0 }}>{label}{ctl}{note}</div>;
  };

  return (
    <div style={S.root} data-testid="f104-root">
      <div style={S.bar}>
        <span style={S.title} data-testid="f104-title">{t('k_' + kind)}{multi ? ' · ' + t('group_n', { n: ids.length }) : ' · ' + ids[0]}</span>
        <span style={{ flex: 1 }} />
        <Btn kind="primary" disabled={!dirty} onClick={apply} testid="f104-apply">{t('apply')}</Btn>
        <Btn disabled={!dirty} onClick={() => { setDraft({}); setMsg(null); }} testid="f104-revert">{t('revert')}</Btn>
      </div>
      {pages.length > 1 ? <div style={{ padding: '6px 14px 0' }}><Tabs items={pages.map(x => ({ id: x.id, label: t('p_' + x.id) }))} value={pg.id} onChange={setPage} testid="f104-tab" /></div> : null}
      {multi ? <div style={{ ...S.warn, margin: '8px 14px 0' }} data-testid="f104-multi">{t('multi_note')}</div> : null}
      {msg ? <div style={{ ...(msg.tone === 'ok' ? S.good : S.bad), margin: '8px 14px 0' }} role="status" data-testid="f104-msg">{msg.text}</div> : null}
      <div style={{ padding: 14, display: 'flex', flexWrap: 'wrap', gap: 12, overflow: 'auto', minHeight: 0 }} data-testid={'f104-page-' + pg.id}>
        {pg.fields.filter(x => !(multi && (x.type === 'rows' || x.type === 'members' || x.type === 'ro' || x.k === 'name'))).map(field)}
        {pg.open ? pg.open.map(([feat, key, tab]) => <Btn key={feat + key} testid={'f104-open-' + feat} onClick={() => api.open(feat, tab ? { tab, id: ids[0] } : { id: ids[0] })}>{t('open_' + key)}</Btn>) : null}
      </div>
    </div>
  );
}

function Rows({ cols, value, onChange, t, k, api }) {
  // References: the same base folder and storages as the F01 References page (api.prefs('F01refs')), so a path converts the same way everywhere
  const pr = React.useMemo(() => api.prefs('F01refs'), [api]), isRef = k === 'refs';
  const [base, setBase] = React.useState(() => String(pr.get('base', ''))), [stores, setStores] = React.useState(() => String(pr.get('storages', '')));
  const keep = (key, v, set) => { pr.set(key, v); set(v); };
  const conv = (i, fn) => onChange(value.map((r, j) => (j === i ? { ...r, target: fn(r.target) } : r)));
  const sto = RP.parseStorages(stores);
  const set = (i, c, v) => onChange(value.map((r, j) => (j === i ? { ...r, [c.k]: c.type === 'num' ? (v === '' ? null : Number(String(v).replace(',', '.'))) : v } : r)));
  const blank = () => Object.fromEntries(cols.map(c => [c.k, c.type === 'num' ? 0 : c.type === 'bool' ? c.def !== false : c.type === 'enum' ? c.def : '']));
  return (
    <div data-testid={'f104-rows-' + k}>
      {isRef ? <details style={{ margin: '0 0 6px' }} data-testid="f104-ref-paths"><summary>{api.t('ws.hwd.rf_base')}</summary>
        <div style={{ display: 'flex', gap: 8 }}><input style={{ width: 260 }} value={base} aria-label={api.t('ws.hwd.rf_base')} data-testid="f104-ref-base" onChange={e => keep('base', e.target.value, setBase)} />
          <textarea rows={3} style={{ width: 260 }} value={stores} aria-label={api.t('ws.hwd.rf_storages')} placeholder={api.t('ws.hwd.rf_storages')} data-testid="f104-ref-stores" onChange={e => keep('storages', e.target.value, setStores)} /></div></details> : null}
      <table style={{ borderCollapse: 'collapse', width: '100%' }}><thead><tr>{cols.map(c => <th key={c.k} style={{ ...S.th, textAlign: 'left' }}>{t('c_' + c.k)}</th>)}<th /></tr></thead>
        <tbody>{value.map((r, i) => (
          <tr key={i}>{cols.map(c => <td key={c.k} style={S.td}>{c.type === 'bool' ? <input type="checkbox" aria-label={t('c_' + c.k)} data-testid={'f104-row-' + k + '-' + i + '-' + c.k} checked={r[c.k] === undefined ? c.def !== false : !!r[c.k]} onChange={e => set(i, c, e.target.checked)} /> : c.type === 'enum' ? <select aria-label={t('c_' + c.k)} data-testid={'f104-row-' + k + '-' + i + '-' + c.k} value={r[c.k] || c.def} onChange={e => set(i, c, e.target.value)} style={S.input}>{c.options.map(o => <option key={o} value={o}>{o}</option>)}</select> : <input aria-label={t('c_' + c.k)} data-testid={'f104-row-' + k + '-' + i + '-' + c.k} value={r[c.k] == null ? '' : r[c.k]} placeholder={c.type === 'date' ? 'yyyy-mm-dd' : ''} onChange={e => set(i, c, e.target.value)} style={{ ...S.input, width: '100%', boxSizing: 'border-box' }} />}</td>)}
            <td style={{ whiteSpace: 'nowrap' }}>{isRef ? <>
              <Btn disabled={!base} title={api.t('ws.hwd.rf_rel')} onClick={() => conv(i, (x) => RP.toRelative(RP.fromStorageName(x, sto), base))} testid={'f104-ref-rel-' + i}>{api.t('ws.hwd.rf_rel')}</Btn>{' '}
              <Btn title={api.t('ws.hwd.rf_full')} onClick={() => conv(i, (x) => RP.toFull(RP.fromStorageName(x, sto), base))} testid={'f104-ref-full-' + i}>{api.t('ws.hwd.rf_full')}</Btn>{' '}
              <Btn title={api.t('ws.hwd.rf_store')} onClick={() => conv(i, (x) => RP.toStorageName(RP.toFull(x, base), sto))} testid={'f104-ref-store-' + i}>{api.t('ws.hwd.rf_store')}</Btn>{' '}</> : null}
            <Btn onClick={() => onChange(value.filter((_, j) => j !== i))} testid={'f104-row-del-' + k + '-' + i}>{t('del')}</Btn></td></tr>))}</tbody></table>
      <Btn onClick={() => onChange([...value, blank()])} testid={'f104-row-add-' + k}>{t('add_row')}</Btn>
    </div>
  );
}

function MembersPick({ scope, p, value, onChange, t }) {
  const all = scope === 'mat' ? PK.pickList(p, 'mat') : PK.pickList(p, 'res');
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }} data-testid="f104-members">
      {all.map(o => <label key={o.id} style={{ display: 'flex', gap: 4, alignItems: 'center' }}><input type="checkbox" data-testid={'f104-member-' + o.id} checked={value.includes(o.id)} onChange={e => onChange(e.target.checked ? [...value, o.id] : value.filter(x => x !== o.id))} />{o.id} {o.name}</label>)}
    </div>
  );
}
