#!/usr/bin/env node
// Own PRD record and numbers (no Hub needed). Record: docs/requirements/prd-record.json, overview PRD-RECORD.md beside it.
//   new <AREA> "<title>" [--prd <md>] [--owner <name>]   next free number for AREA (record, PRD tables, PRD: footers)
//   register <ID> "<title>" --prd <md> [--status s]        add an owner-named id (CHAT-100, PRD-REC) that is not in the record yet
//   set <ID> <status> [--commit <sha>] [--note "..."]      status: planned | building | done | partial | missing | blocked
//   list [--area X] [--status Y]   counts   render   seed (idempotent: imports PRD-table ids)   check (exit 1 on errors)
// Env (tests and offline use): PRD_RECORD = record path, PRD_REQ_DIR = PRD folder, PRD_LOG_FILE = footer text instead of git,
// PRD_NO_GIT=1 = no footers. Hub T-xx-yy codes are never read as family ids.
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join, relative, resolve, isAbsolute, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const RECORD = resolve(process.env.PRD_RECORD || join(ROOT, 'docs/requirements/prd-record.json'));
const REQ = resolve(process.env.PRD_REQ_DIR || join(ROOT, 'docs/requirements'));
const STATUSES = ['planned', 'building', 'done', 'partial', 'missing', 'blocked'];
const ALL_STATUSES = [...STATUSES, 'unknown'];
const ID_RE = /^[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)+$/;
const AREA_RE = /^[A-Z][A-Z0-9]*(?:-[A-Z][A-Z0-9]*)*$/;
const ID_HEADERS = new Set(['#', 'id', 'row', 'code', 'key', 'item', 'ticket', 'req', 'requirement id']);
const TITLE_RE = /title|story|requirement|workflow|capab|chart|acceptance|need|goal|question|decision|gap|feature/i;
// Areas this record never issues: Hub T-xx-yy, F-numbers, U-nn, W-nn (Windows gap list), L-nn (What's new), HT-, RS-, ACC- (their own lists)
const RESERVED = /^(T|F|U|W|L|HT|RS|ACC)(-|$)/;
const HUB = /^T-\d{2}-\d{2}$/;
const LEGACY_STATUS = [
  [/^(done|built|works|closed|shipped|complete|completed|yes)\b/, 'done'],
  [/^(partial|partly|partially)\b/, 'partial'],
  [/^(missing|new|not built)\b/, 'missing'],
  [/^(planned|draft|todo)\b/, 'planned'],
  [/^(building|in progress|wip)\b/, 'building'],
  [/^blocked\b/, 'blocked'],
];
const STATUS_WORD = /^(done|built|works|closed|shipped|complete|completed|yes|partial|partly|partially|missing|new|not built|planned|draft|todo|building|in progress|wip|blocked)$/i;
const today = () => new Date().toISOString().slice(0, 10);
const fail = (msg) => { console.error('prd: ' + msg); process.exit(1); };

// "WF-T01" -> area WF-T, num 1, width 2; "CHAT-100" -> CHAT, 100; "MODEL-SONNET" -> MODEL, no number (named id)
function parseId(id) {
  const m = /^(.*?)(\d+)$/.exec(id);
  if (m) return { area: m[1].replace(/-$/, ''), num: Number(m[2]), width: m[2].length };
  return { area: id.slice(0, id.lastIndexOf('-')), num: null, width: 0 };
}

function mapStatus(raw) {
  const s = (raw || '').trim().toLowerCase();
  if (ALL_STATUSES.includes(s)) return s;
  const hit = LEGACY_STATUS.find(([re]) => re.test(s));
  return hit ? hit[1] : 'unknown';
}

