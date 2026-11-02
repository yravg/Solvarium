// Owner rule (2026-11-02): every new feature or improvement is recorded in the New tab (What's new, src/workspace/logic/whatsNew.js).
// The commit-msg hook (tools/hooks/commit-msg) runs this on each commit:
//   a commit whose subject type is feat or perf ("feat: ...", "feat(home): ...", "perf: ...") must stage src/workspace/logic/whatsNew.js
//   (add the entry with `node scripts/whatsnew-add.mjs`), or carry one body line "What's new: none (<reason>)" saying why nothing is shown.
//   Merge commits, reverts and every other type (fix, docs, test, chore, ci, refactor) pass.
// Usage: node scripts/check-whatsnew-commit.mjs --commit <message file>   (exit 1 with the reason when the rule is broken)
// Pure part: decide({ message, staged }) -> { ok: true } | { ok: false, reason }
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const WHATS_NEW_FILE = 'app/src/workspace/logic/whatsNew.js';
const TYPED = /^(feat|perf)(\([^)]*\))?!?:/i;
const NONE = /^What's new: none \(\S.*\)\s*$/m;

export function decide({ message, staged }) {
  const text = String(message || '').replace(/^#.*$/gm, '').trim(); // git's comment lines are not part of the message
  const subject = text.split('\n')[0] || '';
  if (/^(Merge|Revert) /.test(subject) || !TYPED.test(subject)) return { ok: true };
  const files = (staged || []).map(f => String(f).replace(/\\/g, '/'));
  if (files.some(f => f === WHATS_NEW_FILE || f.endsWith('/' + WHATS_NEW_FILE))) return { ok: true };
  if (NONE.test(text)) return { ok: true };
  return { ok: false, reason: `"${subject}" is a feat/perf commit with no New tab entry. Add one with node scripts/whatsnew-add.mjs and stage ${WHATS_NEW_FILE}, `
    + `or add the body line "What's new: none (<reason>)".` };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const i = process.argv.indexOf('--commit'), file = i > 0 ? process.argv[i + 1] : null;
  if (!file) { console.error('usage: node scripts/check-whatsnew-commit.mjs --commit <message file>'); process.exit(2); }
  let staged = [];
  try { staged = execFileSync('git', ['diff', '--cached', '--name-only'], { encoding: 'utf8' }).split('\n').filter(Boolean); } catch { staged = []; }
  const r = decide({ message: readFileSync(file, 'utf8'), staged });
  if (!r.ok) { console.error('New tab rule: ' + r.reason); process.exit(1); }
}
