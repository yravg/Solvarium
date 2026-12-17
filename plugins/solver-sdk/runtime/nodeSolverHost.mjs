// Node.js mirror of solvarium-server/src/solver_plugins.rs for deploy/serve.mjs.
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { lookup } from 'node:dns/promises';
import http from 'node:http';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const PROTOCOL_VERSION = 'solvarium.solver.v1';
const DEFAULT_TIMEOUT_MS = 15_000;
const MIN_TIMEOUT_MS = 100;
const MAX_TIMEOUT_MS = 120_000;
const DEFAULT_MAX_BYTES = 16 * 1024 * 1024;
const EPS = 1e-6;
const ID_RE = /^[a-z0-9][a-z0-9._-]{1,63}$/;
const FORBIDDEN_FIELDS = [
  'command', 'args', 'executable', 'script', 'scriptPath',
  'url', 'endpoint', 'entrypoint', 'cwd', 'shell',
];

export function isAccountsMode(env = process.env) {
  return env.AUTH_MODE === 'accounts' || env.SCHEDMATE_FRONT_AUTH === 'accounts';
}

export function serverPluginsEnabled(env = process.env) {
  const raw = String(env.SOLVARIUM_ALLOW_SOLVER_PLUGINS || '').trim().toLowerCase();
  if (raw === '1' || raw === 'true' || raw === 'yes') return true;
  if (raw === '0' || raw === 'false' || raw === 'no') return false;
  return !isAccountsMode(env) && env.NODE_ENV !== 'production';
}

function authAllowed(req, env = process.env) {
  if (!isAccountsMode(env)) return true;
  const h = req.headers || {};
  if (h['x-solv-admin'] === '1') return true;
  if (String(h['x-solv-user'] || '').trim()) return true;
  if (env.SCHEDMATE_ADMIN_TOKEN && h['x-schedmate-admin-token'] === env.SCHEDMATE_ADMIN_TOKEN) return true;
  return false;
}

function searchDirs(env = process.env) {
  const out = [];
  if (env.SOLVARIUM_SOLVER_PLUGIN_DIR) {
    for (const part of env.SOLVARIUM_SOLVER_PLUGIN_DIR.split(path.delimiter)) {
      const p = part.trim();
      if (p && existsSync(p)) out.push(path.resolve(p));
    }
  }
  const examples = path.resolve(HERE, '..', 'examples');
  if (existsSync(examples)) out.push(examples);
  return out;
}

export function discoverManifests(env = process.env) {
  const seen = new Set();
  const list = [];
  for (const dir of searchDirs(env)) {
    let entries = [];
    try { entries = readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const ent of entries) {
      const candidate = ent.isDirectory()
        ? path.join(dir, ent.name, 'manifest.json')
        : ent.name.endsWith('.manifest.json')
          ? path.join(dir, ent.name)
          : null;
      if (!candidate || !existsSync(candidate)) continue;
      let m = null;
      try { m = JSON.parse(readFileSync(candidate, 'utf8')); } catch { m = null; }
      if (!m || m.protocol !== PROTOCOL_VERSION || !ID_RE.test(String(m.id || ''))) continue;
      if (!['stdio', 'http', 'browser'].includes(m.transport)) continue;
      if (seen.has(m.id)) continue;
      seen.add(m.id);
      list.push({ ...m, _dir: path.dirname(candidate) });
    }
  }
  return list;
}

function publicManifest(m, enabled) {
  return {
    protocol: m.protocol,
    id: m.id,
    name: m.name,
    version: m.version,
    description: m.description || '',
    author: m.author || '',
    license: m.license || '',
    language: m.language,
    industries: m.industries || [],
    transport: m.transport,
    capabilities: m.capabilities || {},
    limits: m.limits || {},
    enabled: m.transport === 'browser' ? true : enabled,
  };
}

function forbiddenOverride(body) {
  if (!body || typeof body !== 'object') return null;
  for (const k of FORBIDDEN_FIELDS) if (Object.prototype.hasOwnProperty.call(body, k)) return k;
  if (body.request && typeof body.request === 'object') {
    for (const k of FORBIDDEN_FIELDS) if (Object.prototype.hasOwnProperty.call(body.request, k)) return k;
  }
  return null;
}

function isLoopbackIp(ip) {
  const s = String(ip || '').toLowerCase().replace(/^::ffff:/, '');
  return s === '::1' || s.startsWith('127.');
}

