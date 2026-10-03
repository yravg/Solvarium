// F70 Command reference: the script commands of seven families with signature cards, the screen that does the same job and a status; and the three
// jobs behind the Could stories, working on the open project: phase copy / update round trip, a typed document sheet applied to the activity table
// with accept / reject, and a reference book applied as one audited, reversible step. A console runs the commands that have a script binding.
import React from 'react';
import { FAMILIES, commands, counts, statusCounts, signature, scriptSnippet, executeCommand, CATALOGUE_SIZE } from '../logic/cmdRef.js';
import { phases, copyPhaseAsProject, updatePhaseByProject } from '../logic/phaseOps.js';
import * as DS from '../logic/docSheets.js';
import { applyBook, parseBook, auditRecord, updateBookVersion } from '../logic/refBooks.js';
import { useT, useRev, Chip, Btn, Sec, Tabs, Kpi, download, exportCtx, f70Get, f70Set } from './c07kit.jsx';
import { logAudit } from '../../projects/auditLog.js';

const ST = { implemented: 'good', stub: 'warn', unsupported: 'bad' };
const wd = (cpm, project) => (project.defaultCal === 'wd5' && cpm.makespanWd != null ? cpm.makespanWd + ' wd' : cpm.makespan + ' d');

export default function F70Window({ api, props }) {
  const t = useT(api), rev = useRev(api), app = api.app;
  const [tab, setTab] = React.useState((props && props.tab) || 'ref');
  const project = api.project(), E = api.engine();
  return (
    <div className="c7" data-testid="f70">
      <div className="c7-head"><span className="c7-title">{t('f70_title')}</span><span className="c7-sub">{t('f70_sub', { n: CATALOGUE_SIZE })}</span><span className="c7-grow" /><Chip kind="info">{t('f70_readonly')}</Chip></div>
      <Tabs tabs={[['ref', t('f70_tab_ref')], ['phase', t('f70_tab_phase')], ['doc', t('f70_tab_doc')], ['book', t('f70_tab_book')], ['console', t('f70_tab_console')]]} value={tab} onChange={setTab} testid="f70-tab" />
      {tab === 'ref' ? <Reference api={api} t={t} /> : null}
      {tab === 'phase' ? <PhaseTab api={api} t={t} project={project} E={E} rev={rev} /> : null}
      {tab === 'doc' ? <DocTab api={api} t={t} project={project} E={E} rev={rev} /> : null}
      {tab === 'book' ? <BookTab api={api} t={t} project={project} E={E} app={app} rev={rev} book={props && props.book} /> : null}
      {tab === 'console' ? <Console api={api} t={t} project={project} E={E} /> : null}
    </div>
  );
}

