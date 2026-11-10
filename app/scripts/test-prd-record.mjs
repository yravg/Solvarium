// PRD record and numbers (tools/prd.mjs): allocation (no reuse, next after max, legacy families read, reserved areas refused),
// set / list / counts, check (duplicates, bad status, missing PRD path, footers), new --prd table rows, seed idempotence.
// Every write goes to a temp record and temp PRD folder; the committed record is only read (check).
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const tool = join(root, 'tools', 'prd.mjs');
const dir = mkdtempSync(join(tmpdir(), 'prd-record-'));
const record = join(dir, 'prd-record.json');
const req = join(dir, 'req');
const logFile = join(dir, 'log.txt');
mkdirSync(req);
let fail = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fail++; };

const prd = (args, env = {}) => {
  const r = spawnSync(process.execPath, [tool, ...args], {
    cwd: root, encoding: 'utf8',
    env: { ...process.env, PRD_RECORD: record, PRD_REQ_DIR: req, PRD_NO_GIT: '1', ...env },
  });
  return { code: r.status, out: (r.stdout || '') + (r.stderr || '') };
};
const readRecord = () => JSON.parse(readFileSync(record, 'utf8'));
const tableMd = `# Temp PRD

| ID | Requirement | Status |
|---|---|---|
| ZTST-040 | from a table | Built |
| OLD-07 | legacy two-digit family | Partial |
| T-08-01 | Hub code, never read | Built |
| - | a row without an id | Built |

Some prose.

| Gap | Size |
|---|---|
| nothing here | S |
`;
writeFileSync(join(req, 'a.md'), tableMd);

