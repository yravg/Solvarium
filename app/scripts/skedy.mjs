// Skedy CLI (plugins/skedy): industry packs, contracts, standards, schedule review, update cycle and the
// offshore scenarios, from the same code the app runs. Plain text; --json for JSON.
//   node scripts/skedy.mjs packs | pack <id> | contract <id> | standard <id>
//   node scripts/skedy.mjs review <file> [--industry <id>]
//   node scripts/skedy.mjs update <baseline> <v2> [<v3> ...]
//   node scripts/skedy.mjs scenario [<id>]
// Never writes into the repo: --out <file> is allowed only under app/.probe/ (gitignored).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const flag = (n) => { const i = argv.indexOf(n); if (i < 0) return null; const v = argv[i + 1]; argv.splice(i, 2); return v; };
const json = (() => { const i = argv.indexOf('--json'); if (i < 0) return false; argv.splice(i, 1); return true; })();
const industryArg = flag('--industry');
const outArg = flag('--out');
const [cmd, ...rest] = argv;

const say = (s = '') => process.stdout.write(s + '\n');
const die = (s) => { process.stderr.write(s + '\n'); process.exit(1); };
const unavailable = (mod) => { say(`not available yet: ${mod}`); process.exit(0); };
const table = (rows, cols) => {
  const w = cols.map(c => Math.max(c.length, ...rows.map(r => String(r[c] ?? '').length)));
  return [cols, ...rows.map(r => cols.map(c => r[c] ?? ''))].map(r => r.map((v, i) => String(v).padEnd(w[i])).join('  ').trimEnd()).join(String.fromCharCode(10));
};
const out = (text, data) => {
  const body = json ? JSON.stringify(data, null, 2) : text;
  if (!outArg) return say(body);
  const probe = path.join(APP, '.probe') + path.sep;
  const target = path.resolve(outArg);
  if (!target.startsWith(probe)) die(`--out must be under ${probe}`);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, body + '\n');
  say(`wrote ${target}`);
};

/** Import a repo module, or null when its file is not in this checkout. */
const load = async (rel) => {
  const f = path.join(APP, rel);
  return fs.existsSync(f) ? import(pathToFileURL(f).href) : null;
};
const needFile = (p) => { if (!p) die('missing path argument'); if (!fs.existsSync(p)) die(`file not found: ${p}`); return p; };
const mustPack = async () => (await load('src/agent/industry/index.js')) || unavailable('src/agent/industry/index.js');

const jsonSafe = (o) => JSON.parse(JSON.stringify(o, (k, v) => (v instanceof RegExp ? String(v) : v)));
const standardsOf = (I, p) => (p.standards || []).map(s => (typeof s === 'string' ? (I.standardById && I.standardById(s)) || { id: s } : s));
const cal = (c) => (c ? `${c.workdays}d/wk ${c.hoursPerDay}h` : '');

async function loadRevision(file, i) {
  const [{ readSchedule }, { revisionFromRead }] = await Promise.all([
    import(pathToFileURL(path.join(APP, 'src/io/readSchedule.js')).href),
    import(pathToFileURL(path.join(APP, 'src/analysis/forensics/rev.js')).href),
  ]);
  const buf = fs.readFileSync(needFile(file));
  const res = readSchedule(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), path.basename(file));
  if (!res.project) die(`not a schedule file: ${file}`);
  return { res, rev: revisionFromRead(res, path.basename(file)) };
}

