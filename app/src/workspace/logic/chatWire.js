// Chat skills that sit on workspace logic (SCN-003, TLC-004, TLC-010). state/agentChat.js agentSend loads this module only when the wording asks for
// one of them, so nothing here is in the entry script. Each skill returns the agent reply ({ role, text, ... }) or null (the normal chat path goes on).
//
//   chatWire(app, msg)        the dispatcher agentSend calls
//   chatScenarios(app, msg)   "Compare: A vs B; C" -> one scenario per what-if (creator agent, parent = the schedule on screen) + the comparison table
//   chatTlChart(app, msg)     "make a TL chart [from 0 to 1200 in 12 spans]" -> a NEW chart in the library, the mapping used, what was left off, and a
//                             report (Markdown) with the chart embedded as an SVG image
import { promptScenarios } from './optRun.js';
import { scenarioMeta } from './scenarioOps.js';
import { parseGeometry, deriveChart, libraryOf, addChart, toF72 } from '../../analysis/tlchart/derive.js';
import { setupOf, lobModel, lobScene, lobSvg } from './lob.js';

export const WANTS_SCENARIOS = /^\s*(?:compare|what\s+if)\b.*(?:\svs\.?\s|\sversus\s|;)/i;
export const WANTS_TLCHART = /\b(?:make|create|build|draw|derive)\b.*\b(?:tl|time[- ]location)\s+chart\b/i;

export function chatScenarios(app, msg) {
  const live = app.project, S = app.schedule(); // AGT-001
  const solve = (p) => { const r = S.cpm(p); return { makespan: app.span(r), res: r }; };
  const cost = (p, r) => { try { return S.costs(p, r.res).total; } catch { return null; } };
  const x = promptScenarios(live, msg, solve, cost);
  if (!x.scenarios.length) return null;
  let list = app.scenarios || [];
  const names = [];
  for (const s of x.scenarios) {
    const meta = scenarioMeta(list, { name: s.name, creator: 'agent', dataDate: app.state.startDate || null, parent: app.activeScenarioId || null });
    names.push(meta.name);
    list = [...list, { ...meta, prompt: s.prompt, note: s.prompt, project: app.cloneProject(s.project), base: app.cloneProject(live).activities, order: (app.order || []).slice(), orderRule: app.orderRule, changeBaseline: app.changeBaseline || null, wasLeveled: false }];
  }
  app.scenarios = list; app.saveScenarios(); app.setState(s => ({ scenRev: (s.scenRev || 0) + 1 }));
  const n = x.scenarios.length;
  return {
    role: 'agent', mode: 'rules', chips: [], scenarios: names,
    text: [`${n} scenario${n > 1 ? 's' : ''} created from one request (finish in ${app.unit()}, CPM). The open schedule is unchanged; switch, review or merge them in the Scenarios window.`, '', x.table,
      ...(x.skipped.length ? ['', 'Not made:', ...x.skipped.map(k => `- "${k.prompt}": ${k.why}`)] : [])].join('\n'),
  };
}

/** The chart as an SVG string, drawn by the same functions the time-location window uses. */
export function chartSvg(project, plan, chart) {
  const ext = { ...(project.ext || {}), F72: toF72(chart) };
  return lobSvg(lobScene(lobModel(project, plan, setupOf(ext), ext), { width: 900, height: 560, title: chart.name }));
}

export function chatTlChart(app, msg) {
  const p = app.project, r = deriveChart(p, { geometry: parseGeometry(msg) });
  if (!r.ok) return { role: 'agent', mode: 'rules', chips: [], warn: true, text: r.message };
  const saved = addChart(libraryOf(p.ext), r), chart = saved.lib.charts[saved.lib.charts.length - 1];
  app.wsSetExt('TLC', saved.lib, 'Time-location chart saved · ' + saved.name);
  const map = ['| Activity | Position from | Start | Finish |', '|---|---|---|---|', ...r.mapping.slice(0, 15).map(m => `| ${m.id} ${m.name} | ${m.source}: ${m.token} | ${m.xs} | ${m.xf} |`)];
  const off = r.excluded.length ? ['', `Left off (${r.excluded.length}): ` + r.excluded.slice(0, 12).map(e => `${e.id} (${e.reason})`).join(', ') + (r.excluded.length > 12 ? ', …' : '')] : [];
  const head = `Time-location chart "${saved.name}" saved as a new chart (${r.summary}). No other chart was changed. Positions are ${r.dataSource === 'udf' ? 'read from the UDFs' : 'kept in the chart only, not written to the schedule'}.`;
  const body = [head, '', 'Mapping used' + (r.mapping.length > 15 ? ` (first 15 of ${r.mapping.length})` : '') + ':', '', ...map, ...off];
  let svg = ''; try { svg = chartSvg(p, app.curSchedule(), chart); } catch { /* the report goes without the picture */ }
  const img = svg ? ['', `![${saved.name}](data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svg)))})`] : [];
  return {
    role: 'agent', mode: 'rules', chips: [], chartId: saved.id,
    text: [...body, '', 'Open the Time-location window, tab From schedule, to open, rename or write it back as UDFs.'].join('\n'),
    skillRun: { title: 'Time-location chart report · ' + saved.name, open: { feature: 'F72' }, file: 'time-location-chart.md', markdown: ['# ' + saved.name, '', ...body, ...img].join('\n') },
  };
}

export const chatWire = (app, msg) => (WANTS_TLCHART.test(msg) ? chatTlChart(app, msg) : WANTS_SCENARIOS.test(msg) ? chatScenarios(app, msg) : null);
