// I-03 Import from text: pasted or dropped text (Excel copy, CSV, a text file) -> rows -> one activity field per column -> a review of every row -> add / update on the open project.
// Pure. The write goes through activityProps.applyProps (the property dialog's rules: whole working days, ISO dates, links, resources), so no import path can store what the grid refuses.
//   ASSUMED: Spider's own "Import from text" (F4) layout is not documented; the dialog is the mock's proposal. The match key is the Activity ID (exact, case-sensitive).
//   ASSUMED: a two-digit year is 20yy; "fixed" splits on runs of two or more spaces; an empty cell leaves the field as it is (it never clears a value).
import { applyProps, propsOf } from './activityProps.ts';
import { cloneProject, defaultNewActivity, nextActivityId } from './projectEdit.ts';

export const TARGETS = ['skip', 'id', 'name', 'dur', 'snet', 'preds', 'res'];
export const ORDERS = ['DMY', 'MDY', 'YMD'];
export const MODES = ['add', 'update', 'both'];
export const orderLabel = (o: string) => o.split('').join('-');

const splitQuoted = (line: string, sep: string) => {
  const out: string[] = []; let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"' && cur === '') q = true;
    else if (c === sep) { out.push(cur); cur = ''; } else cur += c;
  }
  out.push(cur); return out;
};
const splitLine = (line: string, sep: string) => (sep === 'tab' ? line.split('\t') : sep === 'fixed' ? line.trim().split(/ {2,}/) : splitQuoted(line, sep)).map(c => c.trim());

/** the separator the first line suggests */
export function detectSep(text?: any) {
  const first = String(text || '').replace(/^﻿/, '').split(/\r?\n/).find(l => l.trim()) || '';
  const n = (c: string) => first.split(c).length - 1;
  if (n('\t')) return 'tab';
  if (n(';') && n(';') >= n(',')) return ';';
  if (n(',')) return ',';
  return /\S {2,}\S/.test(first) ? 'fixed' : 'tab';
}

/** text -> { sep, cols, headers, body, lines }; blank lines are dropped, short rows are padded, a header row is optional */
export function parseText(text?: any, { sep = 'auto', header = true }: any = {}) {
  const s = sep === 'auto' ? detectSep(text) : sep;
  const lines = String(text || '').replace(/^﻿/, '').split(/\r?\n/).filter(l => l.trim() !== '');
  const rows = lines.map(l => splitLine(l, s)), cols = rows.reduce((m, r) => Math.max(m, r.length), 0);
  rows.forEach(r => { while (r.length < cols) r.push(''); });
  const headers = header && rows.length ? rows[0] : Array.from({ length: cols }, (_, i) => 'Column ' + (i + 1));
  return { sep: s, cols, headers, body: header ? rows.slice(1) : rows, lines: lines.length };
}

const GUESS: [string, RegExp][] = [['id', /^(code|id|act(ivity)?\.? ?(id|code)|wbs ?code)$/i], ['name', /^(task|name|activity( name)?|description)$/i], ['dur', /^(dur|duration|days|wd)/i],
  ['snet', /^(start|snet|start no earlier|begin)/i], ['preds', /^(pred|predecessors?)/i], ['res', /^res/i]];
/** one target per header by its name (each target once, the rest "skip"); without a header row (A-04): three or more columns are id, name, duration by position */
export function guessTargets(headers: any[], header = true) {
  if (!header) return headers.map((_, i) => (headers.length >= 3 && i < 3 ? ['id', 'name', 'dur'][i] : 'skip'));
  const used = new Set<string>();
  return headers.map(h => { const hit = GUESS.find(([k, re]) => !used.has(k) && re.test(String(h).trim())); if (!hit) return 'skip'; used.add(hit[0]); return hit[0]; });
}

/** does the first line read as column names (two or more known names)? Empty text counts as a header, the default */
export function looksLikeHeader(text?: any, sep = 'auto') {
  const p = parseText(text, { sep, header: false });
  return !p.body.length || guessTargets(p.body[0]).filter(t => t !== 'skip').length >= 2;
}

