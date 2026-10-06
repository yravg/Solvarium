#!/usr/bin/env node
// Coordination registry for every agent working on this repo (Cursor, Claude Code, Hermes ...).
// Claims live in the git COMMON dir (.git/coord/), so every worktree and tool on this machine
// sees them at once, and they never dirty the tree. .git/coord/CLAIMS.txt is a generated, read-only view.
//
//   node tools/coord.mjs status
//   node tools/coord.mjs claim --as <agent> --area "<what>" --files "a.js,dir/*" [--card T-xx-yy] [--branch b] [--note n]
//   node tools/coord.mjs heartbeat --as <agent>
//   node tools/coord.mjs check [--as <agent>]      (staged files vs other agents' claims; use as pre-commit)
//   node tools/coord.mjs release --as <agent>
//   node tools/coord.mjs commit-check [--as <agent>] <commit-msg-file>   (warns only; see install-hook)
//   node tools/coord.mjs install-hook                                     (commit-msg hook in the shared hooks dir)
//   heartbeat also takes --done "<step>" and --next "<step>" and sends them to the Hub as a checkpoint.
//
// Hub bridge (best effort, never blocks): a claim with --card also claims that card on the Hub board and posts a
// card line (owner, branch, worktree, files). heartbeat sends a checkpoint, status shows the card stage, release
// gives the card back. Needs ~/.yraverage/agents/<agent>.key; without one the claim stays local and says so.
// Env: COORD_HUB_URL, COORD_HUB_PROJECT, COORD_HUB_KEY_DIR (defaults: the project link in the main checkout).
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync, existsSync, renameSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { homedir } from 'node:os'

const STALE_MS = 24 * 3600e3
const HUB_TIMEOUT_MS = 3000
const NL = String.fromCharCode(10)

const git = (...a) => execFileSync('git', a, { encoding: 'utf8' }).trim()
const commonDir = () => resolve(git('rev-parse', '--path-format=absolute', '--git-common-dir'))
const topDir = () => git('rev-parse', '--show-toplevel')
const regPath = () => join(commonDir(), 'coord', 'claims.json')

function load() {
  const p = regPath()
  if (!existsSync(p)) return { claims: [] }
  try { return JSON.parse(readFileSync(p, 'utf8')) } catch { return { claims: [] } }
}
function save(reg) {
  const p = regPath()
  mkdirSync(join(commonDir(), 'coord'), { recursive: true })
  const tmp = p + '.' + process.pid
  writeFileSync(tmp, JSON.stringify(reg, null, 2))
  renameSync(tmp, p)
}

function args(argv) {
  const o = { _: [] }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a.startsWith('--')) { o[a.slice(2)] = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true } else o._.push(a)
  }
  return o
}

