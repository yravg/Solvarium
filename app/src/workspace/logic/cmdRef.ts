// F70 Command reference: the script commands of seven families (Spider PRD Appendix B), each with its parameters, the screen that does the same job in
// SchedMate and a status: implemented (the job can be done in a screen that exists), stub (part of it), unsupported (no equivalent: the command
// answers with an error naming the screen). A command with a script binding (`runnable`) also runs through executeCommand, which a script editor
// (F35 / F71) calls. Pure: files and documents come in and out through ctx.
import { COMMANDS, CATALOGUE_SIZE } from './cmdData.ts';
import { buildExport } from './exportFormats.ts';
import { projectTables } from './tableExport.ts';
import { readTsvSet } from './spiderTsv.ts';
import { analyze } from './importWizard.ts';
import { copyPhaseAsProject, updatePhaseByProject, insertProjectAsPhase } from './phaseOps.ts';
import * as DS from './docSheets.ts';
import { applyBook, nextVersion } from './refBooks.ts';
import { entryOf } from './cmdRegistry.js'; // import cycle: only called at run time

export { CATALOGUE_SIZE };
export const FAMILIES = [
  { id: 'phase', label: 'Phase and sub-project' }, { id: 'structure', label: 'Structure and WBS' }, { id: 'compare', label: 'Comparison' }, { id: 'export', label: 'Export' },
  { id: 'view', label: 'Table and Gantt view' }, { id: 'docs', label: 'Documents' }, { id: 'ref', label: 'Reference books' },
];
const FAM_UI = { phase: ['F21', 'WBS / phases'], structure: ['F21', 'WBS / phases and structures'], compare: ['F36', 'Comparison'], export: ['F12', 'Export dialog'], view: ['F09', 'Table engine'], docs: ['F70', 'Document sheet'], ref: ['F48', 'Reference books'] };
// per command: [feature or tab, label, status]; anything not listed is unsupported with its family screen.
// 'implemented' with no `runnable` = the script session (cmdSession.js / cmdRegistry BOUND) runs it; this console only names the screen. Keep in step with cmdRegistry BOUND.
const SPEC = {
  PROJCOPYPHASEASPROJ: ['F70', 'Phase round trip (this window)', 'implemented'], PROJUPDATEPHASEBYPROJ: ['F70', 'Phase round trip (this window)', 'implemented'], PROJINSPROJASPHASE: ['F70', 'Phase round trip (this window)', 'implemented'],
  PROJTRUNCATE: ['F54', 'Script session; screen: Monthly control cycle > new baseline', 'implemented'], PROJCONSOLIDATEPHASE: ['F67', 'Script session; screen: Measurement round > merge back', 'implemented'], PROJDISTRIBUTEPHASE: ['F67', 'Script session; screen: Measurement round > sub-file split', 'implemented'],
PROJCREATEPAYMENTPHASE: ['F73', 'Script session; screen: Payment schedule generator', 'implemented'], SETDISTRPROJ: ['F67', 'Script session; screen: Measurement round > sub-file options', 'implemented'], SETPROJMERGEOPTIONS: ['F67', 'Script session; screen: Measurement round > merge options', 'implemented'],
  PROJADDPROJ: ['F75', 'Script session; screen: Portfolio > add project', 'implemented'],
  SETCOPYPROJ: ['F70', 'Copy options: multiplier and prefix / suffix only', 'stub'],
  PROJCOMPAREBASEPROJ: ['gantt', 'Gantt > Compare > CPM baseline', 'implemented'], PROJCOMPAREPREVPROJ: ['gantt', 'Gantt > Compare > a saved version', 'implemented'], PROJDELCOMPARE: ['gantt', 'Gantt > Compare > none', 'implemented'],
  PROJCOMPAREPROJ: ['gantt', 'Compare with another version of this project only', 'stub'],
  PROJMSPXMLEXPORT: ['F12', 'Export > MS Project XML', 'implemented'], PROJFILEEXPORT: ['F12', 'Export > Spider tables', 'implemented'], PROJJSONEXPORT: ['F12', 'Export > JSON', 'implemented'],
  PROJTABEXCELEXPORT: ['F12', 'Export > Excel (a table)', 'implemented'], PROJTABHTMLEXPORT: ['F12', 'Export > HTML (a table)', 'implemented'], PROJTABJSONEXPORT: ['F12', 'Export > JSON (a table)', 'implemented'],
  PROJTABTEXTEXPORT: ['F12', 'Export > CSV (a table)', 'implemented'], PROJTABFILEEXPORT: ['F12', 'Export > CSV (a table)', 'implemented'], PROJSETP3EEXPORT: ['F12', 'Export > XER options', 'stub'],
  CREATEPROJFILE: ['F13', 'Import > Spider tables', 'implemented'], CREATEPROJJSON: ['F16', 'Import wizard', 'implemented'], CREATEPROJMSPXML: ['F16', 'Import wizard', 'implemented'], CREATEPROJPRMXER: ['F16', 'Import wizard', 'implemented'],
  SETFILEEXPIMP: ['F13', 'Spider tables: delimiter, encoding, date order', 'implemented'],
  PROJTABHIDECOLUMNS: ['gantt', 'Gantt column chooser (the Gantt table only)', 'stub'], PROJTABSHOWCOLUMNS: ['gantt', 'Gantt column chooser (the Gantt table only)', 'stub'], PROJTABSORT: ['gantt', 'Gantt header sort (the Gantt table only)', 'stub'],
  PROJTABSORTCOLUMNS: ['gantt', 'Gantt header sort (one column)', 'stub'], PROJTABCLEARFILTER: ['gantt', 'Gantt filters (the Gantt table only)', 'stub'], PROJTABINVERTFILTER: ['gantt', 'Gantt filters (the Gantt table only)', 'stub'],
  PROJTABSHOW: ['gantt', 'Tabs', 'stub'], PROJTABPRINT: ['F47', 'Print preview', 'stub'], PROJSETGANTT: ['gantt', 'Gantt settings and layouts', 'stub'], PROJGANTTSORTINSIDEGROUPS: ['gantt', 'Gantt sort inside groups', 'stub'],
  PROJTABDOCCOPY: ['F12', 'Export dialog > Copy as new document', 'implemented'], PROJTABUPLOADTOWEB: ['F65', 'Publish > Upload to WEB', 'implemented'],
  CREATEDOCNEW: ['F70', 'Document sheet', 'implemented'], CREATEDOCTEXT: ['F70', 'Document sheet', 'implemented'], CREATEDOCJSON: ['F70', 'Document sheet', 'implemented'], DELETEDOC: ['F70', 'Document sheet', 'implemented'],
  DOCADDFIELD: ['F70', 'Document sheet > Fields', 'implemented'], DOCDELFIELD: ['F70', 'Document sheet > Fields', 'implemented'], DOCSETKEYFIELD: ['F70', 'Document sheet', 'implemented'],
  DOCAPPLYFILTERVALUES: ['F70', 'Document sheet > Filter', 'implemented'], DOCCLEARFILTER: ['F70', 'Document sheet > Filter', 'implemented'], DOCINVERTFILTER: ['F70', 'Document sheet > Filter', 'implemented'],
  DOCRUNFORMULA: ['F70', 'Document sheet > Run formula', 'implemented'], DOCCOMPAREDOC: ['F70', 'Document sheet > Compare', 'implemented'], DOCDELCOMPARE: ['F70', 'Document sheet > Compare', 'implemented'], DOCMERGEDOC: ['F70', 'Document sheet > Merge', 'implemented'],
  DOCAPPLYCURRPROJTAB: ['F70', 'Document sheet > Apply', 'implemented'], DOCAPPLYPROJTAB: ['F70', 'Document sheet > Apply', 'implemented'], DOCAPPLYCURRPROJ: ['F70', 'Document sheet > Apply', 'implemented'],
  DOCHIDECOLUMNS: ['F70', 'Document sheet > Fields', 'implemented'], DOCSHOWCOLUMNS: ['F70', 'Document sheet > Fields', 'implemented'], DOCCLEARCOLUMNS: ['F70', 'Document sheet > Fields', 'implemented'],
  DOCDELETEOBJECTSALL: ['F70', 'Document sheet', 'implemented'], DOCDELETEOBJECTSFILTERED: ['F70', 'Document sheet', 'implemented'],
  DOCEXCELEXPORT: ['F70', 'Document sheet > Export', 'implemented'], DOCHTMLEXPORT: ['F70', 'Document sheet > Export', 'implemented'], DOCJSONEXPORT: ['F70', 'Document sheet > Export', 'implemented'], DOCTEXTEXPORT: ['F70', 'Document sheet > Export', 'implemented'], DOCFILEEXPORT: ['F70', 'Document sheet > Export', 'implemented'],
  DOCSAVE: ['F70', 'Documents are saved with the project', 'implemented'], DOCSAVEAS: ['F70', 'Document sheet', 'implemented'], DOCSETPROP: ['F70', 'Document sheet', 'implemented'], DOCSHOW: ['F70', 'Document sheet', 'implemented'], DOCCLOSE: ['F70', 'Document sheet', 'implemented'],
  PROJAPPLYREF: ['F70', 'Reference book result (this window)', 'implemented'], PROJAPPLYREFALL: ['F70', 'Reference book result (this window)', 'implemented'], PROJUPDATEREF: ['F70', 'Reference book > Update version', 'implemented'],
};
const RUNNABLE = new Set(['PROJCOPYPHASEASPROJ', 'PROJUPDATEPHASEBYPROJ', 'PROJINSPROJASPHASE', 'SETCOPYPROJ', 'PROJMSPXMLEXPORT', 'PROJFILEEXPORT', 'PROJJSONEXPORT', 'PROJTABEXCELEXPORT', 'PROJTABHTMLEXPORT', 'PROJTABJSONEXPORT', 'PROJTABTEXTEXPORT', 'PROJTABFILEEXPORT', 'CREATEPROJFILE', 'CREATEPROJJSON', 'CREATEPROJMSPXML', 'CREATEPROJPRMXER', 'SETFILEEXPIMP',
  'CREATEDOCNEW', 'CREATEDOCTEXT', 'CREATEDOCJSON', 'DELETEDOC', 'DOCADDFIELD', 'DOCDELFIELD', 'DOCSETKEYFIELD', 'DOCAPPLYFILTERVALUES', 'DOCCLEARFILTER', 'DOCINVERTFILTER', 'DOCRUNFORMULA', 'DOCCOMPAREDOC', 'DOCDELCOMPARE', 'DOCMERGEDOC', 'DOCAPPLYCURRPROJTAB', 'DOCAPPLYPROJTAB', 'DOCHIDECOLUMNS', 'DOCSHOWCOLUMNS', 'DOCCLEARCOLUMNS',
  'DOCDELETEOBJECTSALL', 'DOCDELETEOBJECTSFILTERED', 'DOCEXCELEXPORT', 'DOCHTMLEXPORT', 'DOCJSONEXPORT', 'DOCTEXTEXPORT', 'DOCFILEEXPORT', 'DOCSAVEAS', 'DOCSETPROP', 'PROJAPPLYREF', 'PROJAPPLYREFALL', 'PROJUPDATEREF', 'PROJTABDOCCOPY']);

