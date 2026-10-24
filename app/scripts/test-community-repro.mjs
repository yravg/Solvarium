// COM-003: the repro pack (app/src/community/repro.js). The construction demo packs with no original name, the sandbox CPM equals the
// source CPM, the hashes are stable, a changed pack is refused, and each scope and option keeps or drops what it says.
// Usage: node scripts/test-community-repro.mjs
import { buildConstruction, buildJ30, solveCPM, makeCalendar } from '../src/engine/engine.js';
import { buildReproPack, openInSandbox, leaks, packHash, hashOf, validatePack, FORMAT } from '../src/community/repro.js';

let fails = 0, n = 0;
const ok = (c, m) => { n++; console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };

const P = buildConstruction(), src = solveCPM(P);
const names = [P.name, ...P.activities.map(a => a.name), ...P.resources.map(r => r.name), ...new Set(P.activities.map(a => a.wbs)), 'clearing', 'excavation', 'Laborers'];
const pack = buildReproPack(P, { stamp: 'Riverside Depot — new build · day grid', profile: 'day' });
const text = JSON.stringify(pack);

console.log('anonymised pack of the construction demo');
ok(pack.format === FORMAT && pack.v === 1, 'format and version');
ok(leaks(pack, P).length === 0, 'leak check finds no original name or code');
ok(names.every(s => !text.toLowerCase().includes(s.toLowerCase())), 'no activity, resource, WBS, code or project name in the JSON (' + names.length + ' checked)');
ok(pack.stamp === 'Repro pack · day grid', 'the calc stamp keeps the profile, the project name is replaced: ' + pack.stamp);
ok(pack.counts.activities === 30 && pack.counts.resources === 6 && pack.counts.calendars === 2 && pack.counts.cutLinks === 0, 'counts: 30 activities, 6 resources, 2 calendars, no cut link');
ok(pack.project.activities.every((a, i) => a.id === 'A' + (i + 1) && a.name === a.id), 'activities are A1..An, named by their id');
ok(pack.project.resources.every((r, i) => r.id === 'R' + (i + 1) && r.name === 'Resource ' + (i + 1) && r.rate === undefined), 'resources are R1..Rn, no rate (costs off)');
ok(pack.project.activities.every(a => !a.wbs || /^W\d+$/.test(a.wbs)) && pack.project.activities.some(a => a.codes) && pack.project.activities.every(a => !a.codes || a.codes.every(c => /^C\d+$/.test(c))), 'WBS and codes have neutral labels');
ok(pack.project.startDate === '2000-01-03' && pack.dataDate === '2000-01-03', 'dates moved to the fixed epoch');
ok(!('note' in pack.project) && !('dayCost' in pack.project) && pack.project.activities.every(a => a.crash === null), 'notes and costs dropped by default');

console.log('open in sandbox');
const sb = openInSandbox(pack);
ok(sb.same && sb.resultHash === pack.resultHash, 'the sandbox gives the poster\'s result hash');
ok(sb.project.sandbox === true && sb.project.key === 'repro-sandbox', 'the sandbox project is marked and never the source key');
ok(sb.cpm.makespan === src.makespan && pack.finish === src.makespan, 'finish equals the source: ' + src.makespan);
const same = P.activities.every((a, i) => { const b = 'A' + (i + 1); return ['ES', 'EF', 'LS', 'LF', 'TF'].every(k => sb.cpm[k][b] === src[k][a.id]); });
ok(same && pack.sameAsSource, 'sandbox ES / EF / LS / LF / TF equal the source CPM on every activity');

console.log('hashes');
const again = buildReproPack(P, { stamp: 'Riverside Depot — new build · day grid', profile: 'day' });
ok(again.packHash === pack.packHash && again.resultHash === pack.resultHash, 'two builds give the same pack and result hash: ' + pack.packHash);
ok(packHash(pack) === pack.packHash, 'packHash re-computes');
ok(hashOf({ a: 1, b: [1, 2] }) === hashOf({ b: [1, 2], a: 1 }) && hashOf({ a: 1 }) !== hashOf({ a: 2 }), 'canonical: key order does not matter, a value does');
ok(/^[0-9a-f]{16}$/.test(pack.resultHash), 'result hash is 16 hex characters');
const tampered = JSON.parse(text); tampered.project.activities[3].dur += 1;
let threw = ''; try { openInSandbox(tampered); } catch (e) { threw = e.message; }
ok(/hash does not match/.test(threw), 'a pack changed after it was built is refused');
threw = ''; try { openInSandbox({ format: 'x' }); } catch (e) { threw = e.message; }
ok(/not a Solvarium repro pack/.test(threw), 'a file that is not a pack is refused');
const resealed = { ...tampered, packHash: packHash(tampered) }, rs = openInSandbox(resealed);
ok(!rs.same, 'a resealed pack with another duration no longer gives the poster\'s result hash');

