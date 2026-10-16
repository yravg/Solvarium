// Wave D / portfolio (Spider help: Portfolio properties, Add project from file, Multi-project properties, Project in portfolio properties, Resource assignments to
// projects, register columns NPV / IRR, Projects Hierarchy / Tree diagram, portfolio exports). Hand-computed on synthetic members. A programme without any of the
// new records plans and reads exactly as before. Usage: node scripts/test-portfolio-props.mjs   (npm run test:portfolio-props)
import * as E from '../src/engine/engine.js';
import * as PF from '../src/workspace/logic/portfolio.js';
import * as PP from '../src/workspace/logic/portfolioProps.js';

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ok   ' : '  FAIL ') + m); c ? passes++ : fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`));
const near = (a, b, m, tol = 1e-9) => ok(a != null && Math.abs(a - b) <= tol, m + (a != null && Math.abs(a - b) <= tol ? '' : `  [got ${a}, want ${b}]`));

const loader = (spec) => ({ ...E.buildDragFig1(), startDate: spec.start });
const mem = (id, start = '2024-09-02') => ({ id, name: id.toUpperCase(), src: 'demo', version: 'Update 1', dataDate: start, start, progress: 0, node: null });
const base = () => ({ ...PF.newProgramme('P'), members: [mem('a'), mem('b')] });
const facts = (prog) => Object.fromEntries(prog.members.map(m => [m.id, PF.readMember(E, m, loader)]));

console.log('defaults are untouched');
{
  const p = base();
  ok(!('props' in p) && !('sources' in p), 'a new programme has no props or sources key');
  eq(PP.portfolioProps(p), { code: '', version: '', storage: { kind: 'document', ref: '' }, rate: 10, note: '', targetFinish: '' }, 'defaults of Portfolio properties');
  const f = facts(p), d = PF.planDates(p, f);
  eq([d.dates.a.offset, d.dates.b.offset], [0, 0], 'no links, no props: both members at their own start');
}

console.log('Portfolio properties');
{
  const r = PP.setPortfolioProps(base(), { code: '  PRT-1 ', version: 'Update 4', storage: { kind: 'file', ref: 'D:/p/riverside.prt' }, rate: 150 });
  ok(r.ok, 'set');
  eq(PP.portfolioProps(r.prog), { code: 'PRT-1', version: 'Update 4', storage: { kind: 'file', ref: 'D:/p/riverside.prt' }, rate: 100, note: '', targetFinish: '' }, 'code trimmed, rate clamped to 100');
  ok(!PP.setPortfolioProps(base(), { storage: { kind: 'cloud' } }).ok, 'an unknown storage kind is refused');
  ok(!PP.setPortfolioProps(base(), { rate: 'x' }).ok, 'a rate that is not a number is refused');
  eq(PP.setPortfolioProps(base(), { code: 'x'.repeat(100) }).prog.props.code.length, 40, 'code cut at 40');
}

