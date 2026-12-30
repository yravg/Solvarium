// F15 Links table & link properties: one row per link (type, lag, unit, lag type, lag calendar, strict, use in scheduling, kind, driving from
// the CPM on screen, double flag, successor start), the link properties with the second relationship and the P1 / P2 diagram, add with cycle
// refusal (the path is named), the reference-activity rule, restore of broken dependencies, resource dependencies and work interruptions.
import React, { useMemo, useState } from 'react';
import { tr } from '../../i18n/index.js';
import * as LK from '../logic/links.ts';
import '../logic/logicStrings.ts';
import { setSoft } from '../logic/logicReview.js';
import * as X from '../logic/linkExtras.ts';
import F15Pair from './F15Pair.tsx';
import { solve, fmtWhen } from '../logic/c02common.ts';
import { tableToCsv } from '../logic/tableExport.ts';
import { Root, Strip, Panel, Seg, Btn, Note, Tag, Field, Table, Check, inp, lbl, mono } from './c02ui.tsx';
import type { WinApi, WinWindowProps } from './winApi.ts';

const f2 = (x: any) => (x == null || !Number.isFinite(+x) ? '—' : String(+(+x).toFixed(3)));
const UNIT_SHORT = { Hour: 'h', Day: 'd', '% of volume': '%', 'Unit of volume': 'u' };
const UNIT_KEY = { Hour: 'h', Day: 'd', '% of volume': 'pct', 'Unit of volume': 'u' };

