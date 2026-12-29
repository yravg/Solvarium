// In-app routing of an @handle message to a roster agent (see agent/roster.js).
//
//  - kind 'app'   : answered here. System prompt = persona + the agent's knowledge pack + current project summary,
//                   sent through the existing model path (chat(system, messages)). No model connected: a rule-based
//                   answer quotes the matching section(s) of the pack and says so.
//  - kind 'hermes': this app does not run those bots; the reply is a card with the agent's memory model and a
//                   ready-to-paste hand-off prompt. It never pretends the bot answered.
// The model never edits the schedule. It may end its answer with one line `PROPOSE: <plain sentence>`; the caller feeds
// that sentence through the rule engine (agent.js resolveEditIntent), which validates it like any typed request.
import { rosterById, packInfo, rosterText } from './roster.js';
import { agentMentions, stripAgentMentions } from './mentions.js';

export interface RosterRoute {
  agent: Record<string, any>;
  ids: string[];
  question: string;
}

export interface PackSection {
  title: string;
  body: string;
}

export interface AgentAnswerResult {
  text: string;
  mode: string;
  label: string;
  propose: string | null;
  hit?: string[];
}

export interface AnswerAsAgentDeps {
  chat?: ((system: string, messages: Array<{ role: string; content: string }>) => Promise<string | { text?: string }>) | null;
  pack?: string;
  summaryText?: string | null;
  history?: Array<Record<string, any>>;
  lang?: string | null;
}

/** { agent, ids, question } for a message that addresses a roster agent; null otherwise. */
export function routeMention(message: string): RosterRoute | null {
  const ids = agentMentions(message);
  if (!ids.length) return null;
  return { agent: rosterById(ids[0]) || {}, ids, question: stripAgentMentions(message) };
}

export function memoryLabel(id: string): string {
  const i = packInfo(id);
  return i ? 'memory: knowledge pack ' + i.version + ' · ' + i.refreshed : 'memory: Hermes profile (not run here)';
}

export function buildAgentSystem(agent: Record<string, any>, pack: string, summaryText?: string | null, lang = 'en'): string {
  const brand = agent.brand ? ' You speak for ' + agent.brand + ' in the Solvarium Engine Suite.' : '';
  return [
    'You are ' + agent.name + ', a specialist agent inside Solvarium (scheduling & planning software). ' + rosterText(agent.role, 'en') + brand,
    'Answer ONLY from the KNOWLEDGE PACK and the PROJECT below. If the pack does not cover it, say so plainly; never invent dates, durations, floats, costs or file contents. Use Solvarium module names (SolvaGen, SolvaRisk ...). Be short and direct; tables for numbers.',
    lang === 'id' ? 'Reply in Indonesian; keep brand and technical terms unchanged.' : 'Reply in English.',
    'You never edit the schedule. To suggest a schedule change, end the answer with one line "PROPOSE: <one plain sentence the schedule agent can parse, using #ActivityId mentions>". The app validates it; the user must Accept.',
    '--- KNOWLEDGE PACK ---', pack, '--- PROJECT ---', String(summaryText || 'No project loaded.').slice(0, 1800),
  ].join('\n');
}

/** Pull a trailing `PROPOSE:` line out of a model answer. */
export function splitProposeLine(text: string): { text: string; propose: string | null } {
  const s = String(text || '');
  const m = s.match(/\n?\s*PROPOSE:\s*(.+)\s*$/i);
  return m ? { text: s.slice(0, m.index).trim(), propose: m[1].trim() } : { text: s.trim(), propose: null };
}

const STOP = new Set('the a an of to is are what how why does do can i you in on for and or with my me this that it be as at by from about'.split(' '));
const words = (s: unknown): string[] => String(s || '').toLowerCase().match(/[a-z0-9]{3,}/g)?.filter((w) => !STOP.has(w)) || [];