async function validateHttpUrl(rawUrl, env = process.env) {
  let u;
  try { u = new URL(rawUrl); } catch { throw Object.assign(new Error('Invalid plugin URL.'), { status: 400 }); }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') {
    throw Object.assign(new Error('HTTP solver plugin URL must use http or https.'), { status: 400 });
  }
  if (env.SOLVARIUM_SOLVER_ALLOW_REMOTE_HTTP === '1') return u;
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (host !== 'localhost' && !isLoopbackIp(host)) {
    throw Object.assign(new Error(`SSRF guard blocked non-loopback host '${host}'.`), { status: 403 });
  }
  const addrs = await lookup(host, { all: true });
  if (!addrs.length || !addrs.every((a) => isLoopbackIp(a.address))) {
    throw Object.assign(new Error(`SSRF guard blocked non-loopback resolved IP for '${host}'.`), { status: 403 });
  }
  return u;
}

export function verifySchedule(project, schedule) {
  const violations = [];
  const acts = project.activities || [];
  const resources = project.resources || [];
  const actMap = new Map(acts.map((a) => [a.id, a]));
  const capMap = new Map(resources.map((r) => [r.id, Number(r.capacity)]));
  const schedMap = new Map();

  for (const item of schedule || []) {
    if (!actMap.has(item.id)) {
      violations.push({ kind: 'unknown_activity', activityId: item.id, message: `Unknown activity '${item.id}'.` });
      continue;
    }
    if (schedMap.has(item.id)) {
      violations.push({ kind: 'duplicate_activity', activityId: item.id, message: `Duplicate activity '${item.id}'.` });
      continue;
    }
    schedMap.set(item.id, item);
  }

  for (const act of acts) {
    const it = schedMap.get(act.id);
    if (!it) {
      violations.push({ kind: 'missing_activity', activityId: act.id, message: `Missing activity '${act.id}'.` });
      continue;
    }
    if (!Number.isFinite(it.start) || !Number.isFinite(it.finish)) {
      violations.push({ kind: 'invalid_time', activityId: act.id, message: `Non-finite time for '${act.id}'.` });
      continue;
    }
    if (it.start < -EPS) violations.push({ kind: 'negative_start', activityId: act.id, time: it.start, message: `Negative start for '${act.id}'.` });
    if (it.finish + EPS < it.start) violations.push({ kind: 'finish_before_start', activityId: act.id, time: it.finish, message: `Finish before start for '${act.id}'.` });
    const d = it.finish - it.start;
    if (Math.abs(d - Number(act.duration || 0)) > EPS) {
      violations.push({ kind: 'duration_mismatch', activityId: act.id, time: d, message: `Duration mismatch for '${act.id}'.` });
    }
  }

  for (const act of acts) {
    const succ = schedMap.get(act.id);
    if (!succ) continue;
    for (const p of act.predecessors || []) {
      const pred = schedMap.get(p.id);
      if (!pred) continue;
      const rel = String(p.type || 'FS').toUpperCase();
      const lag = Number(p.lag || 0);
      let ok = true;
      let actual = succ.start;
      if (rel === 'SS') { ok = succ.start + EPS >= pred.start + lag; actual = succ.start; }
      else if (rel === 'FF') { ok = succ.finish + EPS >= pred.finish + lag; actual = succ.finish; }
      else if (rel === 'SF') { ok = succ.finish + EPS >= pred.start + lag; actual = succ.finish; }
      else { ok = succ.start + EPS >= pred.finish + lag; actual = succ.start; }
      if (!ok) {
        violations.push({ kind: 'precedence_violation', activityId: act.id, predecessorId: p.id, time: actual, message: `${rel} ${p.id} -> ${act.id} violated.` });
      }
    }
  }

  const byRes = new Map();
  for (const act of acts) {
    const it = schedMap.get(act.id);
    if (!it || it.finish <= it.start + EPS) continue;
    for (const req of act.resources || []) {
      const u = Number(req.units || 0);
      if (u > 0) {
        if (!byRes.has(req.id)) byRes.set(req.id, []);
        byRes.get(req.id).push([it.start, it.finish, u]);
      }
    }
  }

  let makespan = 0;
  for (const it of schedule || []) if (Number.isFinite(it.finish) && it.finish > makespan) makespan = it.finish;

  let peakUtil = 0;
  let utilSum = 0;
  let utilCnt = 0;
  for (const r of resources) {
    const cap = capMap.get(r.id) || 0;
    const ivs = byRes.get(r.id) || [];
    if (!ivs.length) continue;
    const pts = [...new Set(ivs.map((x) => x[0]))].sort((a, b) => a - b);
    let rPeak = 0;
    let work = 0;
    for (const [s, f, u] of ivs) work += Math.max(0, f - s) * u;
    for (const pt of pts) {
      let used = 0;
      for (const [s, f, u] of ivs) if (s <= pt + EPS && f > pt + EPS) used += u;
      if (used > rPeak) rPeak = used;
      if (used > cap + EPS) {
        violations.push({ kind: 'resource_overload', resourceId: r.id, time: pt, message: `Resource '${r.id}' overloaded at t=${pt}: ${used} > ${cap}.` });
      }
    }
    if (cap > EPS) {
      peakUtil = Math.max(peakUtil, (rPeak / cap) * 100);
      if (makespan > EPS) { utilSum += (work / (cap * makespan)) * 100; utilCnt++; }
    }
  }

  const criticalCount = (schedule || []).filter((s) => makespan > 0 && Math.abs(s.finish - makespan) <= EPS).length;
  return {
    feasible: violations.length === 0,
    violations,
    kpis: {
      makespan: Math.round(makespan * 1000) / 1000,
      activityCount: acts.length,
      criticalCount,
      peakUtilizationPct: Math.round(peakUtil * 10) / 10,
      avgUtilizationPct: utilCnt ? Math.round((utilSum / utilCnt) * 10) / 10 : 0,
    },
  };
}