for (const n of ['DOCSHOW', 'DOCCLOSE', 'DOCSAVE', 'DOCAPPLYCURRPROJ', 'DOCAPPLYPROJ', 'DOCSETMERGE', 'DOCSETCOMPARE', 'DOCSETCOMPAREFIELD', 'DOCSETCOMPAREFIELDALL', 'DOCSETCONNECTINGFIELDS', 'DOCCLEARCONNECTINGFIELDS', 'DOCSETTRANSFERFIELDS',
  'DOCCLEARTRANSFERFIELDS', 'DOCFIELDSETPROP', 'DOCADDROWSDOC', 'DOCADDCOLUMNDOC', 'DOCAPPLYDOC']) RUNNABLE.add(n);
Object.assign(SPEC, { // regA
  DOCAPPLYPROJ: ['F70', 'Document sheet > Apply', 'implemented'], DOCSETMERGE: ['F70', 'Document sheet > Merge', 'implemented'], DOCSETCOMPARE: ['F70', 'Document sheet > Compare', 'stub'],
  DOCSETCOMPAREFIELD: ['F70', 'Document sheet > Compare', 'implemented'], DOCSETCOMPAREFIELDALL: ['F70', 'Document sheet > Compare', 'implemented'],
  DOCSETCONNECTINGFIELDS: ['F70', 'Document sheet > Fields', 'implemented'], DOCCLEARCONNECTINGFIELDS: ['F70', 'Document sheet > Fields', 'implemented'],
  DOCSETTRANSFERFIELDS: ['F70', 'Document sheet > Merge', 'implemented'], DOCCLEARTRANSFERFIELDS: ['F70', 'Document sheet > Merge', 'implemented'], DOCFIELDSETPROP: ['F70', 'Document sheet > Fields', 'implemented'],
  DOCADDROWSDOC: ['F70', 'Document sheet > Merge', 'implemented'], DOCADDCOLUMNDOC: ['F70', 'Document sheet > Merge', 'implemented'], DOCAPPLYDOC: ['F70', 'Document sheet > Merge', 'implemented'],
});

