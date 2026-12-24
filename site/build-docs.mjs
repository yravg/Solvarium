#!/usr/bin/env node
// Generates the static Solvarium documentation portal from docs/user-guide/*.md
// and docs/brand/readme/*.webp with zero external runtime dependencies or CDN requests.
//
// Usage:
//   node site/build-docs.mjs [--out <dir>]
// Default output directory: site/docs-dist/
import { mkdirSync, readFileSync, writeFileSync, copyFileSync, readdirSync, existsSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkDocs } from './check-docs.mjs';
import { SECONDARY_SCREEN_GUIDES } from '../app/src/help/plannerGuidesMap.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const GUIDE_DIR = path.join(ROOT, 'docs', 'user-guide');
const IMG_SRC_DIR = path.join(ROOT, 'docs', 'brand', 'readme');
const GUIDE_IMG_DIR = path.join(GUIDE_DIR, 'images');
const SITE_SHOTS_DIR = path.join(HERE, 'public', 'assets', 'screenshots');

const args = process.argv.slice(2);
const outIdx = args.indexOf('--out');
const OUT_DIR = outIdx >= 0 && args[outIdx + 1]
  ? path.resolve(args[outIdx + 1])
  : path.join(HERE, 'docs-dist');

const CHAPTERS = [
  { md: 'README.md', slug: 'index.html', navTitle: 'Overview', short: 'Choose a planning task' },
  { md: '08-evaluate-solvarium.md', slug: '08-evaluate-solvarium.html', navTitle: 'Evaluate Solvarium', short: 'Try a handover review with demo data' },
  { md: '01-install-and-start.md', slug: '01-install-and-start.html', navTitle: '1. Install & Start', short: 'Windows, Mac, Linux, /demo' },
  { md: '02-first-project-and-modes.md', slug: '02-first-project-and-modes.html', navTitle: '2. First Project & Modes', short: 'Simple, Modern, Classic P6' },
  { md: '03-formats-slv-p6-spider-msp.md', slug: '03-formats-slv-p6-spider-msp.html', navTitle: '3. File Formats', short: '.slv, XER, Spider, MSP, Excel' },
  { md: '04-scheduling-leveling-analysis.md', slug: '04-scheduling-leveling-analysis.html', navTitle: '4. Scheduling & Analysis', short: 'F9 CPM, Leveling, DCMA, Risk' },
  { md: '05-benchmarks-and-cli.md', slug: '05-benchmarks-and-cli.html', navTitle: '5. Benchmarks & CLI', short: 'F212 ScaleArena, CLI and MCP tools' },
  { md: '06-faq.md', slug: '06-faq.html', navTitle: '6. FAQ & Privacy', short: 'Storage, AI, backups and licensing' },
  { md: '07-solver-plugins-python-benchmarks.md', slug: '07-solver-plugins-python-benchmarks.html', navTitle: '7. Solver Plugins', short: 'Python, HTTP and browser benchmarks' },
  { md: '10-getting-started.md', slug: '10-getting-started.html', navTitle: 'Getting Started', short: 'Modes, menus, Ctrl+K, F-numbers', group: 'tasks' },
  { md: '11-open-demo-project.md', slug: '11-open-demo-project.html', navTitle: 'Open Demo Project', short: 'F11 Demos, Riverside Depot, MeuPredio', group: 'tasks' },
  { md: '12-import-schedules.md', slug: '12-import-schedules.html', navTitle: 'Import Schedules', short: 'F16 import checks and P6 trial', group: 'tasks' },
  { md: '13-build-schedule-from-scratch.md', slug: '13-build-schedule-from-scratch.html', navTitle: 'Build from Scratch', short: 'F21 WBS, F01, F03 Calendars, F17', group: 'tasks' },
  { md: '14-schedule-f9-critical-path.md', slug: '14-schedule-f9-critical-path.html', navTitle: 'Schedule (F9) & Float', short: 'Critical path, F06 Drag, F53 Why?', group: 'tasks' },
  { md: '15-baselines-and-compare.md', slug: '15-baselines-and-compare.html', navTitle: 'Baselines & Compare', short: 'F209 Baselines Manager, F36 Diff', group: 'tasks' },
  { md: '16-weekly-progress-lookahead.md', slug: '16-weekly-progress-lookahead.html', navTitle: 'Progress & Look-Ahead', short: 'F218 Data Date, 2W/3W/6W Excel', group: 'tasks' },
  { md: '17-recovery-and-delay-tia.md', slug: '17-recovery-and-delay-tia.html', navTitle: 'Recovery & Delay (TIA)', short: 'F219 Recovery Lab, F113 TIA Wizard', group: 'tasks' },
  { md: '18-reports-and-export.md', slug: '18-reports-and-export.html', navTitle: 'Reports & Export', short: 'F12 exports and F47 reports', group: 'tasks' },
  { md: '19-planner-glossary.md', slug: '19-planner-glossary.html', navTitle: 'Planner Glossary', short: 'P6 / MSP / Spider → F-Numbers', group: 'tasks' },
  ...SECONDARY_SCREEN_GUIDES.map((g) => ({
    md: g.file,
    slug: g.slug,
    navTitle: g.title,
    short: g.short,
    group: 'screens',
  })),
];

