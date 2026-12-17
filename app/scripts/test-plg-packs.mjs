// PLG-013: the first-party packs (app/extensions/: offshore calendars, DCMA strict check set, three-week look-ahead layout + command, and the
// example mod Critical path watcher, home-hub MOD-010, whose band is covered by test:solvamods).
// The committed .solx packages under public/extensions/ are exactly what scripts/build-extensions.mjs builds; each package reads back valid;
// and each one installs on the synthetic 1km road #5 demo and changes what the app says there: the calendars list and the CPM finish, the
// health results of the Validation tab, the Gantt layout list and the finish of the slip proposal. Uninstall gives the stores back.
//   node scripts/test-plg-packs.mjs
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as E from '../src/engine/engine.js';
import { spiderToProject } from '../src/io/spider.js';
import { readSolx } from '../src/plugins/solx.js';
import { installLocal, uninstallLocal, installProject, uninstallProject, assetCounts } from '../src/plugins/assets.js';
import { dryRun } from '../src/plugins/cmdRun.js';
import { commandDescriptors, placedAt } from '../src/plugins/commands.js';
import { activeScheme } from '../src/analysis/quality/schemeStore.js';
import { runHealth } from '../src/agent/dcma.js';
import { listLayouts } from '../src/analysis/gantt/layouts.js';
import { buildPacks, indexOf, OUT } from './build-extensions.mjs';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL  ' + m); } };
const memStore = () => { const m = {}; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; }, dump: () => JSON.stringify(Object.keys(m).sort().map(k => [k, m[k]])) }; };
const road = () => spiderToProject(readFileSync(new URL('../public/uploads/solvarium-demo/corridor_5.json', import.meta.url), 'utf8')).project;
const START = '2024-07-15', ctxL = { user: 'u1', project: 'ROAD', now: 1 }, ctxP = { E, startDate: START, now: 1 };

// ---------- build: committed packages = a fresh build ----------
const packs = buildPacks(), byKey = Object.fromEntries(packs.map(p => [p.manifest.key, p]));
ok(packs.length === 6 && ['solvarium.offshore-calendars', 'solvarium.dcma-strict', 'solvarium.lookahead', 'solvarium.cp-watcher', 'solvarium.cpa-fragnet', 'solvarium.cpa-progress'].every(k => byKey[k]), 'six first-party packs: ' + Object.keys(byKey));
for (const p of packs) ok(Buffer.compare(readFileSync(join(OUT, p.file)), Buffer.from(p.bytes)) === 0, p.file + ' is committed as built (run node scripts/build-extensions.mjs)');
ok(readFileSync(join(OUT, 'index.json'), 'utf8').replace(/\r\n/g, '\n') === indexOf(packs), 'index.json is committed as built');
ok(Buffer.compare(Buffer.from(buildPacks()[0].bytes), Buffer.from(packs[0].bytes)) === 0, 'the build is deterministic');
const rec = {};
for (const p of packs) {
  const r = readSolx(readFileSync(join(OUT, p.file)));
  ok(r.ok, p.file + ' reads back valid: ' + (r.errors || []).join('; '));
  ok(p.manifest.author && p.manifest.author.verified && p.manifest.author.name === 'Solvarium', p.file + ': first-party author, verified');
  rec[p.manifest.key] = { key: p.manifest.key, version: p.manifest.version, enabled: true, manifest: r.manifest, files: r.files };
}

