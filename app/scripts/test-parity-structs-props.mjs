// Parity chain "structs" task 2 (W-01 / W-03 / W-12 / W-53 / W-54): project-property fields, the cost-component switches f_CalcOvertime and f_DoMC,
// user field types colour / link / note with the "use in comparison" flag, the Select-fields risk modifier names, calendar folder and notes.
// Spider statements this suite follows: PRD 5.4 ("logbook depth; default new-activity duration; default team name; key number; IFC path; chat"),
// PRD 12.2 / FLD-002 (user fields: text, number, date, enum, colour, link, note; use in comparison), PRD 12.1 (risk modifiers: Critical, Target,
// Probability 3 scenarios, Probability Monte Carlo, Monte Carlo [Opt-Exp-Pess]), PRD 10 (cost component columns f_CalcOvertime, f_DoMC), and the
// export columns userfield.txt (f_IsLink, f_IsColor, f_IsNote, f_UseInCompare), cost.txt (f_CalcOvertime, f_DoMC), calen.txt (Folder, Notes).
// Every number is hand-computed. Optional real-export gate: AIRL_SPIDER_DIR + key 'spider-costflags' in the map (SKIPs without it). No client data.
// Usage: node scripts/test-parity-structs-props.mjs
import * as E from '../src/engine/engine.js';
import * as PP from '../src/workspace/logic/projectProps.js';
import * as UF from '../src/workspace/logic/userFields.js';
import * as CM from '../src/workspace/logic/costModel.js';
import * as RM from '../src/workspace/logic/resModel.js';
import * as PR from '../src/workspace/logic/periods.js';
import * as TE from '../src/workspace/logic/tableEngine.js';
import * as CB from '../src/workspace/logic/calendarBook.js';
import * as UH from '../src/workspace/logic/undoHistory.js';
import * as SP from '../src/io/spider.js';
import { spiderModelExt } from '../src/io/spiderModel.js';
import { build, act } from './spider-synth.mjs';
import { existsSync, readFileSync } from 'node:fs';
import { spiderFixture } from './fixtures.mjs';

let fails = 0, passes = 0, skips = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); c ? passes++ : fails++; };
const eq = (a, b, m) => { const x = JSON.stringify(a), y = JSON.stringify(b); ok(x === y, `${m}${x === y ? '' : `  [got ${x}, want ${y}]`}`); };
const near = (a, b, m, tol = 1e-9) => ok(Math.abs(a - b) <= tol, `${m}${Math.abs(a - b) <= tol ? '' : `  [got ${a}, want ${b}]`}`);
const t = (name, fn) => { console.log(name); try { fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.stack) || e).split('\n').slice(0, 4).join(' | ')); } };

// ---------------------------------------------------------------- W-01 project properties
t('W-01 F23 record: fields default empty, untrusted input is coerced', () => {
  const d = PP.normalizeProps(null);
  eq([d.defaultTeam, d.keyNumber, d.ifcPath, d.chat, d.currentUser], ['', '', '', false, ''], 'defaults: no team, key number, IFC path, chat off, signed-in user');
  const r = PP.normalizeProps({ defaultTeam: 'Crew A', keyNumber: 12345, ifcPath: ' C:\\bim\\model.ifc ', chat: true, currentUser: { x: 1 } });
  eq([r.defaultTeam, r.keyNumber, r.ifcPath, r.chat, r.currentUser], ['Crew A', '12345', 'C:\\bim\\model.ifc', true, ''], 'numbers become text, a path is trimmed, chat is a boolean, an object is not a user name');
  eq(PP.normalizeProps(r), r, 'normalising a normalised record changes nothing');
  eq(PP.normalizeProps({ chat: 'yes' }).chat, false, 'chat is on only for the boolean true');
});
t('W-01 logbook depth is the F31 depth (one source): clamped to 1..100000, default 200', () => {
  eq([UH.normDepth(500), UH.normDepth(0), UH.normDepth('x'), UH.normDepth(1e9), UH.normDepth(-4), UH.normDepth(12.6)], [500, 200, 200, 100000, 1, 13], 'normDepth');
});
t('W-01 the Spider project table: DefTeamName becomes the default team name', () => {
  const p = E.buildConstruction();
  const { ext } = spiderModelExt({ project: [{ Code: 'X', DefTeamName: 'Night shift' }] }, p);
  eq(PP.normalizeProps(ext.F23).defaultTeam, 'Night shift', 'imported');
  ok(!spiderModelExt({ project: [{ Code: 'X', DefTeamName: '' }] }, p).ext.F23, 'a blank DefTeamName leaves no record');
});

