// Open Layout dialog (P6BP-230): the groups of the one list, what Delete may touch, Open vs Apply, arrow keys. Pure: no React.
import { P6_GLOBAL } from './p6Layouts.generated.js';
import { layoutOpenDecision, layoutPatch } from '../logic/layoutPresets.js';
import { modesOf, modeSettings } from '../../dashboard/panes.js';
import { parsePlf, findNode, getPair, setPair, writePlfBytes } from '../../io/plf.ts';
import { plfFromLayout } from '../../io/plfLayout.ts';
import { bestEffort } from '../../util/safe.ts';

export interface LayoutGroupItem {
  id: string;
  name: string;
}

export interface LayoutGroup {
  id: string;
  items: LayoutGroupItem[];
}

export interface OpenLayoutStep {
  prompt: boolean;
  apply: boolean;
  save: boolean;
  close: boolean;
}

export interface SpiderModeRow {
  code: string;
  name: string;
  mode: Record<string, any>;
}

export interface CopySpiderModesResult {
  value: Record<string, any>;
  prev: Record<string, any> | null;
  copied: Array<{ code: string; name: string }>;
}

export interface LayoutRecommendation {
  group: string;
  id: string;
  name: string;
  reason: string;
  n?: number;
}

export interface ExportLayoutRow {
  layout: Record<string, any>;
  state: Record<string, any>;
}

export function layoutGroups({ presets = [], spider = [], custom = [], project = [], showProject = true }: {
  presets?: Array<{ id: string; name: string }>;
  spider?: Array<{ code: string; name: string }>;
  custom?: Array<{ id: string; name: string }>;
  project?: Array<{ id: string; name: string }>;
  showProject?: boolean;
} = {}): LayoutGroup[] {
  const items = (list: Array<{ id: string; name: string }>): LayoutGroupItem[] => list.map(t => ({ id: t.id, name: t.name }));
  return [
    { id: 'solv', items: items(presets) },
    { id: 'spider', items: spider.map(m => ({ id: 'm:' + m.code, name: m.name })) },
    { id: 'p6', items: items(P6_GLOBAL) },
    { id: 'user', items: items(custom) },
    ...(showProject && project.length ? [{ id: 'project', items: items(project) }] : []),
  ];
}

export const canDelete = (group: string): boolean => group === 'user' || group === 'project';

export function openStep(action: string, dirty: boolean, answer?: string): OpenLayoutStep {
  if (action === 'cancel') return { prompt: false, apply: false, save: false, close: true };
  const d = layoutOpenDecision(dirty, answer);
  if (d === 'prompt') return { prompt: true, apply: false, save: false, close: false };
  if (d === 'keep') return { prompt: false, apply: false, save: false, close: false };
  return { prompt: false, apply: true, save: d === 'save', close: action === 'open' };
}

export const visibleIds = (groups: LayoutGroup[], shut: Record<string, boolean> = {}): string[] => groups.flatMap(g => (shut[g.id] ? [] : g.items.map(i => i.id)));

export function moveSel(ids: string[], cur: string, key: string): string {
  if (!ids.length) return cur;
  const i = ids.indexOf(cur);
  if (key === 'Home') return ids[0];
  if (key === 'End') return ids[ids.length - 1];
  if (key === 'ArrowDown') return ids[i < 0 ? 0 : Math.min(ids.length - 1, i + 1)];
  if (key === 'ArrowUp') return ids[i < 0 ? 0 : Math.max(0, i - 1)];
  return cur;
}

export const groupOf = (groups: LayoutGroup[], id: string): string => (groups.find(g => g.items.some(i => i.id === id)) || { id: '' }).id || '';

const MAX_MODES = 200, MAX_CODE = 64, MAX_NAME = 120;
const str = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : String(v));
const clone = <T,>(v: T): T | null => { try { return JSON.parse(JSON.stringify(v)); } catch { return null; } };

export function spiderModesOf(project: Record<string, any> | null | undefined): SpiderModeRow[] {
  const ext = project && project.ext && project.ext.SPMODES;
  const rows = ext && Array.isArray(ext.modes) ? ext.modes : [];
  return rows.filter((m: any) => m && typeof m === 'object' && typeof m.code === 'string' && m.code.trim()).slice(0, MAX_MODES)
    .map((m: any) => ({ code: m.code.slice(0, MAX_CODE), name: str(m.name || m.code).slice(0, MAX_NAME), mode: m }));
}

