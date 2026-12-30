// Shared AI Agents top menu (7 items, AHR21, AHR22, AHR29) for both Classic/P6 Mode and Modern Mode.
import { buildMcpConfigJson, copyTextWithFallback } from '../windows/f215Model.ts';

export interface AiAgentMenuItemSpec {
  id: string;
  testid: string;
  label: string;
  hint?: string;
  sep?: boolean;
  feature: string;
}

export interface AiAgentApp {
  wsOpen?: (id: string, props?: Record<string, unknown>) => void;
  wsToast?: (msg: string) => void;
  setState?: (updater: (s: Record<string, unknown>) => Record<string, unknown>) => void;
  state?: {
    selection?: { id?: string; ids?: string[] } | string[] | null;
    selectedId?: string | null;
    sel?: string | null;
  };
}

export interface AiAgentContextItem {
  type: 'item' | 'sep';
  key: string;
  testid?: string;
  label?: string;
  note?: string;
  run?: () => void;
}

export interface ModernAiAgentMenuItem {
  key: string;
  label: string;
  hint: string;
  sep: boolean;
  act: { do: 'ai-agent'; id: string };
}

export const AI_AGENTS_ITEMS: readonly AiAgentMenuItemSpec[] = [
  { id: 'mnuAiConnect', testid: 'ai-menu-connect', label: 'Connect AI Agents...', hint: 'F173', feature: 'AHR23' },
  { id: 'mnuAiStatus', testid: 'ai-menu-status', label: 'Connection Status...', hint: 'F216', feature: 'AHR24' },
  { id: 'mnuAiChat', testid: 'ai-menu-chat', label: 'Chat', hint: 'F8', sep: true, feature: 'AHR11' },
  { id: 'mnuAiAskSel', testid: 'ai-menu-ask-selection', label: 'Ask Chat about Selection', feature: 'AHR22' },
  { id: 'mnuAiCopySetup', testid: 'ai-menu-copy-setup', label: 'Copy Setup for Other Agents', sep: true, feature: 'AHR29' },
  { id: 'mnuAiSkills', testid: 'ai-menu-skills', label: 'Skills...', hint: 'F206', feature: 'AHR26' },
  { id: 'mnuAiAbout', testid: 'ai-menu-about', label: 'What Can Agents Do?', sep: true, feature: 'AHR22' },
];

function openWin(app: AiAgentApp | null | undefined, id: string, props?: Record<string, unknown>): void {
  if (app && typeof app.wsOpen === 'function') app.wsOpen(id, props);
}

function toast(app: AiAgentApp | null | undefined, msg: string): void {
  if (app && typeof app.wsToast === 'function') app.wsToast(msg);
}

export function toggleScheduleChat(app: AiAgentApp | null | undefined): void {
  if (!app || typeof app.setState !== 'function') return;
  app.setState((s) => {
    const agent = (s.agent as Record<string, unknown> | undefined) || {};
    return { agent: { ...agent, drawerOpen: !agent.drawerOpen } };
  });
}

export function askChatAboutSelection(app: AiAgentApp | null | undefined): void {
  if (app && typeof app.setState === 'function') {
    app.setState((s) => ({ agent: { ...((s.agent as Record<string, unknown> | undefined) || {}), drawerOpen: true } }));
  }
  const rawSel = app && app.state && app.state.selection;
  const selId = (rawSel && (!Array.isArray(rawSel) ? (rawSel.id || (Array.isArray(rawSel.ids) && rawSel.ids[0])) : rawSel[0]))
    || (app && app.state && (app.state.selectedId || app.state.sel))
    || null;
  if (typeof window !== 'undefined') {
    window.setTimeout(() => {
      window.dispatchEvent(new CustomEvent('solv:chat-command', { detail: { type: 'ask-selection', activityId: selId } }));
    }, 60);
  }
}

export async function copyMcpSetup(app: AiAgentApp | null | undefined): Promise<void> {
  const origin = typeof window !== 'undefined' && window.location ? window.location.origin : 'http://127.0.0.1:33036';
  await copyTextWithFallback(buildMcpConfigJson(origin));
  toast(app, 'MCP setup copied to clipboard');
}

export function openWhatCanAgentsDo(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('solv:agents-about'));
  }
}

export function runAiAgentAction(id: string | undefined, app: any): unknown {
  switch (id) {
    case 'mnuAiConnect': return openWin(app, 'F173');
    case 'mnuAiStatus': return openWin(app, 'F216');
    case 'mnuAiChat': return toggleScheduleChat(app);
    case 'mnuAiAskSel': return askChatAboutSelection(app);
    case 'mnuAiCopySetup': return copyMcpSetup(app);
    case 'mnuAiSkills': return openWin(app, 'F206');
    case 'mnuAiAbout': return openWhatCanAgentsDo();
    default: return null;
  }
}

export const ACTIONS_AI_AGENTS: Record<string, (app: AiAgentApp | null | undefined) => unknown> = {
  mnuAiConnect: (app) => runAiAgentAction('mnuAiConnect', app),
  mnuAiStatus: (app) => runAiAgentAction('mnuAiStatus', app),
  mnuAiChat: (app) => runAiAgentAction('mnuAiChat', app),
  mnuAiAskSel: (app) => runAiAgentAction('mnuAiAskSel', app),
  mnuAiCopySetup: (app) => runAiAgentAction('mnuAiCopySetup', app),
  mnuAiSkills: (app) => runAiAgentAction('mnuAiSkills', app),
  mnuAiAbout: (app) => runAiAgentAction('mnuAiAbout', app),
};

export function getAiAgentsContextItems(app: AiAgentApp | null | undefined, onClose?: () => void): AiAgentContextItem[] {
  const out: AiAgentContextItem[] = [];
  for (const it of AI_AGENTS_ITEMS) {
    if (it.sep) out.push({ type: 'sep', key: 'sep-' + it.id });
    out.push({
      type: 'item',
      key: it.id,
      testid: it.testid,
      label: it.label,
      note: it.hint || '',
      run: () => {
        if (onClose) onClose();
        runAiAgentAction(it.id, app);
      },
    });
  }
  return out;
}

export function getModernAiAgentsItems(): ModernAiAgentMenuItem[] {
  return AI_AGENTS_ITEMS.map((it) => ({
    key: it.testid,
    label: it.label,
    hint: it.hint || '',
    sep: !!it.sep,
    act: { do: 'ai-agent', id: it.id },
  }));
}
