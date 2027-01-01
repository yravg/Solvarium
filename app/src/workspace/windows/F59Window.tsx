// F59 Materials master, material sets and consumption / supply entries (SP-05-12, SP-07-13, SP-07-17, SP-18-15, SP-18-18, SP-20-18, SP-AA-17).
// Materials with unit, price (dated price periods), type, opening stock; consumption and supply as fixed / per hour / per volume / profile
// entries on activities, assignments, resources and phases (negative = supply); dated deliveries; kits (sets) and centres; the Quantity
// [Deficit] column; material rows under the activities (Ctrl+M); material totals beside resource totals. Logic: logic/materials.js.
// Data: project.ext.F59 (saved with every version). The balance, Material Gantt and constrained scheduling are on F68.
import React from 'react';
import { tr } from '../../i18n/index.js';
import * as M from '../logic/materials.js';
import { dayToIso, fmtDate, phaseOf, actDays } from '../logic/ctx.js';
import { useSchedule, useExt, Chip, Btn, Del, Sec, Tabs, Seg, Num, Txt, Sel, DateCell, Err, download, csvOf } from './c06kit.tsx';
import { moneyText } from '../../util/money.ts';
import type { WinApi, WinWindowProps } from './winApi.ts';

const fq = (v: any) => (v == null ? '–' : (Math.round(v * 1000) / 1000).toLocaleString('en-GB', { maximumFractionDigits: 3 }));

function F59Unreadable({ api }: any) {
  const t = api.t;
  return (
    <div className="c6" data-testid="f59-unreadable">
      <div className="c6-body">
        <div className="c6-note" role="alert">{t('ws.mat.unreadable')}</div>
        <Btn onClick={() => api.setExt('F59', M.emptyMaterials(), t('ws.mat.clear'))} testid="f59-clear">{t('ws.mat.clear')}</Btn>
      </div>
    </div>
  );
}

export default function F59Window({ api }: WinWindowProps) {
  if (!M.materialsReadable(api.ext('F59'))) return <F59Unreadable api={api} />;
  return <F59Body api={api} />;
}

