// Probe-pack MODE group (scheduling modes): Spider's backward CPM (DIRFORW N from the project DirTime), WITHOUTFLOAT, DETAIL, and the project row of the export.
//
// Part 1 is hand-built (a few activities, numbers taken from Spider's own exports of probes MODE02_cpm_bwd and RSC33_rsc_backward/cpm_bwd; no owner data):
//   Spider backward CPM = a backward pass from the target finish (DirTime) gives the late dates; the project then starts at the earliest late start and the
//   forward pass runs from there (AsapStart = Start = that forward pass, NOT each activity at its late dates), float = late - early, f_CritType is blank,
//   and DRAG = how far the project start moves later when the activity is removed, counted from the data date (ASSUMED reading, the two probes agree
//   with it and with "forward drag + the slack"; the export has 64 / 64 h and 56 / 48 / 56 h).
// Part 2 (SKIPs without the pack, PROBE_PACK): the DirTime tag of the .sprj (0x54, 151 / 151 projects agree with proj.txt) and the harness verdicts of the group.
//
// Usage: npm run test:probe-mode
import { existsSync, readFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { networkFromSpider } from '../src/analysis/parity/network.js';
import { solveTimeCpm } from '../src/analysis/parity/timeCpm.js';
import { spiderExportFields } from '../src/analysis/parity/spiderFloats.js';
import { computeSpiderDrag } from '../src/analysis/parity/spiderDrag.js';
import { sprjToSpiderJSON } from '../src/io/sprj.js';
import { build, act, link, sd, iso } from './spider-synth.mjs';

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); c ? passes++ : fails++; };
const eq = (a, b, m) => ok(a === b, `${m}${a === b ? '' : `  [got ${a}, want ${b}]`}`);
const t = (name, fn) => { console.log(name); try { fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.message) || e).split('\n')[0]); } };

// data date Mon 2026-01-19 08:00 (as the probes), DirTime Fri 2026-01-30 17:00
const run = (acts, links, opts) => {
  const net = networkFromSpider(build({ start: sd(2026, 1, 19, 8), acts, links }), { unit: 1000 });
  Object.assign(net.options, opts);
  const res = solveTimeCpm(net), drag = computeSpiderDrag(net), ix = Object.fromEntries(net.tasks.map((x, i) => [x.code, i]));
  const get = (c) => { const i = ix[c], f = spiderExportFields(res.floats[i]); return { ES: iso(res.ES[i]), EF: iso(res.EF[i]), LS: iso(res.LS[i]), LF: iso(res.LF[i]), plES: res.placed ? iso(res.placed.ES[i]) : null, tf: f.Reserv, free: f.f_FreeReservH, type: f.f_CritType, crit: f.f_Critical, neg: f.f_ReservNegStartH, dragH: drag.hours[i] }; };
  return { net, res, get };
};
const BACK = { direction: 'backward', targetFinish: Date.UTC(2026, 0, 30, 17) };

