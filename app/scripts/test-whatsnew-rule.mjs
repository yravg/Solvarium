// The New tab rule (scripts/check-whatsnew-commit.mjs): a feat or perf commit records a What's new entry or says why not.
// Usage: node scripts/test-whatsnew-rule.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { decide, WHATS_NEW_FILE } from './check-whatsnew-commit.mjs';

let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log((c ? 'PASS  ' : 'FAIL  ') + m); };
const pass = (message, staged = [], m) => ok(decide({ message, staged }).ok === true, m);
const refuse = (message, staged = [], m) => { const r = decide({ message, staged }); ok(r.ok === false && /whatsnew-add/.test(r.reason), m); };

refuse('feat(home): Stop button', ['app/src/views/HomeComposer.jsx'], 'a feat commit without the entry is refused, and the reason names the command');
refuse('perf: lazy-load the risk screens', [], 'perf counts as an improvement too');
refuse('FEAT: shouting', [], 'the type is read in any case');
refuse('feat!: breaking change', [], 'a breaking feat is still a feat');
pass('feat(home): Stop button', ['app/src/views/HomeComposer.jsx', WHATS_NEW_FILE], 'a feat commit that stages whatsNew.js passes');
pass('feat(home): Stop button', ['src/workspace/logic/whatsNew.js'.replace('src', 'app/src')], 'the same path, written from the repo root');
pass("feat(ci): new gate\n\nWhat's new: none (a CI gate, nothing a user sees)", [], 'a body line with the reason passes');
refuse("feat: x\n\nWhat's new: none ()", [], 'an empty reason is refused');
refuse("feat: x\n\nWhat's new: none", [], 'no reason in brackets is refused');
pass('fix(test): stale expectation', [], 'fix commits pass');
pass('docs: handoff', [], 'docs commits pass');
pass("Merge branch 'x' into y", [], 'merge commits pass');
pass('Revert "feat: x"', [], 'reverts pass');
pass('# Please enter the commit message\nchore: tidy', [], "git's comment lines are ignored");

// the hook runs it, and the rule is written where every session reads it
const hook = readFileSync(fileURLToPath(new URL('../../tools/hooks/commit-msg', import.meta.url)), 'utf8');
ok(/check-whatsnew-commit\.mjs --commit/.test(hook), 'tools/hooks/commit-msg runs the rule');
const claude = readFileSync(fileURLToPath(new URL('../../CLAUDE.md', import.meta.url)), 'utf8');
ok(/What's new: none \(/.test(claude) && /whatsnew-add/.test(claude), 'CLAUDE.md states the rule');

if (fails) { console.log(`\n${fails} check(s) FAILED`); process.exit(1); }
console.log('\ntest-whatsnew-rule: all checks passed');
