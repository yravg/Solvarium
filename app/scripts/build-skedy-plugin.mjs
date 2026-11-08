// Renders the generated part of plugins/skedy from the industry packs (single source: src/agent/industry).
//   node scripts/build-skedy-plugin.mjs            write the generated files
//   node scripts/build-skedy-plugin.mjs --check    exit 1 when any generated file differs from the packs
//   node scripts/build-skedy-plugin.mjs --zip <p>  write the plugin zip (contents at the zip root)
// Generated: skills/skedy-industry/references/*.md and the table between the generated:industries markers
// in skills/skedy-industry/SKILL.md. Everything else in the plugin is hand-written.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { zipSync } from 'fflate';

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PLUGIN = path.resolve(APP, '..', 'plugins', 'skedy');
const IND = path.join(PLUGIN, 'skills', 'skedy-industry');
const HEADER = '<!-- Generated from app/src/agent/industry by build-skedy-plugin.mjs; do not edit -->';
const BEGIN = '<!-- generated:industries -->', END = '<!-- /generated:industries -->';
const nl = (s) => s.replace(/\r\n/g, '\n');

const argv = process.argv.slice(2);
const check = argv.includes('--check');
const zipAt = argv.includes('--zip') ? argv[argv.indexOf('--zip') + 1] : null;
if (argv.includes('--zip') && !zipAt) { console.error('--zip needs a path'); process.exit(1); }

const I = await import(pathToFileURL(path.join(APP, 'src/agent/industry/index.js')).href);
const packs = I.INDUSTRY_PACKS;

const re = (r) => '`' + String(r).replace(/`/g, "'") + '`';
const bullets = (xs, f) => (xs && xs.length ? xs.map(f).join('\n') : '- none');
const cal = (c) => (c ? `${c.workdays} days a week, ${c.hoursPerDay} h a day${c.note ? '. ' + c.note : ''}` : 'not set');
const std = (s) => (typeof s === 'string' ? I.standardById(s) || { id: s, code: s, title: '', use: '' } : s);

function packMd(p) {
  const contracts = (p.contracts || []).map(id => { const c = I.contractById(id); return `- ${id}${c ? ': ' + c.label : ''}`; });
  return nl([
    HEADER, '', `# ${p.label} (${p.id})`, '', p.summary || '', '',
    '## Calendar and cadence', '', `- Calendar: ${cal(p.calendar)}`, `- Update cadence: ${p.cadence}`, `- Detected by: ${re(p.detect)}`, '',
    '## Contracts', '', contracts.join('\n') || '- none', '',
    '## Standards', '', bullets(p.standards, s => { const x = std(s); return `- ${x.code}${x.title ? ' - ' + x.title : ''}${x.use ? ': ' + x.use : ''}`; }), '',
    '## Scopes', '', bullets(p.scopes, s => `- ${s.id}: ${s.label}. WBS: ${(s.wbs || []).join(', ')}. Milestones: ${(s.milestones || []).join(', ')}`), '',
    '## What a planner expects', '',
    '### Concepts (activity names the review looks for)', '', bullets(Object.entries(p.concepts || {}), ([k, r]) => `- ${k}: ${re(r)}`), '',
    '### Sequences (before, then after)', '', bullets(p.sequences, s => `- ${s[0]} then ${s[1]}`), '',
    `### Milestones (zero duration)`, '', (p.milestones || []).join(', ') || 'none', '',
    '### Resources', '', bullets(p.resources, r => `- ${r.name} (${r.kind})${r.exclusive ? ', exclusive: one place at a time' : ''}`), '',
    '### Planner shorthand', '', bullets(p.shorthand, s => `- ${re(s.re)} means ${s.concept}${s.note ? ': ' + s.note : ''}`), '',
    '## DCMA profile', '', p.dcma ? bullets(Object.entries(p.dcma), ([k, v]) => `- ${k}: ${v}`) : '- default', '',
    '## KPIs', '', bullets(p.kpis, k => `- ${k}`), '',
  ].join('\n'));
}

function contractsMd() {
  const keys = ['programme', 'updates', 'notices', 'eot', 'damages', 'float', 'note'];
  return nl([HEADER, '', '# Contract families', '',
    'What each contract form changes in the schedule. Plain words; quote the clause from the contract itself, not from here.', '',
    ...I.CONTRACTS.flatMap(c => [`## ${c.label} (${c.id})`, '', `Family: ${c.family}`, '', ...keys.filter(k => c[k]).map(k => `- ${k}: ${c[k]}`), ...(c.verify ? [`- verify against your contract: ${c.verify.join('; ')}`] : []), ''])].join('\n'));
}

function standardsMd() {
  return nl([HEADER, '', '# Standards', '', 'What the planner does with each standard. Our words, not the standards\' text.', '',
    ...I.STANDARDS.map(s => `- ${s.code} - ${s.title}: ${s.use}`), ''].join('\n'));
}

function tableMd() {
  const rows = packs.map(p => `| ${p.id} | ${p.label} | ${p.calendar ? p.calendar.workdays + ' d/wk' : ''} | ${p.cadence} | ${(p.contracts || []).length} | references/${p.id}.md |`);
  return [BEGIN, HEADER, '', '| Pack | Industry | Calendar | Cadence | Contracts | Reference |', '|---|---|---|---|---|---|', ...rows, END].join('\n');
}

// path (relative to the plugin) -> wanted content
const want = new Map();
for (const p of packs) want.set(`skills/skedy-industry/references/${p.id}.md`, packMd(p));
want.set('skills/skedy-industry/references/contracts.md', contractsMd());
want.set('skills/skedy-industry/references/standards.md', standardsMd());
const skillPath = path.join(IND, 'SKILL.md');
const skill = nl(fs.readFileSync(skillPath, 'utf8'));
const a = skill.indexOf(BEGIN), b = skill.indexOf(END);
if (a < 0 || b < a) { console.error(`${skillPath}: generated:industries markers missing`); process.exit(1); }
want.set('skills/skedy-industry/SKILL.md', skill.slice(0, a) + tableMd() + skill.slice(b + END.length));

const diff = [];
const refDir = path.join(IND, 'references');
const have = new Set(fs.existsSync(refDir) ? fs.readdirSync(refDir).map(f => `skills/skedy-industry/references/${f}`) : []);
for (const [rel, text] of want) {
  const f = path.join(PLUGIN, rel);
  if (!fs.existsSync(f) || nl(fs.readFileSync(f, 'utf8')) !== text) diff.push(rel);
  have.delete(rel);
}
for (const stale of have) diff.push(stale + ' (no pack or file produces it)');

if (check) {
  if (diff.length) { console.error('plugin out of date with the packs; run: node scripts/build-skedy-plugin.mjs\n  ' + diff.join('\n  ')); process.exit(1); }
  console.log(`skedy plugin: ${want.size} generated files match ${packs.length} packs.`);
} else {
  for (const [rel, text] of want) { const f = path.join(PLUGIN, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); }
  for (const stale of have) fs.rmSync(path.join(PLUGIN, stale));
  console.log(`skedy plugin: wrote ${want.size} generated files from ${packs.length} packs.`);
}

if (zipAt) {
  const files = {};
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else files[path.relative(PLUGIN, f).split(path.sep).join('/')] = new Uint8Array(fs.readFileSync(f)); } };
  walk(PLUGIN);
  fs.mkdirSync(path.dirname(path.resolve(zipAt)), { recursive: true });
  fs.writeFileSync(zipAt, zipSync(files));
  console.log(`zip: ${Object.keys(files).length} files -> ${path.resolve(zipAt)}`);
}
