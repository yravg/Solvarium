export const PLANNER_GUIDES = [
  {
    id: 'getting-started',
    file: '10-getting-started.md',
    slug: '10-getting-started.html',
    docsUrl: '/docs/10-getting-started.html',
    title: 'Getting Started with Solvarium',
    short: 'Modes, menus, Ctrl+K, F-numbers',
    category: 'Start',
    screenshot: 'guide-01-getting-started.webp',
    screens: ['F202', 'F203', 'F220', 'F28', 'F92', 'F102'],
    keywords: ['start', 'getting started', 'simple', 'modern', 'classic', 'p6', 'mode', 'menu', 'ctrl+k', 'search', 'f-number', 'help'],
  },
  {
    id: 'open-demo-project',
    file: '11-open-demo-project.md',
    slug: '11-open-demo-project.html',
    docsUrl: '/docs/11-open-demo-project.html',
    title: 'Open the Demo Project',
    short: 'F11 Demos, Riverside Depot, MeuPredio',
    category: 'Start',
    screenshot: 'guide-02-open-demo-project.webp',
    screens: ['F11', 'F05', 'F214', 'F75'],
    keywords: ['demo', 'sample', 'riverside', 'meupredio', 'bridge', 'turnaround', 'blueprint', 'projects home', 'f11', 'new tab', 'sandbox'],
  },
  {
    id: 'import-schedules',
    file: '12-import-schedules.md',
    slug: '12-import-schedules.html',
    docsUrl: '/docs/12-import-schedules.html',
    title: 'Import P6 XER, P6 XML, MS Project & Spider .sprj',
    short: 'F16 SolvaImport, F45 fidelity report',
    category: 'Exchange',
    screenshot: 'guide-03-import-schedules.webp',
    screens: ['F16', 'F13', 'F45'],
    keywords: ['import', 'xer', 'p6 xml', 'primavera', 'ms project', 'msp', 'mpp', 'spider', 'sprj', 'slv', 'excel', 'xlsx', 'f16', 'f45', 'solvaimport'],
  },
  {
    id: 'build-schedule-from-scratch',
    file: '13-build-schedule-from-scratch.md',
    slug: '13-build-schedule-from-scratch.html',
    docsUrl: '/docs/13-build-schedule-from-scratch.html',
    title: 'Build a Schedule from Scratch',
    short: 'WBS (F21), Activities (F01), Calendars (F03), Resources (F17)',
    category: 'Plan',
    screenshot: 'guide-04-build-schedule.webp',
    screens: ['F21', 'F20', 'F01', 'F03', 'F04', 'F17', 'F14', 'F23', 'F210', 'F213'],
    keywords: ['build', 'scratch', 'blank', 'wbs', 'phase', 'structures', 'activity', 'milestone', 'relationship', 'predecessor', 'successor', 'fs', 'ss', 'ff', 'lag', 'calendar', 'holiday', 'resource', 'crew', 'f21', 'f01', 'f03', 'f17'],
  },
  {
    id: 'schedule-f9-critical-path',
    file: '14-schedule-f9-critical-path.md',
    slug: '14-schedule-f9-critical-path.html',
    docsUrl: '/docs/14-schedule-f9-critical-path.html',
    title: 'Schedule (F9) and Read the Critical Path & Float',
    short: 'F9 CPM, Critical bars, Total Float (F06), Why? (F53)',
    category: 'Schedule',
    screenshot: 'guide-05-schedule-f9-critical-path.webp',
    screens: ['F07', 'F24', 'F22', 'F06', 'F10', 'F53', 'F110', 'F18', 'F44', 'F208', 'F85'],
    keywords: ['schedule', 'f9', 'cpm', 'critical path', 'total float', 'free float', 'slack', 'drag', 'why', 'trace logic', 'level', 'levelling', 'overload', 'f07', 'f06', 'f10', 'f53', 'f110', 'f208'],
  },
  {
    id: 'baselines-and-compare',
    file: '15-baselines-and-compare.md',
    slug: '15-baselines-and-compare.html',
    docsUrl: '/docs/15-baselines-and-compare.html',
    title: 'Set and Compare Baselines',
    short: 'F209 Baselines Manager, F36 Comparison',
    category: 'Control',
    screenshot: 'guide-06-baselines-and-compare.webp',
    screens: ['F209', 'F36'],
    keywords: ['baseline', 'maintain baseline', 'assign baseline', 'update baseline', 'restore', 'compare', 'comparison', 'visualizer', 'diff', 'variance', 'evm', 'f209', 'f36'],
  },
  {
    id: 'weekly-progress-lookahead',
    file: '16-weekly-progress-lookahead.md',
    slug: '16-weekly-progress-lookahead.html',
    docsUrl: '/docs/16-weekly-progress-lookahead.html',
    title: 'Weekly Progress Update and Look-Ahead',
    short: 'F218 Data Date, inline statusing, 2W/3W/6W Look-Ahead',
    category: 'Control',
    screenshot: 'guide-07-weekly-progress-lookahead.webp',
    screens: ['F218', 'F34', 'F54', 'F111'],
    keywords: ['progress', 'weekly', 'update', 'data date', 'status date', 'actual start', 'actual finish', 'remaining duration', 'percent complete', 'out of sequence', 'look-ahead', 'lookahead', '2w', '3w', '6w', 'excel', 'f218', 'f34', 'f54', 'f111'],
  },
  {
    id: 'recovery-and-delay-tia',
    file: '17-recovery-and-delay-tia.md',
    slug: '17-recovery-and-delay-tia.html',
    docsUrl: '/docs/17-recovery-and-delay-tia.html',
    title: 'Recovery and Delay Analysis (TIA)',
    short: 'F219 Recovery Lab, F113 TIA Wizard, F112 As-Planned vs As-Built',
    category: 'Risk & Forensics',
    screenshot: 'guide-08-recovery-and-delay-tia.webp',
    screens: ['F219', 'F113', 'F112', 'F80', 'F153', 'F66', 'F98'],
    keywords: ['recovery', 'what-if', 'crash', 'fast-track', 'calendar shift', 'delay', 'tia', 'time impact analysis', 'fragnet', 'eot', 'change order', 'variation order', 'as-planned', 'as-built', 'monte carlo', 'f219', 'f113', 'f112'],
  },
  {
    id: 'reports-and-export',
    file: '18-reports-and-export.md',
    slug: '18-reports-and-export.html',
    docsUrl: '/docs/18-reports-and-export.html',
    title: 'Reports and Export',
    short: 'F12 Export, F47 SolvaReport, S-Curves, PDF Print',
    category: 'Reports',
    screenshot: 'guide-09-reports-and-export.webp',
    screens: ['F12', 'F47', 'F159', 'F55', 'F99', 'F116'],
    keywords: ['report', 'export', 's-curve', 'earned hours', 'pdf', 'print', 'preview', 'xlsx', 'excel', 'xer', 'p6 xml', 'ms project', 'slv', 'svg', 'png', 'status pack', 'f12', 'f47', 'f159'],
  },
  {
    id: 'planner-glossary',
    file: '19-planner-glossary.md',
    slug: '19-planner-glossary.html',
    docsUrl: '/docs/19-planner-glossary.html',
    title: 'Planner Glossary: P6, MS Project & Spider → Solvarium',
    short: 'Every P6 / MSP / Spider term mapped to F-numbers',
    category: 'Reference',
    screenshot: 'guide-10-planner-glossary.webp',
    screens: ['F211', 'F212', 'F215', 'F217', 'F206', 'F173', 'F68', 'F73', 'F108'],
    keywords: ['glossary', 'p6', 'primavera', 'ms project', 'microsoft project', 'spider', 'terms', 'mapping', 'f-number', 'total slack', 'eps', 'global change', 'trace logic', 'pra', 'skedy'],
  },
];

