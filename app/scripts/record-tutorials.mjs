// Real-app tutorial videos from the tutorial manifest (app/src/tutorials/README.md). Each run is also an end-to-end check of the workflow.
//   node scripts/record-tutorials.mjs [url] [--ids UPDATE-02,PLAN-01] [--cluster PLAN] [--manifest file] [--out DIR] [--no-video] [--check-only]
// url defaults to UI_URL or http://127.0.0.1:33033. --no-video: same pacing, no recording. --check-only: no recording, no cards, no pacing (fast check).
// Out (default qa-artifacts/tutorials, gitignored): videos/<rank>-<id>.mp4 + .jpg poster (a failed run is <rank>-<id>.FAILED.mp4, not in the
// index), shots/<rank>-<id>.png, report.json, report.md, index.html. Needs ffmpeg on PATH for the mp4s.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';
import { loadManifest } from './test-tutorial-manifest.mjs';

const argv = process.argv.slice(2), opt = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
const URL = argv[0] && !argv[0].startsWith('--') ? argv[0] : process.env.UI_URL || 'http://127.0.0.1:33033';
const OUT = path.resolve(opt('--out') || 'qa-artifacts/tutorials'), CHECK = argv.includes('--check-only'), VIDEO = !CHECK && !argv.includes('--no-video');
const ids = opt('--ids') ? opt('--ids').split(',') : null, cluster = opt('--cluster');
const PUB = path.resolve('public'), VW = { width: 1440, height: 900 };
const entries = loadManifest(opt('--manifest')).filter(e => (!ids || ids.includes(e.id)) && (!cluster || e.cluster === cluster)).sort((a, b) => a.rank - b.rank);
for (const d of ['videos', 'shots', 'raw']) fs.mkdirSync(path.join(OUT, d), { recursive: true });

const T = (id) => `[data-testid="${id}"]`, pause = (pg, ms) => CHECK ? null : pg.waitForTimeout(ms);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// the viewer layer: cursor dot (follows real mouse moves), caption lower-third, title / end card. Lives in the page, pointer-events none.
const OVERLAY = () => {
  const mount = () => {
    if (document.getElementById('tut-layer')) return;
    const l = document.createElement('div'); l.id = 'tut-layer';
    l.innerHTML = `<style>
      #tut-layer{position:fixed;inset:0;pointer-events:none;z-index:2147483647;font:15px/1.4 system-ui,-apple-system,"Segoe UI",sans-serif}
      #tut-dot{position:fixed;left:-40px;top:-40px;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;background:rgba(255,196,0,.55);border:2px solid #d48a00;box-shadow:0 0 0 6px rgba(255,196,0,.18);transition:transform .12s}
      #tut-dot.down{transform:scale(.7)}
      #tut-cap{position:fixed;left:24px;bottom:44px;max-width:360px;padding:12px 16px 12px 14px;border-left:4px solid #d48a00;border-radius:8px;background:rgba(20,24,32,.9);color:#fff;box-shadow:0 6px 24px rgba(0,0,0,.25);opacity:0;transition:opacity .25s}
      #tut-cap.on{opacity:1} #tut-cap small{display:block;color:#c9cfdb;font-size:12px;margin-bottom:3px} #tut-cap b{font-size:17px;font-weight:600}
      #tut-card{position:fixed;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;background:#101521;color:#fff;text-align:center;padding:0 15%;opacity:0;transition:opacity .35s}
      #tut-card.on{opacity:1} #tut-card.on~#tut-dot{display:none} #tut-card h1{font-size:40px;margin:0;font-weight:650;line-height:1.2} #tut-card p{margin:0;font-size:20px;color:#c9cfdb} #tut-card small{font-size:14px;color:#8d96a8;letter-spacing:.04em}
    </style><div id="tut-cap"><small></small><b></b></div><div id="tut-card"></div><div id="tut-dot"></div>`;
    document.documentElement.appendChild(l);
    const dot = l.querySelector('#tut-dot');
    addEventListener('mousemove', e => { dot.style.left = e.clientX + 'px'; dot.style.top = e.clientY + 'px'; }, true);
    addEventListener('mousedown', () => dot.classList.add('down'), true); addEventListener('mouseup', () => dot.classList.remove('down'), true);
  };
  window.__tut = {
    caption(small, text) { mount(); const c = document.getElementById('tut-cap'); c.querySelector('small').textContent = small; c.querySelector('b').textContent = text; c.classList.toggle('on', !!text); },
    card(html) { mount(); const c = document.getElementById('tut-card'); if (html) c.innerHTML = html; c.classList.toggle('on', !!html); },
  };
  if (document.documentElement) mount(); else addEventListener('DOMContentLoaded', mount);
};

