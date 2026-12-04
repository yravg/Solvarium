export const AUTO_OPEN_MIN = 1280; // Contract: docs/architecture/home-opendesign-cores.md#homeworktabsjs

export const QUICK_SCREENS = ['F85', 'F14', 'F192', 'F72', 'F80', 'F66', 'F03', 'F07']; // labels come from workspace/catalog.js at render time

const SCREEN_ID = /^F\d{1,4}$/;

const KIND_EXT = {
  schedule: ['xer', 'xml', 'p6xml', 'sprj', 'sm', 'mpp'],
  excel: ['xlsx', 'xlsm', 'xls', 'csv'],
  pdf: ['pdf'],
  doc: ['docx', 'doc', 'md', 'txt', 'pptx'],
};

export const FILE_FILTERS = ['all', 'schedule', 'excel', 'pdf', 'doc'];
export const PLUS_CATS = ['all', 'screens', 'schedule', 'excel', 'pdf', 'doc'];

export function tabKindBadge(id) {
  const s = String(id || '');
  if (s === 'F202') return { tag: 'DIR', tone: 'dir' };
  if (s === 'F203') return { tag: 'WEB', tone: 'web' };
  if (s === 'F182') return { tag: 'XLS', tone: 'xls' };
  return { tag: s || 'TAB', tone: 'scr' };
}

export function clampSplitWidth(px, hostW) {
  const w = Number(hostW) || 0;
  if (w < 600) return Math.max(260, Math.round(Number(px) || 480));
  const min = Math.round(w * 0.28), max = Math.round(w * 0.62);
  const v = Number(px) || Math.round(w * 0.58);
  return Math.max(min, Math.min(max, Math.round(v)));
}

export function filterTreeEntries(entries, { filter = 'all', query = '' } = {}) {
  const q = String(query || '').trim().toLowerCase();
  return (Array.isArray(entries) ? entries : []).filter(e => {
    if (q && !String(e.name || '').toLowerCase().includes(q)) return false;
    return e.dir || fileMatches(filter, e.name);
  });
}

export function fileKindOf(name) {
  const m = /\.([a-z0-9]+)$/i.exec(String(name || ''));
  const ext = m ? m[1].toLowerCase() : '';
  for (const k of Object.keys(KIND_EXT)) if (KIND_EXT[k].includes(ext)) return k;
  return 'other';
}

export function fileMatches(filter, name) {
  return !filter || filter === 'all' || fileKindOf(name) === filter;
}

export function normalizeBrowserUrl(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(s) || /^(javascript|data|file|vbscript|blob|about|mailto):/i.test(s) ? s : ((/^(localhost|127\.|\d+\.\d+\.\d+\.\d+)/i.test(s) ? 'http://' : 'https://') + s);
  let u;
  try { u = new URL(withScheme); } catch { return ''; }
  return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : '';
}

export function shouldAutoOpenWork({ width, chatStarted, dismissed, open } = {}) {
  return !!chatStarted && !dismissed && !open && Number(width) >= AUTO_OPEN_MIN;
}

export function plusRows(q, catalog, openable, isOpen, cat = 'all', files = []) {
  const short = new Map((Array.isArray(catalog) ? catalog : []).map(c => [c.id, c.short || c.name]));
  const s = String(q || '').trim().toLowerCase();
  const c = String(cat || 'all');
  const wantScreens = c === 'all' || c === 'screens';
  const hit = (id) => !s || id.toLowerCase().includes(s) || String(short.get(id) || '').toLowerCase().includes(s);
  const create = wantScreens ? [['F203', 'ws.home.od.plus_web'], ['F182', 'ws.home.od.plus_sheet']].filter(([id]) => openable(id) && hit(id)) : [];
  const base = s ? [...short.keys()].filter(id => SCREEN_ID.test(id)) : QUICK_SCREENS;
  const screens = wantScreens ? base.filter(id => openable(id) && hit(id) && id !== 'F202' && id !== 'F203').slice(0, 8).map(id => ({ id, name: short.get(id) || id, open: !!isOpen(id) })) : [];
  const recentFiles = c === 'screens' ? [] : (Array.isArray(files) ? files : []).filter(f => {
    if (c !== 'all' && !fileMatches(c, f.name)) return false;
    return !s || String(f.name || '').toLowerCase().includes(s);
  }).slice(0, 12);
  return { create, screens, files: wantScreens && !!openable('F202') && hit('F202'), recentFiles };
}