// ---------- offshore calendars: listed on the road project, the CPM finish follows them ----------
{
  const P = road(), frozen = JSON.stringify(P), base = E.solveCPM(P).makespan;
  ok(assetCounts(rec['solvarium.offshore-calendars']).calendars === 3, 'the pack adds three calendars');
  const res = installProject(P, rec['solvarium.offshore-calendars'], ctxP);
  const Q = res && res.project;
  ok(Q && ['off-7d', 'off-14-14', 'off-28-28'].every(id => Q.calendars[id]), 'the road project lists the three offshore calendars');
  ok(JSON.stringify(P) === frozen, 'installing returns a new project; the open one is untouched until it is committed');
  const on = (cal) => ({ ...Q, activities: Q.activities.map(a => ({ ...a, cal })) });
  const f7 = E.solveCPM(on('off-7d')).makespan, f14 = E.solveCPM(on('off-14-14')).makespan;
  ok(f7 < base, 'on the 7-day week the road finishes earlier: ' + base + ' -> ' + f7 + ' days');
  ok(f14 > f7, 'on the 14 / 14 rotation it finishes later than on the 7-day week: ' + f14 + ' > ' + f7);
  const back = uninstallProject(Q, 'solvarium.offshore-calendars');
  ok(back && JSON.stringify(back.project) === frozen && !back.kept.length, 'uninstall gives the road project back byte for byte');
  const used = uninstallProject(on('off-7d'), 'solvarium.offshore-calendars');
  ok(used.project.calendars['off-7d'] && !used.project.calendars['off-14-14'] && used.kept.some(k => /off-7d/.test(k)), 'a calendar still in use stays, with the reason');
}

// ---------- DCMA strict: attached to the road project, the health results change ----------
{
  const P = road(), cpm = E.solveCPM(P), st = memStore(), clean = st.dump();
  const ctx = { an: {}, isDemo: false, project: P, store: { openId: 'ROAD' }, meta: {} };
  const before = activeScheme(ctx, st), h0 = runHealth(P, cpm, before);
  installLocal(st, rec['solvarium.dcma-strict'], ctxL);
  const strict = activeScheme(ctx, st), h1 = runHealth(P, cpm, strict);
  ok(/DCMA strict/.test(strict.name), 'the Validation tab now runs the strict set on the road project: ' + strict.name);
  const du = (h) => h.find(c => c.code === 'DU1');
  ok(du(h1).ids.length > du(h0).ids.length, 'high duration (above 5 wd) flags the 8-day activity left on the road: ' + du(h0).ids.length + ' -> ' + du(h1).ids.length);
  ok(h1.map(c => c.status).join() !== h0.map(c => c.status).join() || du(h1).text !== du(h0).text, 'the health results say something else');
  uninstallLocal(st, 'solvarium.dcma-strict');
  ok(st.dump() === clean && activeScheme(ctx, st).name === before.name, 'uninstall restores the store and the default set');
}

// ---------- look-ahead: the layout is listed, the slip command proposes a later finish ----------
{
  const P = road(), st = memStore(), clean = st.dump(), r = rec['solvarium.lookahead'];
  installLocal(st, r, ctxL);
  const lay = listLayouts(st, { user: 'u1', project: 'ROAD' }).find(l => l.name === 'Three-week look-ahead');
  ok(lay && lay.settings.zoom === 'fromDD' && lay.settings.colorPreset === 'criticality', 'the Gantt layout list of the road project offers the look-ahead layout');
  const cpm0 = E.solveCPM(P);
  const d = commandDescriptors(r), crit = [...P.activities].reverse().find(a => a.dur > 0 && a.status !== 'Complete' && cpm0.TF[a.id] === 0 && dryRun({ E, project: P, startDate: START, record: r, command: 'slip-week', args: { activity: a.id } }).finish?.after > cpm0.makespanWd) || P.activities[0];
  ok(placedAt(d, 'gantt.rowMenu', { activity: crit }).length === 1 && placedAt(d, 'ribbon.group', { gid: 'schedule' }).length === 1, 'the slip command is on the row menu and the Schedule ribbon group');
  const pr = dryRun({ E, project: P, startDate: START, record: r, command: 'slip-week', args: { activity: crit.id } });
  ok(pr.ok && pr.changes.length === 1 && pr.changes[0].id === crit.id, 'the dry run proposes the slip of ' + crit.id + ': ' + JSON.stringify(pr.changes));
  ok(pr.finish.after === pr.finish.before + 5, 'a critical activity one week late moves the finish 5 days: ' + JSON.stringify(pr.finish));
  uninstallLocal(st, 'solvarium.lookahead');
  ok(st.dump() === clean, 'uninstall removes the layout and leaves the store as it was');
}

console.log(fail ? 'FAIL ' + fail + ' of ' + (pass + fail) : 'ok ' + pass + ' pass, 0 fail');
process.exit(fail ? 1 : 0);
