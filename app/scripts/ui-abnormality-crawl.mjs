// Automatic UI-abnormality crawler for Solvarium scheduling app
// Walks top-level tabs across viewports (1440x900, 1024x768, 390x844) in light and dark theme.
// Usage: node scripts/ui-abnormality-crawl.mjs http://127.0.0.1:33150 [--out DIR] [--tabs a,b] [--quick]

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MAIN_TABS, LAB_TABS } from '../src/workspace/logic/headerNav.js';
import { signInContexts } from './lib/demo-login.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Viewports to test
export const ALL_VIEWPORTS = [
  { width: 1440, height: 900 },
  { width: 1024, height: 768 },
  { width: 390, height: 844 }
];

export const ALL_THEMES = ['light', 'dark'];

export function parseArgs(argv) {
  let url = 'http://127.0.0.1:33150';
  let outDir = path.resolve(process.cwd(), 'qa-artifacts/ui-audit');
  let filterTabs = null;
  let isQuick = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--quick') {
      isQuick = true;
    } else if (arg === '--out') {
      outDir = path.resolve(argv[++i]);
    } else if (arg.startsWith('--out=')) {
      outDir = path.resolve(arg.slice(6));
    } else if (arg === '--tabs') {
      filterTabs = argv[++i].split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
    } else if (arg.startsWith('--tabs=')) {
      filterTabs = arg.slice(7).split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
    } else if (!arg.startsWith('-')) {
      url = arg;
    }
  }

  return { url, outDir, filterTabs, isQuick };
}

export function getPriority(item) {
  if (item.kind === 'page-overflow') return 'P0';
  if (item.kind === 'control-overlap' || item.kind === 'control-outside-viewport') return 'P0';
  if (item.kind === 'page-error') return 'P0';
  if (item.kind === 'contrast-low') {
    const m = String(item.detail || '').match(/contrast\s+([\d.]+):1/);
    if (m && parseFloat(m[1]) < 3.0) return 'P0';
    return 'P1';
  }
  if (item.kind === 'stuck-tooltip') return 'P1';
  if (item.kind === 'cramped-region') return 'P1';
  if (item.kind === 'clipped-text') return 'P1';
  if (item.kind === 'missing-accessible-name') return 'P1';
  if (item.kind === 'console-error' || item.kind === 'request-failed') return 'P1';
  if (item.kind === 'small-target') return 'P2';
  return 'P2';
}

export function severityScore(item) {
  // P0 sub-scores (0-999):
  if (item.kind === 'page-error') return 0;
  if (item.kind === 'control-overlap') {
    const m = String(item.detail || '').match(/overlap ratio\s+([\d.]+)%/);
    const pct = m ? parseFloat(m[1]) : 30;
    // Higher overlap percentage is worse: 100% overlap -> score 10
    return 110 - Math.min(100, Math.round(pct));
  }
  if (item.kind === 'contrast-low') {
    const m = String(item.detail || '').match(/contrast\s+([\d.]+):1/);
    const r = m ? parseFloat(m[1]) : 4.5;
    if (r < 3.0) return 150 + Math.round(r * 20); // lower contrast is worse
  }
  if (item.kind === 'page-overflow') {
    const m = String(item.detail || '').match(/by\s+(\d+)px/);
    const px = m ? parseInt(m[1], 10) : 0;
    return 250 - Math.min(50, Math.round(px / 20));
  }
  if (item.kind === 'control-outside-viewport') return 350;

  // P1 sub-scores (1000-1999):
  if (item.kind === 'console-error' || item.kind === 'request-failed') return 1000;
  if (item.kind === 'stuck-tooltip') return 1050;
  if (item.kind === 'cramped-region') {
    const m = String(item.detail || '').match(/visible height\s+(\d+)px/);
    const h = m ? parseInt(m[1], 10) : 100;
    return 1060 + Math.min(40, h);
  }
  if (item.kind === 'clipped-text') return 1100;
  if (item.kind === 'missing-accessible-name') return 1200;
  if (item.kind === 'contrast-low') {
    const m = String(item.detail || '').match(/contrast\s+([\d.]+):1/);
    const r = m ? parseFloat(m[1]) : 4.5;
    return 1300 + Math.round(r * 20);
  }

  // P2 sub-scores (2000+):
  if (item.kind === 'small-target') return 2000;
  return 3000;
}

