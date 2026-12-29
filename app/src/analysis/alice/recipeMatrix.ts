// ALICE Recipe Matrix (G1 + G6 + G4, docs/roadmap/alice-parity.md; format notes from the ALICE import / export / template videos):
//   parseRecipeMatrix(recipeRows, poolRows) -> { recipes, pool, warnings }     rows = arrays of cell values, header first
//   recipeProject(model, { elements?, hoursPerDay?, name? }) -> { project, meta }   an engine project (whole working days, Mon-Fri)
//   exportRecipeMatrix(model) -> { recipes: rows, pool: rows }                  the newest (19 + 20 column) template, re-importable
// Recipes sheet: one row per operation, grouped by "Unique recipe identifier" (newest) or by "Recipe Name" (Apr / Jun 2020 headers, identifiers
// given in order). Columns are found by name (trimmed, spaces ignored), so all three header versions read. Precedence cell = predecessors of the row:
// "<Number><type>[+lag h]", "^" = the Previous Elements node, "$" = this operation precedes the Next Elements node; types FS SS FF SF and the
// exact ties FaS SaS FaF SaF (engine FS / SS / FF / SF with the link flagged `exact`: the day grid cannot force a zero gap, ASSUMED close enough).
// External links: "<identifier>.<Number><type>[+lag]", a predecessor in another recipe; ASSUMED (not shown in any source): every element of
// that recipe is a predecessor, except a link to the own recipe, which stays inside the element.
// Elements: { id, recipe (identifier or name), props: { volume, ... } (el.*), supports: [element ids] }; default one element per recipe.
// Each element gets a zero-day node "<el>.^" after the "$" operations of its supports; its "^" operations follow that node.
// Hours -> days: durations and lags in hours, rounded up to whole working days (hoursPerDay, default 8). Resource pool: crews, equipment and
// cranes become resources (blank quantity = enough for every demand), $/hour x hoursPerDay = the day rate. Min..Max crews -> modes in
// ext.OPT.cfg.modes (num_crews in the formulas), the lever the strategy generator already varies. A crane list ("Crane A;Crane B" = any of them,
// ASSUMED) books the first crane; materials stay on a.alice.materials (G7 handles reusable stock).
import { strFromU8 } from 'fflate';
import { makeCalendar } from '../../engine/engine.js';
import { safeUnzip } from '../../io/safeZip.js';
import { toU8, listSheets, parseSharedStrings, parseSheet } from '../../io/xlsxGantt.js';
import { parseFormula, hoursToDays, evalAmount } from './formula.ts';
import { roundInterval, roundUpDays } from './roundUp.ts';
import { WORKWEEKS } from './operations.ts';

/** .xlsx / .xlsm bytes -> { recipes: rows, pool: rows } when a sheet's first row is a Recipe Matrix header, else null.
 *  The pool is the sheet named like "Resource pool" (any case / spacing). */
export function recipeWorkbook(input: any = undefined) {
  const pkg: any = safeUnzip(toU8(input));
  const sst: any = parseSharedStrings(pkg['xl/sharedStrings.xml'] && strFromU8(pkg['xl/sharedStrings.xml']));
  const rowsOf: any = (s: any = undefined) => {
    const { rows } = parseSheet(strFromU8(pkg[s.path]), sst), out = [];
    for (const r of [...rows.keys()].sort((a: any = undefined, b: any = undefined) => a - b)) { const arr: any[] = []; for (const [c, cell] of rows.get(r)) arr[c - 1] = cell.v ?? ''; out.push(Array.from(arr, v => v ?? '')); }
    return out;
  };
  const sheets: any = listSheets(pkg).filter(s => pkg[s.path]);
  for (const s of sheets) {
    const rows: any = rowsOf(s), head = rows.find((r: any) => r.some((c: any) => txt(c) !== ''));
    if (!isRecipeMatrix(head)) continue;
    const poolSheet: any = sheets.find((x: any) => /resource\s*pool/i.test(x.name));
    return { recipes: rows.slice(rows.indexOf(head)), pool: poolSheet ? rowsOf(poolSheet) : [] as any[], sheetName: s.name };
  }
  return null;
}