/** '04/01/27' in a date order -> '2027-01-04'; null when it is not a real date. ISO text is always accepted. */
export function parseDate(text?: any, order = 'DMY') {
  const s = String(text || '').trim();
  let y: number, m: number, d: number, hit: RegExpExecArray | null;
  if ((hit = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s))) [y, m, d] = [+hit[1], +hit[2], +hit[3]];
  else if ((hit = /^(\d{1,4})[/.-](\d{1,2})[/.-](\d{1,4})$/.exec(s))) {
    const p = [+hit[1], +hit[2], +hit[3]];
    [y, m, d] = order === 'YMD' ? p : order === 'MDY' ? [p[2], p[0], p[1]] : [p[2], p[1], p[0]];
    if (y < 100) y += 2000;
  } else return null;
  const t = new Date(Date.UTC(y, m - 1, d));
  if (!(y >= 1900 && y <= 2200) || t.getUTCFullYear() !== y || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return null;
  return t.toISOString().slice(0, 10);
}

/** "A4, B2SS+3" -> { links, errors }; the id may hold hyphens (BR-010), so the whole token is tried as an id first */
export function parsePreds(text: any, selfId: any, ids: Set<string>) {
  const links: any[] = [], errors: string[] = [], lower = new Map([...ids].map(i => [i.toLowerCase(), i]));
  for (const raw of String(text || '').split(/[,;]/)) {
    const tok = raw.trim(); if (!tok) continue;
    let id: any = ids.has(tok) ? tok : lower.get(tok.toLowerCase()), type = 'FS', lag = 0;
    if (!id) {
      // runs of spaces are folded and a long cell is not tried: the pattern backtracks badly on both (a crafted cell froze the page)
      const m = tok.length > 200 ? null : /^(.*?)\s*(FS|SS|FF|SF)?\s*([+-]\s*\d+)?$/i.exec(tok.replace(/\s+/g, ' ')), base = m && m[1].trim();
      id = base && (ids.has(base) ? base : lower.get(base.toLowerCase()));
      if (id && m) { type = (m[2] || 'FS').toUpperCase(); lag = m[3] ? parseInt(m[3].replace(/\s/g, ''), 10) : 0; }
    }
    if (!id) errors.push('Predecessor ' + tok + ' is unknown'); else if (id === selfId) errors.push(tok + ' links to itself'); else links.push({ id, type, lag });
  }
  return { links, errors };
}
const linkText = (ls: any[]) => ls.map(l => l.id + (l.type && l.type !== 'FS' ? l.type : '') + (l.lag ? (l.lag > 0 ? '+' : '') + l.lag : '')).join(', ');

/**
 * Review every row before anything is written. mapping = one target per column. -> { mapError, rows, counts }
 * row: { n, id, name, dur, snet, preds, res, status: new | update | same | error, errors, changes: [{ field, from, to }], note }
 */
