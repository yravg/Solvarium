// PLG-003: turns installed extensions into runtime descriptors of the workspace registry. One window of a manifest = one descriptor
// `x:<key>:<window>`; it shows in the palette (F28), the Project Window (U01) and the hotkey sheet through app.wsFeatures(), and opens the
// sandboxed frame (workspace/windows/XFrameWindow.jsx); a JS command with a palette placement is an action descriptor that runs it in the
// skill worker (plugins/jsCommand.js, PLG-021). Pure apart from the registry module state.
//
//   descriptorsOf(record, { taken })  -> [descriptor]   taken = hotkeys already bound by built-in screens, canon form (an extension never steals one)
//   activate(record, { taken })       -> [descriptor]   registers them (a disabled record registers nothing)
//   deactivate(key)                   -> number         unregisters every window of that extension
//   recordOf(key)                     -> the installed record behind the descriptors (the frame reads its files)
import { registerRuntime, unregister, runtimeFeatures } from '../workspace/registry.js';
import { canon } from '../workspace/logic/keys.js';
import { panelId } from './modsCore.js';

export const runtimeId = (key, windowId) => 'x:' + key + ':' + windowId;
const RECORDS = new Map();
export const recordOf = (key) => RECORDS.get(key) || null;

export function descriptorsOf(record, { taken = new Set(), mods = true } = {}) {
  const m = record.manifest, wins = m.windows || [], winIds = new Set(wins.map(w => w.id));
  // MOD-001: a homePanel of a SolvaMod is a window x:<key>:panel-<id> drawn by Solvarium from the mod's view tree (no frame); Safe mode (mods false) registers none
  const panels = (mods && m.contributes && Array.isArray(m.contributes.homePanel) ? m.contributes.homePanel : []).map(p => ({
    id: panelId(m.key, p.id), name: p.title, category: 'workspace', keywords: [m.key, m.name, p.id, 'mod', 'solvamod'], hotkey: null, size: { w: 560, h: 520 }, icon: p.icon || m.icon || null,
    ext: { key: m.key, version: m.version, panel: p.id, command: p.command, author: (m.author && m.author.name) || '', verified: !!(m.author && m.author.verified) },
    load: () => import('../workspace/windows/ModPanelWindow.jsx'),
  }));
  // PLG-021: a JS command with a palette placement is an action descriptor x:<key>:<command> (a window of the same id keeps the id)
  const cmds = (m.commands || []).filter(c => c.kind === 'js' && !winIds.has(c.id) && (c.placements || []).some(p => p.at === 'palette')).map(c => {
    const hk = ((c.placements || []).find(p => p.at === 'palette' && p.hotkey) || {}).hotkey || null;
    return {
      id: runtimeId(m.key, c.id), name: c.name || m.name + ': ' + c.id, category: 'workspace',
      keywords: [m.key, m.name, c.id, 'extension', 'command'], hotkey: hk && !taken.has(canon(hk)) ? hk : null, icon: c.icon || m.icon || null,
      placements: (c.placements || []).map(p => ({ ...p })), // PLG-011: ribbon.group / gantt.rowMenu read them (commands.js placedAt)
      ext: { key: m.key, version: m.version, command: c.id, author: (m.author && m.author.name) || '', verified: !!(m.author && m.author.verified) },
      open: (api) => import('./jsCommand.js').then(x => x.runJsCommandInApp(api, record, c)),
    };
  });
  return wins.map(w => {
    const hk = ((w.placements || []).find(p => p.hotkey) || {}).hotkey || null;
    return {
      id: runtimeId(m.key, w.id),
      name: w.name || (wins.length > 1 ? m.name + ': ' + w.id : m.name),
      category: 'workspace',
      keywords: [m.key, m.name, w.id, 'extension', ...((m.author && m.author.name) ? [m.author.name] : [])],
      hotkey: hk && !taken.has(canon(hk)) ? hk : null,
      size: w.size || { w: 760, h: 520 },
      icon: w.icon || m.icon || null,
      placements: (w.placements || []).map(p => ({ ...p })), // a window on a ribbon group too (commands.js placedAt)
      ext: { key: m.key, version: m.version, window: w.id, entry: w.entry, author: (m.author && m.author.name) || '', verified: !!(m.author && m.author.verified) },
      load: () => import('../workspace/windows/XFrameWindow.jsx'),
    };
  }).concat(cmds, panels);
}

