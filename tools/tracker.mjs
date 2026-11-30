// Solvarium feature tracker: docs/tracker/features.json is the data, docs/tracker/tracker.html the page.
//   node tools/tracker.mjs          validate, swap the SEED block in the page, print the digest against the last seed
//   node tools/tracker.mjs --check  validate only, exit 1 on any problem
// Skill: .claude/skills/solvarium-tracker. Test: app/scripts/test-tracker.mjs.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const DATA = join(ROOT, 'docs', 'tracker', 'features.json');
export const PAGE = join(ROOT, 'docs', 'tracker', 'tracker.html');
const STAGES = ['new', 'dev', 'soon'];
const FOCUS = ['wedge', 'keep-hidden', 'park']; // docs/roadmap/wedge-triage.md (provisional)
const SEED = /(\/\*SEED_BEGIN\*\/\r?\n)[\s\S]*?(\/\*SEED_END\*\/)/; // \r: a Windows checkout has CRLF

/** Problems in the data, as strings; `has(path)` says whether a handoff file exists. Empty means valid. */
export function validate(d, has = () => true) {
  const bad = [], seen = new Set();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.seedId || '')) bad.push('seedId is not a date');
  for (const f of d.features || []) {
    const id = f.slug || '(no slug)';
    if (seen.has(id)) bad.push(id + ': duplicate slug');
    seen.add(id);
    if (!f.title) bad.push(id + ': no title');
    if (!STAGES.includes(f.stage)) bad.push(id + ': stage must be new, dev or soon');
    if (f.focus && !FOCUS.includes(f.focus)) bad.push(id + ': focus must be wedge, keep-hidden or park');
    if ((f.done == null) !== (f.total == null)) bad.push(id + ': done and total go together');
    if (f.done > f.total) bad.push(id + ': done is above total');
    if (f.stage === 'new' && !(f.evidence || []).length) bad.push(id + ': a new feature needs a commit');
    if (f.stage === 'dev' && !f.next && !f.blocker) bad.push(id + ': under development needs a next step or a blocker');
    if (f.handoff && !f.handoffOnBranch && !has(f.handoff)) bad.push(id + ': no file ' + f.handoff);
  }
  for (const a of d.actions || []) for (const s of a.unblocks || []) if (!seen.has(s)) bad.push('action names unknown feature ' + s);
  return bad;
}

/** What moved between two seeds: added, removed, stage moves, step moves. */
export function digest(old, now) {
  const was = new Map((old.features || []).map(f => [f.slug, f])), is = new Set(now.features.map(f => f.slug)), out = [];
  for (const f of now.features) {
    const p = was.get(f.slug);
    if (!p) out.push('added: ' + f.title + ' (' + f.stage + ')');
    else if (p.stage !== f.stage) out.push('moved: ' + f.title + ', ' + p.stage + ' to ' + f.stage);
    else if (p.done !== f.done) out.push('steps: ' + f.title + ', ' + p.done + ' to ' + f.done + ' of ' + f.total);
  }
  for (const f of old.features || []) if (!is.has(f.slug)) out.push('removed: ' + f.title);
  return out;
}

/** The page with `data` as its seed; throws when the block is not there. */
export function swapSeed(html, data) {
  if (!SEED.test(html)) throw new Error('no SEED block in the page');
  const json = JSON.stringify(data).replace(/<\//g, '<\\/');
  return html.replace(SEED, (_, a, b) => a + 'var SEED_DATA=' + json + ';\n' + b);
}

export const readSeed = (html) => { const m = SEED.exec(html); return m ? JSON.parse(m[0].replace(/^[\s\S]*?var SEED_DATA=/, '').replace(/;\r?\n\/\*SEED_END\*\/$/, '')) : null; };

// a commit named as evidence must exist in this clone
function shas(d) {
  const miss = [];
  for (const f of d.features) for (const s of f.evidence || []) {
    try { execFileSync('git', ['cat-file', '-e', s + '^{commit}'], { cwd: ROOT, stdio: 'ignore' }); } catch { miss.push(f.slug + ': no commit ' + s); }
  }
  return miss;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const d = JSON.parse(readFileSync(DATA, 'utf8'));
  const bad = [...validate(d, (p) => existsSync(join(ROOT, p))), ...shas(d)];
  for (const b of bad) console.log('  x ' + b);
  if (bad.length) process.exit(1);
  const count = (s) => d.features.filter(f => f.stage === s).length;
  console.log('tracker ok: ' + count('new') + ' new, ' + count('dev') + ' under development, ' + count('soon') + ' coming soon, ' + d.actions.length + ' waiting on the owner');
  if (!process.argv.includes('--check')) {
    const html = readFileSync(PAGE, 'utf8'), old = readSeed(html);
    writeFileSync(PAGE, swapSeed(html, d));
    for (const l of old ? digest(old, d) : []) console.log('  ' + l);
  }
}