// the replies in the Home thread (messages that are not the user's): the newest one, or all of them (an Accept adds a confirmation
// after the proposal, so the expects are checked on every reply of the workflow). Without the parts that echo the question or suggest
// next questions (plan, tool row, trace, thinking, scope chips, follow-ups), so an expect cannot match the prompt itself.
const replies = (pg, all = false) => pg.evaluate((all) => {
  const ms = [...document.querySelectorAll('[data-testid="home-thread"] .ag-msg')].filter(x => !x.querySelector('.ag-q'));
  return (all ? ms : ms.slice(-1)).map(m => {
    const c = m.cloneNode(true);
    c.querySelectorAll('[data-testid=agr-plan],[data-testid=agr-tool],[data-testid=agr-trace],[data-testid=agr-think],.agr-sc,.agr-fl').forEach(x => x.remove());
    c.querySelectorAll('div,p,li,tr,section').forEach(x => x.append('\n'));
    return c.textContent.replace(/\n\s*\n+/g, '\n').trim();
  }).join('\n');
}, all);

async function moveTo(pg, loc) {
  await loc.scrollIntoViewIfNeeded({ timeout: 10000 });
  const b = await loc.boundingBox(); if (!b) throw new Error('not visible');
  if (!CHECK) await pg.mouse.move(b.x + Math.min(b.width / 2, 60), b.y + b.height / 2, { steps: 25 });
}
async function click(pg, sel) {
  const loc = pg.locator(sel).filter({ visible: true }).last();
  await loc.waitFor({ state: 'visible', timeout: 15000 }); await moveTo(pg, loc);
  await pause(pg, 250); await loc.click();
}
// DOM signals only (window.__wsApp is dev-only), so the recorder runs on the dev server and on a built preview alike
const tab = (pg) => pg.evaluate(() => new URLSearchParams(location.hash.slice(1)).get('tab'));
const busy = (pg) => pg.evaluate(() => !!document.querySelector('[data-testid="home-cmp-stop"], [data-testid="agent-busy"]'));
async function home(pg) {
  if (await tab(pg) !== 'home') await click(pg, T('hdr-group-home'));
  await pg.waitForSelector(T('home-cmp-text'), { timeout: 15000 });
}

const STEP = {
  home,
  async project(pg, s) {
    if (s.name === 'none' || s.name === 'file') return;
    const key = { construction: 'construction', road: 'demo-project' }[s.name]; if (!key) throw new Error('unknown project ' + s.name);
    const was = await tab(pg);
    await click(pg, T('switcher')); await pause(pg, 400); await click(pg, T('switch-' + key));
    await pg.waitForSelector(T('switch-menu'), { state: 'detached', timeout: 60000 }); await pg.waitForTimeout(1500);
    if (was === 'home') await home(pg); // switching may leave Home; the tutorial stays where it was
  },
  async drop(pg, s) {
    const zone = pg.locator(T('home-drop')).first();
    if (await zone.isVisible().catch(() => false)) await moveTo(pg, zone);
    await pg.locator(T('home-drop') + ' input[type=file]').first().setInputFiles(s.files.map(f => path.join(PUB, f)));
    await pg.waitForTimeout(1200);
  },
  async type(pg, s) {
    const box = pg.locator(T('home-cmp-text')).filter({ visible: true }).last();
    await box.waitFor({ timeout: 15000 }); await moveTo(pg, box); await box.click();
    await pg.keyboard.type(s.text, { delay: CHECK ? 0 : 35 });
  },
  async send(pg) { await click(pg, T('home-cmp-send')); await pg.waitForSelector(T('home-thread'), { timeout: 15000 }); },
  async wait(pg, s, ctx) {
    const re = new RegExp(s.match, 'i'), end = Date.now() + (s.timeout || 30000);
    for (;;) {
      ctx.reply = await replies(pg);
      if (re.test(ctx.reply) && !(await busy(pg))) break;
      if (Date.now() > end) throw new Error('no reply matching /' + s.match + '/ in ' + (s.timeout || 30000) + ' ms');
      await pg.waitForTimeout(400);
    }
    await pg.waitForTimeout(600); ctx.reply = await replies(pg);
    // the thread follows the tail of a long answer: bring its top back so the viewer reads the headline
    if (!CHECK) for (const ms of [0, 700]) { await pg.waitForTimeout(ms); await pg.evaluate(() => { const m = [...document.querySelectorAll('[data-testid="home-thread"] .ag-msg')].pop(); if (m) (m.querySelector('[data-testid="agr-answer"]') || m).scrollIntoView({ block: 'start' }); }); }
  },
  async click(pg, s) {
    const id = { accept: 'agent-accept', reject: 'agent-reject' }[s.target] || s.target;
    await click(pg, T(id)); await pg.waitForTimeout(1000);
  },
  async open(pg, s) {
    await pg.evaluate((h) => { location.hash = h; }, s.hash);
    await pg.waitForTimeout(1500);
  },
  async note() {},
};