function runStdio(manifest, reqBytes, timeoutMs, maxBytes) {
  return new Promise((resolve, reject) => {
    const cmd = manifest.entrypoint && manifest.entrypoint.command;
    if (!cmd) return reject(Object.assign(new Error('Manifest missing stdio command.'), { status: 500 }));
    const baseDir = realpathSync(manifest._dir);
    let cwd = baseDir;
    if (manifest.entrypoint.cwd) {
      const cand = path.resolve(baseDir, manifest.entrypoint.cwd);
      if (!cand.startsWith(baseDir)) return reject(Object.assign(new Error('Manifest cwd escapes directory.'), { status: 400 }));
      cwd = cand;
    }
    const child = spawn(cmd, manifest.entrypoint.args || [], { cwd, stdio: ['pipe', 'pipe', 'pipe'] });
    const chunks = [];
    let outLen = 0;
    let errText = '';
    let settled = false;
    const finish = (err, val) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (err) reject(err);
      else resolve(val);
    };
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      finish(Object.assign(new Error(`Solver plugin timed out after ${timeoutMs} ms.`), { status: 504 }));
    }, timeoutMs);
    child.stdout.on('data', (d) => {
      outLen += d.length;
      if (outLen > maxBytes) {
        child.kill('SIGKILL');
        finish(Object.assign(new Error(`Solver output exceeded ${maxBytes} bytes.`), { status: 502 }));
        return;
      }
      chunks.push(d);
    });
    child.stderr.on('data', (d) => { if (errText.length < 8192) errText += d.toString('utf8'); });
    child.on('error', (e) => finish(Object.assign(new Error(`Failed to spawn solver: ${e.message}`), { status: 502 })));
    child.on('close', (code) => {
      if (code !== 0) return finish(Object.assign(new Error(`Solver exited ${code}: ${errText.trim()}`), { status: 502 }));
      try {
        finish(null, JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch (e) {
        finish(Object.assign(new Error(`Solver returned invalid JSON: ${e.message}`), { status: 502 }));
      }
    });
    child.stdin.end(reqBytes);
  });
}

async function runHttp(manifest, reqBytes, timeoutMs, maxBytes, env) {
  const rawUrl = manifest.entrypoint && manifest.entrypoint.url;
  if (!rawUrl) throw Object.assign(new Error('Manifest missing http url.'), { status: 400 });
  const u = await validateHttpUrl(rawUrl, env);
  return new Promise((resolve, reject) => {
    const req = http.request({
      hostname: u.hostname,
      port: u.port || 80,
      path: u.pathname + u.search,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': reqBytes.length,
        ...(manifest.entrypoint.headers || {}),
      },
      timeout: timeoutMs,
    }, (res) => {
      const chunks = [];
      let len = 0;
      res.on('data', (c) => {
        len += c.length;
        if (len > maxBytes) {
          req.destroy();
          reject(Object.assign(new Error(`HTTP solver response exceeded ${maxBytes} bytes.`), { status: 502 }));
          return;
        }
        chunks.push(c);
      });
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        if ((res.statusCode || 500) >= 400) {
          return reject(Object.assign(new Error(`HTTP solver returned ${res.statusCode}: ${text}`), { status: 502 }));
        }
        try { resolve(JSON.parse(text)); } catch (e) { reject(Object.assign(new Error(`Invalid JSON: ${e.message}`), { status: 502 })); }
      });
    });
    req.on('timeout', () => {
      req.destroy();
      reject(Object.assign(new Error(`HTTP solver timed out after ${timeoutMs} ms.`), { status: 504 }));
    });
    req.on('error', (e) => reject(Object.assign(new Error(`HTTP solver error: ${e.message}`), { status: 502 })));
    req.end(reqBytes);
  });
}