export function normalizeFNumber(input) {
  if (input == null) return null;
  const raw = String(input).trim().toUpperCase();
  const m = raw.match(/^F?(\d{1,4})$/);
  if (!m) return null;
  const n = Number(m[1]);
  if (!Number.isFinite(n) || n <= 0) return null;
  return 'F' + (n < 10 ? '0' + n : String(n));
}

export const SCREEN_GUIDE_MAP = Object.freeze((() => {
  const map = {};
  for (const g of PLANNER_GUIDES) {
    for (const s of g.screens) {
      const fid = normalizeFNumber(s);
      if (fid && !map[fid]) map[fid] = { guideId: g.id, section: null };
    }
  }
  return map;
})());

export function getGuideById(guideId) {
  return PLANNER_GUIDES.find((g) => g.id === guideId) || null;
}

export function getGuideForScreen(fNumber) {
  const fid = normalizeFNumber(fNumber);
  if (!fid) return null;
  const entry = SCREEN_GUIDE_MAP[fid];
  if (!entry) return null;
  const g = getGuideById(entry.guideId);
  if (!g) return null;
  return {
    fNumber: fid,
    guideId: g.id,
    title: g.title,
    short: g.short,
    docsUrl: g.docsUrl,
    section: entry.section || null,
    openProps: { guide: g.id, section: entry.section || null, fromScreen: fid },
  };
}