const key: any = (h: any = undefined) => String(h ?? '').toLowerCase().replace(/\s+/g, '');
const txt: any = (v: any = undefined) => (v == null ? '' : String(v).trim());
const numOrNull: any = (v: any = undefined) => (v === '' || v == null || !Number.isFinite(+v) ? null : +v);
const list: any = (v: any = undefined) => txt(v).split(';').map((s: any) => s.trim()).filter(Boolean);
export const slug: any = (s: any = undefined) => txt(s).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
const cap1: any = (s: any = undefined) => (s ? s[0].toUpperCase() + s.slice(1).toLowerCase() : s);
const COLS: Record<string, any> = { uniquerecipeidentifier: 'uid', recipename: 'name', recipetype: 'type', number: 'num', operationname: 'op', precedence: 'prec', externallinks: 'ext', subcontractor: 'sub', crewtype: 'crew', 'min.crewsrequired': 'min', 'max.crewsrequired': 'max', equipmenttype: 'eq', 'qty.equipmentrequired': 'eqQty', cranetype: 'crane', material: 'mat', action: 'action', 'qty.materialrequired': 'matQty', productionrate: 'rate', 'aliceduration(hours)': 'dur' };
const TYPES: Record<string, any> = { FS: ['FS', false], SS: ['SS', false], FF: ['FF', false], SF: ['SF', false], FaS: ['FS', true], SaS: ['SS', true], FaF: ['FF', true], SaF: ['SF', true] };

export function isRecipeMatrix(header: any = undefined) {
  const k: any = new Set((header || []).map(key));
  return k.has('recipename') && k.has('operationname') && k.has('precedence');
}

/** "3FS,2FS+4,^SS,$FS+2" -> { links: [{ ref, type, lagH }], errors }; external: "15.1FS" -> { uid, ref, type, lagH } */
export function parsePrecedence(cell: any = undefined, external: any = false) {
  const links: any = [], errors = [];
  for (const tok of txt(cell).split(',').map((s: any) => s.trim()).filter(Boolean)) {
    const m: any = external ? tok.match(/^(\d+)\.(\d+)(FS|SS|FF|SF|FaS|SaS|FaF|SaF)(?:\+(\d+(?:\.\d+)?))?$/) : tok.match(/^(\d+|\^|\$)(FS|SS|FF|SF|FaS|SaS|FaF|SaF)(?:\+(\d+(?:\.\d+)?))?$/);
    if (!m) { errors.push(tok); continue; }
    if (external) links.push({ uid: +m[1], ref: +m[2], type: m[3], lagH: m[4] ? +m[4] : 0 });
    else links.push({ ref: /^\d+$/.test(m[1]) ? +m[1] : m[1], type: m[2], lagH: m[3] ? +m[3] : 0 });
  }
  return { links, errors };
}

function parsePool(rows: any = undefined) {
  const pool: any = { crews: [] as any[], equipment: [] as any[], cranes: [] as any[], materials: [] as any[], rateList: [] as any[], rates: {} as Record<string, any> };
  const header: any = (rows || [])[0] || [];
  const ANCHOR: Record<string, any> = { subcontractor: 'crews', trade: 'crews', crew: 'crews', equipment: 'equipment', cranes: 'cranes', material: 'materials', productionrate: 'rateList' };
  const FIELD: Record<string, any> = { subcontractor: 'sub', trade: 'trade', crew: 'name', 'qty.available': 'qty', '$/hour': 'rate', '#people/crew': 'people', equipment: 'name', cranes: 'name', 'radius(ft)': 'radiusFt', 'movetime(hrs)': 'moveH', material: 'name', type: 'type', '$/unit': 'unitCost', productionrate: 'name', 'qty/hr': 'value' };
  const cols: any[] = []; let table: any = null;
  header.forEach((h: any = undefined, i: any = undefined) => {
    const k: any = key(h);
    if (ANCHOR[k]) table = ANCHOR[k];
    if (!table) return;
    const f: any = FIELD[k] || (table === 'rateList' && k === '' && !cols.some(c => c.table === 'rateList' && c.f === 'value') ? 'value' : null);
    if (f) cols.push({ i, table, f });
  });
  const TEXT: any = new Set(['sub', 'trade', 'name', 'type']);
  for (const r of rows.slice(1)) {
    const rec: Record<string, any> = {};
    for (const c of cols) (rec[c.table] ||= {})[c.f] = TEXT.has(c.f) ? txt(r[c.i]) : numOrNull(r[c.i]);
    for (const [t, o] of Object.entries(rec)) {
      if (!o.name) continue;
      if (t === 'materials') o.type = cap1(o.type);
      pool[t].push(o);
    }
  }
  for (const r of pool.rateList) pool.rates[slug(r.name)] = r.value;
  return pool;
}

