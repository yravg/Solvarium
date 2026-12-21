// WF-T18 app glue of the files-in-and-out answers (agent/filesChat.js holds the wording and the texts, agent/subMerge.js the merge). agent/answersApp.js
// answerTurn hands a FILE_KEYS route to filesReply and its 'export' route to exportReply; actionDecide hands an accepted 'merge_sub' to mergeDecide;
// views/HomeComposer.jsx hands "merge this into the master" over a file waiting in the import check to mergeDropped. Every number comes from the
// app's own code: the file the export writes (state/io.js xerTextOpen, io/xerExport.js exportVersionXER), read back through io/xer.js and compared
// by io/xerExport.js roundTripCheck, the pre-export checks (io/xerCheck.js, analysis/quality/preExport.js), the CPM (engine solveCPM), the look-ahead
// (analysis/lookahead/lookahead.js). Nothing here edits the schedule: export and merge are proposals the planner Accepts (merge: wsCommit, one undo step).
//
// Contract
//   filesReply(app, key, msg, f) -> Promise<reply | null>     key in filesChat.js FILE_KEYS; f = answersApp.js factsOf(app)
//   exportReply(app, msg, f) -> Promise<reply>                the round-trip check, then the export_xer proposal (Accept: answersApp.js actionDecide)
//   mergeDropped(app, pv, typed) -> Promise<bool>             pv = state.importPreview; false when there is no master open (the import goes on)
//   mergeDecide(app, action, set, say) -> void                Accept of a merge proposal
import { FILE_KEYS, printAsk, laAsk, lookaheadBook, roundTripText, MPP_TEXT, MPP_NODATES, MERGE_HOW, mergeText, TWO_REV_TEXT, LOGIC_TEXT, BLANK_COLS_TEXT, IFACE_MS_TEXT, exportTail, fileFollow } from './filesChat.js';
import { planSubMerge, mergeImpact } from './subMerge.js';
import { isoOf } from '../workspace/logic/projectProps.js';
import { finishDayOf } from '../util/finishDay.js';
import { dmy, daysBetweenIso } from '../analysis/forensics/rev.js';
import { canEditNow, cannotEditReason } from '../workspace/logic/appOps.js';
import { bestEffort } from '../util/safe.js';

const reply = (text, extra = {}) => ({ role: 'agent', text, chips: [], mode: 'rules', ...extra });
const src = (what, f) => `Source: ${what} · ${f.rev || 'open schedule'} · data date ${f.dataDate || '—'}.`;
const proposal = (action, summary, field, before, after, edits) => ({ id: 'fl' + Date.now(), status: 'pending', summary, action, editCount: edits ? edits.length : 1, matches: [],
  edits: edits || [{ raw: true, activityId: '—', activityName: summary, field, before, after }] });
const txt = (w) => (w && w.text) || String(w);

export async function filesReply(app, key, msg, f) {
  if (!FILE_KEYS.has(key)) return null;
  if (key === 'p6back') {
    if (fileFollow.logic(msg)) return reply(LOGIC_TEXT);
    if (fileFollow.twoRev(msg)) return reply(TWO_REV_TEXT);
    return exportReply(app, msg, f);
  }
  if (key === 'mpp') return reply(fileFollow.noDates(msg) ? MPP_NODATES : MPP_TEXT);
  if (key === 'merge') return reply(fileFollow.iface(msg) ? IFACE_MS_TEXT : MERGE_HOW);
  if (key === 'print') return printReply(app, msg, f);
  if (key === 'laxlsx' && fileFollow.blank(msg)) return reply(BLANK_COLS_TEXT);
  return laReply(app, msg, f);
}

