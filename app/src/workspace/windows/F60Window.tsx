// F60 Risk scenarios (three versions): the optimistic / most likely / pessimistic versions of one project, their settings (code, version, storage,
// Clear, Select), the duration editor with activities that exist only in some versions, side-by-side results with the goal summary and buffers,
// Save as scenario (CODE_opt / CODE_exp / CODE_pes saved versions), and Synchronize actual data. Every number is the engine CPM (riskScenarios.js).
import React from 'react';
import DeliveryRaw from '../../views/whatif/Delivery.jsx';
const Delivery = DeliveryRaw as any;
import { threeSpec } from '../../views/whatif/deliverySources.js';
import { tr } from '../../i18n/index.js';
import { WHICH, scenOf, setDur, addActivity, removeActivity, setCodes, setVersions, variantProject, threeVersions, onlyIn, orderIssues, syncActuals } from '../logic/riskScenarios.js';
import { scenarioVersionPlan, bindVersion, generateFromFactors, generateFromBooks, bookPreview, previewActivity, booksOf, withBooks, resolveBooks, linkedScenarios, syncVersionsPlan, syncVersions, goalSummary } from '../logic/riskVersions.js';
import { targetRows, DEFAULT_PROB } from '../logic/riskTargets.js';
import { RISK_MENU, riskKeyAction, riskMenuEntry } from '../logic/riskMenu.js';
import { useAppRev, Chip, Btn, Sec, Tabs, Radio, money } from './c09kit.tsx';
import { Num, Sel, Txt } from './c09kit.tsx';
import './f60.css';
import type { WinApi, WinWindowProps } from './winApi.ts';

const snake = (s: any) => String(s).replace(/[A-Z]/g, (c: any) => '_' + c.toLowerCase());
const f2 = (x: any) => (x == null ? '—' : (Math.round(x * 100) / 100).toString());

