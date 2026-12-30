// F36 Comparison: the open schedule against its baseline, another project or the previous version, with the field-level differences, a
// comparison Gantt (current bars over compared bars), the option to create the activities only the compared project has, results kept per kind,
// and the CPM plan against the levelled / optimised one. Logic: workspace/logic/compare.js over the forensic diff (analysis/forensics/diff.ts).
import React from 'react';
import * as C from '../logic/compare.ts';
import * as V from '../logic/versions.ts';
import { tagProject } from '../logic/schedulePage.ts';
import { fmtDate } from '../../projects/store.ts';
import { spiderAnalysis } from '../../analysis/parity/api.ts';
import { useAppRev, useRun, Btn, Chip, Sec, Kpi, Check, stamp } from './c08kit.tsx';
import { TABLE_CATS } from '../../analysis/forensics/diffTables.ts';
import './imex.css'; // the category rail (.imx-cmp) must be styled when F36 is the first imex window opened
import type { WinApi, WinWindowProps } from './winApi.ts';

const TABLE_KEYS = TABLE_CATS.map((c: any) => c[0]); // 'Costs, Materials and periods included' is said only while these categories are compared
const STATUS_KIND = { added: 'good', deleted: 'bad', changed: 'warn' };
const MARK = { added: '✓ ', deleted: '✕ ', changed: '! ' };
const dmy = (iso: any) => (iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(2, 4) : '');

