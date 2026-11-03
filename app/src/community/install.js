// COM-006: installable posts. A Showcase post can carry an extension (.solx: { b64 } bytes from the server, or { manifest, files } as the seed
// has it), one Gantt layout (the layout file's JSON) or one Dashboard template (DSH-042: { kind: 'dashboard', data } = the template file,
// read through importTemplateFile; it installs into the Dashboard gallery). The post page shows what it includes and the scopes in plain words, and installs it
// after the reader ticks the consent box. What the reader agrees to is read from the package that gets installed (readAttachment), never
// from a field beside it. The install itself goes through ONE seam:
//   setInstaller(fn)   PLG-012 (the store's consent dialog and installer) wires itself here at landing: fn(app, attachment, pkg) -> { ok, ... }
// Until then the default installer below does the same two things the store will: a .solx into the local registry (plugins/localRegistry.js)
// and starts its windows (plugins/runtime.js activate), a layout through the app's own layout import (state/ganttLayouts.js gtImportLayout).
import { openRegistry } from '../plugins/localRegistry.js';
import { activate as activateRecord } from '../plugins/runtime.js';
import { readSolx } from '../plugins/solx.js';
import { validateManifest } from '../plugins/manifest.js';
import { openInSandbox } from './repro.js';
import { importTemplateFile } from '../dashboard/templates.js';
import { addTemplate } from '../dashboard/addins.js';

let wired = null, sandbox = null;
export const setInstaller = (fn) => { wired = typeof fn === 'function' ? fn : null; };
// Open in my sandbox (F175): solves the post's full repro pack (community/repro.js) in this tab, never touching the open project, and
// returns its result hash for the comparison; setSandboxOpener lets the app replace it (for example to open the sandbox as a project).
export const setSandboxOpener = (fn) => { sandbox = typeof fn === 'function' ? fn : null; };
export const openSandbox = async (app, pack) => {
  if (sandbox) return sandbox(app, pack);
  if (!pack || !pack.full) return null;
  const r = openInSandbox(pack.full);
  return { hash: r.resultHash, activities: r.project.activities.length, finish: r.cpm.makespan };
};

const enc = (s) => (typeof s === 'string' ? new TextEncoder().encode(s) : s);
const fromB64 = (b64) => Uint8Array.from(atob(b64), c => c.charCodeAt(0));
const parse = (s) => { try { return JSON.parse(s); } catch { return null; } };

/** The package of an attachment, read and validated: { ok, manifest, files } | { ok: false, errors }. A layout: { ok, layout }. */
export function readAttachment(att) {
  if (!att) return { ok: false, errors: ['nothing to install'] };
  if (att.kind === 'layout') {
    const l = parse(att.data);
    return l && l.format === 'schedmate.gantt.layout' ? { ok: true, layout: l } : { ok: false, errors: ['not a Solvarium Gantt layout'] };
  }
  if (att.kind === 'dashboard') { const r = importTemplateFile(att.data); return r.ok ? { ok: true, template: r.value } : { ok: false, errors: [r.error] }; } // DSH-042
  if (att.kind !== 'solx') return { ok: false, errors: ['unknown attachment kind ' + String(att.kind)] };
  if (att.b64 != null) {
    let bytes;
    try { bytes = fromB64(att.b64); } catch { return { ok: false, errors: ['the package is not valid base64'] }; }
    return readSolx(bytes);
  }
  const files = Object.fromEntries(Object.entries(att.files || {}).map(([k, v]) => [k, enc(v)]));
  const v = validateManifest(att.manifest, { files });
  return v.ok ? { ok: true, manifest: att.manifest, files } : { ok: false, errors: v.errors };
}

/** What the install card lists, from the package itself: the kind, name, version, author, what it includes and the scopes it asks for. */
export function attachmentSummary(att, pkg = readAttachment(att)) {
  if (!att) return null;
  if (!pkg.ok) return { kind: att.kind, name: att.name || '', errors: pkg.errors, included: [], scopes: [] };
  if (att.kind === 'dashboard') { const t = pkg.template; return { kind: 'dashboard', name: t.name, version: null, author: null, included: [{ kind: 'dashboard', name: t.name, n: t.widgets.length }], scopes: [] }; }
  if (att.kind === 'layout') { const l = pkg.layout; return { kind: 'layout', name: l.name || att.name || '', version: null, author: l.owner || null, included: [{ kind: 'layout', name: l.name || att.name }], scopes: [] }; }
  const m = pkg.manifest;
  const included = [...(m.windows || []).map(w => ({ kind: 'window', name: w.id })), ...(m.commands || []).map(c => ({ kind: 'command', name: c.id })), ...(m.engine || []).map(e => ({ kind: 'engine', name: e.id })),
    ...Object.entries(m.assets || {}).flatMap(([k, list]) => (list || []).map(p => ({ kind: 'asset', name: k + ': ' + p })))];
  return { kind: 'solx', name: m.name || att.name || '', version: m.version || null, author: (m.author && m.author.name) || null, key: m.key || null, included, scopes: m.scopes || [] };
}

/** Installs the package the reader agreed to (pkg = the readAttachment result the card showed); deps (tests): { registry, activate }. */
export async function installAttachment(app, att, deps = {}, pkg = readAttachment(att)) {
  if (!pkg.ok) return pkg;
  if (att.kind === 'dashboard') { // data only, no code: into this browser's Dashboard gallery (dashboard/addins.js)
    const r = addTemplate(deps.storage || globalThis.localStorage, { ...pkg.template, source: 'By Community' });
    return r.ok ? { ok: true, kind: 'dashboard' } : { ok: false, errors: [r.error] };
  }
  if (wired) return wired(app, att, pkg);
  if (att.kind === 'layout') {
    if (!app || typeof app.gtImportLayout !== 'function') return { ok: false, errors: ['the Gantt layouts are not available here'] };
    const text = JSON.stringify(pkg.layout);
    await app.gtImportLayout({ text: () => Promise.resolve(text) });
    return { ok: true, kind: 'layout' };
  }
  const reg = deps.registry || openRegistry();
  const r = await reg.install({ manifest: pkg.manifest, files: pkg.files });
  if (!r.ok) return r;
  (deps.activate || activateRecord)(r.record);
  return { ok: true, kind: 'solx', record: r.record };
}