const norm = p => p.replace(/\\/g, '/').replace(/^\.\//, '')
const split = s => String(s || '').split(',').map(x => norm(x.trim())).filter(Boolean)
// a pattern is a path, or a prefix glob ending in /* or /**
const base = p => p.replace(/\/\*{1,2}$/, '')
const isGlob = p => /\/\*{1,2}$/.test(p)
function covers(pat, file) {
  if (isGlob(pat)) return file === base(pat) || file.startsWith(base(pat) + '/')
  return pat === file
}
function overlap(a, b) {
  if (covers(a, b) || covers(b, a)) return true
  if (isGlob(a) && isGlob(b)) return base(a).startsWith(base(b) + '/') || base(b).startsWith(base(a) + '/')
  return false
}
const stale = c => Date.now() - Date.parse(c.updated) > STALE_MS
const who = o => o.as || process.env.COORD_AGENT || ''

function view(reg) {
  const lines = ['Claims (shared by every worktree; stored in the git common dir):']
  if (!reg.claims.length) lines.push('  (none)')
  for (const c of reg.claims) {
    lines.push(`  ${c.agent}${stale(c) ? '  [STALE >24h]' : ''}  ${c.area}`)
    lines.push(`    files: ${c.files.join(', ')}`)
    lines.push('    ' + [c.card && 'card ' + c.card, c.branch && 'branch ' + c.branch, 'worktree ' + c.worktree, 'since ' + c.since].filter(Boolean).join(' | '))
    if (c.note) lines.push(`    note: ${c.note}`)
  }
  return lines.join(NL)
}

function writeView(reg) {
  // Readable copy next to the registry (in the git common dir, never in the tree).
  try { writeFileSync(join(commonDir(), 'coord', 'CLAIMS.txt'), view(reg) + NL) } catch { /* ignore */ }
}

// ---------- Hub bridge ----------
function hubConfig() {
  let link = {}
  try { link = JSON.parse(readFileSync(join(dirname(commonDir()), '.yraverage', 'project.json'), 'utf8')) } catch { /* not linked */ }
  return {
    url: (process.env.COORD_HUB_URL || link.hub || '').replace(/\/$/, ''),
    project: process.env.COORD_HUB_PROJECT || link.projectId || '',
    keyDir: process.env.COORD_HUB_KEY_DIR || join(homedir(), '.yraverage', 'agents'),
  }
}
const hubKey = (cfg, agent) => {
  try { return readFileSync(join(cfg.keyDir, agent + '.key'), 'utf8').trim() } catch { return '' }
}
// One MCP tool call under the agent's own key. Returns { ok, value } and never throws.
async function hubCall(agent, tool, args) {
  const cfg = hubConfig()
  if (!cfg.url || !cfg.project) return { ok: false, why: 'no Hub project link' }
  const key = hubKey(cfg, agent)
  if (!key) return { ok: false, why: `no Hub key for ${agent}`, nokey: true }
  try {
    const res = await fetch(cfg.url + '/api/mcp', {
      method: 'POST',
      signal: AbortSignal.timeout(HUB_TIMEOUT_MS),
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: 'Bearer ' + key },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: tool, arguments: args } }),
    })
    const j = await res.json()
    const text = j?.result?.content?.[0]?.text
    let value = text
    try { value = JSON.parse(text) } catch { /* plain text */ }
    if (!res.ok || j.error || j.result?.isError) return { ok: false, why: value?.refusal?.message || j.error?.message || String(text || res.status).slice(0, 120) }
    return { ok: true, value }
  } catch (e) {
    return { ok: false, why: 'hub unreachable (' + (e.name === 'TimeoutError' ? 'timeout' : e.cause?.code || e.message) + ')' }
  }
}
const hubWarn = (what, r) => console.error(`hub: ${what} skipped: ${r.why}${r.nokey ? ' (not on the board; local claim only)' : ''}`)

const onMain = branch => {
  try { execFileSync('git', ['merge-base', '--is-ancestor', branch, 'origin/main'], { stdio: 'ignore' }); return true } catch { return false }
}

const [cmd] = process.argv.slice(2)
const o = args(process.argv.slice(3))
const reg = load()
const fail = m => { console.error(m); process.exit(1) }