/** every command of a family (all of them with no id): { name, params, description, family, ui: { feature, label }, status, runnable } */
export function commands(family: any = null) {
  return COMMANDS.filter((c?: any) => !family || c[0] === family).map(([fam, name, params, description]: any) => {
    const s = (SPEC as Record<string, any>)[name], f = (FAM_UI as Record<string, any>)[fam];
    return { name, params, description, family: fam, ui: { feature: s ? s[0] : f[0], label: s ? s[1] : f[1] }, status: s ? s[2] : 'unsupported', runnable: RUNNABLE.has(name) };
  });
}
export const commandByName = (name?: any) => commands().find((c?: any) => c.name === String(name).toUpperCase()) || null;
export const counts = () => Object.fromEntries(FAMILIES.map((f?: any) => [f.id, commands(f.id).length]));
export const statusCounts = () => { const n = { implemented: 0, stub: 0, unsupported: 0 }; for (const c of commands()) (n as Record<string, any>)[c.status]++; return n; };
/** NAME(p1, p2) text of a command */
export const signature = (c?: any) => c.name + '(' + c.params + ')';
/** the command as lines for a script (F70 "Insert into script"): its description as a comment, the signature as a statement with the parameter names to fill in -> { name, text } */
export const scriptSnippet = (c?: any) => ({ name: 'Reference: ' + c.name, text: '// ' + String(c.description || c.name).replace(/\s+/g, ' ').trim() + '\n' + c.name + ' (' + c.params + ');\n' });