/** Sections ("## Title" + body) of a pack, without the Sources block. */
export function packSections(pack: string): PackSection[] {
  const parts = String(pack || '').split(/^## /m).slice(1);
  return parts.map((p) => { const nl = p.indexOf('\n'); return { title: p.slice(0, nl).trim(), body: p.slice(nl + 1).trim() }; }).filter((s) => s.title !== 'Sources');
}

/** Rule-based answer: the best keyword-matching section(s) of the pack, quoted. */
export function kbAnswer(agent: Record<string, any>, pack: string, question: string): { text: string; hit: string[] } {
  const q = words(question), secs = packSections(pack);
  const scored = secs.map((s) => {
    const hay = words(s.title + ' ' + s.body);
    const set = new Set(hay);
    const title = new Set(words(s.title));
    return { s, score: q.reduce((n, w) => n + (set.has(w) ? 1 : 0) + (title.has(w) ? 2 : 0), 0) };
  }).filter((x) => x.score > 0).sort((a, b) => b.score - a.score);
  const head = agent.name + ' · no model is connected, so this is quoted from my knowledge pack (' + memoryLabel(agent.id).replace('memory: ', '') + '). Connect a model on the Models tab for a reasoned answer.';
  if (!scored.length) return { text: head + '\n\nNothing in the pack matches that wording. Sections I cover: ' + secs.map((s) => s.title).join('; ') + '.', hit: [] };
  const top = scored.slice(0, 2);
  return { text: head + '\n\n' + top.map((x) => '**' + x.s.title + '**\n' + x.s.body.slice(0, 1400)).join('\n\n'), hit: top.map((x) => x.s.title) };
}

export function handoffPrompt(agent: Record<string, any>, question: string): string {
  const q = String(question || '').trim() || '(write your question here)';
  return 'To @' + agent.id + ' (' + agent.name + '): from Solvarium, ' + q + ' — please answer from your own notes and say which file or note you used.';
}

/** Footnote shown under in-app answers: deeper history lives with the live Hermes bot. */
export function liveBotNote(agent: Record<string, any>, question: string): string {
  return 'For deeper history ask the live Hermes bot (this app does not run it). Paste to ' + agent.id + ' in Discord/Hermes:\n' + handoffPrompt(agent, question);
}

/** Card for a Hermes-only profile (no in-app knowledge pack). Honest: not answered here. */
export function hermesCard(agent: Record<string, any>, question: string, lang = 'en'): string {
  return agent.name + ' (@' + agent.id + ') is a live Hermes profile bot. This app does not run it, so nothing answered your question.\n\n' +
    rosterText(agent.role, lang) + '\n\nMemory: ' + rosterText(agent.memory, lang) + '\n\n' + liveBotNote(agent, question);
}

const teamPack = (agent: Record<string, any>): string => ['## Role', rosterText(agent.role, 'en'), '## What it does here', ...agent.helps.map((h: string) => '- ' + h), '## Requests that run this work in the chat', ...agent.examples.map((e: string) => '- ' + e)].join('\n');

/**
 * A specialist under Skedy. The Editor needs no model: the wording itself goes to the rule engine (the caller's PROPOSE path, the user still Accepts).
 * shortcut: the other specialists answer from their role and the project summary, not by running their tools, because the tool path is agentSend in
 * state/agentChat.js; upgrade by letting a team mention fall through there with the handle stripped.
 */
async function teamAnswer({ agent, question }: RosterRoute, deps: AnswerAsAgentDeps, lang: string): Promise<AgentAnswerResult> {
  const mode = 'agent:' + agent.id + ':', label = agent.name, role = rosterText(agent.role, lang);
  if (agent.id === 'editor' && question) return { text: 'Editor: your request went to the rule engine. Nothing changes until you accept.', mode: mode + 'rules', label, propose: question };
  if (deps.chat && question) {
    try {
      const out = await deps.chat(buildAgentSystem(agent, teamPack(agent), deps.summaryText, lang), [...(deps.history || []) as Array<{ role: string; content: string }>, { role: 'user', content: question }]);
      const text = out && typeof out === 'object' ? out.text : out;
      if (text && String(text).trim()) { const sp = splitProposeLine(text); return { text: sp.text, mode: mode + 'llm', label, propose: sp.propose }; }
    } catch { /* fall through to the card */ }
  }
  const how = agent.ownScreen ? 'This work has its own screen and does not run from chat yet. ' + agent.examples[0]
    : 'Ask Skedy without the @ and this work runs now, for example:\n' + agent.examples.map((e: string) => '- ' + e).join('\n');
  return { text: agent.name + ': ' + role + '\n\n' + how, mode: mode + 'card', label, propose: null };
}

/**
 * Answer one routed message. deps: { chat(system, messages) | null, pack, summaryText, history, lang }.
 * Returns { text, mode, label, propose, hit? }; never throws for a model failure (falls back to the pack).
 */
export async function answerAsAgent(route: RosterRoute | Record<string, any>, deps: AnswerAsAgentDeps): Promise<AgentAnswerResult> {
  const { agent, question } = route as RosterRoute, lang = deps.lang || 'en', label = agent.name + ' · ' + memoryLabel(agent.id);
  if (agent.kind === 'team') return teamAnswer(route as RosterRoute, deps, lang);
  if (agent.kind !== 'app') return { text: hermesCard(agent, question, lang), mode: 'agent:' + agent.id + ':card', label, propose: null };
  const ask = question || 'Introduce yourself and what you can help with in this app.';
  if (deps.chat) {
    try {
      const out = await deps.chat(buildAgentSystem(agent, deps.pack || '', deps.summaryText, lang), [...(deps.history || []) as Array<{ role: string; content: string }>, { role: 'user', content: ask }]);
      const text = out && typeof out === 'object' ? out.text : out;
      if (text && String(text).trim()) { const sp = splitProposeLine(text); return { text: sp.text + '\n\n' + liveBotNote(agent, question), mode: 'agent:' + agent.id + ':llm', label, propose: sp.propose }; }
    } catch { /* fall through to the pack */ }
  }
  const k = kbAnswer(agent, deps.pack || '', ask);
  return { text: k.text + '\n\n' + liveBotNote(agent, question), mode: 'agent:' + agent.id + ':pack', label, propose: null, hit: k.hit };
}