// ------------------------------------------------------------------ round trip, then the export proposal
const counts = (p) => { const A = p.activities.filter(a => a.kind !== 'WBS'); return { acts: A.length, links: A.reduce((s, a) => s + (a.preds || []).length, 0), actuals: A.filter(a => a.actStart != null).length, complete: A.filter(a => a.status === 'Complete').length, active: A.filter(a => a.status === 'Active').length, cals: Object.keys(p.calendars || {}).length }; };
const finishIso = (E, p, day0) => { try { const c = E.solveCPM(p); return c && c.ok ? isoOf(finishDayOf(c.makespan), day0) : ''; } catch (e) { bestEffort('chat round trip: CPM')(e); return ''; } };
async function roundTrip(app, f) {
  const [{ roundTripCheck, exportVersionXER, provenance }, { xerToProject }, { checkExport }, { preExportDcma }] = await Promise.all([import('../io/xerExport.js'), import('../io/xer.js'), import('../io/xerCheck.js'), import('../analysis/quality/preExport.js')]);
  const act = app.projActive ? app.projActive() : null, E = app.E;
  let s, text, check, rt, changed = null, changedFrom = '', file;
  if (act && act.cutoff && app.projApi) { // a saved version: the very file the Export to P6 dialog writes (state/io.js xerSelect)
    const res = app.exportRes && app.exportRes() !== app.baseline && !(app.spiderRunOf && app.spiderRunOf(app.leveled)) ? app.exportRes() : null;
    const r = await exportVersionXER(E, app.projApi, act.cutoff.id, { res });
    s = r.project; text = r.text; check = r.check; file = r.name;
    rt = text ? roundTripCheck(r.project, text, r.plan) : null;
    if (r.provenance) { changed = r.provenance; changedFrom = (/ from (.+?)\. /.exec(r.note || '') || [])[1] || 'the previous version'; }
  } else { // no saved version open: the file the Export menu downloads (state/io.js onExportXER)
    if (!app.xerTextOpen) return null;
    s = app.project; check = checkExport(s); text = check.ok ? app.xerTextOpen() : null; file = (app.exportBase ? app.exportBase() : 'schedule') + '.xer';
    rt = text ? roundTripCheck(s, text) : null;
    const c = app._custom;
    if (c && c.xer) { try { changed = provenance(xerToProject(c.xer).project, s); changedFrom = 'the imported file ' + c.name; } catch (e) { bestEffort('chat round trip: the imported file')(e); } }
  }
  let back = null; try { back = text ? xerToProject(text) : null; } catch (e) { bestEffort('chat round trip: read back')(e); }
  let dcma = []; try { dcma = preExportDcma(s, E.solveCPM(s)).scored; } catch (e) { bestEffort('chat round trip: DCMA')(e); }
  return { file, format: 'P6 .xer', state: rt ? rt.state : 'unreadable', error: rt ? rt.error : 'nothing was written', checked: rt ? rt.checked : 0, rows: rt ? rt.rows : [],
    counts: back ? { src: counts(s), file: counts(back.project) } : null,
    dataDate: back ? { src: f.dataDate, file: dmy(String(back.meta.dataDate || '').slice(0, 10)) || '—' } : null,
    finish: back ? { src: dmy(finishIso(E, s, f.startDate)), file: dmy(finishIso(E, back.project, String(back.meta.day0 || f.startDate).slice(0, 10))) } : null,
    errors: check.errors.map(txt), warnings: check.warnings.map(txt),
    dcma: { pass: dcma.filter(r => r.status === 'pass').length, warn: dcma.filter(r => r.status === 'warn').length, fail: dcma.filter(r => r.status === 'fail').length, failed: dcma.filter(r => r.status === 'fail').map(r => `#${r.no} ${r.name}`) },
    changed, changedFrom, ok: check.ok };
}
export async function exportReply(app, msg, f) {
  let r = null;
  try { r = await roundTrip(app, f); } catch (e) { r = { state: 'unreadable', error: (e && e.message) || String(e), rows: [], file: f.rev + '.xer', format: 'P6 .xer', ok: false, errors: [], warnings: [] }; }
  const act = app.projActive ? app.projActive() : null, how = act ? 'Accept opens the Export to P6 dialog on this version (the same check, then Download).' : 'Accept downloads the .xer.';
  const tail = exportTail(msg, r);
  if (!r) return reply(`Proposal: export **${f.rev}** to Classic Layout (.xer). Accept opens the Export to P6 dialog, which checks the version (strict DCMA 14) before you download it. Nothing is written before that.` + tail, {
    proposal: proposal({ kind: 'export_xer' }, 'Export to P6 (.xer)', 'export', '—', f.rev + '.xer') });
  const body = roundTripText(r) + '\n\n' + src('round trip through io/xer.js and io/xerExport.js roundTripCheck', f);
  if (!r.ok) return reply(body + tail + '\n\nFix what cannot be written first, then ask again. Nothing was exported.', { warn: true });
  const diff = r.rows.length ? ` Check the ${r.rows.length} difference${r.rows.length === 1 ? '' : 's'} above before you send it.` : '';
  return reply(`${body}\n\nProposal: export **${f.rev}** for P6 as **${r.file}**. ${how}${diff} Nothing is written before you Accept.` + tail, {
    proposal: proposal({ kind: 'export_xer' }, 'Export to P6 (.xer)', 'export', r.rows.length ? r.rows.length + ' round-trip differences' : 'round trip clean', r.file),
    matches: r.rows.length ? [{ label: 'Round-trip differences', count: new Set(r.rows.map(x => x.id)).size, ids: [...new Set(r.rows.map(x => x.id).filter(id => id !== '—'))].slice(0, 20) }] : [],
    refs: [{ kind: 'source', label: `Export to P6 · ${f.rev} · DD ${f.dataDate}` }] });
}

