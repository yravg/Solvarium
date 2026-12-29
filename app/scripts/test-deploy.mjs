// Deploy kit (deploy/, .github/workflows/deploy.yml, .dockerignore). Three layers:
//   1. static: every file is there, the shell scripts parse (bash -n; shellcheck when installed), no secret is committed,
//      the compose file / Caddyfiles / Dockerfile / workflow say what docs/ops/DEPLOY.md promises (basic auth in front of
//      everything, health checks, data volumes, no published app port, non-root, library off by default, workflow skips
//      without secrets, a red gate never deploys);
//   2. the production server (deploy/serve.mjs) in this process: static files, cache headers, compression, SPA fallback,
//      path traversal, the model-setup API with keys kept in the data folder, the library API off until a folder is given;
//   3. when a Docker daemon works here (and DEPLOY_TEST_DOCKER is not 0): builds the image exactly as deploy.sh does, runs
//      the container and checks `/`, `/api/model-setup`, the commit stamp in the served JS and in /healthz, the keys
//      volume surviving a restart, no *.local.json / .git / client data in the image, a non-root user, and that both
//      Caddyfiles validate. No daemon = that layer SKIPS and says so.
// Env: DEPLOY_TEST_DOCKER=0 skips layer 3, =1 fails when it cannot run (.github/workflows/image.yml); BUILD_CA_FILE / BUILD_NETWORK are handed to docker build (TLS-inspecting proxy).
// Usage: npm run test:deploy
import assert from 'node:assert/strict';
import { readFileSync, existsSync, mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPO = path.resolve(APP, '..');
const D = (f) => path.join(REPO, 'deploy', f);
const read = (p) => readFileSync(p, 'utf8');
let n = 0, skipped = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const has = (text, re, m) => ok(re.test(text), m);
const lacks = (text, re, m) => ok(!re.test(text), m);
const note = (m) => console.log('  - ' + m);
const run = (cmd, args, o = {}) => spawnSync(cmd, args, { encoding: 'utf8', timeout: 60_000, ...o });

// ---------------------------------------------------------------- 1. static
console.log('static');
const FILES = ['Dockerfile', 'docker-compose.yml', 'docker-compose.tls.yml', 'docker-compose.library.yml', 'docker-compose.postgres.yml', 'docker-compose.accounts.yml', 'caddy/Caddyfile.on', 'caddy/Caddyfile.off', 'caddy/Caddyfile.accounts',
  'serve.mjs', 'deploy.sh', 'bootstrap.sh', 'set-auth.sh', 'ssh-gate.sh', 'local.sh', 'autodeploy.sh', 'schedmate-autodeploy.service', 'schedmate-autodeploy.timer', '.env.example', 'local.env'];
for (const f of FILES) ok(existsSync(D(f)), 'deploy/' + f + ' exists');
for (const f of ['.dockerignore', '.github/workflows/deploy.yml', 'start-preview.bat', 'docs/ops/DEPLOY.md']) ok(existsSync(path.join(REPO, f)), f + ' exists');

const scripts = FILES.filter(f => f.endsWith('.sh'));
for (const f of scripts) {
  const r = run('bash', ['-n', D(f)]);
  ok(r.status === 0, 'bash -n deploy/' + f + ': ' + (r.stderr || '').trim());
  has(read(D(f)), /^#!\/usr\/bin\/env bash\n/, f + ' has a bash shebang');
  if (f !== 'bootstrap.sh') has(read(D(f)), /set -euo pipefail/, f + ' runs with set -euo pipefail');
}
{
  const sc = run('shellcheck', ['--version']);
  if (sc.status === 0) {
    const r = run('shellcheck', ['-x', '-S', 'warning', ...scripts.map(D)]);
    ok(r.status === 0, 'shellcheck: ' + (r.stdout || '').slice(0, 400));
  } else { note('shellcheck is not installed here: only bash -n ran'); skipped++; }
}

// no secrets in anything committed for the deploy
const deployText = [...FILES.map(D), path.join(REPO, '.dockerignore'), path.join(REPO, '.github/workflows/deploy.yml'), path.join(REPO, 'start-preview.bat')]
  .map(f => [f, read(f)]);
const SECRET_RES = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'private key block'],
  [/\bsk-ant-[A-Za-z0-9_-]{8,}/, 'Anthropic key'],
  [/\bsk-[A-Za-z0-9]{20,}/, 'API key'],
  [/\bgh[pousr]_[A-Za-z0-9]{20,}/, 'GitHub token'],
  [/\bAKIA[0-9A-Z]{16}\b/, 'AWS key'],
  [/\$2[aby]\$\d\d\$[./A-Za-z0-9]{40,}/, 'bcrypt hash'],
  [/ssh-(ed25519|rsa) AAAA[A-Za-z0-9+/=]{20,}/, 'ssh public key line'],
  [/\b(?:\d{1,3}\.){3}\d{1,3}\b(?<!127\.0\.0\.1)(?<!0\.0\.0\.0)/, 'IP address'],
];
for (const [f, t] of deployText) for (const [re, what] of SECRET_RES) {
  const m = re.exec(t);
  ok(!m, path.relative(REPO, f) + ' contains a ' + what + (m ? ': ' + m[0].slice(0, 12) + '...' : ''));
}
{
  const env = read(D('.env.example'));
  for (const k of ['INSTANCE', 'REPO_URL', 'DOMAIN', 'HTTP_PORT', 'HTTPS_PORT', 'HTTP_BIND', 'AUTH_MODE', 'BASIC_AUTH_USER', 'BASIC_AUTH_HASH', 'LIBRARY_DIR', 'CADDY_IMAGE']) has(env, new RegExp('^' + k + '=', 'm'), '.env.example documents ' + k);
  has(env, /^BASIC_AUTH_USER=\s*$/m, '.env.example ships no user name');
  has(env, /^BASIC_AUTH_HASH=''\s*$/m, '.env.example ships no password hash (single quoted, empty)');
  has(env, /^AUTH_MODE=on\s*$/m, 'auth is on by default');
  has(env, /^LIBRARY_DIR=\s*$/m, 'the folder library is off by default');
  has(read(path.join(REPO, '.gitignore')), /^\/deploy\/\.env$/m, '.gitignore keeps a stray deploy/.env out');
  has(read(D('local.env')), /^AUTH_MODE=off$/m, 'local.env: no password locally ...');
  has(read(D('local.env')), /^HTTP_BIND=127\.0\.0\.1$/m, '... but bound to 127.0.0.1 only');
}