export function parseRecipeMatrix(recipeRows: any = undefined, poolRows: any = []) {
  const warnings: any = [], rows = (recipeRows || []).filter((r: any) => r && r.some((c: any) => txt(c) !== ''));
  const col: Record<string, any> = {};
  (rows[0] || []).forEach((h: any = undefined, i: any = undefined) => { const f: any = COLS[key(h)]; if (f && !(f in col)) col[f] = i; });
  const get: any = (r: any = undefined, f: any = undefined) => (f in col ? r[col[f]] : '');
  const byKey: any = new Map(), recipes = [];
  for (const r of rows.slice(1)) {
    const name: any = txt(get(r, 'name')), k = 'uid' in col ? txt(get(r, 'uid')) : name;
    if (!byKey.has(k)) { const rec: any = { uid: 'uid' in col && numOrNull(get(r, 'uid')) != null ? +get(r, 'uid') : recipes.length + 1, name, type: cap1(txt(get(r, 'type'))) || 'Construction', ops: [] as any[] }; byKey.set(k, rec); recipes.push(rec); }
    const eqNames: any = list(get(r, 'eq')), eqQty = list(get(r, 'eqQty')), mats = list(get(r, 'mat')), acts = list(get(r, 'action')), matQty = list(get(r, 'matQty'));
    byKey.get(k).ops.push({
      num: numOrNull(get(r, 'num')), name: txt(get(r, 'op')), precedence: txt(get(r, 'prec')), external: txt(get(r, 'ext')),
      sub: txt(get(r, 'sub')), crew: txt(get(r, 'crew')), min: numOrNull(get(r, 'min')) ?? 1, max: numOrNull(get(r, 'max')) ?? (numOrNull(get(r, 'min')) ?? 1),
      equipment: eqNames.map((n: any = undefined, i: any = undefined) => ({ name: n, qty: eqQty[i] ?? eqQty[0] ?? '1' })), cranes: list(get(r, 'crane')),
      materials: mats.map((n: any = undefined, i: any = undefined) => ({ name: n, action: acts[i] ?? acts[0] ?? 'Requires', qty: matQty[i] ?? matQty[0] ?? '1' })),
      rates: list(get(r, 'rate')), duration: txt(get(r, 'dur')),
    });
  }
  for (const rec of recipes) {
    const nums: any = new Set(rec.ops.map((o: any) => o.num));
    for (const o of rec.ops) {
      if (o.num == null) warnings.push(`${rec.name}: operation "${o.name}" has no Number`);
      const p: any = parsePrecedence(o.precedence);
      for (const e of p.errors) warnings.push(`${rec.name} #${o.num}: precedence "${e}" not read`);
      for (const l of p.links) if (typeof l.ref === 'number' && !nums.has(l.ref)) warnings.push(`${rec.name} #${o.num}: precedence "${l.ref}${l.type}" names no operation of this recipe`);
      for (const e of parsePrecedence(o.external, true).errors) warnings.push(`${rec.name} #${o.num}: external link "${e}" not read`);
      if (o.min > o.max) warnings.push(`${rec.name} #${o.num}: Min. Crews ${o.min} > Max. Crews ${o.max}`);
    }
  }
  return { recipes, pool: parsePool(poolRows), warnings };
}

const NO_CREW: any = /^(no crew required)?$/i;