// report.json and report.md are rewritten after every entry so a long run that stops keeps what it did; index.html only at the end
// (Vite reloads every open page when an .html file under app/ changes, the page being recorded included)
function writeReports(final) {
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(results, null, 2));
  const cell = (s) => String(s).replace(/\|/g, '\\|').replace(/\n/g, ' ');
  fs.writeFileSync(path.join(OUT, 'report.md'), `# Tutorial run ${new Date().toISOString().slice(0, 16)} · ${URL}\n\n${results.filter(r => r.ok).length} / ${results.length} ok\n\n| Rank | Id | Title | Ok | Why |\n|---|---|---|---|---|\n` +
    results.map(r => `| ${r.rank} | ${r.id} | ${cell(r.title)} | ${r.ok ? 'yes' : 'no'} | ${cell(r.why + (r.pageErrors.length ? ' (page errors: ' + r.pageErrors.length + ')' : ''))} |`).join('\n') + '\n');
  if (!final) return;
  const groups = [...new Set(results.map(r => r.cluster))];
  fs.writeFileSync(path.join(OUT, 'index.html'), `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Solvarium tutorials</title>
  <style>body{font:15px/1.45 system-ui,sans-serif;margin:24px;background:#f6f7f9;color:#1b2230}h2{margin:28px 0 10px}.g{display:grid;grid-template-columns:repeat(auto-fill,minmax(340px,1fr));gap:16px}
  .c{background:#fff;border-radius:10px;padding:10px;box-shadow:0 1px 3px rgba(0,0,0,.12)}video{width:100%;border-radius:6px;background:#101521}.m{color:#5b6475;font-size:13px}.bad{color:#a32020}</style>
  <h1>Solvarium tutorials</h1><p class="m">${results.filter(r => r.ok).length} of ${results.length} recorded workflows work end to end. Run ${esc(new Date().toISOString().slice(0, 16))}.</p>
  ${groups.map(g => `<h2>${esc(g)}</h2><div class="g">${results.filter(r => r.cluster === g).map(r => r.ok ? `<div class="c">${r.video ? `<video controls preload="none" src="${esc(r.video)}" poster="${esc(r.video.replace(/\.mp4$/, '.jpg'))}"></video>` : ''}<b>#${r.rank} ${esc(r.title)}</b><div class="m">${esc(r.id)} · ${esc(r.persona)} · works</div></div>`
    : `<div class="c"><b>#${r.rank} ${esc(r.title)}</b><div class="m">${esc(r.id)} · ${esc(r.persona)}</div><div class="m bad">Not working yet: ${esc(r.why)}</div></div>`).join('')}</div>`).join('\n')}\n`);
}