async function readJsonBody(req) {
  const chunks = [];
  let total = 0;
  for await (const c of req) {
    total += c.length;
    if (total > 8 * 1024 * 1024) throw Object.assign(new Error('Request too large.'), { status: 413 });
    chunks.push(c);
  }
  if (!chunks.length) return {};
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export async function handleSolverPluginRoute(req, res, pathname, sendJson, env = process.env) {
  if (req.headers['sec-fetch-site'] === 'cross-site') return sendJson(res, 403, { error: 'cross-site' });
  if (!authAllowed(req, env)) return sendJson(res, 401, { error: 'Sign in first.' });

  if (pathname === '/api/plugins/solver/list' && req.method === 'GET') {
    const enabled = serverPluginsEnabled(env);
    const plugins = discoverManifests(env).map((m) => publicManifest(m, enabled));
    return sendJson(res, 200, { protocol: PROTOCOL_VERSION, serverPluginsEnabled: enabled, plugins });
  }

  if (pathname === '/api/plugins/solver/run' && req.method === 'POST') {
    let body;
    try { body = await readJsonBody(req); } catch (e) { return sendJson(res, e.status || 400, { error: e.message }); }
    const bad = forbiddenOverride(body);
    if (bad) return sendJson(res, 400, { error: `Execution override field '${bad}' is forbidden.` });
    const reqObj = body.request || body;
    const project = reqObj.project || body.project;
    if (!project || !Array.isArray(project.activities)) return sendJson(res, 400, { error: 'Missing project payload.' });
    const requestId = String(reqObj.requestId || 'req-1');

    if (Array.isArray(body.verifyOnlySchedule)) {
      const t0 = performance.now();
      const v = verifySchedule(project, body.verifyOnlySchedule);
      return sendJson(res, 200, {
        protocol: PROTOCOL_VERSION,
        requestId,
        status: v.feasible ? 'ok' : 'infeasible',
        feasible: v.feasible,
        violations: v.violations,
        kpis: v.kpis,
        schedule: body.verifyOnlySchedule,
        solverDurationMs: 0,
        totalRoundTripMs: Math.round((performance.now() - t0) * 1000) / 1000,
      });
    }

    const pluginId = String(body.pluginId || '').trim();
    if (!ID_RE.test(pluginId)) return sendJson(res, 400, { error: 'Missing or invalid pluginId.' });
    const manifest = discoverManifests(env).find((m) => m.id === pluginId);
    if (!manifest) return sendJson(res, 404, { error: `Solver plugin '${pluginId}' is not registered.` });
    if (manifest.transport === 'browser') return sendJson(res, 400, { error: 'Browser plugins run client-side.' });
    if (!serverPluginsEnabled(env)) {
      return sendJson(res, 403, { error: 'External solver plugins are disabled on this server (set SOLVARIUM_ALLOW_SOLVER_PLUGINS=1 to enable).' });
    }

    const envMaxTimeout = Math.max(MIN_TIMEOUT_MS, Math.min(MAX_TIMEOUT_MS, Number(env.SOLVARIUM_SOLVER_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS));
    const timeoutMs = Math.max(MIN_TIMEOUT_MS, Math.min(envMaxTimeout, Number(reqObj.timeLimitMs || body.timeLimitMs || (manifest.limits && manifest.limits.defaultTimeoutMs) || envMaxTimeout)));
    const maxBytes = Math.min(Number(env.SOLVARIUM_SOLVER_MAX_BYTES) || DEFAULT_MAX_BYTES, Number((manifest.limits && manifest.limits.maxOutputBytes) || DEFAULT_MAX_BYTES));

    const wireBytes = Buffer.from(JSON.stringify({
      protocol: PROTOCOL_VERSION,
      requestId,
      seed: Number(reqObj.seed ?? body.seed ?? 42),
      timeLimitMs: timeoutMs,
      objective: reqObj.objective || body.objective || 'makespan',
      options: reqObj.options || body.options || {},
      project,
    }), 'utf8');

    const t0 = performance.now();
    let resp;
    try {
      resp = manifest.transport === 'stdio'
        ? await runStdio(manifest, wireBytes, timeoutMs, maxBytes)
        : await runHttp(manifest, wireBytes, timeoutMs, maxBytes, env);
    } catch (e) {
      return sendJson(res, e.status || 502, { error: e.message });
    }
    const totalRoundTripMs = Math.round((performance.now() - t0) * 1000) / 1000;
    const schedule = Array.isArray(resp.schedule) ? resp.schedule : [];
    const v = verifySchedule(project, schedule);
    return sendJson(res, 200, {
      protocol: PROTOCOL_VERSION,
      requestId,
      plugin: publicManifest(manifest, true),
      status: resp.status || 'error',
      feasible: v.feasible && resp.status === 'ok',
      violations: v.violations,
      kpis: v.kpis,
      solverDurationMs: Number(resp.solverDurationMs ?? totalRoundTripMs),
      totalRoundTripMs,
      schedule,
      metrics: resp.metrics || {},
      warnings: resp.warnings || [],
      error: resp.error ?? null,
    });
  }

  return sendJson(res, 405, { error: 'Method not allowed.' });
}