console.log('Add project from file');
{
  const proj = { ...E.buildDragFig1(), startDate: '2024-10-07' };
  const r = PP.addProjectFromFile(E, base(), { name: 'Road works.xer', project: proj });
  ok(r.ok, 'added');
  eq([r.id, r.prog.members.length, r.prog.members[2].src, r.prog.members[2].name, r.prog.members[2].start], ['road_works', 3, 'file', 'Road works', '2024-10-07'], 'id from the file name, name without the extension, start from the project');
  ok(typeof r.prog.sources.road_works === 'string' && r.prog.sources.road_works.length > 100, 'the project is kept as text in prog.sources');
  const r2 = PP.addProjectFromFile(E, r.prog, { name: 'Road works.xer', project: proj });
  eq([r2.id, r2.prog.members[3].name], ['road_works_2', 'Road works (2)'], 'the same file twice gets its own id and name');
  const ld = PP.fileLoader(E, r2.prog, loader), f = PF.readMember(E, r2.prog.members[2], ld);
  eq([f.status, f.start, f.makespan], ['ok', '2024-10-07', 10], 'the loader revives it: Fig1 is 10 days');
  eq(PF.readMember(E, r2.prog.members[0], ld).status, 'ok', 'other members still use the base loader');
  ok(!PP.addProjectFromFile(E, base(), { name: 'x.xer', project: { activities: [] } }).ok, 'a project with no activities is refused');
  const big = { ...proj, activities: proj.activities.map(a => ({ ...a, name: 'n'.repeat(3000000) })) };
  ok(!PP.addProjectFromFile(E, base(), { name: 'big.xer', project: big }).ok, 'over 2 MB is refused');
  const rm = PP.removeMember(r2.prog, 'road_works');
  eq([rm.members.map(m => m.id), 'road_works' in rm.sources], [['a', 'b', 'road_works_2'], false], 'remove drops the member and its stored file');
  const withLink = PF.addLink(base(), { id: 'L', from: { member: 'a', activity: 'A' }, to: { member: 'b', activity: 'A' }, type: 'FS', lag: 0 }, facts(base()));
  eq(PP.removeMember(withLink.prog, 'a').links.length, 0, 'remove also drops the links of the member');
}

console.log('Multi-project and Project-in-portfolio properties');
{
  let p = base();
  const r = PP.setMemberProps(p, ['a', 'b'], { manager: 'Ann', type: 'subproject', shortName: 'RIV-LONG-NAME-X' });
  ok(r.ok, 'two projects at once');
  eq(r.prog.members.map(m => [m.props.manager, m.props.type, m.props.shortName]), [['Ann', 'subproject', 'RIV-LONG-NAM'], ['Ann', 'subproject', 'RIV-LONG-NAM']], 'applied to both, short name cut at 12');
  const r2 = PP.setMemberProps(r.prog, ['b'], { responsible: 'Bo' });
  eq(r2.prog.members.map(m => [m.props.manager, m.props.responsible || '']), [['Ann', ''], ['Ann', 'Bo']], 'only the keys in the patch change, only the chosen project');
  eq(PP.memberProps(base().members[0]), { type: 'project', shortName: '', calendar: '', asap: '', alap: '', manager: '', responsible: '', storage: { kind: 'document', ref: '' }, code: '', color: '' }, 'defaults');
  ok(!PP.setMemberProps(p, ['zz'], { manager: 'x' }).ok, 'an unknown project is refused');
  ok(!PP.setMemberProps(p, ['a'], { type: 'galaxy' }).ok, 'an unknown type is refused');
  ok(!PP.setMemberProps(p, ['a'], { asap: '2024-13-40' }).ok, 'a bad date is refused');
  ok(!PP.setMemberProps(p, ['a'], { asap: '2024-10-10', alap: '2024-10-01' }).ok, 'ASAP after ALAP is refused');
  ok(!PP.setMemberProps(p, [], { manager: 'x' }).ok, 'no project chosen is refused');
}

console.log('ASAP date is a floor, ALAP date flags a late finish');
{
  const p0 = base(), r = PP.setMemberProps(p0, ['b'], { asap: '2024-09-09' }), p = r.prog, f = facts(p);
  const d = PF.planDates(p, f);
  eq([d.dates.a.offset, d.dates.b.offset, d.dates.b.start], [0, 7, '2024-09-09'], 'b may not start before its ASAP date: +7 d');
  const sh = PF.planDates({ ...p, sharedLevelling: true }, f);
  ok(sh.ok && sh.dates.b.offset >= 7, 'shared levelling keeps the floor');
  const g = PF.ganttRows(p, f), gb = g.find(x => x.id === 'b');
  ok(!('alapLate' in gb), 'no ALAP date, no alapLate key');
  const alap = PF.isoOf(PF.dayNum(gb.finish) - 3), q = PP.setMemberProps(p, ['b'], { alap }).prog;
  eq(PF.ganttRows(q, f).find(x => x.id === 'b').alapLate, 3, 'finish 3 days after the ALAP date');
  eq(PF.ganttRows(p0, facts(p0)).map(x => Object.keys(x).includes('alapLate')), [false, false], 'a programme without props has no alapLate anywhere');
}