try {
  console.log('allocation');
  let r = prd(['new', 'ZTST', 'one']);
  ok(r.code === 0 && r.out.trim() === 'ZTST-041', 'next after the PRD table max (ZTST-040 in a table): ' + r.out.trim());
  r = prd(['new', 'ZTST', 'two']);
  ok(r.out.trim() === 'ZTST-042', 'next after the record max: ' + r.out.trim());
  r = prd(['register', 'ZTST-050', 'owner-named', '--prd', 'docs/requirements/README.md']);
  ok(r.code === 0, 'register an owner-named number');
  r = prd(['new', 'ZTST', 'after register']);
  ok(r.out.trim() === 'ZTST-051', 'never reuses a registered number: ' + r.out.trim());
  r = prd(['new', 'OLD', 'legacy family']);
  ok(r.out.trim() === 'OLD-08', 'legacy two-digit family read as is: ' + r.out.trim());
  r = prd(['new', 'MODEL', 'named ids do not count']);
  ok(r.out.trim() === 'MODEL-001', 'a named id (MODEL-SONNET) does not take a number: ' + r.out.trim());
  ok(prd(['new', 'T', 'x']).code === 1 && prd(['new', 'T-08', 'x']).code === 1, 'Hub T areas are refused');
  ok(prd(['new', 'W', 'x']).code === 1 && prd(['new', 'RS', 'x']).code === 1, 'W and RS areas are refused');
  ok(prd(['new', 'lower', 'x']).code === 1, 'lower-case area refused');
  ok(prd(['new', 'ZTST']).code === 1, 'missing title refused');
  ok(prd(['register', 'ZTST-050', 'again', '--prd', 'docs/requirements/README.md']).code === 1, 'register refuses an id already in the record');

  console.log('set, list, counts');
  r = prd(['set', 'ZTST-041', 'done', '--commit', 'abcdef1', '--note', 'ok']);
  ok(r.code === 0 && r.out.trim() === 'ZTST-041 done', 'set status');
  let it = readRecord().items.find(i => i.id === 'ZTST-041');
  ok(it.status === 'done' && it.commit === 'abcdef1' && it.note === 'ok' && /^\d{4}-\d{2}-\d{2}$/.test(it.date), 'set records commit, note and date');
  ok(prd(['set', 'ZTST-041', 'unknown']).code === 1, 'unknown is not a status to set');
  ok(prd(['set', 'ZTST-999', 'done']).code === 1, 'set refuses an id not in the record');
  ok(prd(['set', 'ZTST-041', 'done', '--commit', 'zzz']).code === 1, 'set refuses a bad commit');
  r = prd(['list', '--status', 'done']);
  ok(r.out.includes('ZTST-041') && r.out.trim().endsWith('1 item(s)'), 'list filters by status');
  r = prd(['list', '--area', 'ZTST']);
  ok(r.out.trim().endsWith('4 item(s)'), 'list filters by area');
  r = prd(['counts']);
  ok(/^area\s+total/m.test(r.out) && /^ZTST\s+4\s/m.test(r.out) && /^TOTAL\s/m.test(r.out), 'counts prints per area and total');

  console.log('check');
  r = prd(['check']);
  ok(r.code === 0 && r.out.includes('0 error(s)'), 'valid record passes');
  // duplicate, bad status, missing PRD path, bad id: one record each
  const good = readRecord();
  const write = (items) => writeFileSync(record, JSON.stringify({ v: 1, areas: {}, items }, null, 2));
  const base = good.items[0];
  write([base, { ...base }]);
  r = prd(['check']);
  ok(r.code === 1 && r.out.includes('duplicate id'), 'duplicate id is an error');
  write([{ ...base, status: 'finished' }]);
  r = prd(['check']);
  ok(r.code === 1 && r.out.includes('bad status'), 'bad status is an error');
  write([{ ...base, prd: 'docs/requirements/no-such-prd.md' }]);
  r = prd(['check']);
  ok(r.code === 1 && r.out.includes('PRD path missing'), 'missing PRD path is an error');
  write([{ ...base, id: 'bad id' }]);
  r = prd(['check']);
  ok(r.code === 1 && r.out.includes('bad id'), 'bad id is an error');
  write(good.items);
  // footers: unknown family id is a warning; Hub codes, dotted RS ids and reserved areas are never read
  writeFileSync(logFile, ['feat: x', '', 'PRD: T-08-01', 'PRD: ZTST-999', 'PRD: RS-FLD.2', 'PRD: W-01', 'PRD: ZTST-041, OLD-08', 'PRD: help-wave-E2'].join('\n'));
  r = prd(['check'], { PRD_LOG_FILE: logFile, PRD_NO_GIT: '' });
  ok(r.code === 0 && r.out.includes('warn: ZTST-999') && !r.out.includes('warn: T-08') && !r.out.includes('RS-FLD') && !r.out.includes('warn: W-01') && !r.out.includes('warn: ZTST-041') && !r.out.includes('warn: OLD-08'),
    'footer id unknown to the record is one warning; Hub, RS, W and prose footers are ignored');
  r = prd(['check'], { PRD_NO_GIT: '1' });
  ok(r.code === 0 && r.out.includes('footers: skipped'), 'no git: footers skipped, not an error');

  console.log('new --prd and seed');
  const withTable = join(dir, 'with-table.md');
  writeFileSync(withTable, '# P\n\n| ID | Requirement | Status |\n|---|---|---|\n| ZTST-300 | first | Built |\n\nTail.\n');
  r = prd(['new', 'ZTST', 'row added', '--prd', withTable]);
  const md = readFileSync(withTable, 'utf8');
  ok(r.out.trim() === 'ZTST-301' && /\| ZTST-300 \| first \| Built \|\n\| ZTST-301 \| row added \| planned \|\n\nTail\./.test(md), 'new --prd appends a row after the last row of the id table');
  const noId = join(dir, 'no-id.md');
  writeFileSync(noId, '| Gap | Size |\n|---|---|\n| nothing | S |\n');
  r = prd(['new', 'ZTST', 'record only', '--prd', noId]);
  ok(r.code === 0 && r.out.includes('no table with an id column') && readFileSync(noId, 'utf8').includes('| nothing | S |') && !readFileSync(noId, 'utf8').includes('ZTST-'), 'a table without an id column is not edited');

  const fresh = join(dir, 'seeded.json');
  const seed = () => prd(['seed'], { PRD_RECORD: fresh });
  r = seed();
  const once = readFileSync(fresh, 'utf8');
  const seeded = JSON.parse(once).items;
  const byId = Object.fromEntries(seeded.map(i => [i.id, i]));
  ok(byId['ZTST-040'] && byId['ZTST-040'].status === 'done' && byId['ZTST-040'].title === 'from a table', 'seed reads the id column, status word and title');
  ok(byId['OLD-07'].status === 'partial', 'seed maps Partial to partial');
  ok(!byId['T-08-01'] && Object.keys(byId).length === 2,'seed never reads Hub codes or rows without an id');
  seed();
  ok(readFileSync(fresh, 'utf8') === once, 'seed is idempotent (second run changes nothing)');
  // a title copied from a status cell is repaired from the table
  writeFileSync(fresh, JSON.stringify({ v: 1, areas: {}, items: [{ id: 'OLD-07', area: 'OLD', title: 'partial', status: 'partial', prd: 'x.md' }] }));
  seed();
  ok(JSON.parse(readFileSync(fresh, 'utf8')).items[0].title === 'legacy two-digit family', 'seed repairs a title that is a status word');

  console.log('committed record');
  const real = spawnSync(process.execPath, [tool, 'check'], { cwd: root, encoding: 'utf8', env: { ...process.env, PRD_RECORD: '', PRD_REQ_DIR: '', PRD_NO_GIT: '1' } });
  ok(real.status === 0 && /0 error\(s\)/.test(real.stdout), 'docs/requirements/prd-record.json passes check (read only)');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log(fail ? '✗ ' + fail + ' check(s) failed' : 'all passed');
process.exit(fail ? 1 : 0);