// ---------------------------------------------------------------- run
const kv = (args?: any) => { const o: Record<string, any> = {}; for (const a of args) { const m = /^\s*([A-Za-z]+)\s*:\s*(.*)$/.exec(a); if (m) o[m[1].toUpperCase()] = m[2].trim(); } return o; };
const doc = (st?: any, code?: any) => { const d = st.docs[code || st.cur]; if (!d) throw new Error('no current document: CREATEDOCNEW or CREATEDOCTEXT first'); return d; };
const put = (st?: any, d?: any) => { st.docs[d.code] = d; st.cur = d.code; return d; };
const fileOut = (r?: any) => ({ ok: r.ok, files: r.ok ? [{ name: r.name, bytes: r.bytes }] : [], warnings: r.report.warnings.map((w?: any) => w.text), errors: r.report.errors.map((w?: any) => w.text), error: r.ok ? undefined : r.report.errors.map((w?: any) => w.text).join('; ') });
const withName = (o?: any, name?: any) => (name ? { ...o, files: o.files.map((f?: any) => ({ ...f, name })) } : o);
const tableExp = (fmt?: any) => (args?: any, ctx?: any) => { const tab = String(args[0] || 'activities').toLowerCase(), t = (projectTables(ctx.project, ctx.cpm, ctx.startISO) as Record<string, any>)[tab]; if (!t) return { ok: false, error: 'unknown table "' + tab + '" (activities, links, resources, assignments, costs)' }; return fileOut(buildExport({ ...ctx, table: t }, fmt, { scope: 'table', table: tab })); };
const docExp = (fmt?: any) => (args?: any, ctx?: any) => { const d = doc(ctx.state, null), bytes = DS.exportDoc(d, fmt, ctx.stamp || ''); return { ok: true, files: [{ name: args[0] || d.code + (fmt === 'xlsx' ? '.xlsx' : fmt === 'html' ? '.html' : fmt === 'json' ? '.json' : '.csv'), bytes: typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes }] }; };
const state = (ctx?: any) => (ctx.state || (ctx.state = { docs: {}, cur: null, books: {}, cmp: null, copy: null, copyOptions: {}, fileOptions: {} }));

