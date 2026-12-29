#!/usr/bin/env node
/**
 * Parity Swarm #30: Rust `solvarium-p6-cpm`, `solvarium-server` & `solvarium-mcp`
 * 10k-25k Scale, Concurrency & Fault-Tolerance E2E Harness.
 *
 * Self-contained (zero npm dependencies). Runs strictly in isolated temp directories
 * on ephemeral ports (never touches port 33033, ~/.local/share/solvarium, or Solvarium.app).
 */

import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..', '..');
const ENGINE_DIR = path.join(REPO_ROOT, 'engine-rs');
const SERVER_BIN = path.join(ENGINE_DIR, 'target', 'release', 'solvarium-server');
const MCP_BIN = path.join(ENGINE_DIR, 'target', 'release', 'solvarium-mcp');

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close(() => resolve(port));
    });
  });
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function makeHttpClient(baseUrl) {
  const origin = baseUrl;
  return async function req(method, urlPath, { cookie = '', body = undefined, headers = {} } = {}) {
    const url = new URL(urlPath, baseUrl);
    const hdrs = {
      Origin: origin,
      ...headers,
    };
    if (cookie) hdrs.Cookie = cookie;
    let payload;
    if (body !== undefined) {
      payload = typeof body === 'string' ? body : JSON.stringify(body);
      if (!hdrs['Content-Type']) hdrs['Content-Type'] = 'application/json';
      hdrs['Content-Length'] = Buffer.byteLength(payload);
    }

    return new Promise((resolve, reject) => {
      const r = http.request(
        {
          hostname: url.hostname,
          port: url.port,
          path: url.pathname + url.search,
          method,
          headers: hdrs,
        },
        (res) => {
          const chunks = [];
          res.on('data', (c) => chunks.push(c));
          res.on('end', () => {
            const raw = Buffer.concat(chunks);
            const text = raw.toString('utf8');
            let json = null;
            try {
              json = JSON.parse(text);
            } catch {
              // non-JSON response (e.g. ZIP or HTML)
            }
            const setCookies = res.headers['set-cookie'] || [];
            const cookieStr = setCookies.map((c) => c.split(';')[0]).join('; ');
            resolve({
              status: res.statusCode || 0,
              headers: res.headers,
              raw,
              text,
              json,
              cookie: cookieStr,
            });
          });
        },
      );
      r.on('error', reject);
      if (payload !== undefined) r.write(payload);
      r.end();
    });
  };
}

function openSseStream(baseUrl, urlPath, cookie) {
  const url = new URL(urlPath, baseUrl);
  const events = [];
  let reqHandle = null;
  let resHandle = null;
  let status = 0;
  let buf = '';

  const ready = new Promise((resolve, reject) => {
    reqHandle = http.request(
      {
        hostname: url.hostname,
        port: url.port,
        path: url.pathname + url.search,
        method: 'GET',
        headers: {
          Cookie: cookie,
          Accept: 'text/event-stream',
        },
      },
      (res) => {
        resHandle = res;
        status = res.statusCode || 0;
        if (status !== 200) {
          resolve({ status });
          return;
        }
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          buf += chunk;
          let idx;
          while ((idx = buf.indexOf('\n\n')) !== -1) {
            const frame = buf.slice(0, idx);
            buf = buf.slice(idx + 2);
            if (frame.includes('event:')) {
              events.push(frame);
            }
          }
          if (events.some((e) => e.includes('event: hello'))) {
            resolve({ status });
          }
        });
      },
    );
    reqHandle.on('error', (err) => {
      // ignore ECONNRESET after intentional destroy/shutdown
      if (status === 0) reject(err);
    });
    reqHandle.end();
  });

  return {
    ready,
    events,
    getStatus: () => status,
    close: () => {
      try {
        resHandle?.destroy();
        reqHandle?.destroy();
      } catch {
        // ignore
      }
    },
  };
}