t('MODE02_cpm_bwd: A (16 h) -> B (16 h) backward from DirTime Fri 30/01 17:00', () => {
  const { get } = run([act('A', 16), act('B', 16)], [link('A', 'B')], BACK);
  const A = get('A'), B = get('B');
  eq(A.ES + ' > ' + A.EF, '2026-01-27 08:00 > 2026-01-28 17:00', 'A AsapStart / AsapFin = the chain ending at DirTime'); eq(A.LS, A.ES, 'A late start = early start');
  eq(B.ES + ' > ' + B.EF, '2026-01-29 08:00 > 2026-01-30 17:00', 'B AsapStart / AsapFin'); eq(B.plES, B.ES, 'B Start = AsapStart');
  eq(A.tf + ' ' + B.tf, '0 0', 'float 0 (the export has Reserv blank)'); eq(A.crit + B.crit, '11', 'both critical');
  eq(A.type + '|' + B.type, '|', 'f_CritType blank in a backward run (forward: P)');
  eq(A.dragH + ' ' + B.dragH, '64 64', 'f_DRAGH 64 / 64 (data date 19/01 to the start 29/01 after the removal)');
});
t('RSC33_rsc_backward cpm_bwd: A (24 h), B (16 h) -> D (8 h): the parallel activity starts with the project, not at its late start', () => {
  const { get } = run([act('A', 24), act('B', 16), act('D', 8)], [link('A', 'D'), link('B', 'D')], BACK);
  const A = get('A'), B = get('B'), D = get('D');
  eq(A.ES + ' > ' + A.EF, '2026-01-27 08:00 > 2026-01-29 17:00', 'A'); eq(D.ES + ' > ' + D.EF, '2026-01-30 08:00 > 2026-01-30 17:00', 'D');
  eq(B.ES + ' > ' + B.EF, '2026-01-27 08:00 > 2026-01-28 17:00', 'B AsapStart 27/01 (the project start), not its late start'); eq(B.plES, B.ES, 'B Start = AsapStart');
  eq(B.LS, '2026-01-28 08:00', 'B AlapStart 28/01'); eq(B.neg, 0, 'B f_ReservNegStartH blank (forward: = Reserv)'); eq(B.tf + ' ' + B.free, '8 8', 'B Reserv 8 h, free float 8 h'); eq(A.tf + ' ' + D.tf, '0 0', 'A and D float 0');
  eq([A, B, D].map(x => x.crit || 0).join(''), '101', 'A and D critical, B not'); eq(A.type + '|' + D.type, '|', 'f_CritType blank');
  eq(A.dragH + ' ' + B.dragH + ' ' + D.dragH, '56 48 56', 'f_DRAGH 56 / 48 / 56');
});
t('CPM24_target: forward direction ignores DirTime (late = early, type P, DRAG = duration); backward without a DirTime ends at the forward finish', () => {
  const { get } = run([act('A', 16), act('B', 16)], [link('A', 'B')], { targetFinish: BACK.targetFinish });
  const A = get('A'); eq(A.ES + ' > ' + A.LS, '2026-01-19 08:00 > 2026-01-19 08:00', 'forward with a target: AlapStart = AsapStart'); eq(A.type, 'P', 'critical type P'); eq(A.dragH, 16, 'DRAG 16 h'); eq(get('B').plES, null, 'no placed dates going forward');
  const b = run([act('A', 16), act('B', 16)], [link('A', 'B')], { direction: 'backward' }).get('A');
  eq(b.ES, '2026-01-19 08:00', 'backward without a target: the forward finish is the target, the chain stays at the data date');
});

t('backward DRAG never goes negative: a target before the data date (infeasible) gives 0, not -16 h', () => {
  const { get } = run([act('A', 16), act('B', 16)], [link('A', 'B')], { direction: 'backward', targetFinish: Date.UTC(2026, 0, 16, 17) });
  eq(get('A').dragH + ' ' + get('B').dragH, '0 0', 'f_DRAGH clamped at 0');
});
t('MODE09_cpm_withoutfloat: WITHOUTFLOAT keeps Reserv / NumDays / critical / DRAG, blanks the Super, Flex, Free, signed and CritType families', () => {
  const f = (opts) => { const { res, net } = run([act('A', 8), act('B', 16), act('C', 40)], [link('A', 'B'), link('A', 'C')], opts); return spiderExportFields(res.floats[net.tasks.findIndex(x => x.code === 'B')]); };
  const on = f({}), off = f({ withoutFloat: true });
  eq(off.Reserv + ' ' + off.ReservFinH + ' ' + off.f_Critical, on.Reserv + ' ' + on.ReservFinH + ' ' + on.f_Critical, 'Reserv 24, finish float and critical unchanged'); eq(off.Reserv, 24, 'B total float 24 h (as the MODE09 export)');
  eq(['f_FreeReservH', 'ReservSuperH', 'f_ReservSuperNegH', 'f_FlexStartH', 'f_ReservNegStartH', 'f_ReservNegFinH', 'f_CritType'].map(k => off[k]).join('|'), '||||||', 'all blank (null)');
  ok(on.f_FreeReservH != null && on.ReservSuperH != null, 'without the option the families are computed');
});