function esc(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function slugify(s) {
  return String(s)
    .toLowerCase()
    .replace(/`([^`]+)`/g, '$1')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'section';
}

function rewriteHref(href) {
  if (/^https?:\/\/solvarium\.yraveragehub\.io\/demo\/?$/.test(href)) return '/demo';
  const mdMatch = href.match(/^([0-9]{2}-[\w-]+|README)\.md(#.*)?$/);
  if (mdMatch) {
    const target = mdMatch[1] === 'README' ? 'index.html' : `${mdMatch[1]}.html`;
    return `/docs/${target}${mdMatch[2] || ''}`;
  }
  const scrMatch = href.match(/^screens\/(f[0-9]+-[\w-]+)\.md(#.*)?$/i);
  if (scrMatch) {
    return `/docs/screen-${scrMatch[1].toLowerCase()}.html${scrMatch[2] || ''}`;
  }
  if (href.startsWith('../ops/')) return `https://github.com/yravg/Solvarium/blob/main/docs/${href.slice(3)}`;
  if (href.startsWith('../../')) return `https://github.com/yravg/Solvarium/blob/main/${href.slice(6)}`;
  if (href.startsWith('../')) return `https://github.com/yravg/Solvarium/blob/main/docs/${href.slice(3)}`;
  return href;
}

