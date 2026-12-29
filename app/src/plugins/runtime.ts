// PLG-003: turns installed extensions into runtime descriptors of the workspace registry. One window of a manifest = one descriptor
// `x:<key>:<window>`; it shows in the palette (F28), the Project Window (U01) and the hotkey sheet through app.wsFeatures(), and opens the
// sandboxed frame (workspace/windows/XFrameWindow.tsx); a JS command with a palette placement is an action descriptor that runs it in the
// skill worker (plugins/jsCommand.js, PLG-021). Pure apart from the registry module state.
//
//   descriptorsOf(record, { taken })  -> [descriptor]   taken = hotkeys already bound by built-in screens, canon form (an extension never steals one)
//   activate(record, { taken })       -> [descriptor]   registers them (a disabled record registers nothing)
//   deactivate(key)                   -> number         unregisters every window of that extension
//   recordOf(key)                     -> the installed record behind the descriptors (the frame reads its files)
import { registerRuntime, unregister, runtimeFeatures } from '../workspace/registry.js';
import { canon } from '../workspace/logic/keys.js';
import { panelId } from './modsCore.ts';

export interface RuntimeActivateOpts {
  taken?: Set<string>;
  mods?: boolean;
}

export interface FrameSdkConfig {
  text: string;
  key: string;
  component: string;
  token: string;
}

export const runtimeId = (key: string, windowId: string): string => 'x:' + key + ':' + windowId;
const RECORDS = new Map<string, any>();
export const recordOf = (key: string) => RECORDS.get(key) || null;

export function descriptorsOf(record: any, { taken = new Set<string>(), mods = true }: RuntimeActivateOpts = {}): any[] {
  const m = record.manifest, wins: any[] = m.windows || [], winIds = new Set(wins.map((w: any) => w.id));
  const panels = (mods && m.contributes && Array.isArray(m.contributes.homePanel) ? m.contributes.homePanel : []).map((p: any) => ({
    id: panelId(m.key, p.id), name: p.title, category: 'workspace', keywords: [m.key, m.name, p.id, 'mod', 'solvamod'], hotkey: null, size: { w: 560, h: 520 }, icon: p.icon || m.icon || null,
    ext: { key: m.key, version: m.version, panel: p.id, command: p.command, author: (m.author && m.author.name) || '', verified: !!(m.author && m.author.verified) },
    load: () => import('../workspace/windows/ModPanelWindow.tsx'),
  }));
  const cmds = (m.commands || []).filter((c: any) => c.kind === 'js' && !winIds.has(c.id) && (c.placements || []).some((p: any) => p.at === 'palette')).map((c: any) => {
    const hk = ((c.placements || []).find((p: any) => p.at === 'palette' && p.hotkey) || {}).hotkey || null;
    return {
      id: runtimeId(m.key, c.id), name: c.name || m.name + ': ' + c.id, category: 'workspace',
      keywords: [m.key, m.name, c.id, 'extension', 'command'], hotkey: hk && !taken.has(canon(hk)) ? hk : null, icon: c.icon || m.icon || null,
      placements: (c.placements || []).map((p: any) => ({ ...p })),
      ext: { key: m.key, version: m.version, command: c.id, author: (m.author && m.author.name) || '', verified: !!(m.author && m.author.verified) },
      open: (api: any) => import('./jsCommand.ts').then(x => x.runJsCommandInApp(api, record, c)),
    };
  });
  return wins.map((w: any) => {
    const hk = ((w.placements || []).find((p: any) => p.hotkey) || {}).hotkey || null;
    return {
      id: runtimeId(m.key, w.id),
      name: w.name || (wins.length > 1 ? m.name + ': ' + w.id : m.name),
      category: 'workspace',
      keywords: [m.key, m.name, w.id, 'extension', ...((m.author && m.author.name) ? [m.author.name] : [])],
      hotkey: hk && !taken.has(canon(hk)) ? hk : null,
      size: w.size || { w: 760, h: 520 },
      icon: w.icon || m.icon || null,
      placements: (w.placements || []).map((p: any) => ({ ...p })),
      ext: { key: m.key, version: m.version, window: w.id, entry: w.entry, author: (m.author && m.author.name) || '', verified: !!(m.author && m.author.verified) },
      load: () => import('../workspace/windows/XFrameWindow.tsx'),
    };
  }).concat(cmds, panels);
}

export function activate(record: any, opts: RuntimeActivateOpts = {}): any[] {
  if (!record || !record.enabled) return [];
  RECORDS.set(record.key, record);
  return descriptorsOf(record, opts).map(registerRuntime);
}

export function deactivate(key: string): number {
  let n = 0;
  for (const d of runtimeFeatures()) if (d.ext && d.ext.key === key && unregister(d.id)) n++;
  RECORDS.delete(key);
  return n;
}

