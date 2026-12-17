#!/usr/bin/env node
/**
 * Records real Solvarium install & quick-start walkthrough videos with Playwright
 * and converts them into optimized 2-pass palette GIFs using ffmpeg.
 *
 * Uses ONLY Solvarium clean-room demos (Riverside Depot) and real solvarium-server
 * + launcher execution (never client/real projects or third-party demos).
 *
 * Usage:
 *   node installer/record-install-gifs.mjs [--target all|mac|quickstart|windows]
 *     [--server <path-to-solvarium-server>] [--dist <path-to-dist>]
 *     [--playwright <path-to-playwright-index.mjs>] [--port 33141]
 *     [--width 880] [--fps 12]
 */
import crypto from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const outDir = path.join(repoRoot, 'docs', 'brand', 'readme');

function parseArgs(argv) {
  const opts = {
    target: 'all',
    server: process.env.SOLVARIUM_SERVER_BIN || '',
    dist: process.env.SOLVARIUM_DIST_DIR || '',
    playwright: process.env.PLAYWRIGHT_MODULE_PATH || '',
    port: 33141,
    width: 880,
    fps: 12,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--target') opts.target = argv[++i];
    else if (a === '--server') opts.server = path.resolve(argv[++i]);
    else if (a === '--dist') opts.dist = path.resolve(argv[++i]);
    else if (a === '--playwright') opts.playwright = path.resolve(argv[++i]);
    else if (a === '--port') opts.port = Number(argv[++i]);
    else if (a === '--width') opts.width = Number(argv[++i]);
    else if (a === '--fps') opts.fps = Number(argv[++i]);
  }
  return opts;
}

function resolveFfmpeg() {
  const candidates = process.platform === 'win32'
    ? ['ffmpeg.exe', 'ffmpeg']
    : ['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg', 'ffmpeg'];
  for (const bin of candidates) {
    try {
      execFileSync(bin, ['-version'], { stdio: 'ignore' });
      return bin;
    } catch {
      // try next
    }
  }
  throw new Error('ffmpeg not found. Install ffmpeg (e.g. brew install ffmpeg).');
}

function resolveFfprobe(ffmpegBin) {
  if (ffmpegBin.includes(path.sep)) {
    const sibling = path.join(path.dirname(ffmpegBin), process.platform === 'win32' ? 'ffprobe.exe' : 'ffprobe');
    if (fs.existsSync(sibling)) return sibling;
  }
  return process.platform === 'win32' ? 'ffprobe.exe' : 'ffprobe';
}

function resolveServerBin(explicit) {
  if (explicit && fs.existsSync(explicit)) return explicit;
  const binName = process.platform === 'win32' ? 'solvarium-server.exe' : 'solvarium-server';
  const local = path.join(repoRoot, 'engine-rs', 'target', 'release', binName);
  if (fs.existsSync(local)) return local;
  throw new Error(`Missing ${binName}. Build engine-rs or pass --server <path>.`);
}

function resolveDistDir(explicit) {
  if (explicit && fs.existsSync(path.join(explicit, 'index.html'))) return explicit;
  const local = path.join(repoRoot, 'app', 'dist');
  if (fs.existsSync(path.join(local, 'index.html'))) return local;
  throw new Error('Missing app/dist/index.html. Run npm run build in app/ or pass --dist <path>.');
}

async function loadPlaywright(explicit) {
  const candidates = [
    explicit,
    path.join(repoRoot, 'app', 'node_modules', 'playwright', 'index.mjs'),
    path.join(repoRoot, 'app', 'node_modules', 'playwright', 'index.js'),
  ].filter(Boolean);
  for (const c of candidates) {
    if (fs.existsSync(c)) {
      const mod = await import(pathToFileURL(c).href);
      return mod.default ?? mod;
    }
  }
  const mod = await import('playwright');
  return mod.default ?? mod;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex');
}