if (cmd === 'status' || !cmd) {
  console.log(view(reg))
  const stages = await Promise.all(reg.claims.filter(c => c.card).map(async c => {
    const r = await hubCall(c.agent, 'board_get_card', { project: hubConfig().project, code: c.card })
    return r.ok ? `  ${c.card} (${c.agent}): hub stage ${r.value.stage}` : null
  }))
  const lines = stages.filter(Boolean)
  if (lines.length) console.log(NL + 'Hub cards:' + NL + lines.join(NL))
  try {
    const dirty = git('status', '--porcelain').split(NL).filter(Boolean)
    console.log(`${NL}This worktree: ${topDir()}  (${git('rev-parse', '--abbrev-ref', 'HEAD')})  ${dirty.length} changed file(s)`)
    const wts = git('worktree', 'list', '--porcelain').split(NL).filter(l => l.startsWith('worktree ')).length
    console.log(`Worktrees on this repo: ${wts}`)
  } catch { /* not fatal */ }
} else if (cmd === 'claim') {
  const me = who(o)
  if (!me) fail('claim needs --as <agent> (or COORD_AGENT). Name yourself, e.g. cursor, claude-orca, hermes-psb.')
  const files = split(o.files)
  if (!files.length || !o.area) fail('claim needs --area "<what>" and --files "a.js,dir/*"')
  const mine = reg.claims.find(c => c.agent === me)
  if (mine) fail(`${me} already holds a claim ("${mine.area}"). Release it first: node tools/coord.mjs release --as ${me}`)
  for (const c of reg.claims) {
    for (const f of files) for (const g of c.files) {
      if (overlap(f, g)) fail(`REFUSED: ${f} overlaps ${g}, held by ${c.agent} ("${c.area}", ${c.branch || c.worktree}${stale(c) ? ', STALE: ask the owner or the user before taking over' : ''}).`)
    }
    if (o.card && c.card === o.card) fail(`REFUSED: card ${o.card} is already held by ${c.agent}.`)
  }
  const now = new Date().toISOString()
  reg.claims.push({ agent: me, area: o.area, files, card: o.card || '', branch: o.branch || git('rev-parse', '--abbrev-ref', 'HEAD'), worktree: topDir(), note: o.note || '', since: now, updated: now })
  save(reg); writeView(reg)
  console.log(`claimed for ${me}: ${files.join(', ')}`)
  if (o.card) {
    const mineNow = reg.claims[reg.claims.length - 1]
    const project = hubConfig().project
    const r = await hubCall(me, 'board_claim', { project, code: o.card, model: process.env.COORD_MODEL || 'unknown' })
    if (!r.ok) hubWarn('card claim', r)
    else {
      const line = `coord: ${me} on branch ${mineNow.branch}, worktree ${mineNow.worktree}, files ${files.join(', ')}`
      const p = await hubCall(me, 'board_progress', { note: line })
      if (!p.ok) hubWarn('card line', p)
      else console.log(`hub: card ${o.card} claimed and card line posted`)
    }
  }
} else if (cmd === 'heartbeat') {
  const c = reg.claims.find(x => x.agent === who(o))
  if (!c) fail('no claim to refresh for ' + (who(o) || '(no --as)'))
  c.updated = new Date().toISOString()
  if (typeof o.done === 'string') c.done = [...(c.done || []), o.done]
  if (typeof o.next === 'string') c.next = o.next
  save(reg); writeView(reg); console.log('refreshed')
  if (c.card) {
    const r = await hubCall(c.agent, 'board_checkpoint', { done: c.done || [], next: c.next || 'continue', half_applied: null })
    if (!r.ok) hubWarn('checkpoint', r)
    else console.log('hub: checkpoint sent')
  }
} else if (cmd === 'release') {
  const me = who(o)
  const i = reg.claims.findIndex(c => c.agent === me)
  if (i < 0) fail(`${me || '(no --as)'} holds no claim`)
  const gone = reg.claims.splice(i, 1)[0]
  save(reg); writeView(reg); console.log('released ' + me)
  if (gone.card) {
    const r = await hubCall(me, 'board_release', { reason: 'coord release' })
    if (!r.ok) hubWarn('card release', r)
    else console.log('hub: card ' + gone.card + ' released')
  }
} else if (cmd === 'check') {
  const me = who(o)
  const staged = git('diff', '--cached', '--name-only').split(NL).filter(Boolean).map(norm)
  const bad = []
  for (const f of staged) for (const c of reg.claims) {
    if (c.agent !== me && c.files.some(g => covers(g, f))) bad.push(`${f}  held by ${c.agent} ("${c.area}")`)
  }
  if (bad.length) fail("Staged files belong to another agent's claim:" + NL + '  ' + bad.join(NL + '  ') + NL + 'Unstage them or ask the owner.')
  console.log(`ok: ${staged.length} staged file(s), none held by another agent`)
} else if (cmd === 'commit-check') {
  // Warns, never blocks (always exits 0): a PRD: code naming a card someone else holds, or one whose branch is not on origin/main.
  const me = who(o)
  const file = o._[0]
  let msg = ''
  try { msg = readFileSync(file, 'utf8') } catch { /* no message file: nothing to check */ }
  const codes = [...msg.matchAll(/^PRD:\s*(.+)$/gm)].flatMap(m => m[1].split(',').map(x => x.trim())).filter(Boolean)
  for (const code of codes) {
    for (const c of reg.claims.filter(x => x.card === code && x.agent !== me)) {
      const onOrigin = c.branch && onMain(c.branch)
      console.error(`warn: card ${code} is held by ${c.agent} (branch ${c.branch || '?'}, worktree ${c.worktree})${onOrigin ? '' : '; that branch is not on origin/main, so the card is not shipped'}. Commit goes ahead; check it is the right card.`)
    }
  }
} else if (cmd === 'install-hook') {
  const hooks = join(commonDir(), 'hooks')
  mkdirSync(hooks, { recursive: true })
  const hp = join(hooks, 'commit-msg')
  const block = '# coord:start' + NL + 'T="$(git rev-parse --show-toplevel)/tools/coord.mjs"; [ -f "$T" ] && node "$T" commit-check "$1" || true' + NL + '# coord:end' + NL
  const cur = existsSync(hp) ? readFileSync(hp, 'utf8') : '#!/bin/sh' + NL
  if (cur.includes('# coord:start')) console.log('hook already installed')
  else { writeFileSync(hp, cur + NL + block, { mode: 0o755 }); console.log('installed ' + hp) }
} else {
  fail('usage: node tools/coord.mjs status | claim | heartbeat | check | release | commit-check | install-hook')
}