// ------------------------------------------------------------------ print the Gantt (WORK-11)
async function printReply(app, msg, f) {
  const a = printAsk(msg), { savedOf } = await import('../workspace/logic/filterBuilder.js');
  const crit = a.critical ? savedOf(f.p).find(x => /critical/i.test(x.name)) : null;
  const setup = { paper: a.paper || 'A3', orientation: a.orientation || 'landscape', ...(a.pages ? { fit: { mode: 'pages', n: a.pages } } : {}), ...(crit ? { filter: crit.name } : {}) };
  const props = { tab: 'print', setup }, r = app.wsOpen ? app.wsOpen('F47', props) : { ok: false, error: 'the workspace windows are not available here' };
  const what = `${setup.paper} ${setup.orientation}${a.pages ? `, fit to ${a.pages} page${a.pages === 1 ? '' : 's'} wide` : ''}${crit ? `, filter "${crit.name}"` : ''}`;
  const critNote = a.critical && !crit ? ' No saved filter named "critical" is in this project, so every row prints; save one in Filters and sort (F24) and pick it under Print preview > Filter.' : '';
  if (!r || !r.ok) return reply(`The print preview did not open: ${(r && r.error) || 'unknown reason'}. Open Reports (F47) > Print and set ${what} there.`, { warn: true, opens: [{ feature: 'F47', props, name: 'Print preview' }] });
  return reply(`**Print preview is open** (Reports F47 > Print) with ${what}, the project title and date in the header and "Page n of N" in the footer; the legend prints on the last page and the table header repeats on every page.${critNote} Press **Print** and choose **Save as PDF** for the file. The page count is in the preview.\n\n${src('F47 print preview (workspace/logic/printSetup.js)', f)}`,
    { opens: [{ feature: 'F47', props, name: 'Print preview' }] });
}

