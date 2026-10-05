// autoresearch-perf/loop.mjs — keep-or-discard loop for load speed (T-08-11), the Karpathy autoresearch pattern.
//
//   node autoresearch-perf/loop.mjs --once [--no-suites]               score the current tree, log nothing
//   node autoresearch-perf/loop.mjs --baseline                          (re)write best.json from the current tree, log a "baseline" row
//   node autoresearch-perf/loop.mjs --step --note "what changed"        one experiment: score, keep (update best + snapshot) or discard
//                                                                       (perf.config.mjs restored from best.snapshot.mjs), append to results.tsv
//   node autoresearch-perf/loop.mjs --iterations N --note "..."         N steps; between steps the loop WAITS for perf.config.mjs to change
//
// The agent edits ONE file, app/perf.config.mjs (the knobs). Loader modules (x.lazy.js / x.eager.js) are inert until the knob
// file lists them, so a discard only needs the knob file back. Keep rule (program.md): every guard suite passes AND
// score < best.score - NOISE. Each evaluation runs prepare.mjs in a fresh node process (vite.config imports the knob file).
import { readFileSync, writeFileSync, existsSync, appendFileSync, copyFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
export const FILES = { knobs: here + '../perf.config.mjs', results: here + 'results.tsv', best: here + 'best.json', snapshot: here + 'best.snapshot.mjs', prepare: here + 'prepare.mjs' };
export const HEADER = 'timestamp\tknobs_sha\tscore\tgzip_kb\tlcp_ms\ttbt_ms\tready_ms\theap_mb\tchunks\tsuites\tstatus\tdescription';
export const NOISE = 60; // score points: identical builds scored 1269.6 / 1381.6 / 1384.4 / 1398.8 / 1402.5 (LCP + TBT swing at 4x CPU), so
// a change that moves no bytes needs > 60 to count; a byte cut shows in gzipKB, which does not jitter

const argv = process.argv.slice(2);
const arg = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const sha = (f) => createHash('sha1').update(readFileSync(f)).digest('hex').slice(0, 7);

export function score(extra = []) {
  const r = spawnSync(process.execPath, [FILES.prepare, '--json', ...extra], { cwd: here + '..', encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  process.stderr.write(r.stderr || '');
  if (r.status !== 0) return { crash: (r.stdout || r.stderr || 'exit ' + r.status).trim().split('\n').slice(-6).join(' ') };
  try { return JSON.parse(r.stdout.trim().split('\n').pop()); } catch (e) { return { crash: 'unreadable output: ' + e.message }; }
}

export function better(next, best) {
  if (next.crash) return { keep: false, why: 'crash: ' + next.crash.slice(0, 200) };
  if (!next.suitesOk) return { keep: false, why: 'suite regression: ' + Object.entries(next.suites).filter(([, v]) => !v).map(([k]) => k).join(', ') };
  if (!best) return { keep: true, why: 'first result' };
  if (next.score < best.score - NOISE) return { keep: true, why: `score ${best.score} -> ${next.score}` };
  return { keep: false, why: `score ${next.score} not below ${best.score} - ${NOISE}` };
}

export function logRow(r, status, description) {
  if (!existsSync(FILES.results)) writeFileSync(FILES.results, HEADER + '\n');
  const suites = r.suites ? (Object.keys(r.suites).length ? (r.suitesOk ? 'pass' : 'FAIL') : 'skipped') : '-';
  const row = [new Date().toISOString(), sha(FILES.knobs), r.crash ? '-' : r.score, r.gzipKB ?? '-', r.lcp ?? '-', r.tbt ?? '-', r.ready ?? '-', r.heap ?? '-', r.chunks ?? '-', suites, status, String(description || '').replace(/[\t\n]+/g, ' ').trim()].join('\t');
  appendFileSync(FILES.results, row + '\n');
  return row;
}

export const readBest = () => (existsSync(FILES.best) ? JSON.parse(readFileSync(FILES.best, 'utf8')) : null);
function writeBest(r, description) {
  copyFileSync(FILES.knobs, FILES.snapshot);
  writeFileSync(FILES.best, JSON.stringify({ ...r, at: new Date().toISOString(), knobs_sha: sha(FILES.knobs), description }, null, 1) + '\n');
}

function step(note) {
  const r = score(), best = readBest(), d = better(r, best);
  if (d.keep) writeBest(r, note); else if (existsSync(FILES.snapshot)) copyFileSync(FILES.snapshot, FILES.knobs);
  console.log(logRow(r, d.keep ? 'keep' : 'discard', note + ' | ' + d.why));
  return d.keep;
}

if (argv.length) {
  const note = arg('--note', '');
  if (argv.includes('--once')) { console.log(JSON.stringify(score(argv.includes('--no-suites') ? ['--no-suites'] : []))); }
  else if (argv.includes('--baseline')) { const r = score(); if (r.crash || !r.suitesOk) { console.log(logRow(r, 'crash', 'baseline')); process.exit(1); } writeBest(r, note || 'baseline'); console.log(logRow(r, 'baseline', note || 'baseline')); }
  else if (argv.includes('--step')) step(note);
  else if (argv.includes('--iterations')) {
    const n = Number(arg('--iterations', '1')), wait = Number(process.env.AR_WAIT_S || 1800) * 1000;
    for (let i = 0; i < n; i++) {
      if (i > 0) { const s0 = sha(FILES.knobs), end = Date.now() + wait; while (sha(FILES.knobs) === s0 && Date.now() < end) await new Promise(r => setTimeout(r, 2000)); if (sha(FILES.knobs) === s0) break; }
      step(note || 'iteration ' + (i + 1));
    }
  } else { console.log('usage: loop.mjs --once | --baseline | --step --note "..." | --iterations N'); process.exit(2); }
}
