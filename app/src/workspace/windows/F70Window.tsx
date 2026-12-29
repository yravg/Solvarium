// F70 Command reference: the script commands of seven families with signature cards, the screen that does the same job and a status; and the three
// jobs behind the Could stories, working on the open project: phase copy / update round trip, a typed document sheet applied to the activity table
// with accept / reject, and a reference book applied as one audited, reversible step. A console runs the commands that have a script binding.
import React from 'react';
import { pressable } from '../logic/gridA11y.js';
import { FAMILIES, commands, counts, scriptSnippet, executeCommand, CATALOGUE_SIZE } from '../logic/cmdRef.js';
import { registry, statusCounts } from '../logic/cmdRegistry.js';
import { groupRows, reasonCounts, filterRows, toCsv, whereWhy, runsInConsole, canInsert } from '../logic/cmdPalette.js';
import { phases, copyPhaseAsProject, updatePhaseByProject } from '../logic/phaseOps.js';
import * as DS from '../logic/docSheets.js';
import { bookToDoc } from '../logic/normBooks.js';
import { applyBook, parseBook, auditRecord, updateBookVersion } from '../logic/refBooks.js';
import { useT, useRev, Chip, Btn, Sec, Callout, lead, Tabs, Kpi, download, exportCtx, f70Get, f70Set } from './c07kit.tsx';
import { logAudit } from '../../projects/auditLog.js';
import type { WinWindowProps } from './winApi.ts';

const ST: any = { implemented: 'good', stub: 'warn', unsupported: 'bad' };
const cap: any = (s: any) => s.charAt(0).toUpperCase() + s.slice(1);
const wd: any = (cpm: any, project: any) => (project.defaultCal === 'wd5' && cpm.makespanWd != null ? cpm.makespanWd + ' wd' : cpm.makespan + ' d');

export default function F70Window({ api, props }: WinWindowProps) {
  const t: any = useT(api), rev: any = useRev(api), app: any = api.app;
  const [tab, setTab] = React.useState((props && props.tab) || 'ref');
  const project: any = api.project(), E: any = api.engine();
  let size: any = CATALOGUE_SIZE; try { size = registry().length; } catch { /* the Reference tab shows the fallback notice */ }
  return (
    <div className="c7" data-testid="f70">
      <div className="c7-head"><span className="c7-title">{t('f70_title')}</span><span className="c7-sub">{t('f70_sub', { n: size })}</span><span className="c7-grow" /><Chip kind="info">{t('f70_readonly')}</Chip></div>
      <Tabs tabs={[['ref', t('f70_tab_ref')], ['phase', t('f70_tab_phase')], ['doc', t('f70_tab_doc')], ['book', t('f70_tab_book')], ['console', t('f70_tab_console')]]} value={tab} onChange={setTab} testid="f70-tab" />
      {tab === 'ref' ? <Reference api={api} t={t} size={size} /> : null}
      {tab === 'phase' ? <PhaseTab api={api} t={t} project={project} E={E} rev={rev} /> : null}
      {tab === 'doc' ? <DocTab api={api} t={t} project={project} E={E} rev={rev} /> : null}
      {tab === 'book' ? <BookTab api={api} t={t} project={project} E={E} app={app} rev={rev} book={props && props.book} /> : null}
      {tab === 'console' ? <Console api={api} t={t} project={project} E={E} /> : null}
    </div>
  );
}