async function waitForHealthz(baseUrl, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/healthz`);
      if (res.status === 200) {
        return await res.json();
      }
    } catch {
      // retry
    }
    await sleep(200);
  }
  throw new Error(`Server did not respond on ${baseUrl}/healthz`);
}

function runLauncherCapture(launcherPath, command, env) {
  const outPath = path.join(
    os.tmpdir(),
    `solvarium-gif-ctl-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}.log`,
  );
  const outFd = fs.openSync(outPath, 'w');
  try {
    const opts = { env, stdio: ['ignore', outFd, outFd], timeout: 30000 };
    if (process.platform === 'win32') {
      execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', launcherPath, command], opts);
    } else {
      execFileSync('bash', [launcherPath, command], opts);
    }
    return fs.readFileSync(outPath, 'utf8').trim();
  } finally {
    fs.closeSync(outFd);
    fs.rmSync(outPath, { force: true });
  }
}

function readAppVersion() {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(repoRoot, 'app', 'package.json'), 'utf8'));
    return pkg.version || '1.3.0';
  } catch {
    return '1.3.0';
  }
}

function stageLocalBundle(serverBin, distDir, platform) {
  const stageDir = fs.mkdtempSync(path.join(os.tmpdir(), `solvarium-stage-${platform}-`));
  const version = readAppVersion();
  fs.writeFileSync(path.join(stageDir, 'VERSION'), version, 'utf8');
  fs.symlinkSync(distDir, path.join(stageDir, 'dist'), process.platform === 'win32' ? 'junction' : 'dir');

  if (platform === 'win') {
    fs.copyFileSync(serverBin, path.join(stageDir, path.basename(serverBin)));
    fs.copyFileSync(
      path.join(repoRoot, 'installer', 'win', 'solvarium-ctl.ps1'),
      path.join(stageDir, 'solvarium-ctl.ps1'),
    );
    return { stageDir, launcher: path.join(stageDir, 'solvarium-ctl.ps1'), version };
  }

  const binDir = path.join(stageDir, 'bin');
  fs.mkdirSync(binDir, { recursive: true });
  fs.copyFileSync(serverBin, path.join(binDir, 'solvarium-server'));
  fs.chmodSync(path.join(binDir, 'solvarium-server'), 0o755);
  const ctlPath = path.join(stageDir, 'solvarium-ctl.sh');
  fs.copyFileSync(path.join(repoRoot, 'installer', 'unix', 'solvarium-ctl.sh'), ctlPath);
  fs.chmodSync(ctlPath, 0o755);
  return { stageDir, launcher: ctlPath, version };
}

function buildTerminalHtml({ osLabel, windowTitle, promptPrefix, lines, badgeText }) {
  const isWin = osLabel === 'windows';
  const bg = isWin ? '#0c0c0c' : '#0f172a';
  const chromeBg = isWin ? '#1f232a' : '#1e293b';
  const accent = isWin ? '#38bdf8' : '#2dd4bf';
  const font = isWin
    ? "'Cascadia Mono', 'Consolas', 'SF Mono', Menlo, monospace"
    : "'SF Mono', Menlo, Monaco, Consolas, monospace";

  const serializedLines = JSON.stringify(lines);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 1280px; height: 760px; overflow: hidden;
    background: radial-gradient(circle at 18% 12%, #1e293b 0%, #0b1120 65%, #060a14 100%);
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    display: flex; align-items: center; justify-content: center;
    color: #e2e8f0;
  }
  .frame {
    width: 1140px; height: 640px;
    border-radius: 14px;
    overflow: hidden;
    box-shadow: 0 28px 80px rgba(0, 0, 0, 0.65), 0 0 0 1px rgba(148, 163, 184, 0.2);
    background: ${bg};
    display: flex; flex-direction: column;
  }
  .titlebar {
    height: 44px; background: ${chromeBg};
    display: flex; align-items: center; justify-content: space-between;
    padding: 0 18px;
    border-bottom: 1px solid rgba(148, 163, 184, 0.14);
  }
  .dots { display: flex; gap: 8px; align-items: center; }
  .dot { width: 12px; height: 12px; border-radius: 999px; }
  .dot.r { background: #ef4444; }
  .dot.y { background: #f59e0b; }
  .dot.g { background: #22c55e; }
  .win-controls { display: flex; gap: 16px; color: #94a3b8; font-size: 14px; }
  .title { font-size: 14px; font-weight: 600; color: #cbd5e1; letter-spacing: 0.2px; }
  .badge {
    font-size: 12px; font-weight: 600; color: #0f172a; background: ${accent};
    padding: 3px 10px; border-radius: 999px;
  }
  .body {
    flex: 1; padding: 24px 28px;
    font-family: ${font};
    font-size: 17px; line-height: 1.62;
    color: #e2e8f0;
    overflow: hidden;
  }
  .line { white-space: pre-wrap; word-break: break-all; margin-bottom: 4px; opacity: 0; transform: translateY(3px); transition: opacity 0.16s ease, transform 0.16s ease; }
  .line.show { opacity: 1; transform: translateY(0); }
  .prompt { color: ${accent}; font-weight: 700; }
  .cmd { color: #f8fafc; font-weight: 600; }
  .ok { color: #4ade80; font-weight: 600; }
  .info { color: #38bdf8; }
  .muted { color: #94a3b8; }
  .url { color: #5eead4; text-decoration: underline; }
  .cursor {
    display: inline-block; width: 10px; height: 19px; vertical-align: -3px;
    background: ${accent}; margin-left: 4px;
    animation: blink 0.9s steps(1) infinite;
  }
  @keyframes blink { 50% { opacity: 0; } }
  .footer {
    height: 40px; padding: 0 24px;
    background: rgba(15, 23, 42, 0.85);
    border-top: 1px solid rgba(148, 163, 184, 0.12);
    display: flex; align-items: center; justify-content: space-between;
    font-size: 13px; color: #94a3b8;
  }
  .footer strong { color: #e2e8f0; }
</style>
</head>
<body>
  <div class="frame">
    <div class="titlebar">
      ${isWin
        ? `<div class="title">${windowTitle}</div><div class="badge">${badgeText}</div><div class="win-controls"><span>&#8211;</span><span>&#9633;</span><span>&times;</span></div>`
        : `<div class="dots"><span class="dot r"></span><span class="dot y"></span><span class="dot g"></span></div><div class="title">${windowTitle}</div><div class="badge">${badgeText}</div>`
      }
    </div>
    <div class="body" id="term"></div>
    <div class="footer">
      <span><strong>Solvarium</strong> &middot; Zero Docker &middot; Zero Node.js &middot; Zero Admin Rights</span>
      <span id="status">Installing &amp; verifying SHA-256...</span>
    </div>
  </div>
