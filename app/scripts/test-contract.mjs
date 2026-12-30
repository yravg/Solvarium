// test:contract — the contract / EoT register (F18): store round trips, current-date arithmetic,
// time-bar status, and the read-only guarantee (schedule runs and other screens never change the register).
import { readFileSync, readdirSync, statSync } from 'fs';
import { dirname, join, relative } from 'path';
import { fileURLToPath } from 'url';
import * as E from '../src/engine/engine.js';
import * as EOT from '../src/analysis/forensics/eot.ts';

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

console.log('contract calendar');
{
  const wk5 = [true, true, true, true, true, false, false];
  const proj = { defaultCal: 'c', calendars: { c: E.makeCalendar('c', 'Site', wk5, 0, 60, { nonWorkDays: [7, 8], workDays: [12] }) } }; // start Mon 2024-11-25: 02/12 and 03/12 off, Sat 07/12 works
  const cal = EOT.contractCalendar(proj, '2024-11-25');
  ok(cal.source === 'project' && cal.off.join() === '2024-12-02,2024-12-03' && cal.on.join() === '2024-12-07', 'project calendar exceptions become dated holidays and working days');
  ok(EOT.addWd('2024-11-29', 1) === '2024-12-02' && EOT.addWd('2024-11-29', 1, cal) === '2024-12-04', 'Fri 29/11 + 1 wd skips the two holidays (Mon-Fri default lands on 02/12)');
  ok(EOT.addWd('2024-12-04', 3, cal) === '2024-12-07', 'a working Saturday counts as a contract working day')
  ok(EOT.addWd('2024-12-06', 1, cal) === '2024-12-07' && EOT.addWd('2024-12-07', 1, cal) === '2024-12-09', 'Fri + 1 = working Sat, Sat + 1 = Mon');
  ok(EOT.wdBetweenIso('2024-11-29', '2024-12-04', cal) === 1 && EOT.wdBetweenIso('2024-12-04', '2024-11-29', cal) === -1 && EOT.addWd(EOT.addWd('2024-11-29', 8, cal), -8, cal) === '2024-11-29', 'counting and adding agree on the same calendar');
  const reg = { milestones: [{ id: 'M', contract: '2024-11-29', claims: [{ ev: 'E', claimed: 2, awarded: 2 }] }] };
  const loaded = EOT.withCalendar(reg, proj, '2024-11-25');
  ok(EOT.ldDate(reg.milestones[0]).iso === '2024-12-03' && EOT.ldDate(reg.milestones[0], EOT.calOf(loaded)).iso === '2024-12-05', 'LD date of 2 wd awarded: 03/12 on Mon-Fri, 05/12 on the site calendar');
  ok(EOT.contractSelector({ ...loaded, governing: 'M' }, null).ldDate === '2024-12-05' && EOT.registerTotals(loaded).awarded === 2, 'other screens read the same LD date through the register calendar');
  ok(EOT.withCalendar({ ...reg, calendar: { week: wk5, off: [], on: [] } }, proj, '2024-11-25').calendar.off.length === 0, 'a register that carries its own calendar keeps it');
  EOT.saveRegister('pcal', loaded);
  ok(EOT.loadRegister('pcal').calendar === undefined && EOT.loadRegister('pcal', proj, '2024-11-25').calendar.off.length === 2, 'the project calendar is derived on load, never frozen into the saved register');
  ok(EOT.addWd('2024-11-29', 1, { week: [false, false, false, false, false, false, false] }) === '2024-12-02', 'an empty week falls back to Mon-Fri instead of looping');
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
  const tot = EOT.registerTotals({ milestones: [{ id: 'A', contract: '2024-12-04', claims: [{ ev: 'E1', claimed: 12, awarded: 10 }, { ev: 'E2', claimed: 5, awarded: null }] }, { id: 'B', contract: '2025-01-10', claims: [{ ev: 'E3', claimed: 7, awarded: 7, status: 'time-barred' }] }] });
  ok(tot.milestones === 2 && tot.claims === 3 && tot.claimed === 24 && tot.awarded === 10 && tot.pending === 1 && tot.excluded === 1, 'totals header: 2 milestones, 24 wd claimed, 10 wd awarded (time-barred award not counted), 1 pending, 1 excluded');
  const codes = (r) => EOT.validateRegister(r).map(v => v.m + (v.c == null ? '' : '.' + v.c) + ':' + v.field + ':' + v.code).join(' ');
  ok(codes({ milestones: [{ id: 'M1', name: 'Handover', contract: '2024-12-04', claims: [{ ev: 'E1', claimed: 5, awarded: 5 }] }] }) === '', 'a complete register has no messages');
  ok(codes({ milestones: [{ id: '', name: '', contract: '', claims: [] }] }) === '0:id:id_required 0:name:name_required 0:contract:contract_required', 'blank milestone: id, name and contract date required');
  ok(codes({ milestones: [{ id: 'M1', name: 'a', contract: '2024-01-01' }, { id: 'M1', name: 'b', contract: '2024-13-40' }] }) === '1:id:id_duplicate 1:contract:contract_invalid', 'duplicate id and impossible date');
  ok(codes({ milestones: [{ id: 'M1', name: 'a', contract: '2024-01-01', claims: [{ ev: 'E1', claimed: 3, awarded: 4 }, { ev: 'E1', claimed: -2, noticeDays: -1 }] }] }) === '0.0:awarded:awarded_over_claimed 0.1:ev:ev_duplicate 0.1:claimed:negative 0.1:noticeDays:negative', 'claims: award over claim, duplicate event, negative days');
  ok(EOT.registerTotals(null).milestones === 0 && EOT.registerTotals({ milestones: [] }).awarded === 0, 'empty register totals are zero');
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
  ok(rows[0].at(-1) === 'Method' && rows.slice(1).every(r => r.at(-1) === EOT.MIP_EOT) && EOT.MIP_EOT === 'MIP 3.7', 'every EoT register output row carries its method tag (MIP 3.7, the windowed EoT pack)');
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
  // Only the register screen and the Contract tab Notices section (CT-07, PRD S8) may write it: scan the source for other writers.
  const src = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');
  const files = [];
  const walk = (d) => { for (const f of readdirSync(d)) { const q = join(d, f); if (statSync(q).isDirectory()) walk(q); else if (/\.([jt]sx?|mjs)$/.test(f)) files.push(q); } };
  walk(src);
  const writers = files.filter(f => /schedmate\.forensics\.eot|(?:saveRegister(?:Result)?[^}]*\}\s*from\s*['\"][^'\"]*\/forensics\/eot\.ts)/.test(readFileSync(f, 'utf8'))).map(f => relative(src, f).replace(/\\/g, '/')).sort();
  ok(writers.join() === 'analysis/forensics/eot.ts,views/analysis/forensics/EotRegister.tsx,workspace/windows/contract/Notices.tsx', 'only the EoT register screen and the Contract tab Notices (CT-07 EoT add) write the register (writers: ' + writers.join(', ') + ')');
  const engine = readFileSync(join(src, 'engine', 'engine.js'), 'utf8');
  ok(!/forensics|register/i.test(engine.replace(/\/\/.*$/gm, '')), 'the scheduling engine does not reference the register');
}

console.log('T-36-05/06 register per project version in the Projects store');
{
  const { createStore } = await import('../src/projects/store.ts');
  const S = createStore({ E, fetchText: async () => '' }); // same (shimmed) localStorage as eot.js
  const cal = E.makeCalendar('D5', 'D5', [1, 1, 1, 1, 1, 0, 0], 0, 100);
  const proj = { key: 'k', name: 'k', horizon: 100, defaultCal: 'D5', calendars: { D5: cal }, dataDate: 0, resources: [], activities: [{ id: 'A', name: 'A', dur: 3, cal: 'D5', preds: [], req: {} }] };
  const p = await S.createProject({ name: 'Contract test', project: proj, cutoff_date: '2024-07-15' }), v1 = p.cutoffs[0].id, key = 'p' + p.id;
  EOT.saveRegister(key, { noticeLimitDays: 15, milestones: [{ id: 'LEG', name: 'Legacy', contract: '2024-12-01', claims: [] }] }); // no session yet → legacy copy
  S.setSession(p.id, v1);
  ok(EOT.loadRegister(key).milestones[0].id === 'LEG' && EOT.readRegister(S, v1) === null, 'a version without a register shows the legacy per-project copy (no data lost)');
  ok(EOT.saveRegister(key, register()) === true && EOT.readRegister(S, v1).milestones.map(m => m.id).join() === 'M060,M040', 'the first save writes the register into the open version');
  ok(JSON.stringify(EOT.loadRegister(key)) === JSON.stringify(register()), 'reload returns the same milestones, awards, notices and order');
  const v2 = await S.saveVersion(v1, { cutoff_date: '2024-07-22' });
  ok(JSON.stringify(EOT.readRegister(S, v2.id)) === JSON.stringify(register()), 'Save version copies the register forward');
  S.setSession(p.id, v2.id);
  const r2 = EOT.loadRegister(key); r2.milestones[0].claims.push({ ev: 'EV-10', claimed: 10, awarded: 10 }); r2.milestones.pop();
  EOT.saveRegister(key, r2);
  ok(EOT.readRegister(S, v2.id).milestones.length === 1 && EOT.readRegister(S, v1).milestones.length === 2 && EOT.readRegister(S, v1).milestones[0].claims.length === 3, 'editing the new version leaves the earlier version\'s copy unchanged');
  ok(EOT.ldDate(EOT.readRegister(S, v2.id).milestones[0]).iso !== EOT.ldDate(EOT.readRegister(S, v1).milestones[0]).iso, 'a 10-day award moves the LD date of the new version only');
  ok(EOT.listMilestones(S, v2.id).map(m => m.id).join() === 'M060', 'list');
  EOT.createMilestone(S, v2.id, { id: 'M070', name: 'Final', contract: '2025-01-10' });
  ok(EOT.listMilestones(S, v2.id).map(m => m.id).join() === 'M060,M070' && EOT.listMilestones(S, v2.id)[1].claims.length === 0, 'create appends a milestone with no claims');
  let err = ''; try { EOT.createMilestone(S, v2.id, { id: 'M070' }); } catch (e) { err = e.message; }
  ok(err === 'Milestone M070 already exists', 'create refuses a duplicate id');
  EOT.updateMilestone(S, v2.id, { id: 'M060', name: 'Handover (rev)', contract: '2024-11-29', claims: [] });
  ok(EOT.listMilestones(S, v2.id).map(m => m.id + ':' + m.name).join() === 'M060:Handover (rev),M070:Final', 'update keeps the position');
  err = ''; try { EOT.updateMilestone(S, v2.id, { id: 'NOPE' }); } catch (e) { err = e.message; }
  ok(err === 'Milestone NOPE not found', 'update of an unknown id is refused');
  ok(EOT.deleteMilestone(S, v2.id, 'M070') === true && EOT.deleteMilestone(S, v2.id, 'M070') === false, 'delete removes one milestone once');
  const before = JSON.stringify(EOT.readRegister(S, v2.id)), realSet = globalThis.localStorage.setItem;
  globalThis.localStorage.setItem = (k, v) => { if (k.includes('.r.')) { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; } realSet(k, v); };
  const res = EOT.saveRegisterResult(key, { milestones: [...register().milestones, { id: 'BIG', name: 'x'.repeat(50), contract: '2025-02-01', claims: [] }] });
  globalThis.localStorage.setItem = realSet;
  ok(!res.ok && /^Storage is full/.test(res.error) && JSON.stringify(EOT.readRegister(S, v2.id)) === before, 'storage full → { ok: false, "Storage is full: …" }, register unchanged');
}

{
  console.log('setup import preview (T-37-09)');
  const { contractRowsFromRegister, contractImportPreview } = await import('../src/analysis/timecost/model.ts');
  const rows = contractRowsFromRegister(register(), 'E');
  const m60 = rows.find(r => r.id === 'M060');
  ok(rows.length === 2 && m60.main === true && m60.contractDate === '2024-11-29' && m60.eotWd === 3 && m60.ldDate === '2024-12-04' && !rows.find(r => r.id === 'M040').main,
    'register rows: contract date, in-time awarded EoT, current LD date; the milestone on the finish is main');
  const first = contractImportPreview([], rows);
  ok(first.counts.new === 2 && first.rows.every(r => r.status === 'new'), 'empty setup: every register row is New');
  const again = contractImportPreview(rows.map(r => ({ ...r })), rows);
  ok(again.counts.same === 2 && again.counts.new + again.counts.changed + again.counts.removed === 0, 'same rows again: every row is Same');
  const cur = [{ ...m60, contractDate: '2024-11-20', ldDate: '2024-11-25' }, { id: 'M999', name: 'Old', contractDate: '2024-09-01' }];
  const p = contractImportPreview(cur, rows), ch = p.rows.find(r => r.id === 'M060');
  ok(ch.status === 'changed' && ch.fields.join() === 'contractDate,ldDate' && ch.was.contractDate === '2024-11-20', 'changed row lists the fields that differ with the old value');
  ok(p.counts.new === 1 && p.rows.find(r => r.id === 'M999').status === 'removed' && JSON.stringify(cur[0].contractDate) === '"2024-11-20"', 'setup rows missing from the register read Removed; the preview changes nothing');
}

console.log(fails ? '\n' + fails + ' failed' : '\nall passed');
process.exit(fails ? 1 : 0);