// ---------------------------------------------------------------- reference
function Reference({ api, t, size }: any) {
  const [by, setBy] = React.useState('group'), [grp, setGrp] = React.useState('all'), [fam, setFam] = React.useState('phase'), [sel, setSel] = React.useState('PROJDELETEGROUPS#1');
  const [q, setQ] = React.useState(''), [st, setSt] = React.useState(''), [why, setWhy] = React.useState(''), [con, setCon] = React.useState(false), [tryn, setTryn] = React.useState(0);
  // the whole script registry, read after the first paint (the Loading state of the mock); if it cannot be built, the 137 commands of the
  // seven F70 families (ASSUMED fallback to the old catalogue)
  const [reg, setReg] = React.useState<any>(null);
  React.useEffect(() => {
    setReg(null);
    const h: any = setTimeout(() => {
      try { setReg([registry(), false]); } catch (e: any) {
        setReg([commands().map((c: any) => ({ name: c.name, overload: 1, family: c.family, group: c.family, groupLabel: t('f70_fam_' + c.family), signature: c.params, description: c.description, status: c.status, statusNote: '', ui: c.ui, minRole: 'viewer', effect: 'read' })), true]);
      }
    }, 0);
    return () => clearTimeout(h);
  }, [tryn]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!reg) return (
    <div className="c7-main" role="status" aria-busy="true" data-testid="f70-loading"><div className="c7-note">{t('f70_loading', { n: size })}</div>
      {[88, 62, 80, 50].map((w: any, i: any) => <div key={i} className="c7-skel" style={{ width: w + '%' }} />)}</div>);
  const [all, failed] = reg;
  const role: any = api.role ? api.role() : 'admin';
  const featureOk: any = (id: any) => !!(api.app.wsFeature && api.app.wsFeature(id));
  const tabs: any = new Set(['gantt', 'data', 'dash']);
  const sc: any = statusCounts(all), rc: any = reasonCounts(all), n: any = counts();
  const list: any = filterRows(all, { group: by === 'group' ? grp : '', names: by === 'family' ? new Set(commands((fam as any)).map((c: any) => c.name)) : null, status: st, reason: why, q, runnable: con });
  const keyOf: any = (e: any) => e.name + '#' + e.overload, cur: any = all.find((e: any) => keyOf(e) === sel) || list[0]; // a name can occur twice (Spider lists PROJDELETEGROUPS twice)
  const gname: any = (id: any, label: any) => (failed ? label : t('f70_g_' + id));
  const openUi: any = (c: any) => { if (tabs.has(c.ui.feature)) api.goTab(c.ui.feature); else if (c.ui.feature === 'F70') api.toast(t('f70_here')); else api.open(c.ui.feature); };
  const mapped: any = cur && cur.ui && (tabs.has(cur.ui.feature) || cur.ui.feature === 'F70' || featureOk(cur.ui.feature));
  const why1: any = !cur ? '' : !cur.ui ? t('f70_no_screen', { name: cur.name, n: all.filter((e: any) => !e.ui).length }) : !mapped ? t('f70_no_feature', { f: cur.ui.feature }) : '';
  const ins: any = cur && canInsert(cur, role), insWhy: any = !featureOk('F71') ? t('f70_no_f71') : '';
  const copy: any = (text: any, msg: any) => { try { navigator.clipboard.writeText(text).then(() => api.toast(msg), () => api.toast(t('f70_copy_fail'))); } catch (e: any) { api.toast(t('f70_copy_fail')); } };
  const clear: any = () => { setQ(''); setSt(''); setWhy(''); setCon(false); };
  const bars: any = (rows: any) => { const tot = rows.length || 1, c = statusCounts(rows); return { c, a: 100 * c.implemented / tot, b: 100 * c.stub / tot, u: 100 * c.unsupported / tot }; };
  const navBtn: any = (id: any, label: any, rows: any, on: any, click: any, testid: any) => { const b = bars(rows); return (
    <button key={id} type="button" className="c7-nav" aria-selected={on} aria-current={on ? 'true' : 'false'} onClick={click} data-testid={testid}
      title={t('f70_nav_title', { g: label, i: b.c.implemented, s: b.c.stub, u: b.c.unsupported })}>
      <span className="c7-navl"><span className="c7-navt">{label}</span><span className="c7-stk" aria-hidden="true"><i className="a" style={{ width: b.a + '%' }} /><i className="b" style={{ width: b.b + '%' }} /><i className="c" style={{ width: b.u + '%' }} /></span></span><small>{rows.length}</small>
    </button>); };
  const SYM: any = { implemented: '✓', stub: '◐', unsupported: '✕' };
  const chip: any = (s: any, tid: any) => <Chip kind={ST[s]} testid={tid}>{(SYM as any)[s]} {t('f70_st_' + s)}</Chip>;
  return (
    <div className="c7-split" data-testid="f70-ref">
      <nav className="c7-side" aria-label={t('f70_families')} data-testid="f70-families">
        {failed ? null : (
          <>
            <span className="c7-note" style={{ padding: '2px 4px 0' }} aria-hidden="true">{t('f70_groupby')}</span>
            <span className="c7-seg" role="radiogroup" aria-label={t('f70_groupby')}>
              <label><input type="radio" name="f70-by" checked={by === 'group'} onChange={() => setBy('group')} data-testid="f70-by-group" />{t('f70_by_group', { n: groupRows(all).length })}</label>
              <label><input type="radio" name="f70-by" checked={by === 'family'} onChange={() => setBy('family')} data-testid="f70-by-family" />{t('f70_by_family', { n: FAMILIES.length })}</label>
            </span>
          </>)}
        {by === 'group' || failed
          ? <>{navBtn('all', t('f70_all_cmds'), all, grp === 'all', () => setGrp('all'), 'f70-grp-all')}
            {groupRows(all).map((g: any) => navBtn(g.id, gname(g.id, g.label), all.filter((e: any) => e.group === g.id), grp === g.id, () => setGrp(g.id), 'f70-grp-' + g.id))}</>
          : FAMILIES.map((f: any) => <button key={f.id} type="button" className="c7-nav" aria-selected={f.id === fam} onClick={() => setFam(f.id)} data-testid={'f70-fam-' + f.id}>{t('f70_fam_' + f.id)}<small>{n[f.id]}</small></button>)}
        <div className="c7-note" style={{ padding: '8px 9px' }} data-testid="f70-status-counts">{t('f70_counts', { i: sc.implemented, s: sc.stub, u: sc.unsupported })}</div>
      </nav>
      <div className="c7-main">
        {failed ? <Callout kind="bad" testid="f70-failed">{lead(t('f70_failed', { n: all.length }))}<span className="c7-row"><Btn onClick={() => setTryn(tryn + 1)} data-testid="f70-retry">{t('f70_retry')}</Btn><span className="c7-note">{t('f70_fallback')}</span></span></Callout> : null}
        {cur ? (
          <Sec title={t('f70_card')} testid="f70-card" right={<span className="c7-row">{chip(cur.status, 'f70-card-status')}<Chip kind="na" testid="f70-card-role">{t('f70_needs', { r: t('f70_role_' + cur.minRole) })}</Chip><Chip kind="na" testid="f70-card-effect">{t(cur.effect === 'read' ? 'f70_eff_read' : 'f70_eff_write')}</Chip>{runsInConsole(cur) ? <Chip kind="info" testid="f70-card-run">{t('f70_runnable')}</Chip> : null}</span>}>
            <div className="c7-code lt" data-testid="f70-card-sig">{cur.name + '(' + cur.signature + ')'}</div>
            <div style={{ marginTop: 6 }}>{cur.description}</div>
            {cur.statusNote ? <div className="c7-note" style={{ marginTop: 4 }} data-testid="f70-card-note"><b>{t('f70_note')}</b> {cur.statusNote}</div> : null}
            <div className="c7-row"><span className="c7-note">{t('f70_ui')}: <b>{cur.ui ? cur.ui.label + ' (' + cur.ui.feature + ')' : t('f70_none_mapped')}</b></span>
              <Btn onClick={() => openUi(cur)} disabled={!mapped} title={why1 || undefined} data-testid="f70-card-open">{t('f70_open')}</Btn>
              <Btn onClick={() => { const sn = scriptSnippet({ name: cur.name, description: cur.description, params: cur.signature }); api.open('F71', { tab: 'editor', insert: sn.text, insertName: sn.name }); }} disabled={!!insWhy || !ins} title={insWhy || (!ins ? t('f70_locked', { r: t('f70_role_' + cur.minRole) }) : t('f70_insert_n'))} data-testid="f70-card-insert">{t('f70_insert')}</Btn>
              <Btn kind="link" onClick={() => copy(cur.name + '(' + cur.signature + ');', t('f70_copied'))} data-testid="f70-card-copy">{t('f70_copy_call')}</Btn></div>
            {why1 ? <div className="c7-note" data-testid="f70-card-why">{why1}</div> : null}
            {insWhy ? <div className="c7-note" data-testid="f70-card-nof71">{insWhy}</div> : null}
            {!ins ? <Callout kind="warn lock" testid="f70-card-locked">{t('f70_locked_n', { role: cap(t('f70_role_' + role)), need: t('f70_role_' + cur.minRole) })}</Callout> : null}
            {cur.status === 'unsupported' && cur.ui ? <div className="c7-note" data-testid="f70-card-err">{t('f70_unsupported_n', { name: cur.name, ui: cur.ui.label, f: cur.ui.feature })}</div> : null}
          </Sec>
        ) : null}
        <div className="c7-row" role="search"><input type="search" placeholder={t('f70_search_n', { n: all.length })} aria-label={t('f70_search')} value={q} onChange={(e: any) => setQ(e.target.value)} data-testid="f70-search" />
          <span className="c7-seg" role="radiogroup" aria-label={t('f70_status')} data-testid="f70-status-filter">
            {[['', t('f70_all'), all.length], ['implemented', SYM.implemented + ' ' + t('f70_st_implemented'), sc.implemented], ['stub', SYM.stub + ' ' + t('f70_st_stub'), sc.stub], ['unsupported', SYM.unsupported + ' ' + t('f70_st_unsupported'), sc.unsupported]].map(([v, l, c]: any) =>
              <label key={v}><input type="radio" name="f70-st" checked={st === v} onChange={() => { setSt(v); if (v === 'implemented' || v === 'stub') setWhy(''); }} data-testid={'f70-st-' + (v || 'all')} />{l} <small>{c}</small></label>)}
          </span></div>
        <div className="c7-row"><label className="c7-lab inl">{t('f70_reason')}
          <select value={why} disabled={st === 'implemented' || st === 'stub'} title={st === 'implemented' || st === 'stub' ? t('f70_reason_off') : undefined} onChange={(e: any) => setWhy(e.target.value)} aria-label={t('f70_reason_aria')} data-testid="f70-reason"><option value="">{t('f70_any')}</option>
            {['nobinding', 'screen', 'other'].map((k: any) => <option key={k} value={k}>{t('f70_why_' + k) + ' (' + rc[k] + ')'}</option>)}</select></label>
          <label className="c7-chk"><input type="checkbox" checked={con} onChange={(e: any) => setCon(e.target.checked)} data-testid="f70-console-only" /> {t('f70_console_only')}</label>
          <span className="c7-grow" /><span className="c7-note" aria-live="polite" data-testid="f70-shown">{t('f70_shown_of', { n: list.length, m: all.length })}</span>
          <Btn onClick={() => copy(toCsv(list), t('f70_csv_copied', { n: list.length }))} disabled={!list.length} data-testid="f70-copy-csv">{t('f70_copy_csv')}</Btn></div>
        {list.length ? (
          <div className="c7-scroll" style={{ maxHeight: 'none', flex: 1 }}><table className="c7-tbl" data-testid="f70-table"><caption className="c7-vh">{t('f70_table_cap')}</caption>
            <thead><tr><th scope="col">{t('f70_c_cmd')}</th><th scope="col">{t('f70_c_params')}</th><th scope="col">{t('f70_c_group')}</th><th scope="col">{t('f70_c_status')}</th><th scope="col">{t('f70_c_why')}</th></tr></thead>
            <tbody>{list.map((c: any) => <tr key={keyOf(c)} className={'click' + (cur && keyOf(c) === keyOf(cur) ? ' sel' : '')} aria-selected={!!(cur && keyOf(c) === keyOf(cur))} {...pressable(() => setSel(keyOf(c)))} data-testid={'f70-cmd-' + c.name + (c.overload > 1 ? '-' + c.overload : '')}>
              <td className="c7-mono">{c.name}</td><td className="c7-mono c7-note" title={c.signature}>{c.signature || '—'}</td><td className="cut" title={gname(c.group, c.groupLabel)}>{gname(c.group, c.groupLabel)}</td><td>{chip(c.status)}</td><td className="c7-note cut" title={whereWhy(c)}>{whereWhy(c)}</td></tr>)}</tbody></table></div>
        ) : (
          <div data-testid="f70-empty"><Callout kind="info">{t('f70_nomatch', { q: q || '…', n: all.length })}</Callout><div className="c7-row"><Btn onClick={clear} data-testid="f70-clear">{t('f70_clear_all')}</Btn></div></div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- phase round trip
function PhaseTab({ api, t, project, E }: any) {
  const list: any = React.useMemo(() => phases(project), [project]);
  const [phase, setPhase] = React.useState(() => (list.find((p: any) => p.count >= 2 && p.count < project.activities.length) || list[0] || { path: '' }).path);
  const [copy, setCopy] = React.useState<any>(null), [bump, setBump] = React.useState(0), [res, setRes] = React.useState<any>(null);
  const doCopy: any = () => { const r = copyPhaseAsProject(project, phase); setRes(null); setCopy(r.error ? { error: r.error } : { ...r }); setBump(0); };
  const edited: any = copy && copy.project ? (bump ? { ...copy.project, activities: copy.project.activities.map((a: any, i: any) => (i === 0 ? { ...a, dur: Math.max(0, a.dur + bump) } : a)) } : copy.project) : null;
  const doUpdate: any = () => { const r = updatePhaseByProject(project, phase, edited), a = E.solveCPM(project), b = E.solveCPM(r.project); setRes({ ...r, before: a, after: b, same: JSON.stringify(r.project.activities) === JSON.stringify(project.activities) }); };
  const apply: any = () => { const r = api.commit(res.project, t('f70_phase_update', { p: phase })); if (r && r.ok) { api.toast(t('f70_phase_applied')); setRes(null); } };
  return (
    <div className="c7-body" data-testid="f70-phase">
      <Sec title={t('f70_phase_h')}>
        <div className="c7-note">{t('f70_phase_n')}</div>
        <div className="c7-row"><label className="c7-lab">{t('f70_phase')}<select value={phase} onChange={(e: any) => { setPhase(e.target.value); setCopy(null); setRes(null); }} data-testid="f70-phase-sel">{list.map((p: any) => <option key={p.path} value={p.path}>{p.path} ({p.count})</option>)}</select></label>
          <Btn kind="primary" onClick={doCopy} data-testid="f70-phase-copy">PROJCOPYPHASEASPROJ</Btn></div>
        {copy && copy.error ? <div data-testid="f70-phase-error">{copy.error}</div> : null}
        {copy && copy.project ? (
          <>
            <div className="c7-kpis"><Kpi label={t('f70_k_acts')} value={copy.ids.length} testid="f70-phase-acts" /><Kpi label={t('f70_k_links')} value={copy.project.activities.reduce((n: any, a: any) => n + a.preds.length, 0)} testid="f70-phase-links" /><Kpi label={t('f70_k_dropped')} value={copy.dropped.length} testid="f70-phase-dropped" /></div>
            <div className="c7-row"><label className="c7-lab">{t('f70_phase_edit')}<input type="number" value={bump} onChange={(e: any) => { setBump(+e.target.value || 0); setRes(null); }} data-testid="f70-phase-bump" /></label>
              <Btn kind="primary" onClick={doUpdate} data-testid="f70-phase-update">PROJUPDATEPHASEBYPROJ</Btn></div>
          </>
        ) : null}
        {res ? (
          <Sec kind={res.changed.length || res.added.length || res.removed.length ? 'warn' : 'good'} testid="f70-phase-result">
            <div data-testid="f70-phase-counts">{t('f70_phase_counts', { c: res.changed.length, a: res.added.length, r: res.removed.length })}</div>
            <div data-testid="f70-phase-finish">{t('f70_phase_finish', { a: wd(res.before, project), b: wd(res.after, project), same: res.same ? t('f70_identical') : t('f70_differs') })}</div>
            {res.changed.length ? <div className="c7-note">{t('f70_phase_changed')}: {res.changed.join(', ')}</div> : null}
            <div className="c7-row"><Btn onClick={apply} disabled={res.same} data-testid="f70-phase-apply">{t('f70_phase_apply')}</Btn></div>
          </Sec>
        ) : null}
      </Sec>
    </div>
  );
}

// ---------------------------------------------------------------- document sheet
function DocTab({ api, t, project, E }: any) {
  const ext: any = f70Get(api), [code, setCode] = React.useState<any>(null), [cmp, setCmp] = React.useState(''), [formula, setFormula] = React.useState('NEWDUR = ROUND(DUR * 1.10)');
  const [bk, setBk] = React.useState(''), [bkRows, setBkRows] = React.useState<any[]>([]), [bkType, setBkType] = React.useState(''); // REFSELECT: objects of a reference book go into this document
  const [sa, setSa] = React.useState({ code: '', ver: '1', over: false }); // Save As
  const [mail, setMail] = React.useState({ to: '', note: '' }); // Send by e-mail
  const [pick, setPick] = React.useState<any[]>([]); // DOCADDCOLUMNDOC: the chosen columns of the other document, in the order they are added
  const [flt, setFlt] = React.useState({ field: '', op: 'contains', value: '' }), [msg, setMsg] = React.useState<any>(null), [prev, setPrev] = React.useState<any>(null);
  const doc: any = ext.docs.find((d: any) => d.code === code) || ext.docs[0] || null;
  const save: any = (d: any, label: any) => { const docs = ext.docs.some((x: any) => x.code === d.code) ? ext.docs.map((x: any) => (x.code === d.code ? d : x)) : [...ext.docs, d]; f70Set(api, { docs }, label || t('f70_doc_edit')); setCode(d.code); };
  const run: any = (fn: any) => { try { fn(); setMsg(null); } catch (e: any) { setMsg(String(e.message || e)); } };
  const fromActivities: any = () => { const cpm = E.solveCPM(project), start = api.app.day0ISO ? api.app.day0ISO() : '2024-07-15'; const startMap = Object.fromEntries(project.activities.map((a: any) => [a.id, new Date(Date.parse(start + 'T00:00:00Z') + cpm.ES[a.id] * 86400000).toISOString().slice(0, 10)])); save(DS.fromProject(project, { code: 'DUR-REVIEW', start: startMap } as any), t('f70_doc_new')); };
  const vis: any = doc ? DS.visibleRows(doc) : [];
  const fm: any = () => run(() => { const r = DS.runFormula(doc, formula); save(r.doc, t('f70_doc_formula')); setMsg(r.errors.length ? t('f70_doc_ferr', { n: r.errors.length, m: r.errors[0].message }) : null); });
  const preview: any = () => run(() => setPrev(DS.applyPreview(project, doc)));
  const applyNow: any = () => { const r = DS.applyAccepted(project, prev.rows), res = api.commit(r.project, t('f70_doc_apply_l')); if (res && res.ok) { api.toast(t('f70_doc_applied', { n: r.applied })); setPrev(null); } };
  const cmpDoc: any = ext.docs.find((d: any) => d.code === cmp), cmpCols: any = cmpDoc ? cmpDoc.fields.filter((f: any) => f.code !== cmpDoc.key) : [],
    addCols = () => run(() => { const used = new Set(doc.fields.map((f: any) => f.code)); const cols = pick.filter((c: any) => cmpCols.some((f: any) => f.code === c)).map((c: any) => { let n = c, i = 2; while (used.has(n)) n = c + '_' + i++; used.add(n); return { code: c, newCode: n }; }); save(DS.addColumnsFrom(doc, cmpDoc, cols), t('f70_addcols')); setPick([]); }),
    books = api.prefs('F48').get('books', []), bookDoc = (books.find((b: any) => b.code === bk) ? bookToDoc(books.find((b: any) => b.code === bk)) : null), bookTypes = bookDoc && bookDoc.fields.some((f: any) => f.code === 'TYPE') ? [...new Set(bookDoc.rows.map((r: any) => r.TYPE).filter(Boolean))] : [],
    saveAsNow = () => { const r = DS.saveAs(ext.docs, doc, sa.code, sa.ver, sa.over); if (r.error) return setMsg(t('f70_sa_' + r.error)); f70Set(api, { docs: r.docs }, t('f70_sa')); setCode(r.doc.code); setMsg(t('f70_sa_done', { c: r.doc.code, v: r.doc.ver })); },
    addRows = () => run(() => { const r = DS.addRowsFromBook(doc, bookDoc, bkRows); save(r.doc, t('f70_selobj')); setBkRows([]); setMsg(t('f70_selobj_n', { a: r.added, s: r.skipped })); }),
    move = (c: any, d: any) => setPick((p: any) => { const i = p.indexOf(c), j = i + d; if (i < 0 || j < 0 || j >= p.length) return p; const q = [...p]; [q[i], q[j]] = [q[j], q[i]]; return q; }), diff = doc && cmpDoc ? (() => { try { return DS.compareDocs(doc, cmpDoc); } catch { return null; } })() : null;
  return (
    <div className="c7-body" data-testid="f70-doc">
      <Sec title={t('f70_doc_h')} right={<span className="c7-row"><Btn onClick={fromActivities} data-testid="f70-doc-new">{t('f70_doc_from')}</Btn>
        <select value={doc ? doc.code : ''} onChange={(e: any) => { setCode(e.target.value); setPrev(null); }} aria-label={t('f70_doc_pick')} data-testid="f70-doc-sel">{ext.docs.map((d: any) => <option key={d.code} value={d.code}>{d.code} v{d.ver}</option>)}</select></span>}>
        {!doc ? <div className="c7-note" data-testid="f70-doc-none">{t('f70_doc_none')}</div> : (
          <>
            <div className="c7-row"><span className="c7-note">{t('f70_doc_key')}: <b>{doc.key || '-'}</b></span>
              <label className="c7-lab">{t('f70_doc_filter')}<span className="c7-row"><select value={flt.field || doc.fields[0].code} onChange={(e: any) => setFlt({ ...flt, field: e.target.value })} data-testid="f70-flt-field">{doc.fields.map((f: any) => <option key={f.code} value={f.code}>{f.code}</option>)}</select>
                <select value={flt.op} onChange={(e: any) => setFlt({ ...flt, op: e.target.value })} data-testid="f70-flt-op">{['contains', '=', '!=', '>', '<', '>=', '<='].map((o: any) => <option key={o} value={o}>{o}</option>)}</select>
                <input type="text" value={flt.value} onChange={(e: any) => setFlt({ ...flt, value: e.target.value })} data-testid="f70-flt-value" />
                <Btn onClick={() => run(() => save(DS.applyFilter(doc, flt.field || doc.fields[0].code, flt.op, flt.value), t('f70_doc_filter')))} data-testid="f70-flt-apply">{t('f70_apply_filter')}</Btn>
                <Btn onClick={() => run(() => save(DS.clearFilter(doc)))} data-testid="f70-flt-clear">{t('f70_clear')}</Btn><Btn onClick={() => run(() => save(DS.invertFilter(doc)))} data-testid="f70-flt-invert">{t('f70_invert')}</Btn></span></label></div>
            <div className="c7-row"><label className="c7-lab" style={{ flex: 1 }}>{t('f70_doc_formula')}<input type="text" value={formula} onChange={(e: any) => setFormula(e.target.value)} data-testid="f70-formula" /></label><Btn kind="primary" onClick={fm} data-testid="f70-formula-run">{t('f70_run_formula')}</Btn></div>
            {msg ? <div className="c7-note" data-testid="f70-doc-msg">{msg}</div> : null}
            <div className="c7-note" data-testid="f70-doc-rows">{t('f70_doc_rows', { v: vis.length, n: doc.rows.length })}</div>
            <div className="c7-scroll"><table className="c7-tbl" data-testid="f70-doc-table"><thead><tr>{doc.fields.filter((f: any) => !doc.hidden.includes(f.code)).map((f: any) => <th key={f.code}>{f.code} <span className="c7-note">{f.type}</span></th>)}</tr></thead>
              <tbody>{vis.slice(0, 200).map((i: any) => <tr key={i} data-testid={'f70-doc-row-' + doc.rows[i][doc.key]}>{doc.fields.filter((f: any) => !doc.hidden.includes(f.code)).map((f: any) => <td key={f.code} className={f.type === 'NUM' ? 'n' : ''}>{String(doc.rows[i][f.code] ?? '')}</td>)}</tr>)}</tbody></table></div>
            <div className="c7-row"><label className="c7-lab">{t('f70_doc_cmp')}<select value={cmp} onChange={(e: any) => setCmp(e.target.value)} data-testid="f70-cmp-sel"><option value="">-</option>{ext.docs.filter((d: any) => d.code !== doc.code).map((d: any) => <option key={d.code} value={d.code}>{d.code}</option>)}</select></label>
              {diff ? <span data-testid="f70-cmp-result">{t('f70_cmp_line', { c: diff.rows, a: diff.added.length, r: diff.removed.length })}</span> : null}
              {diff && cmpDoc ? <Btn onClick={() => run(() => save(DS.mergeDocs(doc, cmpDoc).doc, t('f70_doc_merge')))} data-testid="f70-merge">{t('f70_merge')}</Btn> : null}</div>
            {cmpDoc ? (
              <div data-testid="f70-addcols"><b>{t('f70_addcols')}</b>
                <div className="c7-row">{cmpCols.map((f: any) => <label key={f.code} className="c7-chk"><input type="checkbox" checked={pick.includes(f.code)} onChange={(e: any) => setPick((p: any) => (e.target.checked ? [...p, f.code] : p.filter((x: any) => x !== f.code)))} data-testid={'f70-addcol-' + f.code} />{f.code}</label>)}</div>
                <div className="c7-row">{pick.map((c: any, i: any) => <span key={c} className="c7-row" data-testid={'f70-addcol-order-' + i}>{c}
                  <Btn onClick={() => move(c, -1)} disabled={i === 0} aria-label={t('f70_up', { c })} data-testid={'f70-addcol-up-' + c}>{'↑'}</Btn>
                  <Btn onClick={() => move(c, 1)} disabled={i === pick.length - 1} aria-label={t('f70_down', { c })} data-testid={'f70-addcol-down-' + c}>{'↓'}</Btn></span>)}
                  <Btn kind="primary" onClick={addCols} disabled={!pick.length} data-testid="f70-addcol-go">{t('f70_addcols_go', { n: pick.length })}</Btn></div>
              </div>) : null}
            <div data-testid="f70-selobj"><b>{t('f70_selobj')}</b>
              <div className="c7-row"><select value={bk} onChange={(e: any) => { setBk(e.target.value); setBkRows([]); setBkType(''); }} aria-label={t('f70_selobj_book')} data-testid="f70-selobj-book"><option value="">-</option>{books.map((b: any) => <option key={b.code} value={b.code}>{b.code}</option>)}</select>
                {bookTypes.length ? <><select value={bkType} onChange={(e: any) => setBkType(e.target.value)} aria-label={t('f70_selobj_type')} data-testid="f70-selobj-type"><option value="">-</option>{bookTypes.map((x: any) => <option key={x} value={x}>{x}</option>)}</select>
                  <Btn onClick={() => setBkRows(bookDoc.rows.map((r: any, i: any) => (r.TYPE === bkType ? i : -1)).filter((i: any) => i >= 0))} disabled={!bkType} data-testid="f70-selobj-bytype">{t('f70_selobj_bytype')}</Btn></> : null}
                {bookDoc ? <Btn onClick={() => setBkRows(bookDoc.rows.map((_: any, i: any) => i))} data-testid="f70-selobj-all">{t('f70_selobj_all')}</Btn> : null}</div>
              {bookDoc ? <div className="c7-row">{bookDoc.rows.slice(0, 60).map((r: any, i: any) => <label key={i} className="c7-chk"><input type="checkbox" checked={bkRows.includes(i)} onChange={(e: any) => setBkRows((p: any) => (e.target.checked ? [...p, i] : p.filter((x: any) => x !== i)))} data-testid={'f70-selobj-row-' + i} />{String(r[bookDoc.key] ?? i + 1)}</label>)}
                <Btn kind="primary" onClick={addRows} disabled={!bkRows.length} data-testid="f70-selobj-go">{t('f70_selobj_go', { n: bkRows.length })}</Btn></div> : null}
            </div>
            <div className="c7-row"><Btn kind="primary" onClick={preview} data-testid="f70-doc-preview">{t('f70_doc_preview')}</Btn>
              <Btn onClick={() => download(api, doc.code + '.csv', new TextEncoder().encode(DS.exportDoc(doc, 'csv')), 'text/csv')} data-testid="f70-doc-export">{t('f70_doc_export')}</Btn>
              <Btn onClick={() => api.open('F103', { source: 'doc:' + doc.code })} data-testid="f70-doc-transfer">{api.t('ws.dt.open')}</Btn></div>
            <div className="c7-row" data-testid="f70-mail"><b>{t('f70_mail')}</b>
              <input type="email" value={mail.to} onChange={(e: any) => setMail((m: any) => ({ ...m, to: e.target.value }))} placeholder={t('f70_mail_to')} aria-label={t('f70_mail_to')} data-testid="f70-mail-to" style={{ width: 170 }} />
              <input value={mail.note} onChange={(e: any) => setMail((m: any) => ({ ...m, note: e.target.value }))} placeholder={t('f70_mail_note')} aria-label={t('f70_mail_note')} data-testid="f70-mail-note" style={{ width: 200 }} />
              <a className="c7-btn" href={DS.mailto(doc, mail.note, mail.to)} data-testid="f70-mail-go">{t('f70_mail_go')}</a>
              <span className="c7-note" data-testid="f70-mail-hint">{t('f70_mail_hint')}</span></div>
            <div className="c7-row" data-testid="f70-saveas"><b>{t('f70_sa')}</b>
              <input value={sa.code} onChange={(e: any) => setSa((s: any) => ({ ...s, code: e.target.value }))} placeholder={t('f70_sa_code')} aria-label={t('f70_sa_code')} data-testid="f70-sa-code" style={{ width: 110 }} />
              <input value={sa.ver} onChange={(e: any) => setSa((s: any) => ({ ...s, ver: e.target.value }))} aria-label={t('f70_sa_ver')} data-testid="f70-sa-ver" style={{ width: 60 }} />
              <label className="c7-chk"><input type="checkbox" checked={sa.over} onChange={(e: any) => setSa((s: any) => ({ ...s, over: e.target.checked }))} data-testid="f70-sa-over" /> {t('f70_sa_over')}</label>
              <Btn onClick={saveAsNow} disabled={!sa.code.trim()} data-testid="f70-sa-go">{t('f70_sa')}</Btn></div>
          </>
        )}
      </Sec>
      {prev ? (
        <Sec title={t('f70_apply_h')} testid="f70-apply" kind="warn">
          <div className="c7-note" data-testid="f70-apply-n">{t('f70_apply_n', { n: prev.rows.length, o: prev.outsideFilter })}</div>
          <div className="c7-scroll"><table className="c7-tbl"><thead><tr><th>ID</th><th>{t('f70_c_field')}</th><th className="n">{t('f70_c_before')}</th><th className="n">{t('f70_c_after')}</th><th>{t('f70_c_decision')}</th></tr></thead>
            <tbody>{prev.rows.map((r: any, i: any) => <tr key={r.id + r.field} data-testid={'f70-apply-' + r.id + '-' + r.field}><td className="c7-mono">{r.id}</td><td>{r.field}</td><td className="n">{String(r.before)}</td><td className="n">{String(r.after)}</td>
              <td><select value={r.decision} onChange={(e: any) => setPrev({ ...prev, rows: prev.rows.map((x: any, j: any) => (j === i ? { ...x, decision: e.target.value } : x)) })} aria-label={t('f70_c_decision')} data-testid={'f70-dec-' + r.id}><option value="accept">{t('f70_accept')}</option><option value="skip">{t('f70_reject')}</option></select></td></tr>)}</tbody></table></div>
          <div className="c7-row"><Btn onClick={() => setPrev({ ...prev, rows: prev.rows.map((r: any) => ({ ...r, decision: 'skip' })) })} data-testid="f70-reject-all">{t('f70_reject_all')}</Btn>
            <Btn kind="primary" disabled={!prev.rows.some((r: any) => r.decision === 'accept')} onClick={applyNow} data-testid="f70-apply-go">{t('f70_apply_go', { n: prev.rows.filter((r: any) => r.decision === 'accept').length })}</Btn></div>
        </Sec>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------- reference book
function BookTab({ api, t, project, E, app, book }: any) {
  const first: any = (project.activities.find((a: any) => a.wbs) || {}).wbs || '';
  const sample: any = JSON.stringify({ code: 'RIV-NORMS', version: '3', name: 'Norms', rules: [{ wbs: first.split(' / ')[0], field: 'dur', op: 'mul', value: 1.1, label: 'norm' }] }, null, 1);
  const ext: any = f70Get(api), [text, setText] = React.useState(book || (ext.books[0] ? JSON.stringify(ext.books[0], null, 1) : sample)), [res, setRes] = React.useState<any>(null), [problems, setProblems] = React.useState<any[]>([]);
  const apply: any = () => {
    const { book, problems: pr } = parseBook(text); setProblems(pr);
    if (pr.length) { setRes(null); return; }
    const r: any = applyBook(project, book), a: any = E.solveCPM(project), b: any = E.solveCPM(r.project);
    if (!r.changes.length) { setRes({ none: true, book }); return; }
    const rec: any = auditRecord(ext.audit, ({ command: 'PROJAPPLYREF ' + book.code, book, changes: r.changes, hash: r.hash, before: wd(a, project), after: wd(b, project) } as any));
    const done: any = api.commit({ ...r.project, ext: { ...(r.project.ext || {}), F70: { ...f70Get(api), books: [book, ...f70Get(api).books.filter((x: any) => x.code !== book.code)], audit: [rec, ...f70Get(api).audit] } } }, t('f70_book_apply_l', { c: book.code }));
    if (done && done.ok) { try { logAudit('refbook', { subject: book.code, message: rec.command }); } catch { /* audit log unavailable */ } setRes({ book, r, rec, before: wd(a, project), after: wd(b, project) }); }
    else setProblems([(done && done.error) || t('f70_book_fail')]);
  };
  const [upd, setUpd] = React.useState<any>(null);
  const updateVersion: any = () => {
    const { book, problems: pr } = parseBook(text); setProblems(pr); setUpd(null);
    if (pr.length) return;
    const r: any = updateBookVersion(f70Get(api).books, book);
    if (!r.ok) { setProblems([r.error]); return; }
    f70Set(api, { books: r.books }, t('f70_book_update_l', { c: r.book.code, v: r.to }));
    setText(JSON.stringify(r.book, null, 1)); setRes(null); setUpd(r);
  };
  const audit: any = ext.audit;
  return (
    <div className="c7-body" data-testid="f70-book">
      <Sec title={t('f70_book_h')}>
        <div className="c7-note">{t('f70_book_n')}</div>
        <textarea rows={9} value={text} onChange={(e: any) => setText(e.target.value)} aria-label={t('f70_book_h')} data-testid="f70-book-text" />
        <div className="c7-row"><Btn kind="primary" onClick={apply} data-testid="f70-book-apply">PROJAPPLYREF</Btn><Btn onClick={updateVersion} data-testid="f70-book-update">{t('f70_book_update')}</Btn></div>
        {upd ? <div className="c7-note" data-testid="f70-book-updated">{t('f70_book_updated', { c: upd.book.code, from: upd.from || '-', to: upd.to, a: upd.diff.added.length, ch: upd.diff.changed.length, r: upd.diff.removed.length })}</div> : null}
        {problems.length ? <Sec kind="bad" testid="f70-book-gate" title={t('f70_gate_failed')}><ul className="c7-list">{problems.map((p: any, i: any) => <li key={i}>{p}</li>)}</ul></Sec> : null}
        {res && res.none ? <div className="c7-note" data-testid="f70-book-none">{t('f70_book_none')}</div> : null}
        {res && res.r ? (
          <Sec kind="good" testid="f70-book-result" title={t('f70_book_result', { c: res.book.code, v: res.book.version || '1' })}>
            <div data-testid="f70-book-line">{t('f70_book_line', { n: res.r.changes.length, a: res.before, b: res.after })}</div>
            <div className="c7-scroll"><table className="c7-tbl" data-testid="f70-book-diff"><thead><tr><th>ID</th><th>{t('f70_c_field')}</th><th className="n">{t('f70_c_before')}</th><th className="n">{t('f70_c_after')}</th><th>{t('f70_c_rule')}</th></tr></thead>
              <tbody>{res.r.changes.map((c: any) => <tr key={c.id} data-testid={'f70-book-row-' + c.id}><td className="c7-mono">{c.id}</td><td>{c.field}</td><td className="n">{c.before}</td><td className="n">{c.after}</td><td>{c.rule}</td></tr>)}</tbody></table></div>
            <div className="c7-note" data-testid="f70-book-audit">{t('f70_audit', { id: res.rec.id, at: res.rec.at, cmd: res.rec.command, a: res.rec.hash[0], b: res.rec.hash[1] })}</div>
            <div className="c7-row"><Btn onClick={() => { app.undo(); setRes(null); }} data-testid="f70-book-undo">{t('f70_undo_apply')}</Btn></div>
          </Sec>
        ) : null}
      </Sec>
      {audit.length ? <Sec title={t('f70_audit_h', { n: audit.length })} testid="f70-audit-list"><table className="c7-tbl"><tbody>{audit.slice(0, 20).map((a: any) => <tr key={a.id}><td>#{a.id}</td><td>{a.at}</td><td className="c7-mono">{a.command}</td><td>{a.book}</td><td className="n">{a.changes}</td><td className="c7-mono">{a.hash[0]} → {a.hash[1]}</td></tr>)}</tbody></table></Sec> : null}
    </div>
  );
}

// ---------------------------------------------------------------- console
function Console({ api, t, project, E }: any) {
  const st: any = React.useRef(null), [line, setLine] = React.useState('PROJTABJSONEXPORT(activities)'), [log, setLog] = React.useState<any[]>([]), [pending, setPending] = React.useState<any>(null);
  const parse: any = (s: any) => { const m = /^\s*([A-Za-z0-9_]+)\s*(?:\(([\s\S]*)\))?\s*$/.exec(s) || /^\s*([A-Za-z0-9_]+)\s+([\s\S]*)$/.exec(s); if (!m) return null; return { name: m[1], args: (m[2] || '').split(',').map((x: any) => x.trim()).filter((x: any) => x !== '') }; };
  const exec: any = () => {
    const p: any = parse(line); if (!p) { setLog((l: any) => [...l, { line, out: t('f70_con_syntax'), ok: false }]); return; }
    const ctx: any = exportCtx(api, { state: st.current }); const r = executeCommand(p.name, p.args, ctx); st.current = ctx.state;
    let out: any = r.ok ? 'OK' : r.error;
    if (r.ok) { const bits = []; if (r.files) { r.files.forEach((f: any) => { download(api, f.name, f.bytes); bits.push(f.name); }); } if (r.project) { setPending(r.project); bits.push(t('f70_con_project')); } for (const k of ['changed', 'added', 'removed']) if (r[k]) bits.push(k + ' ' + (r[k].length ?? r[k])); if (r.activities != null) bits.push(r.activities + ' activities'); if (r.applied != null) bits.push('applied ' + r.applied); if (r.doc) bits.push('doc ' + r.doc.code + ' (' + r.doc.rows.length + ' rows)'); if (r.warnings && r.warnings.length) bits.push(r.warnings.join('; ')); if (bits.length) out = 'OK: ' + bits.join(', '); }
    setLog((l: any) => [...l, { line, out, ok: r.ok }]);
  };
  const applyPending: any = () => { const r = api.commit(pending, t('f70_con_apply')); if (r && r.ok) { setPending(null); api.toast(t('f70_con_applied')); } };
  return (
    <div className="c7-body" data-testid="f70-console">
      <Sec title={t('f70_con_h')}>
        <div className="c7-note">{t('f70_con_n')}</div>
        <div className="c7-row"><input type="text" style={{ flex: 1, fontFamily: 'var(--font-mono, monospace)' }} value={line} onChange={(e: any) => setLine(e.target.value)} onKeyDown={(e: any) => { if (e.key === 'Enter') exec(); }} aria-label={t('f70_con_h')} data-testid="f70-con-line" /><Btn kind="primary" onClick={exec} data-testid="f70-con-run">{t('f70_con_run')}</Btn>
          {pending ? <Btn onClick={applyPending} data-testid="f70-con-apply">{t('f70_con_apply')}</Btn> : null}</div>
        <div className="c7-code" data-testid="f70-con-log" style={{ minHeight: 120 }}>{log.map((l: any, i: any) => <div key={i}>{'> ' + l.line + '\n' + (l.ok ? '' : '! ') + l.out}</div>)}</div>
      </Sec>
    </div>
  );
}