export function generateSummary(issues) {
  const kindCounts = {};
  for (const it of issues) {
    kindCounts[it.kind] = (kindCounts[it.kind] || 0) + 1;
  }

  const tabCounts = {};
  for (const it of issues) {
    if (!tabCounts[it.tab]) tabCounts[it.tab] = { total: 0, P0: 0, P1: 0, P2: 0 };
    tabCounts[it.tab].total++;
    const p = getPriority(it);
    tabCounts[it.tab][p]++;
  }

  const prioRank = { P0: 0, P1: 1, P2: 2 };
  const sorted = [...issues].sort((a, b) => {
    const pa = prioRank[getPriority(a)];
    const pb = prioRank[getPriority(b)];
    if (pa !== pb) return pa - pb;
    const sa = severityScore(a);
    const sb = severityScore(b);
    if (sa !== sb) return sa - sb;
    if (a.tab !== b.tab) return a.tab.localeCompare(b.tab);
    return a.viewport.localeCompare(b.viewport);
  });
  const worst40 = sorted.slice(0, 40);

  let md = '# UI Abnormality Audit Summary\n\n';
  md += `Total abnormalities detected: **${issues.length}**\n\n`;

  md += '## 1. Counts per Abnormality Kind\n\n';
  md += '| Kind | Priority | Count |\n| --- | --- | --- |\n';
  for (const [k, count] of Object.entries(kindCounts).sort((a, b) => b[1] - a[1])) {
    const sample = issues.find(x => x.kind === k);
    const p = sample ? getPriority(sample) : 'P1';
    md += `| \`${k}\` | **${p}** | ${count} |\n`;
  }
  md += '\n';

  md += '## 2. Counts per Tab / Screen\n\n';
  md += '| Tab | Total | P0 | P1 | P2 |\n| --- | --- | --- | --- | --- |\n';
  for (const [tab, c] of Object.entries(tabCounts).sort((a, b) => b[1].total - a[1].total)) {
    md += `| \`${tab}\` | **${c.total}** | ${c.P0} | ${c.P1} | ${c.P2} |\n`;
  }
  md += '\n';

  md += '## 3. Top 40 Worst Issues\n\n';
  md += '| Priority | Tab | Viewport | Theme | Kind | Target | Text | Detail |\n';
  md += '| --- | --- | --- | --- | --- | --- | --- | --- |\n';
  for (const it of worst40) {
    const p = getPriority(it);
    const cleanText = (it.text || '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
    const cleanDetail = (it.detail || '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
    const cleanTarget = (it.target || '').replace(/\|/g, '\\|');
    md += `| **${p}** | \`${it.tab}\` | ${it.viewport} | ${it.theme} | \`${it.kind}\` | \`${cleanTarget}\` | ${cleanText} | ${cleanDetail} |\n`;
  }
  md += '\n';

  return md;
}

export async function runCrawl({ url, outDir, filterTabs, isQuick, log = console.log }) {
  const { chromium } = await import('playwright');

  const shotsDir = path.join(outDir, 'shots');
  fs.mkdirSync(shotsDir, { recursive: true });

  const defaultTabs = [...new Set(['home', ...MAIN_TABS, ...LAB_TABS])];
  const tabs = filterTabs ? defaultTabs.filter(t => filterTabs.includes(t)) : defaultTabs;

  const viewports = isQuick ? [{ width: 1440, height: 900 }] : ALL_VIEWPORTS;
  const themes = isQuick ? ['light'] : ALL_THEMES;

  log(`Starting UI abnormality crawl: ${url}`);
  log(`Tabs (${tabs.length}): ${tabs.join(', ')}`);
  log(`Viewports: ${viewports.map(v => `${v.width}x${v.height}`).join(', ')}`);
  log(`Themes: ${themes.join(', ')}`);
  log(`Output directory: ${outDir}`);

  const browser = await chromium.launch();
  await signInContexts(browser, url.replace(/\/$/, ''));

  const issues = [];

  for (const vp of viewports) {
    log(`\n=== Testing Viewport ${vp.width}x${vp.height} ===`);
    const ctx = await browser.newContext({ viewport: vp });
    await ctx.addInitScript(() => {
      try {
        localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null }));
      } catch {}
    });

    const page = await ctx.newPage();
    page.setDefaultTimeout(15000);

    const pendingPageErrors = [];
    const pendingConsoleErrors = [];
    const pendingFailedRequests = [];

    page.on('pageerror', err => {
      pendingPageErrors.push(String(err && err.message ? err.message : err));
    });
    page.on('console', msg => {
      if (msg.type() === 'error') {
        pendingConsoleErrors.push(msg.text());
      }
    });
    page.on('response', resp => {
      if (resp.status() >= 400) {
        pendingFailedRequests.push({ url: resp.url(), status: resp.status(), statusText: resp.statusText() });
      }
    });

    // Boot app and open construction demo
    log(`Booting app at ${url}...`);
    await page.goto(url);
    await page.waitForSelector('[data-testid="ws-status"]', { timeout: 45000 });
    await page.click('[data-testid="switcher"]');
    await page.click('[data-testid="switch-construction"]');
    await page.waitForTimeout(1200);

    for (const theme of themes) {
      log(`-- Theme: ${theme} --`);
      if (theme === 'dark') {
        await page.evaluate(() => {
          document.documentElement.setAttribute('data-theme', 'dark');
          document.documentElement.classList.add('dark');
          let el = document.getElementById('airl-ws-appearance');
          if (!el) {
            el = document.createElement('style');
            el.id = 'airl-ws-appearance';
            document.head.appendChild(el);
          }
          el.textContent = 'html { filter: invert(1) hue-rotate(180deg); background: #fff; }\n.btn.ink { filter: invert(1) hue-rotate(180deg); }\n.gtop .gt-row { position: relative; z-index: 50; }\n.gtop .gt-row .pop, .gtop .gt-row .export-menu, .gtop .gt-row .import-panel, .gtop .gt-row .btn.ink, .gtop .gt-row .pill.on { filter: none; }\nimg, video, svg.p6i { filter: invert(1) hue-rotate(180deg); }\n.ribbon .cmd:disabled svg.p6i { filter: invert(1) hue-rotate(180deg) grayscale(1); }\n.solv-keep-colours, [data-dmode="dark"], .dshb-present, .dshb-print { filter: invert(1) hue-rotate(180deg); }';
          try { localStorage.setItem('airl.ws.F56.theme', JSON.stringify('dark')); } catch {}
        });
        await page.emulateMedia({ colorScheme: 'dark' });
      } else {
        await page.evaluate(() => {
          document.documentElement.setAttribute('data-theme', 'light');
          document.documentElement.classList.remove('dark');
          const el = document.getElementById('airl-ws-appearance');
          if (el) el.remove();
          try { localStorage.setItem('airl.ws.F56.theme', JSON.stringify('light')); } catch {}
        });
        await page.emulateMedia({ colorScheme: 'light' });
      }

      await page.waitForTimeout(300);

      for (const tab of tabs) {
        // Clear errors before visiting tab
        pendingPageErrors.length = 0;
        pendingConsoleErrors.length = 0;
        pendingFailedRequests.length = 0;

        // Dismiss leftover popups/modals
        await page.keyboard.press('Escape').catch(() => {});
        await page.evaluate(() => {
          const ws = window.__wsApp;
          if (ws && typeof ws.wsCloseAll === 'function') ws.wsCloseAll();
        }).catch(() => {});

        // Navigate with location.hash '#tab=<id>'
        await page.evaluate((t) => {
          window.location.hash = '#tab=' + t;
          const ws = window.__wsApp;
          if (ws && typeof ws.setState === 'function') {
            ws.setState({ tab: t, menu: null });
          }
        }, tab);

        await page.waitForTimeout(600);

        // Before each screenshot move the mouse to (1,1) and press Escape once so hover tooltips from navigation do not linger
        await page.mouse.move(1, 1).catch(() => {});
        await page.keyboard.press('Escape').catch(() => {});
        await page.waitForTimeout(150);

        // Screenshot
        const shotFile = `${tab}-${vp.width}-${theme}.png`;
        const shotPath = path.join(shotsDir, shotFile);
        await page.screenshot({ path: shotPath, fullPage: false }).catch(err => {
          log(`  [warn] screenshot failed for ${tab}: ${err.message}`);
        });

        // Collect network and console issues
        for (const pe of pendingPageErrors) {
          issues.push({
            tab,
            viewport: `${vp.width}x${vpHeight(vp)}`,
            theme,
            kind: 'page-error',
            target: 'window',
            text: '',
            detail: pe
          });
        }
        for (const ce of pendingConsoleErrors) {
          issues.push({
            tab,
            viewport: `${vp.width}x${vpHeight(vp)}`,
            theme,
            kind: 'console-error',
            target: 'console',
            text: '',
            detail: ce
          });
        }
        for (const fr of pendingFailedRequests) {
          issues.push({
            tab,
            viewport: `${vp.width}x${vpHeight(vp)}`,
            theme,
            kind: 'request-failed',
            target: fr.url,
            text: '',
            detail: `${fr.status} ${fr.statusText}`
          });
        }

        // Run in-page DOM audit
        const domIssues = await page.evaluate(({ tabName, vpWidth, vpHeight, curTheme }) => {
          const list = [];

          function getTarget(el) {
            if (!el || el === document) return 'document';
            if (el.dataset && el.dataset.testid) return `[data-testid="${el.dataset.testid}"]`;
            const withTestId = el.closest('[data-testid]');
            if (withTestId && withTestId !== el) {
              const testid = withTestId.dataset.testid;
              const tag = el.tagName.toLowerCase();
              const cls = el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '';
              return `[data-testid="${testid}"] ${tag}${cls}`;
            }
            const parts = [];
            let curr = el;
            while (curr && curr.nodeType === Node.ELEMENT_NODE && parts.length < 3) {
              let part = curr.tagName.toLowerCase();
              if (curr.id) {
                parts.unshift(`#${curr.id}`);
                break;
              }
              if (curr.dataset && curr.dataset.testid) {
                parts.unshift(`[data-testid="${curr.dataset.testid}"]`);
                break;
              }
              if (curr.className && typeof curr.className === 'string' && curr.className.trim()) {
                const firstClass = curr.className.trim().split(/\s+/)[0];
                if (firstClass && !firstClass.includes(':')) {
                  part += `.${firstClass}`;
                }
              }
              parts.unshift(part);
              curr = curr.parentElement;
            }
            return parts.join(' > ');
          }

          function getAccessibleName(el) {
            const labelledby = el.getAttribute('aria-labelledby');
            if (labelledby) {
              const text = labelledby.split(/\s+/).map(id => {
                const target = document.getElementById(id);
                return target ? (target.innerText || target.textContent || '') : '';
              }).join(' ').trim();
              if (text) return text;
            }
            const ariaLabel = el.getAttribute('aria-label');
            if (ariaLabel && ariaLabel.trim()) return ariaLabel.trim();

            const title = el.getAttribute('title');
            if (title && title.trim()) return title.trim();

            const dataTip = el.getAttribute('data-tip');
            if (dataTip && dataTip.trim()) return dataTip.trim();

            const imgAlt = el.querySelector('img[alt]')?.getAttribute('alt');
            if (imgAlt && imgAlt.trim()) return imgAlt.trim();

            const svgLabel = el.querySelector('svg[aria-label]')?.getAttribute('aria-label');
            if (svgLabel && svgLabel.trim()) return svgLabel.trim();

            const text = (el.innerText || el.textContent || '').trim();
            if (text) return text;

            if (el.tagName === 'INPUT') {
              if (el.value && el.value.trim()) return el.value.trim();
              if (el.alt && el.alt.trim()) return el.alt.trim();
            }
            return '';
          }

          function isElementRendered(el) {
            if (!el || el.nodeType !== Node.ELEMENT_NODE) return false;
            if (el.closest('[inert]')) return false;
            if (el.closest('[aria-hidden="true"]')) return false;

            let curr = el;
            while (curr && curr !== document && curr.nodeType === Node.ELEMENT_NODE) {
              const cs = window.getComputedStyle(curr);
              if (cs.display === 'none') return false;
              if (cs.visibility === 'hidden' || cs.visibility === 'collapse') return false;
              if (parseFloat(cs.opacity) === 0) return false;
              curr = curr.parentElement;
            }
            return true;
          }

          // Computes visible rect: el rect intersected with every ancestor's clip rect and the viewport.
          // Returns null if visible rect is empty or element is not rendered/visible.
          function getVisibleRect(el) {
            if (!isElementRendered(el)) return null;

            const elRect = el.getBoundingClientRect();
            if (elRect.width <= 0 || elRect.height <= 0) return null;

            let left = elRect.left;
            let top = elRect.top;
            let right = elRect.right;
            let bottom = elRect.bottom;

            let curr = el.parentElement;
            while (curr && curr !== document && curr.nodeType === Node.ELEMENT_NODE) {
              const cs = window.getComputedStyle(curr);
              if (cs.display === 'none' || cs.visibility === 'hidden' || cs.visibility === 'collapse' || parseFloat(cs.opacity) === 0) {
                return null;
              }
              const ox = cs.overflowX;
              const oy = cs.overflowY;
              const isClipX = ox !== 'visible';
              const isClipY = oy !== 'visible';

              if (isClipX || isClipY) {
                const pRect = curr.getBoundingClientRect();
                if (isClipX) {
                  left = Math.max(left, pRect.left);
                  right = Math.min(right, pRect.right);
                }
                if (isClipY) {
                  top = Math.max(top, pRect.top);
                  bottom = Math.min(bottom, pRect.bottom);
                }
              }
              curr = curr.parentElement;
            }

            // Intersect with viewport
            left = Math.max(left, 0);
            top = Math.max(top, 0);
            right = Math.min(right, window.innerWidth);
            bottom = Math.min(bottom, window.innerHeight);

            const width = right - left;
            const height = bottom - top;

            if (width <= 0 || height <= 0) {
              return null;
            }

            return { left, top, right, bottom, width, height };
          }

          // Computes element rect intersected with all ancestor clip rects (BEFORE viewport intersection).
          function getAncestorClippedRect(el) {
            if (!isElementRendered(el)) return null;

            const elRect = el.getBoundingClientRect();
            if (elRect.width <= 0 || elRect.height <= 0) return null;

            let left = elRect.left;
            let top = elRect.top;
            let right = elRect.right;
            let bottom = elRect.bottom;

            let curr = el.parentElement;
            while (curr && curr !== document && curr.nodeType === Node.ELEMENT_NODE) {
              const cs = window.getComputedStyle(curr);
              if (cs.display === 'none' || cs.visibility === 'hidden' || cs.visibility === 'collapse' || parseFloat(cs.opacity) === 0) {
                return null;
              }
              const ox = cs.overflowX;
              const oy = cs.overflowY;
              if (ox !== 'visible') {
                const pRect = curr.getBoundingClientRect();
                left = Math.max(left, pRect.left);
                right = Math.min(right, pRect.right);
              }
              if (oy !== 'visible') {
                const pRect = curr.getBoundingClientRect();
                top = Math.max(top, pRect.top);
                bottom = Math.min(bottom, pRect.bottom);
              }
              curr = curr.parentElement;
            }

            if (right <= left || bottom <= top) {
              return null;
            }

            return { left, top, right, bottom, width: right - left, height: bottom - top };
          }

          // 1. Stuck tooltips: tooltips still visible after pointer moved to (1,1) and Escape pressed
          const tipSelectors = '[role="tooltip"], .wq-tipbubble, [data-testid="wq-tipbubble"], .dshb-tip, .bim-tip';
          const tips = Array.from(document.querySelectorAll(tipSelectors));
          for (const tip of tips) {
            const vr = getVisibleRect(tip);
            if (vr && vr.width > 2 && vr.height > 2) {
              list.push({
                tab: tabName,
                viewport: `${vpWidth}x${vpHeight}`,
                theme: curTheme,
                kind: 'stuck-tooltip',
                target: getTarget(tip),
                text: (tip.innerText || tip.textContent || '').trim().slice(0, 80),
                detail: `Tooltip remained visible at (${Math.round(vr.left)}, ${Math.round(vr.top)}) [${Math.round(vr.width)}x${Math.round(vr.height)}] after moving mouse to (1,1) and pressing Escape`
              });
            }
          }

          // 2. Cramped regions: a scroll container with visible height < 140px that holds the screen's main content
          function isScrollContainer(el) {
            if (!el || el.nodeType !== Node.ELEMENT_NODE) return false;
            const cs = window.getComputedStyle(el);
            const ox = cs.overflowX;
            const oy = cs.overflowY;
            const o = cs.overflow;
            return oy === 'auto' || oy === 'scroll' || ox === 'auto' || ox === 'scroll' || o === 'auto' || o === 'scroll';
          }

          function findScrollContainer(el) {
            let curr = el;
            while (curr && curr !== document && curr !== document.documentElement) {
              if (isScrollContainer(curr)) return curr;
              curr = curr.parentElement;
            }
            return null;
          }

          const mainSelectors = [
            { sel: '[data-testid="home-thread"]', label: 'home chat thread' },
            { sel: '.home-thr', label: 'home chat thread' },
            { sel: '.ag-thread', label: 'agent chat thread' },
            { sel: '[data-testid="agent-thread"]', label: 'agent chat thread' },
            { sel: '[data-testid="gantt-scroll"]', label: 'Gantt body' },
            { sel: '.ui-table-wrap', label: 'table body' },
            { sel: '[data-testid="data-scroll"]', label: 'data table body' },
            { sel: 'tbody', label: 'table body' }
          ];

          const seenContainers = new Set();
          for (const { sel, label } of mainSelectors) {
            const elements = Array.from(document.querySelectorAll(sel));
            for (const el of elements) {
              if (sel === 'tbody' && el.rows && el.rows.length < 2) continue;
              if (el.closest('.pop, .export-menu, .import-panel, .ws-ctx, [role="menu"], [role="dialog"]')) continue;

              const sc = findScrollContainer(el);
              if (!sc || seenContainers.has(sc)) continue;
              seenContainers.add(sc);

              const vr = getVisibleRect(sc);
              if (vr && vr.height > 0 && vr.height < 140) {
                list.push({
                  tab: tabName,
                  viewport: `${vpWidth}x${vpHeight}`,
                  theme: curTheme,
                  kind: 'cramped-region',
                  target: getTarget(sc),
                  text: (sc.innerText || '').slice(0, 50).replace(/\s+/g, ' '),
                  detail: `visible height ${Math.round(vr.height)}px < 140px (rendered height ${Math.round(sc.getBoundingClientRect().height)}px) holding ${label}`
                });
              }
            }
          }

          // 3. Page-level horizontal overflow
          const scrollingEl = document.scrollingElement || document.documentElement || document.body;
          if (scrollingEl && scrollingEl.scrollWidth > window.innerWidth + 1) {
            list.push({
              tab: tabName,
              viewport: `${vpWidth}x${vpHeight}`,
              theme: curTheme,
              kind: 'page-overflow',
              target: 'document.scrollingElement',
              text: '',
              detail: `scrollWidth (${scrollingEl.scrollWidth}px) > innerWidth (${window.innerWidth}px) by ${scrollingEl.scrollWidth - window.innerWidth}px`
            });
          }

          // Check if page itself can scroll
          const docCs = window.getComputedStyle(document.documentElement);
          const bodyCs = window.getComputedStyle(document.body);
          const canPageScrollX = (scrollingEl.scrollWidth > window.innerWidth + 2) && docCs.overflowX !== 'hidden' && bodyCs.overflowX !== 'hidden' && docCs.overflowX !== 'clip' && bodyCs.overflowX !== 'clip';
          const canPageScrollY = (scrollingEl.scrollHeight > window.innerHeight + 2) && docCs.overflowY !== 'hidden' && bodyCs.overflowY !== 'hidden' && docCs.overflowY !== 'clip' && bodyCs.overflowY !== 'clip';

          function parseRgba(str) {
            if (!str) return null;
            const m = str.match(/rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\s*\)/);
            if (!m) return null;
            return {
              r: parseInt(m[1], 10),
              g: parseInt(m[2], 10),
              b: parseInt(m[3], 10),
              a: m[4] !== undefined ? parseFloat(m[4]) : 1
            };
          }
          function sRgbToLin(val) {
            const v = val / 255;
            return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
          }
          function relLum(rgb) {
            return 0.2126 * sRgbToLin(rgb.r) + 0.7152 * sRgbToLin(rgb.g) + 0.0722 * sRgbToLin(rgb.b);
          }
          function contrastRatio(fg, bg) {
            const l1 = relLum(fg);
            const l2 = relLum(bg);
            const hi = Math.max(l1, l2);
            const lo = Math.min(l1, l2);
            return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100;
          }
          function getEffectiveBg(el) {
            let curr = el;
            const layers = [];
            while (curr && curr !== document && curr !== document.documentElement) {
              const cs = window.getComputedStyle(curr);
              const bg = cs.backgroundColor;
              let added = false;
              if (bg && bg !== 'transparent' && bg !== 'rgba(0, 0, 0, 0)') {
                const parsed = parseRgba(bg);
                if (parsed && parsed.a > 0) {
                  layers.push(parsed);
                  added = true;
                  if (parsed.a >= 0.98) break;
                }
              }
              if (!added && cs.backgroundImage && cs.backgroundImage !== 'none') {
                const gradMatch = cs.backgroundImage.match(/rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\s*\)/);
                if (gradMatch) {
                  const parsed = {
                    r: parseInt(gradMatch[1], 10),
                    g: parseInt(gradMatch[2], 10),
                    b: parseInt(gradMatch[3], 10),
                    a: gradMatch[4] !== undefined ? parseFloat(gradMatch[4]) : 1
                  };
                  layers.push(parsed);
                  if (parsed.a >= 0.98) break;
                }
              }
              curr = curr.parentElement;
            }

            const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
            let result = isDark ? { r: 23, g: 23, b: 23, a: 1 } : { r: 255, g: 255, b: 255, a: 1 };

            for (let i = layers.length - 1; i >= 0; i--) {
              const lay = layers[i];
              result = {
                r: Math.round(lay.r * lay.a + result.r * (1 - lay.a)),
                g: Math.round(lay.g * lay.a + result.g * (1 - lay.a)),
                b: Math.round(lay.b * lay.a + result.b * (1 - lay.a)),
                a: 1
              };
            }
            return result;
          }

          const allElements = Array.from(document.querySelectorAll('*'));

          // 4. Clipped text without ellipsis & 5. Contrast ratio (leaf text elements only)
          for (const el of allElements) {
            if (el.children.length === 0 && el.textContent.trim().length > 0) {
              const vr = getVisibleRect(el);
              if (!vr || vr.width <= 2 || vr.height <= 2) continue;

              // Skip visually-hidden / sr-only elements
              if (el.classList.contains('sr-only') || el.closest('.sr-only, .cm-vh, .yr-app-shell__sr, .visually-hidden')) continue;

              const style = window.getComputedStyle(el);
              const isOverflowCut = style.overflowX === 'hidden' || style.overflowX === 'clip' || style.overflow === 'hidden' || style.overflow === 'clip';
              const hasEllipsis = style.textOverflow === 'ellipsis' || style.webkitTextOverflow === 'ellipsis';

              const text = el.textContent.trim();
              const title = (el.getAttribute('title') || el.closest('[title]')?.getAttribute('title') || '').trim();
              const ariaLabel = (el.getAttribute('aria-label') || el.closest('[aria-label]')?.getAttribute('aria-label') || '').trim();
              const hasFullText = (title && title.includes(text)) || (ariaLabel && ariaLabel.includes(text));

              // Text clipped: only when visible text is cut (scrollWidth > clientWidth+1) AND no title/aria-label with full text AND not text-overflow:ellipsis
              if (el.scrollWidth > el.clientWidth + 1 && isOverflowCut && !hasEllipsis && !hasFullText) {
                list.push({
                  tab: tabName,
                  viewport: `${vpWidth}x${vpHeight}`,
                  theme: curTheme,
                  kind: 'clipped-text',
                  target: getTarget(el),
                  text: text.slice(0, 80),
                  detail: `scrollWidth (${el.scrollWidth}px) > clientWidth (${el.clientWidth}px) with overflow: ${style.overflowX}, text-overflow: ${style.textOverflow}`
                });
              }

              // Contrast check
              const fgRgba = parseRgba(style.color);
              if (fgRgba && fgRgba.a > 0.05) {
                const bgRgba = getEffectiveBg(el);
                const effectiveFg = fgRgba.a < 1 ? {
                  r: Math.round(fgRgba.r * fgRgba.a + bgRgba.r * (1 - fgRgba.a)),
                  g: Math.round(fgRgba.g * fgRgba.a + bgRgba.g * (1 - fgRgba.a)),
                  b: Math.round(fgRgba.b * fgRgba.a + bgRgba.b * (1 - fgRgba.a))
                } : fgRgba;

                const fontSize = parseFloat(style.fontSize) || 16;
                const fontWeight = parseInt(style.fontWeight, 10) || (style.fontWeight === 'bold' ? 700 : 400);
                const isLarge = fontSize >= 24 || (fontSize >= 18.66 && fontWeight >= 700);
                const need = isLarge ? 3.0 : 4.5;
                const ratio = contrastRatio(effectiveFg, bgRgba);

                if (ratio < need) {
                  list.push({
                    tab: tabName,
                    viewport: `${vpWidth}x${vpHeight}`,
                    theme: curTheme,
                    kind: 'contrast-low',
                    target: getTarget(el),
                    text: text.slice(0, 80),
                    detail: `contrast ${ratio.toFixed(2)}:1 < ${need}:1 (fg: rgb(${effectiveFg.r},${effectiveFg.g},${effectiveFg.b}), bg: rgb(${bgRgba.r},${bgRgba.g},${bgRgba.b}), size: ${fontSize}px${isLarge ? ' [large]' : ''})`
                  });
                }
              }
            }
          }

          // 6. Interactive elements:
          // - missing-accessible-name
          // - small-target (at 390 width)
          // - control-outside-viewport (cut by VIEWPORT and page cannot scroll to it)
          // - control-overlap (computed on visible rects, confirmed by document.elementFromPoint)
          const interactiveSelector = 'button, a, [role="button"], input, select';
          const interactives = Array.from(document.querySelectorAll(interactiveSelector));

          const visibleInteractives = [];

          for (const el of interactives) {
            const vr = getVisibleRect(el);
            if (!vr || vr.width <= 0 || vr.height <= 0) continue;

            const name = getAccessibleName(el);
            const rect = el.getBoundingClientRect();

            // Missing accessible name for buttons and links
            const isBtnOrLink = el.tagName === 'BUTTON' || el.tagName === 'A' || el.getAttribute('role') === 'button' || el.getAttribute('role') === 'link';
            if (isBtnOrLink && !name && vr.width >= 4 && vr.height >= 4) {
              list.push({
                tab: tabName,
                viewport: `${vpWidth}x${vpHeight}`,
                theme: curTheme,
                kind: 'missing-accessible-name',
                target: getTarget(el),
                text: '',
                detail: `Interactive ${el.tagName.toLowerCase()} has no accessible name`
              });
            }

            // Small tap target check at 390 width
            if (vpWidth === 390) {
              if (rect.width < 24 || rect.height < 24) {
                if (!el.classList.contains('sr-only') && !el.closest('.sr-only, .cm-vh, .yr-app-shell__sr, .visually-hidden')) {
                  list.push({
                    tab: tabName,
                    viewport: `${vpWidth}x${vpHeight}`,
                    theme: curTheme,
                    kind: 'small-target',
                    target: getTarget(el),
                    text: name.slice(0, 60),
                    detail: `size ${Math.round(rect.width * 10) / 10}x${Math.round(rect.height * 10) / 10}px is smaller than 24x24px`
                  });
                }
              }
            }

            // Outside viewport check:
            // Only when the element's visible rect is cut by the VIEWPORT (not by a scroll container) and the page itself cannot scroll to it
            const cr = getAncestorClippedRect(el);
            if (cr) {
              const cutRight = (cr.left < window.innerWidth && cr.right > window.innerWidth + 2) && !canPageScrollX;
              const cutLeft = (cr.left < -2 && cr.right > 0 && cr.left > -200);
              const cutBottom = (cr.top < window.innerHeight && cr.bottom > window.innerHeight + 2) && !canPageScrollY;
              const cutTop = (cr.top < -2 && cr.bottom > 0 && cr.top > -200);

              if (cutRight || cutLeft || cutBottom || cutTop) {
                const cuts = [];
                if (cutRight) cuts.push(`right bound [${Math.round(cr.left)}, ${Math.round(cr.right)}] extends beyond viewport width ${window.innerWidth}`);
                if (cutLeft) cuts.push(`left bound [${Math.round(cr.left)}, ${Math.round(cr.right)}] extends before 0`);
                if (cutBottom) cuts.push(`bottom bound [${Math.round(cr.top)}, ${Math.round(cr.bottom)}] extends beyond viewport height ${window.innerHeight}`);
                if (cutTop) cuts.push(`top bound [${Math.round(cr.top)}, ${Math.round(cr.bottom)}] extends before 0`);

                list.push({
                  tab: tabName,
                  viewport: `${vpWidth}x${vpHeight}`,
                  theme: curTheme,
                  kind: 'control-outside-viewport',
                  target: getTarget(el),
                  text: name.slice(0, 60),
                  detail: `Cut by viewport and page cannot scroll: ${cuts.join('; ')}`
                });
              }
            }

            if (vr.width >= 4 && vr.height >= 4) {
              visibleInteractives.push({ el, vr, name });
            }
          }

          // Overlap check: compute on visible rects only, confirm with elementFromPoint
          for (let i = 0; i < visibleInteractives.length; i++) {
            const a = visibleInteractives[i];
            for (let j = i + 1; j < visibleInteractives.length; j++) {
              const b = visibleInteractives[j];
              if (a.el.contains(b.el) || b.el.contains(a.el)) continue;

              const x1 = Math.max(a.vr.left, b.vr.left);
              const y1 = Math.max(a.vr.top, b.vr.top);
              const x2 = Math.min(a.vr.right, b.vr.right);
              const y2 = Math.min(a.vr.bottom, b.vr.bottom);

              if (x2 > x1 + 1 && y2 > y1 + 1) {
                const overlapArea = (x2 - x1) * (y2 - y1);
                const areaA = a.vr.width * a.vr.height;
                const areaB = b.vr.width * b.vr.height;
                const minArea = Math.min(areaA, areaB);
                if (minArea > 0) {
                  const ratio = overlapArea / minArea;
                  if (ratio > 0.20 && overlapArea >= 16) {
                    const cx = Math.floor((x1 + x2) / 2);
                    const cy = Math.floor((y1 + y2) / 2);
                    const topEl = document.elementFromPoint(cx, cy);
                    if (topEl) {
                      const isA = a.el.contains(topEl);
                      const isB = b.el.contains(topEl);

                      let covering = null;
                      let covered = null;
                      let coveringName = '';
                      let coveredName = '';

                      if (isA && !isB) {
                        covering = a.el;
                        covered = b.el;
                        coveringName = a.name;
                        coveredName = b.name;
                      } else if (isB && !isA) {
                        covering = b.el;
                        covered = a.el;
                        coveringName = b.name;
                        coveredName = a.name;
                      }

                      if (covering && covered) {
                        const coveringTarget = getTarget(covering);
                        const coveredTarget = getTarget(covered);
                        list.push({
                          tab: tabName,
                          viewport: `${vpWidth}x${vpHeight}`,
                          theme: curTheme,
                          kind: 'control-overlap',
                          target: `${coveringTarget} covers ${coveredTarget}`,
                          text: `"${coveringName.slice(0, 30)}" covers "${coveredName.slice(0, 30)}"`,
                          detail: `overlap ratio ${(ratio * 100).toFixed(1)}% > 20% (${Math.round(overlapArea)}px² of ${Math.round(minArea)}px²); ${coveringTarget} covers ${coveredTarget} at (${cx}, ${cy})`
                        });
                      }
                    }
                  }
                }
              }
            }
          }

          return list;
        }, { tabName: tab, vpWidth: vp.width, vpHeight: vp.height, curTheme: theme });

        issues.push(...domIssues);
        log(`  [${tab}] ${domIssues.length} issues`);
      }
    }

    await ctx.close();
  }

  await browser.close();

  // Write report.json
  const reportPath = path.join(outDir, 'report.json');
  fs.writeFileSync(reportPath, JSON.stringify(issues, null, 2), 'utf8');
  log(`\nWrote full report to ${reportPath} (${issues.length} total items)`);

  // Write summary.md
  const summaryMd = generateSummary(issues);
  const summaryPath = path.join(outDir, 'summary.md');
  fs.writeFileSync(summaryPath, summaryMd, 'utf8');
  log(`Wrote summary to ${summaryPath}`);

  return { issues, summaryMd };
}

function vpHeight(vp) {
  return vp.height;
}

// Direct execution
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const options = parseArgs(process.argv.slice(2));
  runCrawl(options).catch(err => {
    console.error('Crawler failed:', err);
    process.exit(1);
  });
}