// ---------------------------------------------------------------- reference
function Reference({ api, t }) {
  const [fam, setFam] = React.useState('phase'), [sel, setSel] = React.useState('PROJCOPYPHASEASPROJ'), [q, setQ] = React.useState(''), [st, setSt] = React.useState('');
  const n = counts(), sc = statusCounts();
  const list = commands(fam).filter(c => (!q || (c.name + ' ' + c.description).toLowerCase().includes(q.toLowerCase())) && (!st || c.status === st));
  const cur = commands().find(c => c.name === sel) || list[0];
  const featureOk = (id) => !!(api.app.wsFeature && api.app.wsFeature(id));
  const tabs = new Set(['gantt', 'data', 'dash']);
  const openUi = (c) => { if (tabs.has(c.ui.feature)) api.goTab(c.ui.feature); else if (c.ui.feature === 'F70') api.toast(t('f70_here')); else api.open(c.ui.feature); };
  return (
    <div className="c7-split" data-testid="f70-ref">
      <nav className="c7-side" aria-label={t('f70_families')} data-testid="f70-families">
        {FAMILIES.map(f => <button key={f.id} type="button" className="c7-nav" aria-selected={f.id === fam} onClick={() => setFam(f.id)} data-testid={'f70-fam-' + f.id}>{t('f70_fam_' + f.id)}<small>{n[f.id]}</small></button>)}
        <div className="c7-note" style={{ padding: '8px 9px' }} data-testid="f70-status-counts">{t('f70_counts', { i: sc.implemented, s: sc.stub, u: sc.unsupported })}</div>
      </nav>
      <div className="c7-main">
        {cur ? (
          <Sec title={t('f70_card')} testid="f70-card" right={<span className="c7-row"><Chip kind={ST[cur.status]} testid="f70-card-status">{t('f70_st_' + cur.status)}</Chip>{cur.runnable ? <Chip kind="info" testid="f70-card-run">{t('f70_runnable')}</Chip> : null}</span>}>
            <div className="c7-code" data-testid="f70-card-sig">{signature(cur)}</div>
            <div style={{ marginTop: 6 }}>{cur.description}</div>
            <div className="c7-row"><span className="c7-note">{t('f70_ui')}: <b>{cur.ui.label}</b> ({cur.ui.feature})</span>
              <Btn onClick={() => openUi(cur)} disabled={!(tabs.has(cur.ui.feature) || cur.ui.feature === 'F70' || featureOk(cur.ui.feature))} data-testid="f70-card-open">{tabs.has(cur.ui.feature) || cur.ui.feature === 'F70' || featureOk(cur.ui.feature) ? t('f70_open') : t('f70_planned')}</Btn></div>
            <div className="c7-row"><Btn onClick={() => { const sn = scriptSnippet(cur); api.open('F71', { tab: 'editor', insert: sn.text, insertName: sn.name }); }} disabled={!featureOk('F71')} data-testid="f70-card-insert">{t('f70_insert')}</Btn><span className="c7-note">{t('f70_insert_n')}</span></div>
            {cur.status === 'unsupported' ? <div className="c7-note" data-testid="f70-card-err">{t('f70_unsupported_n', { name: cur.name, ui: cur.ui.label, f: cur.ui.feature })}</div> : null}
          </Sec>
        ) : null}
        <div className="c7-row"><input type="search" placeholder={t('f70_search')} value={q} onChange={e => setQ(e.target.value)} data-testid="f70-search" />
          <select value={st} onChange={e => setSt(e.target.value)} data-testid="f70-status-filter" aria-label={t('f70_status')}><option value="">{t('f70_all')}</option><option value="implemented">{t('f70_st_implemented')}</option><option value="stub">{t('f70_st_stub')}</option><option value="unsupported">{t('f70_st_unsupported')}</option></select>
          <span className="c7-note" data-testid="f70-shown">{t('f70_shown', { n: list.length })}</span></div>
        <div className="c7-scroll" style={{ maxHeight: 'none', flex: 1 }}><table className="c7-tbl" data-testid="f70-table"><thead><tr><th>{t('f70_c_cmd')}</th><th>{t('f70_c_params')}</th><th>{t('f70_c_ui')}</th><th>{t('f70_c_status')}</th></tr></thead>
          <tbody>{list.map(c => <tr key={c.name} className={'click' + (cur && c.name === cur.name ? ' sel' : '')} onClick={() => setSel(c.name)} data-testid={'f70-cmd-' + c.name}><td className="c7-mono">{c.name}</td><td className="c7-mono c7-note">{c.params}</td><td>{c.ui.label} <span className="c7-note">{c.ui.feature}</span></td><td><Chip kind={ST[c.status]}>{t('f70_st_' + c.status)}</Chip></td></tr>)}</tbody></table></div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- phase round trip
function PhaseTab({ api, t, project, E }) {
  const list = React.useMemo(() => phases(project), [project]);
  const [phase, setPhase] = React.useState(() => (list.find(p => p.count >= 2 && p.count < project.activities.length) || list[0] || { path: '' }).path);
  const [copy, setCopy] = React.useState(null), [bump, setBump] = React.useState(0), [res, setRes] = React.useState(null);
  const doCopy = () => { const r = copyPhaseAsProject(project, phase); setRes(null); setCopy(r.error ? { error: r.error } : { ...r }); setBump(0); };
  const edited = copy && copy.project ? (bump ? { ...copy.project, activities: copy.project.activities.map((a, i) => (i === 0 ? { ...a, dur: Math.max(0, a.dur + bump) } : a)) } : copy.project) : null;
  const doUpdate = () => { const r = updatePhaseByProject(project, phase, edited), a = E.solveCPM(project), b = E.solveCPM(r.project); setRes({ ...r, before: a, after: b, same: JSON.stringify(r.project.activities) === JSON.stringify(project.activities) }); };
  const apply = () => { const r = api.commit(res.project, t('f70_phase_update', { p: phase })); if (r && r.ok) { api.toast(t('f70_phase_applied')); setRes(null); } };
  return (
    <div className="c7-body" data-testid="f70-phase">
      <Sec title={t('f70_phase_h')}>
        <div className="c7-note">{t('f70_phase_n')}</div>
        <div className="c7-row"><label className="c7-lab">{t('f70_phase')}<select value={phase} onChange={e => { setPhase(e.target.value); setCopy(null); setRes(null); }} data-testid="f70-phase-sel">{list.map(p => <option key={p.path} value={p.path}>{p.path} ({p.count})</option>)}</select></label>
          <Btn kind="primary" onClick={doCopy} data-testid="f70-phase-copy">PROJCOPYPHASEASPROJ</Btn></div>
        {copy && copy.error ? <div data-testid="f70-phase-error">{copy.error}</div> : null}
        {copy && copy.project ? (
          <>
            <div className="c7-kpis"><Kpi label={t('f70_k_acts')} value={copy.ids.length} testid="f70-phase-acts" /><Kpi label={t('f70_k_links')} value={copy.project.activities.reduce((n, a) => n + a.preds.length, 0)} testid="f70-phase-links" /><Kpi label={t('f70_k_dropped')} value={copy.dropped.length} testid="f70-phase-dropped" /></div>
            <div className="c7-row"><label className="c7-lab">{t('f70_phase_edit')}<input type="number" value={bump} onChange={e => { setBump(+e.target.value || 0); setRes(null); }} data-testid="f70-phase-bump" /></label>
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
function DocTab({ api, t, project, E }) {
  const ext = f70Get(api), [code, setCode] = React.useState(null), [cmp, setCmp] = React.useState(''), [formula, setFormula] = React.useState('NEWDUR = ROUND(DUR * 1.10)');
  const [flt, setFlt] = React.useState({ field: '', op: 'contains', value: '' }), [msg, setMsg] = React.useState(null), [prev, setPrev] = React.useState(null);
  const doc = ext.docs.find(d => d.code === code) || ext.docs[0] || null;
  const save = (d, label) => { const docs = ext.docs.some(x => x.code === d.code) ? ext.docs.map(x => (x.code === d.code ? d : x)) : [...ext.docs, d]; f70Set(api, { docs }, label || t('f70_doc_edit')); setCode(d.code); };
  const run = (fn) => { try { fn(); setMsg(null); } catch (e) { setMsg(String(e.message || e)); } };
  const fromActivities = () => { const cpm = E.solveCPM(project), start = api.app.day0ISO ? api.app.day0ISO() : '2024-07-15'; const startMap = Object.fromEntries(project.activities.map(a => [a.id, new Date(Date.parse(start + 'T00:00:00Z') + cpm.ES[a.id] * 86400000).toISOString().slice(0, 10)])); save(DS.fromProject(project, { code: 'DUR-REVIEW', start: startMap }), t('f70_doc_new')); };
  const vis = doc ? DS.visibleRows(doc) : [];
  const fm = () => run(() => { const r = DS.runFormula(doc, formula); save(r.doc, t('f70_doc_formula')); setMsg(r.errors.length ? t('f70_doc_ferr', { n: r.errors.length, m: r.errors[0].message }) : null); });
  const preview = () => run(() => setPrev(DS.applyPreview(project, doc)));
  const applyNow = () => { const r = DS.applyAccepted(project, prev.rows), res = api.commit(r.project, t('f70_doc_apply_l')); if (res && res.ok) { api.toast(t('f70_doc_applied', { n: r.applied })); setPrev(null); } };
  const cmpDoc = ext.docs.find(d => d.code === cmp), diff = doc && cmpDoc ? (() => { try { return DS.compareDocs(doc, cmpDoc); } catch { return null; } })() : null;
  return (
    <div className="c7-body" data-testid="f70-doc">
      <Sec title={t('f70_doc_h')} right={<span className="c7-row"><Btn onClick={fromActivities} data-testid="f70-doc-new">{t('f70_doc_from')}</Btn>
        <select value={doc ? doc.code : ''} onChange={e => { setCode(e.target.value); setPrev(null); }} aria-label={t('f70_doc_pick')} data-testid="f70-doc-sel">{ext.docs.map(d => <option key={d.code} value={d.code}>{d.code} v{d.ver}</option>)}</select></span>}>
        {!doc ? <div className="c7-note" data-testid="f70-doc-none">{t('f70_doc_none')}</div> : (
          <>
            <div className="c7-row"><span className="c7-note">{t('f70_doc_key')}: <b>{doc.key || '-'}</b></span>
              <label className="c7-lab">{t('f70_doc_filter')}<span className="c7-row"><select value={flt.field || doc.fields[0].code} onChange={e => setFlt({ ...flt, field: e.target.value })} data-testid="f70-flt-field">{doc.fields.map(f => <option key={f.code} value={f.code}>{f.code}</option>)}</select>
                <select value={flt.op} onChange={e => setFlt({ ...flt, op: e.target.value })} data-testid="f70-flt-op">{['contains', '=', '!=', '>', '<', '>=', '<='].map(o => <option key={o} value={o}>{o}</option>)}</select>
                <input type="text" value={flt.value} onChange={e => setFlt({ ...flt, value: e.target.value })} data-testid="f70-flt-value" />
                <Btn onClick={() => run(() => save(DS.applyFilter(doc, flt.field || doc.fields[0].code, flt.op, flt.value), t('f70_doc_filter')))} data-testid="f70-flt-apply">{t('f70_apply_filter')}</Btn>
                <Btn onClick={() => run(() => save(DS.clearFilter(doc)))} data-testid="f70-flt-clear">{t('f70_clear')}</Btn><Btn onClick={() => run(() => save(DS.invertFilter(doc)))} data-testid="f70-flt-invert">{t('f70_invert')}</Btn></span></label></div>
            <div className="c7-row"><label className="c7-lab" style={{ flex: 1 }}>{t('f70_doc_formula')}<input type="text" value={formula} onChange={e => setFormula(e.target.value)} data-testid="f70-formula" /></label><Btn kind="primary" onClick={fm} data-testid="f70-formula-run">{t('f70_run_formula')}</Btn></div>
            {msg ? <div className="c7-note" data-testid="f70-doc-msg">{msg}</div> : null}
            <div className="c7-note" data-testid="f70-doc-rows">{t('f70_doc_rows', { v: vis.length, n: doc.rows.length })}</div>
            <div className="c7-scroll"><table className="c7-tbl" data-testid="f70-doc-table"><thead><tr>{doc.fields.filter(f => !doc.hidden.includes(f.code)).map(f => <th key={f.code}>{f.code} <span className="c7-note">{f.type}</span></th>)}</tr></thead>
              <tbody>{vis.slice(0, 200).map(i => <tr key={i} data-testid={'f70-doc-row-' + doc.rows[i][doc.key]}>{doc.fields.filter(f => !doc.hidden.includes(f.code)).map(f => <td key={f.code} className={f.type === 'NUM' ? 'n' : ''}>{String(doc.rows[i][f.code] ?? '')}</td>)}</tr>)}</tbody></table></div>
            <div className="c7-row"><label className="c7-lab">{t('f70_doc_cmp')}<select value={cmp} onChange={e => setCmp(e.target.value)} data-testid="f70-cmp-sel"><option value="">-</option>{ext.docs.filter(d => d.code !== doc.code).map(d => <option key={d.code} value={d.code}>{d.code}</option>)}</select></label>
              {diff ? <span data-testid="f70-cmp-result">{t('f70_cmp_line', { c: diff.rows, a: diff.added.length, r: diff.removed.length })}</span> : null}
              {diff && cmpDoc ? <Btn onClick={() => run(() => save(DS.mergeDocs(doc, cmpDoc).doc, t('f70_doc_merge')))} data-testid="f70-merge">{t('f70_merge')}</Btn> : null}</div>
            <div className="c7-row"><Btn kind="primary" onClick={preview} data-testid="f70-doc-preview">{t('f70_doc_preview')}</Btn>
              <Btn onClick={() => download(api, doc.code + '.csv', new TextEncoder().encode(DS.exportDoc(doc, 'csv')), 'text/csv')} data-testid="f70-doc-export">{t('f70_doc_export')}</Btn></div>
          </>
        )}
      </Sec>
      {prev ? (
        <Sec title={t('f70_apply_h')} testid="f70-apply" kind="warn">
          <div className="c7-note" data-testid="f70-apply-n">{t('f70_apply_n', { n: prev.rows.length, o: prev.outsideFilter })}</div>
          <div className="c7-scroll"><table className="c7-tbl"><thead><tr><th>ID</th><th>{t('f70_c_field')}</th><th className="n">{t('f70_c_before')}</th><th className="n">{t('f70_c_after')}</th><th>{t('f70_c_decision')}</th></tr></thead>
            <tbody>{prev.rows.map((r, i) => <tr key={r.id + r.field} data-testid={'f70-apply-' + r.id + '-' + r.field}><td className="c7-mono">{r.id}</td><td>{r.field}</td><td className="n">{String(r.before)}</td><td className="n">{String(r.after)}</td>
              <td><select value={r.decision} onChange={e => setPrev({ ...prev, rows: prev.rows.map((x, j) => (j === i ? { ...x, decision: e.target.value } : x)) })} aria-label={t('f70_c_decision')} data-testid={'f70-dec-' + r.id}><option value="accept">{t('f70_accept')}</option><option value="skip">{t('f70_reject')}</option></select></td></tr>)}</tbody></table></div>
          <div className="c7-row"><Btn onClick={() => setPrev({ ...prev, rows: prev.rows.map(r => ({ ...r, decision: 'skip' })) })} data-testid="f70-reject-all">{t('f70_reject_all')}</Btn>
            <Btn kind="primary" disabled={!prev.rows.some(r => r.decision === 'accept')} onClick={applyNow} data-testid="f70-apply-go">{t('f70_apply_go', { n: prev.rows.filter(r => r.decision === 'accept').length })}</Btn></div>
        </Sec>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------- reference book
function BookTab({ api, t, project, E, app, book }) {
  const first = (project.activities.find(a => a.wbs) || {}).wbs || '';
  const sample = JSON.stringify({ code: 'RIV-NORMS', version: '3', name: 'Norms', rules: [{ wbs: first.split(' / ')[0], field: 'dur', op: 'mul', value: 1.1, label: 'norm' }] }, null, 1);
  const ext = f70Get(api), [text, setText] = React.useState(book || (ext.books[0] ? JSON.stringify(ext.books[0], null, 1) : sample)), [res, setRes] = React.useState(null), [problems, setProblems] = React.useState([]);
  const apply = () => {
    const { book, problems: pr } = parseBook(text); setProblems(pr);
    if (pr.length) { setRes(null); return; }
    const r = applyBook(project, book), a = E.solveCPM(project), b = E.solveCPM(r.project);
    if (!r.changes.length) { setRes({ none: true, book }); return; }
    const rec = auditRecord(ext.audit, { command: 'PROJAPPLYREF ' + book.code, book, changes: r.changes, hash: r.hash, before: wd(a, project), after: wd(b, project) });
    const done = api.commit({ ...r.project, ext: { ...(r.project.ext || {}), F70: { ...f70Get(api), books: [book, ...f70Get(api).books.filter(x => x.code !== book.code)], audit: [rec, ...f70Get(api).audit] } } }, t('f70_book_apply_l', { c: book.code }));
    if (done && done.ok) { try { logAudit('refbook', { subject: book.code, message: rec.command }); } catch { /* audit log unavailable */ } setRes({ book, r, rec, before: wd(a, project), after: wd(b, project) }); }
    else setProblems([(done && done.error) || t('f70_book_fail')]);
  };
  const [upd, setUpd] = React.useState(null);
  const updateVersion = () => {
    const { book, problems: pr } = parseBook(text); setProblems(pr); setUpd(null);
    if (pr.length) return;
    const r = updateBookVersion(f70Get(api).books, book);
    if (!r.ok) { setProblems([r.error]); return; }
    f70Set(api, { books: r.books }, t('f70_book_update_l', { c: r.book.code, v: r.to }));
    setText(JSON.stringify(r.book, null, 1)); setRes(null); setUpd(r);
  };
  const audit = ext.audit;
  return (
    <div className="c7-body" data-testid="f70-book">
      <Sec title={t('f70_book_h')}>
        <div className="c7-note">{t('f70_book_n')}</div>
        <textarea rows={9} value={text} onChange={e => setText(e.target.value)} aria-label={t('f70_book_h')} data-testid="f70-book-text" />
        <div className="c7-row"><Btn kind="primary" onClick={apply} data-testid="f70-book-apply">PROJAPPLYREF</Btn><Btn onClick={updateVersion} data-testid="f70-book-update">{t('f70_book_update')}</Btn></div>
        {upd ? <div className="c7-note" data-testid="f70-book-updated">{t('f70_book_updated', { c: upd.book.code, from: upd.from || '-', to: upd.to, a: upd.diff.added.length, ch: upd.diff.changed.length, r: upd.diff.removed.length })}</div> : null}
        {problems.length ? <Sec kind="bad" testid="f70-book-gate" title={t('f70_gate_failed')}><ul className="c7-list">{problems.map((p, i) => <li key={i}>{p}</li>)}</ul></Sec> : null}
        {res && res.none ? <div className="c7-note" data-testid="f70-book-none">{t('f70_book_none')}</div> : null}
        {res && res.r ? (
          <Sec kind="good" testid="f70-book-result" title={t('f70_book_result', { c: res.book.code, v: res.book.version || '1' })}>
            <div data-testid="f70-book-line">{t('f70_book_line', { n: res.r.changes.length, a: res.before, b: res.after })}</div>
            <div className="c7-scroll"><table className="c7-tbl" data-testid="f70-book-diff"><thead><tr><th>ID</th><th>{t('f70_c_field')}</th><th className="n">{t('f70_c_before')}</th><th className="n">{t('f70_c_after')}</th><th>{t('f70_c_rule')}</th></tr></thead>
              <tbody>{res.r.changes.map(c => <tr key={c.id} data-testid={'f70-book-row-' + c.id}><td className="c7-mono">{c.id}</td><td>{c.field}</td><td className="n">{c.before}</td><td className="n">{c.after}</td><td>{c.rule}</td></tr>)}</tbody></table></div>
            <div className="c7-note" data-testid="f70-book-audit">{t('f70_audit', { id: res.rec.id, at: res.rec.at, cmd: res.rec.command, a: res.rec.hash[0], b: res.rec.hash[1] })}</div>
            <div className="c7-row"><Btn onClick={() => { app.undo(); setRes(null); }} data-testid="f70-book-undo">{t('f70_undo_apply')}</Btn></div>
          </Sec>
        ) : null}
      </Sec>
      {audit.length ? <Sec title={t('f70_audit_h', { n: audit.length })} testid="f70-audit-list"><table className="c7-tbl"><tbody>{audit.slice(0, 20).map(a => <tr key={a.id}><td>#{a.id}</td><td>{a.at}</td><td className="c7-mono">{a.command}</td><td>{a.book}</td><td className="n">{a.changes}</td><td className="c7-mono">{a.hash[0]} → {a.hash[1]}</td></tr>)}</tbody></table></Sec> : null}
    </div>
  );
}

// ---------------------------------------------------------------- console
function Console({ api, t, project, E }) {
  const st = React.useRef(null), [line, setLine] = React.useState('PROJTABJSONEXPORT(activities)'), [log, setLog] = React.useState([]), [pending, setPending] = React.useState(null);
  const parse = (s) => { const m = /^\s*([A-Za-z0-9_]+)\s*(?:\(([\s\S]*)\))?\s*$/.exec(s) || /^\s*([A-Za-z0-9_]+)\s+([\s\S]*)$/.exec(s); if (!m) return null; return { name: m[1], args: (m[2] || '').split(',').map(x => x.trim()).filter(x => x !== '') }; };
  const exec = () => {
    const p = parse(line); if (!p) { setLog(l => [...l, { line, out: t('f70_con_syntax'), ok: false }]); return; }
    const ctx = exportCtx(api, { state: st.current }); const r = executeCommand(p.name, p.args, ctx); st.current = ctx.state;
    let out = r.ok ? 'OK' : r.error;
    if (r.ok) { const bits = []; if (r.files) { r.files.forEach(f => { download(api, f.name, f.bytes); bits.push(f.name); }); } if (r.project) { setPending(r.project); bits.push(t('f70_con_project')); } for (const k of ['changed', 'added', 'removed']) if (r[k]) bits.push(k + ' ' + (r[k].length ?? r[k])); if (r.activities != null) bits.push(r.activities + ' activities'); if (r.applied != null) bits.push('applied ' + r.applied); if (r.doc) bits.push('doc ' + r.doc.code + ' (' + r.doc.rows.length + ' rows)'); if (r.warnings && r.warnings.length) bits.push(r.warnings.join('; ')); if (bits.length) out = 'OK: ' + bits.join(', '); }
    setLog(l => [...l, { line, out, ok: r.ok }]);
  };
  const applyPending = () => { const r = api.commit(pending, t('f70_con_apply')); if (r && r.ok) { setPending(null); api.toast(t('f70_con_applied')); } };
  return (
    <div className="c7-body" data-testid="f70-console">
      <Sec title={t('f70_con_h')}>
        <div className="c7-note">{t('f70_con_n')}</div>
        <div className="c7-row"><input type="text" style={{ flex: 1, fontFamily: 'var(--font-mono, monospace)' }} value={line} onChange={e => setLine(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') exec(); }} aria-label={t('f70_con_h')} data-testid="f70-con-line" /><Btn kind="primary" onClick={exec} data-testid="f70-con-run">{t('f70_con_run')}</Btn>
          {pending ? <Btn onClick={applyPending} data-testid="f70-con-apply">{t('f70_con_apply')}</Btn> : null}</div>
        <div className="c7-code" data-testid="f70-con-log" style={{ minHeight: 120 }}>{log.map((l, i) => <div key={i}>{'> ' + l.line + '\n' + (l.ok ? '' : '! ') + l.out}</div>)}</div>
      </Sec>
    </div>
  );
}