// ---------------------------------------------------------------- W-12 cost component switches
t('W-12 components carry calcOvertime and doMC; both default on; an edit toggles one alone', () => {
  const m = CM.seedModel({});
  ok(m.components.every(c => c.calcOvertime === true && c.doMC === true), 'seeded components: both on');
  const a = CM.addComponent(m, { name: 'Fuel' });
  ok(a.ok && a.model.components.find(c => c.id === a.id).calcOvertime === true, 'a new component: overtime on');
  const u = CM.updateComponent(a.model, a.id, { calcOvertime: false });
  const c = u.model.components.find(x => x.id === a.id);
  eq([c.calcOvertime, c.doMC, c.risk, c.sched], [false, true, true, true], 'overtime off leaves Monte Carlo, risk and scheduling alone');
  const old = CM.normalizeModel({ components: [{ id: 'Z', code: 'Z', name: 'Old', basis: 'fixed' }] }, {});
  eq([old.components[0].calcOvertime, old.components[0].doMC], [true, true], 'a saved model without the flags reads both on (nothing changes for old versions)');
});
t('W-12 f_DoMC gates the Monte Carlo cost items, separately from "use in risk"', () => {
  let m = CM.seedModel({});
  const a = CM.addComponent(m, { name: 'A', code: 'CA' }), b = CM.addComponent(a.model, { name: 'B', code: 'CB' });
  m = b.model;
  const calc = { lines: [{ comp: a.id, act: 'T1', total: 100 }, { comp: b.id, act: 'T1', total: 40 }] };
  eq(CM.riskItems(calc, m).total, 140, 'both on: 140');
  m = CM.updateComponent(m, b.id, { doMC: false }).model;
  eq(CM.riskItems(calc, m).total, 100, 'B off in Monte Carlo: 100');
  m = CM.updateComponent(m, b.id, { doMC: true, risk: false }).model;
  eq(CM.riskItems(calc, m).total, 100, '"use in risk" off alone also drops B: the two switches both have to be on');
});
t('W-12 f_CalcOvertime gates the overtime surcharge per cost component (24/7 day grid, weekend +100 %: 72 / 56)', () => {
  const rule = PR.OT_PRESET, j = E.buildJ30(), cost = (p) => RM.readAssignments(p).rows[0].cost;
  const base = cost(j), withRule = PR.setOvertime(j, rule).project;
  near(cost(withRule) / base, 72 / 56, 'rule on, no component record: surcharge applies (72 / 56)', 1e-12);
  const flag = (on) => ({ ...withRule, ext: { ...withRule.ext, F32: { components: [{ id: 'H', code: 'Hire', name: 'Hire', calcOvertime: on, doMC: true, risk: true, sched: true }], entries: [] } } });
  near(cost(flag(true)) / base, 72 / 56, 'component Hire with overtime on: 72 / 56', 1e-12);
  near(cost(flag(false)) / base, 1, 'component Hire with overtime off: cost unchanged', 1e-12);
  const other = { ...withRule, ext: { ...withRule.ext, F32: { components: [{ id: 'F', code: 'Fuel', name: 'Fuel', calcOvertime: false }], entries: [] } } };
  near(cost(other) / base, 72 / 56, 'a different component off does not touch the Hire cost', 1e-12);
});
t('W-12 the Spider costs table: f_CalcOvertime and f_DoMC are read as their own switches', () => {
  const p = E.buildConstruction();
  const sp = { costs: [{ Code: 'K1', Name: 'Labour', Cost: '1', f_CalcOvertime: 'Yes', f_DoMC: 'No', f_UseInSched: 'No', f_UseInRisk: 'Yes' }, { Code: 'K2', Name: 'Fuel', Cost: '1', f_CalcOvertime: 'No', f_DoMC: 'Yes', f_UseInSched: 'Yes', f_UseInRisk: 'No' }] };
  const cs = spiderModelExt(sp, p).ext.F32.components, k = (c) => cs.find(x => x.code === c);
  eq([k('K1').calcOvertime, k('K1').doMC, k('K1').risk, k('K1').sched], [true, false, true, false], 'K1: overtime Yes, MC No, risk Yes, sched No');
  eq([k('K2').calcOvertime, k('K2').doMC, k('K2').risk, k('K2').sched], [false, true, false, true], 'K2: overtime No, MC Yes, risk No, sched Yes');
  const bare = spiderModelExt({ costs: [{ Code: 'K3', Name: 'Bare', Cost: '1' }] }, p).ext.F32.components.find(x => x.code === 'K3');
  eq([bare.calcOvertime, bare.doMC], [true, true], 'columns absent (a trimmed export): both on, like every other component');
});

