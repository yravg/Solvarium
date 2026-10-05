// QA runner: runs UI suites one at a time with video + trace recording (see qa-record-preload.mjs),
// keeps raw output under <OUT>/logs/<suite>.log and appends a row to <OUT>/results.json.
// Usage (from app/): UI_URL=http://localhost:33101 node scripts/qa-record.mjs [--out DIR] [--timeout SEC] suite [suite...]
//   suite = "shell" | "test-shell-ui" | "scripts/test-shell-ui.mjs"
import { spawn } from 'child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'fs';
import { join, resolve } from 'path';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); if (i < 0) return d; const v = args[i + 1]; args.splice(i, 2); return v; };
const OUT = resolve(opt('--out', join(process.cwd(), 'qa-artifacts', new Date().toISOString().slice(0, 10))));
const TIMEOUT = Number(opt('--timeout', 600)) * 1000;
const suites = args.map(s => s.replace(/\\/g, '/').split('/').pop().replace(/\.mjs$/, '').replace(/^(?!test-)/, 'test-').replace(/(?<!-ui)$/, '-ui'));
if (!suites.length) { console.error('no suites given'); process.exit(2); }
mkdirSync(join(OUT, 'logs'), { recursive: true });
const resultsPath = join(OUT, 'results.json');
const results = existsSync(resultsPath) ? JSON.parse(readFileSync(resultsPath, 'utf8')) : [];

for (const suite of suites) {
  const script = join('scripts', suite + '.mjs');
  if (!existsSync(script)) { console.log(`${suite}: missing`); continue; }
  const t0 = Date.now();
  let out = '';
  const child = spawn(process.execPath, ['--import', './scripts/qa-record-preload.mjs', script], {
    env: { ...process.env, PW_QA_OUT: OUT, PW_QA_SUITE: suite, UI_URL: process.env.UI_URL || 'http://localhost:33101' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', d => { out += d; process.stdout.write(d); });
  child.stderr.on('data', d => { out += d; process.stderr.write(d); });
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; if (process.platform === 'win32') spawn('taskkill', ['/pid', String(child.pid), '/T', '/F']); else child.kill(); }, TIMEOUT);
  const code = await new Promise(r => child.on('exit', c => { clearTimeout(timer); r(c); }));
  const secs = Math.round((Date.now() - t0) / 1000);
  writeFileSync(join(OUT, 'logs', suite + '.log'), out);
  const passed = (out.match(/^\s*(?:[✓√]|ok\b|PASS\b)/gmi) || []).length;
  const failedMarks = (out.match(/^\s*(?:[✗×]|FAIL\b|not ok\b)/gmi) || []).length;
  const m = out.match(/(\d+)\s+(?:FAILED|check\(s\) failed|failed)/i);
  const failed = m ? Number(m[1]) : failedMarks;
  const videoDir = join(OUT, 'video', suite);
  const videos = existsSync(videoDir) ? readdirSync(videoDir).filter(f => f.endsWith('.webm')).map(f => join(videoDir, f)) : [];
  const traces = existsSync(join(OUT, 'trace')) ? readdirSync(join(OUT, 'trace')).filter(f => f === suite + '.zip' || f.startsWith(suite + '-')).map(f => join(OUT, 'trace', f)) : [];
  const row = { suite, code, timedOut, secs, passed, failed, videos, traces, log: join(OUT, 'logs', suite + '.log'), at: new Date().toISOString() };
  const i = results.findIndex(r => r.suite === suite);
  if (i >= 0) results[i] = row; else results.push(row);
  writeFileSync(resultsPath, JSON.stringify(results, null, 2));
  console.log(`\n## ${suite}: exit ${code}${timedOut ? ' (timeout)' : ''}, ${passed} passed, ${failed} failed, ${secs}s, ${videos.length} video(s), ${traces.length} trace(s)\n`);
}
