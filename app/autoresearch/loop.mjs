// autoresearch/loop.mjs — scores train.mjs, keeps it when the score improves, reverts it otherwise.
//
//   node autoresearch/loop.mjs --once [--mode rules|model|both]       score the current train.mjs, log nothing
//   node autoresearch/loop.mjs --step [--mode ...] [--note "..."]     one experiment: evaluate the edited train.mjs, keep or revert, append to results.tsv
//   node autoresearch/loop.mjs --iterations N [--mode ...]            N steps: between steps the loop WAITS for train.mjs to change on disk
//                                                                      (the agent edits it; AR_WAIT_S, default 1800, then it gives up)
//   node autoresearch/loop.mjs --baseline                             (re)write best.json from the current file and log a "baseline" row
//
// Keep rule: new score > best score, OR equal score with fewer false positives; AND no case that passed in best passes no more
// (a regression on any single case discards the change even if the total went up). Every evaluation runs in a fresh node process
// (prepare.mjs explains why). Revert = restore the last kept train.mjs from best.snapshot (a file copy, no git stash: worktrees
// share one stash). results.tsv is append-only and committed; best.json holds the best score and the sha of the kept file.
import { readFileSync, writeFileSync, existsSync, appendFileSync, copyFileSync, statSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
export const FILES = { train: here + 'train.mjs', results: here + 'results.tsv', best: here + 'best.json', snapshot: here + 'best.snapshot.mjs', prepare: here + 'prepare.mjs' };
export const HEADER = 'timestamp\ttrain_sha\tmode\tscore\trules\tbroad\tgenerative\tmodel\tfp\tstatus\tdescription';

const argv = process.argv.slice(2);
const arg = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const sha = (file) => createHash('sha1').update(readFileSync(file)).digest('hex').slice(0, 7);
const gitSha = (file) => { try { return execFileSync('git', ['log', '-1', '--format=%h', '--', file], { cwd: here, encoding: 'utf8' }).trim() || 'uncommitted'; } catch { return 'nogit'; } };
export const experimentName = (file = FILES.train) => (readFileSync(file, 'utf8').match(/export const EXPERIMENT = (['"`])([\s\S]*?)\1/) || [])[2] || '';

/** Run prepare.mjs in a fresh process; returns the evaluate() record or { crash: message }. */
export function score(mode, { prepare = FILES.prepare, env = {} } = {}) { // the agent code imports train.mjs by its fixed path: there is one train.mjs, so `files.train` only moves the bookkeeping
  const r = spawnSync(process.execPath, [prepare, '--mode', mode, '--json'], { cwd: here, encoding: 'utf8', env: { ...process.env, ...env }, maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) return { crash: (r.stderr || r.stdout || 'exit ' + r.status).trim().split('\n').slice(-12).join('\n') };
  try { return JSON.parse(r.stdout.trim().split('\n').pop()); } catch (e) { return { crash: 'unreadable output: ' + e.message }; }
}

/** Keep decision. */
export function better(next, best) {
  if (!best) return { keep: true, why: 'first result' };
  const lost = (best.passing || []).filter(q => !next.passing.includes(q));
  if (lost.length) return { keep: false, why: `regression on ${lost.length} case(s): ${lost.slice(0, 3).join(' | ')}` };
  if (next.score > best.score) return { keep: true, why: `score ${best.score} → ${next.score}` };
  if (next.score === best.score && next.fp < best.fp) return { keep: true, why: `same score, false positives ${best.fp} → ${next.fp}` };
  if (next.score === best.score && next.fp === best.fp && best.bytes && next.bytes < best.bytes) return { keep: true, why: `same score, simpler file (${best.bytes} → ${next.bytes} bytes)` }; // simplicity criterion
  return { keep: false, why: `score ${next.score} ≤ best ${best.score}` + (next.score === best.score ? ` (fp ${next.fp} ≥ ${best.fp}, bytes ${next.bytes} ≥ ${best.bytes || '?'})` : '') };
}

export const summary = (r, train = FILES.train) => ({ score: r.score, fp: r.fp, bytes: statSync(train).size, passing: r.perCase.filter(c => c.pass).map(c => c.set + ':' + c.q), parts: r.parts });

export function logRow({ results = FILES.results, trainSha, mode, r, status, description }) {
  if (!existsSync(results)) writeFileSync(results, HEADER + '\n');
  const p = r.parts || {}, cell = (x) => (x ? `${x.pass}/${x.total}` : '-');
  const row = [new Date().toISOString(), trainSha, mode, r.crash ? 0 : r.score, cell(p.rules), cell(p.broad), p.generative ? `${p.generative.pass}/${p.generative.total}+${p.generative.pending}p` : '-', cell(p.model), r.crash ? '-' : r.fp, status, String(description || '').replace(/[\t\n]+/g, ' ').trim()].join('\t');
  appendFileSync(results, row + '\n');
  return row;
}

export const readBest = (file = FILES.best) => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null);
export function writeBest({ best = FILES.best, snapshot = FILES.snapshot, train = FILES.train, r, mode, description }) {
  copyFileSync(train, snapshot);
  const rec = { score: r.score, fp: r.fp, bytes: statSync(train).size, mode, at: new Date().toISOString(), train_sha: sha(train), description, parts: r.parts, passing: summary(r, train).passing };
  writeFileSync(best, JSON.stringify(rec, null, 1) + '\n');
  return rec;
}

/** One experiment on the given files. Returns { status, why, r }. */
export function step({ mode = 'rules', description = '', files = FILES } = {}) {
  const r = score(mode, { prepare: files.prepare });
  const trainSha = gitSha(files.train) + '/' + sha(files.train);
  if (r.crash) {
    logRow({ results: files.results, trainSha, mode, r, status: 'crash', description: description + ' — ' + r.crash.split('\n').pop() });
    if (existsSync(files.snapshot)) copyFileSync(files.snapshot, files.train);
    return { status: 'crash', why: r.crash, r };
  }
  const best = readBest(files.best); if (best && !best.bytes && existsSync(files.snapshot)) best.bytes = statSync(files.snapshot).size;
  const d = better(summary(r, files.train), best);
  if (d.keep) { writeBest({ best: files.best, snapshot: files.snapshot, train: files.train, r, mode, description }); }
  else if (existsSync(files.snapshot)) copyFileSync(files.snapshot, files.train);
  logRow({ results: files.results, trainSha, mode, r, status: d.keep ? 'keep' : 'discard', description: description + (d.keep ? '' : ' — ' + d.why) });
  return { status: d.keep ? 'keep' : 'discard', why: d.why, r };
}

const line = (r) => r.crash ? 'CRASH ' + r.crash : `score ${r.score}  rules ${r.parts.rules.pass}/${r.parts.rules.total}  broad ${r.parts.broad.pass}/${r.parts.broad.total}  generative ${r.parts.generative.pass}/${r.parts.generative.total} (+${r.parts.generative.pending} pending)` + (r.parts.model ? `  model ${r.parts.model.pass}/${r.parts.model.total}  pipeline ${r.parts.pipeline.pass}/${r.parts.pipeline.total}` : r.model && r.model.why ? `  model: ${r.model.why}` : '') + `  fp ${r.fp}  ${r.budget.used}s`;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const mode = arg('--mode', 'rules');
  if (argv.includes('--once')) { const r = score(mode); console.log(line(r)); if (!r.crash) for (const c of r.perCase.filter(x => !x.pass && !x.pending)) console.log(`  MISS [${c.family}] ${c.q} — ${c.why}`); process.exit(r.crash ? 1 : 0); }
  if (argv.includes('--baseline')) {
    const r = score(mode); if (r.crash) { console.error(line(r)); process.exit(1); }
    writeBest({ r, mode, description: 'baseline' }); logRow({ trainSha: gitSha(FILES.train) + '/' + sha(FILES.train), mode, r, status: 'keep', description: 'baseline: ' + experimentName() });
    console.log('baseline ' + line(r)); process.exit(0);
  }
  const n = argv.includes('--step') ? 1 : Number(arg('--iterations', 0));
  if (!n) { console.log('usage: loop.mjs --once | --step | --iterations N | --baseline  [--mode rules|model|both] [--note text]'); process.exit(2); }
  if (!readBest()) { const r = score(mode); if (r.crash) { console.error(line(r)); process.exit(1); } writeBest({ r, mode, description: 'baseline' }); logRow({ trainSha: gitSha(FILES.train) + '/' + sha(FILES.train), mode, r, status: 'keep', description: 'baseline: ' + experimentName() }); console.log('baseline ' + line(r)); }
  const waitS = Number(process.env.AR_WAIT_S) > 0 ? Number(process.env.AR_WAIT_S) : 1800;
  let kept = 0, discarded = 0, crashed = 0;
  for (let i = 1; i <= n; i++) {
    if (i > 1 || !argv.includes('--step')) { // wait for the agent to edit train.mjs (its mtime or content changes)
      const start = sha(FILES.train), t0 = Date.now();
      while (sha(FILES.train) === start) { if (Date.now() - t0 > waitS * 1000) { console.log(`no change to train.mjs within ${waitS}s — stopping after ${i - 1} iteration(s)`); i = n + 1; break; } Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 2000); }
      if (i > n) break;
    }
    const note = arg('--note', '') || experimentName();
    const s = step({ mode, description: note });
    if (s.status === 'keep') kept++; else if (s.status === 'discard') discarded++; else crashed++;
    console.log(`[${i}/${n}] ${s.status.toUpperCase()}  ${note}  —  ${s.why}\n      ${line(s.r)}`);
  }
  const b = readBest();
  console.log(`\nkept ${kept}  discarded ${discarded}  crashed ${crashed}  best score ${b ? b.score : '-'} (fp ${b ? b.fp : '-'})  ${FILES.results}`);
}
