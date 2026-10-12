// Agent insights: what the dock's "Suggestions / sync" button posts on a project that has no agent history yet. The insights are the chat's OWN answers
// to four questions (critical path and finish, DCMA health, highest drag, overloaded resources) cut to a few lines, plus a start-here line, so every number
// equals what the chat says for the same question, on the day grid and on a Spider project (`answer` is app.agentAnswerQuery). Deterministic, no model,
// never edits the schedule. The wording is English like every agent reply; the dock chrome around it goes through tr().
//
//   buildInsights({ project, answer })   -> { items: [{ id, title, q, lines }], startHere, markdown }   (throws when every answer fails)
//   hasAgentHistory(sessions, tag)       -> true when a session of this project + version holds an agent message
//   runInsights(app, { auto })           -> { posted, skipped? }   pushes ONE generated message into the open chat; auto skips a project with history / an open chat
//   readInsightsOn / writeInsightsOn     the on / off choice of the button (localStorage, default off)
import * as Agent from './agent.js';

export const INSIGHT_QUESTIONS = Object.freeze({
  critical: 'Show critical path', health: 'Show DCMA schedule health', drag: 'Which activity has the most drag?', overload: 'How many overloaded resource-days are there?',
});
const Q = INSIGHT_QUESTIONS;
const PREF_KEY = 'airl.agent.insights.v1';
const rows = (text) => String(text || '').split('\n').map(s => s.trim()).filter(Boolean);
const bullet = (s) => '- ' + s;

export async function buildInsights({ project, answer }) {
  const acts = (project && project.activities) || [];
  if (!acts.length) return assemble(project, [{ id: 'empty', title: 'No activities yet', q: null, lines: [bullet('This project has no activities, so there is nothing to analyse yet.')] }], '**Start here:** add or import activities (Data tab or Import), then run the insights again.');
  const facts = { fail: '', drag: '' };
  let failed = 0;
  const ask = async (q) => rows(((await answer(q)) || {}).text);
  const section = async (id, title, text, make) => {
    const item = { id, title, q: text, lines: [] };
    try {
      const q = Agent.matchQuery(project, text, {});
      if (!q) throw new Error('the question was not understood');
      item.lines = (await make(await ask(q))).map(bullet);
    } catch (e) { failed++; item.lines = [bullet('Could not compute: ' + ((e && e.message) || e))]; }
    return item;
  };
  const items = [
    await section('critical', 'Critical path and finish date', Q.critical, (c) => c.slice(0, 2)),
    await section('health', 'Schedule health', Q.health, (c) => {
      const bad = c.filter(l => /^(FAIL|WARN) — /.test(l)).sort((a, b) => (a.startsWith('FAIL') ? 0 : 1) - (b.startsWith('FAIL') ? 0 : 1)).slice(0, 3);
      facts.blocked = /^Health checks blocked/.test(c[0] || '');
      facts.fail = bad.find(l => l.startsWith('FAIL')) || '';
      return [c[0], ...bad];
    }),
    await section('drag', 'Highest drag: where a day is won', Q.drag, async (c) => {
      if (!/^Highest removal-based drag/.test(c[0] || '')) { // no ranked list (none yet, still computing, not available): the chat's own sentence, then the zero-float activities
        const z = Agent.matchQuery(project, 'Which activities have zero float?', {});
        return [...c, ...(z ? await ask(z) : [])];
      }
      const top = c.slice(1).filter(l => !/^(Full table|The same values)/.test(l)).slice(0, 3);
      facts.drag = top[0] || '';
      return [c[0], ...top];
    }),
    await section('resources', 'Resource over-capacity', Q.overload, async (c) => {
      facts.over = /^\d/.test(c[0] || '');
      const out = [c[0]];
      for (const r of project.resources || []) { // peak demand of the overloaded resources: the chat's answer to the resource question
        const d = facts.over && c.find(l => l.startsWith(r.name + ': '));
        if (d && out.length < 7) out.push(d, ...(await ask({ type: 'resource', resource: r })));
      }
      return out;
    }),
  ];
  if (failed === items.length) throw new Error(items[0].lines[0].slice(2).replace(/^Could not compute: /, ''));
  const first = (facts.fail.match(/^FAIL — ([^:]+):/) || [])[1];
  const startHere = facts.blocked ? '**Start here:** break the precedence loop; nothing else is reliable until the schedule solves.'
    : first ? `**Start here:** fix "${first}", the worst failing health check; say "${Q.health}" for the list.`
    : facts.over ? '**Start here:** the plan is not resource-feasible; say "Level resources" to resolve it.'
    : facts.drag ? `**Start here:** ${facts.drag.split(':')[0]} carries the most drag, so shortening it moves the finish.`
    : '**Start here:** ask "Which activities are critical?" or pick a task preset in History.';
  return assemble(project, items, startHere);
}

function assemble(project, items, startHere) {
  const head = `**Insights for ${(project && project.name) || 'this project'}** · generated from the schedule rules; nothing was changed`;
  const markdown = [head, ...items.map(i => `**${i.title}**\n${i.lines.join('\n')}`), startHere].join('\n\n');
  return { items, startHere, markdown };
}

export const hasAgentHistory = (sessions, tag) => (sessions || []).some(s => s.project === tag.project && (s.version || '') === (tag.version || '') && (s.turns || []).some(t => t.role === 'agent'));

export async function runInsights(app, { auto = false } = {}) {
  const ag = app.state.agent;
  if (ag.busy) return { posted: false, skipped: 'busy' };
  if (auto) {
    if (app.sessions && hasAgentHistory(app.sessions.list(), app.agentProjectTag())) return { posted: false, skipped: 'history' };
    if (ag.msgs.length) return { posted: false, skipped: 'open-chat' };
  }
  const project = app.project;
  const r = await buildInsights({ project, answer: (q) => app.agentAnswerQuery(q) });
  if (app.project !== project) return { posted: false, skipped: 'changed' }; // another project was opened while the insights were built
  app.agentPush({ role: 'agent', text: r.markdown, generated: 'insights', mode: 'rules', chips: [], refs: [] });
  return { posted: true };
}

export function readInsightsOn(storage) { try { return JSON.parse(storage.getItem(PREF_KEY) || '{}').on === true; } catch { return false; } }
export function writeInsightsOn(storage, on) { try { storage.setItem(PREF_KEY, JSON.stringify({ on: !!on })); return true; } catch { return false; } }
