// Tutorial manifest check (offline, no browser): app/src/tutorials/workflows/<CLUSTER>.json against the contract in
// app/src/tutorials/README.md and the Ranking table of docs/requirements/workflows-100.prd.md (100 ids, rank and title).
//   node scripts/test-tutorial-manifest.mjs                       every cluster file, must hold exactly the 100 ranked ids
//   node scripts/test-tutorial-manifest.mjs --manifest <file> --partial   one file; --partial skips the 100-ids completeness check
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WF = path.join(APP, 'src/tutorials/workflows');
const PRD = path.join(APP, '../docs/requirements/workflows-100.prd.md');

// step kinds and the fields each one needs (README "Step do")
export const KINDS = { home: [], project: ['name'], drop: ['files'], type: ['text'], send: [], wait: ['match'], click: ['target'], open: ['hash'], note: ['caption'] };

/** Entries of one manifest file, or of every cluster file. Throws on a file that does not parse (with its name). */
export function loadManifest(file) {
  const files = file ? [path.resolve(file)] : fs.existsSync(WF) ? fs.readdirSync(WF).filter(f => f.endsWith('.json')).sort().map(f => path.join(WF, f)) : [];
  return files.flatMap(f => {
    let list; try { list = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { throw new Error(path.basename(f) + ': ' + e.message); }
    if (!Array.isArray(list)) throw new Error(path.basename(f) + ': not an array');
    return list.map(e => ({ ...e, cluster: String(e.id || '').split('-')[0], src: path.basename(f) }));
  });
}

/** Ranking table rows: { rank, id, title }. */
export function prdRanking(md = fs.readFileSync(PRD, 'utf8')) {
  const at = md.indexOf('## Ranking'), rows = [];
  for (const line of md.slice(at).split('\n').slice(1)) {
    if (/^## /.test(line)) break;
    const c = line.split('|').map(s => s.trim());
    if (/^\d+$/.test(c[1] || '')) rows.push({ rank: +c[1], id: c[4], title: c[5] });
  }
  return rows;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const argv = process.argv.slice(2), mi = argv.indexOf('--manifest'), partial = argv.includes('--partial');
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
  let list = [];
  try { list = loadManifest(mi >= 0 ? argv[mi + 1] : null); ok(true, ''); } catch (e) { ok(false, 'parse ' + e.message); }
  const prd = prdRanking(), byId = new Map(prd.map(r => [r.id, r]));
  ok(prd.length === 100, 'the PRD Ranking table has 100 rows (' + prd.length + ')');
  const ids = list.map(e => e.id), dup = ids.filter((id, i) => ids.indexOf(id) !== i);
  ok(dup.length === 0, 'ids are unique (duplicates: ' + dup.join(' ') + ')');
  if (!partial) {
    ok(list.length === 100, 'the manifest has 100 entries (' + list.length + ')');
    const missing = prd.filter(r => !ids.includes(r.id)).map(r => r.id);
    ok(missing.length === 0, 'every ranked id has an entry (missing: ' + missing.join(' ') + ')');
  }
  const str = (v) => typeof v === 'string' && v.trim().length > 0;
  const reOk = (s) => { try { new RegExp(s, 'i'); return true; } catch { return false; } };
  const fileOk = (f) => str(f) && !path.isAbsolute(f) && !f.includes('..') && fs.existsSync(path.join(APP, 'public', f));
  for (const e of list) {
    const at = (e.id || '?') + ' (' + e.src + ')', r = byId.get(e.id);
    ok(!!r, at + ': id is in the PRD ranking');
    if (r) { ok(e.rank === r.rank, at + ': rank ' + e.rank + ' is the PRD rank ' + r.rank); ok(e.title === r.title, at + ': title "' + e.title + '" is the PRD title "' + r.title + '"'); }
    ok(['construction', 'road', 'none', 'file'].includes(e.project), at + ': project is construction|road|none|file');
    ok(['answer', 'proposal', 'draft', 'window'].includes(e.outcome), at + ': outcome is answer|proposal|draft|window');
    ok(['works', 'partial', 'missing'].includes(e.status), at + ': status is works|partial|missing');
    ok(str(e.persona) && str(e.summary), at + ': persona and summary are set');
    ok(Array.isArray(e.steps) && e.steps.length > 0, at + ': has steps');
    (e.steps || []).forEach((s, i) => {
      const need = KINDS[s && s.do];
      ok(!!need, at + ' step ' + (i + 1) + ': do "' + (s && s.do) + '" is a known kind');
      for (const k of need || []) ok(k === 'files' ? Array.isArray(s[k]) && s[k].length > 0 : str(s[k]), at + ' step ' + (i + 1) + ' (' + s.do + '): has ' + k);
      if (s && s.do === 'wait') ok(reOk(s.match), at + ' step ' + (i + 1) + ': match compiles as a regex');
      for (const f of (s && s.do === 'drop' && s.files) || []) ok(fileOk(f), at + ' step ' + (i + 1) + ': file exists under app/public: ' + f);
    });
    for (const f of e.files || []) ok(fileOk(f), at + ': file exists under app/public: ' + f);
    ok(Array.isArray(e.expect) && e.expect.every(reOk), at + ': expect is a list of regexes that compile');
    const st = e.stage || {};
    ok(['question', 'answer', 'payoff'].every(k => str(st[k])) && (st.file === undefined || str(st.file)), at + ': stage has question, answer, payoff (and file when set)');
  }
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
}