export function activate(record, opts = {}) {
  if (!record || !record.enabled) return [];
  RECORDS.set(record.key, record);
  return descriptorsOf(record, opts).map(registerRuntime);
}

export function deactivate(key) {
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
/** The srcdoc of the outer frame when there is no frame page (the single-file build): the wrapper with `doc` inlined, under FRAME_CSP. */
export const wrapDoc = (doc) => '<!doctype html><html style="height:100%"><head><meta http-equiv="Content-Security-Policy" content="' + FRAME_CSP + '"><meta charset="utf-8"></head>'
  + '<body style="margin:0;height:100%;overflow:hidden"><script>' + FRAME_WRAP_JS + 'solWrap(' + JSON.stringify(doc).replace(/</g, '\\u003c') + ');</script></body></html>';
/** onLoad of the outer frame. The first load is the wrapper (with `deliver`, FRAME_PAGE: deliver(event) posts the document); the wrapper
 *  is never replaced, so any later load means it was navigated and kill() removes it. The bridge checks event.source. */
export function frameGuard(kill, deliver = null) { let loads = 0; return (e) => { if (++loads > 1) kill(); else if (deliver) deliver(e); }; }
const textOf = (b) => (typeof b === 'string' ? b : new TextDecoder().decode(b));
/** PLG-023: a multi-file window (PRD 4): `<script src="app.js">` and `<link rel="stylesheet" href="style.css">` that name a file of the package
 *  (relative to the entry) are inlined, since the frame may load nothing (CSP); any other src stays and the CSP refuses it. */
export function inlineFiles(html, entry, files) {
  const dir = entry.includes('/') ? entry.slice(0, entry.lastIndexOf('/') + 1) : '';
  const file = (ref) => { if (/^[a-z]+:|^\//i.test(ref)) return null; const p = (dir + String(ref).replace(/^\.\//, '')).replace(/[^/]+\/\.\.\//g, ''); return files && Object.hasOwn(files, p) ? textOf(files[p]) : null; };
  return html
    .replace(/<script\b([^>]*?)\ssrc\s*=\s*["']([^"']+)["']([^>]*)>\s*<\/script>/gi, (all, a, ref, z) => { const t = file(ref); return t == null ? all : '<script' + a + z + '>' + t.replace(/<\/script/gi, '<\\/script') + '</script>'; })
    .replace(/<link\b[^>]*?\bhref\s*=\s*["']([^"']+\.css)["'][^>]*>/gi, (all, ref) => { const t = /rel\s*=\s*["']?stylesheet/i.test(all) ? file(ref) : null; return t == null ? all : '<style>' + t.replace(/<\/style/gi, '<\\/style') + '</style>'; });
}
/** The srcdoc of an extension window: the CSP meta, the sol SDK (PLG-020, when `sdk` = { text, key, component, token } is given: the text of
 *  plugins/sdk/sol.js with its `export` words dropped, run before any package script), then the entry file of the package (doctype dropped). */
export function frameDoc(record, entry, sdk = null) {
  const b = record && record.files && record.files[entry];
  if (!b) return null;
  const html = inlineFiles(textOf(b).replace(/^\uFEFF?\s*<!doctype[^>]*>/i, ''), entry, record.files);
  const cfg = sdk && JSON.stringify({ key: sdk.key, component: sdk.component, token: sdk.token }).replace(/</g, '\\u003c');
  const boot = sdk ? '<script>(function(){' + sdk.text.replace(/^export /gm, '') + '\ninstallFrameSol(window,' + cfg + ');})();</script>' : '';
  return '<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="' + FRAME_CSP + '"><meta charset="utf-8">' + boot + '</head>' + html;
}
