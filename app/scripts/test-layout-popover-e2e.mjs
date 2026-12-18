import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const here = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.resolve(here, '../dist');
assert.ok(fs.existsSync(path.join(DIST, 'index.html')), 'app/dist/index.html must exist (run npm run build first)');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.wasm': 'application/wasm',
};

const srv = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  let fp = path.join(DIST, urlPath === '/' ? 'index.html' : urlPath);
  if (!fs.existsSync(fp) || fs.statSync(fp).isDirectory()) fp = path.join(DIST, 'index.html');
  res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream' });
  fs.createReadStream(fp).pipe(res);
});

await new Promise(r => srv.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${srv.address().port}/`;
const T = (id) => `[data-testid="${id}"]`;

let passed = 0;
let failed = 0;
const check = (ok, label, detail) => {
  if (ok) {
    passed++;
  } else {
    failed++;
    console.error(`  FAIL: ${label}`, detail ? JSON.stringify(detail) : '');
  }
};

const browser = await chromium.launch();

async function openApp(vp) {
  const ctx = await browser.newContext({ viewport: vp });
  await ctx.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false, checklistMinimized: true })); } catch {} });
  const pg = await ctx.newPage();
  await pg.route('**/api/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
  const pageErrors = [];
  const consoleErrors = [];
  pg.on('pageerror', e => pageErrors.push(e.message));
  pg.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()); });

  await pg.goto(BASE);
  await pg.waitForSelector(T('ws-status'), { timeout: 30000 });
  await pg.click(T('switcher'));
  const demoRow = pg.locator('[data-testid="switch-cat-demo-riv"], [data-testid^="switch-cat-"]').first();
  await demoRow.click();
  await pg.waitForTimeout(350);
  const skip = pg.locator('button:text-is("Skip onboarding")');
  if (await skip.count()) await skip.first().click().catch(() => {});
  if (await pg.locator(T('hdr-group-schedule')).count()) {
    await pg.click(T('hdr-group-schedule'));
    await pg.waitForTimeout(200);
  }
  return { ctx, pg, pageErrors, consoleErrors };
}

async function openPop(pg) {
  if (!(await pg.locator(T('hdr-layout-pop')).isVisible())) {
    await pg.click(T('hdr-layout'));
    await pg.waitForSelector(T('hdr-layout-pop'));
    await pg.waitForTimeout(120);
  }
}

async function closePop(pg) {
  if (await pg.locator(T('hdr-layout-pop')).isVisible()) {
    await pg.keyboard.press('Escape');
    await pg.waitForTimeout(120);
  }
}

async function setMode(pg, mode) {
  await closePop(pg);
  await pg.click(T('hdr-mode'));
  await pg.waitForSelector(T('mode-' + mode));
  await pg.click(T('mode-' + mode));
  await pg.keyboard.press('Escape');
  await pg.waitForTimeout(250);
}

async function checkPopBounds(pg, label) {
  await openPop(pg);
  const info = await pg.evaluate(() => {
    const pop = document.querySelector('[data-testid="hdr-layout-pop"]');
    if (!pop) return { missing: true };
    const r = pop.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, Math.min(r.top + 24, window.innerHeight - 5));
    return {
      left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom),
      vw: window.innerWidth, vh: window.innerHeight, hitInside: !!(hit && pop.contains(hit)),
    };
  });
  check(!info.missing && info.left >= 0 && info.right <= info.vw && info.top >= 0 && info.bottom <= info.vh + 2 && info.hitInside, `pop bounds: ${label}`, info);
}

async function checkGeometry(pg, label) {
  const res = await pg.evaluate(() => {
    const vw = window.innerWidth;
    const gtop = document.querySelector('.gtop');
    const row = document.querySelector('.gtop .gt-row');
    const btns = row ? [...row.querySelectorAll('button')].filter(el => {
      if (el.closest('.export-menu, .pop')) return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden';
    }) : [];
    const clipped = [];
    const overlaps = [];
    for (const el of btns) {
      const r = el.getBoundingClientRect();
      if (r.right > vw + 2 || r.left < -2) clipped.push({ tid: el.dataset.testid || el.className, left: Math.round(r.left), right: Math.round(r.right), vw });
    }
    for (let i = 0; i < btns.length; i++) {
      for (let j = i + 1; j < btns.length; j++) {
        if (btns[i].contains(btns[j]) || btns[j].contains(btns[i])) continue;
        const a = btns[i].getBoundingClientRect(), b = btns[j].getBoundingClientRect();
        if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2) {
          overlaps.push({ a: btns[i].dataset.testid || i, b: btns[j].dataset.testid || j });
        }
      }
    }
    return {
      docOverflow: document.documentElement.scrollWidth > vw + 2,
      gtopOverflow: gtop ? gtop.scrollWidth > vw + 2 : false,
      clipped, overlaps,
    };
  });
  check(!res.docOverflow && !res.gtopOverflow && res.clipped.length === 0 && res.overlaps.length === 0, `geometry: ${label}`, res);
}

try {
  for (const vp of [{ width: 1440, height: 900 }, { width: 2040, height: 1000 }]) {
    const tag = `${vp.width}x${vp.height}`;
    const { ctx, pg, pageErrors, consoleErrors } = await openApp(vp);

    await checkPopBounds(pg, `${tag} initial`);
    await pg.keyboard.press('Escape');
    await pg.waitForTimeout(120);
    check(!(await pg.locator(T('hdr-layout-pop')).isVisible()), `${tag} Escape closes popover`);

    await openPop(pg);
    await pg.mouse.click(20, 220);
    await pg.waitForTimeout(120);
    check(!(await pg.locator(T('hdr-layout-pop')).isVisible()), `${tag} outside click closes popover`);

    await openPop(pg);
    await pg.evaluate(() => document.body.click());
    await pg.waitForTimeout(120);
    const closedAfterBody = !(await pg.locator(T('hdr-layout-pop')).isVisible());
    await pg.click(T('hdr-layout'));
    await pg.waitForTimeout(120);
    const reopenedCleanly = await pg.locator(T('hdr-layout-pop')).isVisible();
    check(closedAfterBody && reopenedCleanly, `${tag} P3 body.click dismissal and clean trigger reopen`, { closedAfterBody, reopenedCleanly });

    const p1Audit = await pg.evaluate(() => {
      const pop = document.querySelector('[data-testid="hdr-layout-pop"]');
      const unitGrp = pop?.querySelector('[data-testid="units-switch"]');
      const unitBtns = [...(unitGrp?.querySelectorAll('button') || [])].map(b => ({
        tid: b.dataset.testid, role: b.getAttribute('role'), checked: b.getAttribute('aria-checked'),
        disabled: b.disabled, on: b.classList.contains('on'),
      }));
      const presetTips = ['full', 'compact', 'classic'].map(id => pop?.querySelector(`[data-testid="hdr-preset-${id}"]`)?.getAttribute('title') || '');
      const presetCompactLbl = pop?.querySelector('[data-testid="hdr-preset-compact"]')?.textContent?.trim();
      const densityCompactLbl = pop?.querySelector('[data-testid="hdr-density-compact"]')?.textContent?.trim();
      const fuseTip = pop?.querySelector('[data-testid="hdr-fuse"]')?.closest('label')?.getAttribute('title') || '';
      const tbHeads = [...(pop?.querySelectorAll('.menu-hd') || [])].map(e => e.textContent?.trim()).filter(t => /^Toolbars\b/.test(t || ''));
      return {
        unitRole: unitGrp?.getAttribute('role'),
        unitOffNote: !!pop?.querySelector('[data-testid="units-off-note"]'),
        unitBtns,
        distinctPresetTips: new Set(presetTips.filter(Boolean)).size === 3,
        presetCompactLbl, densityCompactLbl, fuseTip, tbHeads,
      };
    });
    check(
      p1Audit.unitRole === 'radiogroup' && p1Audit.unitOffNote && p1Audit.unitBtns.length === 3 &&
      p1Audit.unitBtns.every(u => u.role === 'radio' && u.disabled && u.checked === 'false' && !u.on),
      `${tag} P1-2 units ARIA and no disabled .on highlight`, p1Audit,
    );
    check(
      p1Audit.distinctPresetTips && p1Audit.presetCompactLbl && p1Audit.presetCompactLbl !== p1Audit.densityCompactLbl,
      `${tag} P1-3 distinct preset tooltips and Compact disambiguation`, p1Audit,
    );
    check(p1Audit.fuseTip.length > 0 && p1Audit.tbHeads.length === 1, `${tag} P2-1 fuse tooltip & P2-2 single Toolbars heading`, p1Audit);

    for (const pid of ['full', 'compact', 'classic']) {
      await openPop(pg);
      await pg.click(T('hdr-preset-' + pid));
      await pg.waitForTimeout(160);
      await openPop(pg);
      const st = await pg.evaluate((id) => {
        const b = document.querySelector(`[data-testid="hdr-preset-${id}"]`);
        const active = [...document.querySelectorAll('[data-testid^="hdr-preset-"]')].filter(x => x.classList.contains('on')).map(x => x.dataset.testid);
        return { on: !!b?.classList.contains('on'), pressed: b?.getAttribute('aria-pressed'), active };
      }, pid);
      check(st.on && st.pressed === 'true' && st.active.length === 1, `${tag} preset=${pid} active state`, st);
      await checkPopBounds(pg, `${tag} preset=${pid}`);
    }
    await openPop(pg);
    await pg.click(T('hdr-preset-full'));
    await pg.waitForTimeout(160);

    await openPop(pg);
    await pg.click(T('hdr-nav-tabs'));
    await pg.waitForTimeout(160);
    check((await pg.getAttribute('.gtop', 'data-nav')) === 'tabs' && (await pg.locator('.gt-tabs .tab').count()) > 5, `${tag} nav=tabs`);
    await checkPopBounds(pg, `${tag} nav=tabs`);
    const tabsModeRes = await pg.evaluate(() => ({
      hasUnits: !!document.querySelector('[data-testid="hdr-layout-pop"] [data-testid="units-switch"]'),
      hasTabsNote: !!document.querySelector('[data-testid="hdr-layout-pop"] [data-testid="hdr-tabs-ribbon-note"]'),
    }));
    check(tabsModeRes.hasUnits && tabsModeRes.hasTabsNote, `${tag} P2-3 tabs mode keeps units and explains ribbon controls`, tabsModeRes);
    await checkGeometry(pg, `${tag} nav=tabs`);

    await openPop(pg);
    await pg.click(T('hdr-kpi-line'));
    await pg.waitForTimeout(120);
    check((await pg.locator(T('kpi-line')).count()) === 1, `${tag} kpi=line in tabs`);
    await pg.click(T('hdr-kpi-open'));
    await pg.waitForTimeout(120);
    check((await pg.locator(T('kpi-collapse')).count()) === 1, `${tag} kpi=open in tabs`);

    await pg.click(T('hdr-nav-groups'));
    await pg.waitForTimeout(160);
    check((await pg.getAttribute('.gtop', 'data-nav')) === 'groups' && (await pg.locator('.ribbon').count()) === 1, `${tag} nav=groups`);

    await openPop(pg);
    await pg.click(T('hdr-kpi-line'));
    await pg.waitForTimeout(120);
    const kpiLineGrp = await pg.evaluate(() => {
      const el = document.querySelector('[data-testid="kpi-chips"]');
      const lbl = el?.querySelector('.kc .k');
      return { mode: el?.dataset.kpiMode, lblDisplay: lbl ? getComputedStyle(lbl).display : null };
    });
    check(kpiLineGrp.mode === 'line' && kpiLineGrp.lblDisplay === 'none', `${tag} kpi=line in groups`, kpiLineGrp);
    await pg.click(T('hdr-kpi-open'));
    await pg.waitForTimeout(120);
    const kpiOpenGrp = await pg.evaluate(() => {
      const el = document.querySelector('[data-testid="kpi-chips"]');
      const lbl = el?.querySelector('.kc .k');
      return { mode: el?.dataset.kpiMode, lblDisplay: lbl ? getComputedStyle(lbl).display : null };
    });
    check(kpiOpenGrp.mode === 'open' && kpiOpenGrp.lblDisplay !== 'none', `${tag} kpi=open in groups`, kpiOpenGrp);

    const comfyH = await pg.evaluate(() => Math.round(document.querySelector('.gtop .gt-row').getBoundingClientRect().height));
    await pg.click(T('hdr-density-compact'));
    await pg.waitForTimeout(120);
    const compactH = await pg.evaluate(() => Math.round(document.querySelector('.gtop .gt-row').getBoundingClientRect().height));
    check(compactH <= comfyH && (await pg.evaluate(() => document.documentElement.dataset.density)) === 'compact', `${tag} density compact <= comfortable`, { compactH, comfyH });
    await checkGeometry(pg, `${tag} density compact`);
    await openPop(pg);
    await pg.click(T('hdr-density-comfortable'));
    await pg.waitForTimeout(120);

    const grpAll = await pg.locator('.hdr-groups button.grp').count();
    await pg.click(T('hdr-focus-mode'));
    await pg.waitForTimeout(120);
    const grpFocus = await pg.locator('.hdr-groups button.grp').count();
    await pg.click(T('hdr-focus-mode'));
    await pg.waitForTimeout(120);
    check(grpFocus === 5 && (await pg.locator('.hdr-groups button.grp').count()) === grpAll, `${tag} focus mode`, { grpAll, grpFocus });

    await closePop(pg);
    await pg.click(T('hdr-group-analyse'));
    await pg.waitForTimeout(180);
    check((await pg.locator(T('rb-guided')).count()) === 1, `${tag} guided button on`);
    await openPop(pg);
    await pg.click(T('hdr-fuse'));
    await pg.waitForTimeout(120);
    check((await pg.locator(T('rb-guided')).count()) === 0, `${tag} guided button off`);
    await pg.click(T('hdr-fuse'));
    await pg.waitForTimeout(120);
    check((await pg.locator(T('rb-guided')).count()) === 1, `${tag} guided button restored`);
    await closePop(pg);
    await pg.click(T('hdr-group-schedule'));
    await pg.waitForTimeout(180);

    await openPop(pg);
    await pg.click(T('hdr-mapping-d') + ' summary');
    await pg.waitForTimeout(120);
    const mapRes = await pg.evaluate(() => {
      const pop = document.querySelector('[data-testid="hdr-layout-pop"]');
      const rows = [...document.querySelectorAll('[data-testid="hdr-mapping"] tbody tr')].map(tr => ({
        tid: tr.dataset.testid, from: tr.children[0]?.textContent?.trim(), to: tr.children[1]?.textContent?.trim(),
        hasBtn: !!tr.querySelector('button.hdr-map-go'),
      }));
      return {
        count: rows.length,
        homeTo: rows.find(r => r.tid === 'hdr-map-home')?.to,
        addinsTo: rows.find(r => r.tid === 'hdr-map-addins')?.to,
        projTo: rows.find(r => r.tid === 'hdr-map-projects')?.to,
        allClickable: rows.every(r => r.hasBtn),
        rawKeys: rows.filter(r => /ws\.|nav\./.test((r.from || '') + (r.to || ''))).length,
        bottom: Math.round(pop.getBoundingClientRect().bottom), vh: window.innerHeight,
      };
    });
    check(mapRes.count === 22 && mapRes.homeTo === 'Home' && mapRes.addinsTo === 'Add-ins' && mapRes.projTo === 'Plan › Projects' && mapRes.allClickable && mapRes.rawKeys === 0 && mapRes.bottom <= mapRes.vh + 2, `${tag} mapping table`, mapRes);
    await pg.click(T('hdr-map-go-home'));
    await pg.waitForTimeout(200);
    await openPop(pg);
    const homeKpiAudit = await pg.evaluate(() => {
      const inp = document.querySelector('.hdr-meta .kpi-date-input');
      const r = inp ? inp.getBoundingClientRect() : null;
      return {
        hasKpiNote: !!document.querySelector('[data-testid="hdr-layout-pop"] [data-testid="hdr-kpi-note"]'),
        dateInputW: r ? Math.round(r.width) : 0,
        dateInputH: r ? Math.round(r.height) : 0,
      };
    });
    check(homeKpiAudit.hasKpiNote && homeKpiAudit.dateInputW >= 40 && homeKpiAudit.dateInputH >= 18, `${tag} P2-5 Home KPI note and non-tiny kpi-date-input`, homeKpiAudit);
    await closePop(pg);
    await pg.click(T('hdr-group-schedule'));
    await pg.waitForTimeout(180);

    for (const mode of ['solvarium', 'p6', 'spider']) {
      await setMode(pg, mode);
      const skins = mode === 'p6' ? ['classic', 'modern'] : ['default'];
      for (const skin of skins) {
        await closePop(pg);
        if (skin === 'classic') { await pg.click(T('rb-p6-chrome-classic')); await pg.waitForTimeout(160); }
        if (skin === 'modern') { await pg.click(T('rb-p6-chrome-modern')); await pg.waitForTimeout(160); }

        await checkGeometry(pg, `${tag} ${mode}/${skin}`);
        await checkPopBounds(pg, `${tag} ${mode}/${skin}`);

        const audit = await pg.evaluate(() => {
          const pop = document.querySelector('[data-testid="hdr-layout-pop"]');
          const items = [...(pop?.querySelectorAll('[data-testid^="rb-tb-item-"]') || [])].map(b => {
            const rt = b.querySelector('.rt')?.textContent?.trim() || '';
            const m = rt.match(/·\s*(\d+)$/);
            const badge = m ? Number(m[1]) : null;
            const slug = b.dataset.testid.replace('rb-tb-item-', '');
            const tb = document.querySelector(`[data-testid="rb-tb-${slug}"]`);
            const rendered = tb ? tb.querySelectorAll('.rb-items button.rb-cmd, .rb-items button.cmd').length : 0;
            return { tid: b.dataset.testid, slug, rt, badge, rendered, present: !!tb };
          });
          const btns = [...document.querySelectorAll('.ribbon .rb-cmd, .ribbon .cmd')];
          const broken = btns.filter(b => { const s = b.querySelector('svg'); if (!s) return true; const r = s.getBoundingClientRect(); return r.width < 8 || r.height < 8; }).length;
          return {
            items,
            mismatches: items.filter(i => i.present && i.badge !== null && i.badge !== i.rendered),
            broken,
          };
        });
        check(audit.mismatches.length === 0 && audit.broken === 0, `${tag} ${mode}/${skin} toolbar badges & icons`, { mismatches: audit.mismatches, broken: audit.broken });

        if (audit.items.length > 0) {
          const first = audit.items[0];
          const beforeStates = await pg.evaluate(() => [...document.querySelectorAll('[data-testid="hdr-layout-pop"] .rb-tb-row[role="menuitemcheckbox"]')].map(b => [b.dataset.testid, b.getAttribute('aria-checked')]));
          await pg.click(T(first.tid));
          await pg.waitForTimeout(100);
          const afterStates = await pg.evaluate(() => [...document.querySelectorAll('[data-testid="hdr-layout-pop"] .rb-tb-row[role="menuitemcheckbox"]')].map(b => [b.dataset.testid, b.getAttribute('aria-checked')]));
          const changed = afterStates.filter(([id, v], i) => beforeStates[i] && beforeStates[i][1] !== v).map(([id]) => id);
          const off = (await pg.locator(T('rb-tb-' + first.slug)).count()) === 0;
          await pg.click(T(first.tid));
          await pg.waitForTimeout(100);
          const on = (await pg.locator(T('rb-tb-' + first.slug)).count()) === 1;
          check(off && on && changed.length === 1 && changed[0] === first.tid, `${tag} ${mode}/${skin} independent toggle ${first.slug}`, { off, on, changed });
        }

        await pg.click(T('rb-tbstyle-icons'));
        await pg.waitForTimeout(220);
        const allAudit = await pg.evaluate(() => {
          const pop = document.querySelector('[data-testid="hdr-layout-pop"]');
          const items = [...(pop?.querySelectorAll('[data-testid^="rb-tb-item-"]') || [])].map(b => {
            const rt = b.querySelector('.rt')?.textContent?.trim() || '';
            const m = rt.match(/·\s*(\d+)$/);
            const badge = m ? Number(m[1]) : null;
            const slug = b.dataset.testid.replace('rb-tb-item-', '');
            const tb = document.querySelector(`[data-testid="rb-tb-${slug}"]`);
            const rendered = tb ? tb.querySelectorAll('.rb-items button.rb-cmd, .rb-items button.cmd').length : 0;
            return { slug, badge, rendered, present: !!tb };
          });
          const btns = [...document.querySelectorAll('.ribbon .rb-cmd, .ribbon .cmd')];
          const broken = btns.filter(b => { const s = b.querySelector('svg'); if (!s) return true; const r = s.getBoundingClientRect(); return r.width < 8 || r.height < 8; }).length;
          const badPlus = [...(pop?.querySelectorAll('[data-testid^="rb-tb-item-"]') || [])].filter(b => /\s\+$/.test(b.querySelector('span:nth-of-type(2)')?.textContent?.trim() || '')).length;
          return { isIcons: !!document.querySelector('.ribbon')?.classList.contains('icons'), mismatches: items.filter(i => i.present && i.badge !== i.rendered), broken, badPlus, totalBtns: btns.length };
        });
        check(allAudit.isIcons && allAudit.mismatches.length === 0 && allAudit.broken === 0 && allAudit.badPlus === 0, `${tag} ${mode}/${skin} All toolbars`, allAudit);
        await checkGeometry(pg, `${tag} ${mode}/${skin} All toolbars`);
        await pg.click(T('rb-tbstyle-ribbon'));
        await pg.waitForTimeout(180);
      }
    }

    await setMode(pg, 'solvarium');
    check(pageErrors.length === 0 && consoleErrors.length === 0, `${tag} 0 page/console errors`, { pageErrors, consoleErrors });
    await ctx.close();
  }
} finally {
  await browser.close();
  srv.close();
}

console.log(`layout-popover-e2e: ${passed}/${passed + failed} checks passed`);
if (failed > 0) process.exit(1);