export default function F36Window({ api, props }: WinWindowProps) {
  const t = api.t, app = api.app, store = app.projApi;
  useAppRev(api);
  const project = api.project(), startDate = (app as any)!.state.startDate;
  const rows = (app as any)!.state.projRows || [], active = app.projActive ? app.projActive() : null;
  const rec = C.readResults(project);
  const [kind, setKind] = React.useState((props && props.kind) || 'baseline');
  const [other, setOther] = React.useState({ code: '', ver: '' });
  const [cmpSide, setCmpSide] = React.useState<any>(null);
  const [loadErr, setLoadErr] = React.useState('');
  const [run, err, setErr] = useRun();
  const [ok, setOk] = React.useState('');
  const [setup, setSetup] = React.useState(false);
  const [chip, setChip] = React.useState('all');
  const [onlyMoved, setOnlyMoved] = React.useState(true);
  const [create, setCreate] = React.useState(false);
  const [catView, setCatView] = React.useState('all'); // I-08: the category the table is narrowed to
  const [skip, setSkip] = React.useState(() => new Set()); // I-08: reference-book rows the person unticked
  const swap = !!rec.swap, settings = { ...C.defaultFieldSettings(), ...rec.fields };
  React.useEffect(() => { app.projLoad && app.projLoad(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const [blSlot, setBlSlot] = React.useState('project'); // FEAT-08: project, contract or last-period baseline
  const named = V.baselinesOf(project), choices = V.baselineChoices(project);
  const slot = (named as any)[blSlot] ? blSlot : ((choices[0] || {}).slot || 'project');
  const noBaseline = !choices.length; // I-08: no baseline stored, so the Baseline button waits for one
  const pick = C.pickCompared(kind, { rows, active, baseline: (named as any)[slot], otherCode: other.code, otherVer: other.ver });
  // the compared side is loaded from the store (read-only)
  React.useEffect(() => {
    let dead = false;
    setCmpSide(null); setLoadErr('');
    if (!pick.cid) return undefined;
    (async () => {
      try { const v = pick.tag != null ? tagProject(store, app.E, pick.cid, pick.tag) : await store.loadVersion(pick.cid); if (!v) throw new Error(t('ws.ver.tag_gone')); if (!dead) setCmpSide(C.sideOf(pick.label, v.project, v.startDate || startDate)); } catch (e) { if (!dead) setLoadErr((e as any).message); }
    })();
    return () => { dead = true; };
  }, [kind, pick.cid, pick.tag, rows.length, slot]); // eslint-disable-line react-hooks/exhaustive-deps

  const cur = C.sideOf(t('ws.cmp.current', { label: active ? active.cutoff.label : project!.name }), project, startDate);
  const res = React.useMemo(() => {
    if (!cmpSide) return null;
    try { return { d: C.runCompare(cmpSide, cur, { settings, swap }), g: C.ganttRows(cmpSide, cur) }; } catch (e) { return { error: (e as any).message }; }
  }, [cmpSide, project, startDate, swap, JSON.stringify(settings)]); // eslint-disable-line react-hooks/exhaustive-deps
  const d = res && res.d, g = (res && res.g) || [];
  const spider = React.useMemo(() => {
    if (!cmpSide || !project!.spiderSource || !cmpSide.project.spiderSource) return null;
    const a = spiderAnalysis(cmpSide.project), b = spiderAnalysis(project);
    return a && b && a.ok && b.ok ? { from: a.finish, to: b.finish } : null;
  }, [cmpSide, project]);

  const saveRec = (next: any, label?: any) => api.setExt('F36', next, label);
  const setSwap = (v: any) => saveRec({ ...rec, swap: v }, t('ws.cmp.swap_label'));
  const setField = (key: any, patch?: any) => saveRec({ ...rec, fields: { ...settings, [key]: { ...settings[key], ...patch } } }, t('ws.cmp.fields_label'));
  const keep = () => saveRec(C.withResult(C.readResults(api.project()), kind, C.resultRecord(kind, d)), t('ws.cmp.keep_label'));
  const drop = (k: any) => saveRec(C.dropResult(C.readResults(api.project()), k), t('ws.cmp.drop_label'));
  const missing = cmpSide ? C.createMissing(project, cmpSide, { skip }) : { created: [], books: C.NO_BOOKS() };
  const bookRows = cmpSide ? C.bookRows(project, cmpSide.project) : [], viewer = api.role() === 'viewer';
  const setCatOn = (k: any, on?: any) => saveRec({ ...rec, fields: C.setCat(settings, k, on) }, t('ws.cmp.fields_label'));
  const rail = d ? C.catRail(d.changes, settings) : [];
  const toggleBook = (key: any, on?: any) => setSkip((s: any) => { const n = new Set(s); if (on) n.delete(key); else n.add(key); return n; });
  const bookList = Object.entries(missing.books).flatMap(([k, l]: any) => l.map((c: any) => t('ws.imx.bk_' + k) + ' ' + c)), nothing = !missing.created.length && !bookList.length;
  const doCreate = () => run(async () => {
    const r = api.commit((missing as any).project, t('ws.cmp.create_label', { n: missing.created.length + bookList.length }));
    if (!r.ok) throw new Error(r.error);
    setOk((missing.created.length ? t('ws.cmp.created', { n: missing.created.length, ids: missing.created.join(', ') }) + ' ' : '') + (bookList.length ? t('ws.cmp.created_books', { n: bookList.length, list: bookList.join(', ') }) : '')); setCreate(false);
  });
  const shownRows = d ? d.changes.filter((r: any) => (chip === 'all' || r.chip === chip || r.status === chip) && (catView === 'all' || r.cat === catView)) : [];
  const byCat = C.CATS.map(([k, label]: any) => ({ k, label, rows: shownRows.filter((r: any) => r.cat === k) })).filter((c: any) => c.rows.length);
  const plans = C.planFinishes({ cpm: app.baseline, lev: app.leveled, startDate, wd: project!.defaultCal === 'wd5', label: t('ws.cmp.levelled') });
  const nCompared = C.catRail([], settings).filter((c: any) => c.on).length;
  const reasonText = pick.reason ? t('ws.cmp.r_' + pick.reason.replace('-', '_')) : '';

  // ---- Gantt geometry
  const ganttShown = g.filter((r: any) => !onlyMoved || r.only || (r.shift != null && r.shift !== 0)).slice(0, 60);
  const all = ganttShown.flatMap((r: any) => [r.cur, r.cmp]).filter(Boolean);
  const t0 = all.length ? Math.min(...all.map((x: any) => Date.parse(x.s + 'T00:00:00Z'))) : 0, t1 = all.length ? Math.max(...all.map((x: any) => Date.parse(x.f + 'T00:00:00Z'))) + 86400000 : 1;
  const W = 640, X = (iso: any) => 150 + ((Date.parse(iso + 'T00:00:00Z') - t0) / (t1 - t0 || 1)) * W, RH = 22;

  return (
    <div className="c4" data-testid="f36">
      <div className="c4-head">
        <span className="c4-title">{t('ws.cmp.title')}</span>
        <span className="c4-sub" data-testid="f36-sides">{d ? d.from + '  →  ' + d.to : (pick.label || '')}</span>
        <span className="c4-grow" />
        {kind === 'baseline' && choices.length > 1 ? <select value={slot} onChange={(e: any) => setBlSlot(e.target.value)} aria-label={t('ws.ver.bl_slot')} data-testid="f36-bl-slot">{choices.map((c: any) => <option key={c.slot} value={c.slot}>{t('ws.ver.bl_' + c.slot)}</option>)}</select> : null}
        {C.KINDS.map((k: any) => <Btn key={k} kind={kind === k ? 'primary' : undefined} onClick={() => setKind(k)} disabled={k === 'baseline' && noBaseline && kind !== 'baseline'} title={k === 'baseline' && noBaseline ? t('ws.cmp.r_no_baseline') : undefined} data-testid={'f36-kind-' + k}>{t('ws.cmp.k_' + k)}</Btn>)}
        <Btn onClick={() => setSetup((s: any) => !s)} data-testid="f36-setup-btn">{t('ws.cmp.setup')}</Btn>
      </div>
      <div className="c4-body">
        {err ? <div className="c8-banner bad" role="alert" data-testid="f36-error"><span>{err}</span></div> : null}
        {ok ? <div className="c8-banner good" data-testid="f36-ok"><span>{ok}</span><span className="c4-grow" /><Btn onClick={() => setOk('')}>{t('ws.ver.dismiss')}</Btn></div> : null}
        {noBaseline && kind !== 'baseline' ? <div className="c4-note" data-testid="f36-bl-why">{t('ws.cmp.r_no_baseline')}</div> : null}
        {loadErr ? <div className="c8-banner bad" role="alert" data-testid="f36-load-error"><span>{t('ws.imx.cmp_gone', { v: pick.label || '' })}</span><span className="c4-grow" /><Btn onClick={() => api.open('F05', { tab: 'versions' })} data-testid="f36-open-f05-err">{t('ws.cmp.open_versions')}</Btn></div> : null}
        {setup ? (
          <Sec title={t('ws.cmp.setup')} testid="f36-setup">
            <div className="c8-bar">
              <Check checked={swap} onChange={setSwap} label={t('ws.cmp.swap')} sub={t('ws.cmp.swap_sub')} testid="f36-swap" />
            </div>
            {kind === 'project' ? (
              <div className="c8-bar" style={{ margin: '6px 0' }}>
                <select value={other.code} onChange={(e: any) => setOther({ code: e.target.value, ver: '' })} aria-label={t('ws.ver.code')} data-testid="f36-other-code"><option value="">{t('ws.cmp.pick_project')}</option>{rows.map((p: any) => <option key={p.id} value={p.code}>{p.code} {p.name}</option>)}</select>
                <select value={other.ver} onChange={(e: any) => setOther({ ...other, ver: e.target.value })} aria-label={t('ws.ver.version')} data-testid="f36-other-ver"><option value="">{t('ws.ver.pick')}</option>{((rows.find((p: any) => p.code === other.code) || { cutoffs: [] }).cutoffs).map((c: any) => <option key={c.id} value={c.ver}>{c.label}</option>)}</select>
              </div>
            ) : null}
            <table className="c4-tbl" data-testid="f36-fields">
              <thead><tr><th>{t('ws.cmp.field')}</th><th>{t('ws.cmp.category')}</th><th>{t('ws.cmp.shown')}</th><th>{t('ws.cmp.compared')}</th></tr></thead>
              <tbody>
                {C.FIELDS.map((f: any) => (
                  <tr key={f.key}><td>{f.label}</td><td className="c4-muted">{C.CAT_LABEL[f.cat]}</td>
                    <td><input type="checkbox" checked={settings[f.key].shown !== false} onChange={(e: any) => setField(f.key, { shown: e.target.checked })} aria-label={f.label + ' ' + t('ws.cmp.shown')} data-testid={'f36-shown-' + f.key} /></td>
                    <td><input type="checkbox" checked={settings[f.key].compared !== false} onChange={(e: any) => setField(f.key, { compared: e.target.checked })} aria-label={f.label + ' ' + t('ws.cmp.compared')} data-testid={'f36-compared-' + f.key} /></td></tr>
                ))}
              </tbody>
            </table>
          </Sec>
        ) : null}

        {!cmpSide && !loadErr ? (
          <Sec testid="f36-none" kind={pick.reason === 'baseline-missing' ? 'bad' : 'warn'}>
            {pick.reason === 'baseline-missing' ? <div className="c4-note" data-testid="f36-reason">{t('ws.imx.cmp_gone', { v: pick.label })}</div>
              : reasonText ? <div className="c4-note" data-testid="f36-reason">{reasonText}</div>
              : <div data-testid="f36-loading" role="status"><div className="c4-note">{t('ws.imx.cmp_loading', { v: pick.label, n: nCompared })}</div><div className="imx-skel" /><div className="imx-skel" style={{ width: '70%' }} /><div className="imx-skel" style={{ width: '85%' }} /></div>}
            {kind === 'project' ? <div className="c8-bar" style={{ marginTop: 6 }}><Btn onClick={() => setSetup(true)}>{t('ws.cmp.pick_project')}</Btn></div> : null}
            {kind === 'baseline' && pick.reason === 'no-baseline' ? <div className="c4-note" data-testid="f36-or" style={{ marginTop: 4 }}>{t('ws.rvux.cmp_or')}</div> : null}
            {kind === 'baseline' ? <div className="c8-bar" style={{ marginTop: 6 }}>
              {/* UX-05: the plans on screen (CPM vs levelled) are one click away, no stored baseline needed; levels first when there is no levelled plan */}
              {plans ? <Btn kind="primary" onClick={() => { if (plans.rows.length < 2 && app.runLevel) app.runLevel(false); setTimeout(() => { const el = document.querySelector('[data-testid="f36-plans"]'); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' }); }, 60); }} data-testid="f36-use-plans">{t('ws.rvux.cmp_use_plans')}</Btn> : null}
              <Btn onClick={() => api.open('F05', { tab: 'versions' })} data-testid="f36-open-f05">{t('ws.cmp.open_versions')}</Btn></div> : null}
          </Sec>
        ) : null}
        {res && res.error ? <div className="c8-banner bad" data-testid="f36-diff-error">{t('ws.cmp.cannot', { error: res.error })}</div> : null}

        {d ? (
          <>
            <div className="c4-kpis">
              <Kpi label={t('ws.cmp.finish_from')} value={d.finishFrom ? dmy(d.finishFrom) : '—'} sub={d.from} testid="f36-fin-from" />
              <Kpi label={t('ws.cmp.finish_to')} value={d.finishTo ? dmy(d.finishTo) : '—'} sub={d.to} testid="f36-fin-to" />
              <Kpi label={t('ws.cmp.shift')} value={d.finishDeltaWd == null ? '—' : (d.finishDeltaWd > 0 ? '+' : '') + d.finishDeltaWd + ' wd'} sub={d.finishDeltaDays == null ? '' : (d.finishDeltaDays > 0 ? '+' : '') + d.finishDeltaDays + ' d'} testid="f36-shift" />
              <Kpi label={t('ws.cmp.changes')} value={d.total} sub={t('ws.cmp.counts', { a: d.statusCounts.added, d: d.statusCounts.deleted, c: d.statusCounts.changed })} testid="f36-total" />
              <Kpi label={t('ws.cmp.matched')} value={d.matched} sub={Math.round(d.pctChanged * 100) + '% ' + t('ws.cmp.changed_word')} />
            </div>
            {spider ? <div className="c4-note" data-testid="f36-spider">{t('ws.cmp.spider_finish', { a: new Date(spider.from).toISOString().slice(0, 16).replace('T', ' '), b: new Date(spider.to).toISOString().slice(0, 16).replace('T', ' '), h: Math.round((spider.to - spider.from) / 360000) / 10 })}</div> : null}
            <div className="c8-bar">
              {['all', 'added', 'deleted', 'changed'].map((k: any) => <Btn key={k} kind={chip === k ? 'primary' : undefined} onClick={() => setChip(k)} data-testid={'f36-chip-' + k}>{t('ws.cmp.s_' + k)}{k !== 'all' ? ' ' + (d as any).statusCounts[k] : ' ' + d.total}</Btn>)}
              <span className="c4-grow" />
              <Btn onClick={keep} data-testid="f36-keep">{t('ws.cmp.keep')}</Btn>
            </div>
            {!d.total ? (
              <div className="imx-ident" data-testid="f36-identical"><Chip kind="good">{'✓ ' + t('ws.imx.cmp_ident')}</Chip> <span>{t(rail.filter((c: any) => TABLE_KEYS.includes(c.k)).every((c: any) => c.on) ? 'ws.imx.cmp_ident_all' : 'ws.imx.cmp_ident_n', { n: nCompared })}</span></div>
            ) : null}
            <div className="imx-cmp">
              <nav className="imx-rail" aria-label={t('ws.imx.cat_title')} data-testid="f36-rail">
                <div className="imx-rail-h">{t('ws.imx.cat_title')}</div>
                <button type="button" className={'imx-cat' + (catView === 'all' ? ' on' : '')} aria-pressed={catView === 'all'} onClick={() => setCatView('all')} data-testid="f36-cat-all"><span>{t('ws.cmp.s_all')}</span><b>{d.total}</b></button>
                {rail.map((c: any) => (
                  <div key={c.k} className="imx-catrow">
                    <input type="checkbox" checked={c.on} disabled={!c.switchable || viewer} onChange={(e: any) => setCatOn(c.k, e.target.checked)} aria-label={t('ws.imx.cat_compare', { cat: c.label })} title={c.switchable ? undefined : t('ws.imx.cat_always')} data-testid={'f36-cat-box-' + c.k} />
                    <button type="button" className={'imx-cat' + (catView === c.k ? ' on' : '') + (c.on ? '' : ' off')} aria-pressed={catView === c.k} onClick={() => setCatView(catView === c.k ? 'all' : c.k)} data-testid={'f36-cat-' + c.k}>
                      <span>{c.label}{c.isNew ? <> <Chip kind="good">{t('ws.imx.cat_new')}</Chip></> : null}</span><b data-testid={'f36-cat-n-' + c.k}>{c.n == null ? '—' : c.n}</b>
                    </button>
                  </div>))}
                <div className="c4-muted imx-rail-note">{t('ws.imx.cat_note')}</div>
              </nav>
              <div style={{ flex: 1, minWidth: 0 }}>
              <div className="c8-scroll" style={{ maxHeight: 280, minHeight: 120, flexShrink: 0 }}>
              <div className="c4-muted imx-cap">{t('ws.imx.cmp_caption', { a: d.from, b: d.to })}</div>
              <table className="c4-tbl" data-testid="f36-table">
                <thead><tr><th>{t('ws.cmp.status')}</th><th>ID</th><th>{t('ws.cmp.item')}</th><th>{t('ws.cmp.field')}</th><th>{d.from}</th><th>{d.to}</th><th>{t('ws.cmp.delta')}</th><th>{t('ws.cmp.note')}</th></tr></thead>
                <tbody>
                  {byCat.flatMap((c: any) => [<tr key={'c' + c.k}><td colSpan={8}><b>{c.label}</b> <span className="c4-muted">{'· ' + c.rows.length}</span>{(rail.find((x: any) => x.k === c.k) || {}).isNew ? <> <Chip kind="good">{t('ws.imx.cat_new')}</Chip></> : null}</td></tr>,
                    ...c.rows.map((r: any, i?: any) => <tr key={c.k + i} data-testid={'f36-row-' + c.k}><td><Chip kind={(STATUS_KIND as any)[r.status]}>{(MARK as any)[r.status] + t('ws.cmp.s_' + r.status)}</Chip>{r.flag ? <Chip kind="warn">{r.flag}</Chip> : null}</td><td className="c4-mono">{r.id}</td><td>{r.item}</td><td>{r.field}</td><td className="c4-muted">{r.a}</td><td><b>{r.b}</b></td><td className="c4-mono" data-testid={'f36-delta-' + c.k}>{C.deltaOf(r)}</td><td className="c4-muted">{r.note && r.note === C.deltaOf(r) ? '' : r.note}</td></tr>)])}
                  {!byCat.length ? <tr><td colSpan={8} className="c4-muted" data-testid="f36-nodiff">{d.total ? t('ws.imx.cmp_nomatch') : t('ws.cmp.identical')}</td></tr> : null}
                </tbody>
              </table>
              </div>
              <div className="c4-muted imx-cap-n" data-testid="f36-shown">{t('ws.imx.cmp_shown', { n: shownRows.length, m: d.total })} {t('ws.imx.cmp_notcompared')}</div>
              </div>
            </div>

            <Sec title={t('ws.cmp.gantt')} testid="f36-gantt" right={<Check checked={onlyMoved} onChange={setOnlyMoved} label={t('ws.cmp.only_moved')} testid="f36-moved" />}>
              {ganttShown.length ? (
                <div style={{ overflow: 'auto' }}>
                  <svg className="c8-svg" width={W + 170} height={ganttShown.length * RH + 24} role="img" aria-label={t('ws.cmp.gantt')}>
                    <text x={150} y={12}>{dmy(new Date(t0).toISOString().slice(0, 10))}</text><text x={150 + W} y={12} textAnchor="end">{dmy(new Date(t1 - 86400000).toISOString().slice(0, 10))}</text>
                    {ganttShown.map((r: any, i?: any) => {
                      const y = 20 + i * RH;
                      return (
                        <g key={r.id} data-testid={'f36-bar-' + r.id}>
                          <text x={4} y={y + 12}>{(r.id + ' ' + r.name).slice(0, 24)}</text>
                          {r.cmp ? <rect x={X(r.cmp.s)} y={y + 10} width={Math.max(3, X(addDay(r.cmp.f)) - X(r.cmp.s))} height={5} rx={2} fill={r.only === 'cmp' ? 'none' : '#C9BFA6'} stroke={r.only === 'cmp' ? '#6B6B6B' : 'none'} strokeDasharray={r.only === 'cmp' ? '3 2' : undefined} /> : null}
                          {r.cur ? <rect x={X(r.cur.s)} y={y + 3} width={Math.max(3, X(addDay(r.cur.f)) - X(r.cur.s))} height={6} rx={2} fill={r.only === 'cur' ? '#2F6B4F' : '#171717'} /> : null}
                        </g>
                      );
                    })}
                  </svg>
                  <div className="c8-legend"><span><i style={{ background: 'var(--ink)' }} />{t('ws.cmp.lg_cur')}</span><span><i style={{ background: '#C9BFA6' }} />{t('ws.cmp.lg_cmp')}</span><span><i style={{ background: 'none', border: '1px dashed var(--line-2)' }} />{t('ws.cmp.lg_only')}</span></div>
                </div>
              ) : <div className="c4-note">{t('ws.cmp.no_bars')}</div>}
            </Sec>

            <Sec title={<>{t('ws.cmp.create_title')} <Chip kind="good" testid="f36-create-count">{missing.created.length + bookList.length}</Chip></>} testid="f36-create">
              <Check checked={create} onChange={setCreate} label={t('ws.cmp.create_opt')} sub={t('ws.cmp.create_sub')} testid="f36-create-opt" />
              {create ? (
                <div className="c8-bar" style={{ marginTop: 6 }}>
                  <span className="c4-note" data-testid="f36-create-n">{nothing ? t('ws.cmp.create_none') : [missing.created.length ? t('ws.cmp.create_list', { n: missing.created.length, ids: missing.created.slice(0, 12).join(', ') }) : '', bookList.length ? t('ws.cmp.create_books', { n: bookList.length, list: bookList.slice(0, 12).join(', ') }) : ''].filter(Boolean).join(' ')}</span>
                  <Btn kind="primary" onClick={doCreate} disabled={nothing || viewer} title={viewer ? t('ws.imx.cat_viewer') : undefined} data-testid="f36-create-go">{nothing ? t('ws.cmp.create_go') : missing.created.length + bookList.length === 1 ? t('ws.imx.create_1') : t('ws.imx.create_n', { n: missing.created.length + bookList.length })}</Btn>
                </div>
              ) : null}
              {create && bookRows.length ? (
                <div className="c10-tbl-wrap" style={{ marginTop: 6 }}>
                  <div className="c4-muted" style={{ fontSize: 11.5 }}>{t('ws.imx.bk_note')}</div>
                  <table className="c4-tbl" data-testid="f36-book-rows">
                    <thead><tr><th scope="col">{t('ws.imx.bk_pick')}</th><th scope="col">{t('ws.imx.bk_book')}</th><th scope="col">{t('ws.imx.bk_code')}</th><th scope="col">{t('ws.imx.bk_name')}</th><th scope="col">{t('ws.imx.bk_also')}</th></tr></thead>
                    <tbody>{bookRows.map((r: any) => (
                      <tr key={r.key} data-testid={'f36-book-' + r.key}>
                        <td><input type="checkbox" checked={!skip.has(r.key)} disabled={viewer} onChange={(e: any) => toggleBook(r.key, e.target.checked)} aria-label={t('ws.imx.bk_row', { book: t('ws.imx.bk_' + r.book), code: r.code })} data-testid={'f36-book-box-' + r.key} /></td>
                        <td>{t('ws.imx.bk_' + r.book)}</td><td className="c4-mono">{r.code}</td><td>{r.name}</td><td className="c4-muted">{r.also}</td>
                      </tr>))}</tbody>
                  </table>
                </div>
              ) : null}
              {viewer ? <div className="c4-note" data-testid="f36-viewer-note">{t('ws.imx.create_viewer')}</div> : null}
            </Sec>
          </>
        ) : null}

        <div className="c8-cols">
          <Sec title={t('ws.cmp.results')} testid="f36-results">
            {Object.keys(rec.results).length ? Object.values(rec.results).map((r: any) => (
              <div key={r.kind} className="c4-row" data-testid={'f36-result-' + r.kind}><b>{t('ws.cmp.k_' + r.kind)}</b><span className="c4-muted">{r.from} {'→'} {r.to} · {r.total} {t('ws.cmp.changes').toLowerCase()} · {stamp(r.at)}</span><span className="c4-grow" />
                <Btn kind="link" onClick={() => drop(r.kind)} data-testid={'f36-drop-' + r.kind}>{t('ws.cmp.drop')}</Btn></div>
            )) : <div className="c4-note">{t('ws.cmp.no_results')}</div>}
            <div className="c8-bar" style={{ marginTop: 8 }}><Btn onClick={() => api.open('F62', { recreate: true })} data-testid="f36-recreate">{t('ws.cmp.recreate')}</Btn></div>
          </Sec>
          <Sec title={t('ws.cmp.plans')} testid="f36-plans">
            {plans ? (
              <table className="c4-tbl"><thead><tr><th>{t('ws.cmp.plan')}</th><th>{t('ws.cmp.finish')}</th><th className="n">{t('ws.cmp.days')}</th><th className="n">{t('ws.cmp.vs_cpm')}</th></tr></thead>
                <tbody>{plans.rows.map((r: any) => <tr key={r.key} data-testid={'f36-plan-' + r.key}><td>{r.label}</td><td>{fmtDate(r.finish)}</td><td className="n c4-mono">{(r.wd != null ? r.wd + ' wd · ' : '') + r.days + ' d'}</td><td className="n c4-mono">{r.key === 'cpm' ? '' : (r.deltaWd != null ? (r.deltaWd > 0 ? '+' : '') + r.deltaWd + ' wd · ' : '') + (r.deltaDays > 0 ? '+' : '') + r.deltaDays + ' d'}</td></tr>)}</tbody></table>
            ) : null}
            {plans && plans.rows.length < 2 ? <div className="c8-bar" style={{ marginTop: 6 }}><span className="c4-note">{t('ws.cmp.no_lev')}</span><Btn onClick={() => app.runLevel(false)} data-testid="f36-level">{t('ws.cmp.level')}</Btn></div> : null}
          </Sec>
        </div>
      </div>
    </div>
  );
}
const addDay = (iso: any) => new Date(Date.parse(iso + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10);
