import { requireAgentWasm, wasmPluginRulePoints } from '../engine/agentWasmBridge.ts';

export type EngineRulePoint =
  | 'priority.rule'
  | 'check.pack'
  | 'field.calc'
  | 'calendar.pack'
  | 'duration.model'
  | 'risk.model'
  | 'cost.rule'
  | 'objective'
  | 'import.format'
  | 'export.format';

export const POINTS: EngineRulePoint[] = ['priority.rule', 'check.pack', 'field.calc', 'calendar.pack', 'duration.model', 'risk.model', 'cost.rule', 'objective', 'import.format', 'export.format'];
const fin = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

export function scheduleInput(project: any, cpm: any) {
  return requireAgentWasm(
    'scheduleInput',
    wasmPluginRulePoints<Record<string, any>>({ fn: 'schedule_input', project, cpm: cpm ?? null }),
  );
}

export function inputOf(point: string, project: any, ctx: Record<string, any> = {}): Record<string, any> {
  return requireAgentWasm(
    'inputOf',
    wasmPluginRulePoints<Record<string, any>>({ fn: 'input_of', point, project, ctx }),
  );
}

export function checkOutput(point: string, out: unknown, input: any): string {
  return requireAgentWasm(
    'checkOutput',
    wasmPluginRulePoints<string>({ fn: 'check_output', point, out: out ?? null, input }),
  );
}

export function orderOf(input: any, out: any): string[] {
  return requireAgentWasm(
    'orderOf',
    wasmPluginRulePoints<string[]>({ fn: 'order_of', input, out }),
  );
}

export const checkRows = (out: any) =>
  requireAgentWasm('checkRows', wasmPluginRulePoints<any[]>({ fn: 'check_rows', out }));

export const fieldValues = (out: any) =>
  requireAgentWasm('fieldValues', wasmPluginRulePoints<Record<string, any>>({ fn: 'field_values', out }));

const dayOf = (iso: string, day0: string): number => Math.round((Date.parse(iso + 'T00:00:00Z') - Date.parse(day0 + 'T00:00:00Z')) / 864e5);
export function calendarsOf(project: any, out: any, { day0, makeCalendar }: { day0: string; makeCalendar: (...args: any[]) => any }) {
  const ref: any = project.calendars && (project.calendars[project.defaultCal] || Object.values(project.calendars)[0]);
  const wd0 = ref ? ref.day0 : 0, H = project.horizon, cals = { ...project.calendars }, inGrid = (d: number) => d >= 0 && d <= H + 1;
  for (const c of out.calendars) {
    const days = (l: string[] | undefined) => (l || []).map((d) => dayOf(d, day0)).filter(inGrid);
    cals[c.id] = makeCalendar(c.id, c.name, c.week.map(Boolean), wd0, H, { nonWorkDays: days(c.holidays), workDays: days(c.workdays) });
  }
  return { project: { ...project, calendars: cals }, ids: out.calendars.map((c: any) => c.id) as string[] };
}

export function durationProposal(project: any, out: any) {
  return requireAgentWasm(
    'durationProposal',
    wasmPluginRulePoints<{ project: any; rows: Array<{ id: string; name: string; before: number; after: number }> }>({ fn: 'duration_proposal', project, out }),
  );
}

export function riskSummary(r: any) {
  return requireAgentWasm(
    'riskSummary',
    wasmPluginRulePoints<Record<string, any> | null>({ fn: 'risk_summary', simResult: r ?? null }),
  );
}

export const riskConfig = (out: any) => {
  const w = requireAgentWasm('riskConfig', wasmPluginRulePoints<{ inputs: Record<string, any> }>({ fn: 'risk_config', out }));
  return { inputs: Object.fromEntries(Object.entries<any>(w.inputs || {}).map(([id, r]) => [id, { o: r.o, ml: r.ml, p: r.p, dist: r.dist }])) };
};

export function costRollup(project: any, out: any) {
  const w = requireAgentWasm(
    'costRollup',
    wasmPluginRulePoints<{ total: number; byWbs: Array<{ wbs: string; total: number }> }>({ fn: 'cost_rollup', project, out }),
  );
  return { total: w.total, byWbs: (w.byWbs || []).map((x) => ({ wbs: x.wbs, total: x.total })) };
}

export const rankStrategies = (strategies: any[], out: any) =>
  requireAgentWasm('rankStrategies', wasmPluginRulePoints<any[]>({ fn: 'rank_strategies', strategies, out }));

export function projectOf(out: any, { makeCalendar, name }: { makeCalendar?: (...args: any[]) => any; name?: string } = {}) {
  const p = out.project, acts = p.activities;
  const H = Math.max(60, 2 * acts.reduce((s: number, a: any) => s + a.dur + (a.preds || []).reduce((t: number, l: any) => t + Math.max(0, l.lag || 0), 0), 0) + 20);
  const cals = { wd5: makeCalendar!('wd5', '5-day week', [1, 1, 1, 1, 1, 0, 0], 0, H), all7: makeCalendar!('all7', '24/7', [1, 1, 1, 1, 1, 1, 1], 0, H) };
  return {
    key: 'custom', name: String(p.name || name || 'Imported'), unit: 'wd', horizon: H, defaultCal: 'wd5', calendars: cals,
    resources: (p.resources || []).map((r: any) => ({ id: r.id, name: String(r.name || r.id), cap: r.cap, rate: fin(r.rate) ? r.rate : 0 })),
    activities: acts.map((a: any) => ({ id: a.id, name: String(a.name || a.id), dur: a.dur, wbs: String(a.wbs || ''), cal: 'wd5', crash: null,
      preds: (a.preds || []).map((l: any) => ({ id: l.id, type: l.type || 'FS', lag: l.lag || 0 })), req: { ...(a.req || {}) } })),
    dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: '',
  };
}

export const exportFileOf = (out: any) => {
  const { name, mime, text } = requireAgentWasm(
    'exportFileOf', wasmPluginRulePoints<{ name: string; mime: string; text: string }>({ fn: 'export_file_of', out }),
  );
  return { name, mime, text };
};
