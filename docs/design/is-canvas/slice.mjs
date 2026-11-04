// Cuts the real chrome (top bands, left icon rail, right icon rail, status bar) out of img/b-gantt.png, scaled to the 1100 px window.
// Crop lines read from the DOM by capture.mjs: header + project tab row end at 216 px, rails are 25 px, status bar 21 px (1528 x 960).
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import fs from 'fs';
const HERE = new URL('.', import.meta.url);
const { chromium } = createRequire(new URL('../../../app/package.json', HERE))('playwright');
const IMG = fileURLToPath(new URL('project/img/', HERE));
const K = 1100 / 1528, W = 1528, H = 960, TOP = 216, RAIL = 25, ST = 21;
const b = await chromium.launch();
const p = await (await b.newContext({ viewport: { width: 1100, height: 700 } })).newPage();
await p.setContent(`<body style="margin:0"><img id="i" src="data:image/png;base64,${fs.readFileSync(IMG + 'b-gantt.png').toString('base64')}" style="width:1100px;display:block"></body>`);
await p.waitForFunction(() => document.getElementById('i').complete);
const cut = async (name, x, y, w, h) => { await p.screenshot({ path: IMG + name, clip: { x: x * K, y: y * K, width: w * K, height: h * K } }); console.log(name, Math.round(w * K), Math.round(h * K)); };
await cut('c-top.png', 0, 0, W, TOP);
await cut('c-rail.png', 0, TOP, RAIL, H - TOP - ST);
await cut('c-rrail.png', W - RAIL, TOP, RAIL, H - TOP - ST);
await cut('c-status.png', 0, H - ST, W, ST);
await b.close();