const RUN = {
  PROJMSPXMLEXPORT: (a?: any, c?: any) => withName(fileOut(buildExport(c, 'msp', {})), a[0]),
  PROJFILEEXPORT: (a?: any, c?: any) => fileOut(buildExport(c, 'tsv', { ...(c.state && c.state.fileOptions || {}), prefix: a[0] != null ? a[0] : undefined })),
  PROJJSONEXPORT: (a?: any, c?: any) => withName(fileOut(buildExport(c, 'json', {})), a[0]),
  PROJTABEXCELEXPORT: (a?: any, c?: any) => tableExp('xlsx')(a, c), PROJTABHTMLEXPORT: (a?: any, c?: any) => tableExp('html')(a, c), PROJTABJSONEXPORT: (a?: any, c?: any) => tableExp('json')(a, c), PROJTABTEXTEXPORT: (a?: any, c?: any) => tableExp('csv')(a, c), PROJTABFILEEXPORT: (a?: any, c?: any) => tableExp('csv')(a, c),
  SETFILEEXPIMP: (a?: any, c?: any) => { const o = kv(a), s = state(c); s.fileOptions = { ...s.fileOptions, ...(o.TEXT ? { dir: o.TEXT, delimiter: '\t' } : {}), ...(o.DELIMITER ? { delimiter: o.DELIMITER === 'TAB' ? '\t' : o.DELIMITER } : {}), ...(o.DATEORDER ? { dateOrder: o.DATEORDER } : {}) }; return { ok: true, options: s.fileOptions }; },
  CREATEPROJFILE: (a?: any, c?: any) => { const files = c.readDir ? c.readDir(state(c).fileOptions.dir) : c.files; if (!files || !files.length) return { ok: false, error: 'no table files: SETFILEEXPIMP(TEXT: dir) first' }; const r = readTsvSet(files, { dateOrder: state(c).fileOptions.dateOrder }); return r.ok ? { ok: true, project: (r as any).project, summary: (r as any).summary } : { ok: false, error: r.error }; },
  CREATEPROJJSON: (a?: any, c?: any) => readOne(a[0], c), CREATEPROJMSPXML: (a?: any, c?: any) => readOne(a[0], c), CREATEPROJPRMXER: (a?: any, c?: any) => readOne(a[0], c),
  PROJCOPYPHASEASPROJ: (a?: any, c?: any) => { const r = copyPhaseAsProject(c.project, a[0]); if (r.error) return { ok: false, error: r.error }; state(c).copy = { phase: a[0], project: r.project }; return { ok: true, activities: r.ids.length, droppedLinks: r.dropped.length, project: r.project }; },
  PROJUPDATEPHASEBYPROJ: (a?: any, c?: any) => { const cp = state(c).copy; if (!cp) return { ok: false, error: 'PROJCOPYPHASEASPROJ first' }; const r = updatePhaseByProject(c.project, a[0] || cp.phase, cp.project); return { ok: true, project: r.project, changed: r.changed, added: r.added, removed: r.removed }; },
  SETCOPYPROJ: (a?: any, c?: any) => { const o = kv(a), s = state(c); s.copyOptions = { mult: o.CMULT ? +o.CMULT : s.copyOptions.mult, prefix: o.CPREF !== undefined ? o.CPREF : s.copyOptions.prefix, suffix: o.CPOST !== undefined ? o.CPOST : s.copyOptions.suffix }; return { ok: true, options: s.copyOptions, warnings: o.CFROM || o.CREPL ? ['CFROM / CREPL (replace text in codes) are not supported: prefix, suffix and multiplier are'] : [] }; },
  PROJINSPROJASPHASE: (a?: any, c?: any) => { const cp = state(c).copy; if (!cp) return { ok: false, error: 'PROJCOPYPHASEASPROJ first' }; const r = insertProjectAsPhase(c.project, cp.project, { ...state(c).copyOptions, phase: a[0] ? a[0] + ' (copy)' : cp.phase + ' (copy)' }); return r.error ? { ok: false, error: r.error } : { ok: true, project: r.project, ids: r.ids }; },
  CREATEDOCNEW: (a?: any, c?: any) => ({ ok: true, doc: put(state(c), DS.newDoc(a[0], a[1] || '1')) }),
  CREATEDOCTEXT: (a?: any, c?: any) => { const bytes = c.readFile && c.readFile(a[0]); if (!bytes) return { ok: false, error: 'file not found: ' + a[0] }; const t = new TextDecoder().decode(bytes).replace(/^﻿/, '').split(/\r?\n/).filter(Boolean).map((l?: any) => l.split('\t')); return { ok: true, doc: put(state(c), DS.fromTable({ title: a[0].replace(/\.[^.]+$/, ''), cols: t[0], rows: t.slice(1) }, { code: a[0].replace(/\.[^.]+$/, '').toUpperCase().slice(0, 12) })) }; },
  CREATEDOCJSON: (a?: any, c?: any) => { const bytes = c.readFile && c.readFile(a[0]); if (!bytes) return { ok: false, error: 'file not found: ' + a[0] }; const j = JSON.parse(new TextDecoder().decode(bytes)); if (!Array.isArray(j.columns) || !Array.isArray(j.rows)) return { ok: false, error: 'not a document JSON (columns and rows)' }; return { ok: true, doc: put(state(c), DS.fromTable({ title: j.title || a[0], cols: j.columns, rows: j.rows.map((r?: any) => Object.values(r)) }, { code: String(j.title || 'DOC').toUpperCase().slice(0, 12) })) }; },
  DELETEDOC: (a?: any, c?: any) => { const s = state(c); if (!s.docs[a[0]]) return { ok: false, error: 'no document ' + a[0] }; delete s.docs[a[0]]; if (s.cur === a[0]) s.cur = null; return { ok: true }; },
  DOCADDFIELD: (a?: any, c?: any) => ({ ok: true, doc: put(state(c), DS.addField(doc(state(c)), a[0], a[1], a[2])) }), DOCDELFIELD: (a?: any, c?: any) => ({ ok: true, doc: put(state(c), DS.delField(doc(state(c)), a[0])) }),
  DOCSETKEYFIELD: (a?: any, c?: any) => ({ ok: true, doc: put(state(c), DS.setKey(doc(state(c)), a[0])) }),
  DOCAPPLYFILTERVALUES: (a?: any, c?: any) => ({ ok: true, doc: put(state(c), DS.applyFilter(doc(state(c)), a[0], a[1], a[2])) }), DOCCLEARFILTER: (a?: any, c?: any) => ({ ok: true, doc: put(state(c), DS.clearFilter(doc(state(c)))) }), DOCINVERTFILTER: (a?: any, c?: any) => ({ ok: true, doc: put(state(c), DS.invertFilter(doc(state(c)))) }),
  DOCRUNFORMULA: (a?: any, c?: any) => { const r = DS.runFormula(doc(state(c)), a[0]); put(state(c), r.doc); return { ok: !r.errors.length, doc: r.doc, changed: r.changed, errors: r.errors.map((e?: any) => 'row ' + e.row + ' ' + e.key + ': ' + e.message), error: r.errors.length ? r.errors.length + ' rows failed' : undefined }; },
  DOCCOMPAREDOC: (a?: any, c?: any) => { const s = state(c), other = findDoc(c, a[0]); s.cmp = DS.compareDocs(doc(s), other, { fields: s.cmpFields }); return { ok: true, compare: s.cmp }; }, DOCDELCOMPARE: (a?: any, c?: any) => { state(c).cmp = null; return { ok: true }; },
  DOCMERGEDOC: (a?: any, c?: any) => { const s = state(c), other = findDoc(c, a[0]), r = DS.mergeDocs(doc(s), other, mergeOpts(s)); put(s, r.doc); return { ok: true, doc: r.doc, added: r.added }; },
  DOCHIDECOLUMNS: (a?: any, c?: any) => ({ ok: true, doc: put(state(c), DS.hideColumns(doc(state(c)), a)) }), DOCSHOWCOLUMNS: (a?: any, c?: any) => ({ ok: true, doc: put(state(c), DS.showColumns(doc(state(c)), a.filter((x?: any) => !/^\d$/.test(x)))) }), DOCCLEARCOLUMNS: (a?: any, c?: any) => ({ ok: true, doc: put(state(c), DS.clearColumns(doc(state(c)))) }),
  DOCDELETEOBJECTSALL: (a?: any, c?: any) => ({ ok: true, doc: put(state(c), DS.deleteRows(doc(state(c)), 'all')) }), DOCDELETEOBJECTSFILTERED: (a?: any, c?: any) => ({ ok: true, doc: put(state(c), DS.deleteRows(doc(state(c)), 'filtered')) }),
  DOCEXCELEXPORT: (a?: any, c?: any) => docExp('xlsx')(a, c), DOCHTMLEXPORT: (a?: any, c?: any) => docExp('html')(a, c), DOCJSONEXPORT: (a?: any, c?: any) => docExp('json')(a, c), DOCTEXTEXPORT: (a?: any, c?: any) => docExp('text')(a, c), DOCFILEEXPORT: (a?: any, c?: any) => docExp('text')(a, c),
  DOCSAVEAS: (a?: any, c?: any) => { const d = doc(state(c)); return { ok: true, doc: put(state(c), { ...d, code: a[0] || d.code, ver: a[1] || d.ver }) }; },
  DOCSETPROP: (a?: any, c?: any) => { const o = kv(a), d = doc(state(c)); return { ok: true, doc: put(state(c), { ...d, code: o.CODE || d.code, ver: o.VER || d.ver, name: o.NAME || d.name, notes: o.NOTES !== undefined ? o.NOTES : d.notes }) }; },
  PROJTABDOCCOPY: (a?: any, c?: any) => {
    const tab = String(a[0] || 'activities').toLowerCase(), t = (projectTables(c.project, c.cpm, c.startISO) as Record<string, any>)[tab]; if (!t) return { ok: false, error: 'unknown table "' + tab + '"' };
    const start = tab === 'activities' && c.cpm && c.cpm.ES ? Object.fromEntries(c.project.activities.map((x?: any) => [x.id, new Date(Date.parse((c.startISO || '2024-01-01') + 'T00:00:00Z') + c.cpm.ES[x.id] * 86400000).toISOString().slice(0, 10)])) : null;
    return { ok: true, doc: put(state(c), tab === 'activities' ? { ...DS.fromProject(c.project, { code: 'ACTIVITIES', start }) } : DS.fromTable(t, { code: tab.toUpperCase().slice(0, 12), key: t.cols[0] })) };
  },
  DOCAPPLYCURRPROJTAB: (a?: any, c?: any) => applyDoc(a[0], c), DOCAPPLYPROJTAB: (a?: any, c?: any) => applyDoc(a[3] || 'ACTIVITIES', c),
  PROJAPPLYREF: (a?: any, c?: any) => { const book = state(c).books[a[0]]; if (!book) return { ok: false, error: 'no reference book ' + a[0] + ' (load it in the Reference book panel)' }; const r = applyBook(c.project, book); return r.problems.length ? { ok: false, error: 'plan gate failed: ' + r.problems.join('; ') } : { ok: true, project: r.project, changes: r.changes, hash: r.hash }; },
  // ASSUMED: "all" = every book loaded in the session, in the order loaded, each on what the previous left; the plan gate of any book stops the run and applies nothing
  PROJAPPLYREFALL: (a?: any, c?: any) => {
    const codes = Object.keys(state(c).books); if (!codes.length) return { ok: false, error: 'no reference book is loaded' };
    let project = c.project, changes: any[] = [], hash: any = null;
    for (const k of codes) { const r = RUN.PROJAPPLYREF([k], { ...c, project }); if (!r.ok) return { ok: false, error: 'book ' + k + ': ' + r.error }; project = r.project; changes = changes.concat(r.changes); hash = hash ? [hash[0], (r as any).hash[1]] : r.hash; }
    return { ok: true, project, changes, hash };
  },
  // ASSUMED: "update version number" = the next version label of refBooks.nextVersion, as the Reference book panel does
  PROJUPDATEREF: (a?: any, c?: any) => {
    const s = state(c), bad = a.find((k?: any) => !s.books[k]); if (bad !== undefined) return { ok: false, error: 'no reference book ' + bad };
    for (const k of a) s.books[k] = { ...s.books[k], version: nextVersion(s.books[k].version) };
    return { ok: true };
  },
};
// ---------------------------------------------------------------- regA: the document commands that carry options, and the rest of the F70 document family
const up = (x?: any) => String(x).trim().toUpperCase();
/** ASSUMED: the storage-name parameter of the DOC...DOC commands has no meaning here (documents live in the session and in the project's ext.F70.docs), so it is ignored.
 *  a document by code (and version when given): the session's first, else the ones saved with the project (ext.F70.docs); throws when there is none */
