import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const repo = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
const files = execFileSync('git', ['-C', repo, 'ls-files'], { encoding: 'utf8', maxBuffer: 1e8 }).split('\n').filter(Boolean);

const FORBIDDEN_PATHS = [
  /^app\/public\/uploads\/demo-files\/(p6-24\.12|p6-25\.12|spider)\//i,
  /^app\/public\/uploads\/spider-demo\//i,
  /^chats\/chat\d+\.md$/i,
  /(^|\/)(EC00501|EC00515|EC00530|EC00610|EC00620|EC00630|IT00065|IT00112|IT00351|IT00509|IT00731|IT00800|IT00992)\.xer$/i,
  /P6 25\.12 Compiled Demo Projects\.xer$/i,
  /(^|\/)(1km_road|1km_CS|Building\.001|Construction_Investment\.001|Cost_Leveling\.001|WBS_Template\.001).*\.sprj$/i,
];
// Explicitly allowlisted: Enrico's own personal training project (MeuPredio2022-07.1000.sprj).
// All official third-party Spider Project and Primavera P6 demo files remain strictly blocked.
const ALLOWLISTED_SPRJ = new Set([
  'app/public/uploads/solvarium-demo/meupredio/MeuPredio2022-07.1000.sprj',
]);
const CLIENT_RE = /\b(PTTEP|BUN3|BUN4|Z1D|Z1E|Zawtika|Guangzhou Salvage|CSCUGZ|TNS-GZS)\b/i;
const SKIP_CONTENT = /\.(png|jpg|jpeg|gif|webp|woff2?|ttf|otf|ico|pdf|wasm|gz|zip|tgz|sm|xlsx|xls|mpp|ifc|sprj)$/i;

const errors = [];
for (const f of files) {
  for (const re of FORBIDDEN_PATHS) {
    if (re.test(f)) errors.push(`forbidden third-party/private path: ${f}`);
  }
  if (/\.sprj$/i.test(f) && !ALLOWLISTED_SPRJ.has(f)) {
    errors.push(`forbidden third-party .sprj binary in public repo: ${f}`);
  }
  if (/\.xer$/i.test(f)) {
    const hdr = readFileSync(`${repo}/${f}`, 'latin1').slice(0, 300);
    if (!/\b(AIRL|Solvarium)\b/.test(hdr) && !/not-a-version/.test(hdr)) {
      errors.push(`non-clean-room .xer header (missing AIRL/Solvarium provenance): ${f}`);
    }
  }
  if (!SKIP_CONTENT.test(f) && f !== 'app/scripts/test-clean-room-demos.mjs') {
    let txt = '';
    try { txt = readFileSync(`${repo}/${f}`, 'utf8'); } catch { continue; }
    const m = CLIENT_RE.exec(txt);
    if (m) errors.push(`forbidden real/client project marker "${m[0]}" in ${f}`);
  }
}

if (errors.length) {
  console.error(`FAIL test-clean-room-demos: ${errors.length} violation(s):`);
  for (const e of errors.slice(0, 30)) console.error('  ✗ ' + e);
  process.exit(1);
}
console.log(`PASS test-clean-room-demos: ${files.length} tracked files clean (0 official third-party demos, 0 client markers)`);