function F59Body({ api }: any) {
  const t = api.t, prefs = React.useMemo(() => api.prefs('F59'), [api]);
  const S = useSchedule(api);
  const [mats, save] = useExt(api, 'F59', M.normalizeMaterials);
  const [tab, setTab] = React.useState('materials');
  const [msg, setMsg] = React.useState<any>(null), [note, setNote] = React.useState('');
  // Expand materials is the Gantt's own switch (gantt.showMaterials, Ctrl+M anywhere): this window and the Gantt rows show the same state
  const [localExpand, setLocalExpand] = React.useState(() => prefs.get('expand', false));
  const app = api.app, canGt = !!(app && app.gtSet), expand = canGt ? !!((app.state.gantt || {}).showMaterials) : localExpand;
  const fileRef = React.useRef<any>(null);
  // Columns chooser of the materials table (saved per user)
  const [colsPick, setColsPick] = React.useState(() => { const v = prefs.get('cols', null); return Array.isArray(v) ? v : null; }), [colsOpen, setColsOpen] = React.useState(false);
  const cols = M.visibleMaterialColumns(colsPick), V = (k: any, node?: any) => (cols.includes(k) ? node : null);
  const pickCols = (list: any) => { setColsPick(list); prefs.set('cols', list); };
  const [f, setF] = React.useState({ mat: '', kind: 'activity', obj: '', mode: 'fixed', qty: '', rate: '', timing: 'even', atStart: '', atFinish: '', volume: '' });
  const [selMat, setSelMat] = React.useState(''), [pd, setPd] = React.useState(''), [pp, setPp] = React.useState('');
  const [dv, setDv] = React.useState({ mat: '', date: '', qty: '', ref: '' });
  const ctx = S.ctx, project = S.project;
  const events = React.useMemo(() => (ctx ? M.consumptionEvents(mats, ctx) : []), [mats, ctx]);
  const rows = React.useMemo(() => (ctx ? M.summarize(mats, ctx, events) : []), [mats, ctx, events]);
  const edit = (fn: any, label?: any) => {
    const r = fn(mats);
    if (r && r.ok === false) { setMsg(r.error); return r.error; }
    setMsg(null); save(r && r.model ? r.model : r, label || t('ws.mat.title')); return null;
  };
  const toggleExpand = (v: any) => {
    const n = typeof v === 'boolean' ? v : !expand; prefs.set('expand', n);
    if (canGt) app.gtSet('showMaterials', n); else setLocalExpand(n);
  };
  const importCsv = (file: any) => {
    if (!file) return;
    const rd = new FileReader();
    rd.onload = () => {
      const r = M.parseMaterialsCsv(mats, String(rd.result || ''));
      if (r.added + r.updated > 0) save(r.model, t('ws.mat.import'));
      setMsg(null); setNote(t('ws.mat.imported', { a: r.added, u: r.updated, e: r.errors.length }) + (r.errors.length ? ' ' + r.errors.slice(0, 3).join('; ') : ''));
    };
    rd.readAsText(file);
  };
  if (!ctx) return <div className="c6" data-testid="f59"><div className="c6-body"><div className="c6-note">{t('ws.cost.no_schedule')}</div></div></div>;
  const cur = (project && (project as any).currency) || '£';
  // MONEY-01: every amount on this screen carries the project currency code - the one canonical notation shared by all cost screens.
  const money = (v: any) => moneyText(v, cur);
  const rowOf = (id: any) => rows.find((r: any) => r.id === id);
  const matOpts = [...mats.materials.map((x: any) => ({ v: x.id, label: x.code + ' ' + x.name })), ...mats.sets.map((x: any) => ({ v: x.id, label: t('ws.mat.kit') + ' ' + x.code + ' ' + x.name }))];
  const firstWork = ((project as any).activities.find((a: any) => a.dur > 0 && a.kind !== 'LOE') || (project as any).activities[0] || {}).id;
  const objects = {
    activity: (project as any).activities.map((a: any) => ({ v: a.id, label: a.id + ' ' + a.name })),
    assignment: (project as any).activities.flatMap((a: any) => Object.keys(a.req || {}).filter((k: any) => a.req[k] > 0).map((k: any) => ({ v: a.id + '|' + k, label: a.id + ' × ' + k }))),
    resource: (project as any).resources.map((r: any) => ({ v: r.id, label: r.id + ' ' + r.name })),
    phase: [...new Set((project as any).activities.map(phaseOf))].map((p: any) => ({ v: p, label: p })),
  };
  const fObj = (objects as any)[f.kind].some((o: any) => o.v === f.obj) ? f.obj : (f.kind === 'activity' ? firstWork : ((objects as any)[f.kind][0] ? (objects as any)[f.kind][0].v : ''));
  const fMat = matOpts.some((o: any) => o.v === f.mat) ? f.mat : (matOpts[0] ? matOpts[0].v : '');
  const counts = t('ws.mat.counts', { m: mats.materials.length, s: mats.sets.length, c: mats.centres.length });
  const loadExample = () => edit(() => M.riversideExample(), t('ws.mat.load_example'));

  const renderMaterials = () => (
    <Sec title={t('ws.mat.materials')} sub={t('ws.mat.materials_sub')} testid="f59-materials"
      right={<>{mats.materials.length ? null : <Btn onClick={loadExample} testid="f59-example">{t('ws.mat.load_example')}</Btn>}
        <Btn onClick={() => download(api, 'materials.csv', csvOf(M.materialsCsvRows(mats, ctx)))} testid="f59-csv">CSV</Btn>
        <span style={{ position: 'relative' }}>
          <Btn onClick={() => setColsOpen((o: any) => !o)} testid="f59-cols">{t('ws.mat.columns')} {cols.length}/{M.MATERIAL_COLUMNS.length}</Btn>
          {colsOpen ? <div className="c6-pop" style={{ position: 'absolute', right: 0, top: '100%', zIndex: 6, background: 'var(--card, #fff)', border: '1px solid var(--line-2)', borderRadius: 6, padding: 8, minWidth: 180, boxShadow: '0 4px 14px rgba(0,0,0,.12)' }} data-testid="f59-cols-menu">
            {M.MATERIAL_COLUMNS.map((k: any) => <label key={k} style={{ display: 'flex', gap: 6, fontSize: 11.5, padding: '2px 0', opacity: k === 'code' || k === 'name' ? .6 : 1 }}><input type="checkbox" checked={cols.includes(k)} disabled={k === 'code' || k === 'name'} onChange={() => pickCols(M.visibleMaterialColumns(cols.includes(k) ? cols.filter((x: any) => x !== k) : [...cols, k]))} data-testid={'f59-col-' + k} />{t('ws.mat.col_' + k)}</label>)}
            <button type="button" onClick={() => pickCols(null)} data-testid="f59-cols-reset" style={{ font: 'inherit', fontSize: 11, marginTop: 4, border: 'none', background: 'transparent', color: 'var(--accent)', cursor: 'pointer', padding: 0 }}>{t('ws.mat.cols_reset')}</button>
          </div> : null}
        </span>
        <Btn onClick={() => fileRef.current && fileRef.current.click()} testid="f59-import">{t('ws.mat.import_csv')}</Btn>
        <input ref={fileRef} type="file" accept=".csv,text/csv,text/plain" style={{ display: 'none' }} data-testid="f59-import-input" onChange={(e: any) => { importCsv(e.target.files && e.target.files[0]); e.target.value = ''; }} />
        <Btn kind="accent" onClick={() => edit((m: any) => M.addMaterial(m, { name: t('ws.mat.new_material') }), t('ws.mat.add'))} testid="f59-add">+ {t('ws.mat.material')}</Btn></>}>
      <div className="c6-scroll"><table className="c6-tbl fixed" style={{ minWidth: 1160 }} data-testid="f59-table">
        <colgroup>{V('code', <col style={{ width: 64 }} />)}{V('name', <col style={{ width: 208 }} />)}{V('unit', <col style={{ width: 64 }} />)}{V('type', <col style={{ width: 118 }} />)}{V('opening', <col style={{ width: 74 }} />)}{V('consumption', <col style={{ width: 84 }} />)}{V('supply', <col style={{ width: 84 }} />)}{V('net', <col style={{ width: 84 }} />)}{V('price', <col style={{ width: 74 }} />)}{V('cost_plan', <col style={{ width: 94 }} />)}{V('periods', <col style={{ width: 56 }} />)}{V('deficit', <col style={{ width: 118 }} />)}<col style={{ width: 26 }} /></colgroup>
        <thead><tr>{V('code', <th>{t('ws.mat.code')}</th>)}{V('name', <th>{t('ws.mat.name')}</th>)}{V('unit', <th>{t('ws.mat.unit')}</th>)}{V('type', <th>{t('ws.mat.type')}</th>)}{V('opening', <th className="n">{t('ws.mat.opening')}</th>)}{V('consumption', <th className="n">{t('ws.mat.consumption')}</th>)}{V('supply', <th className="n">{t('ws.mat.supply')}</th>)}{V('net', <th className="n">{t('ws.mat.net')}</th>)}{V('price', <th className="n">{t('ws.mat.price')}</th>)}{V('cost_plan', <th className="n">{t('ws.mat.cost_plan')} {cur}</th>)}{V('periods', <th className="n">{t('ws.mat.periods')}</th>)}{V('deficit', <th className="n">{t('ws.mat.deficit')}</th>)}<th aria-label={tr('ws.au.col_actions')} /></tr></thead>
        <tbody>
          {rows.map((r: any) => (
            <tr key={r.id} data-testid={'f59-row-' + r.mat.code} className={r.deficit > 0 ? 'sel' : ''}>
              {V('code', <td><Txt mono value={r.mat.code} onCommit={(v: any) => edit((m: any) => M.updateMaterial(m, r.id, { code: v.trim() }), t('ws.mat.edit'))} testid={'f59-code-' + r.mat.code} /></td>)}
              {V('name', <td><div style={{ display: 'flex', alignItems: 'center', gap: 4 }}><Txt value={r.mat.name} onCommit={(v: any) => edit((m: any) => M.updateMaterial(m, r.id, { name: v }), t('ws.mat.edit'))} testid={'f59-name-' + r.mat.code} />
                {r.mat.flag ? <Chip kind="warn" title={t('ws.mat.flag_hint')}>{r.mat.flag}</Chip> : null}<Btn onClick={() => api.open('F104', { kind: 'mat', ids: [r.id] })} testid={'f59-props-' + r.mat.code}>{t('ws.pr.g_props')}</Btn></div></td>)}
              {V('unit', <td><Txt mono value={r.mat.unit} onCommit={(v: any) => edit((m: any) => M.updateMaterial(m, r.id, { unit: v }), t('ws.mat.edit'))} testid={'f59-unit-' + r.mat.code} /></td>)}
              {V('type', <td><Sel value={r.mat.type} options={M.TYPES.map((x: any) => ({ v: x, label: t('ws.mat.type_' + x) }))} onChange={(v: any) => edit((m: any) => M.updateMaterial(m, r.id, { type: v }), t('ws.mat.edit'))} testid={'f59-type-' + r.mat.code} /></td>)}
              {V('opening', <td className="n"><Num value={r.mat.opening || null} dec={3} onCommit={(v: any) => edit((m: any) => M.updateMaterial(m, r.id, { opening: v == null ? 0 : v }), t('ws.mat.edit'))} testid={'f59-opening-' + r.mat.code} /></td>)}
              {V('consumption', <td className="n" data-testid={'f59-cons-' + r.mat.code}>{fq(r.consumption)}</td>)}
              {V('supply', <td className="n" data-testid={'f59-sup-' + r.mat.code}>{fq(r.supply)}</td>)}
              {V('net', <td className={'n' + (r.net < 0 ? ' c6-bad' : '')} data-testid={'f59-net-' + r.mat.code}>{r.net > 0 ? '+' : ''}{fq(r.net)}</td>)}
              {V('price', <td className="n"><Num value={r.mat.price || null} dec={4} onCommit={(v: any) => edit((m: any) => M.updateMaterial(m, r.id, { price: v == null ? 0 : v }), t('ws.mat.edit'))} testid={'f59-price-' + r.mat.code} /></td>)}
              {V('cost_plan', <td className="n" data-testid={'f59-cost-' + r.mat.code}>{r.cost ? money(r.cost) : '–'}</td>)}
              {V('periods', <td className="n">{(mats.prices[r.id] || []).length || '–'}</td>)}
              {V('deficit', <td className="n" data-testid={'f59-deficit-' + r.mat.code}>{r.deficit > 0 ? <b className="c6-bad">{fq(r.deficit)}</b> : <span className="c6-muted">0</span>}</td>)}
              <td><Del title={t('ws.cost.remove')} testid={'f59-del-' + r.mat.code} onClick={() => edit((m: any) => M.removeMaterial(m, r.id), t('ws.mat.remove'))} /></td>
            </tr>
          ))}
          {!rows.length ? <tr><td colSpan={cols.length + 1} className="c6-note">{t('ws.mat.none')}</td></tr> : null}
        </tbody>
      </table></div>
      <Err text={msg} testid="f59-msg" />
      {note ? <div className="c6-ok" style={{ marginTop: 6 }} data-testid="f59-import-note">{note}</div> : null}
      <div className="c6-note" style={{ marginTop: 8 }}>{t('ws.mat.table_note')}</div>
    </Sec>
  );

  const renderGroups = (key: any, ctl?: any, title?: any, sub?: any, ex?: any) => (
    <Sec title={title} sub={sub} testid={'f59-' + key}
      right={<Btn onClick={() => edit((m: any) => ctl.add(m, { name: t(key === 'sets' ? 'ws.mat.new_set' : 'ws.mat.new_centre') }), t('ws.mat.add'))} testid={'f59-add-' + key}>+ {t(key === 'sets' ? 'ws.mat.set' : 'ws.mat.centre')}</Btn>}>
      {mats[key].map((g: any) => (
        <div key={g.id} className="c6-row" style={{ padding: '6px 0', borderTop: '1px solid var(--c6-line)', alignItems: 'flex-start' }} data-testid={'f59-' + key + '-' + g.code}>
          <div style={{ width: 150 }}><Txt mono value={g.code} onCommit={(v: any) => edit((m: any) => ctl.update(m, g.id, { code: v.trim() }), t('ws.mat.edit'))} testid={'f59-' + key + '-code-' + g.code} /><Txt value={g.name} onCommit={(v: any) => edit((m: any) => ctl.update(m, g.id, { name: v }), t('ws.mat.edit'))} /></div>
          <div className="c6-row" style={{ flex: 1, gap: 4 }}>
            {mats.materials.map((x: any) => { const on = (g.members || []).includes(x.id); return <label key={x.id} className="c6-pill" style={{ cursor: 'pointer', background: on ? 'var(--ink)' : 'var(--card-2)', color: on ? 'var(--on-ink)' : 'var(--muted)', paddingRight: 8 }}><input type="checkbox" style={{ display: 'none' }} checked={on} onChange={(e: any) => edit((m: any) => M.setMember(m, key, g.id, x.id, e.target.checked), t('ws.mat.edit'))} data-testid={'f59-' + key + '-m-' + g.code + '-' + x.code} />{x.code}</label>; })}
          </div>
          <span className="c6-muted">{(g.members || []).length} {t('ws.mat.members')}</span>
          <Del title={t('ws.cost.remove')} onClick={() => edit((m: any) => ({ ok: true, model: ctl.remove(m, g.id) }), t('ws.mat.remove'))} testid={'f59-' + key + '-del-' + g.code} />
        </div>
      ))}
      {!mats[key].length ? <div className="c6-note">{ex}</div> : null}
    </Sec>
  );

  const renderPeriods = () => {
    const mid = mats.materials.some((x: any) => x.id === selMat) ? selMat : (mats.materials[0] ? mats.materials[0].id : '');
    const mat = mats.materials.find((x: any) => x.id === mid), ps = mid ? (mats.prices[mid] || []) : [];
    const dm = mats.materials.some((x: any) => x.id === dv.mat) ? dv.mat : mid;
    return (
      <div className="c6-cols eq">
        <Sec title={t('ws.mat.price_periods')} sub={t('ws.mat.price_periods_sub')} testid="f59-prices">
          {mat ? <>
            <div className="c6-row" style={{ marginBottom: 8 }}><Sel value={mid} options={mats.materials.map((x: any) => ({ v: x.id, label: x.code + ' ' + x.name }))} onChange={setSelMat} testid="f59-price-mat" width={240} /></div>
            <table className="c6-tbl"><thead><tr><th>{t('ws.cost.start')}</th><th className="n">{t('ws.mat.price')}</th><th aria-label={tr('ws.au.col_actions')} /></tr></thead><tbody>
              <tr><td className="c6-mono">{t('ws.cost.base')}</td><td className="n">{mat.price}</td><td /></tr>
              {ps.map((p: any, i?: any) => <tr key={i} data-testid={'f59-price-row-' + i}><td><DateCell value={p.date} onCommit={(d: any) => edit((m: any) => M.setPrices(m, mid, ps.map((x: any, j?: any) => (j === i ? { ...x, date: d } : x))), t('ws.mat.edit'))} /></td><td className="n"><Num value={p.price} dec={4} onCommit={(v: any) => edit((m: any) => M.setPrices(m, mid, ps.map((x: any, j?: any) => (j === i ? { ...x, price: v == null ? 0 : v } : x))), t('ws.mat.edit'))} /></td><td><Del title={t('ws.cost.remove')} onClick={() => edit((m: any) => M.setPrices(m, mid, ps.filter((_: any, j?: any) => j !== i)), t('ws.mat.edit'))} /></td></tr>)}
            </tbody></table>
            <div className="c6-row" style={{ marginTop: 8 }}>
              <input type="date" className="c6-in" style={{ width: 140, border: '1px solid var(--line-2)' }} value={pd} onChange={(e: any) => setPd(e.target.value)} data-testid="f59-price-new-date" />
              <input className="c6-in n" style={{ width: 90, border: '1px solid var(--line-2)' }} value={pp} onChange={(e: any) => setPp(e.target.value)} placeholder="121" data-testid="f59-price-new-value" />
              <Btn onClick={() => { if (pd && pp !== '' && isFinite(+pp)) { const r = edit((m: any) => M.setPrices(m, mid, [...ps, { date: pd, price: +pp }]), t('ws.mat.edit')); if (!r) { setPd(''); setPp(''); } } }} testid="f59-price-add">+ {t('ws.cost.add_period')}</Btn>
            </div>
            <div className="c6-note" style={{ marginTop: 6 }}>{t('ws.mat.price_note')}</div>
          </> : <div className="c6-note">{t('ws.mat.none')}</div>}
        </Sec>
        <Sec title={t('ws.mat.deliveries')} sub={t('ws.mat.deliveries_sub')} testid="f59-deliveries">
          <table className="c6-tbl"><thead><tr><th>{t('ws.mat.material')}</th><th>{t('ws.mat.date')}</th><th className="n">{t('ws.mat.qty')}</th><th>{t('ws.mat.ref')}</th><th aria-label={tr('ws.au.col_actions')} /></tr></thead><tbody>
            {mats.deliveries.map((d: any) => { const x = mats.materials.find((y: any) => y.id === d.mat); return (
              <tr key={d.id} data-testid={'f59-delivery-' + d.id}><td className="c6-mono">{x ? x.code : d.mat}</td><td><DateCell value={d.date} onCommit={(v: any) => edit((m: any) => M.updateDelivery(m, d.id, { date: v }), t('ws.mat.edit'))} /></td>
                <td className="n"><Num value={d.qty} dec={3} onCommit={(v: any) => edit((m: any) => M.updateDelivery(m, d.id, { qty: v }), t('ws.mat.edit'))} /></td><td><Txt mono value={d.ref} onCommit={(v: any) => edit((m: any) => M.updateDelivery(m, d.id, { ref: v }), t('ws.mat.edit'))} /></td>
                <td><Del title={t('ws.cost.remove')} onClick={() => edit((m: any) => M.removeDelivery(m, d.id), t('ws.mat.remove'))} /></td></tr>); })}
            {!mats.deliveries.length ? <tr><td colSpan={5} className="c6-note">{t('ws.mat.no_deliveries')}</td></tr> : null}
          </tbody></table>
          <div className="c6-row" style={{ marginTop: 8 }}>
            <Sel value={dm} options={mats.materials.map((x: any) => ({ v: x.id, label: x.code }))} onChange={(v: any) => setDv((d: any) => ({ ...d, mat: v }))} width={90} testid="f59-delivery-mat" />
            <input type="date" className="c6-in" style={{ width: 140, border: '1px solid var(--line-2)' }} value={dv.date} onChange={(e: any) => setDv((d: any) => ({ ...d, date: e.target.value }))} data-testid="f59-delivery-date" />
            <input className="c6-in n" style={{ width: 80, border: '1px solid var(--line-2)' }} value={dv.qty} onChange={(e: any) => setDv((d: any) => ({ ...d, qty: e.target.value }))} placeholder="10" data-testid="f59-delivery-qty" />
            <input className="c6-in" style={{ width: 70, border: '1px solid var(--line-2)' }} value={dv.ref} onChange={(e: any) => setDv((d: any) => ({ ...d, ref: e.target.value }))} placeholder="D1" data-testid="f59-delivery-ref" />
            <Btn onClick={() => { const r = edit((m: any) => M.addDelivery(m, { mat: dm, date: dv.date, qty: dv.qty, ref: dv.ref }), t('ws.mat.add_delivery')); if (!r) setDv({ mat: dm, date: '', qty: '', ref: '' }); }} disabled={!dm} testid="f59-delivery-add">+ {t('ws.mat.delivery')}</Btn>
          </div>
        </Sec>
      </div>
    );
  };

  const entryText = (e: any) => (e.mode === 'fixed' ? fq(e.qty) : e.mode === 'hour' ? fq(e.rate) + ' /h' : e.mode === 'volume' ? fq(e.rate) + ' /' + t('ws.mat.vol_unit') : '+' + fq(e.atStart) + ' / +' + fq(e.atFinish));
  const renderEntries = () => {
    const mat = mats.materials.find((x: any) => x.id === fMat), unit = mat ? mat.unit : (mats.sets.some((s: any) => s.id === fMat) ? t('ws.mat.kit') : '');
    const add = () => {
      const e = { mat: fMat, kind: f.kind, obj: fObj, mode: f.mode, timing: f.timing };
      if (f.mode === 'fixed') (e as any).qty = f.qty === '' ? 0 : +f.qty; if (f.mode === 'hour' || f.mode === 'volume') (e as any).rate = f.rate === '' ? 0 : +f.rate;
      if (f.mode === 'profile') { (e as any).atStart = f.atStart === '' ? 0 : +f.atStart; (e as any).atFinish = f.atFinish === '' ? 0 : +f.atFinish; }
      if (f.mode === 'volume' && f.volume !== '') (e as any).volume = +f.volume;
      const r = edit((m: any) => M.addEntry(m, e), t('ws.mat.add_entry')); if (!r) setF((x: any) => ({ ...x, qty: '', rate: '', atStart: '', atFinish: '', volume: '' }));
    };
    const inp = (k: any, ph?: any, w: any = 80, tid?: any) => <input className="c6-in n" style={{ width: w, border: '1px solid var(--line-2)' }} value={(f as any)[k]} onChange={(e: any) => setF((x: any) => ({ ...x, [k]: e.target.value }))} placeholder={ph} data-testid={tid} />;
    // worked results: per material and activity
    const work = mats.materials.map((x: any) => ({ x, per: Object.entries(events.filter((e: any) => e.mat === x.id && e.act).reduce((m: any, e?: any) => { m[e.act] = (m[e.act] || 0) + e.qty; return m; }, {})) })).filter((w: any) => w.per.length);
    return (
      <>
        <Sec title={t('ws.mat.entries')} sub={t('ws.mat.entries_sub')} testid="f59-entries">
          <div className="c6-row" style={{ marginBottom: 8 }}>
            <Sel value={fMat} options={matOpts} onChange={(v: any) => setF((x: any) => ({ ...x, mat: v }))} width={230} testid="f59-e-mat" />
            <Sel value={f.kind} options={M.KINDS.map((k: any) => ({ v: k, label: t('ws.cost.kind_' + k) }))} onChange={(v: any) => setF((x: any) => ({ ...x, kind: v, obj: '' }))} width={120} testid="f59-e-kind" />
            <Sel value={fObj} options={(objects as any)[f.kind]} onChange={(v: any) => setF((x: any) => ({ ...x, obj: v }))} width={260} testid="f59-e-obj" />
          </div>
          <div className="c6-row" style={{ marginBottom: 8 }}>
            <Seg testid="f59-e-mode" value={f.mode} onChange={(v: any) => setF((x: any) => ({ ...x, mode: v }))} options={M.MODES.map((x: any) => ({ v: x, label: t('ws.mat.mode_' + x) }))} />
            {f.mode === 'fixed' ? <>{inp('qty', unit, 90, 'f59-e-qty')}<Sel value={f.timing} options={M.TIMINGS.map((x: any) => ({ v: x, label: t('ws.mat.timing_' + x) }))} onChange={(v: any) => setF((x: any) => ({ ...x, timing: v }))} width={96} /></> : null}
            {f.mode === 'hour' ? <>{inp('rate', unit + ' /h', 90, 'f59-e-rate')}<span className="c6-note">{t('ws.mat.hour_hint')}</span></> : null}
            {f.mode === 'volume' ? <>{inp('rate', unit + ' / ' + t('ws.mat.vol_unit'), 90, 'f59-e-rate')}{inp('volume', t('ws.cost.volume'), 80, 'f59-e-volume')}</> : null}
            {f.mode === 'profile' ? <>{inp('atStart', '+ ' + t('ws.mat.at_start'), 100, 'f59-e-start')}{inp('atFinish', '+ ' + t('ws.mat.at_finish'), 100, 'f59-e-finish')}</> : null}
            <Btn kind="accent" onClick={add} disabled={!fMat} testid="f59-e-add">+ {t('ws.mat.entry')}</Btn>
          </div>
          <div className="c6-note" style={{ marginBottom: 6 }}>{t('ws.mat.entry_help')}</div>
          <Err text={msg} testid="f59-msg" />
          <div className="c6-scroll" style={{ maxHeight: 280 }}><table className="c6-tbl" data-testid="f59-entry-table"><thead><tr><th>{t('ws.mat.material')}</th><th>{t('ws.mat.on')}</th><th>{t('ws.mat.mode')}</th><th className="n">{t('ws.mat.parameters')}</th><th className="n">{t('ws.mat.result')}</th><th aria-label={tr('ws.au.col_actions')} /></tr></thead><tbody>
            {mats.entries.map((e: any) => {
              const m1 = mats.materials.find((x: any) => x.id === e.mat), st = mats.sets.find((x: any) => x.id === e.mat);
              const q = M.entryEvents(mats, ctx, e).reduce((s: any, v?: any) => s + v.qty, 0) / Math.max(1, st ? st.members.length : 1);
              return (
                <tr key={e.id} data-testid={'f59-entry-' + e.id}><td className="c6-mono">{m1 ? m1.code : st ? t('ws.mat.kit') + ' ' + st.code : e.mat}</td><td>{e.kind === 'assignment' ? e.obj.replace('|', ' × ') : e.obj}<span className="c6-muted"> · {t('ws.cost.kind_' + e.kind)}</span></td>
                  <td>{t('ws.mat.mode_' + e.mode)}{e.mode !== 'hour' && e.mode !== 'profile' && e.timing !== 'even' ? ' · ' + t('ws.mat.timing_' + e.timing) : ''}</td>
                  <td className="n">{e.mode === 'fixed' ? <Num value={e.qty} dec={4} width={86} onCommit={(v: any) => edit((m: any) => M.updateEntry(m, e.id, { qty: v == null ? 0 : v }), t('ws.mat.edit'))} testid={'f59-entry-qty-' + e.id} />
                    : e.mode === 'profile' ? <span className="c6-row" style={{ justifyContent: 'flex-end', gap: 2 }}><Num value={e.atStart} dec={4} width={70} onCommit={(v: any) => edit((m: any) => M.updateEntry(m, e.id, { atStart: v == null ? 0 : v }), t('ws.mat.edit'))} /><Num value={e.atFinish} dec={4} width={70} onCommit={(v: any) => edit((m: any) => M.updateEntry(m, e.id, { atFinish: v == null ? 0 : v }), t('ws.mat.edit'))} /></span>
                      : <Num value={e.rate} dec={4} width={86} onCommit={(v: any) => edit((m: any) => M.updateEntry(m, e.id, { rate: v == null ? 0 : v }), t('ws.mat.edit'))} testid={'f59-entry-rate-' + e.id} />}</td>
                  <td className={'n' + (q < 0 ? ' c6-bad' : '')} data-testid={'f59-entry-result-' + e.id}><b>{fq(q)}</b> <span className="c6-muted">{m1 ? m1.unit : ''}</span></td>
                  <td><Del title={t('ws.cost.remove')} onClick={() => edit((m: any) => M.removeEntry(m, e.id), t('ws.mat.remove'))} testid={'f59-entry-del-' + e.id} /></td></tr>
              );
            })}
            {!mats.entries.length ? <tr><td colSpan={6} className="c6-note">{t('ws.mat.no_entries')}</td></tr> : null}
          </tbody></table></div>
        </Sec>
        <Sec title={t('ws.mat.worked')} sub={t('ws.mat.worked_sub')} testid="f59-worked">
          {work.length ? <table className="c6-tbl"><tbody>{work.map((w: any) => (
            <React.Fragment key={w.x.id}><tr className="grp"><td colSpan={2}>{w.x.code} {w.x.name}</td><td className="n"><b data-testid={'f59-worked-total-' + w.x.code}>{fq(w.per.reduce((s: any, p?: any) => s + p[1], 0))} {w.x.unit}</b></td></tr>
              {w.per.map(([a, q]: any) => <tr key={a} className="sub" data-testid={'f59-worked-' + w.x.code + '-' + a}><td>{a}</td><td className="c6-muted">{(ctx.byId.get(a) || {}).name}</td><td className={'n' + (q < 0 ? ' c6-bad' : '')}>{fq(q)}</td></tr>)}</React.Fragment>
          ))}</tbody></table> : <div className="c6-note">{t('ws.mat.no_entries')}</div>}
        </Sec>
      </>
    );
  };

  const renderActivities = () => {
    const list = M.materialsOnActivities(mats, ctx);
    const matBy = Object.fromEntries(mats.materials.map((x: any) => [x.id, x]));
    return (
      <Sec title={t('ws.mat.on_activities')} sub={t('ws.mat.on_activities_sub')} testid="f59-onacts"
        right={<><Seg testid="f59-expand" value={expand ? 'on' : 'off'} onChange={(v: any) => toggleExpand(v === 'on')} options={[{ v: 'on', label: t('ws.mat.expand') }, { v: 'off', label: t('ws.mat.hide') }]} /><span className="c6-note c6-mono">Ctrl+M</span></>}>
        <table className="c6-tbl" data-testid="f59-act-table"><thead><tr><th>{t('ws.cost.activity')}</th><th>{t('ws.mat.dates')}</th><th className="n">{t('ws.mat.qty')}</th></tr></thead><tbody>
          {list.map((r: any) => {
            const a = ctx.byId.get(r.act), days = actDays(ctx, a);
            return (
              <React.Fragment key={r.act}>
                <tr className="grp" data-testid={'f59-act-' + r.act}><td>{r.act} {a ? a.name : ''}</td><td className="c6-mono">{days.length ? fmtDate(dayToIso(S.startIso, days[0])) + ' – ' + fmtDate(dayToIso(S.startIso, days[days.length - 1])) : '–'}</td><td className="n">{r.mats.length} {t('ws.mat.materials_n')}</td></tr>
                {expand ? r.mats.map((x: any) => <tr key={x.mat} className="c6-mat-row" data-testid={'f59-actmat-' + r.act + '-' + (matBy[x.mat] || { code: x.mat }).code}><td>{(matBy[x.mat] || { code: x.mat }).code} {(matBy[x.mat] || {}).name}</td><td /><td className={'n' + (x.qty < 0 ? ' c6-bad' : '')}>{fq(x.qty)} {(matBy[x.mat] || {}).unit}</td></tr>) : null}
              </React.Fragment>
            );
          })}
          {!list.length ? <tr><td colSpan={3} className="c6-note">{t('ws.mat.no_entries')}</td></tr> : null}
        </tbody></table>
        <div className="c6-note" style={{ marginTop: 6 }}>{t('ws.mat.expand_note')}</div>
      </Sec>
    );
  };

  const renderTotals = () => {
    const rt = M.resourceTotals(ctx).filter((r: any) => r.hours > 0), mt = M.materialTotals(mats, ctx);
    const a = api.app, plan = a.leveled && a.state && a.state.display && a.state.display !== 'cpm' ? a.leveled : a.baseline;
    const def = Object.fromEntries(M.resourceDeficits(project, plan && plan.usage).map((r: any) => [r.id, r]));
    return (
      <Sec title={t('ws.mat.totals')} sub={t('ws.mat.totals_sub')} testid="f59-totals">
        <div className="c6-cols eq">
          <table className="c6-tbl" data-testid="f59-res-totals"><thead><tr><th>{t('ws.mat.res')}</th><th>{t('ws.mat.name')}</th><th className="n">{t('ws.mat.work')}</th><th className="n">{t('ws.mat.res_deficit')}</th></tr></thead><tbody>
            {rt.map((r: any) => <tr key={r.id} data-testid={'f59-rt-' + r.id}><td className="c6-mono"><b>{r.id}</b></td><td>{r.name}</td><td className="n">{fq(r.hours)} h</td><td className={'n' + (def[r.id] && def[r.id].deficit > 0 ? ' c6-bad' : '')} data-testid={'f59-rdef-' + r.id}>{def[r.id] ? fq(def[r.id].deficit) : '0'}</td></tr>)}</tbody></table>
          <table className="c6-tbl" data-testid="f59-mat-totals"><thead><tr><th>{t('ws.mat.code')}</th><th>{t('ws.mat.name')}</th><th className="n">{t('ws.mat.used')}</th><th className="n">{t('ws.mat.cost_plan')}</th></tr></thead><tbody>
            {mt.map((r: any) => <tr key={r.id} data-testid={'f59-mt-' + r.code}><td className="c6-mono"><b>{r.code}</b></td><td>{r.name}</td><td className="n">{fq(r.consumption)} {r.unit}</td><td className="n">{r.cost ? money(r.cost) : '–'}</td></tr>)}
            {!mt.length ? <tr><td colSpan={4} className="c6-note">{t('ws.mat.none')}</td></tr> : null}</tbody></table>
        </div>
        <div className="c6-note" style={{ marginTop: 8 }}>{t('ws.mat.totals_note')} {t('ws.mat.res_deficit_note')}</div>
      </Sec>
    );
  };

  const tabs = [{ v: 'materials', label: t('ws.mat.tab_materials') }, { v: 'centres', label: t('ws.mat.tab_centres') }, { v: 'sets', label: t('ws.mat.tab_sets') }, { v: 'periods', label: t('ws.mat.tab_periods') },
    { v: 'entries', label: t('ws.mat.tab_entries') }, { v: 'activities', label: t('ws.mat.tab_activities') }, { v: 'totals', label: t('ws.mat.tab_totals') }];
  return (
    <div className="c6" data-testid="f59" tabIndex={-1} onKeyDown={(e: any) => { if ((e.ctrlKey || e.metaKey) && (e.key === 'm' || e.key === 'M')) { e.preventDefault(); e.stopPropagation(); (toggleExpand as any)(); setTab('activities'); } }}>
      <div className="c6-head"><span className="c6-title">{t('ws.mat.title')}</span><span className="c6-grow" /><Chip kind="good" testid="f59-counts">{counts}</Chip>
        {rows.some((r: any) => r.deficit > 0) ? <Chip kind="bad" testid="f59-deficit-chip">{t('ws.mat.deficit_chip', { n: rows.filter((r: any) => r.deficit > 0).length })}</Chip> : null}
        <Btn onClick={() => api.open('F14')} testid="f59-open-f14" title="Ctrl+F8">{t('ws.mat.open_peak')}</Btn>
        <Btn onClick={() => api.open('F68')} testid="f59-open-f68">{t('ws.mat.open_balance')}</Btn></div>
      <Tabs tabs={tabs} value={tab} onChange={setTab} prefix="f59-tab" />
      <div className="c6-body">
        {tab === 'materials' ? renderMaterials() : tab === 'centres' ? renderGroups('centres', M.centres, t('ws.mat.centres'), t('ws.mat.centres_sub'), t('ws.mat.no_centres')) : tab === 'sets' ? renderGroups('sets', M.sets, t('ws.mat.sets'), t('ws.mat.sets_sub'), t('ws.mat.no_sets'))
          : tab === 'periods' ? renderPeriods() : tab === 'entries' ? renderEntries() : tab === 'activities' ? renderActivities() : renderTotals()}
      </div>
    </div>
  );
}
