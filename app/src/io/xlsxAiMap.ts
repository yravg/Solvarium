// AI import: when no built-in or learned template fits a workbook, the configured model maps its columns to a template.
// Only sheet names, the header row and ≤15 sample rows are sent. The answer is validated, dry-run through the same
// parser as every template, and shown in the import preview; nothing is saved as a learned template until confirmed.
import { strFromU8 } from 'fflate';
import { safeUnzip } from './safeZip.ts';
import { toU8, listSheets, parseSharedStrings, parseSheet, sheetCandidates } from './xlsxGantt.js';
import { applyTemplate, headerFingerprint, normHeader, BUILTIN_TEMPLATES } from './xlsxTemplates.ts';
import { bestEffort } from '../util/safe.js';

const FIELDS = ['id', 'name', 'duration', 'start', 'finish', 'float', 'progress'];
export const AI_SYSTEM = `You map a schedule spreadsheet's columns for an importer. Reply with ONE JSON object only, no prose:
{"columns":{"id":"<exact header text>","name":"...","duration":"...","start":"...","finish":"...","float":"...","progress":"..."},"indentWbs":true|false,"note":"<one short sentence>"}
Use the exact header text from the sheet. Omit a field the sheet does not have. "start" and "finish" are required; "id" or "name" is required.
indentWbs = true when row hierarchy is shown by leading spaces in the id/name column (parent rows summarise children).`;

/** Sample of the sheet the AI sees: { sheet, rows: string[][] } — header-looking row plus up to 15 rows below it. */
export function sampleSheet(input: any, sheetName: any) {
  const pkg = safeUnzip(toU8(input)); const sheets = listSheets(pkg);
  const sst = parseSharedStrings(pkg['xl/sharedStrings.xml'] && strFromU8(pkg['xl/sharedStrings.xml']));
  const sheet = (sheetName && sheets.find(s => s.name === sheetName)) || sheetCandidates(sheets).find(s => pkg[s.path]);
  if (!sheet) return null;
  const { rows } = parseSheet(strFromU8(pkg[sheet.path]), sst);
  const fp = headerFingerprint(rows); const start = fp ? fp.row : 1;
  const out = [];
  for (let r = start; r < start + 16; r++) {
    const cells = rows.get(r); if (!cells) continue;
    const maxC = Math.max(...cells.keys()); const line = [];
    for (let c = 1; c <= Math.min(maxC, 20); c++) { const v = cells.get(c)?.v; line.push(v == null ? '' : String(v).slice(0, 40)); }
    out.push(line);
  }
  return { sheet: sheet.name, rows: out, fingerprint: fp && fp.headers };
}

const esc = (s: any) => [...s].map(c => (('.*+?^$'+'{}()|[]'+String.fromCharCode(92)).includes(c) ? String.fromCharCode(92) + c : c)).join('');
/** Validate the model's JSON against the sampled headers → template or { error }. Never trusts header names it cannot find. */
export function templateFromAi(json: any, sample: any) {
  let j = json; if (typeof j === 'string') { const m = j.match(/\{[\s\S]*\}/); try { j = JSON.parse(m ? m[0] : j); } catch { return { error: 'The model did not return valid JSON.' }; } }
  if (!j || typeof j.columns !== 'object') return { error: 'The model returned no column mapping.' };
  const headers = new Set((sample.rows[0] || []).map(normHeader));
  const columns: Record<string, any> = {};
  for (const f of FIELDS) {
    const h = j.columns[f]; if (h == null || h === '') continue;
    if (typeof h !== 'string' || !headers.has(normHeader(h))) return { error: `Mapped ${f} to "${h}", which is not a column of this sheet.` };
    columns[f] = ['^' + esc(normHeader(h)).replace(/ /g, ' ') + '$'];
  }
  if (!columns.start || !columns.finish || !(columns.id || columns.name)) return { error: 'Start, finish and an id or name column are required.' };
  if (!columns.id) columns.id = columns.name;
  return { id: 'learned-' + (sample.fingerprint || '').split('|').join('-').replace(/[^a-z0-9-]/g, '').slice(0, 40), name: 'Learned: ' + sample.sheet, version: 1, builtin: false,
    columns, required: ['id', 'start', 'finish'], indentWbs: !!j.indentWbs, note: typeof j.note === 'string' ? j.note.slice(0, 160) : '', fingerprint: sample.fingerprint || null };
}

/** chat(system, messages) → reply { text }. Returns { template, result } or { error }. */
export async function aiMapWorkbook(input: any, chat: any, opts: any = {}) {
  const sample = sampleSheet(input, opts.sheet); if (!sample) return { error: 'No readable sheet.' };
  const reply = await chat(AI_SYSTEM, [{ role: 'user', content: `Sheet "${sample.sheet}". First row = header. Rows (tab-separated):\n` + sample.rows.map(r => r.join('\t')).join('\n') }]);
  const template = templateFromAi(reply.text || reply, sample); if (template.error) return template;
  let result; try { result = applyTemplate(template as any, input, { ...opts, sheet: sample.sheet }); } catch (e: any) { return { error: e.message }; }
  if (!result) return { error: 'The mapping found no dated activities in this sheet.' };
  return { template, result };
}

// ── learned template store: browser-local + committed files (app/templates/import/*.json) ──
const LS = 'airl.import.templates.v1';
export function loadLearned(storage = globalThis.localStorage, shipped: any[] = []) {
  let local: any[] = []; try { local = JSON.parse(storage?.getItem(LS) || '[]'); } catch (e) { bestEffort('read learned templates')(e); }
  const seen = new Set(BUILTIN_TEMPLATES.map(t => t.id)); // a learned template can never shadow a built-in
  return [...local, ...shipped].filter(t => t && t.columns && !seen.has(t.id) && seen.add(t.id));
}
export function saveLearned(template: any, meta: any, storage = globalThis.localStorage) {
  const rec = { ...template, learned: { at: new Date().toISOString().slice(0, 10), file: meta.file || '', model: meta.model || '', rows: meta.rows || 0 } };
  const cur = loadLearned(storage).filter(t => t.id !== rec.id);
  try { storage?.setItem(LS, JSON.stringify([rec, ...cur])); } catch (e) { bestEffort('save learned templates')(e); }
  return rec;
}
export const exportLearned = (storage = globalThis.localStorage) => JSON.stringify(loadLearned(storage), null, 2);