export function recipeProject(model: any = undefined, { elements, hoursPerDay = 8, name = 'Recipe Matrix', roundUp = 1 }: any = {}) {
  const warnings: any = [], pool = model.pool, recipes = model.recipes;
  const recipeOf: any = (ref: any = undefined) => recipes.find((r: any) => r.uid === ref) || recipes.find((r: any) => r.name === ref);
  const used: any = new Set();
  const els: any = elements || recipes.map((r: any) => { let id: any = txt(r.name).replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'R' + r.uid; if (used.has(id)) id += '_' + r.uid; used.add(id); return { id, recipe: r.uid }; });
  const resources: any = new Map(), demand: any = {};
  const addRes: any = (nameIn: any = undefined, kind: any = undefined, qty: any = undefined, rateH: any = undefined, extra: any = {}) => { const id: any = slug(nameIn); if (!resources.has(id)) resources.set(id, { id, name: nameIn, kind, cap: qty, rate: (rateH || 0) * hoursPerDay, ...extra }); return id; };
  for (const c of pool.crews) addRes(c.name, 'crew', c.qty, c.rate, { subcontractor: c.sub, trade: c.trade, people: c.people });
  for (const e of pool.equipment) addRes(e.name, 'equipment', e.qty, e.rate);
  for (const c of pool.cranes) addRes(c.name, 'crane', c.qty, c.rate, { radiusFt: c.radiusFt, moveH: c.moveH });
  const prVars: any = Object.fromEntries(Object.entries(pool.rates).map(([k, v]: any = undefined) => ['pr.' + k, v]));
  const step: any = roundInterval(roundUp);
  const toLink: any = (id: any = undefined, type: any = undefined, lagH: any = undefined) => { const [t, exact] = TYPES[type]; const l: any = { id, type: t, lag: hoursToDays(lagH, hoursPerDay) }; if (exact) l.exact = true; return l; };
  const activities: any = [], modes: any = {}, instances = new Map();
  for (const el of els) { const r: any = recipeOf(el.recipe); if (!r) { warnings.push(`element ${el.id}: no recipe "${el.recipe}"`); continue; } if (!instances.has(r.uid)) instances.set(r.uid, []); instances.get(r.uid).push(el.id); }
  const exitsOf: any = new Map(); // element -> [{ id, type, lagH }] of its "$" operations
  for (const el of els) {
    const r: any = recipeOf(el.recipe); if (!r) continue;
    const props: any = el.props || {}, elVars: any = { 'el.num_elements': 1 };
    for (const [k, v] of Object.entries(props)) if (typeof v === 'number') { elVars['el.' + k] = v; elVars['el.$.' + k] = v; }
    const wbs: any = `${r.name} · ${el.id}`, exits = [];
    activities.push({ id: el.id + '.^', name: `${r.name} ${el.id}: previous elements`, dur: 0, preds: [] as any[], req: {} as Record<string, any>, cal: 'wd5', crash: null, wbs, alice: { element: el.id, recipe: r.uid, node: '^' } });
    const nums: any = new Set(r.ops.map((o: any) => o.num));
    for (const o of r.ops) {
      const id: any = `${el.id}.${o.num}`, crewPool = pool.crews.find((c: any) => c.name === o.crew);
      const variant: any = (nc: any = undefined) => {
        const vars: any = { ...elVars, ...prVars, num_crews: nc, num_crew_size: crewPool?.people ?? 1 }, req: any = {}, amountErrors = [];
        if (!NO_CREW.test(o.crew)) { const id: any = addRes(o.crew, 'crew', null, 0); req[id] = nc; vars['res.' + id] = nc; }
        for (const e of o.equipment) {
          const q: any = evalAmount(e.qty == null || String(e.qty).trim() === '' ? '1' : e.qty, vars);
          vars['eq.' + slug(e.name)] = q.ok ? q.value : NaN;
          const id: any = addRes(e.name, 'equipment', null, 0);
          if (q.ok) { const u: any = Math.ceil(q.value - 1e-9); if (u > 0) { req[id] = u; vars['res.' + id] = u; } }
          else amountErrors.push(`${e.name}: #VALUE`);
        }
        if (o.cranes[0] && pool.cranes.some((c: any) => c.name === o.cranes[0])) req[slug(o.cranes[0])] = 1;
        for (const m of o.materials) { const q: any = parseFormula(m.qty); vars['mat.' + slug(m.name)] = q.ok ? q.fn(vars) : NaN; }
        for (const extra of o.amounts || []) {
          const q: any = evalAmount(extra.qty, vars);
          if (!q.ok) { amountErrors.push(`${extra.name || extra.qty}: #VALUE`); continue; }
          const id: any = addRes(extra.name, extra.kind || 'crew', null, 0);
          const u: any = Math.ceil(q.value - 1e-9);
          if (u > 0) { req[id] = u; vars['res.' + id] = q.value; }
        }
        const f: any = parseFormula(o.duration || '0'), h = f.ok ? f.fn(vars) : NaN;
        return { hours: h, dur: Number.isFinite(h) ? roundUpDays(hoursToDays(h, hoursPerDay), step) : null, req, vars, amountErrors };
      };
      const base: any = variant(o.min), hpdOp = (o.calendar && (WORKWEEKS as any)[o.calendar]) || hoursPerDay; // G19 / G9: set in the Recipes window, not part of the matrix
      if (hpdOp !== hoursPerDay && Number.isFinite(base.hours)) base.dur = roundUpDays(hoursToDays(base.hours, hpdOp), step);
      if (base.dur == null) warnings.push(`${wbs} #${o.num} ${o.name}: DURATION ERROR "${o.duration}" (#VALUE), 1 day used`);
      if (base.amountErrors.length) warnings.push(`${wbs} #${o.num} ${o.name}: ${base.amountErrors.join('; ')}`);
      const preds: any[] = [];
      for (const l of parsePrecedence(o.precedence).links) {
        if (l.ref === '^') preds.push(toLink(el.id + '.^', l.type, l.lagH));
        else if (l.ref === '$') exits.push({ id, type: l.type, lagH: l.lagH });
        else if (nums.has(l.ref)) preds.push(toLink(`${el.id}.${l.ref}`, l.type, l.lagH));
      }
      for (const x of parsePrecedence(o.external, true).links) {
        const from: any = x.uid === r.uid ? [el.id] : instances.get(x.uid) || [];
        if (!from.length) warnings.push(`${wbs} #${o.num}: external link ${x.uid}.${x.ref}${x.type} names no element of recipe ${x.uid}`);
        for (const e of from) preds.push(toLink(`${e}.${x.ref}`, x.type, x.lagH));
      }
      activities.push({ id, name: o.name, dur: base.dur ?? 1, preds, req: base.req, cal: 'wd5', crash: null, wbs, ...(o.continuous ? { intr: { continuous: true } } : {} as Record<string, any>),
        alice: { element: el.id, recipe: r.uid, num: o.num, type: r.type, subcontractor: o.sub, hours: base.hours, materials: o.materials.map((m: any) => ({ ...m, amount: base.vars['mat.' + slug(m.name)] })), cranes: o.cranes, rates: o.rates, ...(base.amountErrors.length ? { amountErrors: base.amountErrors } : {} as Record<string, any>), ...(o.calendar ? { calendar: o.calendar } : {} as Record<string, any>), ...(o.continuous ? { continuous: true } : {} as Record<string, any>) } });
      if (o.max > o.min) modes[id] = Array.from({ length: o.max - o.min + 1 }, (_: any = undefined, i: any = undefined) => { const v: any = variant(o.min + i); return { name: `${o.min + i} crew${o.min + i > 1 ? 's' : ''}`, dur: v.dur ?? 1, req: v.req, cost: 0 }; });
    }
    exitsOf.set(el.id, exits);
  }
  const ids: any = new Set(activities.map((a: any) => a.id));
  for (const a of activities) a.preds = a.preds.filter((l: any) => ids.has(l.id) || (warnings.push(`${a.id}: predecessor ${l.id} does not exist`), false));
  for (const el of els) {
    const node: any = activities.find((a: any) => a.id === el.id + '.^'); if (!node) continue;
    for (const s of el.supports || []) {
      if (!exitsOf.has(s)) { warnings.push(`element ${el.id}: support ${s} is not an element`); continue; }
      for (const x of exitsOf.get(s)) node.preds.push(toLink(x.id, x.type, x.lagH));
    }
  }
  for (const a of activities) for (const [rid, u] of Object.entries(a.req)) demand[rid] = (demand[rid] || 0) + u;
  const res: any = [...resources.values()].filter(r => demand[r.id]).map(r => ({ ...r, cap: r.cap ?? Math.max(1, demand[r.id]) }));
  const horizon: any = Math.max(200, 2 * activities.reduce((s: any = undefined, a: any = undefined) => s + a.dur + a.preds.reduce((t: any = undefined, l: any = undefined) => t + Math.max(0, l.lag), 0), 0) + 60);
  const project: any = {
    key: 'custom', name, unit: 'd', horizon, defaultCal: 'wd5',
    calendars: { wd5: makeCalendar('wd5', 'Mon-Fri', [1, 1, 1, 1, 1, 0, 0], 0, horizon) },
    resources: res, activities, dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: 'USD',
    ext: { OPT: { cfg: { modes } } }, alice: { hoursPerDay, materials: pool.materials, rates: pool.rateList, model, elements: els },
  };
  return { project, meta: { warnings: [...model.warnings, ...warnings], hoursPerDay, elements: els, aliceRecipes: true, sheetName: name } };
}