export default function F60Window({ api }: WinWindowProps) {
  const t = api.t, app = api.app;
  useAppRev(api);
  const project = app.project, S = scenOf(project), ro = api.role() === 'viewer';
  const [tab, setTab] = React.useState('settings'), [msg, setMsg] = React.useState(''), [bad, setBad] = React.useState(false), [which, setWhich] = React.useState('opt');
  const [draft, setDraft] = React.useState({ id: '', name: '', dur: 3, preds: '' }), [fac, setFac] = React.useState({ lo: 0.9, hi: 1.4, minDur: 3 }), [src, setSrc] = React.useState('');
  const [menu, setMenu] = React.useState(false);
  const [syncTo, setSyncTo] = React.useState('new'), [syncRep, setSyncRep] = React.useState<any>(null);
  const books = React.useMemo(() => ((api.prefs('F48').get('books', []) || []) as any).filter((b: any) => b && (b.kind === 'productivity' || b.kind === 'unitcost')), [api]);
  const [bk, setBk] = React.useState(() => booksOf(project)), // REF-005: the books chosen per scenario are kept with the project
     [pvAct, setPvAct] = React.useState('');
  const say = (m: any, isBad?: any) => { setMsg(m); setBad(!!isBad); };
  // the Risk menu: every entry opens what the app already has (F66 setup / delete, F43 targets / value, F63 trends) or runs Synchronize here
  const route = (id: any) => {
    const e = riskMenuEntry(id); if (!e) return;
    setMenu(false);
    if (e.target.local === 'sync') { setTab('settings'); return; }
    api.open((e as any).target.open, e.target.props);
  };
  const routeRef = React.useRef(route); routeRef.current = route;
  React.useEffect(() => {
    const onKey = (ev: any) => { const id = riskKeyAction(ev); if (!id) return; ev.preventDefault(); routeRef.current(id); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const put = (p: any, label?: any) => api.setExt('F60', p.ext.F60, label);
  const active = app.projActive ? app.projActive() : null, rows = ((app as any)!.state.projRows || []);
  const three = React.useMemo(() => threeVersions(project), [project]);
  const links = React.useMemo(() => linkedScenarios(project, rows), [project, rows]);
  const only = React.useMemo(() => onlyIn(project), [project]), issues = React.useMemo(() => orderIssues(project), [project]);
  const goal = React.useMemo(() => targetRows(project, { prob: DEFAULT_PROB })[0], [project]);
  const names = new Map(project!.activities.map((a: any) => [a.id, a.name]));
  const gs = React.useMemo(() => goalSummary(three, S.codes.base || (active ? active.project.code : 'SCN')), [three]); // eslint-disable-line react-hooks/exhaustive-deps
  const dwd = (w: any) => (w === 'exp' || !(three as any)[w].ok || !(three as any).exp.ok ? '' : ' (' + ((three as any)[w].wd - (three as any).exp.wd > 0 ? '+' : (three as any)[w].wd - (three as any).exp.wd < 0 ? '-' : '') + Math.abs((three as any)[w].wd - (three as any).exp.wd) + ' wd)');
  const code = S.codes.base || (active ? active.project.code : 'SCN'), fmtD = (r: any) => (r.ok ? (app.fmtDate ? app.fmtDate(r.finish - 1) : r.finish) : '—');
  const verOf = (cid: any) => { for (const p of rows) { const c = (p.cutoffs || []).find((x: any) => x.id === cid); if (c) return c; } return null; };
  const labelOf = (cid: any) => { for (const p of rows) { const c = (p.cutoffs || []).find((x: any) => x.id === cid); if (c) return p.code + ' · ' + c.label; } return '—'; };

  const clear = (w: any) => {
    let p = project;
    if (w !== 'exp') { const s = scenOf(p); (s as any)[w] = { durs: {}, add: [], remove: [] }; (p as any) = { ...p, ext: { ...(p!.ext || {}), F60: s } }; }
    const s = scenOf(p); delete s.versions[w]; put({ ...p, ext: { ...(p!.ext || {}), F60: s } }, t('ws.scn.clear') + ' ' + t('ws.scn.w_' + w));
  };
  const select = (w: any, v?: any) => {
    if (!v) { const s = scenOf(project); delete s.versions[w]; put({ ext: { F60: s } }, t('ws.scn.select')); return; }
    const r = bindVersion(rows, active ? active.project.id : null, w, +v);
    if (!r.ok) { say(t('ws.scn.refuse_' + snake(r.error), { project: r.project || '' }), true); return; }
    put(setVersions(project, r.versions), t('ws.scn.select')); say(t('ws.scn.bound', { v: labelOf(+v), w: t('ws.scn.w_' + w) }));
  };
  const saveAs = async () => {
    if (!active) { say(t('ws.scn.need_saved'), true); return; }
    try {
      const plan = scenarioVersionPlan(active.project.cutoffs || [], code), ids = {};
      for (const x of plan) {
        const c = await app.projApi.saveVersion(active.cutoff.id, { project: variantProject(project, x.which), startDate: (app as any)!.state.startDate, label: x.label, cutoff_date: x.cutoff_date });
        (ids as any)[x.which] = c.id;
      }
      await app.projLoad();
      put(setVersions(setCodes(project, { base: code }), ids), t('ws.scn.save_as'));
      say(t('ws.scn.saved', { labels: plan.map((x: any) => x.label).join(', ') }));
    } catch (e) { say(String(e && (e as any).message || e), true); }
  };
  const sync = async () => {
    const cid = +src || 0; if (!cid) return;
    try {
      const v = await app.projApi.loadVersion(cid);
      if (syncTo === 'open') {                // the earlier behaviour: copy the actuals into the open version
        const r = syncActuals(v.project, project);
        const c = api.commit(r.project, t('ws.scn.sync'));
        if (c && c.ok === false) { say(String(c.error), true); return; }
        const rep = r.report; setSyncRep(null);
        say(t('ws.scn.sync_report', { n: rep.copied.length, list: rep.copied.slice(0, 4).map((x: any) => x.id + ' (' + x.fields.join(', ') + ')').join('; ') || '—', from: rep.dataDate.from, to: rep.dataDate.to, miss: rep.missing.length }));
        return;
      }
      if (!active) { say(t('ws.scn.need_saved'), true); return; }
      const res = syncVersions(v.project, project), plan = syncVersionsPlan(active.project.cutoffs || [], code), ids = {};
      for (const x of plan) {
        const c = await app.projApi.saveVersion(active.cutoff.id, { project: (res as any).versions[x.which].project, startDate: (app as any)!.state.startDate, label: x.label, cutoff_date: x.cutoff_date });
        (ids as any)[x.which] = c.id;
      }
      await app.projLoad();
      put(setVersions(project, ids), t('ws.scn.sync'));
      setSyncRep({ rows: res.rows, untouched: res.untouched, labels: plan.map((x: any) => x.label) });
      say(t('ws.scn.sync_new', { labels: plan.map((x: any) => x.label).join(', ') }));
    } catch (e) { say(String(e && (e as any).message || e), true); }
  };
  const addAct = () => {
    const preds = draft.preds.split(/[\s,;]+/).filter(Boolean);
    if (!draft.id || project!.activities.some((a: any) => a.id === draft.id) || (S as any)[which].add.some((a: any) => a.id === draft.id)) { say(t('ws.scn.err_id'), true); return; }
    put(addActivity(project, which, { id: draft.id, name: draft.name || draft.id, dur: +draft.dur, preds: preds.map((id: any) => ({ id, type: 'FS', lag: 0 })), cal: project!.defaultCal }), t('ws.scn.add_act')); say('');
    setDraft({ ...draft, id: '', name: '' });
  };
  const bookRows = () => resolveBooks(bk, books).rows;
  const prevId = pvAct && project!.activities.some((a: any) => a.id === pvAct) ? pvAct : (previewActivity(project, bookRows()) || (project!.activities[0] || {}).id);
  const prev = React.useMemo(() => (prevId ? bookPreview(project, bookRows(), prevId) : []), [project, bk, prevId, books]); // eslint-disable-line react-hooks/exhaustive-deps
  const genBooks = () => {
    const rb = resolveBooks(bk, books), r = generateFromBooks(project, rb.rows);
    if (rb.missing.length) { say(t('ws.scn.books_missing', { b: rb.missing.map((x: any) => t('ws.scn.w_' + x.which)).join(', ') }), true); return; }
    if (r.problems.length) { say(t('ws.scn.books_bad', { p: r.problems.map((x: any) => x.which + ': ' + x.code).join(', ') }), true); return; }
    const c = api.commit(withBooks(r.project, bk), t('ws.scn.books_go'));
    if (c && c.ok === false) { say(String(c.error), true); return; }
    say(t('ws.scn.books_done', { opt: r.changed.opt.length, pes: r.changed.pes.length, ml: r.mlChanged.length, rates: r.rates.opt.length + r.rates.exp.length + r.rates.pes.length }));
  };
  const gen = () => { const r = generateFromFactors(project, fac); put(r.project, t('ws.scn.generate')); say(t('ws.scn.generated', { n: r.n })); };

  const tabs = [{ v: 'settings', label: t('ws.scn.tab_settings') }, { v: 'edit', label: t('ws.scn.tab_edit') }, { v: 'results', label: t('ws.scn.tab_results') }];
  return (
    <div className="c4" data-testid="f60">
      <div className="c4-head">
        <span className="c4-title">{t('ws.scn.title')}</span>
        <span className="c4-sub">{t('ws.scn.sub')}</span><span className="c4-grow" />
        (<Delivery test="f60-present" make={()=>threeSpec(project,app.day0ISO(),Object.fromEntries(WHICH.map((w: any) =>[w,t('ws.scn.w_'+w)])))}/> as any)
        <Btn onClick={() => setMenu((m: any) => !m)} data-testid="f60-menu">{t('ws.scn.menu')}</Btn>
        <Btn kind="primary" onClick={saveAs} disabled={ro} data-testid="f60-saveas">{t('ws.scn.save_as')}</Btn>
      </div>
      {menu ? (
        <div className="c4-sec" style={{ margin: '6px 14px 0' }} data-testid="f60-menu-list" role="menu">
          {RISK_MENU.map((m: any) => (
            <div className="c4-row" key={m.id}><b>{t('ws.scn.menu_' + m.id)}</b>{m.hotkey ? <span className="c4-mono c4-muted">{m.hotkey}</span> : null}<span className="c4-grow" />
              <Btn onClick={() => route(m.id)} disabled={ro && m.id === 'delete'} data-testid={'f60-menu-' + m.id} role="menuitem">{t('ws.mc.open')}</Btn></div>
          ))}
          <div className="c4-note">{t('ws.scn.menu_note')}</div>
        </div>
      ) : null}
      {msg ? <div className={'c4-note ' + (bad ? 'c4-bad' : '')} style={{ padding: '6px 14px 0' }} data-testid={bad ? 'f60-refuse' : 'f60-msg'}>{msg}</div> : null}
      <Tabs tabs={tabs} value={tab} onChange={setTab} />
      <div className="c4-body">
        {tab === 'settings' ? (<>
          <Sec title={t('ws.scn.settings')} testid="f60-settings">
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 12, marginBottom: 6 }}>{t('ws.scn.code')}<Txt label={t('ws.scn.code')} value={code} onChange={(v: any) => put(setCodes(project, { base: v.trim().toUpperCase() }), t('ws.scn.code'))} width={90} testid="f60-code" /></div>
            <table className="c4-tbl"><thead><tr><th>{t('ws.scn.row')}</th><th>{t('ws.scn.version')}</th><th className="n">{t('ws.scn.ver')}</th><th>{t('ws.scn.storage')}</th><th aria-label={tr('ws.au.col_actions')} /></tr></thead>
              <tbody>{WHICH.map((w: any) => {
                const bound = S.versions[w];
                return <tr key={w} data-testid={'f60-row-' + w}><td><b>{t('ws.scn.w_' + w)}</b> <span className="c4-mono c4-muted">{code}{w === 'opt' ? '_opt' : w === 'pes' ? '_pes' : '_exp'}</span></td>
                  <td>
                    <Sel label={t('ws.scn.version') + ' ' + t('ws.scn.w_' + w)} value={bound ? String(bound) : ''} onChange={(v: any) => select(w, v)} testid={'f60-select-' + w} options={[{ v: '', label: t('ws.scn.none') }, ...rows.flatMap((p: any) => (p.cutoffs || []).map((c: any) => ({ v: String(c.id), label: p.code + ' · ' + c.label })))]} />
                  </td>
                  <td className="n c4-mono" data-testid={'f60-ver-' + w}>{bound && verOf(bound) ? verOf(bound).ver + ' · ' + verOf(bound).cutoff_date : '—'}</td>
                  <td>{bound ? <Chip kind="good">{t('ws.scn.st_version', { v: labelOf(bound) })}</Chip> : <Chip>{t(w === 'exp' ? 'ws.scn.st_open' : 'ws.scn.st_ext')}</Chip>}</td>
                  <td><Btn kind="link" onClick={() => clear(w)} disabled={ro} data-testid={'f60-clear-' + w}>{t('ws.scn.clear')}</Btn></td></tr>;
              })}</tbody></table>
            <div className="c4-note" style={{ marginTop: 6 }}>{t('ws.scn.settings_note')} {t('ws.scn.own_date')}</div>
          </Sec>
          <Sec title={t('ws.scn.sync')} testid="f60-sync">
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', fontSize: 12 }}>{t('ws.scn.sync_from')}
              <Sel label={t('ws.scn.sync_from')} value={src} onChange={setSrc} testid="f60-sync-src" options={[{ v: '', label: t('ws.scn.none') }, ...((active ? active.project.cutoffs : []) || []).filter((c: any) => c.id !== (active && active.cutoff.id)).map((c: any) => ({ v: String(c.id), label: c.label + ' · ' + c.cutoff_date }))]} />
              <Btn onClick={sync} disabled={ro || !src} data-testid="f60-sync-go">{t('ws.scn.sync_go')}</Btn></div>
            <div style={{ marginTop: 6 }}><Radio value={syncTo} onChange={setSyncTo} testid="f60-sync-to" options={[{ v: 'new', label: t('ws.scn.sync_to_new') }, { v: 'open', label: t('ws.scn.sync_to_open') }]} /></div>
            <div className="c4-note" style={{ marginTop: 4 }}>{t(syncTo === 'new' ? 'ws.scn.sync_note_new' : 'ws.scn.sync_note')}</div>
            {syncRep ? (
              <div style={{ marginTop: 6 }} data-testid="f60-sync-report">
                <table className="c4-tbl"><thead><tr><th>{t('ws.scn.sr_item')}</th><th>{t('ws.scn.sr_from')}</th><th>{t('ws.scn.sr_to')}</th></tr></thead>
                  <tbody>{syncRep.rows.map((r: any) => <tr key={r.item}><td><b>{r.item === 'dataDate' ? t('ws.scn.sr_dd') : r.item}</b> <span className="c4-muted">{r.what === 'dataDate' ? '' : r.what}</span></td><td className="c4-mono">{r.item === 'dataDate' ? r.was + ' -> ' + r.value : r.value}</td><td>{r.versions.map((w: any) => t('ws.scn.w_' + w)).join(', ')}</td></tr>)}</tbody></table>
                <div className="c4-note" style={{ marginTop: 4 }}>{t('ws.scn.sr_untouched')} {syncRep.untouched.join('; ') || '—'}</div>
              </div>) : null}
          </Sec>
          <Sec title={t('ws.scn.books_title')} testid="f60-books">
            <table className="c4-tbl"><thead><tr><th>{t('ws.scn.row')}</th><th>{t('ws.scn.books_book')}</th><th>{t('ws.scn.books_cbook')}</th><th className="n">{t('ws.scn.books_mult')}</th><th className="n">{t('ws.scn.books_vol')}</th><th className="n">{t('ws.scn.books_cost')}</th><th>{t('ws.scn.books_gen')}</th></tr></thead>
              <tbody>{WHICH.map((w: any) => (
                <tr key={w} data-testid={'f60-bk-' + w}><td><b>{t('ws.scn.w_' + w)}</b></td>
                  <td><Sel label={t('ws.scn.books_book') + ' ' + t('ws.scn.w_' + w)} value={(bk as any)[w].book} onChange={(v: any) => setBk((x: any) => ({ ...x, [w]: { ...x[w], book: v } }))} testid={'f60-bk-book-' + w} options={[{ v: '', label: t(w === 'exp' ? 'ws.scn.books_none_ml' : 'ws.scn.books_none') }, ...books.map((b: any) => ({ v: b.id, label: b.code + ' v' + b.version }))]} /></td>
                  <td><Sel label={t('ws.scn.books_cbook') + ' ' + t('ws.scn.w_' + w)} value={(bk as any)[w].costBook} onChange={(v: any) => setBk((x: any) => ({ ...x, [w]: { ...x[w], costBook: v } }))} testid={'f60-bk-cbook-' + w} options={[{ v: '', label: '—' }, ...books.filter((b: any) => b.kind === 'unitcost').map((b: any) => ({ v: b.id, label: b.code + ' v' + b.version }))]} /></td>
                  <td className="n">{w === 'exp' ? <span className="c4-mono">x 1.00</span> : <Num label={t('ws.scn.books_mult') + ' ' + t('ws.scn.w_' + w)} value={(bk as any)[w].mult} step={0.01} min={0.01} width={64} onChange={(v: any) => setBk((x: any) => ({ ...x, [w]: { ...x[w], mult: v } }))} testid={'f60-bk-mult-' + w} />}</td>
                  {['vol', 'cost'].map((k: any) => <td key={k} className="n">{w === 'exp' ? <span className="c4-mono">x 1.00</span> : <Num label={t('ws.scn.books_' + (k === 'vol' ? 'vol' : 'cost')) + ' ' + t('ws.scn.w_' + w)} value={(bk as any)[w][k]} step={0.01} min={0.01} width={64} onChange={(v: any) => setBk((x: any) => ({ ...x, [w]: { ...x[w], [k]: v } }))} testid={'f60-bk-' + k + '-' + w} />}</td>)}
                  <td className="c4-mono">{code}{w === 'opt' ? '_opt' : w === 'pes' ? '_pes' : '_exp'}</td></tr>))}</tbody></table>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', fontSize: 12, marginTop: 6 }}>
              {t('ws.scn.books_preview')}
              <Sel label={t('ws.scn.books_preview')} value={prevId || ''} onChange={setPvAct} testid="f60-bk-act" options={project!.activities.map((a: any) => ({ v: a.id, label: a.id + ' ' + a.name }))} />
              <span className="c4-mono" data-testid="f60-bk-preview">{prev.map((x: any) => t('ws.scn.w_' + x.which) + ' ' + x.before + ' -> ' + x.after + ' wd').join(' · ')}</span>
              <Btn onClick={genBooks} disabled={ro} data-testid="f60-bk-go">{t('ws.scn.books_go')}</Btn></div>
            <div className="c4-note" style={{ marginTop: 4 }}>{books.length ? t('ws.scn.books_note') : t('ws.scn.books_empty')}</div>
          </Sec>
          <Sec title={t('ws.scn.links_title')} testid="f60-links">
            <table className="c4-tbl"><thead><tr><th>{t('ws.scn.row')}</th><th>{t('ws.scn.links_code')}</th><th className="n">{t('ws.scn.links_ver')}</th><th>{t('ws.scn.links_state')}</th><th aria-label={tr('ws.au.col_actions')} /></tr></thead>
              <tbody>{links.map((l: any) => (
                <tr key={l.which} data-testid={'f60-link-' + l.which} data-status={l.status}><td><b>{t('ws.scn.w_' + l.which)}</b></td><td className="c4-mono">{l.code || '—'}</td><td className="n c4-mono">{l.ver || '—'}</td>
                  <td>{t('ws.scn.links_' + l.status)}</td>
                  <td>{l.status === 'found' ? <Btn onClick={() => app.projGo(rows.find((p: any) => p.id === l.projectId), l.cutoffId)} data-testid={'f60-link-open-' + l.which}>{t('ws.scn.links_open')}</Btn> : null}</td></tr>))}</tbody></table>
            <div className="c4-note" style={{ marginTop: 4 }}>{t('ws.scn.links_note')}</div>
          </Sec>
          <Sec title={t('ws.scn.gen_title')} testid="f60-gen">
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 12, flexWrap: 'wrap' }}>
              {t('ws.scn.gen_lo')}<Num label={t('ws.scn.gen_lo')} value={fac.lo} step={0.05} width={60} onChange={(v: any) => setFac({ ...fac, lo: v })} testid="f60-fac-lo" />{t('ws.scn.gen_hi')}<Num label={t('ws.scn.gen_hi')} value={fac.hi} step={0.05} width={60} onChange={(v: any) => setFac({ ...fac, hi: v })} testid="f60-fac-hi" />{t('ws.scn.gen_min')}<Num label={t('ws.scn.gen_min')} value={fac.minDur} width={50} onChange={(v: any) => setFac({ ...fac, minDur: v })} />
              <Btn onClick={gen} disabled={ro} data-testid="f60-gen-go">{t('ws.scn.generate')}</Btn></div>
            <div className="c4-note" style={{ marginTop: 4 }}>{t('ws.scn.gen_note')}</div>
          </Sec>
        </>) : null}

        {tab === 'edit' ? (<>
          <Sec title={t('ws.scn.edit_title')} testid="f60-edit">
            {issues.length ? <div className="c4-note c4-bad" data-testid="f60-issues">{t('ws.scn.issues', { list: issues.map((i: any) => i.id + ' ' + (i.kind === 'optAboveMl' ? 'O>ML' : 'P<ML')).join(', ') })}</div> : null}
            <table className="c4-tbl"><thead><tr><th>ID</th><th className="n">{t('ws.scn.w_opt')}</th><th className="n">{t('ws.scn.w_exp')}</th><th className="n">{t('ws.scn.w_pes')}</th><th aria-label={tr('ws.au.col_actions')} /></tr></thead>
              <tbody>{project!.activities.map((a: any) => {
                const done = a.status === 'Complete', cell = (w: any) => {
                  const v = (S as any)[w].durs[a.id], out = (S as any)[w].remove.includes(a.id);
                  return done ? <span className="c4-muted">{a.dur}</span> : <><Num width={56} min={0} value={v == null ? a.dur : v} onChange={(x: any) => put(setDur(project, w, a.id, x), t('ws.scn.edit_dur', { id: a.id, w: t('ws.scn.w_' + w) }))} testid={'f60-d-' + w + '-' + a.id} />
                    <input type="checkbox" title={t('ws.scn.leave_out')} checked={out} onChange={(e: any) => put(removeActivity(project, w, a.id, e.target.checked), t('ws.scn.leave_out'))} data-testid={'f60-out-' + w + '-' + a.id} /></>;
                };
                return <tr key={a.id}><td><b>{a.id}</b> <span className="c4-muted">{a.name}</span></td><td className="n">{cell('opt')}</td><td className="n">{a.dur}</td><td className="n">{cell('pes')}</td><td>{done ? <Chip kind="na">{t('ws.scn.done')}</Chip> : null}</td></tr>;
              })}
                {WHICH.filter((w: any) => w !== 'exp').flatMap((w: any) => (S as any)[w].add.map((a: any) => <tr key={w + a.id} data-testid={'f60-add-' + w + '-' + a.id}><td><b>{a.id}</b> <span className="c4-muted">{a.name}</span></td><td className="n">{w === 'opt' ? a.dur : '—'}</td><td className="n">—</td><td className="n">{w === 'pes' ? a.dur : '—'}</td>
                  <td><Chip kind="warn">{t('ws.scn.only_' + w)}</Chip> <Btn kind="link" onClick={() => put(removeActivity(project, w, a.id, true), t('ws.scn.rm_act'))}>{t('ws.scn.remove')}</Btn></td></tr>))}
              </tbody></table>
          </Sec>
          <Sec title={t('ws.scn.add_title')} testid="f60-addact">
            <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', fontSize: 12 }}>
              <Sel label={t('ws.scn.add_title')} value={which} onChange={setWhich} testid="f60-add-which" options={[{ v: 'opt', label: t('ws.scn.w_opt') }, { v: 'pes', label: t('ws.scn.w_pes') }]} />
              <Txt value={draft.id} onChange={(v: any) => setDraft({ ...draft, id: v })} width={70} placeholder="ID" testid="f60-add-id" /><Txt value={draft.name} onChange={(v: any) => setDraft({ ...draft, name: v })} width={130} placeholder={t('ws.scn.name')} />
              <Num label={tr('ws.au.duration')} value={draft.dur} min={0} width={52} onChange={(v: any) => setDraft({ ...draft, dur: v })} testid="f60-add-dur" /><Txt value={draft.preds} onChange={(v: any) => setDraft({ ...draft, preds: v })} width={100} placeholder={t('ws.scn.preds')} testid="f60-add-preds" />
              <Btn onClick={addAct} disabled={ro} data-testid="f60-add-go">{t('ws.scn.add')}</Btn></div>
          </Sec>
        </>) : null}

        {tab === 'results' ? (<>
          <Sec title={t('ws.scn.res_title')} testid="f60-results">
            <table className="c4-tbl"><thead><tr><th>{t('ws.scn.row')}</th><th className="n">{t('ws.scn.finish_wd')}</th><th>{t('ws.scn.finish_date')}</th><th className="n">{t('ws.scn.cost')}</th><th className="n">{t('ws.scn.cost_vs_ml')}</th><th className="n">{t('ws.scn.acts')}</th></tr></thead>
              <tbody>{['opt', 'exp', 'pes'].map((w: any) => <tr key={w} data-testid={'f60-res-' + w}><td><b>{t('ws.scn.w_' + w)}</b></td><td className="n"><span data-testid={'f60-wd-' + w}>{(three as any)[w].ok ? (three as any)[w].wd : '—'}</span><span className="c4-muted" data-testid={'f60-dwd-' + w}>{dwd(w)}</span></td><td className="c4-mono">{fmtD((three as any)[w])}</td><td className="n">{(three as any)[w].ok ? money(project!.currency, (three as any)[w].cost) : '—'}</td><td className="n" data-testid={'f60-dcost-' + w}>{w === 'exp' || !(three as any)[w].ok || !(three as any).exp.ok ? '' : money(project!.currency, (three as any)[w].cost - (three as any).exp.cost)}</td><td className="n">{(three as any)[w].n}</td></tr>)}</tbody></table>
          </Sec>
          {gs ? (
            <Sec title={t('ws.scn.goal_sum')} testid="f60-goalsum">
              <div data-testid="f60-goalsum-line">{t('ws.scn.goal_sum_line', { code: gs.optLabel, date: fmtD((three as any).opt), wd: gs.optWd })}</div>
              <div className="c4-grid" style={{ marginTop: 6 }}>
                <div><b>{t('ws.scn.gs_time')}</b><div className="c4-mono" data-testid="f60-gs-time">{gs.time.wd} wd · {fmtD((three as any).opt)} &rarr; {fmtD((three as any).exp)}</div></div>
                <div><b>{t('ws.scn.gs_range')}</b><div className="c4-mono" data-testid="f60-gs-range">{gs.range.wd} wd · {fmtD((three as any).exp)} &rarr; {fmtD((three as any).pes)}</div></div>
                <div><b>{t('ws.scn.gs_cost')}</b><div className="c4-mono" data-testid="f60-gs-cost">{money(project!.currency, gs.cost.amount)} · {money(project!.currency, gs.cost.ml)} - {money(project!.currency, gs.cost.opt)}</div></div>
              </div>
            </Sec>) : null}
          {goal && goal.finish ? (
            <Sec title={t('ws.scn.goal', { p: DEFAULT_PROB })} testid="f60-goal">
              <div className="c4-grid">
                <div><b>{t('ws.scn.g_finish')}</b><div className="c4-mono" data-testid="f60-goal-finish">{f2(goal.finish.target)} wd</div><div className="c4-note">{t('ws.scn.g_buffer', { b: f2(goal.finish.buffer), plan: f2(goal.finish.plan) })}</div></div>
                <div><b>{t('ws.scn.g_cost')}</b><div className="c4-mono" data-testid="f60-goal-cost">{money(project!.currency, (goal as any)!.cost.target)}</div><div className="c4-note">{t('ws.scn.g_buffer', { b: money(project!.currency, (goal as any)!.cost.buffer), plan: money(project!.currency, (goal as any)!.cost.plan) })}</div></div>
              </div>
              <div className="c4-note" style={{ marginTop: 4 }}>{t('ws.scn.goal_note')}</div>
            </Sec>) : null}
          <Sec title={t('ws.scn.branch_title')} testid="f60-branch">
            <div className="c4-note">{t('ws.scn.branch_note')}</div>
            <Btn onClick={() => api.open('F61')} data-testid="f60-open-f61">{t('ws.scn.branch_open')}</Btn>
          </Sec>
          <Sec title={t('ws.scn.only_title') + ' · ' + only.length} testid="f60-only">
            {only.length ? only.map((o: any) => <div key={o.id} className="c4-row" data-testid={'f60-only-' + o.id}><b>{o.id}</b><span className="c4-muted">{o.name}</span><span className="c4-grow" />{WHICH.map((w: any) => <Chip key={w} kind={o.in.includes(w) ? 'good' : 'na'}>{t('ws.scn.w_' + w)}</Chip>)}</div>) : <div className="c4-note">{t('ws.scn.only_none')}</div>}
          </Sec>
        </>) : null}
      </div>
    </div>
  );
}