export function resolveGuideTargetForScreen(fNumber) {
  const fid = normalizeFNumber(fNumber);
  const hit = fid ? getGuideForScreen(fid) : null;
  if (hit) {
    return { kind: 'guide', ...hit };
  }
  return {
    kind: 'index',
    fNumber: fid,
    guideId: null,
    title: 'How-to Center (All Guides)',
    short: 'Browse all task-based planner guides',
    docsUrl: '/docs/',
    section: null,
    openProps: { index: true, fromScreen: fid },
  };
}

export function openGuideForScreen(app, fNumber) {
  const target = resolveGuideTargetForScreen(fNumber);
  if (app && typeof app.wsOpen === 'function') {
    app.wsOpen('F220', target.openProps);
    return true;
  }
  return false;
}

export function openGuideById(app, guideId, extraProps = {}) {
  const g = getGuideById(guideId);
  const props = g ? { guide: g.id, ...extraProps } : { index: true, ...extraProps };
  if (app && typeof app.wsOpen === 'function') {
    app.wsOpen('F220', props);
    return true;
  }
  return false;
}

export function searchPlannerGuides(query, rawById = null) {
  const raw = String(query || '').trim();
  if (!raw) return PLANNER_GUIDES.map((guide) => ({ guide, score: 0, matchedScreen: null }));

  const fid = normalizeFNumber(raw);
  if (fid && SCREEN_GUIDE_MAP[fid]) {
    const direct = getGuideById(SCREEN_GUIDE_MAP[fid].guideId);
    if (direct) {
      const rest = PLANNER_GUIDES.filter((g) => g.id !== direct.id && g.screens.includes(fid)).map((guide) => ({ guide, score: 80, matchedScreen: fid }));
      return [{ guide: direct, score: 100, matchedScreen: fid }, ...rest];
    }
  }

  const words = raw.toLowerCase().split(/\s+/).filter(Boolean);
  const out = [];
  for (const g of PLANNER_GUIDES) {
    const head = `${g.title} ${g.short} ${g.category} ${g.screens.join(' ')} ${g.keywords.join(' ')}`.toLowerCase();
    const body = rawById && rawById[g.id] ? String(rawById[g.id]).toLowerCase() : '';
    const full = `${head} ${body}`;
    if (!words.every((w) => full.includes(w))) continue;
    const headHits = words.filter((w) => head.includes(w)).length;
    out.push({ guide: g, score: headHits * 10 + words.length, matchedScreen: fid && g.screens.includes(fid) ? fid : null });
  }
  return out.sort((a, b) => b.score - a.score);
}

export function parseGuideMarkdown(md) {
  const lines = String(md || '').replace(/\r\n/g, '\n').split('\n');
  let title = '';
  let imageAlt = '';
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }

    const h1 = line.match(/^#\s+(.+)$/);
    if (h1 && !title) { title = h1[1].trim(); i++; continue; }

    const img = line.match(/<img\s+[^>]*src="([^"]+)"[^>]*alt="([^"]*)"[^>]*>/i);
    if (img) { imageAlt = img[2]; i++; continue; }

    const h = line.match(/^(#{2,3})\s+(.+)$/);
    if (h) {
      blocks.push({ type: 'heading', level: h[1].length, text: h[2].trim() });
      i++;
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
      blocks.push({ type: 'table', headers, rows });
      continue;
    }

    if (/^\s*\d+\.\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        const text = lines[i].replace(/^\s*\d+\.\s+/, '').trim();
        i++;
        const sub = [];
        while (i < lines.length && /^\s{2,}[-*]\s+/.test(lines[i])) {
          sub.push(lines[i].replace(/^\s+[-*]\s+/, '').trim());
          i++;
        }
        items.push({ text, sub });
      }
      blocks.push({ type: 'ol', items });
      continue;
    }

    if (/^\s*[-*]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*]\s+/, '').trim());
        i++;
      }
      blocks.push({ type: 'ul', items });
      continue;
    }

    const para = [line.trim()];
    i++;
    while (i < lines.length && lines[i].trim() && !/^(#{1,3}\s|\||[-*]\s|\d+\.\s|<img\b)/.test(lines[i].trim())) {
      para.push(lines[i].trim());
      i++;
    }
    blocks.push({ type: 'p', text: para.join(' ') });
  }

  return { title, imageAlt, blocks };
}
