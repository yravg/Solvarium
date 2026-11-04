// Writes the GDS canvas v2 into project/: one board per Google Drive and Sheets surface (PRD docs/requirements/google-drive-sheets.prd.md,
// GDS-001..009), in the Milestone feature-windows format (kit.mjs, copied from docs/design/alice-canvas). Before | After on every board:
// Before = real :33033 capture (img/a-*.png, 2026-11-05), After = drawn on Solvarium tokens inside the real chrome (img/c-*.png).
// Labels come from app/src/i18n/ws/gds.js so the build can copy them. Reference strip: public Google Sheets page (ref/, gitignored).
// Sample project: Riverside Depot demo (synthetic). Run: node build.mjs && node render.mjs
import { writeFileSync, readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import * as K from './kit.mjs';
const { nw, pt, sn, flow, chrome, STORIES, BOARDS } = K;
const R = process.argv[2] || fileURLToPath(new URL('project', import.meta.url));
const HERE = fileURLToPath(new URL('.', import.meta.url));

const REF_NOTE = 'public Google pages captured 2026-11-05, cropped, for parity only (not a skin to copy)';
const NOREF = (what) => ({ img: 'ref/sheet-top.jpg', cap: `No public source shows ${what} (it needs a signed-in Google account); the Sheets title row is shown for the Google look only` });
const REFS = {
  GD01: [NOREF('the Google account chooser and consent popup')],
  GD02: [NOREF('the Google Picker')],
  GD03: [{ img: 'ref/sheet-grid.jpg', cap: 'A Sheet as Google shows it: frozen header row, one record per row (what Send creates)' }, { img: 'ref/sheet-tabs.jpg', cap: 'Sheet tabs: Send writes one tab named Activities' }, { img: 'ref/sheet-top.jpg', cap: 'Title row: the Sheet name Solvarium gives it ("Riverside Depot activities")' }],
  GD04: [NOREF('the Drive file list for this app')],
  GD05: [{ img: 'ref/sheet-top.jpg', cap: 'What a reader lands on after Open in Google: the Sheet in view-only mode' }],
};
const board = (o) => K.board(R, writeFileSync, { tier: 'MVP', refs: REFS[o.code] && { note: REF_NOTE, shots: REFS[o.code] }, ...o });
const before = (f, alt, w = 1100, h = 691) => `<div class="v" style="background:#fff;align-items:center"><img src="img/${f}.png" width="${w}" height="${h}" alt="${alt}"><div class="cap">Before: real capture of :33033 on main, 2026-11-05. ${alt}.</div></div>`;

// ---------------------------------------------------------------- GDS parts (Solvarium neutral skin, teal accent, c04kit look)
const CSS = String.raw`
/* ---- GDS boards */
.refs{flex:none;background:#fff;border:1px solid #D4D4D4;border-radius:8px;padding:14px 16px;display:flex;flex-direction:column;gap:10px;box-sizing:border-box}
.refs h3{margin:0;font:600 12px Inter,sans-serif;letter-spacing:.06em;text-transform:uppercase;color:#525252}.refs h3 span{text-transform:none;font-weight:400;color:#737373;margin-left:8px;letter-spacing:0}
.refg{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px}
.refg figure{margin:0;display:flex;flex-direction:column;gap:6px}.refg img{width:100%;height:270px;object-fit:contain;background:#F5F5F5;border:1px solid #E5E5E5;border-radius:6px}.refg figcaption{font-size:12px;color:#525252}
.gw{--acc:#0A7473;--soft:#EEF7F6;--ok:#15803D;--bad:#B91C1C;--warn:#B45309;font:13px/1.4 Inter,system-ui,sans-serif;color:#0A0A0A;background:#fff;border:1px solid #D4D4D4;border-radius:8px;display:flex;flex-direction:column;min-width:0;box-shadow:0 12px 32px -16px rgba(0,0,0,.25)}
.gw *{box-sizing:border-box}
.gwh{flex-wrap:wrap;display:flex;align-items:center;gap:8px;padding:10px 14px;border-bottom:1px solid #E5E5E5}.gwh b{font-size:15px;font-weight:600}.gwh .sp{flex:1}
.gwb{padding:12px 14px;display:flex;flex-direction:column;gap:10px}
.gtabs{display:flex;border-bottom:1px solid #E5E5E5;padding:0 10px}.gtabs span{height:34px;display:flex;align-items:center;gap:6px;padding:0 12px;font-weight:600;font-size:12.5px;color:#737373;border-bottom:2px solid transparent}.gtabs span.on{color:#0A0A0A;border-bottom-color:var(--acc)}
.gb{height:30px;padding:0 12px;border:1px solid #D4D4D4;border-radius:6px;background:#fff;font:500 12.5px Inter,system-ui,sans-serif;color:#0A0A0A;display:inline-flex;align-items:center;gap:6px;white-space:nowrap}
.gb.pri{background:var(--acc);border-color:var(--acc);color:#fff}.gb[aria-disabled=true]{opacity:.45}.gb.dan{color:var(--bad);border-color:#F1C4C4}
.gchip{height:22px;padding:0 9px;border-radius:99px;font:600 11px Inter,sans-serif;display:inline-flex;align-items:center;gap:5px;white-space:nowrap}
.gchip.ok{background:#D8EFE9;color:#0B5F4A}.gchip.off{background:#F5F5F5;color:#525252}.gchip.bad{background:#FDECEC;color:var(--bad)}.gchip.warn{background:#FEF3C7;color:#92400E}
.gsec{border:1px solid #E5E5E5;border-radius:8px;padding:12px;display:flex;flex-direction:column;gap:8px}.gsec>b{font-size:13px}
.grow{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.grow .sp{flex:1}
.gmut{color:#525252;font-size:12px}.gok{color:var(--ok)}.gbad{color:var(--bad)}
.gin{height:30px;border:1px solid #D4D4D4;border-radius:6px;padding:0 9px;display:inline-flex;align-items:center;background:#fff;font-size:12.5px;min-width:160px;white-space:nowrap;overflow:hidden}.gin.dd::after{content:"";margin-left:auto;padding-left:10px;border:4px solid transparent;border-top-color:#737373;margin-top:4px}
.gwarn{border:1px solid #F3D27A;background:#FFFBEB;border-radius:8px;padding:10px 12px;color:#78350F;font-size:12.5px}
.gerr{border:1px solid #F5C2C2;background:#FDECEC;border-radius:8px;padding:10px 12px;color:var(--bad);font-size:12.5px}
.gfile{display:flex;align-items:center;gap:10px;border:1px solid #E5E5E5;border-radius:6px;padding:8px 10px;font-size:12.5px}.gfile small{color:#737373}.gfile .sp{flex:1}
.gico{width:22px;height:22px;border-radius:4px;display:inline-flex;align-items:center;justify-content:center;font:700 10px Inter,sans-serif;color:#fff;flex:none}.gico.dr{background:#1E88E5}.gico.sh{background:#16A34A}.gico.x{background:#0A7473}
.gtbl{width:100%;border-collapse:collapse;font-size:12.5px}.gtbl th{height:28px;text-align:left;font-weight:600;font-size:11.5px;color:#525252;border-bottom:1px solid #D4D4D4;padding:0 8px;background:#FAFAFA}.gtbl td{height:30px;border-bottom:1px solid #EDEDED;padding:0 8px;white-space:nowrap}.gtbl .o{color:#737373;text-decoration:line-through}.gtbl .n{color:var(--acc);font-weight:600}
.cbx{width:14px;height:14px;border:1px solid #A3A3A3;border-radius:3px;display:inline-block;vertical-align:-2px;background:#fff;position:relative}.cbx.on{background:var(--acc);border-color:var(--acc)}.cbx.on::after{content:"";position:absolute;left:4px;top:1px;width:4px;height:8px;border:solid #fff;border-width:0 2px 2px 0;transform:rotate(45deg)}
.rib{--acc:#0A7473;--bad:#B91C1C;font:13px/1.4 Inter,system-ui,sans-serif;background:#fff;border:1px solid #E5E5E5;border-radius:8px;display:flex;align-items:stretch;height:114px;flex:none;overflow:visible}.rgrp{display:flex;flex-direction:column;border-right:1px solid #EDEDED;padding:8px 10px 4px}.rgrp .its{display:flex;gap:6px;flex:1}.rgrp em{font:600 10.5px Inter,sans-serif;letter-spacing:.06em;color:#737373;text-align:center;font-style:normal;margin-top:4px}
.rit{width:64px;display:flex;flex-direction:column;align-items:center;gap:4px;font-size:12px;text-align:center;line-height:14px;padding-top:4px}.rit i{width:22px;height:22px;border-radius:5px;display:block}
.home{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}.hcard{border:1px solid #E5E5E5;border-radius:8px;background:#fff;display:flex;flex-direction:column;min-height:150px;position:relative}.hcard .th{height:70px;background:#F5F5F5;border-radius:8px 8px 0 0}.hcard .tb{padding:10px 12px;display:flex;flex-direction:column;gap:4px;font-size:12.5px}.hcard .tb b{font-size:13.5px}
.dbadge{position:absolute;top:8px;right:8px;display:inline-flex;align-items:center;gap:4px;background:#fff;border:1px solid #BFDBFE;color:#1E40AF;font:600 10.5px Inter,sans-serif;padding:3px 7px;border-radius:99px}
.post{background:#fff;border:1px solid #E5E5E5;border-radius:8px;padding:16px;display:flex;flex-direction:column;gap:10px;max-width:660px}
.lnk{display:flex;align-items:center;gap:12px;border:1px solid #E5E5E5;border-radius:8px;padding:10px 12px;max-width:420px}.lnk small{display:block;color:#737373;font-size:11.5px}
.spin{width:14px;height:14px;border-radius:50%;border:2px solid #C9E2E0;border-top-color:#0A7473;display:inline-block}
`;
writeFileSync(R + '/gds.css', readFileSync(HERE + '/base.css', 'utf8').trimEnd() + '\n' + CSS);

// ---------------------------------------------------------------- shared drawn parts
const head = (state) => `<div class="gwh"><b>Google Drive and Sheets</b>${state === 'on' ? '<span class="gchip ok">Connected for this session</span>' : state === 'off' ? '<span class="gchip off">Not set up</span>' : state === 'err' ? '<span class="gchip bad">Connection failed</span>' : '<span class="gchip off">Not connected</span>'}<span class="sp"></span>${nw('<span class="gmut" style="padding:2px 6px;display:inline-block;white-space:nowrap">p.sari@riverside-demo.example</span>')}${state === 'on' ? '<span class="gb">Disconnect</span>' : `<span class="gb pri"${state === 'off' ? ' aria-disabled="true"' : ''}>Connect Google</span>`}</div>`;
const tabs = (on) => nw(`<div class="gtabs">${['Drive', 'Sheets', 'Linked Sheet'].map(t => `<span class="${t === on ? 'on' : ''}">${t}</span>`).join('')}</div>`);
const SCOPE = '<p class="gmut" style="margin:0">Solvarium only sees the files you pick here or the files it creates (drive.file).</p>';
const recent = (sel) => `<div class="gfile"><span class="gico dr">D</span><div>Road update.xer<br><small>opened 2 h ago · 412 KB</small></div><span class="sp"></span><span class="gb${sel ? ' pri' : ''}">Open</span></div><div class="gfile"><span class="gico dr">D</span><div>Depot.xml<br><small>saved yesterday 17:40 · P6 XML</small></div><span class="sp"></span><span class="gb">Open</span></div>`;
const driveTab = (o = {}) => `<div class="gsec"><b>Google Drive</b>
<div class="grow"><span class="gb"${o.dis ? ' aria-disabled="true"' : ''}>Open from Drive</span><span class="gmut">.xer, .xml, .xlsx, .json, .sm or .sprj; opens through the usual import preview</span></div>
${o.dis ? '' : `<span class="gmut">Recent in Drive (this browser). Disconnect clears the list.</span>${nw(recent(o.sel), 'display:flex;flex-direction:column;gap:6px;padding:4px')}`}
<div class="grow"><label class="gmut">Format</label><span class="gin dd">P6 XER</span>${pt('<label style="font-size:12.5px;padding:2px 4px;display:inline-block"><span class="cbx on"></span> Replace the file saved last time (Riverside Depot.xer)</label>', 'F188 overwrite tick box', 'Overwrite asks first (GDS-003): a confirm row before the revision is written')}<span class="gb"${o.dis || o.nosched ? ' aria-disabled="true"' : ''}>Save to Drive</span></div>
${o.nosched ? '<p class="gwarn" style="margin:0">Open a schedule first.</p>' : ''}</div>`;
const win = (state, tab, inner, extra = '') => `<div class="gw" style="width:660px;align-self:flex-end">${head(state)}${tabs(tab)}<div class="gwb">${inner}${extra}</div></div>`;

// ---------------------------------------------------------------- GD01 Connections
// Google marks (inline SVG, multi-colour like the B1 ribbon icons), used only in the new GOOGLE group
const GLOGO = (z = 18) => `<svg width="${z}" height="${z}" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.7 13.3l7.9 6.1C12.5 13.6 17.8 9.5 24 9.5z"/><path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.7c4.3-4 6.9-9.9 6.9-17.1z"/><path fill="#FBBC05" d="M10.5 28.6A14.5 14.5 0 0 1 9.5 24c0-1.6.3-3.2.8-4.6l-7.9-6.1A24 24 0 0 0 0 24c0 3.9.9 7.5 2.6 10.7l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.5 2.3-6.2 0-11.5-4.2-13.4-9.8l-7.9 6.1C6.6 42.6 14.6 48 24 48z"/></svg>`;
const GDRIVE = (z = 22) => `<svg width="${z}" height="${z}" viewBox="0 0 87.3 78" aria-hidden="true"><path fill="#0066DA" d="M6.6 66.85l3.85 6.65c.8 1.4 1.95 2.5 3.3 3.3L27.5 53H0c0 1.55.4 3.1 1.2 4.5z"/><path fill="#00AC47" d="M43.65 25L29.9 1.2c-1.35.8-2.5 1.9-3.3 3.3L1.2 48.5A9 9 0 0 0 0 53h27.5z"/><path fill="#EA4335" d="M73.55 76.8c1.35-.8 2.5-1.9 3.3-3.3l1.6-2.75 7.65-13.25c.8-1.4 1.2-2.95 1.2-4.5H59.8l5.85 11.5z"/><path fill="#00832D" d="M43.65 25L57.4 1.2C56.05.4 54.5 0 52.9 0H34.4c-1.6 0-3.15.45-4.5 1.2z"/><path fill="#2684FC" d="M59.8 53H27.5L13.75 76.8c1.35.8 2.9 1.2 4.5 1.2h50.8c1.6 0 3.15-.45 4.5-1.2z"/><path fill="#FFBA00" d="M73.4 26.5L60.7 4.5c-.8-1.4-1.95-2.5-3.3-3.3L43.65 25 59.8 53h27.45c0-1.55-.4-3.1-1.2-4.5z"/></svg>`;
const GSHEETS = (z = 22) => `<svg width="${Math.round(z * .75)}" height="${z}" viewBox="0 0 36 48" aria-hidden="true"><path fill="#0F9D58" d="M22 0H3a3 3 0 0 0-3 3v42a3 3 0 0 0 3 3h30a3 3 0 0 0 3-3V14z"/><path fill="#87CEAC" d="M22 0v11a3 3 0 0 0 3 3h11z"/><path fill="#F1F1F1" d="M8 22v16h20V22zm2.5 2.5h6.25v4.25H10.5zm8.75 0h6.25v4.25h-6.25zM10.5 31.25h6.25v4.25H10.5zm8.75 0h6.25v4.25h-6.25z"/></svg>`;
// Real Connections ribbon (cropped from the :33033 capture img/a-conn.png, 2026-11-05) with the new GOOGLE group drawn beside it
const rib = (account) => `<div class="rib"><img src="img/c-conn-ribbon.png" width="832" height="112" alt="Real Connections ribbon: Primavera P6, MS Project, Spider Project and More groups, unchanged" style="display:block;flex:none">
${pt(`<div class="rgrp" style="border:0;border-left:1px solid #EDEDED;width:176px;padding:6px 8px 4px"><div style="display:flex;flex-direction:column;gap:5px;flex:1;justify-content:center;padding-top:4px">${account}</div><em>GOOGLE</em></div>`)}
</div>${K.spn('Connect / Disconnect inside F188 (Drive and Sheets button)', 'this GOOGLE group on the tab and the account e-mail')}`;
const ICONS = (dim) => `<span style="display:inline-flex;gap:5px;align-items:center${dim ? ';opacity:.45' : ''}">${GLOGO(15)}${GDRIVE(15)}${GSHEETS(15)}</span>`;
const sb = (t, k = '', dis) => `<span class="gb ${k}" style="height:24px;padding:0 8px;font-size:11.5px"${dis ? ' aria-disabled="true"' : ''}>${t}</span>`;
const acctOn = `<div class="grow" style="gap:6px;flex-wrap:nowrap">${GLOGO(15)}<span style="font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">p.sari@riverside-demo…</span></div><div class="grow" style="gap:6px"><span class="gchip ok">Connected</span>${sb('Disconnect', 'dan')}</div>`;
const acctOff = `<div class="grow" style="gap:6px">${ICONS()}<span class="gchip off">Not connected</span></div><div>${sb('Connect Google', 'pri')}</div>`;
const acctNo = `<div class="grow" style="gap:6px">${ICONS(1)}<span class="gchip off">Not set up</span></div><div class="grow" style="gap:6px">${sb('Connect Google', 'pri', 1)}<span class="gmut" style="font-size:10.5px">no client id</span></div>`;
const acctErr = `<div class="grow" style="gap:6px">${ICONS()}<span class="gchip bad">Popup blocked</span></div><div>${sb('Try again', 'pri')}</div>`;
const homeBody = '<div style="padding:24px 8px"><h2 style="margin:0 0 6px;font-size:22px">Good evening. Riverside Depot is open.</h2><p class="gmut" style="margin:0">Drop a schedule file here, or describe the project to build</p></div>';
board({
  file: 'GD01-connections', code: 'GD01', name: 'Home > Connections: the Google account', ext: 'Home ribbon, Connections tab (Drive and Sheets button kept)', lives: 'Home > Connections > GOOGLE group (new), next to MORE > Drive and Sheets',
  views: [
    { id: 'before', label: 'Before', html: before('a-conn', 'Connections tab: Drive and Sheets opens F188; the account is not shown on the tab') },
    { id: 'on', label: 'Connected', html: chrome(`${rib(acctOn)}${homeBody}`, [flow(sn('<b>Click Connect Google</b>: one Google popup from that click (Identity Services token client). On success the group shows the account and a green Connected chip; the token lives in this tab only, never stored.'), sn('<b>Click Disconnect</b>: the token is revoked at Google, the recent Drive list, last Drive file and Sheet id are cleared (GDS-009). The chip turns grey; nothing else in the ribbon moves.'), sn('<b>Click Drive and Sheets</b> (kept, same place): opens F188 on its Drive tab, docked right.'))]) },
    { id: 'off', label: 'Not connected', html: chrome(`${rib(acctOff)}${homeBody}`, [flow(sn('<b>Hover Connect Google</b>: tooltip "Opens a Google sign-in popup. Solvarium sees only the files you pick (drive.file)."'), sn('<b>Not connected</b> is the start state of every new tab, because the token is never stored.'))]) },
    { id: 'nocfg', label: 'Not set up', html: chrome(`${rib(acctNo)}${homeBody}`, [flow(sn('<b>Build without VITE_GOOGLE_CLIENT_ID</b>: Connect Google is drawn, greyed, with the reason under it. Every Google button in F188 is off too.'), sn('<b>Keyboard</b>: the greyed button keeps focus and reads "Connect Google, unavailable: Google is not set up on this build".'))]) },
    { id: 'err', label: 'Error', html: chrome(`${rib(acctErr)}${homeBody}`, [flow(sn('<b>Popup blocked or closed</b>: the chip turns red with the reason ("Popup blocked", "Sign-in closed", "Access denied"); Try again repeats the same click path.'), sn('<b>Token expired</b> (1 h): the next Google action asks again with one popup; no error is shown unless that popup fails.'))]) },
  ],
  side: {
    must: ['GOOGLE group on Home > Connections with the account e-mail and a Connected / Not connected / Not set up / error chip', 'Connect Google opens one popup from the click; Disconnect revokes and clears every stored Google id', 'Existing buttons (Import XER or XML ... Drive and Sheets) keep their labels and order', 'Not set up: button greyed with the env key named', 'Error chip names the cause and offers Try again'],
    motion: [['Chip change', 'colour cross-fade 150 ms ease-out'], ['Popup', 'opened by the browser; no app animation'], ['Reduce Motion', 'no fade, instant swap']],
    stories: [['GDS-001', 'partial', 'Connections shows Google with Connect / Disconnect and the account', 'Connections > Drive and Sheets opens F188, Connect / Disconnect live in F188', 'GOOGLE group on the tab and the account e-mail (needs userinfo.email or the token hint)'], ['GDS-009', 'built', 'Disconnect revokes the token and clears every stored Google id', 'F188 disconnect(), test:gds']],
    where: 'Home ribbon > Connections tab (app/src/shell ribbon descriptor), F188 module token (app/src/workspace/windows/F188Window.jsx). Open owner decision: show the account e-mail needs the extra scope "email" (D2 keeps drive.file only).',
  },
});

// ---------------------------------------------------------------- GD02 F188 Drive tab
board({
  file: 'GD02-window', code: 'GD02', name: 'F188 Drive tab: open, recent, save', ext: 'F188 Google Drive and Sheets window (sections become tabs)', lives: 'Home > Connections > Drive and Sheets, window F188, tab Drive',
  views: [
    { id: 'before', label: 'Before', html: before('a-f188', 'F188 on this build: no client id, setup note, every Google button off', 544, 540) },
    { id: 'on', label: 'Connected', html: chrome(win('on', 'Drive', `${SCOPE}<p class="gok" style="margin:0" role="status">Saved Riverside Depot.xer to Drive.</p>${driveTab({ sel: true })}`), [flow(sn('<b>Click Open from Drive</b>: Google Picker filtered to .xer .xml .xlsx .xlsm .json .sm .sprj; the file goes to the usual import preview (same checks, errors by file name).'), sn('<b>Click a recent file</b>: opens it again without the Picker; the row of the file opened last is filled teal.'), sn('<b>Click Save to Drive</b>: the chosen export (P6 XER / P6 XML / MS Project XML) goes to Drive; ticked Replace writes a new revision of the same file.'))]) },
    { id: 'nocfg', label: 'Not set up', html: chrome(win('off', 'Drive', `<p class="gwarn" style="margin:0">Google is not set up on this build. An admin adds VITE_GOOGLE_CLIENT_ID (and VITE_GOOGLE_API_KEY for the file picker) to app/.env.local, then rebuilds.</p>${driveTab({ dis: true })}`), [flow(sn('<b>No client id</b>: the note names both env keys; every Google button is drawn greyed, never hidden.'), sn('<b>No API key only</b>: Save and Sheets work, Open from Drive is greyed with "needs VITE_GOOGLE_API_KEY".'))]) },
    { id: 'input', label: 'Needs input', html: chrome(win('on', 'Drive', `${SCOPE}${driveTab({ nosched: true })}`), [flow(sn('<b>No schedule open</b>: Save to Drive is greyed and the note says "Open a schedule first."; Open from Drive still works.'), sn('<b>Replace ticked</b>: Save asks first, "Replace Riverside Depot.xer in Drive? Drive keeps the old version." Cancel / Replace.'))]) },
    { id: 'err', label: 'Error', html: chrome(win('on', 'Drive', `${SCOPE}<p class="gerr" style="margin:0" role="alert">Google: The file is larger than 50 MB (Depot full.xer). Nothing was imported.</p>${driveTab({})}`), [flow(sn('<b>Download or upload fails</b>: one red line "Google: {reason}" with the file name; the schedule is not touched.'), sn('<b>Busy</b>: while a call runs every Google button is greyed and "Working..." shows under the tabs.'))]) },
  ],
  side: {
    must: ['Header: title, connection chip, account, Connect / Disconnect', 'Tabs Drive | Sheets | Linked Sheet (sections today)', 'Open from Drive with the file types named; recent files as rows with time and size', 'Format P6 XER / P6 XML / MS Project XML, Replace tick, Save to Drive', 'Not set up names VITE_GOOGLE_CLIENT_ID and VITE_GOOGLE_API_KEY', 'No schedule: Save greyed with "Open a schedule first."', 'Errors as one alert line naming the file'],
    motion: [['Tab switch', 'underline slide 160 ms ease-out'], ['Status line', 'fade in 120 ms, stays until the next action'], ['Reduce Motion', 'underline jumps, no fade']],
    stories: [['GDS-002', 'built', 'Open from Drive through the import preview', 'F188 open(), app.importFile preview'], ['GDS-003', 'partial', 'Save to Drive, overwrite asks first', 'F188 save() with Replace tick', 'the confirm step before a Replace'], ['GDS-002b', 'new', 'Recent files as rows with time and size (today: name buttons)']],
    where: 'app/src/workspace/windows/F188Window.jsx, app/src/io/google/drive.js, strings app/src/i18n/ws/gds.js. testids f188-open, f188-save, f188-fmt, f188-over, f188-recent-* stay.',
  },
});

// ---------------------------------------------------------------- GD03 Sheets push / pull review
const review = (n3) => `<b>3 changes to review</b><table class="gtbl"><thead><tr><th style="width:30px"></th><th>Activity</th><th>Field</th><th>In Solvarium</th><th>In the Sheet</th></tr></thead><tbody>
<tr><td><span class="cbx on"></span></td><td>A4</td><td>Name</td><td class="o">Bulk excavation zone A</td><td class="n">Bulk excavation zone A (rock)</td></tr>
<tr><td><span class="cbx on"></span></td><td>A4</td><td>Duration</td><td class="o">6</td><td class="n">8</td></tr>
<tr><td><span class="cbx${n3 ? ' on' : ''}"></span></td><td>A9</td><td>Duration</td><td class="o">4</td><td class="n">3</td></tr></tbody></table>
<span class="gmut">Not in this schedule (skipped): Z1</span><span class="gbad">Duration is not a whole number of days (skipped): A12</span>`;
const sheetsTab = (inner) => `<div class="gsec"><b>Google Sheets</b><div class="grow"><span class="gb">Send activities to a new Sheet</span><span class="gmut">ID, Name, Duration</span></div><div class="grow"><label class="gmut">Sheet id</label><span class="gin" style="min-width:260px">1RvDp0-demo-sheet-id</span><span class="gb">Read changes from the Sheet</span></div>${inner}</div>`;
board({
  file: 'GD03-sheets', code: 'GD03', name: 'F188 Sheets tab: send, read back, review, Apply', ext: 'F188 Google Sheets section', lives: 'F188 > tab Sheets',
  views: [
    { id: 'before', label: 'Before', html: before('a-f188', 'F188 on this build: the Sheets section greyed, no client id', 544, 540) },
    { id: 'review', label: 'Review', html: chrome(win('on', 'Sheets', sheetsTab(pt(review(false), 'F188 review list with tick boxes (labels, not a table)', 'table with old and new value side by side', 'display:flex;flex-direction:column;gap:6px;padding:6px') + '<div><span class="gb pri">Apply 2 changes</span></div>')), [flow(sn('<b>Click Read changes from the Sheet</b>: the Sheet is read and compared; every change is listed ticked; unknown ids and bad durations are named and never applied.'), sn('<b>Untick a row</b>: the Apply button count follows ("Apply 2 changes"); with none ticked it is greyed.'), sn('<b>Click Apply</b>: one api.commit, label "Applied 2 changes from Google Sheets": one undo step, Spider stays in sync.'))]) },
    { id: 'empty', label: 'Empty', html: chrome(win('on', 'Sheets', sheetsTab('<p class="gok" style="margin:0">The Sheet matches the schedule.</p>')), [flow(sn('<b>No difference</b>: one green line, no table, no Apply button.'), sn('<b>Click Send activities to a new Sheet</b>: "Sheet created with 42 activities." with Open the Sheet (new tab); the Sheet id fills in.'))]) },
    { id: 'input', label: 'Needs input', html: chrome(win('on', 'Sheets', sheetsTab('<p class="gwarn" style="margin:0">Paste a Sheet id or send the activities first. Read changes stays greyed until then.</p>').replace('1RvDp0-demo-sheet-id', '<span style="color:#A3A3A3">Sheet id or link</span>')), [flow(sn('<b>Empty Sheet id</b>: Read changes is greyed; a pasted full Sheets link is accepted and cut to the id.'), sn('<b>No schedule open</b>: Send and Read are greyed with "Open a schedule first."'))]) },
    { id: 'err', label: 'Error', html: chrome(win('on', 'Sheets', sheetsTab('<p class="gerr" style="margin:0" role="alert">Google: The Sheet was not found or this account cannot read it (1RvDp0-demo-sheet-id).</p>')), [flow(sn('<b>Wrong id or no access</b>: one red line naming the id; the schedule is not touched.'), sn('<b>Header row changed</b> in the Sheet (ID column missing): "The Sheet has no ID column; nothing was read."'))]) },
  ],
  side: {
    must: ['Send activities to a new Sheet (ID, Name, Duration), message with Open the Sheet', 'Sheet id field accepts an id or a full link', 'Review table: tick, activity, field, value in Solvarium (struck), value in the Sheet', 'Skipped rows named: unknown ids, non-whole durations', 'Apply {n} changes counts ticked rows; one undo step', 'Empty: "The Sheet matches the schedule."', 'Errors as one alert line'],
    motion: [['Review table', 'rows appear at once (no stagger)'], ['Apply', 'button shows spinner 0-400 ms, then status line'], ['Reduce Motion', 'no spinner rotation, text "Working..."']],
    stories: [['GDS-005', 'built', 'Send to Google Sheets: activity table becomes a new Sheet', 'F188 push(), G.tableOf'], ['GDS-006', 'partial', 'Pull from Sheets with the same review as the Excel import, Apply via api.commit', 'F188 pull() / apply(), diffSheet / applySheet', 'old / new side-by-side table like the Excel import review; link paste']],
    where: 'F188Window.jsx push / pull / apply, io/google/drive.js tableOf, diffSheet, applySheet. Excel import review to match: app/src/io/fieldXlsx.js.',
  },
});

// ---------------------------------------------------------------- GD04 Linked Sheet (GDS-007, open)
const linked = (warn) => `<div class="gsec"><b>Linked Sheet</b><div class="gfile"><span class="gico sh">S</span><div>Riverside Depot activities<br><small>linked to this project · 42 rows</small></div><span class="sp"></span><span class="gb">Open in Sheets</span></div>
<div class="grow gmut"><span>Last pushed: today 09:12</span><span>·</span><span>Last pulled: today 11:40</span></div>
${warn ? '<div class="gwarn" role="alert"><b>Both sides changed since 11:40.</b> 2 activities changed in Solvarium and 3 in the Sheet. Read changes first; Send would overwrite the Sheet.</div><div class="grow"><span class="gb pri">Read changes first</span><span class="gb">Send anyway</span><span class="gb">Unlink</span></div>' : '<div class="grow"><span class="gb pri">Read changes</span><span class="gb">Send again</span><span class="gb">Unlink</span></div>'}</div>`;
board({
  file: 'GD04-linked-sheet', code: 'GD04', name: 'Linked Sheet: kept on the project, pushed / pulled, conflict', ext: 'New (F188 tab)', lives: 'F188 > tab Linked Sheet; link stored with api.setExt("F188") on the project',
  views: [
    { id: 'before', label: 'Before', html: before('a-f188', 'F188 today: the Sheet id lives in this browser only (prefs), no project link, no times', 544, 540) },
    { id: 'on', label: 'Linked', html: chrome(win('on', 'Linked Sheet', nw(linked(false), 'padding:4px')), [flow(sn('<b>Send or Read once</b>: the Sheet is linked to this project (saved with it, not with the browser); every later visit shows it here.'), sn('<b>Click Open in Sheets</b>: opens the Sheet in a new tab (noopener).'), sn('<b>Click Unlink</b>: the link and the two times are removed; the Sheet itself stays in Drive.'))]) },
    { id: 'conflict', label: 'Conflict', html: chrome(win('on', 'Linked Sheet', nw(linked(true), 'padding:4px')), [flow(sn('<b>Both sides changed</b> since the last pull (schedule revision and Sheet modifiedTime both newer): amber warning with the counts; Read changes first is the primary action.'), sn('<b>Send anyway</b> asks once more before it overwrites the Sheet tab.'))]) },
    { id: 'empty', label: 'Empty', html: chrome(win('on', 'Linked Sheet', nw('<div class="gsec"><b>Linked Sheet</b><p class="gmut" style="margin:0">No Sheet is linked to this project yet. Send the activities from the Sheets tab, or paste a Sheet id there.</p><div><span class="gb pri">Go to Sheets</span></div></div>', 'padding:4px')), [flow(sn('<b>New project</b>: the tab says how a link is made; no greyed fake data.'), sn('<b>Click Go to Sheets</b>: switches to the Sheets tab.'))]) },
  ],
  side: {
    must: ['Sheet name, row count, Open in Sheets', 'Last pushed / Last pulled times', 'Conflict warning when both sides changed, with counts', 'Read changes first as primary in conflict; Send anyway confirms', 'Unlink keeps the Sheet in Drive', 'Empty state explains how to link'],
    motion: [['Conflict banner', 'slide down 180 ms ease-out'], ['Reduce Motion', 'banner appears without slide']],
    stories: [['GDS-007', 'new', 'Sheet link stays on the project: Open in Sheets, last pushed / pulled, conflict warning']],
    where: 'F188Window.jsx (new tab), project ext data api.setExt("F188", { sheetId, pushedAt, pulledAt, rev }); Sheet modifiedTime from Drive files.get. Roadmap step 9 (docs/roadmap/google-drive-sheets.md).',
  },
});

// ---------------------------------------------------------------- GD05 Home recent + Community link
const cards = `<div class="home">
${pt('<div class="hcard"><div class="th"></div><span class="dbadge"><span class="gico dr" style="width:14px;height:14px;font-size:8px">D</span>Drive</span><div class="tb"><b>Road update</b><span class="gmut">Road update.xer · opened 2 h ago</span></div></div>', 'Home "Google Drive" strip of file links under the cards', 'card with Drive badge and time inside Recent schedules')}
<div class="hcard"><div class="th"></div><div class="tb"><b>Riverside Depot — new build</b><span class="gmut">DEMO-RIV</span></div></div>
${nw('<div class="hcard"><div class="th"></div><span class="dbadge"><span class="gico dr" style="width:14px;height:14px;font-size:8px">D</span>Drive</span><div class="tb"><b>Depot</b><span class="gmut">Depot.xml · saved yesterday</span></div></div>')}
</div>`;
board({
  file: 'GD05-home-community', code: 'GD05', name: 'Drive outside the window: Home recent and Community links', ext: 'Home > File (Recent schedules) and Community post view', lives: 'Home page card grid; Community > post > link card',
  views: [
    { id: 'before', label: 'Before', html: before('a-home-drive', 'Home today: a "Google Drive" strip of file links under the cards') },
    { id: 'home', label: 'Home', html: chrome(`<h3 style="margin:0;font-size:14px">Recent schedules</h3>${cards}`, [flow(sn('<b>Click a Drive card</b>: opens F188 and re-downloads that file through the import preview (one Google popup if the token expired).'), sn('<b>Disconnect</b> removes the Drive cards; local cards stay.'), sn('<b>Hover the Drive badge</b>: "From Google Drive, opened in this browser".'))]) },
    { id: 'post', label: 'Community link', html: before('a-post-link', 'Community post with a Google Sheet link card (built)') },
    { id: 'empty', label: 'Empty', html: chrome(`<h3 style="margin:0;font-size:14px">Recent schedules</h3><div class="home"><div class="hcard"><div class="th"></div><div class="tb"><b>Riverside Depot — new build</b><span class="gmut">DEMO-RIV</span></div></div></div><p class="gmut" style="margin:0">No Drive files yet. Connect Google in Home > Connections to see them here.</p>`, [flow(sn('<b>Not connected</b>: no Drive cards, one muted line says where to connect.'), sn('<b>Community link to a private file</b>: card says "Opens in Google, in a new tab"; access stays Google\'s; the file is never copied.'))]) },
  ],
  side: {
    must: ['Drive files sit in Recent schedules as cards with a Drive badge (not a separate strip)', 'Card shows file name and when it was opened or saved', 'Disconnect removes Drive cards only', 'Community post shows a Drive / Sheets link as a card, read-only, new tab', 'Up to five Drive files, newest first; kept in this browser only (names and ids, no token, no bytes)', 'Only https links on drive.google.com / docs.google.com become cards, rebuilt from the file id, no referrer; look-alike hosts stay text; same link twice = one card; the composer names the links it found', 'Empty: one line pointing to Home > Connections'],
    motion: [['Card hover', 'raise 2 px, 120 ms'], ['Reduce Motion', 'no raise, outline only']],
    stories: [['GDS-004', 'partial', 'Recent Drive files on Home with the Drive badge', 'Home "Google Drive" strip of links (pushRecent)', 'cards in Recent schedules with the badge and time'], ['GDS-008', 'built', 'Community post: Drive file link card, never the file', 'community/drive.js link cards, test:community-model']],
    where: 'Home page (app/src/home), RECENT_KEY in io/google/drive.js; Community post view, app/src/community/drive.js.',
  },
});

// ---------------------------------------------------------------- cover, index, canvas.json
const tot = { b: BOARDS.length, s: STORIES.length, built: STORIES.filter(s => s.st === 'built').length, np: STORIES.filter(s => s.st !== 'built').length };
writeFileSync(R + '/Main.dc.html', K.page('GDS canvas', `<div class="cvr" style="height:1180px"><div style="display:flex;flex-direction:column;gap:8px"><span class="ey"><span class="tier">GDS</span>canvas version 2 · 5 Nov 2026 · Before and After · reference strip</span><h1>Google Drive and Sheets in Solvarium</h1></div><p class="lead">One board per surface where Google shows up: the account on Home > Connections, the F188 window (Drive, Sheets, Linked Sheet), Home recent files and Community links. Before = real capture of :33033 on main; After = drawn on Solvarium tokens in the real chrome. PRD docs/requirements/google-drive-sheets.prd.md; roadmap docs/roadmap/google-drive-sheets.md. Sample project: Riverside Depot (synthetic).</p>
<div class="stats">${[['Boards', tot.b], ['Stories', tot.s], ['Built', tot.built], ['New + partial', tot.np]].map(([l, v]) => `<div class="stat"><b>${v}</b><span>${l}</span></div>`).join('')}</div>
<div class="two"><div class="blk"><h2>Boards</h2><ul>${BOARDS.map(b => `<li><b>${b.code}</b> ${b.name}</li>`).join('')}</ul></div><div class="blk"><h2>How to read a board</h2><ul><li><span class="isnew" style="padding:0 4px">yellow outline</span> = NEW: Solvarium has nothing like it</li><li><span class="part" style="padding:0 4px">amber dashed</span> = PARTIAL: the note says where it exists and what is missing</li><li>Navy note = behaviour a picture cannot show</li><li>Buttons top right: Before (real capture) and each state of the screen</li><li>Built / Partial / New pills in Stories come from docs/handoff/google-drive-sheets.md</li></ul></div></div></div>`, 'renderVals() { return {}; }', 1640, 1180));
const IH = 300 + STORIES.length * 64;
writeFileSync(R + '/Index.dc.html', K.page('Index of stories', `<div class="cvr" style="height:${IH}px"><div style="display:flex;flex-direction:column;gap:8px"><span class="ey">INDEX</span><h1>Every story and its board</h1></div><table class="idx"><thead><tr><th style="width:120px">Story</th><th>What</th><th style="width:110px">Status</th><th style="width:420px">Board</th></tr></thead><tbody>${STORIES.map(s => `<tr><td><b>${s.id}</b></td><td>${s.t}${s.st === 'partial' ? `<br><span class="gap"><b>Exists:</b> ${s.today} · <b>Missing:</b> ${s.miss}</span>` : ''}</td><td><span class="wst ${s.st}">${K.STAT[s.st]}</span></td><td>${s.code} · ${BOARDS.find(b => b.code === s.code).name}</td></tr>`).join('')}</tbody></table></div>`, 'renderVals() { return {}; }', 1640, IH));
const Wb = 1640, gx = 80, gy = 120, b = { 'Main.dc.html': { x: 0, y: 300, w: Wb, h: 1180, title: 'Cover: Google Drive and Sheets' }, 'Index.dc.html': { x: Wb + gx, y: 300, w: Wb, h: IH, title: 'Index: every story and its board' } };
const top = 300 + Math.max(1180, IH) + gy + 300;
BOARDS.forEach((bd, i) => { const r = Math.floor(i / 4); b[bd.file] = { x: (i % 4) * (Wb + gx), y: top + r * (bd.h + gy), w: Wb, h: bd.h, title: bd.title, is_interactive: true }; });
const notes = { 'n-start': { x: 0, y: 0, text: 'Google Drive and Sheets: start here', kind: 'title1', maxW: 3360 }, 'n-boards': { x: 0, y: top - 300, text: 'Boards: Before (real) and every state', kind: 'title1', maxW: 6800 } };
writeFileSync(R + '/canvas.json', JSON.stringify({ v: 3, createdOnFiles: { v: 1, at: '2026-11-05T00:00:00Z' }, title: 'Solvarium Google Drive and Sheets', launch: { view: 'canvas' }, pages: [], boards: b, order: Object.keys(b), notes, designSystems: [] }));
console.log('boards', BOARDS.length, 'stories', STORIES.length);
