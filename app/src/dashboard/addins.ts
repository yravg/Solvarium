// DSH-040..043 (PRD 7.6): add-ins on the Dashboard. Pure: the browser storage and the running add-in records are handed in.
//   galleryTemplates(storage)              -> [template]   the templates add-ins and Showcase posts put in this browser (TEMPLATES_KEY), each read
//                                                           back through importTemplateFile (the store is written by plugins/assets.js and addTemplate)
//   addTemplate(storage, template)         -> { ok, error? }   a Showcase post's template into that store, one copy per id
//   tileWindows(manifest)                  -> [{ window, at, name }]   the windows an add-in places on dashboard.tile / kpi.card (its code tiles)
//   codeTileDescription(manifest, window)  -> the widget description of that code tile (form 'addin', describe.js)
//   tileState(desc, { recordOf, refused }) -> { state: 'run', key, rec, ext } | { state: 'missing' | 'loading', key } | { state: 'stopped', key, code, reason }
//        recordOf = plugins/runtime.js (the started records), refused = app._xRefused (plugins/boot.js: key -> the policy / kill-list refusal)
//   sharePost(page, { name, consent, title, body }) -> { ok, post, template } | { ok: false, error }   the Showcase post of a page (DSH-042)
// A code tile runs in the add-in's own sandboxed frame (workspace/windows/ExtFrame.tsx) on the same guard and host as its windows: nothing new
// reaches data, and a refused or missing add-in never runs.
import { saveAsTemplate, exportTemplateFile, importTemplateFile } from './templates.ts';
import { ADDIN, TILE_PLACEMENTS } from './describe.js';
import { styleLabel } from './styles.ts';

export interface AddinStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface AddinManifestWindow {
  id: string;
  name?: string;
  entry?: string;
  placements?: Array<{ at: string } | null | undefined>;
}

export interface AddinManifest {
  key: string;
  name?: string;
  scopes?: string[];
  windows?: AddinManifestWindow[];
}

export interface AddinRecord {
  version?: string;
  origin?: { company?: unknown } | null;
  manifest: AddinManifest;
}

export interface TileWindowInfo {
  window: string;
  at: string;
  name: string | undefined;
}

export interface TileStateResult {
  state: 'loading' | 'missing' | 'stopped' | 'run';
  key?: string;
  code?: string;
  reason?: string;
  rec?: AddinRecord;
  ext?: { key?: string; version?: string; window: string; entry?: string };
}

export const TEMPLATES_KEY = 'solvarium.dash.templates.v1';
export const MAX_GALLERY = 60;
const KIND = 'solvarium.dashboard-template';
const rows = (storage?: Pick<AddinStorage, 'getItem'> | null): Record<string, unknown>[] => { try { const l = JSON.parse((storage && storage.getItem(TEMPLATES_KEY)) || '[]'); return Array.isArray(l) ? l : []; } catch { return []; } };
const check = (t: unknown) => importTemplateFile(JSON.stringify({ ...(t && typeof t === 'object' ? (t as Record<string, unknown>) : {}), kind: KIND, v: 1 }));

export const sourceOf = (rec?: AddinRecord | null): string => (rec && rec.origin && rec.origin.company ? 'By your company' : 'By Community');

export const galleryTemplates = (storage?: Pick<AddinStorage, 'getItem'> | null) => rows(storage).map(check).filter((r): r is { ok: true; value: any } => r.ok).map(r => r.value);

export function addTemplate(storage: AddinStorage, template: { id?: string; [k: string]: unknown }): { ok: boolean; error?: string } {
  const list = rows(storage);
  if (list.some(r => r && r.id === template.id)) return { ok: true };
  if (list.length >= MAX_GALLERY) return { ok: false, error: 'The gallery holds ' + MAX_GALLERY + ' templates at most.' };
  storage.setItem(TEMPLATES_KEY, JSON.stringify([...list, template]));
  return { ok: true };
}

export const tileWindows = (m?: AddinManifest | null): TileWindowInfo[] => ((m && m.windows) || []).flatMap(w => {
  const p = (w.placements || []).find(x => x && TILE_PLACEMENTS.includes(x.at));
  return p ? [{ window: w.id, at: p.at, name: w.name || m?.name }] : [];
});

export function codeTileDescription(m: AddinManifest, windowId: string) {
  const t = tileWindows(m).find(x => x.window === windowId), at = t ? t.at : TILE_PLACEMENTS[0];
  return { v: 1, id: 'x-' + windowId, title: (t && t.name) || m.name, form: ADDIN, query: { source: ADDIN, period: 'project', raw: { addin: m.key, window: windowId, placement: at } },
    options: { followFilters: false }, layout: at === 'kpi.card' ? { x: 0, y: 0, w: 3, h: 2 } : { x: 0, y: 0, w: 6, h: 4 } };
}

export function tileState(
  desc: { query?: { raw?: { addin?: string; window?: string } } },
  { recordOf, refused }: { recordOf: (key: string) => AddinRecord | null | undefined; refused?: Map<string | undefined, { code: string; message: string }> | null },
): TileStateResult {
  const raw = (desc.query && desc.query.raw) || {}, key = raw.addin;
  if (!refused) return { state: 'loading', key };
  const no = refused.get(key);
  if (no) return { state: 'stopped', key, code: no.code, reason: no.message };
  const rec = key ? recordOf(key) : null, w = rec && tileWindows(rec.manifest).some(x => x.window === raw.window) ? rec.manifest.windows?.find(x => x.id === raw.window) : null;
  if (!w || !rec) return { state: 'missing', key };
  return { state: 'run', key, rec, ext: { key, version: rec.version, window: w.id, entry: w.entry } };
}

export function sharePost(page: unknown, { name, consent, title, body }: { name?: string; consent?: boolean; title?: string; body?: string } = {}) {
  if (!consent) return { ok: false as const, error: 'Confirm that the page carries no client data first.' };
  const data = exportTemplateFile({ ...(saveAsTemplate(page as never, { name }) as Record<string, unknown>), source: 'By Community' } as never), r = importTemplateFile(data) as { ok: boolean; error?: string; value?: { name: string; widgets: unknown[]; style?: { name: string } } };
  if (!r.ok || !r.value) return { ok: false as const, error: r.error || 'Invalid template' };
  const t = r.value;
  return { ok: true as const, template: t, post: { channel: 'showcase', type: 'discussion', visibility: 'community', title: String(title || 'Dashboard template: ' + t.name).slice(0, 200),
    body: String(body || 'A dashboard template with ' + t.widgets.length + ' tiles. Install it from this post to add it to your Dashboard gallery. Only descriptions and layout are included: no names, no values.'),
    attachment: { kind: 'dashboard', name: t.name, data, ...(t.style ? { style: styleLabel(t.style.name as never) } : {}) } } };
}
