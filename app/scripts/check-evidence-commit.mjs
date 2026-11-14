// D2, decided. A commit made on main names the command that proved it.
// Other branches are not asked. Merge and revert subjects are not asked.
//   node scripts/check-evidence-commit.mjs --commit <message file>
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const LINE = /^Evidence:\s+\S/m;

export function decide({ message, branch }) {
  if (branch !== 'main') return { ok: true };
  const text = String(message || '').replace(/^#.*$/gm, '').trim();
  const subject = text.split('\n')[0] || '';
  if (/^(Merge|Revert) /.test(subject)) return { ok: true };
  if (LINE.test(text)) return { ok: true };
  return { ok: false, reason: 'A commit on main needs a body line "Evidence: <command>" naming the run that proved it.' };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const i = process.argv.indexOf('--commit');
  const file = i > 0 ? process.argv[i + 1] : null;
  if (!file) { console.error('usage: node scripts/check-evidence-commit.mjs --commit <message file>'); process.exit(2); }
  let branch = '';
  try { branch = execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { encoding: 'utf8' }).trim(); } catch { branch = ''; }
  const r = decide({ message: readFileSync(file, 'utf8'), branch });
  if (!r.ok) { console.error(r.reason); process.exit(1); }
}
