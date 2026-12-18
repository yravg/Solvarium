import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  parsePlannerGlossaryMarkdown,
  searchGlossary,
  COLUMN_GLOSSARY_TERMS,
  glossaryTermForColumn,
} from '../src/help/plannerGlossaryCore.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const glossaryPath = path.resolve(__dirname, '../../docs/user-guide/19-planner-glossary.md');
const rawMd = fs.readFileSync(glossaryPath, 'utf8');

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`PASS: ${name}`);
}

const parsed = parsePlannerGlossaryMarkdown(rawMd);

test('parses all sections and entries from single-source docs/user-guide/19-planner-glossary.md', () => {
  assert.equal(parsed.sections.length, 4);
  assert.ok(parsed.entries.length >= 25, `expected >= 25 entries, got ${parsed.entries.length}`);
  assert.ok(parsed.sections.includes('Core Planning & Scheduling'));
  assert.ok(parsed.sections.includes('Resources, Cost & Levelling'));
  assert.ok(parsed.sections.includes('Baselines, Progress, Risk & Forensics'));
  assert.ok(parsed.sections.includes('Exchange, Reports, AI & Help'));
});

test('extracts openable F-number screens and keeps F9 hotkey non-openable', () => {
  const cpm = parsed.entries.find(e => e.concept === 'Run CPM calculation');
  assert.ok(cpm);
  const f9 = cpm.screens.find(s => s.id === 'F9');
  const f10 = cpm.screens.find(s => s.id === 'F10');
  assert.ok(f9 && f9.openable === false);
  assert.ok(f10 && f10.openable === true);

  const lev = parsed.entries.find(e => e.concept === 'Resource levelling');
  assert.ok(lev);
  assert.ok(lev.screens.some(s => s.id === 'F18' && s.openable));
  assert.ok(lev.screens.some(s => s.id === 'F44' && s.openable));
  assert.ok(lev.screens.some(s => s.id === 'F208' && s.openable));
});

test('searchGlossary matches P6, MS Project, Spider terms, and F-numbers', () => {
  const slack = searchGlossary(parsed.entries, { query: 'Total Slack' });
  assert.equal(slack.length, 1);
  assert.ok(slack[0].screens.some(s => s.id === 'F06'));

  const baselines = searchGlossary(parsed.entries, { query: 'Maintain' });
  assert.ok(baselines.some(e => e.screens.some(s => s.id === 'F209')));

  const superfloat = searchGlossary(parsed.entries, { query: 'Superfloat' });
  assert.equal(superfloat.length, 1);
  assert.ok(superfloat[0].screens.some(s => s.id === 'F06'));

  const byF = searchGlossary(parsed.entries, { query: 'F218' });
  assert.equal(byF.length, 1);
  assert.match(byF[0].p6, /Data Date/i);
});

test('tool filter hides entries without a term for that tool when query is empty', () => {
  const mspOnly = searchGlossary(parsed.entries, { tool: 'msp' });
  assert.ok(mspOnly.length > 0 && mspOnly.length < parsed.entries.length);
  for (const item of mspOnly) {
    assert.ok(item.msp && item.msp !== '—');
  }
});

test('every jargon column header maps to at least one glossary entry', () => {
  for (const [colKey, spec] of Object.entries(COLUMN_GLOSSARY_TERMS)) {
    assert.deepEqual(glossaryTermForColumn(colKey), spec);
    const hits = searchGlossary(parsed.entries, { query: spec.query });
    assert.ok(hits.length >= 1, `column ${colKey} (${spec.query}) should match >= 1 glossary entry`);
  }
});

console.log(`All ${passed} planner glossary tests passed.`);