const clean = (s) => s.replace(/[*`]/g, '').replace(/\s+/g, ' ').trim();
const norm = (h) => clean(h).toLowerCase();
const splitRow = (line) => line.replace(/^\|/, '').replace(/\|\s*$/, '').split('|').map(c => c.trim());
const isSep = (line) => /^\|\s*:?-{2,}/.test(line.trim());

// Markdown tables: { header, sepLine, rows: [{ cells, line }] } with 1-based line numbers
function tableRows(text) {
  const lines = text.split('\n');
  const tables = [];
  let cur = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    // GFM: a table runs until a blank line or a heading; a line without pipes is still a row
    if (!line || line.startsWith('#')) { cur = null; continue; }
    if (!cur) {
      if (line.startsWith('|') && i + 1 < lines.length && isSep(lines[i + 1])) {
        cur = { header: splitRow(line).map(norm), sepLine: i + 2, rows: [] };
        tables.push(cur);
      }
      continue;
    }
    if (!isSep(line)) cur.rows.push({ cells: line.startsWith('|') ? splitRow(line) : [line], line: i + 1 });
  }
  return tables;
}

const relPath = (abs) => {
  const r = relative(ROOT, abs);
  return r.startsWith('..') || isAbsolute(r) ? abs : r.split(sep).join('/');
};
const absPath = (p) => (isAbsolute(p) ? p : join(ROOT, p));

function prdFiles() {
  const out = [];
  const dirs = [REQ, join(REQ, 'workflows-100')].filter(d => existsSync(d));
  for (const d of dirs) for (const f of readdirSync(d).sort()) if (f.endsWith('.md')) out.push(join(d, f));
  return out;
}

// Every id in every PRD table (not Hub codes): [{ id, title, status, prd }] in file order
function scanTables() {
  const found = [];
  for (const file of prdFiles()) {
    for (const t of tableRows(readFileSync(file, 'utf8'))) {
      const idCol = t.header.findIndex(h => ID_HEADERS.has(h));
      if (idCol < 0) continue;
      const stCol = t.header.indexOf('status');
      const tiCol = t.header.findIndex((h, i) => i !== idCol && i !== stCol && TITLE_RE.test(h));
      for (const r of t.rows) {
        const id = clean(r.cells[idCol] || '');
        if (!ID_RE.test(id) || HUB.test(id)) continue;
        const titleCell = tiCol >= 0 ? r.cells[tiCol] : r.cells.find((c, i) => i !== idCol && i !== stCol && c && !STATUS_WORD.test(c));
        found.push({
          id,
          title: clean(titleCell || '').slice(0, 160),
          status: stCol >= 0 ? clean(r.cells[stCol] || '') : '',
          prd: relPath(file),
        });
      }
    }
  }
  return found;
}

// Numbers used in PRD: footers on origin/main (or PRD_LOG_FILE); null when git has no origin/main
function footerIds() {
  let log;
  if (process.env.PRD_LOG_FILE) log = readFileSync(process.env.PRD_LOG_FILE, 'utf8');
  else if (process.env.PRD_NO_GIT) return null;
  else {
    try {
      log = execFileSync('git', ['log', 'origin/main', '--format=%B'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] });
    } catch { return null; }
  }
  const ids = new Set();
  for (const m of log.matchAll(/^PRD:\s*(.+)$/gm)) {
    for (const x of m[1].split(',')) {
      const id = x.trim();
      if (ID_RE.test(id) && !HUB.test(id)) ids.add(id);
    }
  }
  return ids;
}

const itemOrder = (a, b) => {
  if (a.area !== b.area) return a.area < b.area ? -1 : 1;
  const pa = parseId(a.id), pb = parseId(b.id);
  if (pa.num !== null && pb.num !== null && pa.num !== pb.num) return pa.num - pb.num;
  if ((pa.num === null) !== (pb.num === null)) return pa.num === null ? 1 : -1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
};

function loadRecord() {
  if (!existsSync(RECORD)) return { v: 1, areas: {}, items: [] };
  return JSON.parse(readFileSync(RECORD, 'utf8'));
}

function saveRecord(rec) {
  rec.items.sort(itemOrder);
  const areas = {};
  for (const k of Object.keys(rec.areas).sort()) areas[k] = rec.areas[k];
  rec.areas = areas;
  writeFileSync(RECORD, JSON.stringify(rec, null, 2) + '\n');
}

function nextId(area, ids) {
  let max = 0, width = 0;
  for (const id of ids) {
    const p = parseId(id);
    if (p.num === null || p.area !== area) continue;
    max = Math.max(max, p.num);
    width = Math.max(width, p.width);
  }
  return `${area}-${String(max + 1).padStart(width || 3, '0')}`;
}

// Writes "| ... |" into the last PRD table that has an id column, after its last row. False when there is no such table.
function appendRow(absFile, id, title) {
  const text = readFileSync(absFile, 'utf8');
  const tables = tableRows(text).filter(t => t.header.some(h => ID_HEADERS.has(h)));
  if (!tables.length) return false;
  const t = tables[tables.length - 1];
  const row = t.header.map((h) => {
    if (ID_HEADERS.has(h)) return id;
    if (h === 'status') return 'planned';
    if (TITLE_RE.test(h)) return title;
    return '';
  });
  const lines = text.split('\n');
  const at = t.rows.length ? t.rows[t.rows.length - 1].line : t.sepLine;
  lines.splice(at, 0, `| ${row.join(' | ')} |`);
  writeFileSync(absFile, lines.join('\n'));
  return true;
}

function checkArea(area) {
  if (!AREA_RE.test(area)) fail(`bad area "${area}" (letters, digits, dashes; e.g. RPT, WF-T)`);
  if (RESERVED.test(area)) fail(`area "${area}" is reserved (Hub T-xx-yy, F-numbers, U, W, L, HT, RS, ACC keep their own lists)`);
}

// Parses "--flag value" and bare flags
function parseArgs(argv) {
  const flags = {};
  const pos = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { pos.push(a); continue; }
    const v = argv[i + 1];
    if (v === undefined || v.startsWith('--')) flags[a.slice(2)] = true;
    else { flags[a.slice(2)] = v; i++; }
  }
  return { pos, flags };
}

function prdArg(p) {
  const abs = existsSync(resolve(p)) ? resolve(p) : resolve(ROOT, p);
  if (!existsSync(abs)) fail(`PRD file not found: ${p}`);
  return { abs, rel: relPath(abs) };
}

// writeRow: `new` also writes the row into the PRD table; `register` only names the PRD in the record
function addItem(id, title, flags, status, writeRow) {
  const rec = loadRecord();
  if (rec.items.some(i => i.id === id)) fail(`${id} is already in the record`);
  const area = parseId(id).area;
  const prd = flags.prd ? prdArg(flags.prd) : null;
  const item = { id, area, title, status, prd: prd ? prd.rel : (rec.areas[area]?.prd || 'docs/requirements/README.md') };
  if (flags.owner && flags.owner !== true) item.owner = flags.owner;
  item.date = today();
  rec.items.push(item);
  if (!rec.areas[area]) rec.areas[area] = { prd: item.prd };
  saveRecord(rec);
  let note = '';
  if (prd && writeRow && !appendRow(prd.abs, id, title)) note =` (${prd.rel} has no table with an id column: row not written, record only)`;
  console.log(id + note);
}

// ids of the id column in every table of one file (the file that gets the new row counts too)
function tableIdsIn(abs) {
  return tableRows(readFileSync(abs, 'utf8')).flatMap((t) => {
    const c = t.header.findIndex(h => ID_HEADERS.has(h));
    return c < 0 ? [] : t.rows.map(r => clean(r.cells[c] || '')).filter(id => ID_RE.test(id));
  });
}

function cmdNew({ pos, flags }) {
  const [area, title] = pos;
  if (!area || !title) fail('usage: new <AREA> "<title>" [--prd <md>] [--owner <name>]');
  checkArea(area);
  const rec = loadRecord();
  const target = flags.prd && flags.prd !== true ? prdArg(flags.prd) : null;
  const ids = [...rec.items.map(i => i.id), ...scanTables().map(t => t.id), ...(target ? tableIdsIn(target.abs) : []), ...(footerIds() || [])];
  const id = nextId(area, ids);
  addItem(id, title, flags, 'planned', true);
}

function cmdRegister({ pos, flags }) {
  const [id, title] = pos;
  if (!id || !title || !flags.prd) fail('usage: register <ID> "<title>" --prd <md> [--status s]');
  if (!ID_RE.test(id) || HUB.test(id)) fail(`bad id "${id}"`);
  const status = flags.status && flags.status !== true ? flags.status : 'planned';
  if (!STATUSES.includes(status)) fail(`status must be one of ${STATUSES.join(' | ')}`);
  addItem(id, title, flags, status, false);
}

function cmdSet({ pos, flags }) {
  const [id, status] = pos;
  if (!id || !STATUSES.includes(status)) fail(`usage: set <ID> <${STATUSES.join('|')}> [--commit <sha>] [--note "..."]`);
  const rec = loadRecord();
  const it = rec.items.find(i => i.id === id);
  if (!it) fail(`${id} is not in the record (seed, new or register it first)`);
  if (flags.commit !== undefined) {
    if (typeof flags.commit !== 'string' || !/^[0-9a-f]{7,40}$/.test(flags.commit)) fail('--commit wants a hex sha (7 to 40 chars)');
    it.commit = flags.commit;
  }
  if (typeof flags.note === 'string') it.note = flags.note;
  it.status = status;
  it.date = today();
  saveRecord(rec);
  console.log(`${id} ${status}`);
}

function cmdList({ flags }) {
  const rows = loadRecord().items.filter(i => (!flags.area || i.area === flags.area) && (!flags.status || i.status === flags.status));
  for (const i of rows) console.log(`${i.id}\t${i.status}\t${i.title}`);
  console.log(`${rows.length} item(s)`);
}

function countsOf(items) {
  const byArea = {};
  for (const i of items) {
    const a = (byArea[i.area] ||= { total: 0 });
    a.total++;
    a[i.status] = (a[i.status] || 0) + 1;
  }
  return byArea;
}

function cmdCounts() {
  const items = loadRecord().items;
  const byArea = countsOf(items);
  const cols = [...ALL_STATUSES];
  const line = (name, c) => [name.padEnd(12), String(c.total).padStart(5), ...cols.map(s => String(c[s] || 0).padStart(Math.max(s.length, 3)))].join('  ');
  console.log(['area'.padEnd(12), 'total', ...cols.map(s => s.padStart(Math.max(s.length, 3)))].join('  '));
  for (const a of Object.keys(byArea).sort()) console.log(line(a, byArea[a]));
  const all = { total: items.length };
  for (const s of cols) all[s] = items.filter(i => i.status === s).length;
  console.log(line('TOTAL', all));
}

function cmdRender() {
  const rec = loadRecord();
  const esc = (s) => String(s || '').replace(/\|/g, '\\|');
  const byArea = countsOf(rec.items);
  const out = ['# PRD record (generated)', '',
    'Generated by `node tools/prd.mjs render` from [prd-record.json](prd-record.json). Do not edit by hand; change the record with `tools/prd.mjs`.', '',
    `${rec.items.length} items in ${Object.keys(byArea).length} areas.`, '',
    '| Area | Total | ' + ALL_STATUSES.join(' | ') + ' |', '|---|---|' + ALL_STATUSES.map(() => '---|').join('')];
  for (const a of Object.keys(byArea).sort()) out.push(`| ${a} | ${byArea[a].total} | ` + ALL_STATUSES.map(s => byArea[a][s] || 0).join(' | ') + ' |');
  for (const a of Object.keys(byArea).sort()) {
    out.push('', `## ${a}`, '', '| Id | Status | Title | PRD | Commit |', '|---|---|---|---|---|');
    for (const i of rec.items.filter(x => x.area === a)) out.push(`| ${i.id} | ${i.status} | ${esc(i.title)} | ${i.prd} | ${i.commit || ''} |`);
  }
  const file = join(dirname(RECORD), 'PRD-RECORD.md');
  writeFileSync(file, out.join('\n') + '\n');
  console.log(`rendered ${relPath(file)} (${rec.items.length} items)`);
}