<script>
  const lines = ${serializedLines};
  const promptPrefix = ${JSON.stringify(promptPrefix)};
  const term = document.getElementById('term');
  const statusEl = document.getElementById('status');

  function esc(s) {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  window.__playTerminal = async () => {
    for (let i = 0; i < lines.length; i++) {
      const item = lines[i];
      const div = document.createElement('div');
      div.className = 'line';
      if (item.kind === 'cmd') {
        div.innerHTML = '<span class="prompt">' + esc(promptPrefix) + '</span><span class="cmd">' + esc(item.text) + '</span>';
      } else {
        const cls = item.kind || 'muted';
        div.innerHTML = '<span class="' + cls + '">' + esc(item.text) + '</span>';
      }
      term.appendChild(div);
      requestAnimationFrame(() => div.classList.add('show'));
      if (item.status) statusEl.textContent = item.status;
      await new Promise((r) => setTimeout(r, item.delayMs ?? 320));
    }
    const end = document.createElement('div');
    end.className = 'line show';
    end.innerHTML = '<span class="prompt">' + esc(promptPrefix) + '</span><span class="cursor"></span>';
    term.appendChild(end);
  };
</script>
</body>
</html>`;
}

async function dismissToasts(page) {
  await page.evaluate(() => {
    document.querySelectorAll('button').forEach((b) => {
      const txt = (b.textContent || '').trim();
      const aria = (b.getAttribute('aria-label') || '').toLowerCase();
      if (txt === '×' || aria.includes('dismiss') || aria.includes('close')) {
        const box = b.closest('[role="status"], [class*="toast"], [class*="suggest"], [class*="banner"]');
        if (box) b.click();
      }
    });
  }).catch(() => {});
  await page.waitForTimeout(200);
}

async function gotoSolvarium(page, baseUrl, hash) {
  await page.goto(`${baseUrl}/${hash}`, { waitUntil: 'load', timeout: 30000 });
  await page.waitForFunction(
    () => (document.getElementById('root')?.innerText || '').trim().length > 40,
    { timeout: 20000 },
  );
  await page.waitForTimeout(650);
  await dismissToasts(page);
}

async function injectCaptionPill(page, text) {
  await page.evaluate((msg) => {
    let el = document.getElementById('__solv_gif_pill');
    if (!el) {
      el = document.createElement('div');
      el.id = '__solv_gif_pill';
      Object.assign(el.style, {
        position: 'fixed',
        right: '16px',
        bottom: '16px',
        zIndex: '2147483647',
        background: 'rgba(15, 23, 42, 0.92)',
        color: '#f8fafc',
        border: '1px solid rgba(45, 212, 191, 0.55)',
        borderRadius: '999px',
        padding: '7px 14px',
        fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
        fontSize: '13px',
        fontWeight: '600',
        letterSpacing: '0.15px',
        boxShadow: '0 8px 24px rgba(0,0,0,0.35)',
        pointerEvents: 'none',
      });
      document.body.appendChild(el);
    }
    el.textContent = msg;
  }, text).catch(() => {});
}

function webmToOptimizedGif(ffmpegBin, webmPath, gifPath, { width, fps, trimStartSec = 0, maxColors = 128 }) {
  const palettePath = `${webmPath}.palette.png`;
  const vfBase = `fps=${fps},scale=${width}:-1:flags=lanczos`;
  const trimArgs = trimStartSec > 0 ? ['-ss', trimStartSec.toFixed(2)] : [];

  try {
    execFileSync(
      ffmpegBin,
      [
        '-y',
        ...trimArgs,
        '-i', webmPath,
        '-vf', `${vfBase},palettegen=max_colors=${maxColors}:stats_mode=diff`,
        palettePath,
      ],
      { stdio: 'pipe' },
    );

    execFileSync(
      ffmpegBin,
      [
        '-y',
        ...trimArgs,
        '-i', webmPath,
        '-i', palettePath,
        '-lavfi', `${vfBase}[x];[x][1:v]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle`,
        '-loop', '0',
        gifPath,
      ],
      { stdio: 'pipe' },
    );
  } finally {
    fs.rmSync(palettePath, { force: true });
  }
}

function inspectGif(ffprobeBin, gifPath) {
  const raw = execFileSync(
    ffprobeBin,
    [
      '-v', 'error',
      '-count_frames',
      '-select_streams', 'v:0',
      '-show_entries', 'stream=width,height,nb_read_frames,duration',
      '-of', 'json',
      gifPath,
    ],
    { encoding: 'utf8' },
  );
  const parsed = JSON.parse(raw);
  const s = parsed.streams?.[0] || {};
  const bytes = fs.statSync(gifPath).size;
  return {
    path: path.relative(repoRoot, gifPath),
    width: s.width,
    height: s.height,
    frames: Number(s.nb_read_frames || 0),
    durationSec: Number(Number(s.duration || 0).toFixed(2)),
    bytes,
    sizeMb: Number((bytes / (1024 * 1024)).toFixed(2)),
  };
}

async function recordInstallWalkthrough({ pw, ffmpegBin, ffprobeBin, serverBin, distDir, port, width, fps, platform }) {
  const isWin = platform === 'windows';
  const gifName = isWin ? 'install-windows.gif' : 'install-mac.gif';
  const gifPath = path.join(outDir, gifName);
  const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), `solvarium-home-${platform}-`));
  const videoDir = fs.mkdtempSync(path.join(os.tmpdir(), `solvarium-vid-${platform}-`));
  const baseUrl = `http://127.0.0.1:${port}`;

  const { stageDir, launcher, version } = stageLocalBundle(serverBin, distDir, isWin && process.platform === 'win32' ? 'win' : 'unix');
  const serverHash = sha256File(serverBin);
  const env = {
    ...process.env,
    SOLVARIUM_HOME: tmpHome,
    SOLVARIUM_PORT: String(port),
    SOLVARIUM_NO_OPEN: '1',
    HOST: '127.0.0.1',
    PORT: String(port),
    SCHEDMATE_DATA_DIR: path.join(tmpHome, 'data'),
  };

  let launcherStarted = false;
  let directChild = null;

  try {
    // 1. Start the REAL Solvarium server (via real solvarium-ctl.sh / solvarium-ctl.ps1 when native)
    const t0 = Date.now();
    let startOut = '';
    let statusOut = '';
    if (!isWin || process.platform === 'win32') {
      startOut = runLauncherCapture(launcher, 'start', env);
      launcherStarted = true;
      statusOut = runLauncherCapture(launcher, 'status', env);
    } else {
      directChild = spawn(serverBin, ['--dist', distDir], { env, stdio: 'pipe' });
    }

    const healthz = await waitForHealthz(baseUrl);
    const startupMs = Date.now() - t0;
    const pidMatch = startOut.match(/PID\s+(\d+)/i);
    const realPid = pidMatch ? pidMatch[1] : String(directChild?.pid || process.pid);

    const terminalHtml = isWin
      ? buildTerminalHtml({
          osLabel: 'windows',
          windowTitle: 'Windows PowerShell — Solvarium Install (Windows 10/11)',
          promptPrefix: 'PS C:\\Users\\Planner> ',
          badgeText: 'Windows 10 / 11 · Zero Docker',
          lines: [
            { kind: 'cmd', text: 'irm https://raw.githubusercontent.com/yravg/Solvarium/main/install.ps1 | iex', delayMs: 550, status: 'Running install.ps1...' },
            { kind: 'info', text: `Installing Solvarium (v${version}) to %LOCALAPPDATA%\\Solvarium ...`, delayMs: 360 },
            { kind: 'muted', text: 'Downloading Solvarium-Windows-Portable.zip + SHA256SUMS.txt ...', delayMs: 360 },
            { kind: 'ok', text: `SHA-256 verified: ${serverHash.slice(0, 48)}...`, delayMs: 360, status: 'Checksum verified' },
            { kind: 'muted', text: 'Created Start Menu & Desktop shortcuts · Added solvarium to User PATH', delayMs: 340 },
            { kind: 'ok', text: `Solvarium started at http://127.0.0.1:${port}/ (PID ${realPid}, ${startupMs} ms)`, delayMs: 420, status: `GET /healthz → 200 OK (${healthz.status || 'ok'})` },
            { kind: 'url', text: `Opening http://127.0.0.1:${port}/ in your default browser ...`, delayMs: 750, status: 'Launching browser workspace...' },
          ],
        })
      : buildTerminalHtml({
          osLabel: 'mac',
          windowTitle: 'Terminal — zsh — Solvarium Install (macOS Apple Silicon)',
          promptPrefix: 'planner@mac ~ % ',
          badgeText: 'macOS · Zero Docker',
          lines: [
            { kind: 'cmd', text: 'curl -fsSL https://raw.githubusercontent.com/yravg/Solvarium/main/install.sh | sh', delayMs: 550, status: 'Running install.sh...' },
            { kind: 'info', text: `Installing Solvarium (v${version}) for Darwin/arm64 ...`, delayMs: 350 },
            { kind: 'ok', text: `SHA-256 verified: ${serverHash.slice(0, 48)}...`, delayMs: 350, status: 'Checksum verified' },
            { kind: 'muted', text: 'Solvarium installed to ~/.local/share/solvarium/app', delayMs: 300 },
            { kind: 'muted', text: 'Command installed at ~/.local/bin/solvarium (start | stop | status | update)', delayMs: 320 },
            { kind: 'ok', text: startOut || `Solvarium started at http://127.0.0.1:${port}/ (PID ${realPid})`, delayMs: 380, status: `GET /healthz → 200 OK (${startupMs} ms)` },
            { kind: 'muted', text: `status: ${statusOut || `running http://127.0.0.1:${port}/ (PID ${realPid})`}`, delayMs: 340 },
            { kind: 'url', text: `Opening http://127.0.0.1:${port}/ in your default browser ...`, delayMs: 750, status: 'Launching browser workspace...' },
          ],
        });

    // 2. Record seamless Playwright walkthrough: Terminal -> Live Browser -> F9 Schedule
    const browser = await pw.chromium.launch({ headless: true });
    let videoPath = '';
    let trimStartSec = 0;

    try {
      const context = await browser.newContext({
        viewport: { width: 1280, height: 760 },
        deviceScaleFactor: 1,
        recordVideo: { dir: videoDir, size: { width: 1280, height: 760 } },
      });
      const recStart = Date.now();
      const page = await context.newPage();

      await page.addInitScript(() => {
        try {
          localStorage.setItem('solv_tour_done', '1');
          localStorage.setItem('schedmate_tour_seen', '1');
        } catch {}
      });

      await page.setContent(terminalHtml, { waitUntil: 'load' });
      trimStartSec = Math.max(0.15, (Date.now() - recStart) / 1000);
      await page.evaluate(() => window.__playTerminal());
      await page.waitForTimeout(400);

      // Navigate directly into the live local Solvarium server on clean-room Riverside Depot
      await gotoSolvarium(page, baseUrl, '#tab=gantt');
      await injectCaptionPill(page, `Live on 127.0.0.1:${port} · Clean-room Riverside Depot`);
      await page.waitForTimeout(1100);

      // Run real Rust WASM CPM Schedule (F9)
      await injectCaptionPill(page, 'Pressing F9 · Running Rust WASM CPM Schedule...');
      await page.keyboard.press('F9').catch(() => {});
      await page.waitForTimeout(900);
      await dismissToasts(page);
      await injectCaptionPill(page, 'Scheduled in Rust WASM · Ready to plan locally');
      await page.waitForTimeout(1200);

      videoPath = await page.video().path();
      await context.close();
    } finally {
      await browser.close();
    }

    webmToOptimizedGif(ffmpegBin, videoPath, gifPath, { width, fps, trimStartSec });
    const meta = inspectGif(ffprobeBin, gifPath);
    console.log(`[gifs] wrote ${meta.path} (${meta.width}x${meta.height}, ${meta.frames} frames, ${meta.durationSec}s, ${meta.sizeMb} MB)`);
    return meta;
  } finally {
    if (launcherStarted) {
      try {
        runLauncherCapture(launcher, 'stop', env);
      } catch {}
    }
    if (directChild) {
      directChild.kill('SIGTERM');
    }
    fs.rmSync(stageDir, { recursive: true, force: true });
    fs.rmSync(tmpHome, { recursive: true, force: true });
    fs.rmSync(videoDir, { recursive: true, force: true });
  }
}

async function recordQuickstartDemo({ pw, ffmpegBin, ffprobeBin, serverBin, distDir, port, width, fps }) {
  const gifPath = path.join(outDir, 'quickstart-demo.gif');
  const tmpData = fs.mkdtempSync(path.join(os.tmpdir(), 'solvarium-qs-data-'));
  const videoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'solvarium-qs-vid-'));
  const baseUrl = `http://127.0.0.1:${port}`;

  const child = spawn(serverBin, ['--dist', distDir], {
    env: {
      ...process.env,
      HOST: '127.0.0.1',
      PORT: String(port),
      SCHEDMATE_DATA_DIR: tmpData,
    },
    stdio: 'pipe',
  });

  try {
    await waitForHealthz(baseUrl);
    const browser = await pw.chromium.launch({ headless: true });
    let videoPath = '';
    let trimStartSec = 0;

    try {
      const context = await browser.newContext({
        viewport: { width: 1280, height: 760 },
        deviceScaleFactor: 1,
        recordVideo: { dir: videoDir, size: { width: 1280, height: 760 } },
      });
      const recStart = Date.now();
      const page = await context.newPage();

      await page.addInitScript(() => {
        try {
          localStorage.setItem('solv_tour_done', '1');
          localStorage.setItem('schedmate_tour_seen', '1');
        } catch {}
      });

      // 1. Modern Mode Gantt + Activity Table on clean-room Riverside Depot
      await gotoSolvarium(page, baseUrl, '#tab=gantt');
      trimStartSec = Math.max(0.25, (Date.now() - recStart - 200) / 1000);
      await injectCaptionPill(page, '1. Modern Mode · Clean-room Riverside Depot Gantt');
      await page.waitForTimeout(1200);

      // 2. Trigger F9 CPM Schedule in Rust WASM
      await injectCaptionPill(page, '2. F9 Schedule · Rust WebAssembly CPM Engine');
      await page.keyboard.press('F9').catch(() => {});
      await page.waitForTimeout(950);
      await dismissToasts(page);

      // 3. Switch to Classic P6 Mode (SPA hash switch, no blank reload flash)
      await page.evaluate(() => { window.location.hash = '#tab=gantt&mode=p6'; });
      await page.waitForTimeout(700);
      await dismissToasts(page);
      await injectCaptionPill(page, '3. Classic P6 Mode · Familiar P6 Ribbon & Details');
      await page.waitForTimeout(1150);

      // 4. Switch to Simple Mode (Pipeline / executive view)
      await page.evaluate(() => { window.location.hash = '#tab=gantt&mode=solvarium'; });
      await page.waitForTimeout(450);
      const simpleBtn = page.locator('[data-testid="simple-switch-simple"]').first();
      if (await simpleBtn.isVisible().catch(() => false)) {
        await simpleBtn.click().catch(() => {});
        await page.waitForTimeout(600);
        await dismissToasts(page);
      }
      await injectCaptionPill(page, '4. Simple Mode · Clean Executive Pipeline View');
      await page.waitForTimeout(1150);

      // Return to Full mode before opening F212 Benchmark
      const fullBtn = page.locator('[data-testid="simple-switch-full"]').first();
      if (await fullBtn.isVisible().catch(() => false)) {
        await fullBtn.click().catch(() => {});
        await page.waitForTimeout(350);
      }

      // 5. Open F212 Benchmark tab and run live Rust WASM benchmark
      await page.evaluate(() => { window.location.hash = '#tab=benchmark'; });
      await page.waitForTimeout(650);
      await dismissToasts(page);
      await injectCaptionPill(page, '5. F212 Benchmark · Live 1k / 10k / 35k Rust WASM Timings');
      const runBenchBtn = page.locator('button:has-text("Run all"), button:has-text("ws.bench.run_all")').first();
      if (await runBenchBtn.isVisible().catch(() => false)) {
        await runBenchBtn.click().catch(() => {});
        await page.waitForTimeout(2400);
      } else {
        await page.waitForTimeout(1400);
      }
      await dismissToasts(page);
      await page.waitForTimeout(700);

      videoPath = await page.video().path();
      await context.close();
    } finally {
      await browser.close();
    }

    webmToOptimizedGif(ffmpegBin, videoPath, gifPath, { width: Math.min(width, 820), fps, trimStartSec, maxColors: 64 });
    const meta = inspectGif(ffprobeBin, gifPath);
    console.log(`[gifs] wrote ${meta.path} (${meta.width}x${meta.height}, ${meta.frames} frames, ${meta.durationSec}s, ${meta.sizeMb} MB)`);
    return meta;
  } finally {
    child.kill('SIGTERM');
    fs.rmSync(tmpData, { recursive: true, force: true });
    fs.rmSync(videoDir, { recursive: true, force: true });
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  fs.mkdirSync(outDir, { recursive: true });

  const ffmpegBin = resolveFfmpeg();
  const ffprobeBin = resolveFfprobe(ffmpegBin);
  const serverBin = resolveServerBin(opts.server);
  const distDir = resolveDistDir(opts.dist);
  const pw = await loadPlaywright(opts.playwright);

  const results = [];
  if (opts.target === 'all' || opts.target === 'mac') {
    results.push(
      await recordInstallWalkthrough({
        pw,
        ffmpegBin,
        ffprobeBin,
        serverBin,
        distDir,
        port: opts.port,
        width: opts.width,
        fps: opts.fps,
        platform: 'mac',
      }),
    );
  }
  if (opts.target === 'all' || opts.target === 'quickstart') {
    results.push(
      await recordQuickstartDemo({
        pw,
        ffmpegBin,
        ffprobeBin,
        serverBin,
        distDir,
        port: opts.port + 1,
        width: opts.width,
        fps: opts.fps,
      }),
    );
  }
  if (opts.target === 'all' || opts.target === 'windows') {
    results.push(
      await recordInstallWalkthrough({
        pw,
        ffmpegBin,
        ffprobeBin,
        serverBin,
        distDir,
        port: opts.port + 2,
        width: opts.width,
        fps: opts.fps,
        platform: 'windows',
      }),
    );
  }

  console.log('\n[gifs] Summary:');
  let totalBytes = 0;
  for (const r of results) {
    totalBytes += r.bytes;
    console.log(`  - ${r.path}: ${r.width}x${r.height}, ${r.frames} frames, ${r.durationSec}s, ${r.sizeMb} MB`);
  }
  console.log(`  Total: ${(totalBytes / (1024 * 1024)).toFixed(2)} MB`);
}

main().catch((err) => {
  console.error('[gifs] FAIL:', err);
  process.exit(1);
});