// ---------------------------------------------------------------- W-54 user field types
t('W-54 field types: colour, link, note join text/number/date/enum/signal', () => {
  eq(UF.TYPES, ['text', 'number', 'date', 'enum', 'signal', 'color', 'link', 'note'], 'TYPES');
});
t('W-54 colour: #rrggbb only, shown as typed (upper case)', () => {
  const d = { code: 'Shade', type: 'color' };
  eq([UF.coerce(d, '#2f6b4f'), UF.coerce(d, '#ABCDEF'), UF.coerce(d, '')], ['#2F6B4F', '#ABCDEF', ''], 'valid colours, normalised');
  ok(UF.coerce(d, 'red') instanceof Error && UF.coerce(d, '#12345') instanceof Error && UF.coerce(d, '#GGGGGG') instanceof Error, 'a name, 5 digits and non-hex are errors the table shows');
  eq(UF.display(d, '#2F6B4F'), '#2F6B4F', 'display');
});
t('W-54 link: a web address, mail or file path; script schemes are refused', () => {
  const d = { code: 'Doc', type: 'link' };
  eq(UF.coerce(d, '  https://example.org/a?b=1 '), 'https://example.org/a?b=1', 'https, trimmed');
  eq([UF.coerce(d, 'mailto:a@b.org'), UF.coerce(d, 'C:\\plans\\a.pdf'), UF.coerce(d, '\\\\srv\\share\\a.pdf'), UF.coerce(d, 'docs/a.pdf')], ['mailto:a@b.org', 'C:\\plans\\a.pdf', '\\\\srv\\share\\a.pdf', 'docs/a.pdf'], 'mail, drive path, UNC path, relative path');
  ok(UF.coerce(d, 'javascript:alert(1)') instanceof Error && UF.coerce(d, ' JavaScript:alert(1)') instanceof Error && UF.coerce(d, 'data:text/html,x') instanceof Error && UF.coerce(d, 'vbscript:x') instanceof Error, 'javascript:, data:, vbscript: (any case, any leading blank) are errors');
});
t('W-54 note: free text kept whole; the table shows its first line', () => {
  const d = { code: 'Remark', type: 'note' };
  eq(UF.coerce(d, 'line one\nline two'), 'line one\nline two', 'kept whole');
  eq(UF.display(d, 'line one\nline two'), 'line one …', 'display = first line + ellipsis');
  eq(UF.display(d, 'single'), 'single', 'one line shown as it is');
});
t('W-54 definitions: a bad type is refused; "use in comparison" is saved with the field; no options needed', () => {
  eq(UF.checkField({ code: 'C1', name: 'Colour', type: 'color' }, []), [], 'a colour field is valid');
  ok(UF.checkField({ code: 'C2', name: 'X', type: 'photo' }, []).some(e => e.field === 'type'), 'unknown type refused');
  const p = UF.saveField(E.buildConstruction(), { code: 'Lnk', name: 'Link', type: 'link', useInComparison: true });
  eq(UF.extOf(p).fields[0].useInComparison, true, 'useInComparison stored');
  eq(UF.extOf(UF.saveField(p, { code: 'Lnk', name: 'Link', type: 'link' }, 'Lnk')).fields[0].useInComparison, false, 'and cleared');
  let q = UF.setUserValue(p, 'A1', 'Lnk', 'https://example.org');
  const tbl = UF.computeTable(q);
  eq(tbl.values.get('A1').Lnk, 'https://example.org', 'the value reaches the table');
  q = UF.setUserValue(q, 'A1', 'Lnk', 'javascript:alert(1)');
  ok(UF.computeTable(q).values.get('A1').Lnk instanceof Error, 'a script link in the stored value shows as an error, not as a link');
});
t('W-54 roll-up: colour, link and note take no numeric roll-up (nothing to sum)', () => {
  let p = UF.saveField(E.buildConstruction(), { code: 'Shade', name: 'Shade', type: 'color', sumToPhase: 'sum' });
  p = UF.setUserValue(p, 'A1', 'Shade', '#112233');
  eq([...UF.rollup(p, UF.computeTable(p), 'Shade', 'sum').entries()], [], 'rollup of a colour column is empty');
});
t('W-54 Spider import: f_IsColor / f_IsLink / f_IsNote set the type, f_UseInCompare the flag', () => {
  const p = E.buildConstruction();
  const row = (Code, o) => ({ Code, Name: Code, Type: 'Text', f_IsColor: 'No', f_IsLink: 'No', f_IsNote: 'No', f_UseInCompare: 'No', ...o });
  const sp = { userFields: [row('UC', { f_IsColor: 'Yes' }), row('UL', { f_IsLink: 'Yes', f_UseInCompare: 'Yes' }), row('UN', { f_IsNote: 'Yes' }), row('UT', {}), row('UX', { Type: 'Numerical', f_IsNote: 'Yes' })] };
  const f = Object.fromEntries(spiderModelExt(sp, p).ext.F49.fields.map(x => [x.code, x]));
  eq([f.UC.type, f.UL.type, f.UN.type, f.UT.type], ['color', 'link', 'note', 'text'], 'types from the flags');
  eq([f.UL.useInComparison, f.UC.useInComparison], [true, false], 'f_UseInCompare');
  eq(f.UX.type, 'number', 'a numerical field keeps its type even when a text flag is set');
  // ASSUMED reading: a colour value written as a whole number is the BGR integer; 255 = red 0xFF in the low byte, 65280 = green, 16711680 = blue
  const a = p.activities[0].id;
  const vals = (n) => spiderModelExt({ ...sp, userFieldsValues: [{ Code: 'UC', ObjType: 'O', ObjCode: a, Value: n }] }, p).ext.F49.values[a].UC;
  eq([vals('255'), vals('65280'), vals('16711680')], ['#FF0000', '#00FF00', '#0000FF'], 'BGR integer to #RRGGBB');
});

