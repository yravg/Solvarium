function stripMd(s) {
  return String(s || '')
    .replace(/\*\*/g, '')
    .replace(/`/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function slugify(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function parseScreens(cell) {
  const parts = String(cell || '').split('/').map(s => s.trim()).filter(Boolean);
  const out = [];
  for (const part of parts) {
    const clean = stripMd(part);
    const m = clean.match(/^(F\d{1,3}|P6BP|U\d{2})\b(.*)$/);
    if (m) {
      const id = m[1];
      const rest = m[2].replace(/^[\s\-–—·]+/, '').trim();
      out.push({
        id,
        label: rest || id,
        openable: /^(F\d{2,3}|U\d{2})$/.test(id),
      });
    } else if (clean) {
      out.push({ id: '', label: clean, openable: false });
    }
  }
  return out;
}

export function parsePlannerGlossaryMarkdown(md) {
  const lines = String(md || '').split(/\r?\n/);
  const sections = [];
  const entries = [];
  let currentSection = '';
  let inTable = false;

  for (const raw of lines) {
    const line = raw.trim();
    if (line.startsWith('## ')) {
      currentSection = stripMd(line.slice(3));
      inTable = false;
      continue;
    }
    if (!line.startsWith('|')) {
      inTable = false;
      continue;
    }
    const cells = line.split('|').slice(1, -1).map(c => c.trim());
    if (cells.length < 5) continue;
    if (cells.every(c => /^[-:\s]+$/.test(c))) {
      inTable = true;
      continue;
    }
    if (!inTable && /^concept/i.test(stripMd(cells[0]))) continue;
    if (!inTable) continue;

    const concept = stripMd(cells[0]);
    if (!concept) continue;
    const p6 = stripMd(cells[1]);
    const msp = stripMd(cells[2]);
    const spider = stripMd(cells[3]);
    const solvariumText = stripMd(cells[4]);
    const screens = parseScreens(cells[4]);
    const entry = {
      id: slugify(concept),
      section: currentSection || 'Glossary',
      concept,
      p6,
      msp,
      spider,
      solvariumText,
      screens,
    };
    entries.push(entry);
    if (!sections.includes(entry.section)) sections.push(entry.section);
  }

  return { sections, entries };
}

export function searchGlossary(entries, { query = '', tool = 'all' } = {}) {
  const list = Array.isArray(entries) ? entries : [];
  const q = String(query || '').trim().toLowerCase();
  const tokens = q ? q.split(/\s+/).filter(Boolean) : [];

  return list.filter(item => {
    if (tool && tool !== 'all' && !tokens.length) {
      const val = String(item[tool] || '').trim();
      if (!val || val === '—' || val === '-') return false;
    }
    if (!tokens.length) return true;
    const haystack = [
      item.concept,
      item.section,
      item.p6,
      item.msp,
      item.spider,
      item.solvariumText,
      ...(item.screens || []).map(s => `${s.id} ${s.label}`),
    ]
      .join(' ')
      .toLowerCase();
    return tokens.every(tok => haystack.includes(tok));
  });
}

export const COLUMN_GLOSSARY_TERMS = {
  tf: { query: 'Total Float', label: 'Total Float' },
  fin: { query: 'Total Float', label: 'Finish Float' },
  free: { query: 'Free Float', label: 'Free Float' },
  super: { query: 'Superfloat', label: 'Superfloat' },
  fxs: { query: 'Total Float', label: 'Start Flex' },
  fxf: { query: 'Total Float', label: 'Finish Flex' },
  drag: { query: 'Critical Path Drag', label: 'Critical Path Drag' },
  sp_ff: { query: 'Free Float', label: 'Free Float' },
  sp_drag: { query: 'Critical Path Drag', label: 'Critical Path Drag' },
  sp_super: { query: 'Superfloat', label: 'Superfloat' },
  sp_why: { query: 'Trace Logic', label: 'Driving Logic / Why?' },
  over: { query: 'Resource levelling', label: 'Resource Over-allocation' },
  peak: { query: 'Resource assignments', label: 'Peak Resource Load' },
  cap: { query: 'Resource dictionary', label: 'Resource Capacity' },
};

export function glossaryTermForColumn(colKey) {
  return COLUMN_GLOSSARY_TERMS[colKey] || null;
}

export const GLOSSARY_DRAWER_EVENT = 'solv:glossary-drawer';
export const GUIDE_OPEN_EVENT = 'solv:open-guide';

export function openGlossaryDrawer(arg = {}) {
  if (typeof window === 'undefined') return;
  const opts = typeof arg === 'string' ? { query: arg, tool: '' } : (arg || {});
  window.dispatchEvent(new CustomEvent(GLOSSARY_DRAWER_EVENT, {
    detail: { open: true, query: opts.query || '', tool: opts.tool || '' },
  }));
}

export function requestOpenGuide(guideId = '', app = null) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(GUIDE_OPEN_EVENT, {
    detail: { guideId: String(guideId || ''), app },
  }));
}

export function closeGlossaryDrawer() {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(GLOSSARY_DRAWER_EVENT, { detail: { open: false } }));
}