export function plan(project: any, body: any[], mapping: any[], { order = 'DMY', ctx = {} }: any = {}) {
  const at = (k: string) => mapping.indexOf(k);
  if (at('id') < 0 && at('name') < 0) return { mapError: 'key', rows: [], counts: { rows: body.length, ready: 0, errors: 0, new: 0, update: 0, same: 0 } };
  const have = new Map<any, any>(project.activities.map((a: any) => [a.id, a])), textIds = new Set<string>(), res = new Map<string, any>();
  for (const r of project.resources || []) { res.set(String(r.id).toLowerCase(), r.id); if (r.name) res.set(String(r.name).toLowerCase(), r.id); }
  const cell = (cells: any[], k: string) => (at(k) < 0 ? undefined : String(cells[at(k)] == null ? '' : cells[at(k)]).trim());
  for (const cells of body) { const id = cell(cells, 'id'); if (id) textIds.add(id); }
  const ids = new Set([...have.keys(), ...textIds]), seen = new Map<string, number>();
  const rows = body.map((cells, i) => {
    const n = i + 1, row: any = { n, id: cell(cells, 'id') || '', name: cell(cells, 'name') || '', dur: cell(cells, 'dur'), snet: cell(cells, 'snet'), preds: [], res: [], status: 'new', errors: [], changes: [], note: '' };
    const err = (m: string) => row.errors.push(m), cur = row.id ? have.get(row.id) : null;
    if (row.id) { if (seen.has(row.id)) err('Activity ID ' + row.id + ' repeats row ' + seen.get(row.id)); else seen.set(row.id, n); }
    if (!row.id && !row.name) err('The row has no Activity ID and no name');
    else if (!cur && !row.name) err('A new activity needs a name');
    if (row.dur) { if (!/^\d+$/.test(row.dur)) err('Duration ' + JSON.stringify(row.dur) + ' is not a whole number of working days'); else row.dur = +row.dur; }
    else row.dur = undefined;
    if (row.snet) { const d = parseDate(row.snet, order); if (!d) err('Start ' + JSON.stringify(row.snet).replace(/"/g, "'") + ' is not a ' + orderLabel(order) + ' date'); else row.snetIso = d; }
    const pt = cell(cells, 'preds');
    if (pt) { const r = parsePreds(pt, row.id, ids); r.errors.forEach(err); row.preds = r.links; }
    const rt = cell(cells, 'res');
    if (rt) for (const x of rt.split(/[;|]/).map(v => v.trim()).filter(Boolean)) { const rid = res.get(x.toLowerCase()); if (rid == null) err('Resource ' + x + ' is unknown'); else if (!row.res.includes(rid)) row.res.push(rid); }
    if (cur && !row.errors.length) {
      const f: any = propsOf(project, row.id, ctx), ch = (field: string, from: any, to: any) => row.changes.push({ field, from, to });
      if (row.name && row.name !== f.name) ch('name', f.name, row.name);
      if (row.dur !== undefined && String(row.dur) !== String(f.dur)) ch('dur', f.dur, row.dur);
      if (row.snetIso && row.snetIso !== f.snet) ch('snet', f.snet || '—', row.snetIso);
      if (row.preds.length && linkText(row.preds) !== linkText(f.preds.map((l: any) => ({ ...l, lag: +l.lag || 0 })))) ch('preds', linkText(f.preds.map((l: any) => ({ ...l, lag: +l.lag || 0 }))) || '—', linkText(row.preds));
      for (const r of row.res) if (!(+f.req[r] > 0)) ch('res', '—', r);
      row.note = (row.changes.length && row.name && row.name === f.name ? ['name same'] : []).concat(row.changes.map((c: any) => c.field + ' ' + c.from + '→' + c.to)).join(', ');   // the mock: "name same, dur 5→6"
    }
    row.status = row.errors.length ? 'error' : !cur ? 'new' : row.changes.length ? 'update' : 'same';
    return row;
  });
  const c = (s: string) => rows.filter(r => r.status === s).length;
  return { mapError: null, rows, counts: { rows: rows.length, ready: rows.length - c('error'), errors: c('error'), new: c('new'), update: c('update'), same: c('same') } };
}

/** the rows the mode would write (a row with an error is never written; "same" has nothing to write) */
export const eligible = (P: any, mode = 'both') => P.rows.filter((r: any) => (r.status === 'new' && mode !== 'update') || (r.status === 'update' && mode !== 'add'));

/** Write the eligible rows on a copy. -> { ok, project, added, updated, failed: [{ n, msg }] }. With errors in the text and skipErrors false nothing is written. */
export function apply(project: any, P: any, { mode = 'both', skipErrors = true, ctx = {} }: any = {}) {
  if (P.mapError) return { ok: false, project, added: [], updated: [], failed: [{ n: 0, msg: 'Map a column to Activity ID or Activity name' }] };
  if (!skipErrors && P.counts.errors) return { ok: false, project, added: [], updated: [], failed: P.rows.filter((r: any) => r.status === 'error').map((r: any) => ({ n: r.n, msg: r.errors[0] })) };
  const rows = eligible(P, mode), p = cloneProject(project), added: any[] = [], updated: any[] = [], failed: any[] = [], taken: any[] = [], useId = new Map<any, any>();
  for (const r of rows) if (r.status === 'new') { const id = r.id || nextActivityId(p, taken); taken.push(id); useId.set(r, id); p.activities.push(defaultNewActivity(p, { id, name: r.name || id, taken })); }
  let out = p;
  for (const r of rows) {
    const id = useId.get(r) || r.id, f: any = propsOf(out, id, ctx), form: any = { ...f };
    if (r.name) form.name = r.name;
    if (r.dur !== undefined) form.dur = String(r.dur);
    if (r.snetIso) form.snet = r.snetIso;
    if (r.preds.length) form.preds = r.preds.map((l: any) => ({ id: l.id, type: l.type, lag: String(l.lag) }));
    if (r.res.length) form.req = { ...f.req, ...Object.fromEntries(r.res.map((x: any) => [x, '1'])) };
    const a = applyProps(out, id, form, ctx);
    if (a.errors.length) failed.push({ n: r.n, msg: a.errors[0].msg }); else { out = a.project; (r.status === 'new' ? added : updated).push(id); }
  }
  return { ok: true, project: out, added, updated, failed };
}
