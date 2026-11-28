export const AUTO_OPEN_MIN = 1280; // Contract: docs/architecture/home-opendesign-cores.md#homeworktabsjs

export const QUICK_SCREENS = ['F07', 'F85', 'F14', 'F66', 'F16', 'F182']; // labels come from workspace/catalog.js at render time

const SCREEN_ID = /^F\d{1,4}$/;

const KIND_EXT = {
  schedule: ['xer', 'xml', 'p6xml', 'sprj', 'sm', 'mpp'],
  excel: ['xlsx', 'xlsm', 'xls', 'csv'],
  pdf: ['pdf'],
  doc: ['docx', 'doc', 'md', 'txt', 'pptx'],
};

export const FILE_FILTERS = ['all', 'schedule', 'excel', 'pdf', 'doc'];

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

export function plusRows(q, catalog, openable, isOpen) {
  const short = new Map((Array.isArray(catalog) ? catalog : []).map(c => [c.id, c.short || c.name]));
  const s = String(q || '').trim().toLowerCase();
  const hit = (id) => !s || id.toLowerCase().includes(s) || String(short.get(id) || '').toLowerCase().includes(s);
  const create = [['F203', 'ws.home.od.plus_web'], ['F182', 'ws.home.od.plus_sheet']].filter(([id]) => openable(id) && hit(id));
  const base = s ? [...short.keys()].filter(id => SCREEN_ID.test(id)) : QUICK_SCREENS;
  const screens = base.filter(id => openable(id) && hit(id) && id !== 'F202' && id !== 'F203').slice(0, 8).map(id => ({ id, name: short.get(id) || id, open: !!isOpen(id) }));
  return { create, screens, files: !!openable('F202') && hit('F202') };
}