// ---------------------------------------------------------------- W-53 risk modifier names
t('W-53 Select-fields risk modifiers carry the Spider list (names only: they need a Monte Carlo run)', () => {
  for (const m of ['critical', 'target', 'prob3', 'probMC', 'mcOptExpPess']) ok(TE.RISK_MODS.includes(m), 'risk modifier ' + m);
  ok(TE.RISK_MODS.includes('optimistic') && TE.RISK_MODS.includes('pessimistic') && TE.RISK_MODS.includes('probable'), 'the three-point names stay');
  const lbl = readFileSync(new URL('../src/i18n/ws/c01.json', import.meta.url), 'utf8');
  ok(TE.RISK_MODS.every(m => lbl.includes('"ws.f09.risk_' + m + '"')), 'every modifier has its label key');
});

// ---------------------------------------------------------------- W-03 calendar folder and notes
const calP = () => SP.spiderToProject(build({ acts: [act('A', 48)], links: [], over: {} })).project;
t('W-03 calendars carry folder and notes (Spider calen.txt Folder / Notes); edit, write back, read again', () => {
  let p = calP(), b = CB.readBook(p);
  const cal = b.calendars.find(c => c.code === 'CAL');
  eq([cal.folder, cal.notes], ['', ''], 'a calendar without them reads blank');
  const r = CB.setCalendarMeta(b, 'CAL', { folder: ' Site calendars ', notes: 'Six-day week\nSundays off' });
  ok(!r.error, 'edit accepted');
  const q = CB.writeBook(p, r.book, { E }).project, back = CB.readBook(q).calendars.find(c => c.code === 'CAL');
  eq([back.folder, back.notes], ['Site calendars', 'Six-day week\nSundays off'], 'folder trimmed, notes whole, read back from the Spider source');
  const row = q.spiderSource.calendars.find(c => String(c.Code) === 'CAL');
  eq([row.Folder, row.Notes], ['Site calendars', 'Six-day week\nSundays off'], 'the Spider calendars table carries Folder and Notes');
  const cleared = CB.writeBook(q, CB.setCalendarMeta(CB.readBook(q), 'CAL', { folder: '', notes: '' }).book, { E }).project.spiderSource.calendars.find(c => String(c.Code) === 'CAL');
  eq([cleared.Folder || '', cleared.Notes || ''], ['', ''], 'cleared again');
  eq(CB.setCalendarMeta(b, 'NOPE', { folder: 'x' }).error, 'no calendar NOPE', 'unknown calendar is an error');
  ok(!!CB.setCalendarMeta(b, 'CAL', { folder: 'x'.repeat(200) }).error, 'a folder name over 120 characters is refused');
});
t('W-03 a duplicate keeps the notes; the day-grid book (no Spider source) keeps them in ext.F03', () => {
  const b = CB.readBook(E.buildConstruction()), id = b.calendars[0].code;
  const m = CB.setCalendarMeta(b, id, { folder: 'F', notes: 'N' }).book, d = CB.duplicateCalendar(m, id).book;
  eq(d.calendars.find(c => c.code !== id && c.notes === 'N').folder, 'F', 'duplicate copies folder and notes');
  const p = CB.writeBook(E.buildConstruction(), m, { E }).project;
  eq(CB.readBook(p).calendars.find(c => c.code === id).notes, 'N', 'day-grid project: notes survive write and read');
});