console.log('pack gate (PROBE_PACK)');
{
  const PACK = (process.env.PROBE_PACK || 'E:/devReference/Spider Import/Grok files/Spider-Probes-Pack/Spider-Probes-Pack').replace(/\\/g, '/').replace(/\/?$/, '/');
  if (!existsSync(PACK + 'MANIFEST.csv')) console.log('  - SKIP: no probe pack (set PROBE_PACK)');
  else {
    t('.sprj project DirTime (tag 0x54, unix seconds like CurTime)', () => {
      const dir = (f) => sprjToSpiderJSON(new Uint8Array(readFileSync(PACK + 'sprj/academy23/' + f)), { name: f }).project.DirTime;
      eq(dir('MODE02_cpm_bwd.001.sprj'), 1769792400, 'MODE02 DirTime = Fri 2026-01-30 17:00'); eq(dir('CPM24_target.001.sprj'), 1769792400, 'CPM24 DirTime'); eq(dir('MODE01_cpm_fwd.001.sprj'), undefined, 'MODE01 has none');
    });
    t('harness verdicts: every MODE probe with an export, CPM24 and RSC33 cpm_bwd are exact', () => {
      const out = join(mkdtempSync(join(tmpdir(), 'probe-mode-')), 'r.json');
      execFileSync(process.execPath, ['scripts/probe-parity.mjs', '--group', 'MODE,CPM24,RSC33', '--json', out], { stdio: 'pipe', env: { ...process.env, PROBE_PACK: PACK } });
      const by = Object.fromEntries(JSON.parse(readFileSync(out, 'utf8')).probes.map(p => [p.id, p.status]));
      for (const id of ['CPM24_target/cpm', 'MODE01_cpm_fwd/cpm', 'MODE02_cpm_bwd/cpm', 'MODE03_rsc_std/rsc', 'MODE04_rsc_adv/rsc', 'MODE08_withoutfloat/rsc', 'MODE09_cpm_withoutfloat/cpm', 'MODE09_cpm_withoutfloat/cpm_float',
        'MODE10_detail/rsc_detail', 'MODE10_detail/rsc_nodetail', 'MODE10_detail/cpm_detail', 'MODE11_ignfactlink/rsc_ign', 'MODE11_ignfactlink/rsc_noign', 'RSC33_rsc_backward/cpm_bwd', 'MODE05_rsc_opt/rsc', 'MODE06_rsc_optplus/rsc']) eq(by[id], 'exact', id); // MODE05 / 06: the engine's own optimise variant (fix-bridge)
      eq(by['MODE07_prevver/rsc'], 'skipped', 'MODE07_prevver/rsc (previous version: the earlier version is not in the export)');
    });
    t('harness verdicts: the Optimization Plus delay reasons of COMBO01 / COMBO02 and 1km_road.002 rsc_adv_alapstart are exact', () => {
      const out = join(mkdtempSync(join(tmpdir(), 'probe-combo-')), 'r.json');
      execFileSync(process.execPath, ['scripts/probe-parity.mjs', '--group', 'COMBO01,COMBO02,CPMV2', '--json', out], { stdio: 'pipe', env: { ...process.env, PROBE_PACK: PACK } });
      const by = Object.fromEntries(JSON.parse(readFileSync(out, 'utf8')).probes.map(p => [p.id, p.status]));
      for (const id of ['COMBO01_res_mat/v26_rsc_resmat_optplus', 'COMBO02_res_mat_cost/v26_rsc_resmat_optplus', 'cpm_v2_check:1km_road.002/rsc_adv_alapstart']) eq(by[id], 'exact', id);
    });
  }
}

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