function findDoc(c?: any, code?: any, ver?: any) {
  const s = state(c), hit = (d?: any) => d && d.code === String(code) && (ver == null || ver === '' || String(d.ver) === String(ver));
  const d = [s.docs[code], ...((c.project && c.project.ext && c.project.ext.F70 && c.project.ext.F70.docs) || [])].find(hit);
  if (!d) throw new Error(ver ? 'no document ' + code + ' version ' + ver : 'no document ' + code);
  return d;
}
const yn = (v?: any) => /^Y/i.test(v);
/** options of DOCMERGEDOC: DOCSETMERGE and DOCSETTRANSFERFIELDS (every one on / every field when never set) */
const mergeOpts = (s?: any) => ({ ...(s.mergeOpts || {}), fields: s.transfer || null });
const needCodes = (a?: any, what?: any) => { if (!a.length) throw new Error(what + ' needs at least one field code'); return a.map(up); };
Object.assign(RUN, {
  DOCSHOW: (a?: any, c?: any) => ({ ok: true, doc: doc(state(c)) }), // headless: nothing to open, the call checks that a document is current
  DOCCLOSE: (a?: any, c?: any) => { const s = state(c); doc(s); s.cur = null; return { ok: true }; }, // ASSUMED: Spider's close drops the document window only; the document stays in the session and, if saved, in the project
  DOCSAVE: (a?: any, c?: any) => { // ASSUMED: saving a document means keeping it with the open project (ext.F70.docs), where the F70 window reads it
    const d = doc(state(c)); if (!c.project) return { ok: false, error: 'DOCSAVE needs an open project to keep the document with' };
    const f = { docs: [], books: [], audit: [], ...((c.project.ext || {}).F70 || {}) }, docs = f.docs.some((x?: any) => x.code === d.code) ? f.docs.map((x?: any) => (x.code === d.code ? d : x)) : [...f.docs, d];
    return { ok: true, project: { ...c.project, ext: { ...(c.project.ext || {}), F70: { ...f, docs } } } };
  },
  DOCAPPLYCURRPROJ: (a?: any, c?: any) => applyDoc('ACTIVITIES', c),
  DOCAPPLYPROJ: (a?: any, c?: any) => { // ASSUMED: the stored project is the file <storage>/<code>.<ver>.sprj.json that PROJSAVEAS writes; the open project is not touched
    const f = c.loadStored && c.loadStored(a[0], a[1] || '1', a[2]); if (!f) return { ok: false, error: 'no stored project ' + a[0] };
    const r = applyDoc('ACTIVITIES', { ...c, project: f.project }); return r.ok ? { ok: true, applied: r.applied, skipped: r.skipped, files: [f.dump(r.project)] } : r;
  },
  DOCSETMERGE: (a?: any, c?: any) => { // NEWROW, NEWCOL, EXISTROWEXISTCOL, EXISTROWNEWCOL (Y/N); a key not given keeps its value (all on at first). ASSUMED: EXISTROWNEWCOL fills a column this merge adds into rows that already exist; EXISTROWEXISTCOL overwrites cells of columns both documents have
    const o = kv(a), s = state(c), m = { ...(s.mergeOpts || {}) }, keys = { NEWROW: 'newRow', NEWCOL: 'newCol', EXISTROWEXISTCOL: 'existRowExistCol', EXISTROWNEWCOL: 'existRowNewCol' };
    for (const [k, to] of Object.entries(keys)) if (o[k] !== undefined) m[to] = yn(o[k]);
    s.mergeOpts = m; return { ok: true, options: m };
  },
  DOCSETCOMPARE: (a?: any, c?: any) => { const o = kv(a), s = state(c); s.cmpOpts = { baseline: yn(o.BASELINE) }; return { ok: true, options: s.cmpOpts }; }, // stub: kept, not applied (the PRD does not say which columns "remaining - actual" takes)
  DOCSETCOMPAREFIELD: (a?: any, c?: any) => { const d = doc(state(c)), cs = needCodes(a, 'DOCSETCOMPAREFIELD'); for (const x of cs) if (!d.fields.some((f?: any) => f.code === x)) throw new Error('no field ' + x); state(c).cmpFields = new Set(cs); return { ok: true }; },
  DOCSETCOMPAREFIELDALL: (a?: any, c?: any) => { state(c).cmpFields = null; return { ok: true }; },
  DOCSETCONNECTINGFIELDS: (a?: any, c?: any) => ({ ok: true, doc: put(state(c), DS.setConnecting(doc(state(c)), needCodes(a, 'DOCSETCONNECTINGFIELDS'))) }),
  DOCCLEARCONNECTINGFIELDS: (a?: any, c?: any) => ({ ok: true, doc: put(state(c), DS.setConnecting(doc(state(c)), [])) }),
  DOCSETTRANSFERFIELDS: (a?: any, c?: any) => { state(c).transfer = new Set(needCodes(a, 'DOCSETTRANSFERFIELDS')); return { ok: true }; },
  DOCCLEARTRANSFERFIELDS: (a?: any, c?: any) => { state(c).transfer = null; return { ok: true }; },
  DOCFIELDSETPROP: (a?: any, c?: any) => ({ ok: true, doc: put(state(c), DS.setFieldProp(doc(state(c)), a[0], a[1], a[2])) }),
  DOCADDROWSDOC: (a?: any, c?: any) => { const s = state(c), r = DS.mergeDocs(doc(s), findDoc(c, a[0], a[1]), { newCol: false, existRowExistCol: false, existRowNewCol: false, fields: s.transfer || null }); put(s, r.doc); return { ok: true, doc: r.doc, added: r.added }; },
  DOCADDCOLUMNDOC: (a?: any, c?: any) => { // (doccode, ver, storage, code1, name1, newcode1, ...): the column is filled by the pairing key; rows are not added
    const rest = a.slice(3); if (!rest.length || rest.length % 3) throw new Error('DOCADDCOLUMNDOC takes columns in threes after the document: code, name, new code');
    const other = findDoc(c, a[0], a[1]), cols: any[] = []; for (let i = 0; i < rest.length; i += 3) cols.push({ code: rest[i], name: rest[i + 1], newCode: rest[i + 2] });
    return { ok: true, doc: put(state(c), DS.addColumnsFrom(doc(state(c)), other, cols)) };
  },
  DOCAPPLYDOC: (a?: any, c?: any) => { // ASSUMED: the current document is merged into the named one (merge options and transfer fields apply); the named one is kept in the session, the current one stays current
    const s = state(c), target = findDoc(c, a[0], a[1]), r = DS.mergeDocs(target, doc(s), mergeOpts(s)); s.docs[target.code] = r.doc; return { ok: true, doc: r.doc, added: r.added };
  },
});

