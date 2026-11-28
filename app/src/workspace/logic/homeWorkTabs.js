export const RAIL_NARROW = 1100; // Contract: docs/architecture/home-opendesign-cores.md#homeworktabsjs
export const AUTO_OPEN_MIN = 1280;
export const WORK_TAB_LIMIT = 8;

export const FILES_TAB = { id: 'files:workspace', kind: 'files', label: '', pinned: true }; // label: ws.home.od.files at render time

export const QUICK_SCREENS = ['F07', 'F85', 'F14', 'F66', 'F16', 'F182']; // labels come from workspace/catalog.js at render time

const SCREEN_ID = /^F\d{1,4}$/;

export function tabForScreen(id, props = null, label = '') {
  const sid = String(id || '').trim().toUpperCase();
  if (!SCREEN_ID.test(sid)) return null;
  return { id: 'screen:' + sid, kind: 'screen', screenId: sid, props: props || null, label: String(label || sid) };
}

const KIND_EXT = {
  schedule: ['xer', 'xml', 'p6xml', 'sprj', 'sm', 'mpp'],
  excel: ['xlsx', 'xlsm', 'xls', 'csv'],
  pdf: ['pdf'],
  doc: ['docx', 'doc', 'md', 'txt', 'pptx'],
};

export const FILE_FILTERS = ['all', 'schedule', 'excel', 'pdf', 'doc'];

export function baseNameOf(p) {
  const s = String(p || '').split(/[?#]/)[0];
  return s.split(/[\\/]/).filter(Boolean).pop() || '';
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

export function tabForFile({ name = '', path = '', url = '' } = {}) {
  const label = (typeof name === 'string' && name.trim()) || baseNameOf(path || url);
  if (!label) return null;
  return { id: 'file:' + (path || url || label), kind: 'file', fileKind: fileKindOf(label), label, path: path || '', url: url || '' };
}

export function normalizeBrowserUrl(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(s) || /^(javascript|data|file|vbscript|blob|about|mailto):/i.test(s) ? s : ((/^(localhost|127\.|\d+\.\d+\.\d+\.\d+)/i.test(s) ? 'http://' : 'https://') + s);
  let u;
  try { u = new URL(withScheme); } catch { return ''; }
  return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : '';
}

export function tabForBrowser(rawUrl = '', label = '') {
  const url = normalizeBrowserUrl(rawUrl);
  if (!url) return null;
  return { id: 'web:' + url, kind: 'web', url, label: String(label || new URL(url).host) };
}

export function openWorkTab(state, tab, maxTabs = WORK_TAB_LIMIT) {
  const prev = (state && state.tabs) || [];
  if (!tab || !tab.id) return { tabs: prev, active: (state && state.active) || '' };
  const base = prev.some(t => t.id === FILES_TAB.id) ? prev : [FILES_TAB, ...prev];
  const at = base.findIndex(t => t.id === tab.id);
  if (at >= 0) {
    const tabs = base.slice();
    tabs[at] = { ...base[at], ...tab, pinned: base[at].pinned || tab.pinned };
    return { tabs, active: tab.id };
  }
  const cap = Math.max(2, maxTabs);
  let tabs = [...base, tab];
  while (tabs.length > cap) {
    const drop = tabs.findIndex(t => !t.pinned && t.id !== tab.id);
    if (drop < 0) break;
    tabs = tabs.filter((_, i) => i !== drop);
  }
  return { tabs, active: tab.id };
}

export function closeWorkTab(state, id) {
  const prev = (state && state.tabs) || [];
  const active = (state && state.active) || '';
  const idx = prev.findIndex(t => t.id === id);
  if (idx < 0 || prev[idx].pinned) return { tabs: prev, active };
  const tabs = prev.filter(t => t.id !== id);
  if (active !== id) return { tabs, active };
  const next = tabs[Math.min(idx, tabs.length - 1)] || tabs[idx - 1];
  return { tabs, active: next ? next.id : '' };
}

export function clampSplitPct(pct) {
  const n = Number(pct);
  if (pct === null || pct === '' || !Number.isFinite(n)) return 42;
  return Math.round(Math.min(62, Math.max(28, n)) * 10) / 10;
}

export function popOutTarget(tab) {
  if (!tab) return null;
  if (tab.kind === 'screen') return { open: tab.screenId, props: tab.props || null };
  if (tab.kind === 'web') return { url: tab.url };
  return null;
}

export function workPaneMode(width) {
  return Number(width) < RAIL_NARROW ? 'drawer' : 'split';
}

export function shouldAutoOpenWork({ width, chatStarted, dismissed, open } = {}) {
  return !!chatStarted && !dismissed && !open && Number(width) >= AUTO_OPEN_MIN;
}