console.log('Resource assignments to projects');
{
  const p = base();
  const fx = {
    a: { status: 'ok', load: { LAB: { name: 'Laborers', total: 30, peak: 4, cap: 8 }, CRN: { name: 'Crane', total: 10, peak: 1, cap: 1 } } },
    b: { status: 'ok', load: { LAB: { name: 'Laborers', total: 20, peak: 6, cap: 8 } } },
  };
  const t = PP.resourceAssignments(p, { ...fx, c: { status: 'failed' } });
  eq(t.rows.map(r => [r.id, r.cap, r.total, r.peakSum, r.cells.a && r.cells.a.peak, r.cells.b && r.cells.b.peak, r.over]), [['CRN', 1, 10, 1, 1, undefined, false], ['LAB', 8, 50, 10, 4, 6, true]], 'per resource: capacity, unit-days, sum of the peaks; over when the peaks together pass the capacity');
  eq(t.members.map(m => m.id), ['a', 'b'], 'one column per member (a failed read has no column cells)');
  const q = PP.resourceAssignments({ ...p, members: [...p.members, mem('c')] }, { ...fx, c: { status: 'failed' } });
  eq(q.failed, ['c'], 'a failed read is listed, never summed');
  eq(PP.resourceAssignmentsCsv(t).split('\r\n')[1], 'CRN,Crane,1,10,1,1,', 'CSV row');
  // 633: Laborers on the construction demo work from the project start (2024-07-15) to 2024-11-12 with no float
  const cf = PF.readFacts(E, E.buildConstruction());
  eq([cf.load.LAB.from, cf.load.LAB.to, cf.load.LAB.float], ['2024-07-15', '2024-11-12', 0], 'assignment dates and float are read from the schedule');
  const t2 = PP.resourceAssignments({ ...p, members: [mem('a')] }, { a: { status: 'ok', ...cf } });
  eq([t2.rows.find(r => r.id === 'LAB').cells.a.from, t2.rows.find(r => r.id === 'LAB').cells.a.float], ['2024-07-15', 0], 'the table cell carries them');
}

console.log('NPV / IRR of a cash flow (register columns)');
{
  const r = PP.financeOfFlows([-1000, 600, 600], { rate: 12, period: 'month' });
  const m = Math.pow(1.12, 1 / 12) - 1;
  near(r.npv, -1000 + 600 / (1 + m) + 600 / (1 + m) ** 2, 'NPV at 12 % a year on monthly flows (complex)', 1e-6);
  near(r.irrAnnual == null ? null : r.irr, ((600 + Math.sqrt(600 * 600 + 4 * 1000 * 600)) / 2000 - 1) * 100, 'IRR per month: 1000 y2 - 600 y - 600 = 0', 1e-6);
  ok(r.irrAnnual > 100, 'the annual IRR is far above the monthly one');
  const c = PP.financeOfFlows([-100, -50, -25], { rate: 10, period: 'month' });
  eq([c.irr, c.irrStatus], [null, 'noSignChange'], 'cost only: no IRR, and the reason');
  ok(c.npv < -170 && c.npv > -175, 'cost only: NPV is the discounted spend');
  eq(PP.financeOfFlows([], { rate: 10, period: 'month' }).npv, 0, 'no flows: NPV 0');
}