export default function F15Window({ api, props }: WinWindowProps) {
  const T = (k: any, v?: any) => api.t('ws.links.' + k, v);
  const T2 = (k: any, v?: any) => api.t('ws.e2.' + k, v);
  const app = api.app, E = api.engine(), project = api.project();
  const startUTC = app.startUTC ? app.startUTC() : Date.UTC(2024, 6, 15);
  const spiderOn = !!(app.spiderOn && app.spiderOn());
  const display = (((app.state || {}).an || {}).parity || {}).display || 'h:mm';
  const [tab, setTab] = useState('links');
  const [filter, setFilter] = useState((props && props.filter) || 'all');
  const [q, setQ] = useState('');
  const [sel, setSel] = useState((props && props.key) || null);
  const [draft, setDraft] = useState<any>(null); // { key, ...patch }
  const [msg, setMsg] = useState<any>(null);
  const [pair, setPair] = useState((props && props.pair) || null); // the Links window for a pair that is already linked
  const prefs = api.prefs('F15');
  const [hidden, setHidden] = useState(() => prefs.get('hiddenCols', ['notes', 'index', 'primary', 'resdep', 'switch', 'ident', 'lt2', 'lag2', 'unit2', 'cal2']));
  const [colMenu, setColMenu] = useState(false);
  const [nl, setNl] = useState({ pred: '', succ: '', type: 'FS', lagVal: '0', lagUnit: 'Day' });
  const solved = useMemo(() => { try { return project ? solve(project, ({ E: (E as any), spider: spiderOn, startUTC } as any)) : null; } catch { return null; } }, [project, spiderOn, startUTC]);
  const links = useMemo(() => (project ? LK.linkList(project) : []), [project]);
  const driving = useMemo(() => (project && solved ? LK.drivingKeys(project, solved, E) : new Set()), [project, solved]);
  const runLinks = (() => { try { const run = app.spiderRunOf && app.spiderRunOf(app.leveled); return run && run.links ? run.links : []; } catch { return []; } })();
  if (!project) return <Root testid="f15"><div style={{ padding: 16 }}>{T('no_project')}</div></Root>;
  const names = new Map(project.activities.map((a: any) => [a.id, a.name]));
  const kind = solved ? solved.kind : 'day';
  const progress = project.activities.some((a: any) => a.status && a.status !== 'NotStart');
  const extra = X.extraCells(project, links, { driving, resDeps: runLinks });
  const rows = links.map((l: any, i?: any) => ({ ...l, n: i + 1, id: l.key, extra: (extra as any)[l.key], driving: driving.has(l.key), start: solved && solved.rows.get(l.succ) ? solved.rows.get(l.succ).s : null, broken: progress ? LK.brokenState(project, l) : 'intact' }));
  const shown = rows.filter((r: any) => (filter === 'all' || (filter === 'driving' && r.driving) || (filter === 'off' && !r.use) || (filter === 'double' && r.double) || (filter === 'volume' && r.lagType === 'Volume'))
    && (!q || (r.pred + ' ' + r.succ + ' ' + (names.get(r.pred) || '') + ' ' + (names.get(r.succ) || '')).toLowerCase().includes(q.toLowerCase())));
  const cur = rows.find((r: any) => r.key === sel) || null;
  const d0 = cur && draft && draft.key === cur.key ? { ...cur, ...draft } : cur;
  const d = d0 ? { ...d0, lagType: /volume/i.test(d0.lagUnit || '') ? 'Volume' : 'Time' } : null;
  const commit = (r: any, label?: any) => {
    if (r.error) { setMsg({ kind: 'bad', text: r.error }); return false; }
    const c = api.commit(r.project, label);
    if (!c || !c.ok) { setMsg({ kind: 'bad', text: (c && c.error) || T('commit_failed') }); return false; }
    setMsg({ kind: 'ok', text: T('applied', { label }) }); return true;
  };
  const edit = (patch: any) => setDraft({ ...(draft && draft.key === cur.key ? draft : { key: cur.key }), ...patch });
  const applyDraft = () => {
    if (!draft || !cur) return;
    const patch = { ...draft }; delete patch.key;
    if (patch.lagVal != null) patch.lagVal = Number(String(patch.lagVal).replace(',', '.')) || 0;
    if (patch.double) patch.double = { ...patch.double, lagVal: Number(String(patch.double.lagVal).replace(',', '.')) || 0 };
    const r = LK.updateLink(project, cur.key, patch);
    if (commit(r, T('label_edit', { link: cur.pred + ' → ' + cur.succ }))) { setDraft(null); if (patch.type) setSel(LK.keyOf(cur.pred, cur.succ, patch.type)); }
  };
  const cols = [
    { k: 'n', label: '#', w: '26px', mono: true, align: 'right' },
    { k: 'pred', label: T('pred'), w: 'minmax(90px,1fr)', render: (r: any) => <span><b style={mono}>{r.pred}</b> <span style={{ color: 'var(--muted)', fontSize: 11 }}>{names.get(r.pred) as any}</span></span> },
    { k: 'succ', label: T('succ'), w: 'minmax(90px,1fr)', render: (r: any) => <span><b style={mono}>{r.succ}</b> <span style={{ color: 'var(--muted)', fontSize: 11 }}>{names.get(r.succ) as any}</span></span> },
    { k: 'type', label: T('type'), w: '34px', mono: true, render: (r: any) => <b>{r.type}</b> },
    { k: 'lag', label: T('lag'), w: '44px', align: 'right', mono: true, render: (r: any) => (r.lagVal > 0 ? '+' : '') + f2(r.lagVal) },
    { k: 'unit', label: T('unit'), w: '34px', mono: true, render: (r: any) => (UNIT_SHORT as any)[r.lagUnit] || r.lagUnit },
    { k: 'lt', label: T('lag_type'), w: '58px', render: (r: any) => (r.lagType === 'Volume' ? <Tag kind="warn">{/%/.test(r.lagUnit) ? '% vol' : T('volume')}</Tag> : T('time')) },
    { k: 'h', label: T('hours'), w: '48px', align: 'right', mono: true, render: (r: any) => f2(r.hours) },
    { k: 'cal', label: T('lag_cal'), w: '54px', mono: true, render: (r: any) => r.lagCal || '—' },
    { k: 'strict', label: T('strict'), w: '40px', align: 'center', render: (r: any) => (r.strict ? '✓' : '') },
    { k: 'use', label: T('use'), w: '34px', align: 'center', render: (r: any) => (r.use ? '✓' : <span style={{ color: 'var(--bad-ink)' }}>✕</span>) },
    { k: 'kind', label: T('kind'), w: '84px', render: (r: any) => T('k_' + String(r.kind).toLowerCase()) },
    { k: 'drv', label: T('driving'), w: '50px', render: (r: any) => (r.use ? (r.driving ? <Tag kind="ok">{T('yes')}</Tag> : <Tag>{T('no')}</Tag>) : '—') },
    { k: 'dbl', label: '2nd', w: '30px', render: (r: any) => (r.double ? <Tag kind="warn">2nd</Tag> : '–') },
    { k: 'start', label: T('succ_start'), w: kind === 'spider' ? '104px' : '78px', mono: true, render: (r: any) => (r.use ? fmtWhen(r.start, kind, display) : <i style={{ color: 'var(--muted)' }}>{T('skipped')}</i>) },
    { k: 'notes', label: T2('c_notes'), w: '90px', render: (r: any) => r.notes || '' },
    { k: 'index', label: T2('c_index'), w: '40px', align: 'right', mono: true, render: (r: any) => (r.extra || {}).index },
    { k: 'primary', label: T2('c_primary'), w: '52px', align: 'center', render: (r: any) => ((r.extra || {}).primary ? '✓' : '') },
    { k: 'resdep', label: T2('c_resdep'), w: '70px', align: 'center', render: (r: any) => ((r.extra || {}).resDep ? '✓' : '') },
    { k: 'switch', label: T2('c_switch'), w: '100px', render: (r: any) => (r.extra || {}).switchState },
    { k: 'ident', label: T2('c_ident'), w: '56px', align: 'right', mono: true, render: (r: any) => (r.extra || {}).ident },
    { k: 'lt2', label: T2('c_lagtype2'), w: '60px', render: (r: any) => (r.double ? (/volume/i.test(r.double.lagUnit) ? T('volume') : T('time')) : '') },
    { k: 'lag2', label: T2('c_lag2'), w: '50px', align: 'right', mono: true, render: (r: any) => (r.double ? f2(r.double.lagVal) : '') },
    { k: 'unit2', label: T2('c_unit2'), w: '44px', mono: true, render: (r: any) => (r.double ? (UNIT_SHORT as any)[r.double.lagUnit] || r.double.lagUnit : '') },
    { k: 'cal2', label: T2('c_cal2'), w: '60px', mono: true, render: (r: any) => (r.double ? r.double.cal || r.lagCal || '' : '') },
    ...(progress ? [{ k: 'broken', label: T('state'), w: '78px', render: (r: any) => (r.broken === 'broken' ? <Tag kind="bad">{T('broken')}</Tag> : r.broken === 'was_broken' ? <Tag kind="warn">{T('was_broken')}</Tag> : <span style={{ color: 'var(--muted)', fontSize: 11 }}>{T('intact')}</span>) }] : []),
  ];
  const colsShown = cols.filter((c: any) => !(hidden as any).includes(c.k));
  const toggleCol = (k: any) => { const n = (hidden as any).includes(k) ? (hidden as any).filter((x: any) => x !== k) : [...(hidden as any), k]; setHidden(n); prefs.set('hiddenCols', n); };
  const exportCsv = () => {
    const t = LK.linkTable(shown, colsShown.map((c: any) => c.k), (k: any) => (cols.find((c: any) => c.k === k) || {}).label || k);
    const text = tableToCsv(t);
    try { if (app.downloadText) app.downloadText('links.csv', text, 'text/csv;charset=utf-8'); else { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' })); a.download = 'links.csv'; a.click(); } } catch { /* no download here */ }
    setMsg({ kind: 'ok', text: T('csv_done', { n: shown.length }) });
  };
  const counts = { all: rows.length, driving: rows.filter((r: any) => r.driving).length, off: rows.filter((r: any) => !r.use).length, double: rows.filter((r: any) => r.double).length, volume: rows.filter((r: any) => r.lagType === 'Volume').length };
  const calCodes = Object.keys(project.calendars || {});
  const unitsFor = (lt: any) => (lt === 'Volume' ? ['% of volume', 'Unit of volume'] : ['Hour', 'Day']);
  const props_ = d ? (
    <Panel testid="f15-props" title={T('props') + ' · ' + d.pred + ' → ' + d.succ} sub={d.use ? (d.driving ? T('driving_now') : T('not_driving')) : T('skipped_note')}
      right={<><Btn testid="f15-props-more" onClick={() => api.open('F104', { kind: 'link', ids: [cur.key] })}>{api.t('ws.pr.g_props')}</Btn> <Btn kind="primary" testid="f15-apply" disabled={!draft || draft.key !== cur.key} onClick={applyDraft}>{T('apply')}</Btn></>}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'end', flexWrap: 'wrap' }}>
        <Field label={T('type')}><Seg testid="f15-type" value={d.type} onChange={(t: any) => edit({ type: t })} options={['FS', 'SS', 'FF', 'SF'].map((t: any) => ({ k: t, label: t }))} /></Field>
        <Field label={T('kind')}>
          <select style={inp} data-testid="f15-kind" value={d.kind} onChange={(e: any) => edit({ kind: e.target.value })}>{LK.KINDS.map((k: any) => <option key={k} value={k}>{T('k_' + k.toLowerCase())}</option>)}</select>
        </Field>
        <Check testid="f15-strict" checked={d.strict} onChange={(v: any) => edit({ strict: v })}>{T('strict_l')}</Check>
        <Check testid="f15-use" checked={d.use} onChange={(v: any) => edit({ use: v })}>{T('use_l')}</Check>
        <Check testid="f15-soft" checked={!!((project.activities.find((a: any) => a.id === cur.succ) || {}).preds || []).find((p: any) => p.id === cur.pred && (p.type || 'FS') === cur.type && p.soft)} disabled={api.role() === 'viewer'} onChange={(v: any) => { const r = setSoft(project, [{ pred: cur.pred, succ: cur.succ, type: cur.type }], v); if (r.changed) commit(r, api.t(v ? 'ws.lr.make_soft' : 'ws.lr.make_hard')); }}>{api.t('ws.lr.soft')}</Check>
        <Field label={T2('notes_l')}><input style={{ ...inp, width: 200 }} data-testid="f15-notes" value={d.notes || ''} onChange={(e: any) => edit({ notes: e.target.value })} /></Field>
      </div>
      <div style={{ border: '1px solid var(--line)', borderRadius: 8, padding: 8, marginTop: 8 }}>
        <div style={{ ...lbl, marginBottom: 6 }}>{T('first_rel', { ref: d.type === 'FF' || d.type === 'SF' ? T('ref_succ') : T('ref_pred') })}</div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'end', flexWrap: 'wrap' }}>
          <Field label={T('lag_type')}><span title={T('vol_tip')}><Seg testid="f15-lagtype" value={d.lagType} onChange={(lt: any) => edit({ lagUnit: lt === 'Volume' ? '% of volume' : 'Day' })} options={[{ k: 'Time', label: T('time') }, { k: 'Volume', label: T('volume') }]} /></span></Field>
          <Field label={T('lag')}><input style={{ ...inp, width: 80, textAlign: 'right' }} data-testid="f15-lag" value={d.lagVal} onChange={(e: any) => edit({ lagVal: e.target.value })} /></Field>
          <Field label={T('unit')}><select style={inp} data-testid="f15-unit" value={d.lagUnit} onChange={(e: any) => edit({ lagUnit: e.target.value })}>{unitsFor(d.lagType).map((u: any) => <option key={u} value={u}>{T('u_' + (UNIT_KEY as any)[u])}</option>)}</select></Field>
          <Field label={T('lag_cal')}><select style={inp} data-testid="f15-cal" value={d.lagCal || ''} onChange={(e: any) => edit({ lagCal: e.target.value })}>{calCodes.map((c: any) => <option key={c} value={c}>{c}</option>)}</select></Field>
          <span data-testid="f15-hours" style={{ ...mono, fontSize: 12 }}>= {f2(cur.hours)} h · {cur.lag} {T('wd')}</span>
        </div>
      </div>
      <div style={{ border: '1px solid ' + (d.double ? 'var(--accent)' : 'var(--line)'), borderRadius: 8, padding: 8, marginTop: 8 }}>
        <Check testid="f15-double" checked={!!d.double} onChange={(v: any) => edit({ double: v ? (cur.double || { lagType: 'Time', lagVal: 0, lagUnit: 'Hour', cal: d.lagCal }) : null })}><b>{T('second_rel')}</b> <span style={{ color: 'var(--muted)', fontSize: 11 }}>{T('second_ref')}</span></Check>
        {d.double ? (
          <div style={{ display: 'flex', gap: 8, alignItems: 'end', flexWrap: 'wrap', marginTop: 6 }}>
            <Field label="f_LagType2"><Seg testid="f15-lagtype2" value={/volume/i.test(d.double.lagUnit) ? 'Volume' : 'Time'} onChange={(lt: any) => edit({ double: { ...d.double, lagUnit: lt === 'Volume' ? '% of volume' : 'Hour' } })} options={[{ k: 'Time', label: T('time') }, { k: 'Volume', label: T('volume') }]} /></Field>
            <Field label="f_Lag2"><input style={{ ...inp, width: 80, textAlign: 'right' }} data-testid="f15-lag2" value={d.double.lagVal} onChange={(e: any) => edit({ double: { ...d.double, lagVal: e.target.value } })} /></Field>
            <Field label="f_LagUnit2"><select style={inp} data-testid="f15-unit2" value={d.double.lagUnit} onChange={(e: any) => edit({ double: { ...d.double, lagUnit: e.target.value } })}>{unitsFor(/volume/i.test(d.double.lagUnit) ? 'Volume' : 'Time').map((u: any) => <option key={u} value={u}>{T('u_' + (UNIT_KEY as any)[u])}</option>)}</select></Field>
            <Field label="f_Calen2"><select style={inp} data-testid="f15-cal2" value={d.double.cal || d.lagCal || ''} onChange={(e: any) => edit({ double: { ...d.double, cal: e.target.value } })}>{calCodes.map((c: any) => <option key={c} value={c}>{c}</option>)}</select></Field>
            {cur.hours2 != null ? <span style={{ ...mono, fontSize: 12 }}>= {f2(cur.hours2)} h</span> : null}
          </div>
        ) : null}
      </div>
      <PointDiagram cur={cur} project={project} solved={solved} T={T} E={E} startUTC={startUTC} />
    </Panel>
  ) : <Panel testid="f15-props" title={T('props')}><span style={{ color: 'var(--muted)', fontSize: 12 }}>{T('pick_row')}</span></Panel>;

  const addPanel = (
    <Panel testid="f15-add" title={T('add_link')} sub={T('add_sub')}>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
        <Field label={T('pred')}><select style={inp} data-testid="f15-new-pred" value={nl.pred} onChange={(e: any) => setNl({ ...nl, pred: e.target.value })}><option value="">—</option>{project.activities.map((a: any) => <option key={a.id} value={a.id}>{a.id} · {a.name}</option>)}</select></Field>
        <Field label={T('succ')}><select style={inp} data-testid="f15-new-succ" value={nl.succ} onChange={(e: any) => setNl({ ...nl, succ: e.target.value })}><option value="">—</option>{project.activities.map((a: any) => <option key={a.id} value={a.id}>{a.id} · {a.name}</option>)}</select></Field>
      </div>
      <div style={{ display: 'flex', gap: 6, alignItems: 'end', marginTop: 6, flexWrap: 'wrap' }}>
        <Seg testid="f15-new-type" value={nl.type} onChange={(t: any) => setNl({ ...nl, type: t })} options={['FS', 'SS', 'FF', 'SF'].map((t: any) => ({ k: t, label: t }))} />
        <input style={{ ...inp, width: 56, textAlign: 'right' }} aria-label={tr('ws.au.lag_value')} data-testid="f15-new-lag" value={nl.lagVal} onChange={(e: any) => setNl({ ...nl, lagVal: e.target.value })} />
        <select style={inp} aria-label={tr('ws.au.lag_unit')} value={nl.lagUnit} onChange={(e: any) => setNl({ ...nl, lagUnit: e.target.value })}>{['Day', 'Hour', '% of volume', 'Unit of volume'].map((u: any) => <option key={u} value={u}>{T('u_' + (UNIT_KEY as any)[u])}</option>)}</select>
        <Btn kind="primary" testid="f15-new-add" disabled={!nl.pred || !nl.succ} onClick={() => {
          if (X.linksWindowFor(project, nl.pred, nl.succ)) { setPair({ pred: nl.pred, succ: nl.succ }); return; } // 2nd link of a pair: the Links window
          const r = LK.addLink(project, ({ pred: nl.pred, succ: nl.succ, type: nl.type, lagVal: Number(nl.lagVal) || 0, lagUnit: nl.lagUnit, run: api.app && api.app.spiderRunOf ? api.app.spiderRunOf(api.app.leveled) : null } as any));
          if ((r as any).error) { setMsg({ kind: 'bad', text: (r as any).error }); return; }
          if (commit(r, T('label_add', { link: nl.pred + ' → ' + nl.succ + ' ' + nl.type }))) setSel(LK.keyOf(nl.pred, nl.succ, nl.type));
        }}>{T('add')}</Btn>
      </div>
    </Panel>
  );
  const restoreOpt = ((api.ext('F15') || {}).restore) || 'all';
  const restorePanel = (
    <Panel testid="f15-restore" title={T('restore')} sub={T('restore_sub')}>
      <Seg testid="f15-restore-opt" value={restoreOpt} onChange={(k: any) => api.setExt('F15', { ...(api.ext('F15') || {}), restore: k }, T('label_restore'))}
        options={[{ k: 'all', label: T('r_all') }, { k: 'except_active', label: T('r_except') }, { k: 'active_only', label: T('r_active') }, { k: 'none', label: T('r_none') }]} />
      <RestorePreview project={project} E={E} opt={restoreOpt} startUTC={startUTC} T={T} rows={rows} />
    </Panel>
  );
  const resLinks = (project.spiderSource && project.spiderSource.links || []).filter((l: any) => String(l.f_ResourLink) === 'Yes');
  return (
    <Root testid="f15">
      <Strip title={T('title')} sub={<>{project.spiderSource ? <Tag kind="ink">{T('src_spider')}</Tag> : <Tag>{T('src_grid')}</Tag>} <span style={{ fontSize: 11.5 }}>{kind === 'spider' ? T('driving_spider') : T('driving_grid')}</span></>}>
        <Seg testid="f15-tab" value={tab} onChange={setTab} options={[{ k: 'links', label: T('t_links') }, { k: 'intr', label: T('t_intr') }]} />
      </Strip>
      {tab === 'links' ? (
        <div className="c02-split" style={{ flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 330px', gap: 10, padding: 10, overflow: 'auto' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
            <Panel testid="f15-table" title={T('t_links') + ' · ' + rows.length} bodyStyle={{ padding: 0 }}
              right={<span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <Seg testid="f15-filter" value={filter} onChange={setFilter} options={[{ k: 'all', label: T('f_all', { n: counts.all }) }, { k: 'driving', label: T('f_driving', { n: counts.driving }) }, { k: 'off', label: T('f_off', { n: counts.off }) }, { k: 'double', label: T('f_double', { n: counts.double }) }, { k: 'volume', label: T('f_volume', { n: counts.volume }) }]} />
                <span style={{ position: 'relative' }}>
                  <Btn testid="f15-cols-open" onClick={() => setColMenu(!colMenu)}>{T('columns')} {'\u25BE'}</Btn>
                  {colMenu ? <div data-testid="f15-cols-menu" style={{ position: 'absolute', right: 0, top: 30, zIndex: 20, background: 'var(--panel)', border: '1px solid var(--line-2)', borderRadius: 10, padding: 8, minWidth: 170, boxShadow: 'var(--shadow-pop)' }} onMouseLeave={() => setColMenu(false)}>
                    {cols.map((c: any) => <label key={c.k} style={{ display: 'flex', gap: 6, fontSize: 12, padding: '2px 0' }}><input type="checkbox" checked={!(hidden as any).includes(c.k)} disabled={c.k === 'pred' || c.k === 'succ'} onChange={() => toggleCol(c.k)} data-testid={'f15-col-' + c.k} />{c.label}</label>)}
                  </div> : null}
                </span>
                <Btn testid="f15-csv" onClick={exportCsv}>CSV</Btn>
                <input style={{ ...inp, width: 130 }} placeholder={T('search')} value={q} onChange={(e: any) => setQ(e.target.value)} data-testid="f15-search" />
              </span>}>
              <Table cols={colsShown} rows={shown} selected={cur ? [cur.key] : []} onSelect={(k: any) => { setSel(k); setDraft(null); }} rowTestid={(r: any) => 'f15-row-' + r.pred + '-' + r.succ + '-' + r.type} maxHeight={330}
                rowStyle={(r: any) => (r.use ? {} : { opacity: .62, fontStyle: 'italic', borderBottom: '1px dashed var(--line-2)' })} gap={7} />
            </Panel>
            {pair ? <F15Pair api={api} project={project} pair={pair} names={names as any} onClose={() => setPair(null)} onSelect={(k: any) => { setSel(k); setDraft(null); }} onCommit={commit} /> : null}
            {props_}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
            {addPanel}
            <Panel testid="f15-rule" title={T('ref_rule')} sub={T('ref_rule_sub')}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, fontSize: 11.5 }}>
                {[['SS', 'pred', T('rr_ss')], ['SF', 'succ', T('rr_sf')], ['FS', 'pred', T('rr_fs')], ['FF', 'succ', T('rr_ff')]].map(([t, ref, txt]: any) => (
                  <div key={t} style={{ border: '1px solid var(--line)', borderRadius: 6, padding: 6 }}><b>{t}</b> <Tag kind={ref === 'pred' ? 'ink' : undefined}>{ref === 'pred' ? T('ref_pred') : T('ref_succ')}</Tag><div style={{ color: 'var(--muted)', marginTop: 3 }}>{txt}</div></div>
                ))}
              </div>
              <div style={{ fontSize: 10.5, color: 'var(--muted)', marginTop: 5 }}>{T('rr_note')}</div>
            </Panel>
            {restorePanel}
            <Panel testid="f15-reslinks" title={T('res_links')} sub={T('res_links_sub')}>
              {[...resLinks.map((l: any) => ({ id: 'f' + l.PredCode + l.SuccCode, pred: String(l.PredCode), succ: String(l.SuccCode), res: '', src: T('from_file') })), ...runLinks.map((l: any, i?: any) => ({ id: 'r' + i, pred: l.pred, succ: l.succ, res: l.resource || '', src: T('from_run') }))].slice(0, 12).map((l: any) => (
                <div key={l.id} style={{ display: 'flex', gap: 8, fontSize: 12, ...mono }}><b>{l.pred} → {l.succ}</b><span>{l.res}</span><span style={{ flex: 1 }} /><span style={{ color: 'var(--muted)' }}>{l.src}</span></div>
              ))}
              {!resLinks.length && !runLinks.length ? <span style={{ fontSize: 12, color: 'var(--muted)' }}>{T('no_res_links')}</span> : null}
            </Panel>
          </div>
        </div>
      ) : (
        <div style={{ flex: 1, minHeight: 0, padding: 10, overflow: 'auto' }}>
          <Panel testid="f15-intr" title={T('t_intr')} sub={T('intr_sub')} right={<Btn testid="f15-open-f69" onClick={() => api.open('F69')}>{T('open_f69')} →</Btn>}>
            <Table cols={[{ k: 'id', label: 'ID', w: '60px', mono: true }, { k: 'name', label: T('activity'), w: '1fr' }, { k: 'start', label: T('i_start'), w: '120px', mono: true }, { k: 'len', label: T('i_length'), w: '120px', mono: true }]}
              rows={project.activities.flatMap((a: any) => (a.intr && a.intr.stages ? a.intr.stages.slice(0, -1).map((s: any, i?: any) => ({ id: a.id + ':' + i, name: a.name, start: T('after_stage', { n: i + 1 }), len: f2(s.lag) + ' ' + T('wd') })) : []))}
              empty={T('no_intr')} />
          </Panel>
        </div>
      )}
      {msg ? <div style={{ borderTop: '1px solid var(--line)', padding: '8px 12px', background: 'var(--card)' }}><Note kind={msg.kind} testid="f15-msg">{msg.text}</Note></div> : null}
    </Root>
  );
}