function buildSchedulePayload(nActivities) {
  const activities = [];
  for (let i = 0; i < nActivities; i++) {
    const id = `A${String(i + 1).padStart(5, '0')}`;
    const preds = [];
    if (i > 0) {
      preds.push({
        id: `A${String(i).padStart(5, '0')}`,
        type: i % 10 === 0 ? 'SS' : 'FS',
        lag: i % 7 === 0 ? 1 : 0,
      });
    }
    if (i > 5 && i % 4 === 0) {
      preds.push({
        id: `A${String(i - 4).padStart(5, '0')}`,
        type: 'FS',
        lag: 0,
      });
    }
    activities.push({
      id,
      name: `Task ${i + 1}`,
      wbs: `WBS.${Math.floor(i / 50) + 1}`,
      dur: (i % 10) + 1,
      remain: (i % 10) + 1,
      status: 'Not Started',
      pctComplete: 0,
      cal: 'wd5',
      preds,
    });
  }
  return {
    horizon: 20000,
    default_cal: 'wd5',
    data_date: 0,
    start_date: '2026-01-05',
    day_cost: 500,
    penalty_per_day: 1200,
    calendars: [
      {
        id: 'wd5',
        name: 'Standard 5-Day',
        week: [1, 1, 1, 1, 1, 0, 0],
        day0: 1,
        horizon: 20000,
        hours_per_day: 8,
        exceptions: [],
        work_exceptions: [],
      },
    ],
    resources: [{ id: 'R1', name: 'Crew 1', cap: 4, rate: 120 }],
    activities,
  };
}

function buildXerPayload(nActivities) {
  const lines = [
    'ERMHDR\t20.12\t2026-01-05\tProject\tadmin\tAdmin\tdbxDatabaseNoName\tProject Management\tUSD',
    '%T\tPROJECT',
    '%F\tproj_id\tproj_short_name\tplan_start_date\tlast_recalc_date',
    '%R\t1\tSCALE5K\t2026-01-05 08:00\t2026-01-05 08:00',
    '%T\tTASK',
    '%F\ttask_id\tproj_id\ttask_code\ttask_name\ttarget_drtn_hr_cnt\tremain_drtn_hr_cnt',
  ];
  for (let i = 1; i <= nActivities; i++) {
    const hrs = ((i % 10) + 1) * 8;
    lines.push(`%R\t${i}\t1\tA${String(i).padStart(5, '0')}\tActivity ${i}\t${hrs}\t${hrs}`);
  }
  lines.push('%T\tTASKPRED');
  lines.push('%F\ttask_pred_id\ttask_id\tpred_task_id\tproj_id\tpred_proj_id\tpred_type\tlag_hr_cnt');
  for (let i = 2; i <= nActivities; i++) {
    lines.push(`%R\t${i}\t${i}\t${i - 1}\t1\t1\tPR_FS\t0`);
  }
  lines.push('%E');
  return lines.join('\n');
}

// ============================================================================
// PART 1: solvarium-p6-cpm 10k & 25k Scale Stress
// ============================================================================
async function runP6CpmStress() {
  console.log('\n=== Part 1: solvarium-p6-cpm 10k & 25k Scale Stress ===');
  const res = spawnSync(
    'cargo',
    ['test', '--release', '-p', 'solvarium-p6-cpm', '--test', 'scale_stress', '--', '--nocapture'],
    { cwd: ENGINE_DIR, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 },
  );
  if (res.status !== 0) {
    console.error(res.stdout);
    console.error(res.stderr);
    throw new Error(`solvarium-p6-cpm scale_stress failed with code ${res.status}`);
  }
  const combined = `${res.stdout}\n${res.stderr}`;
  const metrics = {};
  for (const line of combined.split('\n')) {
    if (line.includes('[stress_p6_cpm]') || line.includes('[stress_deep_chain]') || line.includes('[stress_scale_arena]')) {
      console.log(' ', line.trim());
    }
    const mP6 = line.match(/\[stress_p6_cpm\] n=(\d+) links=(\d+) retained=([\d.]+)ms override=([\d.]+)ms/);
    if (mP6) {
      metrics[`p6_${mP6[1]}`] = {
        links: Number(mP6[2]),
        retainedMs: Number(mP6[3]),
        overrideMs: Number(mP6[4]),
      };
    }
    const mChain = line.match(/\[stress_deep_chain\] n=(\d+) elapsed=([\d.]+)ms/);
    if (mChain) metrics[`deep_chain_${mChain[1]}`] = { elapsedMs: Number(mChain[2]) };
    const mArena = line.match(/\[stress_scale_arena\] n=(\d+) links=(\d+) elapsed=([\d.]+)ms/);
    if (mArena) metrics[`arena_${mArena[1]}`] = { links: Number(mArena[2]), elapsedMs: Number(mArena[3]) };
  }
  assert.ok(metrics.p6_10000, 'missing 10k p6_cpm timing');
  assert.ok(metrics.p6_25000, 'missing 25k p6_cpm timing');
  assert.ok(metrics.p6_10000.retainedMs < 1000, `10k p6_cpm too slow: ${metrics.p6_10000.retainedMs}ms`);
  assert.ok(metrics.p6_25000.retainedMs < 2500, `25k p6_cpm too slow: ${metrics.p6_25000.retainedMs}ms`);
  assert.ok(metrics.arena_10000.elapsedMs < 100, `10k arena too slow: ${metrics.arena_10000.elapsedMs}ms`);
  assert.ok(metrics.arena_25000.elapsedMs < 250, `25k arena too slow: ${metrics.arena_25000.elapsedMs}ms`);
  return metrics;
}