export function copySpiderModes(project: Record<string, any> | null | undefined, rows: any[]): CopySpiderModesResult {
  const prev = project && project.ext && project.ext.SPMODES;
  const base = prev && typeof prev === 'object' ? clone(prev) : null;
  const modes: any[] = base && Array.isArray(base.modes) ? base.modes.filter((m: any) => m && typeof m === 'object' && typeof m.code === 'string') : [];
  const used = new Set<string>(modes.map(m => m.code));
  const copied: Array<{ code: string; name: string }> = [];
  for (const row of Array.isArray(rows) ? rows : []) {
    const src = row && typeof row === 'object' && row.mode && typeof row.mode === 'object' ? row.mode : row;
    if (!src || typeof src !== 'object' || typeof src.code !== 'string' || !src.code.trim()) continue;
    if (modes.length >= MAX_MODES) break;
    const copy = clone(src);
    if (!copy) continue;
    let code: string = src.code.slice(0, MAX_CODE);
    if (used.has(code)) { let i = 2; while (used.has(code + '-' + i)) i++; code = code + '-' + i; }
    used.add(code);
    copy.code = code;
    modes.push(copy);
    copied.push({ code, name: str(copy.name || code).slice(0, MAX_NAME) });
  }
  const value = { ...(base && typeof base === 'object' ? base : {}), modes };
  return { value, prev: prev ? clone(prev) : null, copied };
}

const num = (v: unknown): number => (Number.isFinite(+(v as number)) ? +(v as number) : 0);
const anyAct = (project: Record<string, any> | null | undefined, test: (a: any) => boolean): boolean => (Array.isArray(project && project.activities) ? project!.activities : []).some((a: any) => a && test(a));
export function sourceKindOf(row: Record<string, any> | null | undefined): string {
  const m = /^(XER|P6XML|MSPXML|SPJ|XLSX|SM)\b/i.exec(str(row && (row.industry ?? row.source ?? row.importKind)).trim());
  return m ? m[1].toUpperCase() : '';
}
export function importSourceOf(app: Record<string, any> | null | undefined): string {
  try {
    const a = app && app.projActive && app.projActive();
    const kind = sourceKindOf(a && a.project);
    if (kind) return kind;
  } catch (e) { bestEffort('the store may not answer yet')(e); }
  return sourceKindOf({ industry: app && app.state && app.state.customKind });
}
const resourceAssigned = (p: Record<string, any> | null | undefined): boolean => anyAct(p, a => a.req && typeof a.req === 'object' && Object.keys(a.req).length > 0);
const hasCosts = (p: Record<string, any> | null | undefined): boolean => !!(p && (p.actualCostSource || num(p.actualCost && p.actualCost.total) > 0))
  || (Array.isArray(p && p.expenses) && p!.expenses.length > 0)
  || anyAct(p, a => num(a.budgCost) > 0 || num(a.actCost) > 0 || num(a.cost) > 0 || num(a.budget) > 0);
const hasProgress = (p: Record<string, any> | null | undefined): boolean => !!(p && (p.baselineSource || p.baseline))
  || anyAct(p, a => a.actStart != null || a.actFinish != null || a.status === 'Active' || a.status === 'Complete' || num(a.schedPct) > 0 || num(a.pct) > 0);
const p6Rec = (name: string, reason: string): LayoutRecommendation => {
  const e = P6_GLOBAL.find((x: any) => x.name === name) || P6_GLOBAL.find((x: any) => x.name === 'Classic Schedule Layout')!;
  return { group: 'p6', id: e.id, name: e.name, reason };
};

export function recommendLayout(project: Record<string, any> | null | undefined, source = ''): LayoutRecommendation {
  const modes = modesOf(project);
  if (modes.length) return { group: 'spider', id: 'm:' + modes[0].code, name: modes[0].name, reason: 'ws.p6bp232.r_spider', n: modes.length };
  const kind = sourceKindOf({ industry: source }) || sourceKindOf(project);
  if (kind === 'XER' || kind === 'P6XML') {
    if (resourceAssigned(project)) return p6Rec('Resource Units Spreadsheet', 'ws.p6bp232.r_resource');
    if (hasCosts(project)) return p6Rec('Costs - Budgeted', 'ws.p6bp232.r_cost');
    if (hasProgress(project)) return p6Rec('Earned Value Analysis', 'ws.p6bp232.r_progress');
    return p6Rec('Classic Schedule Layout', 'ws.p6bp232.r_classic');
  }
  return { group: 'solv', id: 'planner', name: 'Planner', reason: 'ws.p6bp232.r_preset' };
}