// ---------------------------------------------------------------- real-export gate (SKIPs without the owner's export)
t('T-05 project code rules (ASSUMED): 1 to 20 characters, letters digits - _, unique in the portfolio', () => {
  const k = (c, o, x) => PP.checkProjectCode(c, o, x);
  ok(k('ROAD-1_a').ok && k('A').ok && k('X'.repeat(20)).ok, 'valid codes: letters, digits, - and _, 1 to 20 characters');
  eq([k('1km road').key, k('1km road').bad, k('a.b').key, k('a.b').bad, k('').key, k('X'.repeat(21)).key], ['space', ' ', 'char', '.', 'empty', 'long'], 'the first failing rule names the problem and the bad character');
  eq(k('1km road').rules, { len: true, chars: false, unique: true }, 'each rule is reported on its own (the mock ticks and crosses)');
  eq([k('road-1', ['ROAD-1', 'X']).key, k('road-1', ['ROAD-1']).rules.unique, k('road-2', ['ROAD-1']).ok, k('road-1', ['ROAD-1'], { unique: false }).ok], ['dup', false, true, true], 'unique in the portfolio, compared in upper case; the baseline code skips this rule');
  ok(k('', [], { allowEmpty: true }).ok && !k(' ', [], { allowEmpty: true }).ok, 'an optional field may stay empty, a blank is a space and fails');
  ok(PP.portfolioPending({ id: 'p1' }, []) && PP.portfolioPending({ id: 'p1' }, [{ id: 'p2' }]) && !PP.portfolioPending({ id: 'p1' }, [{ id: 'p1' }]) && !PP.portfolioPending(null, []), 'the portfolio list is pending while the open saved project is not in it yet; an unsaved project has nothing to wait for');
});
t('Real Spider export: cost.txt flags read as the file says', () => {
  const f = spiderFixture('spider-costflags');
  if (!existsSync(f)) { skips++; console.log('  - SKIP (no AIRL_SPIDER_DIR / key spider-costflags)'); return; }
  const sp = JSON.parse(readFileSync(f, 'utf8'));
  const cs = spiderModelExt(sp, E.buildConstruction()).ext.F32.components;
  const c = cs.find(x => x.code === 'Cost' || x.code === 'sp_Cost');
  eq([c.calcOvertime, c.doMC, c.risk, c.sched], [true, false, false, false], 'the file: f_CalcOvertime Yes, f_DoMC No, f_UseInRisk No, f_UseInSched No');
});

console.log(`\n${passes} passed, ${fails} failed${skips ? `, ${skips} skipped` : ''}`);
process.exit(fails ? 1 : 0);
