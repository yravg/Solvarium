// COM-006: installable posts. A Showcase post can carry an extension (.solx: { b64 } bytes from the server, or { manifest, files } as the seed
// has it), one Gantt layout (the layout file's JSON) or one Dashboard template (DSH-042: { kind: 'dashboard', data } = the template file,
// read through importTemplateFile; it installs into the Dashboard gallery). The post page shows what it includes and the scopes in plain words, and installs it
// after the reader ticks the consent box. What the reader agrees to is read from the package that gets installed (readAttachment), never
// from a field beside it. The install itself goes through ONE seam:
//   setInstaller(fn)   PLG-012 (the store's consent dialog and installer) wires itself here at landing: fn(app, attachment, pkg) -> { ok, ... }
// Until then the default installer below does the same two things the store will: a .solx into the local registry (plugins/localRegistry.js)
// and starts its windows (plugins/runtime.js activate), a layout through the app's own layout import (state/ganttLayouts.js gtImportLayout).
import { openRegistry } from '../plugins/localRegistry.ts';
import { activate as activateRecord } from '../plugins/runtime.ts';
import { readSolx } from '../plugins/solx.ts';
import { validateManifest } from '../plugins/manifest.js';
import { openInSandbox } from './repro.ts';
import { importTemplateFile } from '../dashboard/templates.ts';
import { addTemplate } from '../dashboard/addins.ts';

export type InstallerFn = (app: any, attachment: any, pkg: any) => unknown;
export type SandboxOpenerFn = (app: any, pack: any) => unknown;

let wired: InstallerFn | null = null, sandbox: SandboxOpenerFn | null = null;
export const setInstaller = (fn: InstallerFn | null | undefined): void => { wired = typeof fn === 'function' ? fn : null; };
export const setSandboxOpener = (fn: SandboxOpenerFn | null | undefined): void => { sandbox = typeof fn === 'function' ? fn : null; };
export const openSandbox = async (app: any, pack: any) => {
  if (sandbox) return sandbox(app, pack);
  if (!pack || !pack.full) return null;
  const r = openInSandbox(pack.full);
  return { hash: r.resultHash, activities: r.project.activities.length, finish: r.cpm.makespan };
};

const enc = (s: string | Uint8Array): Uint8Array => (typeof s === 'string' ? new TextEncoder().encode(s) : s);
const fromB64 = (b64: string): Uint8Array => Uint8Array.from(atob(b64), c => c.charCodeAt(0));
const parse = (s: string): any => { try { return JSON.parse(s); } catch { return null; } };

export function readAttachment(att: any): any {
  if (!att) return { ok: false, errors: ['nothing to install'] };
  if (att.kind === 'layout') {
    const l = parse(att.data);
    return l && l.format === 'schedmate.gantt.layout' ? { ok: true, layout: l } : { ok: false, errors: ['not a Solvarium Gantt layout'] };
  }
  if (att.kind === 'dashboard') { const r = importTemplateFile(att.data) as any; return r.ok ? { ok: true, template: r.value } : { ok: false, errors: [r.error] }; }
  if (att.kind !== 'solx') return { ok: false, errors: ['unknown attachment kind ' + String(att.kind)] };
  if (att.b64 != null) {
    let bytes: Uint8Array;
    try { bytes = fromB64(att.b64); } catch { return { ok: false, errors: ['the package is not valid base64'] }; }
    return readSolx(bytes);
  }
  const files = Object.fromEntries(Object.entries(att.files || {}).map(([k, v]) => [k, enc(v as string | Uint8Array)]));
  const v = validateManifest(att.manifest, { files });
  return v.ok ? { ok: true, manifest: att.manifest, files } : { ok: false, errors: v.errors };
}

export function attachmentSummary(att: any, pkg: any = readAttachment(att)) {
  if (!att) return null;
  if (!pkg.ok) return { kind: att.kind, name: att.name || '', errors: pkg.errors, included: [], scopes: [] };
  if (att.kind === 'dashboard') { const t = pkg.template; return { kind: 'dashboard', name: t.name, version: null, author: null, included: [{ kind: 'dashboard', name: t.name }], scopes: [] }; }
  if (att.kind === 'layout') { const l = pkg.layout; return { kind: 'layout', name: l.name || att.name || '', version: null, author: l.owner || null, included: [{ kind: 'layout', name: l.name || att.name }], scopes: [] }; }
  const m = pkg.manifest;
  const included = [...(m.windows || []).map((w: any) => ({ kind: 'window', name: w.id })), ...(m.commands || []).map((c: any) => ({ kind: 'command', name: c.id })), ...(m.engine || []).map((e: any) => ({ kind: 'engine', name: e.id })),
    ...Object.entries(m.assets || {}).flatMap(([k, list]) => ((list as any[]) || []).map(p => ({ kind: 'asset', name: k + ': ' + p })))];
  return { kind: 'solx', name: m.name || att.name || '', version: m.version || null, author: (m.author && m.author.name) || null, key: m.key || null, included, scopes: m.scopes || [] };
}

export async function installAttachment(app: any, att: any, deps: { storage?: Storage; registry?: any; activate?: (rec: any) => unknown } = {}, pkg: any = readAttachment(att)) {
  if (!pkg.ok) return pkg;
  if (att.kind === 'dashboard') {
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