// P1 / P2 point diagram: the predecessor bar, the point the first lag reaches (P1), the second relationship's point (P2) and the successor
function PointDiagram({ cur, project, solved, T, E, startUTC }: any) {
  if (!cur || !solved || !solved.ok) return null;
  const p = solved.rows.get(cur.pred), s = solved.rows.get(cur.succ);
  if (!p || !s || p.s == null || s.s == null) return null;
  const DAY = 86400000;
  // a point `h` working hours after the anchor, counted on the lag calendar (the minute CPM's calendar, or whole days of the day grid)
  const pointAt = (h: any, startSide?: any) => {
    if (h == null) return null;
    if (solved.kind === 'spider') {
      const net = solved.analysis.net, cal = net.cals[cur.lagCal] || net.cals[net.options.projCal];
      const anchor = startSide ? p.s : p.f;
      return cal ? cal.add(anchor, Math.round(h * 3600000 / net.unit), false) : anchor;
    }
    const cal = project.calendars[cur.lagCal] || project.calendars[project.defaultCal];
    const day = E.advanceWork(cal, startSide ? p.S : p.F, Math.round(h / 8));
    return startUTC + day * DAY;
  };
  const startSide = cur.type === 'SS' || cur.type === 'SF';
  const P1 = pointAt(cur.hours, startSide), P2 = cur.hours2 != null ? pointAt(cur.hours2, startSide) : null;
  const t0 = Math.min(p.s, s.s), t1 = Math.max(p.f, s.f, P1 || 0, P2 || 0, p.s + 1), W = 420, x = (t: any) => 8 + ((t - t0) / (t1 - t0 || 1)) * (W - 16);
  const mark = (t: any, label?: any, y?: any, color?: any) => (t == null ? null : (
    <g key={label}>
      <line x1={x(t)} x2={x(t)} y1={6} y2={52} stroke={color} strokeDasharray="3 2" />
      <rect x={x(t) - 2} y={y - 9} width={label.length * 6 + 6} height={12} rx={3} fill={color} />
      <text x={x(t) + 1} y={y} fontSize="9" fontFamily="var(--font-mono)" fill="var(--warn-soft)">{label}</text>
    </g>
  ));
  return (
    <div data-testid="f15-diagram" style={{ marginTop: 8 }}>
      <div style={{ ...lbl, marginBottom: 4 }}>{T('diagram')}</div>
      <svg width={W} height={70} style={{ display: 'block', background: 'var(--card)', borderRadius: 6 }}>
        <rect x={x(p.s)} y={8} width={Math.max(2, x(p.f) - x(p.s))} height={12} rx={3} fill="var(--ok)" />
        <text x={x(p.s) + 3} y={18} fontSize="9" fontFamily="var(--font-mono)" fill="var(--card)">{cur.pred}</text>
        <rect x={x(s.s)} y={38} width={Math.max(2, x(s.f) - x(s.s))} height={12} rx={3} fill="var(--bad)" />
        <text x={x(s.s) + 3} y={48} fontSize="9" fontFamily="var(--font-mono)" fill="var(--warn-soft)">{cur.succ}</text>
        {mark(P1, 'P1 +' + (+cur.hours.toFixed(2)) + 'h', 32, '#171717')}
        {P2 != null ? mark(P2, 'P2 +' + (+cur.hours2.toFixed(2)) + 'h', 65, '#B4451F') : null}
      </svg>
    </div>
  );
}