const reseal = (f) => { const x = JSON.parse(text); f(x.project); x.packHash = packHash(x); return x; };
const refuses = (x, re, m) => { let e = ''; const t0 = Date.now(); try { openInSandbox(x); } catch (err) { e = err.message; } ok(re.test(e) && Date.now() - t0 < 500, m + ' (' + e + ')'); };
refuses(reseal(p => { p.horizon = 3e8; }), /horizon/, 'a resealed pack with a huge project horizon is refused at once');
refuses(reseal(p => { Object.values(p.calendars)[0].horizon = 3e8; }), /calendar horizon/, 'a resealed pack with a huge calendar horizon is refused at once');
refuses(reseal(p => { Object.values(p.calendars)[0].week = 'xxxxxxx'; }), /7 booleans/, 'a week that is not 7 booleans is refused');
refuses(reseal(p => { p.activities[2].preds.push({ id: 'NOPE', type: 'FS', lag: 0 }); }), /missing activity/, 'a link to a missing activity is refused');
refuses(reseal(p => { p.activities[2].dur = 1e12; }), /duration/, 'an absurd duration is refused');
ok(validatePack(pack) === pack, 'validatePack passes a built pack');

console.log('scopes');
const drv = buildReproPack(P, { scope: 'driving', target: 'A30' });
const tf30 = src.TF.A30, crit = P.activities.filter(a => src.TF[a.id] === tf30).length;
ok(drv.counts.activities > 1 && drv.counts.activities <= crit, 'driving path into A30: ' + drv.counts.activities + ' activities, all with the target\'s float (' + crit + ' have it)');
ok(openInSandbox(drv).same, 'driving-path pack opens with its own hash');
const drvDefault = buildReproPack(P, { scope: 'driving' });
ok(drvDefault.counts.activities === drv.counts.activities, 'default target is the activity that finishes last');
const sel = buildReproPack(P, { scope: 'selection', ids: ['A4', 'A6', 'A11'] });
ok(sel.counts.activities === 3 && sel.counts.links === 2 && sel.counts.cutLinks === 1, 'selection keeps its 3 activities, 2 inner links, 1 cut link');
ok(sel.project.activities[0].preds.length === 0, 'the link to an activity left out is dropped');
let empty = ''; try { buildReproPack(P, { scope: 'selection', ids: [] }); } catch (e) { empty = e.message; }
ok(/no activity/.test(empty), 'an empty selection is refused');

console.log('options');
const plain = buildReproPack(P, { anonymise: false });
ok(plain.project.activities[1].name === 'Mobilise & site setup' && leaks(plain, P).length > 10, 'anonymise off keeps names, and the leak check lists them (' + leaks(plain, P).length + ')');
const noRes = buildReproPack(P, { resources: false });
ok(noRes.project.resources.length === 0 && noRes.project.activities.every(a => Object.keys(a.req).length === 0), 'resources off drops resources and demands');
const costs = buildReproPack(P, { costs: true });
ok(costs.project.dayCost === 8500 && costs.project.resources[0].rate === 220 && costs.project.activities[3].crash && costs.project.activities[3].crash.costPerDay === 1800, 'costs on keeps day cost, rates and crash costs');
const noted = { ...P, note: 'Riverside site note', activities: P.activities.map((a, i) => (i === 2 ? { ...a, note: 'call the Riverside foreman' } : a)) };
ok(!JSON.stringify(buildReproPack(noted)).includes('foreman'), 'notes off drops activity notes');
const withNotes = buildReproPack(noted, { notes: true });
ok(JSON.stringify(withNotes).includes('foreman') && leaks(withNotes, noted).length > 0, 'notes on keeps them, and the leak check warns');

console.log('calendars with holidays');
const H = P.horizon, hol = { ...P, calendars: { ...P.calendars, wd5: makeCalendar('wd5', 'Site 5-day', [1, 1, 1, 1, 1, 0, 0], 0, H, { nonWorkDays: [14, 15, 30] }) } };
const hs = solveCPM(hol), hp = buildReproPack(hol), hsb = openInSandbox(hp);
ok(hp.project.calendars.K1.exceptions.join() === '14,15,30' && hsb.cpm.makespan === hs.makespan && hp.sameAsSource, 'holidays travel and the sandbox equals the source (' + hs.makespan + ')');
const hn = buildReproPack(hol, { calendars: false });
ok(hn.project.calendars.K1.exceptions.length === 0 && !hn.sameAsSource, 'calendars off drops the holidays and says the numbers moved');

console.log('another project (j30)');
const J = buildJ30(), jp = buildReproPack(J), js = solveCPM(J), jsb = openInSandbox(jp);
ok(jsb.same && jsb.cpm.makespan === js.makespan && js.makespan === 38 && jp.sameAsSource, 'j30 pack reproduces CPM 38');

console.log(fails ? `\n${fails} of ${n} failed` : `\nall ${n} passed`);
process.exit(fails ? 1 : 0);
