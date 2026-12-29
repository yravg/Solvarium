// CPA registry (docs/plans/community-plugins-agent.prd.md 5, 7): the five community plugins and the tools every door lists. The bridge
// (server/bridge/cpa.mjs), WebMCP (plugins/webmcp.js), server/bridge/registry.json and SKILL.md all read it, so the names never drift.
export interface CpaPluginEntry {
  id: string;
  name: string;
  mvp: boolean;
  milestone: number;
  tools: string[];
}

export interface CpaToolEntry {
  name: string;
  bridge: string;
  title: string;
  description: string;
  input: Record<string, Record<string, unknown>>;
  required: string[];
}

export interface CpaRegistrySnapshot {
  plugins: CpaPluginEntry[];
  tools: Array<{ name: string; bridge: string; title: string }>;
  doors: string[];
}

export const CPA_PLUGINS: CpaPluginEntry[] = [
  { id: 'cpa.fragnet', name: 'Fragnet and EOT kit', mvp: true, milestone: 1, tools: ['cpa_fragnet', 'cpa_help'] },
  { id: 'cpa.progress', name: 'Field progress capture', mvp: true, milestone: 1, tools: ['cpa_progress', 'cpa_help'] },
  { id: 'cpa.productivity', name: 'Productivity duration model', mvp: false, milestone: 4, tools: [] },
  { id: 'cpa.weather', name: 'Weather window planner', mvp: false, milestone: 4, tools: [] },
  { id: 'cpa.monthly', name: 'Monthly report and narrative', mvp: false, milestone: 5, tools: [] },
];

// input schemas shared by the bridge and WebMCP (JSON Schema, no extra keys)
const s = (description: string, extra: Record<string, unknown> = {}) => ({ type: 'string', description, ...extra });
export const FRAGNET_INPUT = { event: s('The delay event, for example "late permit"', { maxLength: 200 }), days: { type: 'integer', minimum: 1, maximum: 2000, description: 'The delay in working days' }, before: s('Activity ID the delay holds up: the fragnet goes between it and its predecessors', { maxLength: 64 }), after: s('Activity ID the delay follows: the fragnet goes between it and its successors', { maxLength: 64 }) };
export const PROGRESS_INPUT = { csv: s('The field sheet as CSV text (id, % complete, actual start, actual finish, remaining)', { maxLength: 5e6 }), base64: s('The field sheet as base64 (xlsx or csv)', { maxLength: 7e6 }), name: s('File name; its extension says csv or xlsx', { maxLength: 128 }) };
export const HELP_INPUT = { question: s('The question about a CPA plugin', { maxLength: 2000 }) };

export const CPA_TOOLS: CpaToolEntry[] = [
  { name: 'cpa_fragnet', bridge: 'solv.cpa.fragnet', title: 'Fragnet impact and draft EOT notice', description: 'A delay event becomes a one-activity fragnet on a copy: completion before and after, float used, critical path, entitlement with its assumptions, a draft EOT notice for review and the chat sentence that proposes it. Nothing is written.', input: FRAGNET_INPUT, required: ['event'] },
  { name: 'cpa_progress', bridge: 'solv.cpa.progress', title: 'Field progress preview', description: 'A field sheet (CSV or xlsx) matched to activities: status date, matched rows, refused rows with the reason, the changes and the preview text. Nothing is committed.', input: PROGRESS_INPUT, required: [] },
  { name: 'cpa_help', bridge: 'solv.cpa.help', title: 'Ask for help (answers, never edits)', description: 'Answers a question from the CPA plugin help pages with sources, or drafts a Community post the person previews.', input: HELP_INPUT, required: ['question'] },
  { name: 'cpa_registry', bridge: 'solv.cpa.registry', title: 'Plugins, tools and doors', description: 'The five community plugins, the CPA tools and the doors that list them.', input: {}, required: [] },
];
export const DOORS: string[] = ['chat', 'mcp', 'cli', 'webmcp'];

export function cpaRegistry(): CpaRegistrySnapshot {
  return { plugins: CPA_PLUGINS, tools: CPA_TOOLS.map(({ name, bridge, title }) => ({ name, bridge, title })), doors: DOORS };
}