// the restore option: the two out-of-sequence rules the day-grid engine schedules, previewed on the project's progress
function RestorePreview({ project, E, opt, startUTC, T, rows }: any) {
  const out = useMemo(() => {
    try {
      const a = E.solveCPM(project, { outOfSequence: 'retained' }), b = E.solveCPM(project, { outOfSequence: 'progressOverride' });
      return a.ok && b.ok ? { retained: a.makespan, override: b.makespan } : null;
    } catch { return null; }
  }, [project]);
  const broken = rows.filter((r: any) => r.broken === 'broken').length, was = rows.filter((r: any) => r.broken === 'was_broken').length;
  const day = (m: any) => new Date(startUTC + m * 86400000).toISOString().slice(0, 10);
  return (
    <div data-testid="f15-restore-body" style={{ fontSize: 12, marginTop: 6, display: 'flex', flexDirection: 'column', gap: 3 }}>
      <span>{T('broken_count', { b: broken, w: was })}</span>
      {out ? <span style={mono}>{T('restore_preview', { a: day(out.retained), b: day(out.override) })}</span> : null}
      <span style={{ fontSize: 11, color: 'var(--muted)' }}>{T('restore_note', { rule: T((LK as any).RESTORE[opt] === 'retained' ? 'rule_retained' : 'rule_override') })}</span>
    </div>
  );
}
