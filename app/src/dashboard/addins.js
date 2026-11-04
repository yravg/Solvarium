// DSH-040..043 (PRD 7.6): add-ins on the Dashboard. Pure: the browser storage and the running add-in records are handed in.
//   galleryTemplates(storage)              -> [template]   the templates add-ins and Showcase posts put in this browser (TEMPLATES_KEY), each read
//                                                           back through importTemplateFile (the store is written by plugins/assets.js and addTemplate)
//   addTemplate(storage, template)         -> { ok, error? }   a Showcase post's template into that store, one copy per id
//   tileWindows(manifest)                  -> [{ window, at, name }]   the windows an add-in places on dashboard.tile / kpi.card (its code tiles)
//   codeTileDescription(manifest, window)  -> the widget description of that code tile (form 'addin', describe.js)
//   tileState(desc, { recordOf, refused }) -> { state: 'run', key, rec, ext } | { state: 'missing' | 'loading', key } | { state: 'stopped', key, code, reason }
//        recordOf = plugins/runtime.js (the started records), refused = app._xRefused (plugins/boot.js: key -> the policy / kill-list refusal)
//   sharePost(page, { name, consent, title, body }) -> { ok, post, template } | { ok: false, error }   the Showcase post of a page (DSH-042)
// A code tile runs in the add-in's own sandboxed frame (workspace/windows/ExtFrame.jsx) on the same guard and host as its windows: nothing new
// reaches data, and a refused or missing add-in never runs.
import { saveAsTemplate, exportTemplateFile, importTemplateFile } from './templates.js';
import { ADDIN, TILE_PLACEMENTS } from './describe.js';
import { styleLabel } from './styles.js';

export const TEMPLATES_KEY = 'solvarium.dash.templates.v1';
export const MAX_GALLERY = 60;
const KIND = 'solvarium.dashboard-template';
const rows = (storage) => { try { const l = JSON.parse(storage.getItem(TEMPLATES_KEY) || '[]'); return Array.isArray(l) ? l : []; } catch { return []; } };
const check = (t) => importTemplateFile(JSON.stringify({ ...(t && typeof t === 'object' ? t : {}), kind: KIND, v: 1 }));

/** the source badge of an installed add-in record: its organisation's own store install (origin.company) or the community */
export const sourceOf = (rec) => (rec && rec.origin && rec.origin.company ? 'By your company' : 'By Community');

export const galleryTemplates =(storage) => rows(storage).map(check).filter(r => r.ok).map(r => r.value);

// shortcut: one copy per template id (saveAsTemplate builds it from the name), so two posts of the same name keep the first; key on a content hash if that bites
export function addTemplate(storage, template) {
  const list = rows(storage);
  if (list.some(r => r && r.id === template.id)) return { ok: true };
  if (list.length >= MAX_GALLERY) return { ok: false, error: 'The gallery holds ' + MAX_GALLERY + ' templates at most.' };
  storage.setItem(TEMPLATES_KEY, JSON.stringify([...list, template]));
  return { ok: true };
}

export const tileWindows = (m) => ((m && m.windows) || []).flatMap(w => {
  const p = (w.placements || []).find(x => x && TILE_PLACEMENTS.includes(x.at));
  return p ? [{ window: w.id, at: p.at, name: w.name || m.name }] : [];
});

export function codeTileDescription(m, windowId) {
  const t = tileWindows(m).find(x => x.window === windowId), at = t ? t.at : TILE_PLACEMENTS[0];
  return { v: 1, id: 'x-' + windowId, title: (t && t.name) || m.name, form: ADDIN, query: { source: ADDIN, period: 'project', raw: { addin: m.key, window: windowId, placement: at } },
    options: { followFilters: false }, layout: at === 'kpi.card' ? { x: 0, y: 0, w: 3, h: 2 } : { x: 0, y: 0, w: 6, h: 4 } };
}

export function tileState(desc, { recordOf, refused }) {
  const raw = (desc.query && desc.query.raw) || {}, key = raw.addin;
  if (!refused) return { state: 'loading', key }; // the add-ins start after the first paint (plugins/boot.js)
  const no = refused.get(key);
  if (no) return { state: 'stopped', key, code: no.code, reason: no.message };
  const rec = recordOf(key), w = rec && tileWindows(rec.manifest).some(x => x.window === raw.window) ? rec.manifest.windows.find(x => x.id === raw.window) : null;
  if (!w) return { state: 'missing', key };
  return { state: 'run', key, rec, ext: { key, version: rec.version, window: w.id, entry: w.entry } };
}

export function sharePost(page, { name, consent, title, body } = {}) {
  if (!consent) return { ok: false, error: 'Confirm that the page carries no client data first.' };
  const data = exportTemplateFile({ ...saveAsTemplate(page, { name }), source: 'By Community' }), r = importTemplateFile(data);
  if (!r.ok) return { ok: false, error: r.error };
  const t = r.value;
  return { ok: true, template: t, post: { channel: 'showcase', type: 'discussion', visibility: 'community', title: String(title || 'Dashboard template: ' + t.name).slice(0, 200),
    body: String(body || 'A dashboard template with ' + t.widgets.length + ' tiles. Install it from this post to add it to your Dashboard gallery. Only descriptions and layout are included: no names, no values.'),
    attachment: { kind: 'dashboard', name: t.name, data, ...(t.style ? { style: styleLabel(t.style.name) } : {}) } } }; // DFS-024: the post names the page style
}