const commands = {
  async packs() {
    const I = await mustPack();
    const rows = I.INDUSTRY_PACKS.map(p => ({ id: p.id, label: p.label, calendar: cal(p.calendar), cadence: p.cadence, contracts: (p.contracts || []).length }));
    out(table(rows, ['id', 'label', 'calendar', 'cadence', 'contracts']), rows);
  },
  async pack(id) {
    const I = await mustPack();
    const p = I.packById(id);
    if (!p) die(`unknown pack: ${id || '(none)'}. Try: skedy.mjs packs`);
    const lines = [`${p.id}: ${p.label}`, p.summary || '', `calendar: ${cal(p.calendar)}${p.calendar && p.calendar.note ? ' - ' + p.calendar.note : ''}`, `cadence: ${p.cadence}`,
      `contracts: ${(p.contracts || []).join(', ')}`, 'standards:', ...standardsOf(I, p).map(s => `  ${s.code || s.id}${s.title ? ' - ' + s.title : ''}`),
      'scopes:', ...(p.scopes || []).map(s => `  ${s.id}: ${s.label}`), 'milestones: ' + (p.milestones || []).join(', '),
      'sequences: ' + (p.sequences || []).map(s => s.join(' -> ')).join('; '), 'kpis: ' + (p.kpis || []).join('; ')];
    out(lines.join('\n'), jsonSafe(p));
  },
  async contract(id) {
    const I = await mustPack();
    const c = I.contractById(id);
    if (!c) die(`unknown contract: ${id || '(none)'}. Ids: ${I.CONTRACTS.map(x => x.id).join(', ')}`);
    out([`${c.id}: ${c.label} (${c.family})`, ...['programme', 'updates', 'notices', 'eot', 'damages', 'float', 'note'].filter(k => c[k]).map(k => `${k}: ${c[k]}`), ...(c.verify ? ['verify against your contract: ' + c.verify.join('; ')] : [])].join('\n'), c);
  },
  async standard(id) {
    const I = await mustPack();
    const s = I.standardById(id);
    if (!s) die(`unknown standard: ${id || '(none)'}. Ids: ${I.STANDARDS.map(x => x.id).join(', ')}`);
    out(`${s.id}: ${s.code} - ${s.title}\nuse: ${s.use}`, s);
  },
  async review(file) {
    needFile(file);
    const I = await mustPack();
    const PC = (await load('src/agent/plannerChecks.js')) || unavailable('src/agent/plannerChecks.js');
    const E = await import(pathToFileURL(path.join(APP, 'src/engine/engine.js')).href);
    const D = await import(pathToFileURL(path.join(APP, 'src/agent/dcma.js')).href);
    const { res, rev } = await loadRevision(file);
    const project = res.project;
    const id = industryArg || I.detectIndustry([project.name, rev.label].filter(Boolean).join(' '));
    const pack = id ? I.packById(id) : null;
    if (industryArg && !pack) die(`unknown pack: ${industryArg}. Try: skedy.mjs packs`);
    const cpm = E.solveCPM(project);
    if (!cpm || !cpm.ok) die(`CPM failed: ${cpm && cpm.error}`);
    const findings = D.runHealth(project, cpm);
    const sum = D.dcmaSummary(findings);
    const lines = [`${path.basename(file)}: ${project.activities.length} activities, finish day ${cpm.makespan}, data start ${rev.startDate}`,
      `industry: ${pack ? pack.id : 'not detected (use --industry <id>)'}`, `DCMA: ${typeof sum === 'string' ? sum : JSON.stringify(sum)}`];
    for (const f of findings.filter(x => x.status !== 'pass')) lines.push(`  ${f.status} ${f.no || f.code || ''} ${f.id}: ${f.message}`);
    let review = null;
    if (pack) {
      const planner = { concepts: pack.concepts, sequences: pack.sequences, milestones: pack.milestones, exclusive: (pack.resources || []).filter(r => r.exclusive).map(r => r.name) };
      review = PC.plannerReview(planner, { project, problems: [] }, { workdays: pack.calendar && pack.calendar.workdays });
      lines.push(`planner checks (${pack.id}): ${review.score}/100`);
      // shortcut: the calendar check reads a builder spec's workdays; an imported file keeps its own calendars, so it is not judged here
      for (const c of review.checks) lines.push(c.id === 'calendar' && !c.pass ? `  skip calendar: imported file keeps its own calendars (pack expects ${cal(pack.calendar)})` : `  ${c.pass ? 'pass' : 'MISS'} ${c.id}: ${c.detail}`);
    }
    out(lines.join('\n'), { file: path.basename(file), industry: pack && pack.id, finish: cpm.makespan, dcma: findings, planner: review });
  },
  async update(...files) {
    if (files.length < 2) die('usage: skedy.mjs update <baseline> <v2> [<v3> ...]');
    files.forEach(needFile);
    const U = (await load('src/agent/update/periodUpdate.js')) || unavailable('src/agent/update/periodUpdate.js');
    const versions = [];
    for (const f of files) versions.push((await loadRevision(f)).rev);
    const rows = U.updateCycle(versions);
    const lines = [];
    for (const r of rows) {
      lines.push(`${r.label}  data date ${r.dataDate}  finish ${r.finish.current}  vs last ${r.finish.movePrev} wd  vs baseline ${r.finish.moveBase} wd`);
      for (const n of r.narrative) lines.push(`  ${n}`);
    }
    out(lines.join('\n'), rows);
  },
  async scenario(id) {
    const S = await load('src/agent/workflow/scenarioRun.js');
    const O = await load('src/agent/samples/offshoreScenarios.js');
    if (!S || !O) unavailable('src/agent/workflow/scenarioRun.js');
    const list = id ? [O.scenarioById(id)] : O.OFFSHORE_SCENARIOS;
    if (list.some(s => !s)) die(`unknown scenario: ${id}. Ids: ${O.OFFSHORE_SCENARIOS.map(s => s.id).join(', ')}`);
    const results = [];
    const lines = ['scenario          stage    passes  detail'];
    for (const sc of list) {
      const r = await S.runScenario(sc, { today: '2026-11-02' });
      results.push(r);
      for (const st of r.stages) lines.push(`${sc.id.padEnd(17)} ${st.stage.padEnd(8)} ${st.value.padEnd(7)} ${st.detail.slice(0, 110)}`);
      lines.push(`${sc.id.padEnd(17)} score    ${r.score}  (${r.pending.length} pending)`);
    }
    out(lines.join('\n'), results);
  },
  async cadence(mode, ...files) {
    if (!mode || !['daily', 'weekly', 'monthly', 'all'].includes(mode) || !files.length) {
      die('usage: skedy.mjs cadence <daily|weekly|monthly|all> <file1> [<file2> ...]');
    }
    files.forEach(needFile);
    const C = (await load('src/agent/workflow/plannerCadence.js')) || unavailable('src/agent/workflow/plannerCadence.js');
    const E = await import(pathToFileURL(path.join(APP, 'src/engine/engine.js')).href);
    const versions = [];
    for (const f of files) versions.push((await loadRevision(f)).rev);
    if (mode === 'daily') {
      const active = versions[versions.length - 1];
      const res = await C.runDailyPlannerWork({ E, project: active.project, startDate: active.startDate });
      if (!res.ok) die(res.error);
      const d = res.value;
      const lines = [
        `DAILY PLANNER CADENCE · DD ${d.dataDateIso} · Forecast Finish ${d.forecastFinishIso}`,
        `  48h work-fronts: ${d.lookahead48h.count} · 14d lookahead: ${d.lookahead14d.count} · OOS: ${d.hygiene.outOfSequenceIds.length}`,
        `  ${d.hygiene.logicCheck}`,
        `  ${d.hygiene.levelingCheck}`,
        ...d.fieldTriage.map((t) => `  triage: ${t.summary} [${t.severity}]`),
      ];
      return out(lines.join('\n'), d);
    }
    const revs = versions.length >= 2 ? versions : [versions[0], versions[0]];
    if (mode === 'weekly') {
      const res = await C.runWeeklyPlannerWork({ E, versions: revs });
      if (!res.ok) die(res.error);
      const w = res.value;
      const lines = [
        `WEEKLY PLANNER CADENCE · ${w.versionLabel} (DD ${w.dataDate}) · DCMA ${w.dcmaScore}`,
        ...w.narrative.map((n) => `  ${n}`),
        `  3-week lookahead: ${w.lookahead3WeekCount} activities`,
        ...w.explore.scenarios.map((s) => `  ALICE what-if [${s.name}]: best ${s.bestCalendarDays}d (${s.deltaDaysVsBase >= 0 ? '+' : ''}${s.deltaDaysVsBase}d vs base)`),
      ];
      return out(lines.join('\n'), w);
    }
    if (mode === 'monthly') {
      const res = await runMonthlyCli(C, E, revs);
      return out(res.lines.join('\n'), res.data);
    }
    const res = await C.runFullCadenceSuite({ E, versions: revs });
    if (!res.ok) die(res.error);
    const v = res.value;
    const lines = [
      `SKEDY FULL PLANNER CADENCE SUITE · ${v.project} (${v.activeVersion})`,
      `  [Daily]   DD ${v.daily.dataDateIso} · 14d lookahead ${v.daily.lookahead14d.count} acts · ${v.daily.fieldTriage.length} field notes triaged`,
      `  [Weekly]  Finish ${v.weekly.finish.current} (vs prev ${v.weekly.finish.movePrev} wd, vs BL ${v.weekly.finish.moveBase} wd) · ${v.weekly.explore.scenarios.length} ALICE scenarios`,
      `  [Monthly] SPI ${v.monthly.eva.spi} · CPI ${v.monthly.eva.cpi} · P50 ${v.monthly.risk.sim.p50} / P80 ${v.monthly.risk.sim.p80} · ${v.monthly.reportsSummary.starterReportsReady} P6 reports`,
    ];
    return out(lines.join('\n'), v);
  },
};