export function projectKeyOf(project: Record<string, any> | null | undefined, activeId?: string | number | null): string {
  if (activeId != null && activeId !== '') return 'p' + activeId;
  return str(project && (project.name || project.key)).trim();
}
export const REC_OFF_KEY = 'airl.ws.layoutRecOff.v1';
export function readRecOff(storage: Storage | null | undefined): Record<string, number> {
  try {
    const v = JSON.parse((storage && storage.getItem(REC_OFF_KEY)) || '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch { return {}; }
}
export function writeRecOff(storage: Storage | null | undefined, key: string): void {
  try {
    if (!storage || !key) return;
    const all = readRecOff(storage);
    all[key] = 1;
    const keys = Object.keys(all);
    for (const k of keys.slice(0, Math.max(0, keys.length - 80))) delete all[k];
    storage.setItem(REC_OFF_KEY, JSON.stringify(all));
  } catch (e) { bestEffort('private mode: the card comes back next time')(e); }
}
export const recDismissed = (storage: Storage | null | undefined, key: string): boolean => !!(key && readRecOff(storage)[key]);

export const SHOW_PROJECT_KEY = 'airl.ws.layoutShowProject';
export function readShowProject(storage: Storage | null | undefined): boolean {
  try { const v = storage && storage.getItem(SHOW_PROJECT_KEY); return v == null ? true : v !== '0'; } catch { return true; }
}
export function writeShowProject(storage: Storage | null | undefined, on: boolean): void {
  try { if (storage) storage.setItem(SHOW_PROJECT_KEY, on ? '1' : '0'); } catch (e) { bestEffort('private mode')(e); }
}

export function exportRow(id: string, { project, custom = [], held = null }: { project?: Record<string, any> | null; custom?: any[]; held?: any } = {}): ExportLayoutRow | null {
  const p6 = P6_GLOBAL.find((e: any) => e.id === id);
  if (p6) return { layout: { name: p6.name }, state: { name: p6.name, gantt: p6.gantt, bottom: p6.bottom } };
  const tmpl = custom.find((t: any) => t && t.id === id);
  if (tmpl) {
    const name = str(tmpl.name || 'Layout').slice(0, 40), patch = layoutPatch(id, custom);
    if (held) return { layout: held, state: { name, gantt: {}, bottom: patch && patch.bottom, details: held.details } };
    return { layout: { name }, state: { name, gantt: {}, bottom: patch && patch.bottom } };
  }
  const code = /^m:/.test(String(id)) ? String(id).slice(2) : '';
  const mode = code ? modesOf(project).find((m: any) => m.code === code) : null;
  if (mode) return { layout: { name: mode.name }, state: { name: mode.name, gantt: modeSettings(mode), bottom: { open: false } } };
  return null;
}
export function plfFileName(name: string): string {
  const safe = str(name).replace(/[<>:"/\\|?*]/g, '').replace(/[\u0000-\u001f]/g, '').trim() || 'layout';
  return /\.plf$/i.test(safe) ? safe : safe + '.plf';
}

export const accountName = (acct: Record<string, any> | null | undefined): string => str(acct && acct.user && (acct.user.name || acct.user.email)).trim().slice(0, 80);
export const userLabel = (name: string | null | undefined, you = 'You'): string => str(name).trim() || you;

export function rowPlf(row: ExportLayoutRow): Uint8Array | string {
  const fallback = () => plfFromLayout(row.layout, row.state);
  const doc = parsePlf(fallback());
  if (!doc || doc.error || doc.kind !== 'paren') return doc && !doc.error ? writePlfBytes(doc) : fallback();
  if (row.state && row.state.gantt && row.state.gantt.structure === 'wbs') {
    const item = findNode(doc.root, 'TaskView/GroupSortBy/GroupBys/Item1');
    if (item && getPair(item, 'join_path') === undefined) setPair(item, 'join_path', 'PROJWBS');
  }
  return writePlfBytes(doc);
}
