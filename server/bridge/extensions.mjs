// Extension, store and Excel book tools on the bridge. Extensions (PLG-023 / PLG-024 / PLG-060): check, scaffold and test a .solx with the
// same readers, scan and test kit as the app (app/src/plugins/*, app/scripts/solvarium-ext.mjs), and read the public store of a Solvarium
// server. Books (Solvarium for Excel, F145 / F151): what the add-in sees in a vessel Gantt workbook, and the revision compare of two of them.
// A package travels as base64 of the .solx bytes. The store tools are local only: the server and the signed-in session come from the
// environment (SOLV_SERVER_URL, SOLV_SERVER_TOKEN), never from the tool input, so a remote caller cannot point the bridge at another host.
import { readSolx, writeSolx } from '../../app/src/plugins/solx.js';
import { scanPackage } from '../../app/src/plugins/scan.js';
import { scopeTier } from '../../app/src/plugins/manifest.js';
import { kindOf, tierOf, CATEGORIES } from '../../app/src/plugins/storeModel.js';
import { newExtension } from '../../app/src/plugins/devtools.js';
import { publicStore, toCatalogue } from '../../app/src/plugins/storePublic.js';
import { testExtension, fixtureProjects } from '../../app/scripts/solvarium-ext.mjs';
import { detectBook, bookFacts, compareSections } from '../../app/src/workspace/logic/xlgBook.js';
import { revisionCompare } from '../../app/src/analysis/xlg/xlgBook.js';
import { readFileSync } from 'node:fs';
import { fail } from './core.mjs';
import { obj, out, str, int, arr, PROJECT, ann, MAX_INLINE, MAX_TEXT, load } from './tools.mjs';

const SOLX = str('The .solx package as base64', { minLength: 4, maxLength: Math.ceil(MAX_INLINE * 4 / 3) });
const KEY = str('Extension key, reverse-domain lower case, like acme.lookahead', { pattern: '^[a-z0-9-]+(\\.[a-z0-9-]+)+$', maxLength: 80 });
const SCOPE_ROW = out({ scope: str('scope'), tier: str('T0..T3') }, ['scope', 'tier']);
const MANIFEST = out({ key: str('key'), name: str('name'), version: str('version'), kind: str('window | command | engine | pack'), tier: str('the highest scope tier'), windows: int('windows'), commands: int('commands'), engine: int('engine rules') }, ['key', 'name', 'version']);
const NET = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true };

const b64 = (bytes) => Buffer.from(bytes).toString('base64');
function unpack(text) {
  const r = readSolx(new Uint8Array(Buffer.from(text, 'base64')));
  return r.ok ? r : fail('invalid_input', 'not a valid .solx: ' + r.errors.join('; '));
}
const summary = (m) => ({ key: m.key, name: m.name, version: m.version, kind: kindOf(m), tier: tierOf(m), windows: (m.windows || []).length, commands: (m.commands || []).length, engine: (m.engine || []).length });

function store() {
  const base = process.env.SOLV_SERVER_URL, token = process.env.SOLV_SERVER_TOKEN;
  if (!base || !token) fail('unavailable', 'set SOLV_SERVER_URL and SOLV_SERVER_TOKEN (a signed-in session) to reach the store');
  const request = async (method, path) => {
    try {
      const r = await fetch(base.replace(/\/+$/, '') + path, { method, headers: { authorization: 'Bearer ' + token } });
      return { status: r.status, body: await r.json().catch(() => null) };
    } catch (e) { return { status: 0, body: { error: e.message } }; }
  };
  return publicStore({ request });
}
// a workbook from the inbox (local only) or as base64; the readers throw on a sheet without a date header, that is the caller's input
const BOOK = obj({ file: str('A workbook in the bridge inbox (local connections only)', { maxLength: 128 }), base64: str('The .xlsx / .xlsm as base64', { maxLength: MAX_TEXT * 1.4 }) });
function bookBytes(b, { ws, remote }, what = 'book') {
  if (!b || (b.file == null) === (b.base64 == null)) fail('invalid_input', what + ': give exactly one of file, base64');
  if (b.file != null && remote) fail('forbidden', 'a remote caller sends base64; the inbox is local only');
  return new Uint8Array(b.file != null ? readFileSync(ws.inboxFile(b.file)) : Buffer.from(b.base64, 'base64'));
}
const read = (f, what) => { try { return f(); } catch (e) { return fail('invalid_input', what + ' is not a vessel Gantt workbook: ' + ((e && e.message) || e)); } };
const sideOf = (f) => ({ bars: f.bars, ntp: f.ntp.map(c => ({ sheet: c.sheet, ref: c.ref, label: c.label, value: c.v })) });