function cmdSeed() {
  const rec = loadRecord();
  const have = new Set(rec.items.map(i => i.id));
  const fresh = new Map(scanTables().map(r => [r.id, r]));
  let added = 0;
  // a title that is only a status word was copied from a status cell by an earlier seed: take the table's title
  for (const it of rec.items) if (STATUS_WORD.test(it.title) && fresh.get(it.id)?.title) it.title = fresh.get(it.id).title;
  for (const r of fresh.values()) {
    if (have.has(r.id)) continue;
    have.add(r.id);
    const area = parseId(r.id).area;
    const status = mapStatus(r.status);
    const item = { id: r.id, area, title: r.title || r.id, status, prd: r.prd };
    if (status === 'unknown' && r.status) item.note = `legacy status: ${r.status}`.slice(0, 120);
    rec.items.push(item);
    if (!rec.areas[area]) rec.areas[area] = { prd: r.prd };
    added++;
  }
  saveRecord(rec);
  console.log(`seed: ${added} added, ${rec.items.length} items in ${Object.keys(rec.areas).length} areas`);
}

function cmdCheck() {
  const errors = [];
  const warns = [];
  let rec;
  try { rec = loadRecord(); } catch (e) { fail(`record unreadable: ${e.message}`); }
  const ids = new Set();
  for (const it of rec.items) {
    const at = it.id || '(no id)';
    if (!it.id || !ID_RE.test(it.id)) { errors.push(`${at}: bad id`); continue; }
    if (ids.has(it.id)) errors.push(`${at}: duplicate id`);
    ids.add(it.id);
    if (it.area !== parseId(it.id).area) errors.push(`${at}: area "${it.area}" does not match the id`);
    if (!ALL_STATUSES.includes(it.status)) errors.push(`${at}: bad status "${it.status}"`);
    if (!it.title) errors.push(`${at}: no title`);
    if (!it.prd || !existsSync(absPath(it.prd))) errors.push(`${at}: PRD path missing: ${it.prd}`);
    if (it.commit !== undefined && !/^[0-9a-f]{7,40}$/.test(it.commit)) errors.push(`${at}: bad commit "${it.commit}"`);
  }
  const tables = scanTables();
  const known = new Set([...rec.items.map(i => i.area), ...tables.map(t => parseId(t.id).area)]);
  for (const t of tables) if (!ids.has(t.id)) warns.push(`${t.id}: in ${t.prd}, not in the record (run seed)`);
  const footers = footerIds();
  if (footers === null) console.log('footers: skipped (no origin/main; set PRD_LOG_FILE to test)');
  else {
    for (const id of footers) {
      if (ids.has(id) || RESERVED.test(id) || !known.has(parseId(id).area)) continue;
      warns.push(`${id}: named in a PRD: footer on origin/main, not in the record`);
    }
  }
  for (const e of errors) console.log('error: ' + e);
  for (const w of warns.slice(0, 25)) console.log('warn: ' + w);
  if (warns.length > 25) console.log(`warn: ... ${warns.length - 25} more`);
  console.log(`check: ${rec.items.length} items, ${new Set(rec.items.map(i => i.area)).size} areas, ${errors.length} error(s), ${warns.length} warning(s)`);
  process.exit(errors.length ? 1 : 0);
}

const COMMANDS = { new: cmdNew, register: cmdRegister, set: cmdSet, list: cmdList, counts: cmdCounts, render: cmdRender, seed: cmdSeed, check: cmdCheck };
const [cmd, ...rest] = process.argv.slice(2);
if (!COMMANDS[cmd]) fail(`usage: node tools/prd.mjs <${Object.keys(COMMANDS).join('|')}> ...`);
COMMANDS[cmd](parseArgs(rest));
