// Pinning tests for the 6 scheduling / agent correctness defects (docs/handoff/workflows-100.md)
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { loadKit } from './agent-harness.mjs';
import { formFor } from '../src/analysis/contract/forms.ts';
import { makeAgreement } from '../src/analysis/contract/seed.ts';
import { periodsFor, noticeRows } from '../src/analysis/contract/notices.ts';
import { noticeText } from '../src/agent/claims.ts';
import { progressAnswer } from '../src/agent/analysisLive.ts';
import { agentActions } from '../src/state/agent.ts';
import { baselineRev } from '../src/agent/answersApp.ts';

const here = (p) => JSON.stringify(fileURLToPath(new URL('../src/' + p, import.meta.url)).replace(/\\/g, '/'));
const kit = await loadKit({ extra: `export { Markdown } from ${here('views/AgentBits.jsx')};\n` });
const { E, Markdown } = kit;

let count = 0;
const ok = (c, m) => { assert.ok(c, m); count++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); count++; };

console.log('--- Defect 1: agentDecide preserves proposal calendars on Accept ---');
{
  const app = kit.makeApp(E.datasets.construction(), { startDate: '2024-07-15' });
  const calKey = app.project.defaultCal; // 'wd5'
  const curCal = app.project.calendars[calKey];
  eq(curCal.week[5], 0, 'Saturday is non-working initially');

  // Proposal carries modified calendars (6-day week: Saturday = 1)
  const modifiedCal = { ...curCal, week: [1, 1, 1, 1, 1, 1, 0] };
  const propCalendars = { ...app.project.calendars, [calKey]: modifiedCal };

  const msgT = 10001;
  app.state.agent.msgs.push({
    t: msgT,
    role: 'agent',
    proposal: {
      id: 'prop-cal-1',
      status: 'pending',
      summary: 'Change calendar to 6-day week',
      edits: [],
      calendars: propCalendars,
    },
  });

  await app.agentDecide(msgT, true);
  eq(app.project.calendars[calKey].week[5], 1, 'Accept preserves proposal calendar change (Saturday = 1)');
}

console.log('--- Defect 2: NEC4 seed stores 8 weeks as 56 days; periodsFor unit must agree (days) ---');
{
  const necSeed = makeAgreement({ formId: 'nec4-ecc-a' });
  const form = formFor('nec4-ecc-a');
  const p = periodsFor(form.notice, necSeed.noticePeriods);
  eq(p.delayDays, 56, 'delayDays is 56');
  eq(p.unit, 'calendar', 'unit is calendar (days), not week');

  const rows = noticeRows([{ id: 'E1', label: 'E1', date: '2024-07-01' }], p, null, '2024-07-02');
  eq(rows[0].noticeDue, '2024-08-26', 'noticeDue is 2024-07-01 + 56 days = 2024-08-26, not + 56 weeks');

  const txt = noticeText({ rows, periods: p, periodsSrc: 'Contract · Agreement', today: '2024-07-02', horizon: 60 });
  ok(txt.includes('56 calendar days'), 'notice text cites 56 calendar days, not 56 weeks');
}

console.log('--- Defect 3: Progress preview prints progDate as formatted calendar date ---');
{
  const p = E.buildConstruction();
  const START = '2024-07-01';
  const env = { project: p, meta: { startDate: START, rev: 'Rev 0' }, schedule: { cpm: (x) => E.solveCPM(x) } };
  const res = progressAnswer('Record progress as of 15/07/2024: A2 50%', env);
  const text = (res.text || []).map(x => typeof x === 'string' ? x : x.b || '').join('');
  const m = text.match(/progDate:\s*([^\s→]+)\s*→\s*([^\n\r]+)/);
  ok(m != null, 'preview includes progDate change');
  if (m) {
    ok(!/^\d+$/.test(m[2].trim()), `progDate should be calendar date, not raw number: "${m[2].trim()}"`);
    ok(/\d{2}\/\d{2}\/\d{4}/.test(m[2]), `progDate should be dd/mm/yyyy date, got: "${m[2].trim()}"`);
  }
}

console.log('--- Defect 4: Markdown renders ## headings as headings ---');
{
  const res = Markdown({ text: 'Draft:\n\n## Section 1\n\nParagraph text.' });
  const blocks = res.props.children;
  const hBlock = blocks.find(b => b && (b.type === 'h2' || b.type === 'h3' || b.type === 'h4'));
  ok(hBlock != null, 'Markdown should render ## as a heading element (h2/h3/h4)');
  ok(hBlock && hBlock.type === 'h3', '## maps to h3 heading');
}

console.log('--- Defect 5: Prefixes plain answers with Earlier on similar projects only when edit proposal ---');
{
  const mockHit = {
    id: 'm1',
    cls: { eng: 'airl', type: 'buildings', size: 'any' },
    edit: { summary: 'Shift A1 by 2 days' },
  };
  const app = {
    state: { agent: { msgs: [] } },
    _agentTurn: { mem: [mockHit] },
    setState(fn) { this.state = fn(this.state); },
    agentPush: agentActions.agentPush,
  };

  // Case A: Action proposal (not an edit proposal)
  app.agentPush({
    role: 'agent',
    text: 'Baseline set.',
    proposal: { action: { kind: 'set_baseline' }, summary: 'Set baseline' },
  });
  const msgA = app.state.agent.msgs[0];
  ok(!msgA.text.startsWith('Earlier on similar projects'), 'Action proposal should NOT be prefixed with Earlier on similar projects');

  // Case B: Dash proposal (not an edit proposal)
  app.agentPush({
    role: 'agent',
    text: 'Dashboard configured.',
    proposal: { dash: { title: 'KPIs' } },
  });
  const msgB = app.state.agent.msgs[1];
  ok(!msgB.text.startsWith('Earlier on similar projects'), 'Dash proposal should NOT be prefixed with Earlier on similar projects');

  // Case C: Plain answer without proposal
  app.agentPush({
    role: 'agent',
    text: 'The completion date is 15/11/2024.',
  });
  const msgC = app.state.agent.msgs[2];
  ok(!msgC.text.startsWith('Earlier on similar projects'), 'Plain answer should NOT be prefixed with Earlier on similar projects');

  // Case D: Edit proposal (should be prefixed)
  app.agentPush({
    role: 'agent',
    text: 'Change duration of A1.',
    proposal: { edits: [{ activityId: 'A1', field: 'duration', after: 5 }] },
  });
  const msgD = app.state.agent.msgs[3];
  ok(msgD.text.startsWith('Earlier on similar projects: 1 edit'), 'Edit proposal SHOULD be prefixed with Earlier on similar projects');
}

console.log('--- Defect 6: costControlChat imports and reuses baselineRev from answersApp.js ---');
{
  const src = (await import('node:fs')).readFileSync(fileURLToPath(new URL('../src/agent/costControlChat.ts', import.meta.url)), 'utf8');
  ok(/import\s*\{[^}]*baselineRev[^}]*\}\s*from\s*['"]\.\/answersApp\.[jt]s['"]/.test(src), 'costControlChat imports baselineRev from ./answersApp.ts');
  ok(/baselineRev\(app,\s*revs\)/.test(src), 'costControlChat reuses baselineRev in basisOf');
}

console.log(`\nAll 6 defect pinning checks passed (${count} assertions)`);