function renderInline(raw) {
  const tokens = [];
  let s = raw.replace(/`([^`]+)`/g, (_, code) => {
    const id = tokens.length;
    tokens.push(`<code>${esc(code)}</code>`);
    return `\u0000T${id}\u0000`;
  });
  s = esc(s);
  s = s.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label, href) => {
    const cleanHref = rewriteHref(href.replace(/&amp;/g, '&'));
    const external = /^https?:\/\//.test(cleanHref);
    const attrs = external ? ' target="_blank" rel="noopener noreferrer"' : '';
    return `<a href="${esc(cleanHref)}"${attrs}>${label}</a>`;
  });
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  s = s.replace(/\u0000T(\d+)\u0000/g, (_, idx) => tokens[Number(idx)]);
  return s;
}

function renderMermaidDiagram(code) {
  const trimmed = code.trim();
  if (trimmed.startsWith('flowchart')) {
    const nodes = [];
    for (const m of trimmed.matchAll(/([A-Z0-9]+)\["([^"]+)"\]/g)) {
      const parts = m[2].split(/<br\s*\/?>/i).map((x) => x.trim());
      nodes.push({ id: m[1], title: parts[0] || '', sub: parts[1] || '' });
    }
    if (nodes.length) {
      const items = nodes.map((n, i) => `
        <div class="doc-flow-step">
          <span class="doc-flow-num">${i + 1}</span>
          <strong>${esc(n.title.replace(/^\d+\.\s*/, ''))}</strong>
          ${n.sub ? `<span>${esc(n.sub)}</span>` : ''}
        </div>`).join('<div class="doc-flow-arrow" aria-hidden="true">→</div>');
      return `<div class="doc-diagram doc-flow" role="img" aria-label="Solvarium workflow diagram">${items}</div>`;
    }
  }
  if (trimmed.startsWith('sequenceDiagram')) {
    const steps = [
      { from: 'User', to: 'Solvarium Launcher', text: 'Double-click Solvarium (or run solvarium start)' },
      { from: 'Launcher', to: 'solvarium-server (Rust)', text: 'Start local server on 127.0.0.1:33033 (or reuse running PID) and wait for GET /healthz 200' },
      { from: 'Browser', to: 'solvarium-server', text: 'Load web app + solvarium_wasm.wasm over loopback' },
      { from: 'Browser (WASM)', to: 'Local Machine', text: 'Run CPM, Leveling, DCMA 14, Risk & I/O locally in WebAssembly' },
    ];
    const rows = steps.map((st, idx) => `
      <li class="doc-seq-row">
        <span class="doc-seq-idx">${idx + 1}</span>
        <div class="doc-seq-body">
          <div class="doc-seq-actors"><b>${esc(st.from)}</b> <span aria-hidden="true">→</span> <b>${esc(st.to)}</b></div>
          <p>${esc(st.text)}</p>
        </div>
      </li>`).join('');
    return `<div class="doc-diagram doc-seq" role="region" aria-label="Zero-Docker Launcher sequence"><ol class="doc-seq-list">${rows}</ol></div>`;
  }
  return `<pre class="doc-code"><code>${esc(trimmed)}</code></pre>`;
}

function renderMarkdown(md) {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const out = [];
  const headings = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }

    if (line.startsWith('```')) {
      const lang = line.slice(3).trim().toLowerCase();
      const buf = [];
      i++;
      while (i < lines.length && !lines[i].startsWith('```')) {
        buf.push(lines[i]);
        i++;
      }
      i++;
      if (lang === 'mermaid') {
        out.push(renderMermaidDiagram(buf.join('\n')));
      } else {
        const cls = lang ? ` class="lang-${esc(lang)}"` : '';
        out.push(`<div class="doc-code-wrap"><pre class="doc-code"><code${cls}>${esc(buf.join('\n'))}</code></pre></div>`);
      }
      continue;
    }

    const imgLine = line.match(/<img\s+[^>]*src="([^"]+)"[^>]*alt="([^"]*)"[^>]*>/i);
    if (imgLine) {
      const src = imgLine[1]
        .replace(/^\.\.\/brand\/readme\//, '/docs/images/')
        .replace(/^images\//, '/docs/images/');
      const alt = imgLine[2];
      out.push(`<figure class="doc-figure"><img src="${esc(src)}" alt="${esc(alt)}" loading="lazy" decoding="async"><figcaption>${esc(alt)}</figcaption></figure>`);
      i++;
      continue;
    }

    if (/^---+$/.test(line.trim())) {
      out.push('<hr class="doc-hr">');
      i++;
      continue;
    }

    const hMatch = line.match(/^(#{1,3})\s+(.+)$/);
    if (hMatch) {
      const level = hMatch[1].length;
      const text = hMatch[2].trim();
      const id = slugify(text);
      if (level >= 2) headings.push({ level, text: text.replace(/`([^`]+)`/g, '$1'), id });
      out.push(`<h${level} id="${esc(id)}">${renderInline(text)}</h${level}>`);
      i++;
      continue;
    }

    if (line.trim().startsWith('>')) {
      const bq = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        bq.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      out.push(`<blockquote class="doc-callout"><p>${renderInline(bq.join(' '))}</p></blockquote>`);
      continue;
    }

    if (line.trim().startsWith('|') && i + 1 < lines.length && /^\|[\s:|-]+\|$/.test(lines[i + 1].trim())) {
      const parseRow = (r) => r.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
      const headers = parseRow(line);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        rows.push(parseRow(lines[i]));
        i++;
      }
      const ths = headers.map((h) => `<th>${renderInline(h)}</th>`).join('');
      const trs = rows.map((r) => `<tr>${r.map((c) => `<td>${renderInline(c)}</td>`).join('')}</tr>`).join('');
      out.push(`<div class="doc-table-wrap"><table class="doc-table"><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table></div>`);
      continue;
    }

    if (/^\s*[-*]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        items.push(`<li>${renderInline(lines[i].replace(/^\s*[-*]\s+/, ''))}</li>`);
        i++;
      }
      out.push(`<ul class="doc-list">${items.join('')}</ul>`);
      continue;
    }

    if (/^\s*\d+\.\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        let itemText = lines[i].replace(/^\s*\d+\.\s+/, '');
        i++;
        const subLines = [];
        while (i < lines.length && (/^\s{2,}[-*]\s+/.test(lines[i]) || /^\s{2,}>\s?/.test(lines[i]))) {
          subLines.push(lines[i]);
          i++;
        }
        let subHtml = '';
        if (subLines.length) {
          const bullets = subLines.filter((l) => /^\s{2,}[-*]\s+/.test(l));
          const notes = subLines.filter((l) => /^\s{2,}>\s?/.test(l));
          if (bullets.length) {
            subHtml += `<ul class="doc-list doc-sublist">${bullets.map((b) => `<li>${renderInline(b.replace(/^\s+[-*]\s+/, ''))}</li>`).join('')}</ul>`;
          }
          if (notes.length) {
            subHtml += `<blockquote class="doc-callout">${notes.map((n) => `<p>${renderInline(n.replace(/^\s+>\s?/, ''))}</p>`).join('')}</blockquote>`;
          }
        }
        items.push(`<li>${renderInline(itemText)}${subHtml}</li>`);
      }
      out.push(`<ol class="doc-list doc-olist">${items.join('')}</ol>`);
      continue;
    }

    const para = [line.trim()];
    i++;
    while (i < lines.length && lines[i].trim() && !/^(#{1,3}\s|```|>|\||[-*]\s|\d+\.\s|---+$|<p\b)/.test(lines[i].trim())) {
      para.push(lines[i].trim());
      i++;
    }
    out.push(`<p>${renderInline(para.join(' '))}</p>`);
  }

  return { html: out.join('\n'), headings };
}

const DOCS_CSS = `/* Solvarium Documentation Portal — zero third-party requests, self-hosted fonts */
@font-face { font-family: 'Space Grotesk'; src: url('/site/assets/fonts/space-grotesk-latin.woff2') format('woff2'); font-weight: 500 700; font-display: swap; }
@font-face { font-family: 'IBM Plex Sans'; src: url('/site/assets/fonts/ibm-plex-sans-latin.woff2') format('woff2'); font-weight: 400 700; font-display: swap; }
@font-face { font-family: 'IBM Plex Mono'; src: url('/site/assets/fonts/ibm-plex-mono-400-latin.woff2') format('woff2'); font-weight: 400; font-display: swap; }
@font-face { font-family: 'IBM Plex Mono'; src: url('/site/assets/fonts/ibm-plex-mono-500-latin.woff2') format('woff2'); font-weight: 500 600; font-display: swap; }

:root {
  --bg: #f8fafc;
  --surface: #ffffff;
  --surface-2: #f1f5f9;
  --ink: #0f172a;
  --ink-2: #334155;
  --muted: #64748b;
  --line: #e2e8f0;
  --accent: #0f766e;
  --accent-bg: #f0fdfa;
  --accent-line: #99f6e4;
  --indigo: #4f46e5;
  --code-bg: #0f172a;
  --code-ink: #e2e8f0;
  --radius: 10px;
  --font-display: 'Space Grotesk', system-ui, -apple-system, sans-serif;
  --font-sans: 'IBM Plex Sans', system-ui, -apple-system, sans-serif;
  --font-mono: 'IBM Plex Mono', ui-monospace, SFMono-Regular, monospace;
}

*, *::before, *::after { box-sizing: border-box; }
html { scroll-behavior: smooth; }
body {
  margin: 0;
  background: var(--bg);
  color: var(--ink);
  font-family: var(--font-sans);
  font-size: 16px;
  line-height: 1.65;
  overflow-x: hidden;
}

.doc-header {
  position: sticky;
  top: 0;
  z-index: 40;
  background: rgba(255, 255, 255, 0.94);
  backdrop-filter: blur(10px);
  border-bottom: 1px solid var(--line);
}
.doc-header-in {
  max-width: 1320px;
  margin: 0 auto;
  padding: 0 20px;
  height: 60px;
  display: flex;
  align-items: center;
  gap: 16px;
}
.doc-brand {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  font-family: var(--font-display);
  font-weight: 700;
  font-size: 18px;
  color: var(--ink);
  text-decoration: none;
  flex: none;
}
.doc-brand img { width: 28px; height: 28px; border-radius: 7px; }
.doc-badge {
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 600;
  padding: 2px 7px;
  border-radius: 999px;
  background: var(--accent-bg);
  color: var(--accent);
  border: 1px solid var(--accent-line);
}
.doc-top-nav {
  display: flex;
  align-items: center;
  gap: 18px;
  margin-left: auto;
}
.doc-top-nav a {
  color: var(--ink-2);
  text-decoration: none;
  font-size: 14px;
  font-weight: 500;
}
.doc-top-nav a:hover { color: var(--accent); }
.doc-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 7px 14px;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 600;
  text-decoration: none;
  background: var(--ink);
  color: #ffffff !important;
  white-space: nowrap;
}
.doc-btn:hover { background: var(--accent); }
.doc-btn-line {
  background: var(--surface);
  color: var(--ink) !important;
  border: 1px solid var(--line);
}
.doc-btn-line:hover { border-color: var(--ink); background: var(--surface-2); }
.doc-menu-btn {
  display: none;
  margin-left: auto;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 8px;
  padding: 6px 10px;
  font-family: var(--font-sans);
  font-size: 13px;
  font-weight: 600;
  color: var(--ink);
  cursor: pointer;
}

.doc-shell {
  max-width: 1320px;
  margin: 0 auto;
  display: grid;
  grid-template-columns: 270px minmax(0, 1fr);
  gap: 32px;
  padding: 28px 20px 64px;
}

.doc-side {
  position: sticky;
  top: 84px;
  align-self: start;
  max-height: calc(100vh - 104px);
  overflow-y: auto;
  padding-right: 8px;
}
.doc-search-wrap { position: relative; margin-bottom: 18px; }
.doc-search {
  width: 100%;
  padding: 9px 12px;
  border-radius: 8px;
  border: 1px solid var(--line);
  background: var(--surface);
  font-family: var(--font-sans);
  font-size: 14px;
  color: var(--ink);
}
.doc-search:focus { outline: 2px solid var(--accent); outline-offset: 1px; }
.doc-search-results {
  margin-top: 8px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 8px;
  box-shadow: 0 10px 24px rgba(15, 23, 42, 0.08);
  overflow: hidden;
}
.doc-search-results[hidden] { display: none; }
.doc-search-results a {
  display: block;
  padding: 9px 12px;
  border-bottom: 1px solid var(--line);
  text-decoration: none;
  color: var(--ink);
  font-size: 13px;
}
.doc-search-results a:last-child { border-bottom: 0; }
.doc-search-results a:hover { background: var(--accent-bg); }
.doc-search-results small { display: block; color: var(--muted); font-size: 11px; margin-top: 2px; }

.doc-nav-label {
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--muted);
  margin: 0 0 10px 8px;
}
.doc-nav { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.doc-nav a {
  display: block;
  padding: 9px 12px;
  border-radius: 8px;
  text-decoration: none;
  color: var(--ink-2);
  font-size: 14px;
  font-weight: 500;
  border: 1px solid transparent;
}
.doc-nav a small { display: block; font-size: 12px; color: var(--muted); font-weight: 400; margin-top: 1px; }
.doc-nav a:hover { background: var(--surface); color: var(--ink); border-color: var(--line); }
.doc-nav a.active {
  background: var(--accent-bg);
  color: var(--accent);
  border-color: var(--accent-line);
  font-weight: 600;
}
.doc-nav a.active small { color: var(--accent); opacity: 0.85; }
.doc-nav-group { margin-top: 18px; padding-top: 14px; border-top: 1px solid var(--line); }
.doc-nav-group summary {
  cursor: pointer;
  list-style: none;
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--muted);
  margin: 0 0 8px 8px;
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.doc-nav-group summary::-webkit-details-marker { display: none; }
.doc-nav-group summary::after { content: '▸'; font-size: 12px; }
.doc-nav-group[open] summary::after { content: '▾'; }

.doc-toc {
  margin-top: 22px;
  padding-top: 16px;
  border-top: 1px solid var(--line);
}
.doc-toc ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.doc-toc a {
  display: block;
  padding: 4px 8px;
  font-size: 13px;
  color: var(--muted);
  text-decoration: none;
  border-radius: 6px;
}
.doc-toc a:hover { color: var(--ink); background: var(--surface-2); }
.doc-toc li.lvl-3 a { padding-left: 20px; font-size: 12px; }

.doc-main {
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 14px;
  padding: 36px 42px;
  min-width: 0;
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.04);
}
.doc-main h1 {
  font-family: var(--font-display);
  font-size: clamp(1.75rem, 3vw, 2.25rem);
  line-height: 1.2;
  margin: 0 0 18px;
  letter-spacing: -0.02em;
}
.doc-main h2 {
  font-family: var(--font-display);
  font-size: 1.35rem;
  line-height: 1.3;
  margin: 32px 0 12px;
  padding-top: 14px;
  border-top: 1px solid var(--line);
  scroll-margin-top: 80px;
}
.doc-main h3 {
  font-family: var(--font-display);
  font-size: 1.08rem;
  margin: 22px 0 8px;
  scroll-margin-top: 80px;
}
.doc-main p { margin: 0 0 14px; color: var(--ink-2); }
.doc-main a { color: var(--accent); text-underline-offset: 2px; }
.doc-main a:hover { color: var(--indigo); }
.doc-main code {
  font-family: var(--font-mono);
  font-size: 0.88em;
  background: var(--surface-2);
  padding: 2px 6px;
  border-radius: 5px;
  color: var(--ink);
  word-break: break-word;
}
.doc-code-wrap { margin: 16px 0; overflow-x: auto; border-radius: var(--radius); }
.doc-code {
  margin: 0;
  padding: 16px 18px;
  background: var(--code-bg);
  color: var(--code-ink);
  border-radius: var(--radius);
  font-family: var(--font-mono);
  font-size: 13px;
  line-height: 1.55;
  overflow-x: auto;
}
.doc-code code { background: transparent; color: inherit; padding: 0; word-break: normal; }
.doc-list { margin: 0 0 16px; padding-left: 22px; color: var(--ink-2); }
.doc-list li { margin-bottom: 6px; }
.doc-sublist { margin-top: 8px; margin-bottom: 8px; }
.doc-callout {
  margin: 16px 0;
  padding: 12px 16px;
  border-left: 4px solid var(--accent);
  background: var(--accent-bg);
  border-radius: 0 8px 8px 0;
  color: var(--ink);
}
.doc-callout p { margin: 0; color: var(--ink); font-size: 14px; }
.doc-hr { border: 0; border-top: 1px solid var(--line); margin: 26px 0; }
.doc-table-wrap { overflow-x: auto; margin: 18px 0; border: 1px solid var(--line); border-radius: var(--radius); }
.doc-table { width: 100%; border-collapse: collapse; font-size: 14px; }
.doc-table th, .doc-table td { padding: 10px 14px; text-align: left; border-bottom: 1px solid var(--line); vertical-align: top; }
.doc-table th { background: var(--surface-2); font-weight: 600; color: var(--ink); }
.doc-table tr:last-child td { border-bottom: 0; }
.doc-figure { margin: 22px 0; padding: 10px; background: var(--surface-2); border: 1px solid var(--line); border-radius: 12px; text-align: center; }
.doc-figure img { display: block; width: 100%; max-width: 100%; height: auto; border-radius: 8px; }
.doc-figure figcaption { margin-top: 8px; font-size: 13px; color: var(--muted); }

.doc-diagram {
  margin: 20px 0;
  padding: 18px;
  background: var(--surface-2);
  border: 1px solid var(--line);
  border-radius: 12px;
}
.doc-flow {
  display: flex;
  flex-wrap: wrap;
  align-items: stretch;
  gap: 10px;
}
.doc-flow-step {
  flex: 1 1 140px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 10px;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.doc-flow-num {
  width: 22px;
  height: 22px;
  border-radius: 999px;
  background: var(--accent);
  color: #ffffff;
  font-family: var(--font-mono);
  font-size: 12px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.doc-flow-step strong { font-size: 13px; color: var(--ink); }
.doc-flow-step span { font-size: 12px; color: var(--muted); }
.doc-flow-arrow { display: flex; align-items: center; color: var(--muted); font-weight: 700; }
.doc-seq-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 10px; }
.doc-seq-row {
  display: grid;
  grid-template-columns: 28px minmax(0, 1fr);
  gap: 12px;
  align-items: start;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 10px;
  padding: 12px 14px;
}
.doc-seq-idx {
  width: 26px;
  height: 26px;
  border-radius: 999px;
  background: var(--ink);
  color: #ffffff;
  font-family: var(--font-mono);
  font-size: 12px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.doc-seq-actors { font-size: 13px; color: var(--accent); margin-bottom: 2px; }
.doc-seq-body p { margin: 0; font-size: 14px; color: var(--ink-2); }

.doc-pager {
  margin-top: 36px;
  padding-top: 22px;
  border-top: 1px solid var(--line);
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 14px;
}
.doc-pager a {
  display: block;
  padding: 14px 16px;
  border: 1px solid var(--line);
  border-radius: 10px;
  text-decoration: none;
  color: var(--ink);
  background: var(--bg);
}
.doc-pager a:hover { border-color: var(--accent); background: var(--accent-bg); }
.doc-pager span { display: block; font-size: 12px; color: var(--muted); margin-bottom: 2px; }
.doc-pager strong { font-size: 14px; font-family: var(--font-display); }
.doc-pager .next { text-align: right; grid-column: 2; }

.doc-footer {
  max-width: 1320px;
  margin: 0 auto;
  padding: 0 20px 40px;
  color: var(--muted);
  font-size: 13px;
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 12px;
}
.doc-footer a { color: var(--ink-2); text-decoration: none; }
.doc-footer a:hover { color: var(--accent); }
.doc-footer-links { display: flex; flex-wrap: wrap; gap: 16px; }

@media (max-width: 900px) {
  .doc-top-nav { display: none; }
  .doc-menu-btn { display: inline-flex; align-items: center; }
  .doc-shell { grid-template-columns: minmax(0, 1fr); gap: 18px; padding: 16px 14px 48px; }
  .doc-side {
    position: static;
    max-height: none;
    padding: 14px;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: 12px;
    display: none;
  }
  .doc-side.open { display: block; }
  .doc-main { padding: 22px 18px; }
  .doc-pager { grid-template-columns: 1fr; }
  .doc-pager .next { grid-column: auto; text-align: left; }
  .doc-flow-arrow { display: none; }
}
`;

const DOCS_JS = `(() => {
  const menuBtn = document.getElementById('doc-menu-btn');
  const side = document.getElementById('doc-side');
  if (menuBtn && side) {
    menuBtn.addEventListener('click', () => {
      const open = side.classList.toggle('open');
      menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
  }
  const input = document.getElementById('doc-search');
  const box = document.getElementById('doc-search-results');
  if (!input || !box) return;
  let index = null;
  async function loadIndex() {
    if (index) return index;
    try {
      const r = await fetch('/docs/search-index.json');
      index = r.ok ? await r.json() : [];
    } catch { index = []; }
    return index;
  }
  input.addEventListener('input', async () => {
    const q = input.value.trim().toLowerCase();
    if (!q) { box.hidden = true; box.innerHTML = ''; return; }
    const items = await loadIndex();
    const hits = items.filter((it) => it.title.toLowerCase().includes(q) || it.text.toLowerCase().includes(q)).slice(0, 8);
    if (!hits.length) {
      box.innerHTML = '<a href="/docs/">No matching chapters<small>Try "Windows", "XER", "F9", "DCMA", or "demo"</small></a>';
      box.hidden = false;
      return;
    }
    box.innerHTML = hits.map((h) => {
      const a = document.createElement('a');
      a.href = h.url;
      a.textContent = h.title;
      const sm = document.createElement('small');
      sm.textContent = h.section;
      a.appendChild(sm);
      return a.outerHTML;
    }).join('');
    box.hidden = false;
  });
})();
`;

function buildPage(chapter, idx, rendered, headings) {
  const prev = idx > 0 ? CHAPTERS[idx - 1] : null;
  const next = idx + 1 < CHAPTERS.length ? CHAPTERS[idx + 1] : null;
  const mainChapters = CHAPTERS.filter((c) => c.group !== 'screens');
  const screenChapters = CHAPTERS.filter((c) => c.group === 'screens');
  const renderNavItem = (c) => {
    const active = c.slug === chapter.slug ? ' class="active" aria-current="page"' : '';
    const href = c.slug === 'index.html' ? '/docs/' : `/docs/${c.slug}`;
    return `<li><a href="${href}"${active}>${esc(c.navTitle)}<small>${esc(c.short)}</small></a></li>`;
  };
  const navItems = mainChapters.map(renderNavItem).join('\n');
  const screenNavItems = screenChapters.map(renderNavItem).join('\n');
  const screenNavHtml = screenChapters.length
    ? `<details class="doc-nav-group"${chapter.group === 'screens' ? ' open' : ''}><summary>Screen Guides (${screenChapters.length})</summary><ul class="doc-nav">${screenNavItems}</ul></details>`
    : '';

  const tocHtml = headings.length
    ? `<div class="doc-toc"><p class="doc-nav-label">On this page</p><ul>${headings.map((h) => `<li class="lvl-${h.level}"><a href="#${esc(h.id)}">${esc(h.text)}</a></li>`).join('')}</ul></div>`
    : '';

  const pagerHtml = `
    <nav class="doc-pager" aria-label="Chapter navigation">
      ${prev ? `<a class="prev" href="${prev.slug === 'index.html' ? '/docs/' : `/docs/${prev.slug}`}"><span>← Previous</span><strong>${esc(prev.navTitle)}</strong></a>` : ''}
      ${next ? `<a class="next" href="/docs/${next.slug}"><span>Next →</span><strong>${esc(next.navTitle)}</strong></a>` : ''}
    </nav>`;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(chapter.navTitle)} · Solvarium Docs</title>
<meta name="description" content="Solvarium user guide: ${esc(chapter.short)}. Local-first Rust + WebAssembly project scheduling.">
<meta name="referrer" content="no-referrer">
<link rel="icon" href="/site/assets/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/docs/docs.css">
<script src="/docs/docs.js" defer></script>
</head>
<body>
<header class="doc-header">
  <div class="doc-header-in">
    <a class="doc-brand" href="/"><img src="/site/assets/favicon.svg" alt="" width="28" height="28">Solvarium</a>
    <span class="doc-badge">Docs</span>
    <nav class="doc-top-nav" aria-label="Primary">
      <a href="/">Home</a>
      <a href="/docs/">User Guide</a>
      <a href="https://github.com/yravg/Solvarium" target="_blank" rel="noopener noreferrer">GitHub</a>
      <a class="doc-btn doc-btn-line" href="/login">Sign In</a>
      <a class="doc-btn" href="/demo">Try in Browser</a>
    </nav>
    <button type="button" class="doc-menu-btn" id="doc-menu-btn" aria-expanded="false" aria-controls="doc-side">Chapters</button>
  </div>
</header>

<div class="doc-shell">
  <aside class="doc-side" id="doc-side" aria-label="Documentation chapters">
    <div class="doc-search-wrap">
      <input class="doc-search" id="doc-search" type="search" placeholder="Search docs…" aria-label="Search documentation">
      <div class="doc-search-results" id="doc-search-results" hidden></div>
    </div>
    <p class="doc-nav-label">User Guide</p>
    <ul class="doc-nav">${navItems}</ul>
    ${screenNavHtml}
    ${tocHtml}
  </aside>

  <main class="doc-main" id="main">
    ${rendered}
    ${pagerHtml}
  </main>
</div>

<footer class="doc-footer">
  <span>© 2026 Solvarium · Local-first Rust + WebAssembly scheduling workbench</span>
  <div class="doc-footer-links">
    <a href="/">Home</a>
    <a href="/demo">Try Demo</a>
    <a href="/changelog">Changelog</a>
    <a href="https://github.com/yravg/Solvarium" target="_blank" rel="noopener noreferrer">GitHub</a>
    <a href="https://github.com/yravg/Solvarium/blob/main/LICENSE" target="_blank" rel="noopener noreferrer">Apache-2.0</a>
  </div>
</footer>
</body>
</html>
`;
}

export function buildDocs(outDir = OUT_DIR) {
  if (existsSync(outDir)) rmSync(outDir, { recursive: true, force: true });
  mkdirSync(path.join(outDir, 'images'), { recursive: true });
  mkdirSync(SITE_SHOTS_DIR, { recursive: true });

  const images = readdirSync(IMG_SRC_DIR).filter((f) => f.endsWith('.webp'));
  for (const img of images) {
    copyFileSync(path.join(IMG_SRC_DIR, img), path.join(outDir, 'images', img));
    copyFileSync(path.join(IMG_SRC_DIR, img), path.join(SITE_SHOTS_DIR, img));
  }
  let guideImages = 0;
  if (existsSync(GUIDE_IMG_DIR)) {
    const gImgs = readdirSync(GUIDE_IMG_DIR).filter((f) => /\.(webp|png)$/i.test(f));
    for (const img of gImgs) {
      copyFileSync(path.join(GUIDE_IMG_DIR, img), path.join(outDir, 'images', img));
      guideImages++;
    }
  }

  writeFileSync(path.join(outDir, 'docs.css'), DOCS_CSS);
  writeFileSync(path.join(outDir, 'docs.js'), DOCS_JS);

  const searchIndex = [];
  for (let idx = 0; idx < CHAPTERS.length; idx++) {
    const ch = CHAPTERS[idx];
    const mdPath = path.join(GUIDE_DIR, ch.md);
    const md = readFileSync(mdPath, 'utf8');
    const { html, headings } = renderMarkdown(md);
    const pageHtml = buildPage(ch, idx, html, headings);
    writeFileSync(path.join(outDir, ch.slug), pageHtml);
    const url = ch.slug === 'index.html' ? '/docs/' : `/docs/${ch.slug}`;
    searchIndex.push({
      title: ch.navTitle,
      section: ch.short,
      url,
      text: md.replace(/[#`*_\[\]()]/g, ' '),
    });
    for (const h of headings) {
      searchIndex.push({
        title: h.text,
        section: ch.navTitle,
        url: `${url}#${h.id}`,
        text: `${ch.navTitle} ${h.text}`,
      });
    }
  }
  checkDocs(GUIDE_DIR, outDir, CHAPTERS, searchIndex);
  writeFileSync(path.join(outDir, 'search-index.json'), JSON.stringify(searchIndex));
  return { pages: CHAPTERS.length, images: images.length + guideImages, outDir };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const res = buildDocs(OUT_DIR);
  console.log(`docs built: ${res.pages} pages, ${res.images} images -> ${res.outDir}`);
}