// PRD 6.3: the frame's Content-Security-Policy, first in the document so it covers everything after it. No network, no forms, no plugins;
// inline script and style only (libraries are inlined by the host, PLG-020). With sandbox="allow-scripts" and no allow-same-origin the frame
// has an opaque origin: no cookies, no storage, no parent DOM.
export const FRAME_CSP = "default-src 'none'; script-src 'unsafe-inline' blob:; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'none'; form-action 'none'";
export const FRAME_SANDBOX = 'allow-scripts';
// The frame page (app/public/x-frame.html). An srcdoc frame inherits the app page's CSP, which blocks every inline script on the deployed
// build, so the frame loads this page instead: deploy/serve.mjs sends it FRAME_CSP as its own header, and on its first load the host posts
// { solDoc } (frameDoc's text). The page is a WRAPPER: it runs the document in an inner sandboxed srcdoc frame (FRAME_WRAP_JS), which
// inherits the wrapper's policy. A frame's own navigation is checked against the frame-src of the document that embeds it, and the
// wrapper's default-src 'none' leaves frame-src 'none', so a self-navigation of the extension (location, link, form, meta refresh,
// window.open '_self') to any URL is refused by the browser before a request leaves (test:plg-sandbox counts the requests). The wrapper
// relays only the inner frame's messages (with their ports) to the host, so the bridge's event.source check stays the outer frame's
// window, and posts { solNav: 1 } when the inner frame loads a second time, so the host removes the window.
export const FRAME_PAGE = 'x-frame.html';
export const FRAME_WRAP_JS = "function solWrap(d){var i=document.createElement('iframe'),n=0;i.setAttribute('sandbox','allow-scripts');i.setAttribute('referrerpolicy','no-referrer');i.style.cssText='border:0;width:100%;height:100%;display:block';addEventListener('message',function(e){if(e.source&&e.source===i.contentWindow)parent.postMessage(e.data,'*',e.ports);});i.onload=function(){if(++n>1)parent.postMessage({solNav:1},'*');};i.srcdoc=d;document.body.appendChild(i);}";
export const wrapDoc = (doc: string): string => '<!doctype html><html style="height:100%"><head><meta http-equiv="Content-Security-Policy" content="' + FRAME_CSP + '"><meta charset="utf-8"></head>'
  + '<body style="margin:0;height:100%;overflow:hidden"><script>' + FRAME_WRAP_JS + 'solWrap(' + JSON.stringify(doc).replace(/</g, '\\u003c') + ');</script></body></html>';
export function frameGuard(kill: () => void, deliver: ((e: any) => void) | null = null): (e: any) => void { let loads = 0; return (e) => { if (++loads > 1) kill(); else if (deliver) deliver(e); }; }
const textOf = (b: string | Uint8Array): string => (typeof b === 'string' ? b : new TextDecoder().decode(b));
export function inlineFiles(html: string, entry: string, files: Record<string, string | Uint8Array> | null | undefined): string {
  const dir = entry.includes('/') ? entry.slice(0, entry.lastIndexOf('/') + 1) : '';
  const file = (ref: string): string | null => { if (/^[a-z]+:|^\//i.test(ref)) return null; const p = (dir + String(ref).replace(/^\.\//, '')).replace(/[^/]+\/\.\.\//g, ''); return files && Object.hasOwn(files, p) ? textOf(files[p]) : null; };
  return html
    .replace(/<script\b([^>]*?)\ssrc\s*=\s*["']([^"']+)["']([^>]*)>\s*<\/script>/gi, (all, a, ref, z) => { const t = file(ref); return t == null ? all : '<script' + a + z + '>' + t.replace(/<\/script/gi, '<\\/script') + '</script>'; })
    .replace(/<link\b[^>]*?\bhref\s*=\s*["']([^"']+\.css)["'][^>]*>/gi, (all, ref) => { const t = /rel\s*=\s*["']?stylesheet/i.test(all) ? file(ref) : null; return t == null ? all : '<style>' + t.replace(/<\/style/gi, '<\\/style') + '</style>'; });
}
export function frameDoc(record: any, entry: string, sdk: FrameSdkConfig | null = null): string | null {
  const b = record && record.files && record.files[entry];
  if (!b) return null;
  const html = inlineFiles(textOf(b).replace(/^\uFEFF?\s*<!doctype[^>]*>/i, ''), entry, record.files);
  const cfg = sdk && JSON.stringify({ key: sdk.key, component: sdk.component, token: sdk.token }).replace(/</g, '\\u003c');
  const boot = sdk ? '<script>(function(){' + sdk.text.replace(/^export /gm, '') + '\ninstallFrameSol(window,' + cfg + ');})();</script>' : '';
  return '<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="' + FRAME_CSP + '"><meta charset="utf-8">' + boot + '</head>' + html;
}
