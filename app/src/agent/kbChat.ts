// The chat side of the knowledge base (KB-005) and of chat-triggered skills (SKL-001). Loaded on demand by state/agentChat.ts, only when the user has a wiki.
// A cited fact answers; sources that disagree become a question card (the agent never picks); a matching skill is offered, never run unasked.
import { kbAnswer, loadWiki, saveWiki, decideConflict } from '../workspace/logic/wiki.js';
import { matchChat } from '../workspace/logic/skills.ts';
import { makeQuestionCard, answerCard } from './agentCards.ts';
import type { QuestionCard } from './agentCards.ts';

export interface KbChatReply {
  role: 'agent';
  text: string;
  chips: unknown[];
  mode: 'rules';
  sources?: unknown;
  card?: QuestionCard;
}

export interface KeyOutputTarget {
  feature?: string;
  props?: Record<string, any>;
  tab?: string;
  ids?: string[];
  sub?: string;
}

export function kbReply(msg: string): KbChatReply | null {
  const w = loadWiki(), a = kbAnswer(w, msg);
  if (a) return { role: 'agent', text: a.text, chips: [], mode: 'rules', sources: a.sources, ...(a.card ? { card: makeQuestionCard({ ...a.card, ask: msg }) } : {}) };
  const pick = matchChat(w, msg);
  return pick ? { role: 'agent', text: 'The skill "' + pick.page.title + '" fits this question. Open Skills (Automation) to run it in the sandbox. It returns a change set and a cost breakdown; you apply it yourself.', chips: [], mode: 'rules' } : null;
}

/** Answering a conflict card is the person's decision between the sources: record it (only a human can). */
export function settleConflict(card: { conflictKey: string }, optionId: string | number): void {
  const w = loadWiki();
  decideConflict(w, card.conflictKey, optionId, { type: 'human', name: 'user' }, new Date().toISOString());
  saveWiki(w);
}

/** A card's Send: lock the card, record a conflict decision, then ask the question again (or send the chosen label). app = the App instance. */
export async function answerCardFor(app: Record<string, any>, t: unknown, optionId: string | number): Promise<void> {
  const m = app.state.agent.msgs.find((x: { t: unknown }) => x.t === t), r = m && m.card && answerCard(m.card, optionId); if (!r) return;
  app.setState((s: Record<string, any>) => ({ agent: { ...s.agent, msgs: s.agent.msgs.map((x: Record<string, any>) => (x.t === t ? { ...x, card: r.card } : x)) } }));
  if (m.card.conflictKey) { try { settleConflict(m.card, optionId); } catch { /* the reply below still names the open conflict */ } }
  app.agentSend(m.card.ask || r.text);
}

/** A key output's Open: a feature window, or a tab (and sub-tab, first activity). */
export function openOutput(app: Record<string, any>, o: KeyOutputTarget): void {
  if (o.feature) { app.wsOpen(o.feature, o.props); return; }
  app.setState((s: Record<string, any>) => ({ tab: o.tab, menu: null, ...(o.ids && o.ids[0] ? { selection: o.ids[0] } : {}), sub: o.sub && o.tab ? { ...s.sub, [o.tab]: o.sub } : s.sub }));
}
// The live analysis answers (analysisLive.js) load through this chunk, so their chunk list stays out of the entry script.
export const live = (...a: unknown[]): Promise<any> => import('./analysisLive.ts').then(L => (L.live as (...args: unknown[]) => any)(...a));