console.log('Projects Hierarchy / Tree diagram');
{
  let p = PF.newProgramme('T');
  const add = (n) => { const r = PF.addNode(p, n); p = r.prog; };
  add({ id: 'root', name: 'Root', parent: null }); add({ id: 'x', name: 'X', parent: 'root' }); add({ id: 'y', name: 'Y', parent: 'root' });
  p = { ...p, members: [mem('m1'), mem('m2'), mem('m3')] };
  p = PF.assignMember(p, 'm1', 'x').prog; p = PF.assignMember(p, 'm2', 'x').prog; p = PF.assignMember(p, 'm3', 'y').prog;
  const d = PP.treeDiagram(p, facts(p));
  const at = (id) => d.boxes.find(b => b.id === id);
  eq(['m1', 'm2', 'm3'].map(i => [at(i).col, at(i).row]), [[2, 0], [2, 1], [2, 2]], 'projects are the leaves, one row each');
  eq([at('x').col, at('x').row, at('y').row, at('root').col, at('root').row], [1, 0.5, 2, 0, 1.25], 'a node sits at the mean row of its children');
  eq(d.edges.length, 5, 'one edge per child (2 nodes + 3 projects)');
  eq([d.cols, d.rows], [3, 3], 'size in columns and rows');
  let q = PF.newProgramme('Deep'); let prev = null;
  for (let i = 0; i < 400; i++) { q = PF.addNode(q, { id: 'n' + i, name: 'N' + i, parent: prev }).prog; prev = 'n' + i; }
  eq(PP.treeDiagram(q, {}).cols, 400, '400 levels deep: no recursion limit');
}

console.log('Portfolio exports');
{
  const p = base(), f = facts(p), fin = { a: { npv: -123.456, irr: null, irrStatus: 'noSignChange' }, b: { npv: 50, irr: 12.5, irrStatus: 'ok' } };
  const rows = PP.registerRows(PF.reportRows(p, f), fin, p);
  eq(rows[0].slice(-2), ['NPV', 'IRR % a year'], 'register header = report header + NPV + IRR');
  eq(rows.length, 3, 'header + 2 projects');
  eq(rows[1].slice(-2), [-123.46, ''], 'cost-only project: NPV rounded, IRR blank');
  eq(rows[2].slice(-2), [50, 12.5], 'IRR kept');
  const x = PP.registerXlsx(rows);
  ok(x instanceof Uint8Array && x[0] === 0x50 && x[1] === 0x4b, 'register .xlsx is a zip');
  const xer = PP.memberXer(E, p.members[0], loader);
  ok(typeof xer === 'string' && xer.startsWith('ERMHDR') && xer.includes('TASK'), 'a project exports as an XER text');
  eq(PF.CSV_HEAD.length, 17, 'the existing report header is unchanged');
}


console.log('Help cross-check: portfolio code rule, note and target finish, project code and diagram colour');
{
  const t = (code) => PP.setPortfolioProps(base(), { code }).ok;
  eq([t('PRT 1'), t('PRT.1'), t('PRT#1@$%&'), t('PRT-1')], [false, false, true, true], 'the portfolio code is a file name: no spaces or periods; letters, digits and #$%&@ are fine');
  const r = PP.setPortfolioProps(base(), { note: 'Q4 plan', targetFinish: '2027-03-31' });
  eq([r.prog.props.note, r.prog.props.targetFinish], ['Q4 plan', '2027-03-31'], 'note and target finish are kept');
  ok(!PP.setPortfolioProps(base(), { targetFinish: '2027-02-30' }).ok, 'a date that is not on the calendar is refused');
  eq(PP.memberProps(base().members[0]).code + '|' + PP.memberProps(base().members[0]).color, '|', 'a project has no code and no colour until set');
  const a = PP.setMemberProps(base(), ['a'], { code: 'PR1', color: '#ff8800' });
  eq([a.ok, a.prog.members[0].props.code, a.prog.members[0].props.color], [true, 'PR1', '#ff8800'], 'project code and diagram colour are stored');
  ok(!PP.setMemberProps(a.prog, ['b'], { code: 'PR1' }).ok, 'the code is unique in the portfolio');
  ok(PP.setMemberProps(a.prog, ['a'], { code: 'PR1' }).ok, 'a project keeps its own code');
  ok(!PP.setMemberProps(base(), ['a', 'b'], { code: 'X' }).ok, 'one code cannot go to two projects');
  ok(!PP.setMemberProps(base(), ['a'], { color: 'red' }).ok, 'the colour is #rrggbb');
  ok(!PP.setMemberProps(base(), ['a'], { code: 'A B' }).ok, 'a code has no spaces');
}

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
