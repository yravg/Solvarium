// Coordination registry: claims are shared by every worktree and tool on this machine.
// Plain node, ok(cond, msg) style. Builds a throwaway repo with two worktrees.
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

let pass = 0, fail = 0
const ok = (c, m) => { if (c) { pass++; console.log('  \u2713 ' + m) } else { fail++; console.log('  \u2717 ' + m) } }

const here = dirname(fileURLToPath(import.meta.url))
const COORD = resolve(here, '../../tools/coord.mjs')
const g = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8' }).trim()
const run = (cwd, ...a) => {
  const r = spawnSync('node', [COORD, ...a], { cwd, encoding: 'utf8', env: { ...process.env, COORD_AGENT: '' } })
  return { code: r.status, out: (r.stdout || '') + (r.stderr || '') }
}

const base = mkdtempSync(join(process.env.TMPDIR || tmpdir(), 'coord-'))
const main = join(base, 'main'), wtA = join(base, 'wtA')
mkdirSync(main)
g(main, 'init', '-q', '-b', 'main')
g(main, 'config', 'user.email', 't@t'); g(main, 'config', 'user.name', 't')
mkdirSync(join(main, 'app/src/x'), { recursive: true })
writeFileSync(join(main, 'app/src/x/a.js'), 'a\n'); writeFileSync(join(main, 'app/src/x/b.js'), 'b\n')
g(main, 'add', '.'); g(main, 'commit', '-q', '-m', 'init')
g(main, 'worktree', 'add', '-q', wtA, '-b', 'wt/a')

console.log('Part 1: claim and overlap')
let r = run(main, 'claim', '--as', 'cursor', '--area', 'calc menu', '--files', 'app/src/x/a.js', '--note', 'uncommitted')
ok(r.code === 0, 'first claim succeeds')
r = run(wtA, 'claim', '--as', 'orca', '--area', 'other', '--files', 'app/src/x/a.js')
ok(r.code !== 0 && /cursor/.test(r.out), 'same file from another worktree is refused and names the owner')
r = run(wtA, 'claim', '--as', 'orca', '--area', 'folder', '--files', 'app/src/x/*')
ok(r.code !== 0, 'a glob that covers a claimed file is refused')
r = run(wtA, 'claim', '--as', 'orca', '--area', 'disjoint', '--files', 'app/src/x/b.js')
ok(r.code === 0, 'a disjoint file is accepted')
r = run(wtA, 'claim', '--as', 'orca', '--area', 'again', '--files', 'app/src/y/*')
ok(r.code !== 0 && /already holds/.test(r.out), 'one agent holds one claim at a time')
r = run(main, 'claim', '--area', 'noname', '--files', 'zzz')
ok(r.code !== 0 && /--as/.test(r.out), 'a claim without an agent name is refused')

console.log('Part 2: shared across worktrees')
r = run(wtA, 'status')
ok(/cursor/.test(r.out) && /orca/.test(r.out), 'status in a worktree shows the claim made in main')
const shared = join(g(main, 'rev-parse', '--git-common-dir').replace(/^\.git$/, join(main, '.git')), 'coord', 'claims.json')
ok(existsSync(shared), 'registry lives in the git common dir, not in the tree')
ok(g(main, 'status', '--porcelain') === '', 'claiming dirties no tracked file')

console.log('Part 3: check and release')
writeFileSync(join(wtA, 'app/src/x/a.js'), 'changed\n')
g(wtA, 'add', 'app/src/x/a.js')
r = run(wtA, 'check', '--as', 'orca')
ok(r.code !== 0 && /app\/src\/x\/a\.js/.test(r.out) && /cursor/.test(r.out), 'check fails when staged files belong to another claim')
g(wtA, 'reset', '-q', 'app/src/x/a.js'); g(wtA, 'checkout', '--', 'app/src/x/a.js')
writeFileSync(join(wtA, 'app/src/x/b.js'), 'mine\n'); g(wtA, 'add', 'app/src/x/b.js')
r = run(wtA, 'check', '--as', 'orca')
ok(r.code === 0, 'check passes for the files this agent claimed')
r = run(wtA, 'release', '--as', 'orca')
ok(r.code === 0, 'release succeeds')
r = run(main, 'claim', '--as', 'cursor2', '--area', 'later', '--files', 'app/src/x/b.js')
ok(r.code === 0, 'a released file can be claimed again')
r = run(main, 'release', '--as', 'nobody')
ok(r.code !== 0, 'releasing a claim you do not hold is refused')

console.log('Part 4: stale claims')
const reg = JSON.parse(readFileSync(shared, 'utf8'))
reg.claims[0].updated = new Date(Date.now() - 30 * 3600e3).toISOString()
writeFileSync(shared, JSON.stringify(reg))
r = run(main, 'status')
ok(/STALE/.test(r.out), 'a claim older than 24 h is flagged STALE')
r = run(main, 'heartbeat', '--as', reg.claims[0].agent)
ok(r.code === 0, 'heartbeat refreshes it')
r = run(main, 'status')
ok(!/STALE/.test(r.out), 'no longer stale after heartbeat')

console.log('Part 5: pointers exist in the repo')
const root = resolve(here, '../..')
const need = [
  ['AGENTS.md', 'tools/coord.mjs'],
  ['CLAUDE.md', 'tools/coord.mjs'],
  ['.cursor/rules/coordination.mdc', 'tools/coord.mjs'],
  ['.claude/skills/coordinate/SKILL.md', 'tools/coord.mjs'],
]
for (const [f, needle] of need) {
  const p = join(root, f)
  ok(existsSync(p) && readFileSync(p, 'utf8').includes(needle), f + ' points at tools/coord.mjs')
}

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
