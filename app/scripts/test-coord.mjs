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
  ['AGENTS.md', 'heartbeat on resume'],
  ['AGENTS.md', 'tools/coord.mjs'],
  ['CLAUDE.md', 'tools/coord.mjs'],
  ['.cursor/rules/coordination.mdc', 'tools/coord.mjs'],
  ['.claude/skills/coordinate/SKILL.md', 'tools/coord.mjs'],
]
for (const [f, needle] of need) {
  const p = join(root, f)
  ok(existsSync(p) && readFileSync(p, 'utf8').includes(needle), f + ' points at tools/coord.mjs')
}

console.log('Part 6: Hub bridge (best effort)')
const { createServer } = await import('node:http')
const { spawn } = await import('node:child_process')
const calls = []
const hub = createServer((req, res) => {
  let b = ''
  req.on('data', d => (b += d))
  req.on('end', () => {
    const { params } = JSON.parse(b || '{}')
    calls.push({ auth: req.headers.authorization, tool: params.name, args: params.arguments })
    const out = params.name === 'board_get_card' ? { stage: 'agent-development', code: params.arguments.code } : { ok: true }
    res.setHeader('content-type', 'application/json')
    res.end(JSON.stringify({ jsonrpc: '2.0', id: 1, result: { content: [{ type: 'text', text: JSON.stringify(out) }] } }))
  })
})
await new Promise(r => hub.listen(0, '127.0.0.1', r))
const hubUrl = 'http://127.0.0.1:' + hub.address().port
const keyDir = mkdtempSync(join(process.env.TMPDIR || tmpdir(), 'coordkeys-'))
writeFileSync(join(keyDir, 'cursor-bridge.key'), 'yha_testkey\n')
const hubEnv = { COORD_HUB_URL: hubUrl, COORD_HUB_PROJECT: 'proj-x', COORD_HUB_KEY_DIR: keyDir }
const arun = (cwd, env, ...a) => new Promise(res => {
  const c = spawn('node', [COORD, ...a], { cwd, env: { ...process.env, COORD_AGENT: '', ...env } })
  let out = ''; c.stdout.on('data', d => (out += d)); c.stderr.on('data', d => (out += d))
  c.on('close', code => res({ code, out }))
})
const bridge = mkdtempSync(join(process.env.TMPDIR || tmpdir(), 'coordhub-'))
const hmain = join(bridge, 'main'); mkdirSync(hmain)
g(hmain, 'init', '-q', '-b', 'main'); g(hmain, 'config', 'user.email', 't@t'); g(hmain, 'config', 'user.name', 't')
writeFileSync(join(hmain, 'a.js'), 'a\n'); g(hmain, 'add', '.'); g(hmain, 'commit', '-q', '-m', 'init')

r = await arun(hmain, hubEnv, 'claim', '--as', 'cursor-bridge', '--area', 'bridge', '--files', 'a.js', '--card', 'T-59-20')
ok(r.code === 0, 'claim with a card succeeds with the Hub up')
const claimCall = calls.find(c => c.tool === 'board_claim')
ok(claimCall && claimCall.args.code === 'T-59-20' && claimCall.args.project === 'proj-x', 'claim calls board_claim for the card')
ok(claimCall && claimCall.auth === 'Bearer yha_testkey', 'claim uses the key named for this agent')
const prog = calls.find(c => c.tool === 'board_progress')
ok(prog && /cursor-bridge/.test(prog.args.note) && /main/.test(prog.args.note) && /a\.js/.test(prog.args.note) && /coordhub-/.test(prog.args.note), 'card line names owner, branch, worktree and files')

calls.length = 0
r = await arun(hmain, hubEnv, 'heartbeat', '--as', 'cursor-bridge', '--done', 'wrote tests', '--next', 'wire status')
const cp = calls.find(c => c.tool === 'board_checkpoint')
ok(r.code === 0 && cp && cp.args.next === 'wire status' && cp.args.done.includes('wrote tests'), 'heartbeat sends a Hub checkpoint with done and next')
calls.length = 0
await arun(hmain, hubEnv, 'heartbeat', '--as', 'cursor-bridge', '--done', 'second step')
const cp2 = calls.find(c => c.tool === 'board_checkpoint')
ok(cp2 && cp2.args.done.length === 2 && cp2.args.done[0] === 'wrote tests', 'checkpoint keeps earlier done steps (the Hub replaces the list)')

r = await arun(hmain, hubEnv, 'status')
ok(/T-59-20/.test(r.out) && /hub stage agent-development/.test(r.out), 'status prints the Hub card stage next to the claim')

calls.length = 0
r = await arun(hmain, hubEnv, 'release', '--as', 'cursor-bridge')
ok(r.code === 0 && calls.some(c => c.tool === 'board_release'), 'release gives the card back on the Hub')

calls.length = 0
r = await arun(hmain, hubEnv, 'claim', '--as', 'nokey-agent', '--area', 'nokey', '--files', 'a.js', '--card', 'T-59-21')
ok(r.code === 0 && calls.length === 0 && /no hub key/i.test(r.out), 'an agent with no key still claims locally and is told it is not on the board')
await arun(hmain, hubEnv, 'release', '--as', 'nokey-agent')

const dead = { ...hubEnv, COORD_HUB_URL: 'http://127.0.0.1:9' }
const t0 = Date.now()
r = await arun(hmain, dead, 'claim', '--as', 'cursor-bridge', '--area', 'down', '--files', 'a.js', '--card', 'T-59-22')
ok(r.code === 0 && /hub unreachable/i.test(r.out) && Date.now() - t0 < 6000, 'Hub down: claim still succeeds, warns, and returns fast')
await arun(hmain, dead, 'release', '--as', 'cursor-bridge')

console.log('Part 7: commit warning')
await arun(hmain, hubEnv, 'claim', '--as', 'cursor-bridge', '--area', 'held', '--files', 'a.js', '--card', 'T-59-30')
writeFileSync(join(bridge, 'msg1.txt'), 'feat: x\n\nPRD: T-59-30\n')
r = await arun(hmain, hubEnv, 'commit-check', '--as', 'orca-x', join(bridge, 'msg1.txt'))
ok(r.code === 0 && /T-59-30/.test(r.out) && /cursor-bridge/.test(r.out) && /warn/i.test(r.out), 'warns, without blocking, when the PRD card is held by someone else; names holder')
ok(/branch main/.test(r.out) && /not on origin\/main/i.test(r.out), 'warns that the holder branch is not on origin/main and names the branch')
writeFileSync(join(bridge, 'msg2.txt'), 'fix: y\n\nPRD: T-77-01\n')
r = await arun(hmain, hubEnv, 'commit-check', '--as', 'orca-x', join(bridge, 'msg2.txt'))
ok(r.code === 0 && !/warn/i.test(r.out), 'silent for a card nobody holds')
await arun(hmain, hubEnv, 'release', '--as', 'cursor-bridge')
hub.close()

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