const HEAD: any = ['Unique recipe identifier', 'Recipe Name', 'Recipe Type', 'Number', 'Operation name', 'Precedence', 'External links', 'Subcontractor', 'Crew Type', 'Min. Crews Required', 'Max. Crews Required', 'Equipment type', 'Qty. Equipment Required', 'Crane type', 'Material', 'Action', 'Qty. Material Required', 'Production rate', 'ALICE duration (hours)'];
const POOL_HEAD: any = ['Subcontractor', 'Trade', 'Crew', 'Qty. Available', '$/ hour', '#people/crew', 'Equipment', 'Qty. Available', '$/ hour', 'Cranes', 'Radius (ft)', 'Move time (hrs)', 'Qty. Available', '$/ hour', 'Material', 'Type', 'Qty. Available', '$/ unit', 'Production rate', 'Qty/hr'];

export function exportRecipeMatrix(model: any = undefined) {
  const j: any = (xs: any = undefined, f: any = undefined) => xs.map(f).join(';');
  const recipes: any = [HEAD, ...model.recipes.flatMap((r: any) => r.ops.map((o: any) => [r.uid, r.name, r.type, o.num ?? '', o.name, o.precedence, o.external, o.sub, o.crew, o.min, o.max,
    j(o.equipment, (e: any) => e.name), j(o.equipment, (e: any) => e.qty), o.cranes.join(';'), j(o.materials, (m: any) => m.name), j(o.materials, (m: any) => m.action), j(o.materials, (m: any) => m.qty), o.rates.join(';'), o.duration]))];
  const p: any = model.pool, n = Math.max(p.crews.length, p.equipment.length, p.cranes.length, p.materials.length, p.rateList.length), v = (x: any = undefined) => x ?? '';
  const pool: any = [POOL_HEAD];
  for (let i: any = 0; i < n; i++) {
    const c: any = p.crews[i] || {}, e = p.equipment[i] || {}, k = p.cranes[i] || {}, m = p.materials[i] || {}, r = p.rateList[i] || {};
    pool.push([v(c.sub), v(c.trade), v(c.name), v(c.qty), v(c.rate), v(c.people), v(e.name), v(e.qty), v(e.rate), v(k.name), v(k.radiusFt), v(k.moveH), v(k.qty), v(k.rate), v(m.name), v(m.type), v(m.qty), v(m.unitCost), v(r.name), v(r.value)]);
  }
  return { recipes, pool };
}

/** CSV bytes -> rows (quoted cells, doubled quotes, line breaks inside quotes, BOM); numeric cells as numbers, like csvToWorkbook. */
export function csvRows(input: any = undefined) {
  const s: any = (typeof input === 'string' ? input : new TextDecoder('utf-8').decode(input)).replace(/^﻿/, '');
  const rows: any[] = []; let row: any = [], cur = '', q = false;
  const cell: any = () => { row.push(cur.trim() !== '' && !Number.isNaN(Number(cur)) ? +cur : cur); cur = ''; };
  for (let i: any = 0; i < s.length; i++) {
    const ch: any = s[i];
    if (q) { if (ch === '"') { if (s[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
    else if (ch === '"') q = true;
    else if (ch === ',') cell();
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && s[i + 1] === '\n') i++; cell(); rows.push(row); row = []; }
    else cur += ch;
  }
  if (cur !== '' || row.length) { cell(); rows.push(row); }
  return rows;
}