const b = await chromium.launch(), results = [];
// a stopped run (Ctrl+C, kill) still leaves its reports and the gallery of what it recorded
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { writeReports(true); process.exit(1); });
for (const e of entries) {
  const t0 = Date.now(), name = e.rank + '-' + e.id, r = { id: e.id, rank: e.rank, title: e.title, persona: e.persona, cluster: e.cluster, ok: false, failedStep: null, why: '', missing: [], reply: '', consoleErrors: [], pageErrors: [], secs: 0, video: null };
  const ctx = await b.newContext({ viewport: VW, ...(VIDEO ? { recordVideo: { dir: path.join(OUT, 'raw'), size: VW } } : {}) });
  await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
  if (!CHECK) await ctx.addInitScript(OVERLAY);
  // the dev proxy may reach a running accounts API (sign-in page); a tutorial runs the app in local mode, as with no accounts API
  await ctx.route('**/api/auth/me', rt => rt.fulfill({ status: 502, body: '' }));
  // seconds from page creation: the card is up at `on`, the app is ready at `ready`; the video drops [0, on) and the boot wait in between
  const pg = await ctx.newPage(), run = { reply: '' }, tp = Date.now(), at = { on: 0, ready: 0 }, now = () => (Date.now() - tp) / 1000;
  pg.on('console', m => { if (m.type() === 'error' && !/\/api\/auth\/me$/.test(m.location().url)) r.consoleErrors.push(m.text().slice(0, 300)); });
  pg.on('pageerror', x => r.pageErrors.push(x.message.slice(0, 300)));
  const card = (html) => CHECK ? null : pg.evaluate((h) => window.__tut.card(h), html);
  const cap = (s, t) => CHECK ? null : pg.evaluate(([a, z]) => window.__tut.caption(a, z), [s, t]);
  try {
    const title = `<small>SOLVARIUM TUTORIAL · ${esc(e.id)}</small><h1>${esc(e.title)}</h1><p>${esc(e.persona)}</p>`;
    // the video starts on the title card: paint it on the blank page first, then again on the app page while it loads
    if (!CHECK) { await pg.setContent('<body style="margin:0;background:#101521"></body>'); await pg.evaluate(OVERLAY); await card(title); at.on = now(); }
    await pg.goto(URL + '/', { waitUntil: 'commit', timeout: 60000 }); await card(title); // the ready wait below covers the module load
    await pg.waitForSelector(T('ws-status'), { timeout: 120000 }); await pg.waitForTimeout(1500); at.ready = now();
    await pause(pg, 2000); await card(null); await pause(pg, 400);
    const shown = e.steps.filter(s => s.caption);
    for (let i = 0; i < e.steps.length; i++) {
      const s = e.steps[i];
      // a layout suggestion card pops over the composer corner: dismiss it like a user would before going on
      for (const d of await pg.locator(T('ol-rec-dismiss')).filter({ visible: true }).all()) await d.click().catch(() => {});
      if (s.caption) await cap(`Step ${shown.indexOf(s) + 1}/${shown.length} · ${e.title}`, s.caption);
      try { await STEP[s.do](pg, s, run); } catch (x) { r.failedStep = i + 1; r.why = `step ${i + 1} (${s.do}): ${x.message.split('\n')[0]}`; break; }
      if (s.caption) await pause(pg, 1200);
    }
    if (!r.failedStep && await pg.locator(T('home-thread')).count()) run.reply = await replies(pg, true) || run.reply;
    r.reply = run.reply.slice(0, 400);
    r.missing = r.failedStep ? [] : (e.expect || []).filter(x => !new RegExp(x, 'i').test(run.reply));
    if (r.missing.length) r.why = 'reply misses ' + r.missing.map(x => '/' + x + '/').join(' ');
    r.ok = !r.failedStep && !r.missing.length;
    await pg.screenshot({ path: path.join(OUT, 'shots', name + '.png') });
    if (r.ok) { await cap('', ''); await card(`<small>SOLVARIUM TUTORIAL · ${esc(e.id)}</small><h1>${esc(e.title)}</h1><p>${esc(e.summary)}</p>`); await pause(pg, 2500); }
  } catch (x) { r.why = r.why || x.message.split('\n')[0]; }
  const vid = VIDEO && pg.video(); await ctx.close();
  if (vid) {
    const webm = await vid.path(), base = path.join(OUT, 'videos', name + (r.ok ? '' : '.FAILED'));
    try {
      // the cut [on + 1.5 s, ready] lies inside the card's time on screen whatever the recording's start offset, so the card stays ~3.5 s
      const cut = at.ready - at.on > 2 ? ['-vf', `select='not(between(t,1.5,${(at.ready - at.on).toFixed(2)}))',setpts=N/FRAME_RATE/TB`] : [];
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', String(at.on), '-i', webm, ...cut,
         '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-crf', '28', '-movflags', '+faststart', base + '.mp4']);
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', '1', '-i', base + '.mp4', '-frames:v', '1', '-q:v', '4', base + '.jpg']);
      fs.rmSync(webm); r.video = path.relative(OUT, base + '.mp4');
    } catch (x) { r.why += (r.why ? '; ' : '') + 'ffmpeg: ' + x.message.split('\n')[0]; }
  }
  r.secs = Math.round((Date.now() - t0) / 1000);
  results.push(r); writeReports();
  console.log((r.ok ? '  ok   ' : '  FAIL ') + name + ' ' + r.secs + 's' + (r.why ? ' · ' + r.why : ''));
}
await b.close(); writeReports(true);
fs.rmSync(path.join(OUT, 'raw'), { recursive: true, force: true });
console.log(results.filter(r => r.ok).length + ' passed, ' + results.filter(r => !r.ok).length + ' failed · ' + path.join(OUT, 'report.md'));
process.exit(results.every(r => r.ok) ? 0 : 1);
