// One reader dispatch for every schedule file (header import, drag-drop, Submittals Receive): detect the format from
// name + content and build the engine project. Throws an Error with a plain-language message; PSPLIB .sm text is
// returned as { kind: 'SM', text } for the caller's own loader.
import { decodeXERBytes, xerToProject, writeXER } from './xer.js';
import { p6xmlToProject } from './p6xml.js';
import { mspxmlToProject, isMSPXML } from './mspxml.js';
import { xmlProblem, noActivities } from './importCheck.js';
import { guardUpload } from './uploadGuard.js';
import { spiderToProject } from './spider.js';
import { readGanttWorkbook, ganttToProject, taskSheetToProject, csvToWorkbook } from './xlsxGantt.js';
import { importWithTemplates } from './xlsxTemplates.js';
import { tr } from '../i18n/index.js';

/** buf: ArrayBuffer of the file → { kind: 'XLSX'|'XER'|'MSPXML'|'P6XML'|'SPJ', project, meta, xerText } or { kind: 'SM', text }. */
export function readSchedule(buf, name = '', opts = {}) {
  const ext = (name.match(/\.([^.]+)$/) || [, ''])[1].toLowerCase();
  const bytes = new Uint8Array(buf);
  const pre = guardUpload(bytes, name);
  if (pre) throw new Error(pre);
  if (ext === 'csv') buf = csvToWorkbook(buf);
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 4096)).trimStart();
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4B;
  let kind, project, meta, xerText = null;
  if (isZip || ext === 'xlsx' || ext === 'xlsm' || ext === 'csv') {
    kind = 'XLSX';
    const so = opts.sheet ? { sheet: opts.sheet } : {};
    let gantt = null;
    try { gantt = readGanttWorkbook(buf, so); } catch (err) { if (!/No daily date header/.test(err.message)) throw err; }
    if (gantt) ({ project, meta } = ganttToProject(gantt, { linkAcrossVessels: !!opts.linkAcrossVessels }));
    else { // task table (Task / Start / End columns), no bar chart; other layouts (P6 activity table…) via the template registry
      try { ({ project, meta } = taskSheetToProject(buf, so)); }
      catch (err) { const t = /No task table/.test(err.message) && importWithTemplates(buf, so, opts && opts.learnedTemplates); if (!t) throw err; ({ project, meta } = t); }
    }
    meta.sheetNames = meta.sheetNames || [meta.sheetName];
  } else if (head.startsWith('ERMHDR') || ext === 'xer') {
    kind = 'XER';
    xerText = decodeXERBytes(bytes);
    ({ project, meta } = xerToProject(xerText, {}));
  } else if (head.startsWith('<') || ext === 'xml' || ext === 'p6xml') {
    // P6 XML or MS Project XML: mapped onto XER tables, so parity and write-back read it like an XER (F04)
    const text = new TextDecoder('utf-8').decode(bytes).replace(/^﻿/, '');
    const bad = xmlProblem(text);
    if (bad) throw new Error(bad);
    const msp = isMSPXML(text.slice(0, 4096));
    kind = msp ? 'MSPXML' : 'P6XML';
    let px; ({ project, meta, px } = msp ? mspxmlToProject(text, {}) : p6xmlToProject(text, {}));
    xerText = writeXER(px);
  } else if (head.startsWith('{') || head.startsWith('[') || ext === 'json') {
    kind = 'SPJ';
    const text = new TextDecoder('utf-8').decode(bytes);
    let obj; try { obj = JSON.parse(text); } catch (e) { throw new Error(tr('parity.import_json_malformed', { detail: e.message })); }
    if (!obj || !Array.isArray(obj.activities)) throw new Error('JSON has no "activities" array (expected a Spider Project export)');
    ({ project, meta } = spiderToProject(obj, {}));
  } else {
    return { kind: 'SM', text: new TextDecoder('utf-8').decode(bytes) };
  }
  const none = noActivities(project);
  if (none) throw new Error(none);
  return { kind, project, meta: meta || {}, xerText };
}
