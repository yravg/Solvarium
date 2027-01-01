// The intent table and the preset questions, split out of analysisTools.js: state/agentChat.ts (in the entry chunk) reads them synchronously, the answers themselves (analysisTools.js and the reports pack behind it) load on demand there.
// T-61-06: one intent per delivered module (phases 4 to 9). The schedule-changing ones come first so "cleanse to lift the quality score" is a cleanse, not a quality read-out.

import {
  requireAgentWasm,
  requireAgentWasmNullable,
  wasmDetectAnalysisIntent,
  wasmPresetQuestion,
} from '../engine/agentWasmBridge.ts';

export interface AnalysisIntentSpec {
  key: string;
  module: string;
  re: RegExp;
}

export interface AnalysisPreset {
  key: string;
  label: string;
  q: string;
}

export const ANALYSIS_INTENTS: readonly AnalysisIntentSpec[] = [
  // CPA-030: a question about a CPA add-in (why / how ... fragnet, tie-in, field sheet, refused row) is help, never an edit; "fragnet: ..." stays the action
  { key: 'cpahelp', module: 'Add-ins · Help', re: /^\s*(?:why|how|what|when|which|can|does|do|is)\b(?![^?]*:)[^?]*\b(?:fragnet|tie[- ]?ins?|tied|field (?:progress|sheet)|progress sheet|refused rows?|eot notice)\b/i },
  // T-39-10: the 'Fix open ends' preset runs the cleanse open-end and lead rules, so it lands as a cleanse proposal
  { key: 'openends', module: 'Assurance · Cleanse', re: /\bfix\s+(?:the\s+)?(?:open\s+ends?|housekeeping)\b/i },
  { key: 'cleanse', module: 'Assurance · Cleanse', re: /\bcleanse\b|clean up the (?:schedule|logic)/i },
  // WF-T03: an EoT / TIA question that is not a summary runs the fragnet engine too (it asks for the event when the question gives none); "summarise the delay analysis" / "EoT register" / "TIA result" stay the saved-findings read-out ('forensic' below)
  { key: 'fragnet', module: 'Forensics · TIA', re: /\bfragnet|^(?!.*\b(?:summar\w*|register|findings?|half[- ]step|reports?|results?|windows?)\b).*\b(?:eot|tia|extension of time|time[- ]impact|entitle(?:ment|d)?)\b/i },
  { key: 'uncertainty', module: 'Risk · Uncertainty', re: /uncertainty|three[- ]point (?:ranges?|template)/i },
  // US-RR01: AI-assisted risk identification. "risk drivers" stays the Exposure read-out (riskdrivers below).
  { key: 'risks', module: 'Risk · Register', re: /\bidentify\s+(?:the\s+|any\s+|new\s+|possible\s+)?risks?\b(?!\s+drivers?)|\brisk\s+identification\b|\bpropose\s+(?:new\s+)?risks?\b|\bwhat\s+(?:could|might)\s+go\s+wrong\b/i },
  { key: 'progress', module: 'Projects · Progress', re: /(?:record(?:ing)?|update|apply|commit) progress|progress (?:update|round)/i },
  { key: 'diff', module: 'Forensics · Compare', re: /forensic diff|\bdiff\b|what changed|compare (?:update|rev)/i },
  { key: 'guards', module: 'Assurance · Logic guards', re: /logic (?:check|guard)s?|\bloops?\b/i },
  { key: 'forensic', module: 'Forensics · Delay analysis', re: /\btia\b|half[- ]step|\beot\b|extension of time|delay analysis|delay claims?|forensic (?:findings?|summary|result)/i },
  { key: 'report', module: 'Reports · Pack', re: /report pack|narrative|which reports|ready (?:to|for) (?:report|issue)|issue (?:the )?report/i },
  { key: 'monthly', module: 'Reports · Monthly', re: /\bmonthly\b|this month'?s? (?:metrics|report)|spi\s?\(?t\)?|month[- ]end/i },
  { key: 'riskdrivers', module: 'Risk · Exposure', re: /risk drivers?|top drivers?|tornado|criticality|biggest risks?|what puts the finish at risk/i },
  { key: 'pdate', module: 'Risk · Monte Carlo', re: /\bp\s?(50|80|90)\b|confidence|probabilit/i },
  { key: 'costcurve', module: 'Time–Cost · Curve', re: /cost curve|time\W{0,3}cost|least[- ]duration|cost of (?:finishing|recover)|what does (?:it|acceleration) cost/i },
  { key: 'crash', module: 'Time–Cost · Crash', re: /\bcrash|least[- ]cost|compress/i },
  // T-28-11: the health scorecard composite, cited with the version and data date it was read from
  { key: 'health', module: 'Assurance · Scorecard', re: /\bhealth\s+(?:score|scorecard|report)\b|\bscorecard\b/i },
  { key: 'quality', module: 'Assurance · DCMA', re: /\bscore\b|quality|dcma/i },
  { key: 'trace', module: 'Reports · Trace', re: /\btrace\b|why\b.*\b([A-Z]+\d+)\b|what drives|driving/i },
];
export const detectAnalysisIntent = (q: string): string | null =>
  requireAgentWasmNullable('detectAnalysisIntent', wasmDetectAnalysisIntent<string | null>(String(q || '')), () => null);
// Presets: one question per module; the Agent tab lists them as the Analysis group.
export const ANALYSIS_PRESETS: readonly AnalysisPreset[] = [
  { key: 'pdate', label: 'P80 finish', q: 'What is the P80 finish?' },
  { key: 'quality', label: 'Quality score', q: 'What is the schedule quality score?' },
  { key: 'health', label: 'Health score', q: 'What is the health score?' },
  { key: 'guards', label: 'Logic guards', q: 'Run the logic checks' },
  { key: 'diff', label: 'Forensic diff', q: 'Run a forensic diff of the last two revisions' },
  { key: 'monthly', label: 'Monthly metrics', q: 'Show the monthly metrics' },
  { key: 'trace', label: 'Trace an activity', q: 'Trace {act}' },
  { key: 'riskdrivers', label: 'Risk drivers', q: 'What are the top risk drivers?' },
  { key: 'forensic', label: 'Delay analysis', q: 'Summarise the delay analysis' },
  { key: 'costcurve', label: 'Cost curve', q: 'What does the time-cost curve say?' },
  { key: 'report', label: 'Report pack', q: 'Which reports are ready for the pack?' },
  { key: 'crash', label: 'Crash to least cost', q: 'Crash to least cost' },
  { key: 'cleanse', label: 'Cleanse', q: 'Cleanse the schedule' },
  { key: 'openends', label: 'Fix open ends', q: 'Fix open ends' },
  { key: 'uncertainty', label: 'Uncertainty template', q: 'Apply the uncertainty template' },
  { key: 'risks', label: 'Identify risks', q: 'Identify risks' },
  { key: 'fragnet', label: 'Insert a fragnet', q: 'Insert a fragnet for the latest delay event' },
  { key: 'cpahelp', label: 'Add-in help', q: 'Why is the fragnet tied to the predecessors?' },
  { key: 'progress', label: 'Record progress', q: 'Record progress for this period' },
];
// Only the trace preset fills {act}: the rest are the question itself, so they never cross the bridge. For {act} only the
// picked activity travels (Rust reads id and dur); the whole project JSON was a 29.9 MB pass on the 3,782-activity file.
export const presetQuestion = (pr: Record<string, any>, project?: { activities: Array<{ id?: string; dur?: number }> } | null): string => {
  const q = String(pr.q || '');
  if (!q.includes('{act}')) return q;
  const first = ((project && project.activities) || []).find((a: any) => a && a.dur > 0);
  const picked = first ? { activities: [{ id: first.id, dur: first.dur }] } : undefined;
  return requireAgentWasm('presetQuestion', wasmPresetQuestion(q, picked), () => q.replace('{act}', (first && first.id) || 'A1'));
};
