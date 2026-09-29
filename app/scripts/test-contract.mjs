// test:contract — the contract / EoT register (F18): store round trips, current-date arithmetic,
// time-bar status, and the read-only guarantee (schedule runs and other screens never change the register).
import { readFileSync, readdirSync, statSync } from 'fs';
import { dirname, join, relative } from 'path';
import { fileURLToPath } from 'url';
import * as E from '../src/engine/engine.js';
import * as EOT from '../src/analysis/forensics/eot.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const mem = new Map();
globalThis.localStorage = { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };

const register = () => ({ noticeLimitDays: 20, milestones: [
  { id: 'M060', name: 'Handover', act: 'E', contract: '2024-11-29', ld: 'sectional LD', claims: [
    { ev: 'EV-01', claimed: 3, awarded: 3, notice: 'N-002', noticeDays: 5 },
    { ev: 'EV-02', claimed: 4, awarded: 2, notice: 'N-004', noticeDays: 25 },
    { ev: 'EV-03', claimed: 2, awarded: null, notice: 'N-007' }] },
  { id: 'M040', name: 'Structure', act: 'A', contract: '2024-10-25', claims: [] }] });

console.log('store round trips');
{
  ok(EOT.loadRegister('p1') === null, 'a project with no register loads null (the screen shows the empty state)');
  ok(EOT.blankRegister().milestones.length === 0, 'blank register has no milestones');
  const reg = register();
  ok(EOT.saveRegister('p1', reg) === true, 'save returns true');
  ok(JSON.stringify(EOT.loadRegister('p1')) === JSON.stringify(reg), 'reload returns the same milestones, awards and notices');
  EOT.saveRegister('p2', { milestones: [{ id: 'X', name: 'Other', contract: '2025-01-01', claims: [] }] });
  ok(EOT.loadRegister('p1').milestones.length === 2 && EOT.loadRegister('p2').milestones[0].id === 'X', 'switching dataset keeps each project register separate');
  const edited = EOT.loadRegister('p1'); edited.milestones[0].claims.push({ ev: 'EV-09', claimed: 10, awarded: 10 });
  ok(EOT.loadRegister('p1').milestones[0].claims.length === 3, 'editing a loaded copy does not change the stored register until saved');
  const saved = globalThis.localStorage;
  globalThis.localStorage = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('full'); } };
  ok(EOT.loadRegister('p1') === null && EOT.saveRegister('p1', reg) === false, 'blocked storage: load null, save false (the screen shows a toast), no throw');
  globalThis.localStorage = saved;
}

console.log('current-date arithmetic');
{
  ok(EOT.addWd('2024-11-29', 0) === '2024-11-29', 'no award: current date = original contract date');
  ok(EOT.addWd('2024-11-29', 1) === '2024-12-02', 'Fri + 1 wd = Mon (weekend skipped)');
  ok(EOT.addWd('2024-11-29', 10) === '2024-12-13', 'award of 10 wd moves 29/11 to 13/12');
  ok(EOT.addWd('2024-12-13', -10) === '2024-11-29' && EOT.wdBetweenIso('2024-11-29', '2024-12-13') === 10 && EOT.wdBetweenIso('2024-12-13', '2024-11-29') === -10, 'subtracting and counting back give the same 10 wd');
  const reg = EOT.withNoticeDefault(register());
  const ld = EOT.ldDate(reg.milestones[0]);
  ok(ld.awarded === 3 && ld.iso === '2024-12-04', 'current date counts only in-time awarded claims: 29/11 + 3 wd = 04/12');
  ok(ld.pending.length === 1 && ld.pending[0].ev === 'EV-03' && ld.excluded.length === 1 && ld.excluded[0].ev === 'EV-02', 'pending and time-barred claims are listed, not counted');
  const more = register(); more.milestones[0].claims.push({ ev: 'EV-10', claimed: 10, awarded: 10, noticeDays: 2 });
  ok(EOT.contractSelector(more, 'E').ldDate === EOT.addWd('2024-12-04', 10), 'adding a 10 wd award moves the date other screens read by 10 wd');
  ok(EOT.ldDate({ id: 'M', claims: [{ awarded: 4 }] }).iso === null, 'no contract date: current date is null, never guessed');
}

