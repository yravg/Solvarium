# P6 toolbars vs chat-tab: Ribbon.jsx overlap

Checked 2026-11-02. `yravg/chat-tab` has no committed or uncommitted change to `app/src/workspace/shell/Ribbon.jsx` against origin/main at this time, so nothing conflicts today. Its claim also does not list the file. If chat-tab edits Ribbon.jsx later, the hunks below are the ones to merge around.

Hunks in `yravg/p6-toolbars`:

```diff
diff --git a/app/src/workspace/shell/Ribbon.jsx b/app/src/workspace/shell/Ribbon.jsx
index 0665f6eed..d70a66151 100644
--- a/app/src/workspace/shell/Ribbon.jsx
+++ b/app/src/workspace/shell/Ribbon.jsx
@@ -4,7 +4,8 @@ import React from 'react';
 import { createPortal } from 'react-dom';
 import { tr } from '../../i18n/index.js';
 import * as HN from '../logic/headerNav.js';
-import { styleBars, styleOf } from '../logic/styleBars.js';
+import { styleBars, styleOf, tbOn, allToolbars } from '../logic/styleBars.js';
+import { p6IconOf } from '../logic/p6Icons.js';
 import { ribbonModel, fuseStrip, assureFlow, fuseActive, fuseFlowTab, barOrder, moveBar, dropEdge, ribbonGroup, tbId, maintainOn, toolbarBars, CONTEXT_GROUP, hasSelection } from '../logic/ribbon.js';
 import KeyTips from './KeyTips.jsx';
 import { G } from './glyphs.jsx';
@@ -31,14 +32,15 @@ import { ProfileChip } from '../../views/SpiderBits.jsx';
 import { runtimeFeatures } from '../registry.js';
 import { placedAt, placementLabel } from '../../plugins/commands.js';
 
-// The open group, the ribbon context and the toolbars the ribbon shows: with Maintain (default in Ribbon mode) the toolbars of every group, as Primavera P6.
+// The open group, the ribbon context and the toolbars the ribbon shows. Maintain (All toolbars) = the 20 P6-style toolbars first, then the Solvarium ones of every group.
 export function ribbonBars(app, m, tabs, rp) {
   const gid = ribbonGroup(app), base = m.ctx || { t: tr, features: new Map(), nameOf: (id) => id, role: app.wsRole ? app.wsRole() : 'planner' };
   const ctx = { ...base, tab: app.state.tab, sub: app.state.sub, acrView: (((app.state.an || {}).risk || {}).acumen || {}).view || 'exposure' };
   // PLG-011: the commands of installed extensions placed on this ribbon group; the Add-ins tab lists all of them
   const xs = gid === 'addins' ? runtimeFeatures().filter(f => f.ext && f.ext.command && (f.placements || []).some(p => p.at === 'ribbon.group')) : placedAt(runtimeFeatures(), 'ribbon.group', { gid })
   const xbar = xs.length ? [{ id: 'x:' + gid, gid, c: { id: 'ext', label: tr('ws.rb.c_ext'), items: xs.map(f => ({ key: 'f:' + f.id, label: placementLabel(f, 'ribbon.group'), icon: 'fx', tip: f.name,
-  const mt = maintainOn(rp), bars = [...toolbarBars(gid, ctx, tabs, mt), ...styleBars(gid, ctx, tabs, mt), ...xbar].map(b => ({ ...b, style: styleOf(b) }));
+  const mt = maintainOn(rp), own = toolbarBars(gid, ctx, tabs, mt), st = styleBars(gid, ctx, tabs, mt), p6 = st.filter(b => b.style === 'p6'), rest = [...own, ...st.filter(b => b.style !== 'p6'), ...
+  const bars = (mt ? allToolbars(p6, rest, rp) : [...own, ...st, ...xbar]).map(b => ({ ...b, style: styleOf(b) }));
   return { gid, ctx, bars };
 }
 
@@ -49,6 +51,7 @@ const IC = {
   m_gantt: 'gantt', m_action: 'flag', m_filter: 'filter', m_risk: 'shield', m_calc: 'calc', m_view: 'eye', m_window: 'max', m_help: 'info', feat: 'layers',
 };
 const Ico = ({ n, s = 18 }) => <G n={IC[n] || n} s={s} />;
+const iconOf = (it) => p6IconOf(it) || it.icon; // a command looks the same on every toolbar
 // P6-like coloured glyphs: each button keeps one hue (from its key), so the same button is the same colour everywhere
 const HUES = ['#2f7fd1', '#2e9e5b', '#e08a1e', '#d4493f', '#7a5bc7', '#16a0a6', '#c9a227', '#c2559a'];
 const hueOf = (k) => HUES[[...String(k)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % HUES.length];
@@ -146,7 +149,7 @@ export function RibbonStyle() {
     { key: 'ribbon', label: tr('ws.rb.style_ribbon'), on: !rp.icons },
     { key: 'icons', label: tr('ws.rb.style_icons'), on: rp.icons },
   ], [rp.icons]);
-  const pick = (k) => setRibbon(k === 'icons' ? { icons: true, collapsed: false, maintain: true } : { icons: false, maintain: false }); // All toolbars = every group's buttons, as Primavera P6
+  const pick = (k) => setRibbon(k === 'icons' ? { icons: true, collapsed: false, maintain: true } : { icons: false, maintain: false }); // All toolbars = the 20 P6-style toolbars, then every group's 
   React.useEffect(() => {
     if (!open) return undefined;
     const away = (e) => { if (!e.target.closest || !e.target.closest('[data-testid="rb-style"], [data-testid="rb-style-menu"]')) setOpen(false); };
@@ -212,7 +215,7 @@ function Cmd({ it, app, tabs, dis, m }) {
     return (
       <React.Fragment>
         <button type="button" ref={el => { m.refs.current[k] = el; }} className={'cmd rb-cmd rb-sub' + (open ? ' on' : '')} style={{ '--ic': hueOf(it.key) }} data-testid={it.testid} title={it.tip} ar
-          <Ico n={it.icon} /><span>{short(it.label)}</span>
+          <Ico n={iconOf(it)} /><span>{short(it.label)}</span>
         </button>
         {open ? <Pop anchor={{ current: m.refs.current[k] }} items={it.rows} onPick={m.pick} onClose={m.close} testid={'rb-menu-' + it.key} width={250} /> : null}
       </React.Fragment>
@@ -220,8 +223,8 @@ function Cmd({ it, app, tabs, dis, m }) {
   }
   const click = itemClick(it, app, tabs);
   return (
-    <button type="button" className={'cmd rb-cmd' + (it.on ? ' on' : '') + (it.locked ? ' locked' : '')} style={{ '--ic': hueOf(it.key) }} data-testid={it.testid} data-pin={it.key.startsWith('sub:') 
-      <Ico n={it.icon} /><span>{short(it.label)}</span>{it.locked ? <i className="rb-lock" data-testid="rb-lock"><G n="lock" s={9} />{it.locked === true ? null : it.locked}</i> : null}{it.hint ? <kbd
+    <button type="button" className={'cmd rb-cmd' + (it.on ? ' on' : '') + (it.locked ? ' locked' : '')} style={{ '--ic': hueOf(it.key) }} data-testid={it.testid} data-pin={it.key.startsWith('sub:') 
+      <Ico n={iconOf(it)} /><span>{short(it.label)}</span>{it.locked ? <i className="rb-lock" data-testid="rb-lock"><G n="lock" s={9} />{it.locked === true ? null : it.locked}</i> : null}{it.hint ? <
     </button>
   );
 }
@@ -291,7 +294,7 @@ function Bars({ app, tabs, m, ctx, rp, special, gid, bars, extra }) {
     const els = [...box.querySelectorAll(':scope > .tbx')];
     let cut = -1, rows = 1; // a new row starts where a toolbar sits left of (or at) the one before it
     els.forEach((el, i) => { if (i && el.offsetLeft <= els[i - 1].offsetLeft) rows++; if (rows > 1 && cut < 0) cut = i; });
-    setLim(cut < 0 || rp.icons ? els.length : Math.max(1, cut - 1)); // one more goes behind More, so the button itself never opens a second row; All toolbars wraps, every button in view as Primavera
+    setLim(cut < 0 || rp.icons ? els.length : Math.max(1, cut - 1)); // one more goes behind More, so the button itself never opens a second row; All toolbars wraps, every button in view, P6-style
   }, [lim, sig]);
   const inlineIds = lim !== null ? shown.slice(0, lim) : shown, restIds = shown.slice(inlineIds.length);
   // a docked toolbar of another group still shows on its edge: its cluster comes from that group's model
@@ -344,7 +347,7 @@ function Bars({ app, tabs, m, ctx, rp, special, gid, bars, extra }) {
   const seen = new Set();
   const openAt = (key) => (e) => { const r = e.currentTarget.getBoundingClientRect(); setMenu(menu && menu.id === key ? null : { id: key, x: r.left, y: r.bottom + 4 }); };
   const bar = (b, edge) => {
-    const items = b.c.items.filter(it => !rp.off.includes(b.id + '|' + it.key) && (edge || it.special || (!seen.has(it.key) && seen.add(it.key))));
+    const items = b.c.items.filter(it => tbOn(rp, b.id, it) && (edge || it.special || (!seen.has(it.key) && seen.add(it.key))));
     return (
       <React.Fragment key={b.id}>
       <div className={'tbx' + (b.c.id === 'subs' ? ' rb-cl-subs' : '') + (maintain && b.gid === gid ? ' grp-cur' : '')} data-style={b.style} data-tb={b.id} data-gid={b.gid} data-testid={(edge ? 'rb-e
@@ -378,9 +381,9 @@ function Bars({ app, tabs, m, ctx, rp, special, gid, bars, extra }) {
         <div className="export-menu rb-tb-pop" role="menu" data-testid="rb-tb-pop" style={{ position: 'fixed', left: Math.max(8, Math.min(menu.x, window.innerWidth - 330)), top: menu.y, zIndex: 80, m
           <>
               <div className="menu-hd">{tr('ws.rb.tb_buttons')}</div>
-              {cur.c.items.map(it => { const k = cur.id + '|' + it.key, on = !rp.off.includes(k); return (
+              {cur.c.items.map(it => { const k = cur.id + '|' + it.key, on = tbOn(rp, cur.id, it); return (
                 <button type="button" role="menuitemcheckbox" aria-checked={on ? 'true' : 'false'} key={it.key} className="export-item rb-tb-row" data-testid={'rb-tb-item-' + k.replace(/[^a-z0-9]+/gi
-                  <span className="ck">{on ? '✓' : ''}</span>{it.icon ? <Ico n={it.icon} s={14} /> : <span className="ic0" />}<span>{barLabel(it)}</span>{it.hint ? <kbd className="rt">{it.hint}</kb
+                  <span className="ck">{on ? '✓' : ''}</span>{it.icon ? <Ico n={iconOf(it)} s={14} /> : <span className="ic0" />}<span>{barLabel(it)}</span>{it.hint ? <kbd className="rt">{it.hint}<
                 </button>
               ); })}
               <div className="msep" />
@@ -476,7 +479,7 @@ export function FileTab({ app, m, tabs }) {
 export function Ribbon({ app, v, tabs, extra, m }) {
   const ready = m.ready, fuseOk = useFuse(), fuse = fuseOk && fuseActive(app.state), rp = useRibbonPref();
   const [pinCm, pinMenu] = usePinMenu();
-  const [tbAt, setTbAt] = React.useState(null); // right-click on the ribbon: the Toolbars checklist, as Primavera P6
+  const [tbAt, setTbAt] = React.useState(null); // right-click on the ribbon: the Toolbars checklist, P6-style
   const { gid, ctx, bars } = ribbonBars(app, m, tabs, rp);
   const slim = rp.collapsed && !rp.peek;
   React.useEffect(() => {
@@ -491,7 +494,7 @@ export function Ribbon({ app, v, tabs, extra, m }) {
   const special = (it) => {
     if (it.special === 'undo') return app ? <React.Fragment key="undo"><BackNav app={app} tid="rb-nav" ribbon fallback /><UndoMenu app={app} ribbon /></React.Fragment> : null;
     if (it.special === 'redo') return <button key="redo" type="button" className="cmd rb-cmd" data-testid="rb-redo" disabled={!rd} aria-label={tr('ws.bar.redo')} title={tr('ws.bar.redo') + ' (Ctrl+Y)
-    if (it.special === 'save') return <button key="save" type="button" className="cmd rb-cmd" data-testid="bar-tb-save" disabled={!ready || save.disabled} aria-disabled={save.locked ? 'true' : undefi
+    if (it.special === 'save') return <button key="save" type="button" className="cmd rb-cmd" data-testid="bar-tb-save" disabled={!ready || save.disabled} aria-disabled={save.locked ? 'true' : undefi
     return (
       <React.Fragment key="dock">
         <button type="button" ref={el => { m.refs.current.dock = el; }} className={'cmd rb-cmd' + (m.open === 'bar:dock' ? ' on' : '')} data-testid="bar-tb-dock" disabled={!ready || dock.disabled} ti
```
