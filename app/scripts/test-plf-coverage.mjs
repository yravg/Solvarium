// P6BP-307. Synthetic rows always; the 2,742-key table only when plf-keys.csv is present.
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  classify, loadMaps, readCsv, specDir, classifyAll, SETTING_SNIPPET, LAYOUT_SRC, REPO,
} from './plf-coverage.mjs';

const src = readFileSync(LAYOUT_SRC, 'utf8');
const maps = loadMaps(src);
assert.ok(maps.fields.has('task_code') && maps.fields.has('task_name') && maps.fields.has('total_float_hr_cnt'), 'FIELD keys come from plfLayout.js');
assert.ok(maps.grids.has('TaskRsrcColumns'), 'GRID keys come from plfLayout.js');

const synthetic = [
  ['/TaskView/Columns/task_code', 'width', 'mapped', 'gantt.colW'],
  ['/TaskView/GroupSortBy', 'show_group_totals', 'mapped', 'gantt.groupTotals'],
  ['/Settings', 'show_bottom', 'mapped', 'showBottom'],
  ['/PageSetup/Gantt', 'show_gantt', 'not supported', 'print setup'],
  ['/TaskView/GroupSortBy', 'custom', 'kept', 'round-trips verbatim'],
];
for (const [path, key, cls, detail] of synthetic) {
  const row = classify(path, key, maps);
  assert.equal(row.class, cls, path + ' ' + key);
  assert.equal(row.detail, detail, path + ' ' + key);
}
console.log('synthetic 5');

const csv = join(specDir(), 'plf-keys.csv');
if (!existsSync(csv)) {
  console.log('SKIP  plf-keys.csv missing (' + csv + '). Set AIRL_PLF_DIR to the p6-layout spec. CI skips this.');
} else {
  const rows = readCsv(readFileSync(csv, 'utf8'));
  assert.equal(rows.length, 2742, 'plf-keys.csv row count');
  const result = classifyAll(rows, maps);
  assert.equal(result.rows.length, 2742);
  for (const r of result.rows) {
    assert.ok(r.class === 'mapped' || r.class === 'kept' || r.class === 'not supported', r.path + ' ' + r.key);
    assert.ok(r.detail, r.path + ' ' + r.key);
    if (r.class === 'mapped') {
      const snip = SETTING_SNIPPET[r.detail];
      assert.ok(snip && src.includes(snip), r.detail + ' is not in plfLayout.js');
    }
  }
  const c = result.counts;
  assert.equal(c.mapped + c.kept + c['not supported'], 2742);
  const md = readFileSync(join(REPO, 'docs', 'reference', 'plf-coverage.md'), 'utf8');
  const stamp = `counts: mapped=${c.mapped} kept=${c.kept} not-supported=${c['not supported']} total=2742`;
  assert.ok(md.includes(stamp), 'generated table is stale; run node scripts/plf-coverage.mjs');
  assert.equal(md.includes('ORIONVDBENGINE'), false, 'corpus values stay out of the table');
  console.log(stamp);
}
console.log('ok');
