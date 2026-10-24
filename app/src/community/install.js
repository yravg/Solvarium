// COM-006: installable posts. A Showcase post can carry an extension (.solx: { b64 } bytes from the server, or { manifest, files } as the seed
// has it) or one Gantt layout (the layout file's JSON). The post page shows what it includes and the scopes in plain words, and installs it
// after the reader ticks the consent box. The install itself goes through ONE seam:
//   setInstaller(fn)   PLG-012 (the store's consent dialog and installer) wires itself here at landing: fn(app, attachment) -> { ok, ... }
// Until then the default installer below does the same two things the store will: a .solx into the local registry (plugins/localRegistry.js)
// and starts its windows (plugins/runtime.js activate), a layout through the app's own layout import (state/ganttLayouts.js gtImportLayout).
import { openRegistry } from '../plugins/localRegistry.js';
import { activate as activateRecord } from '../plugins/runtime.js';

let wired = null, sandbox = null;
export const setInstaller = (fn) => { wired = typeof fn === 'function' ? fn : null; };
// Open in my sandbox (F175): COM-003 (community/repro.js, the full anonymised pack) wires itself here: fn(app, pack) -> { hash }. Until then the post says it is not available.
export const setSandboxOpener = (fn) => { sandbox = typeof fn === 'function' ? fn : null; };
export const openSandbox = async (app, pack) => (sandbox ? sandbox(app, pack) : null);

const enc = (s) => (typeof s === 'string' ? new TextEncoder().encode(s) : s);
const fromB64 = (b64) => Uint8Array.from(atob(b64), c => c.charCodeAt(0));
const parse = (s) => { try { return JSON.parse(s); } catch { return null; } };

/** What the install card lists: the kind, name, version, author, what the package includes and the scopes it asks for. */
export function attachmentSummary(att) {
  if (!att) return null;
  if (att.kind === 'layout') { const l = parse(att.data) || {}; return { kind: 'layout', name: att.name || l.name || '', version: null, author: l.owner || null, included: [{ kind: 'layout', name: l.name || att.name }], scopes: [] }; }
  const m = att.manifest || {};
  const included = [...(m.windows || []).map(w => ({ kind: 'window', name: w.id })), ...(m.commands || []).map(c => ({ kind: 'command', name: c.id })), ...(m.engine || []).map(e => ({ kind: 'engine', name: e.id })),
    ...Object.entries(m.assets || {}).flatMap(([k, list]) => (list || []).map(p => ({ kind: 'asset', name: k + ': ' + p })))];
  return { kind: 'solx', name: m.name || att.name || '', version: m.version || null, author: (m.author && m.author.name) || null, key: m.key || null, included, scopes: m.scopes || [] };
}

/** Installs an attachment; deps (tests): { registry, activate }. -> { ok, kind, record? } | { ok: false, errors } */
export async function installAttachment(app, att, deps = {}) {
  if (wired) return wired(app, att);
  if (!att) return { ok: false, errors: ['nothing to install'] };
  if (att.kind === 'layout') {
    if (!app || typeof app.gtImportLayout !== 'function') return { ok: false, errors: ['the Gantt layouts are not available here'] };
    const l = parse(att.data);
    if (!l || l.format !== 'schedmate.gantt.layout') return { ok: false, errors: ['not a Solvarium Gantt layout'] };
    await app.gtImportLayout({ text: () => Promise.resolve(att.data) });
    return { ok: true, kind: 'layout' };
  }
  if (att.kind === 'solx') {
    const reg = deps.registry || openRegistry();
    let input;
    try { input = att.b64 ? fromB64(att.b64) : { manifest: att.manifest, files: Object.fromEntries(Object.entries(att.files || {}).map(([k, v]) => [k, enc(v)])) }; }
    catch { return { ok: false, errors: ['the package is not valid base64'] }; }
    const r = await reg.install(input);
    if (!r.ok) return r;
    (deps.activate || activateRecord)(r.record);
    return { ok: true, kind: 'solx', record: r.record };
  }
  return { ok: false, errors: ['unknown attachment kind ' + String(att.kind)] };
}