// ============================================================================
// PART 2: Compiled solvarium-server Concurrency & Persistence Stress
// ============================================================================
async function runServerConcurrencyStress() {
  console.log('\n=== Part 2: Compiled solvarium-server Concurrency & Persistence Stress ===');
  assert.ok(fs.existsSync(SERVER_BIN), `missing compiled binary ${SERVER_BIN}`);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'solv-scale-server-'));
  const dbPath = path.join(tmpDir, 'scale-concurrency.db');
  const port = await getFreePort();
  assert.notEqual(port, 33033, 'must never touch port 33033');
  const baseUrl = `http://127.0.0.1:${port}`;
  const req = makeHttpClient(baseUrl);

  let serverStderr = '';
  let serverStdout = '';
  const server = spawn(SERVER_BIN, [dbPath], {
    cwd: REPO_ROOT,
    env: {
      ...process.env,
      PORT: String(port),
      HOST: '127.0.0.1',
      APP_URL: baseUrl,
      NODE_ENV: 'test',
      SOLVARIUM_ROOT: REPO_ROOT,
      SCHEDMATE_ADMIN_EMAILS: 'admin@scale.test',
      SCHEDMATE_PRIVILEGED_EMAILS: 'admin@scale.test,editor@scale.test,viewer@scale.test,stranger@other.test',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stdout.on('data', (d) => (serverStdout += d.toString()));
  server.stderr.on('data', (d) => (serverStderr += d.toString()));

  const sseHandles = [];
  let unexpected500s = 0;
  let sqliteBusyErrors = 0;
  let authLeaks = 0;
  let totalRequests = 0;

  const track = (r, label) => {
    totalRequests++;
    if (r.status >= 500) {
      unexpected500s++;
      console.error(`  [500] ${label}: status=${r.status} body=${r.text.slice(0, 300)}`);
    }
    if (r.text && /SQLITE_BUSY|database is locked/i.test(r.text)) {
      sqliteBusyErrors++;
      console.error(`  [SQLITE_BUSY] ${label}: ${r.text.slice(0, 300)}`);
    }
    return r;
  };

  try {
    // Wait for /health
    let healthy = false;
    for (let i = 0; i < 60; i++) {
      try {
        const h = await req('GET', '/health');
        if (h.status === 200 && h.json?.ok) {
          healthy = true;
          break;
        }
      } catch {
        // retry
      }
      await sleep(100);
    }
    assert.ok(healthy, `solvarium-server did not become healthy. stderr=${serverStderr}`);

    // 1. Multi-user signup & org + RBAC setup (admin, editor, viewer, stranger)
    const signup = async (email, name) => {
      const r = track(
        await req('POST', '/api/auth/signup', {
          body: { email, name, orgName: `${name} Org`, password: 'ScaleTestPassword!2026' },
        }),
        `signup ${email}`,
      );
      assert.equal(r.status, 200, `signup failed for ${email}: ${r.status} ${r.text}`);
      assert.ok(r.cookie, `missing session cookie for ${email}`);
      return { email, cookie: r.cookie, user: r.json.user, orgs: r.json.orgs };
    };

    const admin = await signup('admin@scale.test', 'Admin User');
    const editor = await signup('editor@scale.test', 'Editor User');
    const viewer = await signup('viewer@scale.test', 'Viewer User');
    const stranger = await signup('stranger@other.test', 'Stranger User');

    const orgRes = track(
      await req('POST', '/api/orgs', { cookie: admin.cookie, body: { name: 'Scale Org' } }),
      'create org',
    );
    assert.equal(orgRes.status, 200, `org create failed: ${orgRes.text}`);
    const orgId = orgRes.json.id;

    // Invite editor & viewer and accept
    for (const [u, role] of [
      [editor, 'editor'],
      [viewer, 'viewer'],
    ]) {
      const inv = track(
        await req('POST', `/api/orgs/${orgId}/invites`, {
          cookie: admin.cookie,
          body: { email: u.email, role },
        }),
        `invite ${u.email}`,
      );
      assert.equal(inv.status, 200, `invite ${u.email} failed: ${inv.text}`);
      const acc = track(
        await req('POST', '/api/invites/accept', {
          cookie: u.cookie,
          body: { token: inv.json.token },
        }),
        `accept ${u.email}`,
      );
      assert.equal(acc.status, 200, `accept ${u.email} failed: ${acc.text}`);
    }

    // 2. Concurrent multi-user project CRUD + RBAC enforcement
    const tCrud = performance.now();
    const crudTasks = [];
    for (let i = 0; i < 20; i++) {
      const pid = `proj-conc-${i}`;
      const actor = i % 2 === 0 ? admin : editor;
      crudTasks.push(
        (async () => {
          const putRes = track(
            await req('PUT', `/api/orgs/${orgId}/records/project/${pid}`, {
              cookie: actor.cookie,
              body: { data: { id: pid, name: `Concurrent Project ${i}`, seq: i } },
            }),
            `PUT project ${pid}`,
          );
          assert.equal(putRes.status, 200, `PUT ${pid} failed: ${putRes.text}`);

          const getRes = track(
            await req('GET', `/api/orgs/${orgId}/records/project/${pid}`, { cookie: viewer.cookie }),
            `GET project ${pid} as viewer`,
          );
          assert.equal(getRes.status, 200, `viewer GET ${pid} failed: ${getRes.text}`);

          // Viewer must be blocked from writing/deleting
          const vPut = track(
            await req('PUT', `/api/orgs/${orgId}/records/project/${pid}`, {
              cookie: viewer.cookie,
              body: { data: { id: pid, name: 'Hijacked' } },
            }),
            `viewer PUT ${pid}`,
          );
          if (vPut.status !== 403) authLeaks++;

          // Stranger from another org must get 404/403
          const sGet = track(
            await req('GET', `/api/orgs/${orgId}/records/project/${pid}`, { cookie: stranger.cookie }),
            `stranger GET ${pid}`,
          );
          if (sGet.status !== 404 && sGet.status !== 403) authLeaks++;
        })(),
      );
    }
    await Promise.all(crudTasks);

    // Parallel deletes on half of them
    await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        req('DELETE', `/api/orgs/${orgId}/records/project/proj-conc-${i}`, { cookie: admin.cookie }).then((r) => {
          track(r, `DELETE proj-conc-${i}`);
          assert.equal(r.status, 200, `DELETE failed: ${r.text}`);
        }),
      ),
    );
    const crudMs = performance.now() - tCrud;

    // 3. SSE live collab streams under concurrent comments
    const tSse = performance.now();
    const sseProject = 'proj-conc-10';
    for (const u of [admin, editor, viewer]) {
      const s = openSseStream(baseUrl, `/api/orgs/${orgId}/stream?project=${sseProject}`, u.cookie);
      sseHandles.push(s);
    }
    await Promise.all(sseHandles.map((s) => s.ready));
    for (const s of sseHandles) {
      assert.equal(s.getStatus(), 200, 'SSE stream did not return 200');
    }

    // Stranger SSE must be rejected (404/403)
    const strangerSse = openSseStream(baseUrl, `/api/orgs/${orgId}/stream?project=${sseProject}`, stranger.cookie);
    await strangerSse.ready;
    if (strangerSse.getStatus() === 200) authLeaks++;
    strangerSse.close();

    // Post 12 comments in parallel and verify live SSE delivery
    await Promise.all(
      Array.from({ length: 12 }, (_, i) =>
        req('POST', `/api/orgs/${orgId}/comments`, {
          cookie: i % 2 === 0 ? admin.cookie : editor.cookie,
          body: { project: sseProject, target: 'schedule', body: `Concurrent comment #${i}` },
        }).then((r) => {
          track(r, `comment ${i}`);
          assert.equal(r.status, 200, `comment ${i} failed: ${r.text}`);
        }),
      ),
    );
    await sleep(250);
    const sseEventCounts = sseHandles.map((s) => s.events.filter((e) => e.includes('event: comment')).length);
    for (const c of sseEventCounts) {
      assert.ok(c >= 12, `expected >= 12 live SSE comment events, got ${c}`);
    }
    const sseMs = performance.now() - tSse;

    // 4. Guest review links under concurrency + RBAC
    const tReview = performance.now();
    const reviewTokens = [];
    await Promise.all(
      Array.from({ length: 8 }, (_, i) =>
        req('POST', `/api/orgs/${orgId}/review-links`, {
          cookie: i % 2 === 0 ? admin.cookie : editor.cookie,
          body: {
            title: `Guest Review Deck ${i}`,
            domain: '',
            pages: [{ title: `Slide ${i}`, summary: 'Concurrent guest check' }],
          },
        }).then((r) => {
          track(r, `create review link ${i}`);
          assert.equal(r.status, 200, `review link create failed: ${r.text}`);
          reviewTokens[i] = r.json.id;
        }),
      ),
    );
    // Viewer cannot create review links
    const viewerLink = track(
      await req('POST', `/api/orgs/${orgId}/review-links`, {
        cookie: viewer.cookie,
        body: { title: 'Forbidden', domain: '', pages: [{ title: 'No' }] },
      }),
      'viewer review-link create',
    );
    if (viewerLink.status !== 403) authLeaks++;

    // Parallel unauthenticated guest reads
    await Promise.all(
      reviewTokens.map((tok, i) =>
        req('GET', `/api/review-links/${tok}`).then((r) => {
          track(r, `guest read review link ${i}`);
          assert.equal(r.status, 200, `guest read failed: ${r.text}`);
          assert.equal(r.json.title, `Guest Review Deck ${i}`);
        }),
      ),
    );
    // Revoke first link and verify 404
    const rev = track(
      await req('DELETE', `/api/orgs/${orgId}/review-links/${reviewTokens[0]}`, { cookie: admin.cookie }),
      'revoke review link',
    );
    assert.equal(rev.status, 200);
    const revRead = track(await req('GET', `/api/review-links/${reviewTokens[0]}`), 'read revoked review link');
    assert.equal(revRead.status, 404);
    const reviewMs = performance.now() - tReview;

    // 5. 5,000-activity .slv / .xer persistence + parallel reads + ZIP export
    const t5k = performance.now();
    const sched5k = buildSchedulePayload(5000);
    const xer5k = buildXerPayload(5000);
    const putSlv = track(
      await req('PUT', `/api/orgs/${orgId}/records/version/ver-slv-5k`, {
        cookie: editor.cookie,
        body: { project: sseProject, data: { format: 'slv', schedule: sched5k } },
      }),
      'PUT 5k slv version',
    );
    assert.equal(putSlv.status, 200, `PUT 5k slv failed: ${putSlv.status} ${putSlv.text}`);

    const putXer = track(
      await req('PUT', `/api/orgs/${orgId}/records/version/ver-xer-5k`, {
        cookie: admin.cookie,
        body: { project: sseProject, data: { format: 'xer', raw: xer5k, activityCount: 5000 } },
      }),
      'PUT 5k xer version',
    );
    assert.equal(putXer.status, 200, `PUT 5k xer failed: ${putXer.status} ${putXer.text}`);

    // Parallel reads of 5k versions + concurrent org ZIP exports + concurrent viewer/stranger checks
    await Promise.all([
      ...Array.from({ length: 6 }, (_, i) =>
        req('GET', `/api/orgs/${orgId}/records/version/ver-slv-5k`, {
          cookie: i % 2 === 0 ? admin.cookie : viewer.cookie,
        }).then((r) => {
          track(r, `GET 5k slv #${i}`);
          assert.equal(r.status, 200);
          assert.equal(r.json.data.schedule.activities.length, 5000);
        }),
      ),
      ...Array.from({ length: 4 }, (_, i) =>
        req('GET', `/api/orgs/${orgId}/export`, { cookie: admin.cookie }).then((r) => {
          track(r, `GET export #${i}`);
          assert.equal(r.status, 200, `export failed: ${r.status}`);
          assert.equal(r.raw[0], 0x50, 'export must be a valid ZIP (PK header)');
          assert.equal(r.raw[1], 0x4b, 'export must be a valid ZIP (PK header)');
        }),
      ),
      req('GET', `/api/orgs/${orgId}/export`, { cookie: stranger.cookie }).then((r) => {
        track(r, 'stranger export');
        if (r.status !== 404 && r.status !== 403) authLeaks++;
      }),
    ]);
    const fiveKMs = performance.now() - t5k;

    // 6. Clean SIGTERM shutdown while SSE streams are still open!
    const tStop = performance.now();
    const exitPromise = new Promise((resolve) => {
      server.once('exit', (code, signal) => resolve({ code, signal }));
    });
    server.kill('SIGTERM');
    const exitRes = await Promise.race([
      exitPromise,
      sleep(4000).then(() => ({ timeout: true })),
    ]);
    const stopMs = performance.now() - tStop;
    for (const s of sseHandles) s.close();

    assert.ok(!exitRes.timeout, 'solvarium-server hung on SIGTERM with open SSE streams');
    assert.equal(exitRes.code, 0, `expected clean exit code 0 on SIGTERM, got code=${exitRes.code} signal=${exitRes.signal}`);

    // Verify 0 orphan process
    let orphanAlive = false;
    try {
      process.kill(server.pid, 0);
      orphanAlive = true;
    } catch (e) {
      assert.equal(e.code, 'ESRCH');
    }
    assert.equal(orphanAlive, false, 'orphan solvarium-server process still alive');

    if (/SQLITE_BUSY|database is locked/i.test(serverStderr)) {
      sqliteBusyErrors++;
    }

    assert.equal(unexpected500s, 0, `expected 0 HTTP 500s, got ${unexpected500s}`);
    assert.equal(sqliteBusyErrors, 0, `expected 0 SQLITE_BUSY errors, got ${sqliteBusyErrors}`);
    assert.equal(authLeaks, 0, `expected 0 auth leaks, got ${authLeaks}`);

    const summary = {
      totalRequests,
      unexpected500s,
      sqliteBusyErrors,
      authLeaks,
      crudMs: Number(crudMs.toFixed(1)),
      sseMs: Number(sseMs.toFixed(1)),
      sseEventsDelivered: sseEventCounts,
      reviewMs: Number(reviewMs.toFixed(1)),
      fiveKPersistExportMs: Number(fiveKMs.toFixed(1)),
      sigtermShutdownMs: Number(stopMs.toFixed(1)),
      cleanExitCode: exitRes.code,
    };
    console.log('  Server concurrency summary:', JSON.stringify(summary));
    return summary;
  } finally {
    for (const s of sseHandles) s.close();
    try {
      if (server.exitCode === null) server.kill('SIGKILL');
    } catch {
      // ignore
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

// ============================================================================
// PART 3: Compiled solvarium-mcp Stress & Fault-Tolerance
// ============================================================================
async function runMcpStress() {
  console.log('\n=== Part 3: Compiled solvarium-mcp 1k-Activity Stress & Resilience ===');
  assert.ok(fs.existsSync(MCP_BIN), `missing compiled binary ${MCP_BIN}`);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'solv-scale-mcp-'));
  const schedPath = path.join(tmpDir, 'schedule-1k.json');
  const auditPath = path.join(tmpDir, 'audit.jsonl');
  const sched1k = buildSchedulePayload(1000);
  const initialRaw = JSON.stringify(sched1k);
  fs.writeFileSync(schedPath, initialRaw, 'utf8');

  try {
    const child = spawn(
      MCP_BIN,
      ['--mode', 'read-only', '--schedule', schedPath, '--audit-log', auditPath],
      { cwd: REPO_ROOT, stdio: ['pipe', 'pipe', 'pipe'] },
    );

    let stderr = '';
    child.stderr.on('data', (d) => (stderr += d.toString()));

    const lines = [];
    let partial = '';
    const waiters = [];
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      partial += chunk;
      let idx;
      while ((idx = partial.indexOf('\n')) !== -1) {
        const line = partial.slice(0, idx).trim();
        partial = partial.slice(idx + 1);
        if (!line) continue;
        if (waiters.length > 0) {
          waiters.shift()(line);
        } else {
          lines.push(line);
        }
      }
    });

    const nextLine = () =>
      lines.length > 0
        ? Promise.resolve(lines.shift())
        : new Promise((resolve, reject) => {
            const timer = setTimeout(() => reject(new Error(`MCP response timeout. stderr=${stderr}`)), 15000);
            waiters.push((l) => {
              clearTimeout(timer);
              resolve(l);
            });
          });

    const sendLine = (objOrStr) => {
      const s = typeof objOrStr === 'string' ? objOrStr : JSON.stringify(objOrStr);
      child.stdin.write(`${s}\n`);
    };

    // 1. Rapid pipelined burst of 60 JSON-RPC calls on 1,000-activity schedule
    const tPipe = performance.now();
    const pipelineReqs = [
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} },
      { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} },
      { jsonrpc: '2.0', id: 3, method: 'resources/read', params: { uri: 'solvarium://schedule/summary' } },
      { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'get_critical_path', arguments: {} } },
      { jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'get_schedule_health', arguments: {} } },
      { jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'run_f9_schedule', arguments: { persist: false } } },
    ];
    for (let i = 0; i < 54; i++) {
      const id = 7 + i;
      if (i % 3 === 0) {
        pipelineReqs.push({
          jsonrpc: '2.0',
          id,
          method: 'tools/call',
          params: { name: 'get_activity', arguments: { activity_id: `A${String((i * 17) % 1000 + 1).padStart(5, '0')}` } },
        });
      } else if (i % 3 === 1) {
        pipelineReqs.push({
          jsonrpc: '2.0',
          id,
          method: 'tools/call',
          params: { name: 'list_activities', arguments: { critical_only: true, limit: 25 } },
        });
      } else {
        pipelineReqs.push({ jsonrpc: '2.0', id, method: 'ping', params: {} });
      }
    }

    for (const r of pipelineReqs) sendLine(r);
    const pipelineResps = [];
    for (let i = 0; i < pipelineReqs.length; i++) {
      pipelineResps.push(JSON.parse(await nextLine()));
    }
    const pipeMs = performance.now() - tPipe;
    assert.equal(pipelineResps.length, 60);
    for (const r of pipelineResps) {
      assert.equal(r.error, undefined, `unexpected error in pipelined call ${r.id}: ${JSON.stringify(r.error)}`);
    }
    const summaryText = pipelineResps[2].result.contents[0].text;
    assert.equal(JSON.parse(summaryText).activityCount, 1000);

    // 2. Read-only safety switch enforcement (propose & apply MUST be blocked with -32001)
    sendLine({
      jsonrpc: '2.0',
      id: 201,
      method: 'tools/call',
      params: {
        name: 'propose_schedule_edit',
        arguments: { operations: [{ op: 'update_activity', id: 'A00001', dur: 99 }] },
      },
    });
    const rPropose = JSON.parse(await nextLine());
    assert.equal(rPropose.error?.code, -32001, `expected -32001 on propose, got ${JSON.stringify(rPropose)}`);

    sendLine({
      jsonrpc: '2.0',
      id: 202,
      method: 'tools/call',
      params: {
        name: 'apply_schedule_edit',
        arguments: { operations: [{ op: 'update_activity', id: 'A00001', dur: 99 }] },
      },
    });
    const rApply = JSON.parse(await nextLine());
    assert.equal(rApply.error?.code, -32001, `expected -32001 on apply, got ${JSON.stringify(rApply)}`);
    assert.equal(fs.readFileSync(schedPath, 'utf8'), initialRaw, 'read-only mode must never modify schedule file');

    // 3. Malformed, unknown-method, and oversized payload resilience (0 crashes/panics)
    // 3a. Invalid JSON syntax -> -32700
    sendLine('{not valid json!!!');
    const rBadJson = JSON.parse(await nextLine());
    assert.equal(rBadJson.error?.code, -32700);

    // 3b. Valid JSON non-object -> -32600
    sendLine('[1, 2, 3]');
    const rNonObj = JSON.parse(await nextLine());
    assert.equal(rNonObj.error?.code, -32600);

    // 3c. Unknown method -> -32601
    sendLine({ jsonrpc: '2.0', id: 301, method: 'unknown/method', params: {} });
    const rUnknownMethod = JSON.parse(await nextLine());
    assert.equal(rUnknownMethod.error?.code, -32601);

    // 3d. Unknown tool -> -32602
    sendLine({ jsonrpc: '2.0', id: 302, method: 'tools/call', params: { name: 'no_such_tool', arguments: {} } });
    const rUnknownTool = JSON.parse(await nextLine());
    assert.equal(rUnknownTool.error?.code, -32602);

    // 3e. Oversized line-delimited payload (> 8 MiB) -> -32600 without crashing
    const hugePad = 'x'.repeat(8 * 1024 * 1024 + 1024);
    sendLine(`{"jsonrpc":"2.0","id":303,"method":"ping","params":{"pad":"${hugePad}"}}`);
    const rOversizedLine = JSON.parse(await nextLine());
    assert.equal(rOversizedLine.error?.code, -32600, `expected -32600 for oversized line, got ${JSON.stringify(rOversizedLine)}`);

    // 3f. Oversized Content-Length header -> -32600 without OOM/crash, followed immediately by normal ping
    child.stdin.write('Content-Length: 999999999\r\n\r\n');
    sendLine({ jsonrpc: '2.0', id: 999, method: 'ping', params: {} });
    const clHdr = await nextLine();
    assert.ok(clHdr.startsWith('Content-Length:'), `expected Content-Length response header, got ${clHdr}`);
    // Content-Length body has no trailing newline, so the next ping response line arrives immediately after it
    const combinedLine = await nextLine();
    const clLen = Number(clHdr.split(':')[1].trim());
    const clBody = JSON.parse(combinedLine.slice(0, clLen));
    assert.equal(clBody.error?.code, -32600);
    const rAlive = JSON.parse(combinedLine.slice(clLen));
    assert.equal(rAlive.id, 999);
    assert.deepEqual(rAlive.result, {});

    child.stdin.end();
    const exitCode = await new Promise((resolve) => child.once('exit', (code) => resolve(code)));
    assert.equal(exitCode, 0, `solvarium-mcp exited with code ${exitCode}. stderr=${stderr}`);

    const summary = {
      activityCount: 1000,
      pipelinedCalls: pipelineReqs.length,
      pipelinedTotalMs: Number(pipeMs.toFixed(1)),
      readOnlyBlocked: 2,
      resilienceChecksPassed: 7,
      crashes: 0,
      exitCode,
    };
    console.log('  MCP stress summary:', JSON.stringify(summary));
    return summary;
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

async function main() {
  const t0 = performance.now();
  const p6 = await runP6CpmStress();
  const srv = await runServerConcurrencyStress();
  const mcp = await runMcpStress();
  const totalSec = ((performance.now() - t0) / 1000).toFixed(2);
  console.log(`\nPASS: Parity Swarm #30 Scale, Concurrency & Fault-Tolerance Suite (${totalSec}s)`);
  console.log(JSON.stringify({ p6, srv, mcp }, null, 2));
}

main().catch((err) => {
  console.error('\nFAIL:', err);
  process.exit(1);
});