// YAML: parsed by python's yaml when it exists (CI has it), always also checked as text
function yamlOf(file) {
  const r = run('python3', ['-c', 'import sys,json,yaml;print(json.dumps(yaml.safe_load(open(sys.argv[1]))))', file]);
  return r.status === 0 ? JSON.parse(r.stdout) : null;
}
const compose = read(D('docker-compose.yml'));
const composeY = yamlOf(D('docker-compose.yml'));
if (!composeY) { note('no python3 yaml here: compose checked as text only'); skipped++; }
{
  has(compose, /^\s{2}app:\s*$/m, 'compose: service app');
  has(compose, /^\s{2}caddy:\s*$/m, 'compose: service caddy');
  has(compose, /^name: schedmate-\$\{INSTANCE:-main\}/m, 'compose: project name from INSTANCE (instances side by side)');
  has(compose, /healthcheck:/, 'compose: app healthcheck');
  has(compose, /condition: service_healthy/, 'compose: caddy waits for a healthy app');
  has(compose, /^\s+- data:\/data\s*$/m, 'compose: keys volume at /data');
  has(compose, /^volumes:\n\s+data:\n\s+caddy_data:\n\s+caddy_config:/m, 'compose: named volumes for data and certificates');
  has(compose, /Caddyfile\.\$\{AUTH_MODE:-on\}/, 'compose: Caddyfile chosen by AUTH_MODE, default on');
  has(compose, /BASIC_AUTH_HASH: \$\{BASIC_AUTH_HASH:-\}/, 'compose: the hash comes from the env file');
  has(compose, /read_only: true/, 'compose: read-only root filesystems');
  has(compose, /no-new-privileges/, 'compose: no-new-privileges');
  has(compose, /cap_drop:\s*\n\s+- ALL/, 'compose: capabilities dropped');
  has(compose, /\$\{HTTP_BIND:-0\.0\.0\.0\}:\$\{HTTP_PORT:-80\}:80/, 'compose: HTTP port and bind address are variables');
  has(compose, /\$\{DOMAIN:-:80\}/, 'compose: DOMAIN -> HTTPS, else :80');
  const composeCode = compose.replace(/^\s*#.*$/gm, '').replace(/\s#.*$/gm, '');
  lacks(composeCode, /^\s+env_file:/m, 'compose: no env_file (the password hash is not handed to the app container)');
  lacks(composeCode, /SCHEDMATE_LIBRARY_DIR/, 'compose: library API not switched on in the base file');
  lacks(composeCode, /\.local\.json/, 'compose: no *.local.json mounted');
  if (composeY) {
    const s = composeY.services;
    ok(s.app && s.caddy, 'compose (parsed): app and caddy');
    ok(!s.app.ports, 'compose (parsed): the app publishes no port, only caddy can reach it');
    ok(s.caddy.ports.length === 1, 'compose (parsed): caddy publishes one port (443 only via the tls file)');
    ok(Object.keys(composeY.volumes).sort().join() === 'caddy_config,caddy_data,data', 'compose (parsed): three named volumes');
    ok(s.app.volumes.includes('data:/data'), 'compose (parsed): app mounts the data volume');
  }
  const tls = read(D('docker-compose.tls.yml')), lib = read(D('docker-compose.library.yml'));
  has(tls, /:443"/, 'tls file publishes 443');
  has(lib, /SCHEDMATE_LIBRARY_DIR: \/library/, 'library file turns the API on');
  has(lib, /\$\{LIBRARY_DIR:\?[^}]+\}:\/library:ro/, 'library file mounts the folder read-only and needs LIBRARY_DIR');
  // PostgreSQL overlay (decision D1): the database service, its volume and health check, the URL for the app, no secret in the repo
  const pg = read(D('docker-compose.postgres.yml')), pgCode = pg.replace(/^\s*#.*$/gm, '').replace(/\s#.*$/gm, '');
  has(pgCode, /^\s{2}postgres:\s*$/m, 'postgres file: service postgres');
  has(pgCode, /image: \$\{POSTGRES_IMAGE:-postgres:16-/, 'postgres file: PostgreSQL 16 image, overridable');
  has(pgCode, /POSTGRES_PASSWORD: \$\{POSTGRES_PASSWORD:\?[^}]+\}/, 'postgres file: the password comes from the env file and is required');
  has(pgCode, /- pgdata:\/var\/lib\/postgresql\/data/, 'postgres file: data in the named volume pgdata');
  has(pgCode, /^volumes:\n\s+pgdata:/m, 'postgres file: volume pgdata declared');
  has(pgCode, /pg_isready/, 'postgres file: health check with pg_isready');
  has(pgCode, /"127\.0\.0\.1:\$\{POSTGRES_PORT:-5432\}:5432"/, 'postgres file: published on 127.0.0.1 only');
  has(pgCode, /condition: service_healthy/, 'postgres file: the app waits for a healthy database');
  has(pgCode, /DATABASE_URL: \$\{DATABASE_URL:-postgres:\/\/\$\{POSTGRES_USER:-schedmate\}:\$\{POSTGRES_PASSWORD\}@postgres:5432\//, 'postgres file: the app gets DATABASE_URL (the env file value, else the bundled database)');
  lacks(pgCode, /POSTGRES_PASSWORD: [^$\s]/, 'postgres file: no literal password');
  lacks(pgCode, /^\s+env_file:/m, 'postgres file: no env_file');
  const envx = read(D('.env.example'));
  has(envx, /^POSTGRES_PASSWORD=\s*$/m, '.env.example documents POSTGRES_PASSWORD and ships it empty');
  has(envx, /^DATABASE_URL=\s*$/m, '.env.example documents DATABASE_URL and ships it empty');
  const sh = read(D('deploy.sh'));
  has(sh, /envget POSTGRES_PASSWORD\)" \] \|\| COMPOSE_FILES\+=\(-f "\$d\/docker-compose\.postgres\.yml"\)/, 'deploy.sh layers the postgres file only when POSTGRES_PASSWORD is set');
  has(sh, /POSTGRES_PASSWORD in .* must be 16\+ characters/, 'deploy.sh refuses a short or URL-unsafe POSTGRES_PASSWORD');
}
{
  const on = read(D('caddy/Caddyfile.on')), off = read(D('caddy/Caddyfile.off'));
  has(on, /basic_auth\s*\{\s*\{\$BASIC_AUTH_USER\}\s*\{\$BASIC_AUTH_HASH\}\s*\}/, 'Caddyfile.on: basic auth from env');
  has(on, /reverse_proxy app:33033/, 'Caddyfile.on: proxies to the app');
  has(on, /^\{\$SITE_ADDRESS\} \{/m, 'Caddyfile.on: site address from env');
  lacks(on.replace(/^#.*$/gm, ''), /\bhandle\b|\bskip_log|\bbypass/i, 'Caddyfile.on: no route that bypasses auth');
  lacks(off.replace(/^#.*$/gm, ''), /basic_auth/, 'Caddyfile.off: no auth block');
  has(off, /reverse_proxy app:33033/, 'Caddyfile.off: proxies to the app');
  has(off, /127\.0\.0\.1/, 'Caddyfile.off explains it is for 127.0.0.1');
}
{ // login-page step 3: AUTH_MODE=accounts, the app's own accounts instead of the basic-auth popup
  const acc = read(D('caddy/Caddyfile.accounts')).replace(/^\s*#.*$/gm, ''), ac = read(D('docker-compose.accounts.yml')), df = read(D('Dockerfile')), ds = read(D('deploy.sh'));
  lacks(acc, /basic_auth/, 'Caddyfile.accounts: no basic auth');
  ok(acc.indexOf('request_header -X-Solv-Admin') > -1 && acc.indexOf('request_header -X-Solv-Admin') < acc.indexOf('handle'), 'Caddyfile.accounts: a visitor cannot send its own X-Solv-Admin');
  ok((acc.match(/forward_auth api:33034 \{\s*uri \/api\/auth\/gate\s*copy_headers X-Solv-Admin/g) || []).length >= 2, 'Caddyfile.accounts: app pages and app APIs both ask /api/auth/gate');
  has(acc, /handle_response @signedOut \{\s*(#[^\n]*\n\s*)*redir \* \/login\{\?query\} 302/, 'Caddyfile.accounts: a signed-out page visit goes to /login with its query kept ({?query} adds the ?, for ?signin= / ?signup)');
  const open = (/@open path ([^\n]+)/.exec(acc) || [])[1] || '';
  const allowedOpen = new Set(['/review.html', '/review.js', '/review.css', '/assets/*', '/changelog', '/changelog/', '/demo', '/demo/*', '/docs', '/docs/*', '/favicon.svg', '/fonts/*', '/healthz', '/help', '/help/', '/howto', '/howto/', '/login', '/login/', '/samples/*', '/site', '/site/*', '/uploads/alice-examples/*', '/uploads/demo-files/model/*', '/uploads/demo-files/solvarium-p6/*', '/uploads/solvarium-demo/*']);
  const openTokens = open.trim().split(/\s+/).filter(Boolean);
  ok(['/review.html','/review.js','/review.css'].every(p=>openTokens.includes(p)) && acc.includes('|review-links|'), 'public presentation shell and protected review API routes');
  ok(['/assets/*', '/changelog', '/favicon.svg', '/fonts/*', '/healthz', '/login'].every(p => openTokens.includes(p)) && openTokens.every(p => allowedOpen.has(p)), 'Caddyfile.accounts: only login, public docs/demo/site, release list and static files are open: ' + open);
  has(acc, /@api path_regexp \^\/api\/\(auth\|/, 'Caddyfile.accounts: account API routes go to the api container');
  { // every /api/<first> of the hosted API (hostedApi.js ROUTES) must reach the api container, else it falls through to the app and 404s
    const { ROUTES } = await import(pathToFileURL(path.join(APP, 'src', 'workspace', 'logic', 'hostedApi.js')).href);
    const alt = ((/@api path_regexp \^\/api\/\(([^)]+)\)/.exec(acc) || [])[1] || '').replace(/\\/g, '').split('|');
    const firsts = [...new Set(ROUTES.map(r => (/^\/api\/([^/]+)/.exec(r.path) || [])[1]).filter(Boolean))];
    const missing = firsts.filter(f => !alt.includes(f));
    ok(missing.length === 0, 'Caddyfile.accounts: every hosted API prefix goes to the api container; missing: ' + missing.join(', '));
    has(acc, /@clientLink path \/r\/\*\s*handle @clientLink \{\s*reverse_proxy api:33034/, 'Caddyfile.accounts: the sign-in-free client link page /r/<token> goes to the api container without the gate');
  }
  has(ac, /target: api/, 'docker-compose.accounts.yml builds the api target');
  has(ac, /SCHEDMATE_SIGNUP: \$\{SCHEDMATE_SIGNUP:-invite\}/, 'docker-compose.accounts.yml: sign-up is invite-only unless set open');
  lacks(ac, /^\s*ports:/m, 'docker-compose.accounts.yml: the api publishes no port');
  has(ac, /read_only: true[\s\S]*cap_drop:\s*- ALL/, 'docker-compose.accounts.yml: api read-only, all capabilities dropped');
  ok(/AS api\n/.test(df) && df.indexOf('AS api') < df.indexOf('AS run'), 'Dockerfile: api stage before run (a plain build still gives the web app)');
  has(df, /npm ci --omit=dev/, 'Dockerfile: api has production dependencies only');
  has(ds, /!= accounts \] \|\| COMPOSE_FILES\+=\(-f "\$d\/docker-compose\.accounts\.yml"\)/, 'deploy.sh layers docker-compose.accounts.yml for AUTH_MODE=accounts');
}
{
  const df = read(D('Dockerfile'));
  has(df, /^FROM \$\{NODE_IMAGE\} AS build$/m, 'Dockerfile: build stage');
  has(df, /^FROM (debian:bookworm-slim|\$\{NODE_IMAGE\}) AS run$/m, 'Dockerfile: run stage (multi-stage)');
  has(df, /npm ci/, 'Dockerfile: npm ci (lockfile install)');
  has(df, /npm run build/, 'Dockerfile: builds the app');
  has(df, /^ARG COMMIT=/m, 'Dockerfile: COMMIT build arg (no .git in the context)');
  has(df, /SCHEDMATE_COMMIT=\$\{COMMIT\}/, 'Dockerfile: commit handed to buildinfo.mjs');
  has(df, /^USER (solvarium|node)$/m, 'Dockerfile: runs as an unprivileged user');
  has(df, /^HEALTHCHECK /m, 'Dockerfile: HEALTHCHECK');
  has(df, /^VOLUME \["\/data"\]/m, 'Dockerfile: /data is a volume');
  has(df, /SCHEDMATE_DATA_DIR=\/data/, 'Dockerfile: keys file lives in /data');
  has(df, /cargo build --locked [^\n]*-p solvarium-server --release --bin solvarium-server/, 'Dockerfile: builds native Rust solvarium-server binary');
  has(df, /COPY --from=server \/src\/engine-rs\/target\/release\/solvarium-server \/usr\/local\/bin\/solvarium-server/, 'Dockerfile: run stage ships native Rust solvarium-server');
  has(df, /SCHEDMATE_DIST_DIR=\/app\/dist/, 'Dockerfile: run stage sets SCHEDMATE_DIST_DIR=/app/dist');
  has(df, /CMD \["\/usr\/local\/bin\/solvarium-server"\]/, 'Dockerfile: run stage launches solvarium-server directly without Node');
  lacks(df, /COPY[^\n]*\.local\.json/, 'Dockerfile: never copies *.local.json');
  lacks(df, /COPY \.\s/, 'Dockerfile: no COPY of the whole context');
  lacks(df, /\b(API_KEY|SECRET|PASSWORD|TOKEN)\s*=/i, 'Dockerfile: no secret-looking ENV');
  lacks(df.replace(/^#.*$/gm, ''), /SCHEDMATE_LIBRARY_DIR/, 'Dockerfile: library API not enabled in the image');
  // RS-WASM.3: the image ships the Rust engine the app runs by default, built with pinned tools; no .wasm, no image
  has(df, /^FROM rust:\d+\.\d+\.\d+-slim-bookworm AS wasm$/m, 'Dockerfile: wasm stage on an exact Rust image tag');
  const pin = read(path.join(REPO, 'engine-rs', 'crates', 'solvarium-wasm', 'Cargo.toml')).match(/wasm-bindgen = "=([\d.]+)"/)[1];
  const wbs = [...df.matchAll(/wasm-bindgen-(\d+\.\d+\.\d+)/g)].map(m => m[1]);
  ok(wbs.length > 0 && wbs.every(v => v === pin) && df.includes(`/releases/download/${pin}/`), `Dockerfile: wasm-bindgen release = the crate pin ${pin} (${[...new Set(wbs)]})`);
  has(df, /sha256sum -c/, 'Dockerfile: the wasm-bindgen tarball is checked against its sha256');
  has(df, /cargo build --locked [^\n]*-p solvarium-wasm --release --target wasm32-unknown-unknown/, 'Dockerfile: builds solvarium-wasm from Cargo.lock');
  ok(/COPY --from=wasm \/pkg \.\/src\/engine\/wasm\/pkg/.test(df) && df.indexOf('COPY --from=wasm') < df.indexOf('RUN npm run build'), 'Dockerfile: the wasm package is in src/ before npm run build');
  has(df, /ls dist\/assets\/\*\.wasm[^\n]*exit 1/, 'Dockerfile: the build fails when dist has no .wasm');
  const di = read(path.join(REPO, '.dockerignore'));
  for (const p of ['.git', '**/node_modules', '**/dist', '**/*.local.json', '**/.env', 'app/public/data', '**/*.xer', '**/*.xlsx', '**/*.sprj', '**/*.pem', 'engine-rs/target']) {
    ok(di.split('\n').map(l => l.trim()).includes(p), '.dockerignore lists ' + p);
  }
  // review F71: the Demos folders' files ship with the app; the exception must come after the excludes it overrides, and be that folder only
  const lines = di.split('\n').map(l => l.trim()), ex = lines.indexOf('!app/public/uploads/demo-files/**');
  ok(ex > lines.indexOf('**/*.xer') && ex > lines.indexOf('**/*.sprj') && lines.filter(l => l.startsWith('!') && /xer|sprj|uploads/.test(l)).length === 1, '.dockerignore lets the shipped demo files in (after the excludes, that folder only)');
}
{
  const ds = read(D('deploy.sh'));
  has(ds, /status --porcelain/, 'deploy.sh: refuses a dirty tree');
  has(ds, /--rollback/, 'deploy.sh: --rollback');
  has(ds, /^KEEP=3$/m, 'deploy.sh: keeps the last 3 releases');
  has(ds, /flock -n/, 'deploy.sh: one deploy at a time');
  has(ds, /id -u\)" = 0/, 'deploy.sh: refuses to run as root');
  has(ds, /check_settings/, 'deploy.sh: checks the auth settings before building');
  has(ds, /AUTH_MODE=off would open/, 'deploy.sh: refuses a public instance without a password');
  has(ds, /\^\\\$2\[aby\]/, 'deploy.sh: checks BASIC_AUTH_HASH is a bcrypt hash');
  has(ds, /docker image inspect/, 'deploy.sh: rollback only to releases whose image exists');
  lacks(ds, /\bset -x\b/, 'deploy.sh: never traces (set -x would print the env file values)');
  const gate = read(D('ssh-gate.sh'));
  has(gate, /SSH_ORIGINAL_COMMAND/, 'ssh-gate.sh: reads the forced command');
  has(gate, /\(main\|preview\)/, 'ssh-gate.sh: only the two instances');
  const bs = read(D('bootstrap.sh'));
  has(bs, /ufw allow "\$SSH_PORT\/tcp"/, 'bootstrap.sh: ufw allows ssh first');
  has(bs, /ufw allow 80\/tcp/, 'bootstrap.sh: ufw 80');
  has(bs, /ufw allow 443\/tcp/, 'bootstrap.sh: ufw 443');
  has(bs, /command=\\"\$ROOT\/ssh-gate\.sh\\"/, 'bootstrap.sh: the CI key is restricted by the gate');
  lacks(read(D('set-auth.sh')), /echo[^\n]*\$PW\b/, 'set-auth.sh: never echoes the password');
}

// the workflow
const WF = path.join(REPO, '.github/workflows/deploy.yml');
const wf = read(WF);
{
  const wfY = yamlOf(WF);
  if (wfY) {
    const on = wfY.on || wfY[true];
    ok(!on.push && !on.pull_request && !on.schedule && on.workflow_dispatch, 'workflow (parsed): manual only, no Actions minutes (owner 2026-11-20); main goes live through deploy/autodeploy.sh');
    ok(on.workflow_dispatch.inputs.instance && on.workflow_dispatch.inputs.ref, 'workflow (parsed): dispatch inputs instance + ref');
    ok(Object.keys(wfY.jobs).join() === 'plan,gate,deploy', 'workflow (parsed): plan -> gate -> deploy');
    ok(wfY.jobs.deploy.needs.includes('gate'), 'workflow (parsed): deploy needs the gate');
    ok(wfY.jobs.deploy.concurrency.group.includes('instance'), 'workflow (parsed): concurrency group per instance');
    ok(wfY.jobs.deploy.environment, 'workflow (parsed): GitHub environment');
  } else { skipped++; }
  has(wf, /PREVIEW_BRANCH: \$\{\{ vars\.PREVIEW_BRANCH \|\| 'claude\/determined-lamport-360cmn' \}\}/, 'workflow: preview branch from the PREVIEW_BRANCH variable, default claude/determined-lamport-360cmn');
  for (const s of ['VPS_HOST', 'VPS_USER', 'VPS_SSH_KEY', 'VPS_PORT', 'VPS_KNOWN_HOSTS']) has(wf, new RegExp('secrets\\.' + s + '\\b'), 'workflow reads secret ' + s);
  for (const c of ['npm ci', 'npm run build', 'npm run test:workspace', 'npm run test:engine', 'npm run test:shell']) has(wf, new RegExp('- run: ' + c + '$', 'm'), 'workflow gate runs ' + c);
  has(wf, /concurrency:\s*\n\s+group: deploy-\$\{\{ needs\.plan\.outputs\.instance \}\}/, 'workflow: one concurrency group per instance');
  has(wf, /environment: \$\{\{ needs\.plan\.outputs\.environment \}\}/, 'workflow: environment production / preview');
  has(wf, /needs: \[plan, gate\]/, 'workflow: deploy runs only after the gate');
  has(wf, /if: needs\.plan\.outputs\.deploy == 'true'/, 'workflow: gate and deploy only when the plan says so');
  has(wf, /::notice title=Deploy skipped::/, 'workflow: a clear notice when it skips');
  for (const m of wf.matchAll(/uses: ([^\s@]+)@(\S+)/g)) ok(/^v\d+(\.\d+)*$/.test(m[2]), 'workflow action pinned by tag: ' + m[1] + '@' + m[2]);
  lacks(wf, /\bset -x\b|echo[^\n]*VPS_SSH_KEY|cat[^\n]*\$key/, 'workflow: the SSH key is never echoed or traced');
  lacks(wf, /\$\{\{\s*secrets\.VPS_SSH_KEY\s*\}\}[^\n]*\|/, 'workflow: the key is not piped anywhere inline');
  has(wf, /umask 077/, 'workflow: key file is private');
  has(wf, /StrictHostKeyChecking=yes/, 'workflow: host key is checked');
  // run the plan step's own shell with and without secrets
  const m = /- id: plan\n(?:.*\n)*?\s+run: \|\n((?:\s{10}.*\n|\n)+)/.exec(wf);
  ok(m, 'workflow: plan step script found');
  const plan = m[1].split('\n').map(l => l.slice(10)).join('\n');
  const tmp = mkdtempSync(path.join(tmpdir(), 'plan-'));
  const runPlan = (env) => {
    const out = path.join(tmp, 'out'), sum = path.join(tmp, 'sum');
    writeFileSync(out, ''); writeFileSync(sum, '');
    const r = run('bash', ['-c', plan], { env: { PATH: process.env.PATH, GITHUB_OUTPUT: out, GITHUB_STEP_SUMMARY: sum, EVENT: 'push', BRANCH: 'main', SHA: 'a'.repeat(40), PREVIEW_BRANCH: 'claude/determined-lamport-360cmn', ...env } });
    const o = Object.fromEntries(read(out).split('\n').filter(Boolean).map(l => l.split(/=(.*)/s).slice(0, 2)));
    return { r, o, text: r.stdout + read(sum) };
  };
  const none = runPlan({ HAS_HOST: 'false', HAS_USER: 'false', HAS_KEY: 'false' });
  ok(none.r.status === 0 && none.o.deploy === 'false', 'plan without secrets: exits 0 and deploy=false (skip, not a failure)');
  ok(/::notice title=Deploy skipped::.*secrets VPS_HOST/.test(none.r.stdout), 'plan without secrets: prints a notice naming the secrets');
  const partial = runPlan({ HAS_HOST: 'true', HAS_USER: 'true', HAS_KEY: 'false' });
  ok(partial.r.status === 0 && partial.o.deploy === 'false', 'plan with a missing key: skip');
  const all = { HAS_HOST: 'true', HAS_USER: 'true', HAS_KEY: 'true' };
  const mainPush = runPlan(all);
  ok(mainPush.o.deploy === 'true' && mainPush.o.instance === 'main' && mainPush.o.ref === 'a'.repeat(40) && mainPush.o.environment === 'production', 'plan: push to main -> instance main, the commit, environment production');
  const prev = runPlan({ ...all, BRANCH: 'claude/determined-lamport-360cmn' });
  ok(prev.o.deploy === 'true' && prev.o.instance === 'preview' && prev.o.environment === 'preview', 'plan: push to the preview branch -> instance preview');
  const other = runPlan({ ...all, BRANCH: 'ws/c01' });
  ok(other.r.status === 0 && other.o.deploy === 'false', 'plan: any other branch is not deployed');
  const custom = runPlan({ ...all, BRANCH: 'ws/c01', PREVIEW_BRANCH: 'ws/c01' });
  ok(custom.o.instance === 'preview', 'plan: PREVIEW_BRANCH variable moves the preview branch');
  const disp = runPlan({ ...all, EVENT: 'workflow_dispatch', BRANCH: 'main', IN_INSTANCE: 'preview', IN_REF: 'ws/c01' });
  ok(disp.o.instance === 'preview' && disp.o.ref === 'ws/c01', 'plan: dispatch passes instance and ref through');
  ok(runPlan({ ...all, EVENT: 'workflow_dispatch', IN_INSTANCE: 'preview', IN_REF: 'x; rm -rf /' }).r.status !== 0, 'plan: a ref with shell characters is refused');
  ok(runPlan({ ...all, EVENT: 'workflow_dispatch', IN_INSTANCE: 'preview', IN_REF: '-oProxyCommand=x' }).r.status !== 0, 'plan: a ref starting with a dash is refused');
  ok(runPlan({ ...all, EVENT: 'workflow_dispatch', IN_INSTANCE: 'prod', IN_REF: 'main' }).r.status !== 0, 'plan: an unknown instance is refused');
}

// ssh-gate: what the CI key may run
{
  const gate = (cmd) => run('bash', [D('ssh-gate.sh')], { env: { PATH: process.env.PATH, SSH_ORIGINAL_COMMAND: cmd, SCHEDMATE_ROOT: '/nonexistent' } });
  for (const bad of ['', 'ls', '/opt/schedmate/deploy.sh other main', '/opt/schedmate/deploy.sh main -rf', '/opt/schedmate/deploy.sh main main; id', '/opt/schedmate/deploy.sh main $(id)', '/opt/schedmate/deploy.sh main a b']) {
    const r = gate(bad);
    ok(r.status === 126 && /refused/.test(r.stderr), 'ssh-gate refuses: ' + JSON.stringify(bad));
  }
  for (const good of ['/opt/schedmate/deploy.sh main abc1234', '/opt/schedmate/deploy.sh preview claude/determined-lamport-360cmn', '/opt/schedmate/deploy.sh main --rollback']) {
    const r = gate(good); // SCHEDMATE_ROOT is bogus on purpose: an accepted command reaches exec and fails there, not with "refused"
    ok(!/refused/.test(r.stderr), 'ssh-gate accepts: ' + good);
  }
}

// deploy.sh argument handling (no docker needed: it stops before touching anything)
{
  const d = (args, env = {}) => run('bash', [D('deploy.sh'), ...args], { env: { PATH: process.env.PATH, SCHEDMATE_ROOT: mkdtempSync(path.join(tmpdir(), 'sm-')), ...env } });
  ok(d([]).status === 2, 'deploy.sh with no arguments prints usage');
  const root = d(['main', 'main']);
  ok(root.status !== 0 && /not root|deploy user|docker|git|flock|no \.env|template/.test(root.stderr), "deploy.sh stops with a clear message (root, missing tools or no env template)");
  ok(d(['Bad_Name', 'main'], { ALLOW_ROOT: '1' }).status !== 0, 'deploy.sh refuses an odd instance name');
}

// autodeploy.sh: main goes live from the VPS (owner 2026-11-20, no GitHub Actions). A local origin, a fake deploy.sh, the gate as true / false.
{
  const units = read(D('schedmate-autodeploy.service')), timer = read(D('schedmate-autodeploy.timer')), bs = read(D('bootstrap.sh'));
  has(units, /^User=deploy$/m, 'autodeploy service runs as the deploy user, not root');
  has(units, /^ExecStart=\/opt\/schedmate\/autodeploy\.sh$/m, 'autodeploy service starts the installed script');
  has(timer, /^OnUnitInactiveSec=5min$/m, 'autodeploy timer: 5 minutes after the last run ended (a busy run is not started twice)');
  has(bs, /install -m 755 [^\n]*autodeploy\.sh" "\$ROOT\/autodeploy\.sh"/, 'bootstrap.sh installs autodeploy.sh');
  has(bs, /systemctl enable schedmate-autodeploy\.timer/, 'bootstrap.sh enables the timer');
  for (const w of ['deploy', 'test', 'bench', 'poteto-gate', 'ocr-pin', 'pdfcraft-pin', 'revert-rate', 'desktop']) {
    const on = /^on:\n((?:[ \t].*\n|\n)*)/m.exec(read(path.join(REPO, '.github/workflows', w + '.yml')));
    ok(on && !/^  (pull_request|schedule):/m.test(on[1]) && (!/^  push:/m.test(on[1]) || (/^  push:\s*\n    tags:/m.test(on[1]) && !/^    branches:/m.test(on[1]))), 'workflow ' + w + ': no automatic trigger (Actions minutes)');
  }
  const git = (cwd, ...a) => run('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'init.defaultBranch=main', ...a], { cwd });
  const tmp = mkdtempSync(path.join(tmpdir(), 'autodeploy-')), src = path.join(tmp, 'src'), root = path.join(tmp, 'root'), dir = path.join(root, 'main');
  mkdirSync(src); mkdirSync(dir, { recursive: true });
  git(src, 'init', '-q'); writeFileSync(path.join(src, 'a.txt'), '1'); git(src, 'add', '.'); git(src, 'commit', '-qm', 'one');
  writeFileSync(path.join(dir, '.env'), "REPO_URL='" + src + "'\n");
  const calls = path.join(tmp, 'calls'), fake = path.join(tmp, 'deploy.sh');
  writeFileSync(fake, '#!/usr/bin/env bash\necho "$1 $2" >> ' + JSON.stringify(calls) + '\nprintf %s "${2:0:7}" > ' + JSON.stringify(path.join(dir, 'current')) + '\n', { mode: 0o755 });
  let adPath = process.env.PATH; // macOS has no flock: a stand-in that always gets the lock (the real lock is Linux-only, on the VPS)
  if (run('bash', ['-c', 'command -v flock']).status !== 0) { const b = path.join(tmp, 'bin'); mkdirSync(b); writeFileSync(path.join(b, 'flock'), '#!/bin/sh\nexit 0\n', { mode: 0o755 }); adPath = b + path.delimiter + adPath; }
  const ad = (gate) => run('bash', [D('autodeploy.sh')], { env: { PATH: adPath, HOME: tmp, ALLOW_ROOT: '1', SCHEDMATE_ROOT: root, AUTODEPLOY_DEPLOY: fake, AUTODEPLOY_GATE_CMD: gate } });
  const head = () => git(src, 'rev-parse', 'HEAD').stdout.trim(), nCalls = () => existsSync(calls) ? read(calls).trim().split('\n').length : 0;
  let r = ad('true');
  ok(r.status === 0 && nCalls() === 1 && read(calls).trim() === 'main ' + head(), 'autodeploy: a green new commit is deployed by its full commit: ' + (r.stdout + r.stderr).slice(-300));
  r = ad('true');
  ok(r.status === 0 && /already deployed/.test(r.stdout) && nCalls() === 1, 'autodeploy: the live commit is not deployed again');
  writeFileSync(path.join(src, 'a.txt'), '2'); git(src, 'commit', '-qam', 'two');
  r = ad('false');
  ok(r.status === 1 && nCalls() === 1 && read(path.join(dir, 'autodeploy.red')).trim() === head(), 'autodeploy: a red gate never deploys and records the commit');
  r = ad('true');
  ok(r.status === 0 && /failed the gate before/.test(r.stdout) && nCalls() === 1, 'autodeploy: a red commit is skipped until main moves');
  writeFileSync(path.join(src, 'a.txt'), '3'); git(src, 'commit', '-qam', 'three');
  writeFileSync(path.join(dir, 'hold-autodeploy'), '');
  r = ad('true');
  ok(r.status === 0 && /hold/.test(r.stdout) && nCalls() === 1, 'autodeploy: the hold file stops it');
  run('rm', [path.join(dir, 'hold-autodeploy')]);
  r = ad('true');
  ok(r.status === 0 && nCalls() === 2 && !existsSync(path.join(dir, 'autodeploy.red')), 'autodeploy: the next green commit goes live and clears the red mark');
  ok(/deployed/.test(read(path.join(dir, 'autodeploy.log'))), 'autodeploy: every step is in autodeploy.log');
}

// ---------------------------------------------------------------- 2. the production server, in this process
console.log('serve.mjs');
const { createApp, precompress, acceptedEncodings, cacheControlFor, safeJoin } = await import(pathToFileURL(D('serve.mjs')).href);
ok(acceptedEncodings('gzip, deflate, br').has('br') && !acceptedEncodings('br;q=0, gzip').has('br'), 'Accept-Encoding parsing, q=0 means refused');
ok(cacheControlFor('/assets/index-abc.js').includes('immutable') && cacheControlFor('/index.html') === 'no-cache', 'hashed assets immutable, the rest revalidates');
const SR = path.resolve('/srv/dist'); // an absolute root of this OS (a drive letter on Windows)
ok(safeJoin(SR, '/../etc/passwd') === path.join(SR, 'etc', 'passwd') && safeJoin(SR, '/%2e%2e/x') === path.join(SR, 'x') && safeJoin(SR, '/a%00b') === null, 'safeJoin cannot leave the root');
{
  const tmp = mkdtempSync(path.join(tmpdir(), 'serve-'));
  const dist = path.join(tmp, 'dist'), data = path.join(tmp, 'data'), lib = path.join(tmp, 'lib');
  mkdirSync(path.join(dist, 'assets'), { recursive: true }); mkdirSync(path.join(dist, 'uploads'), { recursive: true }); mkdirSync(lib, { recursive: true });
  const big = 'console.log("x".repeat(100));\n'.repeat(60);
  writeFileSync(path.join(dist, 'index.html'), '<!doctype html><title>t</title><div id=root></div>' + ' '.repeat(300));
  writeFileSync(path.join(dist, 'assets', 'index-abc123.js'), big);
  writeFileSync(path.join(dist, 'uploads', 'plain.sm'), 'jobs 3\n'.repeat(80));
  writeFileSync(path.join(lib, 'plan.xer'), 'ERMHDR');
  writeFileSync(path.join(tmp, 'secret.txt'), 'outside');
  const pc = await precompress(dist);
  ok(pc.files === 2 && existsSync(path.join(dist, 'assets', 'index-abc123.js.br')) && !existsSync(path.join(dist, 'uploads', 'plain.sm.br')), 'precompress: index.html and assets get .br and .gz, nothing else');

  const start = async (o) => { const s = await createApp({ appDir: APP, dist, dataDir: data, ...o }); await new Promise(r => s.listen(0, '127.0.0.1', r)); return [s, 'http://127.0.0.1:' + s.address().port]; };
  const [srv, base] = await start({ libraryDir: '' });
  const get = (p, h = {}, o = {}) => fetch(base + p, { headers: h, redirect: 'manual', ...o });
  try {
    let r = await get('/', { 'accept-encoding': 'identity' });
    ok(r.status === 200 && /text\/html/.test(r.headers.get('content-type')) && r.headers.get('cache-control') === 'no-cache', 'GET / : html, revalidates');
    ok(r.headers.get('x-content-type-options') === 'nosniff' && r.headers.get('x-frame-options') === 'SAMEORIGIN', 'security headers');
    r = await get('/assets/index-abc123.js', { 'accept-encoding': 'identity' });
    ok(r.headers.get('cache-control') === 'public, max-age=31536000, immutable' && (await r.text()) === big, 'hashed asset: immutable, bytes unchanged');
    r = await get('/assets/index-abc123.js', { 'accept-encoding': 'gzip, deflate, br' });
    ok(r.headers.get('content-encoding') === 'br' && r.headers.get('vary') === 'Accept-Encoding' && (await r.text()) === big, 'asset: brotli when accepted (and decodes to the same bytes)');
    r = await get('/assets/index-abc123.js', { 'accept-encoding': 'gzip' });
    ok(r.headers.get('content-encoding') === 'gzip' && (await r.text()) === big, 'asset: gzip when only gzip is accepted');
    const etag = (await get('/assets/index-abc123.js', { 'accept-encoding': 'identity' })).headers.get('etag');
    r = await get('/assets/index-abc123.js', { 'accept-encoding': 'identity', 'if-none-match': etag });
    ok(r.status === 304, 'If-None-Match -> 304');
    r = await get('/uploads/plain.sm', { 'accept-encoding': 'gzip' });
    ok(r.headers.get('content-encoding') === 'gzip' && (await r.text()) === 'jobs 3\n'.repeat(80), 'file without .br/.gz is gzipped on the fly');
    r = await get('/uploads/plain.sm', { 'accept-encoding': 'identity' });
    ok(!r.headers.get('content-encoding') && r.headers.get('content-length') === String('jobs 3\n'.length * 80), 'identity: no encoding, exact length');
    r = await get('/assets/missing.js');
    ok(r.status === 404, 'missing file with an extension: 404');
    r = await get('/some/route');
    ok(r.status === 200 && /text\/html/.test(r.headers.get('content-type')), 'extension-less miss: the app page (SPA)');
    r = await get('/%2e%2e/secret.txt');
    ok(r.status === 404, 'encoded ../ cannot read outside dist');
    r = await get('/', {}, { method: 'POST' });
    ok(r.status === 405, 'POST on a static path: 405');
    for (const [m, p] of [['GET', '/api/agents/cli'], ['POST', '/api/agents/cli/sessions'], ['DELETE', '/api/agents/cli/sessions/pty-1'], ['POST', '/api/fs/pick-folder']]) {
      r = await get(p, {}, { method: m });
      ok(r.status === 501 && (await r.json()).error === 'local_only', `HOD OD-Q2: ${m} ${p} answers 501 local_only on the hosted server`);
    }
    ok((await get('/api/agents/client')).status !== 501, 'the local-only guard matches /api/agents/cli exactly, not a prefix');
    r = await get('/healthz');
    const hz = await r.json();
    ok(hz.ok === true && /^\d+\.\d+/.test(hz.version) && typeof hz.commit === 'string', '/healthz: ok + version + commit');

    // model setup API: keys stay in the data folder, the page only sees keySet + keyHint
    r = await get('/api/model-setup');
    ok(r.status === 200 && (await r.json()).providerId === 'ollama', 'GET /api/model-setup works');
    r = await get('/api/model-setup', { 'sec-fetch-site': 'cross-site' });
    ok(r.status === 403, 'cross-site request to the model API: 403');
    r = await get('/api/model-setup', { 'content-type': 'application/json' }, { method: 'PUT', body: JSON.stringify({ provider: { id: 'claude', apiKey: 'sk-test-0123456789abcdef' } }) });
    const put = await r.json();
    ok(r.status === 200 && put.providers.claude.keySet === true && !JSON.stringify(put).includes('0123456789abcdef'), 'PUT stores a key; the reply hides it');
    const stored = JSON.parse(read(path.join(data, 'model-setup.local.json')));
    ok(stored.providers.claude.apiKey === 'sk-test-0123456789abcdef', 'the key is in the data folder (a volume in the container)');
    ok(!existsSync(path.join(APP, 'model-setup.local.json')) || read(path.join(APP, 'model-setup.local.json')).indexOf('0123456789abcdef') < 0, 'the key did not go into app/model-setup.local.json');
    // R4: the F67 server routes are mounted behind the same guard as the model setup, and keep their files in the data folder
    r = await get('/api/storage-targets');
    const stj = await r.json();
    ok(r.status === 200 && Array.isArray(stj.targets) && stj.types.includes('ftp'), 'GET /api/storage-targets answers JSON (not the app page)');
    r = await get('/api/web-viewer');
    ok(r.status === 200 && Array.isArray((await r.json()).sites), 'GET /api/web-viewer answers JSON');
    ok((await get('/api/storage-targets', { 'x-forwarded-for': '8.8.8.8' })).status === 403 && (await get('/api/web-viewer', { 'x-forwarded-for': '8.8.8.8' })).status === 403, 'both planner APIs refuse a public client behind the proxy');
    r = await get('/api/storage-targets', { 'content-type': 'application/json' }, { method: 'PUT', body: JSON.stringify({ target: { name: 'T1', type: 'ftp', host: 'example.org', password: 'pw-deploy-test-1' } }) });
    ok(r.status === 200 && existsSync(path.join(data, 'storage-targets.local.json')) && (!existsSync(path.join(APP, 'storage-targets.local.json')) || read(path.join(APP, 'storage-targets.local.json')).indexOf('pw-deploy-test-1') < 0) && !JSON.stringify(await r.json()).includes('pw-deploy-test-1'), 'a saved target lands in the data folder and the reply hides its password');
    r = await get('/view/nope');
    ok(r.status === 404 && !/text\/html/.test(r.headers.get('content-type')), '/view/<unknown> is the viewer 404, not the app page');
    r = await get('/api/nope');
    ok(r.status === 404, 'unknown /api path: 404 json, not the app page');
    r = await get('/api/library');
    ok(r.status === 404 && /off/.test((await r.json()).error), 'folder library API is OFF without a mounted folder');
    r = await get('/api/library/file?root=0&rel=plan.xer');
    ok(r.status === 404, 'library file route is off too');
  } finally { await new Promise(r => srv.close(r)); }

  // library on only when a folder is given, and only that folder is listed
  const savedLib = process.env.SCHEDMATE_LIBRARY_DIR;
  const [srv2, base2] = await start({ libraryDir: lib });
  try {
    let r = await fetch(base2 + '/api/library');
    const j = await r.json();
    ok(r.status === 200 && j.files.length === 1 && j.files[0].rel === 'plan.xer' && j.roots.length === 1, 'library API on: lists exactly the mounted folder');
    r = await fetch(base2 + '/api/library/file?root=0&rel=' + encodeURIComponent('../secret.txt'));
    ok(r.status === 404, 'library file: ../ escape refused');
    r = await fetch(base2 + '/api/library/file?root=0&rel=plan.xer');
    ok(r.status === 200 && (await r.text()) === 'ERMHDR', 'library file streams from the mounted folder');
  } finally { await new Promise(r => srv2.close(r)); if (savedLib === undefined) delete process.env.SCHEDMATE_LIBRARY_DIR; else process.env.SCHEDMATE_LIBRARY_DIR = savedLib; }
}

// ---------------------------------------------------------------- 3. the image and the container
console.log('docker');
function dockerWorks() {
  if (process.env.DEPLOY_TEST_DOCKER === '0') return 'DEPLOY_TEST_DOCKER=0';
  const r = run('docker', ['info', '--format', '{{.ServerVersion}}'], { timeout: 20_000 });
  return r.status === 0 ? '' : 'no working Docker daemon here (' + ((r.stderr || r.error?.message || '').trim().split('\n')[0] || 'docker not found') + ')';
}
const noDocker = dockerWorks();
if (noDocker && process.env.DEPLOY_TEST_DOCKER === '1') {
  ok(false, 'DEPLOY_TEST_DOCKER=1 requires the image layer: ' + noDocker); // the image workflow must not pass on a skip
} else if (noDocker) {
  console.log('  SKIP image build and container run: ' + noDocker);
  skipped++;
} else {
  const STAMP = 'abc1234', COMMIT = STAMP + 'def5678def5678def5678def5678def5678';
  const tag = 'schedmate-deploytest:' + process.pid, name = 'schedmate-deploytest-' + process.pid, vol = name + '-data';
  const docker = (args, o = {}) => run('docker', args, { timeout: 120_000, ...o });
  const cleanup = () => { docker(['rm', '-f', name]); docker(['volume', 'rm', '-f', vol]); docker(['rmi', '-f', tag]); };
  try {
    const buildArgs = ['build', '-f', D('Dockerfile'), '--build-arg', 'COMMIT=' + COMMIT, '-t', tag];
    if (process.env.BUILD_NETWORK) buildArgs.push('--network', process.env.BUILD_NETWORK);
    if (process.env.BUILD_CA_FILE) buildArgs.push('--secret', 'id=cacert,src=' + process.env.BUILD_CA_FILE);
    buildArgs.push(REPO);
    console.log('  building the image (a few minutes the first time) ...');
    const b = docker(buildArgs, { timeout: 25 * 60_000, env: { ...process.env, DOCKER_BUILDKIT: '1' } });
    ok(b.status === 0, 'docker build: ' + (b.stderr || '').split('\n').slice(-12).join('\n'));

    const usr = docker(['inspect', '--format', '{{.Config.User}}', tag]).stdout.trim();
    ok(usr === 'solvarium', 'image runs as user solvarium (not root): ' + usr);
    ok(docker(['run', '--rm', '--entrypoint', 'id', tag, '-u']).stdout.trim() === '1000', 'uid 1000 inside the container');
    const leak = docker(['run', '--rm', '--entrypoint', 'sh', tag, '-c', 'find /app /data /home /root /srv /tmp -xdev -path "*/uploads/demo-files" -prune -o \\( -name "*.local.json" -o -name ".git" -o -name ".env" -o -name "*.xer" -o -name "*.xlsx" -o -name "*.pem" -o -name "id_rsa*" \\) -print 2>/dev/null; ls -d /app/dist/data /app/public/data 2>/dev/null; ls /app/node_modules 2>/dev/null | head -1'], { timeout: 60_000 });
    ok(leak.stdout.trim() === '', 'image holds no *.local.json, .git, .env, .xer, keys, client data or node_modules: [' + leak.stdout.trim() + ']');

    const run1 = docker(['run', '-d', '--name', name, '-p', '127.0.0.1::33033', '-v', vol + ':/data', '--read-only', '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges', tag]);
    ok(run1.status === 0, 'container starts (read-only root fs, no capabilities): ' + run1.stderr);
    const hostPort = () => /:(\d+)\s*$/m.exec(docker(['port', name, '33033/tcp']).stdout)?.[1];
    const waitUp = async () => { for (let i = 0; i < 60; i++) { try { const r = await fetch('http://127.0.0.1:' + hostPort() + '/healthz'); if (r.ok) return true; } catch { /* not yet */ } await new Promise(r => setTimeout(r, 1000)); } return false; };
    const up = await waitUp();
    ok(up, 'container answers /healthz' + (up ? '' : ': ' + docker(['ps', '-a', '--filter', 'name=' + name, '--format', '{{.Status}}']).stdout.trim() + '\n' + (() => { const l = docker(['logs', '--tail', '40', name]); return l.stdout + l.stderr; })()));
    const base = () => 'http://127.0.0.1:' + hostPort();
    const index = await (await fetch(base() + '/')).text();
    ok(/<div id="root">/.test(index), 'GET / serves the app page');
    const hz = await (await fetch(base() + '/healthz')).json();
    ok(hz.commit === STAMP, '/healthz commit is the build arg: ' + hz.commit);
    const entry = /src="(\/assets\/[^"]+\.js)"/.exec(index)?.[1];
    ok(entry, 'index.html names its entry script');
    const js = await (await fetch(base() + entry, { headers: { 'accept-encoding': 'identity' } })).text();
    ok(js.includes(STAMP), 'the commit stamp (' + STAMP + ') is in the served JS: this is what the app footer shows');
    const wasm = docker(['exec', name, 'sh', '-c', 'cd /app/dist && ls assets/*.wasm | head -1']).stdout.trim();
    const wr = wasm ? await fetch(base() + '/' + wasm) : null;
    ok(wr?.ok && wr.headers.get('content-type') === 'application/wasm', 'the image serves the Rust engine (.wasm as application/wasm): ' + wasm);
    const enc = await fetch(base() + entry, { headers: { 'accept-encoding': 'br' } });
    ok(enc.headers.get('content-encoding') === 'br' && /immutable/.test(enc.headers.get('cache-control')), 'container serves brotli with the immutable cache header');
    let ms = await (await fetch(base() + '/api/model-setup')).json();
    ok(ms.providerId === 'ollama' && Object.keys(ms.providers).length === 0, '/api/model-setup answers behind the container port, nothing stored yet');
    ok((await fetch(base() + '/api/library')).status === 404, '/api/library is off in the container');
    const put = await fetch(base() + '/api/model-setup', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ provider: { id: 'claude', apiKey: 'sk-test-container-0123456789' } }) });
    ok(put.status === 200 && !(await put.text()).includes('0123456789'), 'a key can be saved and is not echoed back');
    const ls = docker(['exec', name, 'ls', '-l', '/data']).stdout;
    ok(/-rw-------.*model-setup\.local\.json/.test(ls), 'keys file is in /data, readable by its owner only: ' + ls.trim());
    docker(['restart', name]);
    ok(await waitUp(), 'container comes back after a restart');
    ms = await (await fetch(base() + '/api/model-setup')).json();
    ok(ms.providers.claude && ms.providers.claude.keySet === true, 'the key survived the restart (volume)');
    docker(['rm', '-f', name]);
    const r2 = docker(['run', '-d', '--name', name, '-p', '127.0.0.1::33033', '-v', vol + ':/data', tag]);
    ok(r2.status === 0 && await waitUp(), 'a fresh container on the same volume starts');
    ms = await (await fetch(base() + '/api/model-setup')).json();
    ok(ms.providers.claude && ms.providers.claude.keySet === true, 'the key survived a container replacement (what a deploy does)');

    // Caddyfiles validate with the real caddy
    const caddyImg = 'caddy:2-alpine';
    const pull = docker(['pull', '-q', caddyImg], { timeout: 180_000 });
    if (pull.status !== 0 && docker(['image', 'inspect', caddyImg]).status !== 0) { console.log('  SKIP caddy validation: ' + caddyImg + ' not available'); skipped++; }
    else {
      const caddy = (file, env) => docker(['run', '--rm', '--network', 'none', '-e', 'SITE_ADDRESS=:80', ...env, '-v', D('caddy') + ':/etc/caddy:ro', caddyImg, 'caddy', 'validate', '--config', '/etc/caddy/' + file, '--adapter', 'caddyfile'], { timeout: 90_000 });
      ok(caddy('Caddyfile.on', ['-e', 'BASIC_AUTH_USER=owner', '-e', 'BASIC_AUTH_HASH=$2a$14$aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa']).status === 0, 'caddy validates Caddyfile.on');
      ok(caddy('Caddyfile.off', []).status === 0, 'caddy validates Caddyfile.off');
      ok(caddy('Caddyfile.on', ['-e', 'BASIC_AUTH_USER=owner', '-e', 'BASIC_AUTH_HASH=']).status !== 0, 'Caddyfile.on with an empty hash does not start (fails closed)');
    }
  } finally { cleanup(); }
}

// compose syntax with the docker CLI alone (no daemon needed)
{
  const v = run('docker', ['compose', 'version']);
  if (v.status === 0) {
    for (const [label, args, env] of [
      ['local.env', ['--env-file', D('local.env')], {}],
      ['.env.example + tls + library', ['--env-file', D('.env.example'), '-f', D('docker-compose.yml'), '-f', D('docker-compose.tls.yml'), '-f', D('docker-compose.library.yml')], { LIBRARY_DIR: tmpdir() }],
    ]) {
      const files = args.includes('-f') ? [] : ['-f', D('docker-compose.yml')];
      const r = run('docker', ['compose', ...args, ...files, 'config', '-q'], { env: { ...process.env, ...env } });
      ok(r.status === 0, 'docker compose config parses (' + label + '): ' + (r.stderr || '').trim());
    }
    const noLib = run('docker', ['compose', '--env-file', D('.env.example'), '-f', D('docker-compose.yml'), '-f', D('docker-compose.library.yml'), 'config', '-q'], { env: { ...process.env, LIBRARY_DIR: '' } });
    ok(noLib.status !== 0, 'the library file refuses to apply without LIBRARY_DIR');
    const pgArgs = ['compose', '--env-file', D('.env.example'), '-f', D('docker-compose.yml'), '-f', D('docker-compose.postgres.yml')];
    const pgOk = run('docker', [...pgArgs, 'config', '--format', 'json'], { env: { ...process.env, POSTGRES_PASSWORD: 'abcdef0123456789abcdef', DATABASE_URL: '' } });
    let pgCfg = null; try { pgCfg = JSON.parse(pgOk.stdout); } catch { /* reported below */ }
    ok(pgOk.status === 0 && pgCfg && pgCfg.services.postgres && pgCfg.volumes.pgdata, 'docker compose config parses with the postgres file (postgres service, pgdata volume): ' + (pgOk.stderr || '').trim().slice(0, 200));
    ok(pgCfg && pgCfg.services.app.environment.DATABASE_URL === 'postgres://schedmate:abcdef0123456789abcdef@postgres:5432/schedmate' && pgCfg.services.app.depends_on.postgres.condition === 'service_healthy', 'the app gets the bundled database URL and waits for it');
    const pgExt = run('docker', [...pgArgs, 'config', '--format', 'json'], { env: { ...process.env, POSTGRES_PASSWORD: 'abcdef0123456789abcdef', DATABASE_URL: 'postgres://u:p@db.example:5432/x?sslmode=require' } });
    ok(pgExt.status === 0 && JSON.parse(pgExt.stdout).services.app.environment.DATABASE_URL === 'postgres://u:p@db.example:5432/x?sslmode=require', 'a DATABASE_URL in the env file wins over the bundled one');
    const noPg = run('docker', [...pgArgs, 'config', '-q'], { env: { ...process.env, POSTGRES_PASSWORD: '' } });
    ok(noPg.status !== 0, 'the postgres file refuses to apply without POSTGRES_PASSWORD');
  } else { console.log('  SKIP docker compose config: no compose plugin'); skipped++; }
}
console.log(`\ntest:deploy ${n} checks passed${skipped ? ', ' + skipped + ' layer(s) skipped' : ''}`);
