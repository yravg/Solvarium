// Home as hub Q6 follow-up: every window feature fits the work pane at 560 px. For each window, scripts/audit-pane-width.mjs measures
// (1) the window wider than the pane (it would scroll sideways as a whole), (2) content cut off by a box that clips instead of scrolling,
// (3) form fields squeezed under 48 px. A table that scrolls inside its own box is fine. Fails while any window does one of the three.
// Needs a dev server on UI_URL (default http://127.0.0.1:33033). Run from app/: node scripts/test-pane-fit-ui.mjs [width=560] [--only=F01,F02]
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const W = process.argv.find(a => /^\d+$/.test(a)) || '560';
const out = execFileSync(process.execPath, [fileURLToPath(new URL('./audit-pane-width.mjs', import.meta.url)), W, '--json', ...process.argv.filter(a => a.startsWith('--only='))], { encoding: 'utf8', env: process.env, maxBuffer: 1 << 24 });
const r = JSON.parse(out.slice(out.indexOf('{')));
let bad = 0; const ok = (c, m) => { if (!c) bad++; console.log((c ? '  ok  ' : '  FAIL ') + m); };
ok(r.checked >= 150 || process.argv.some(a => a.startsWith('--only=')), r.checked + ' windows opened in the pane at ' + W + ' px');
ok(r.failed.length === 0, 'none failed to load' + (r.failed.length ? ': ' + r.failed.join(', ') : ''));
ok(r.clip.length === 0, 'no window is wider than the pane' + (r.clip.length ? ': ' + r.clip.map(x => x.id + ' +' + x.over).join(', ') : ''));
ok(r.bad.length === 0, 'no window cuts content off or squeezes a field' + (r.bad.length ? ': ' + r.bad.map(x => x.id + (x.lost > 8 ? ' lost ' + x.lost : '') + (x.cramped ? ' fields ' + x.cramped : '')).join(', ') : ''));
ok(r.errs.length === 0, 'no page errors' + (r.errs.length ? ': ' + r.errs[0] : ''));
console.log(bad ? `\n${bad} failure(s)` : '\nevery window fits the pane');
process.exit(bad ? 1 : 0);