console.log('time-bar status');
{
  ok(EOT.claimStatus({ noticeDays: 5, limitDays: 20 }) === 'in time', 'notice within the limit: in time');
  ok(EOT.claimStatus({ noticeDays: 20, limitDays: 20 }) === 'in time', 'notice on the last day: in time');
  ok(EOT.claimStatus({ noticeDays: 21, limitDays: 20 }) === 'time-barred', 'notice one day late: time-barred');
  ok(EOT.claimStatus({ status: 'time-barred' }) === 'time-barred' && EOT.claimStatus({ status: 'non-compliant', noticeDays: 1, limitDays: 20 }) === 'non-compliant', 'a status set by hand wins');
  ok(EOT.claimStatus({ noticeDays: 99 }) === 'in time', 'no limit known: in time');
  const rows = EOT.eotRows(register());
  ok(rows.find(r => r[3] === 'EV-02')[7] === 'time-barred' && rows.find(r => r[3] === 'EV-01')[7] === 'in time', 'register-wide notice period (20 wd) sets the time-bar column of the export');
  ok(rows.find(r => r[3] === 'EV-03')[5] === 'pending', 'unawarded claim exports as pending');
}

console.log('read-only guarantee');
{
  EOT.saveRegister('ro', register());
  const stored = mem.get('schedmate.forensics.eot.v1:ro');
  const reg = EOT.loadRegister('ro'), before = JSON.stringify(reg);
  const cal = E.makeCalendar('D5', 'D5', [1, 1, 1, 1, 1, 0, 0], 0, 200);
  const p = { key: 'ro', name: 'ro', horizon: 200, defaultCal: 'D5', calendars: { D5: cal }, dataDate: 0, resources: [{ id: 'R', cap: 1 }],
    activities: [['S', 0, []], ['A', 5, ['S']], ['B', 4, ['S']], ['E', 0, ['A', 'B']]].map(([id, dur, preds]) => ({ id, name: id, dur, cal: 'D5', preds: preds.map(x => ({ id: x, type: 'FS', lag: 0 })), req: dur ? { R: 1 } : {} })) };
  const cpm = E.solveCPM(p);
  E.airl(p, E.makeOrder(p, 'LFT'));
  E.auditSchedule(p, cpm);
  E.computeDragTable(p);
  EOT.contractSelector(reg, 'E'); EOT.contractDates(reg); EOT.eotRows(reg); EOT.withNoticeDefault(reg); reg.milestones.forEach(EOT.ldDate);
  EOT.noticeDeadlines(reg, [], '2024-12-01');
  ok(JSON.stringify(reg) === before && mem.get('schedmate.forensics.eot.v1:ro') === stored, 'solve, level, DCMA audit, drag and every register reader leave the register unchanged');
  // Only the register screen may write it: scan the source for other writers.
  const src = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');
  const files = [];
  const walk = (d) => { for (const f of readdirSync(d)) { const q = join(d, f); if (statSync(q).isDirectory()) walk(q); else if (/\.(jsx?|mjs)$/.test(f)) files.push(q); } };
  walk(src);
  const writers = files.filter(f => /saveRegister\(|schedmate\.forensics\.eot/.test(readFileSync(f, 'utf8'))).map(f => relative(src, f).replace(/\\/g, '/')).sort();
  ok(writers.join() === 'analysis/forensics/eot.js,views/analysis/forensics/EotRegister.jsx', 'only the EoT register screen writes the register (writers: ' + writers.join(', ') + ')');
  const engine = readFileSync(join(src, 'engine', 'engine.js'), 'utf8');
  ok(!/forensics|register/i.test(engine.replace(/\/\/.*$/gm, '')), 'the scheduling engine does not reference the register');
}

console.log(fails ? '\n' + fails + ' failed' : '\nall passed');
process.exit(fails ? 1 : 0);