const answer = (r) => (r.status === 200 ? r.body : fail(r.status === 404 ? 'not_found' : r.status === 401 || r.status === 403 ? 'forbidden' : 'unavailable', 'store: ' + ((r.body && r.body.error) || r.status)));

export const extensionTools = [
  {
    name: 'solv.ext.check', since: '1.1.0', title: 'Check an extension', annotations: ann.RO,
    description: 'Read a .solx package the way the app installs it: the manifest checks, every scope with its permission tier, and the code scan findings (eval, remote scripts, network calls) that Create version and the store refuse.',
    input: obj({ solx: SOLX }, ['solx']),
    output: out({ ok: { type: 'boolean' }, manifest: MANIFEST, scopes: arr(SCOPE_ROW), files: arr({ type: 'string' }), findings: arr(out({ file: str('file'), line: int('line'), rule: str('rule') })) }, ['ok', 'manifest']),
    run: (a) => {
      const { manifest: m, files } = unpack(a.solx), scan = scanPackage(m, files);
      return { ok: !scan.findings.length, manifest: summary(m), scopes: (m.scopes || []).map(s => ({ scope: s, tier: scopeTier(s) || 'unknown' })), files: Object.keys(files), findings: scan.findings };
    },
  },
  {
    name: 'solv.ext.new', since: '1.1.0', title: 'New extension', annotations: ann.RO,
    description: 'Scaffold a new extension as Dev Tools does: one palette window that lists the activities, schedule:read only. Returns the .solx (base64) to edit, check and test.',
    input: obj({ key: KEY, name: str('Display name', { maxLength: 80 }), author: str('Author or company name', { maxLength: 80 }) }, ['key']),
    output: out({ solx: str('base64 .solx'), manifest: MANIFEST, files: arr({ type: 'string' }) }, ['solx', 'manifest']),
    run: (a) => {
      const c = newExtension({ key: a.key, name: a.name || a.key, author: a.author || 'My company' });
      const enc = new TextEncoder(), files = Object.fromEntries(Object.entries(c.files).map(([p, t]) => [p, enc.encode(t)]));
      return { solx: b64(writeSolx(c.manifest, files)), manifest: summary(c.manifest), files: Object.keys(files) };
    },
  },
  {
    name: 'solv.ext.test', since: '1.1.0', title: 'Test an extension', annotations: ann.RO,
    description: 'The extension test kit: every command runs twice on each project (a staged project, else the construction demo) in the sandbox worker; equal hashes pass, a failure or a difference fails. Windows and engine rules are listed as not run (they need the app).',
    input: obj({ solx: SOLX, project: PROJECT }, ['solx']),
    output: out({ ok: { type: 'boolean' }, rows: arr(out({ kind: str('command js | command spd | window | engine rule'), id: str('id'), project: str('project'), status: str('pass | fail | not run'), note: str('why') })) }, ['ok', 'rows']),
    run: async (a, ctx) => {
      const { manifest, files } = unpack(a.solx);
      const projects = a.project ? [{ name: a.project, project: load(ctx.ws, a.project).p }] : fixtureProjects().slice(0, 1);
      const r = await testExtension({ manifest, files }, { projects });
      return { ok: r.ok, rows: r.rows.map(x => ({ kind: x.kind, id: x.id, project: x.project, status: x.status, note: x.note || '' })) };
    },
  },
  {
    name: 'solv.store.search', since: '1.1.0', title: 'Search the store', annotations: NET, local: true,
    description: 'Approved extensions in the public store of the Solvarium server in SOLV_SERVER_URL (signed in with SOLV_SERVER_TOKEN): name, author, kind, tier, rating and installs.',
    input: obj({ q: str('Words in the name or summary', { maxLength: 80 }), category: { type: 'string', enum: CATEGORIES, description: 'Store shelf' } }),
    output: out({ listings: arr(out({ key: str('key'), name: str('name'), version: str('latest'), author: str('author'), verified: { type: 'boolean' }, kind: str('kind'), tier: str('tier'), rating: { type: ['number', 'null'] }, installs: { type: ['integer', 'null'] } })) }, ['listings']),
    run: async (a) => ({ listings: answer(await store().listings({ q: a.q, category: a.category })).listings.map(toCatalogue)
      .map(c => ({ key: c.key, name: c.name, version: c.version, author: c.author, verified: c.verified, kind: c.kind, tier: c.tier, rating: c.rating, installs: c.installs })) }),
  },
  {
    name: 'solv.store.get', since: '1.1.0', title: 'Get from the store', annotations: NET, local: true,
    description: 'Download an approved extension version from the public store as a .solx (base64), ready for solv.ext.check and solv.ext.test. Without a version, the latest.',
    input: obj({ key: KEY, version: str('Version, like 1.2.0', { pattern: '^\\d+\\.\\d+\\.\\d+$' }) }, ['key']),
    output: out({ solx: str('base64 .solx'), manifest: MANIFEST }, ['solx', 'manifest']),
    run: async (a) => {
      const s = store(), version = a.version || answer(await s.listing(a.key)).listing.latest;
      const v = answer(await s.version(a.key, version));
      const files = Object.fromEntries(Object.entries(v.files || {}).map(([p, t]) => [p, new Uint8Array(Buffer.from(t, 'base64'))]));
      const solx = b64(writeSolx(v.manifest, files));
      return { solx, manifest: summary(unpack(solx).manifest) };
    },
  },
  {
    name: 'solv.book.inspect', since: '1.1.0', title: 'Inspect an Excel book', annotations: ann.RO,
    description: 'What Solvarium for Excel reads in a vessel Gantt workbook: the Gantt sheet, its date row and day 0, the body rows, bars and vessels, the Name Manager entries on bars (and bars without one), the milestone (NTP) sheets that read bars through GetFirst/LastColumnOfMerge, and whether it carries macros.',
    input: obj({ ...BOOK.properties, sheet: str('The Gantt sheet (default: the one the reader finds)', { maxLength: 31 }) }),
    output: out({ sheets: arr({ type: 'string' }), sheet: str('Gantt sheet'), startDate: str('day 0'), dateRow: int('date header row'), dayCol: str('first day column'), bodyStart: int('first body row'), lastRow: int('last bar row'),
      bars: int('bars'), vessels: int('vessel rows'), names: int('defined names'), barNames: int('names on a bar'), unnamed: arr(out({ label: str('bar'), row: int('row') })), ntp: arr(out({ sheet: str('sheet'), formulas: int('formulas'), merge: int('merge reads') })), vba: { type: 'boolean' } }, ['sheet', 'bars']),
    run: (a, ctx) => {
      const bytes = bookBytes({ file: a.file, base64: a.base64 }, ctx);
      const { coords, ...r } = read(() => detectBook(bytes, a.sheet), 'the book');
      return r;
    },
  },
  {
    name: 'solv.book.compare', since: '1.1.0', title: 'Compare two Excel books', annotations: ann.RO,
    description: 'The add-in revision compare of two vessel Gantt workbooks (an earlier and a later revision): bars moved, changed in duration, added and removed, the milestone (NTP) cells that changed with their day deltas, and the same tables the add-in report adds.',
    input: obj({ base: BOOK, compare: BOOK }, ['base', 'compare']),
    output: out({ counts: out({ moved: int('moved'), duration: int('duration changed'), added: int('added'), removed: int('removed'), ntp: int('milestone cells') }),
      sections: arr(out({ heading: str('heading'), cols: arr({ type: 'string' }), rows: arr(arr({})) })) }, ['counts', 'sections']),
    run: (a, ctx) => {
      const f0 = read(() => bookFacts(bookBytes(a.base, ctx, 'base')), 'base'), f1 = read(() => bookFacts(bookBytes(a.compare, ctx, 'compare')), 'compare');
      const cmp = revisionCompare({ base: sideOf(f0), compare: sideOf(f1) });
      return { counts: cmp.counts, sections: compareSections(cmp, f1.fmt).map(({ heading, cols, rows }) => ({ heading, cols, rows })) };
    },
  },
];