// ------------------------------------------------------------------ Excel look-ahead (WORK-10)
async function laReply(app, msg, f) {
  const q = laAsk(msg), p = f.p, lev = app.leveled, cpm = app.baseline;
  if (!q || !cpm) return null;
  const [{ lookahead }, { writeXlsx }] = await Promise.all([import('../analysis/lookahead/lookahead.js'), import('../analysis/quality/xlsx.js')]);
  const sched = lev && lev.S ? { S: lev.S, F: lev.F, critical: cpm.critical, TF: cpm.TF } : { S: cpm.ES || cpm.S, F: cpm.EF || cpm.F, critical: cpm.critical, TF: cpm.TF };
  const la = lookahead(p, sched, { weeks: q.weeks, resource: q.resource, wbs: q.wbs, startISO: f.startDate });
  const sheets = lookaheadBook(la, { byArea: q.byArea, title: f.name || f.rev, dataDate: f.ddIso });
  const name = `${app.exportBase ? app.exportBase() : 'schedule'}-lookahead-${q.weeks}w${q.wbs ? '-' + q.wbs.replace(/[^\w-]+/g, '') : ''}.xlsx`;
  if (!la.rows.length) return reply(`No activity of ${f.rev} starts, runs or finishes in the ${q.weeks} weeks from ${dmy(la.fromIso)} to ${dmy(la.toIso)}${q.wbs ? ` in WBS "${q.wbs}"` : ''}${q.resource ? ` for ${q.resource}` : ''}, so no workbook was made.\n\n${src('look-ahead from the data date', f)}`);
  if (app.downloadBlob && typeof Blob !== 'undefined') app.downloadBlob(name, new Blob([writeXlsx(sheets)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  return reply([`**Look-ahead workbook downloaded: ${name}** · ${la.rows.length} activit${la.rows.length === 1 ? 'y' : 'ies'} from ${dmy(la.fromIso)} to ${dmy(la.toIso)} (${q.weeks} weeks from the data date)${q.wbs ? `, WBS "${q.wbs}"` : ''}${q.resource ? `, resource ${q.resource}` : ''}, ${sheets.length === 1 ? (q.byArea ? `one sheet (every row is in area ${sheets[0].name})` : 'one sheet') : sheets.length + ' sheets, one per area (top-level WBS)'}:`,
    ...(sheets.length > 1 ? sheets.map(s => `- ${s.name}: ${s.rows.length - 4}`) : []),
    '', 'Columns: ID, name, area, start, finish, duration, crew, float, critical, then blank Actual Start, Actual Finish, % Complete, Remaining and Remarks for the foremen. Attach the filled sheet with "update progress from this" and it comes back as one progress proposal you Accept or Reject.',
    '', src(`look-ahead from the data date, the ${lev && lev.S ? 'levelled' : 'CPM'} plan on screen`, f)].join('\n'),
  { matches: [{ label: 'In the window', count: la.rows.length, ids: la.rows.map(r => r.id).slice(0, 40) }] });
}

// ------------------------------------------------------------------ subcontractor merge (PLAN-18, UPDATE-19)
export async function mergeDropped(app, pv, typed) {
  const master = app.project;
  if (!pv || !pv.project || !master || !(master.activities || []).length) return false;
  app.agentPush({ role: 'user', text: typed });
  app.setState({ importPreview: null }); // the file is merged into the open schedule, not opened in its place
  const day0 = /^\d{4}-\d{2}-\d{2}/.test(String((pv.meta && pv.meta.day0) || '')) ? String(pv.meta.day0).slice(0, 10) : app.state.startDate;
  const plan = planSubMerge(master, pv.project, { offset: daysBetweenIso(app.state.startDate, day0), name: pv.name });
  if (!plan.ok) { app.agentPush(reply(`**${pv.name}** was not merged: ${plan.error}. Nothing changed.`, { warn: true })); return true; }
  const impact = mergeImpact(app.E, master, plan.project, plan.ties), id = 'mg' + Date.now(), label = pv.name;
  (app._subMerges = app._subMerges || new Map()).set(id, { project: plan.project, label });
  const fmt = (d) => (app.fmtDate ? app.fmtDate(d) : dmy(isoOf(d, app.state.startDate)));
  const edits = [
    ...plan.ties.map(t => ({ raw: true, activityId: t.to, activityName: t.why, field: 'link', before: '—', after: `${t.from} → ${t.to} FS 0` })),
    ...plan.updated.flatMap(u => Object.entries(u.changes).map(([k, [b, a]]) => ({ raw: true, activityId: u.id, activityName: (plan.project.activities.find(x => x.id === u.id) || {}).name || u.id, field: k, before: b ?? '—', after: a ?? '—' }))),
    { raw: true, activityId: '—', activityName: `${plan.added.length} activities from ${label}`, field: 'wbs', before: '—', after: plan.phase },
  ];
  const ids = [...plan.added, ...plan.updated.map(u => u.id)];
  app.agentPush(reply(mergeText(plan, impact, { name: label, fmt }) + `\n\nSource: ${label} read by the importer, matched by agent/subMerge.js, CPM of the master before and after.`, {
    proposal: proposal({ kind: 'merge_sub', id, label }, `Merge ${label} into the master`, 'merge', '—', label, edits),
    matches: ids.length ? [{ label: plan.mode === 'update' ? 'Updated or added' : 'Added from ' + label, count: ids.length, ids: ids.slice(0, 40) }] : [] }));
  return true;
}
export function mergeDecide(app, a, set, say) {
  if (!canEditNow(app)) { say(`Not merged: ${cannotEditReason()}. Nothing changed.`, true); return; }
  const m = app._subMerges && app._subMerges.get(a.id);
  if (!m) { say('The merged schedule is no longer in memory (the page was reloaded or another schedule opened). Drop the file again and send "merge this into the master". Nothing changed.', true); return; }
  const r = app.wsCommit(m.project, 'Merge ' + m.label);
  if (!r || !r.ok) { say(`Not merged: ${(r && r.error) || 'the schedule could not be changed'}. Nothing changed.`, true); return; }
  app._subMerges.delete(a.id);
  set('accepted'); say(`Merged **${m.label}** into the master and re-scheduled. Undo takes the whole merge back as one step.`);
}