function readOne(name?: any, c?: any) {
  const bytes = c.readFile && c.readFile(name); if (!bytes) return { ok: false, error: 'file not found: ' + name };
  const A = analyze({ files: [{ name, bytes }] }, { E: c.E }); return A.ok ? { ok: true, project: A.project, summary: A.counts, findings: A.findings.map((f?: any) => f.code + ' (' + f.count + ')') } : { ok: false, error: A.error };
}
function applyDoc(tab?: any, c?: any) {
  if (String(tab || 'ACTIVITIES').toUpperCase() !== 'ACTIVITIES') return { ok: false, error: 'only the ACTIVITIES table can be applied to; "' + tab + '" has no document target here' };
  const d = doc(state(c)), p = DS.applyPreview(c.project, d, { fields: state(c).transfer }), r = DS.applyAccepted(c.project, p.rows);
  return { ok: true, project: r.project, applied: r.applied, skipped: p.skipped };
}

/** execute one command; -> { ok, error?, ...result } and, for a command that is not supported, the error names the screen to use */
export function executeCommand(name?: any, args: any = [], ctx: any = {}) {
  const c = commandByName(name); if (!c) return { ok: false, error: 'unknown command ' + String(name).toUpperCase() };
  if (c.status === 'unsupported') return { ok: false, unsupported: true, error: c.name + ' is not supported: use ' + c.ui.label + ' (' + c.ui.feature + ')' };
  if (!c.runnable) {
    const e = entryOf(c.name); // the script registry may bind a command that this single-command console does not run (it needs the session's project and state)
    const scripted = e && e.status !== 'unsupported';
    return { ok: false, screenOnly: true, error: c.name + (scripted ? ' runs in a script session (' + e.status + '), not as a single console command: the screen is ' : ' has no script binding yet: do it in ') + c.ui.label + ' (' + c.ui.feature + ')' };
  }
  state(ctx);
  try { return { command: c.name, ...(RUN as Record<string, any>)[c.name](args.map((x?: any) => String(x).trim()), ctx) }; } catch (e: any) { return { ok: false, error: c.name + ': ' + ((e && e.message) || e) }; }
}