async function runMonthlyCli(C, E, revs) {
  const res = await C.runMonthlyPlannerWork({ E, versions: revs });
  if (!res.ok) die(res.error);
  const { rawSim, ...cleanRisk } = res.value.risk;
  const m = { ...res.value, risk: cleanRisk };
  const lines = [
    `MONTHLY CONTROLS CADENCE · ${m.versionLabel} (DD ${m.dataDate})`,
    `  EVA: BAC $${m.eva.bac.toLocaleString('en-US')} · SPI ${m.eva.spi} · CPI ${m.eva.cpi} · EAC $${m.eva.eac.toLocaleString('en-US')} · TCPI ${m.eva.tcpi}`,
    `  Funding F64: ${m.eva.fundingTranches.count} tranches ($${m.eva.fundingTranches.unlocked.toLocaleString('en-US')} / $${m.eva.fundingTranches.total.toLocaleString('en-US')})`,
    `  Monte Carlo (${m.risk.sim.iterations} it): P10 ${m.risk.sim.p10} · P50 ${m.risk.sim.p50} · P80 ${m.risk.sim.p80} · P90 ${m.risk.sim.p90}`,
    `  Reports ready: 7 F37 formal packs + ${m.reportsSummary.starterReportsReady} P6 starter reports`,
  ];
  return { lines, data: m };
}

if (!cmd || !commands[cmd]) {
  say('usage: node scripts/skedy.mjs <packs|pack <id>|contract <id>|standard <id>|review <file>|update <baseline> <v2>...|scenario [id]|cadence <daily|weekly|monthly|all> <files...>> [--json] [--industry <id>] [--out <file under app/.probe>]');
  process.exit(cmd ? 1 : 0);
}
await commands[cmd](...rest);
