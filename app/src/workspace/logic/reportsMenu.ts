// T-59-13 (R0): Spider's 'Reports and diagrams' menu (PRD 4.2 and 11.4) as a registry, shown as a group of the ☰ Menus button (UX-12).
// Pure data + one builder. Every entry maps to the SchedMate window that already covers it, or is `soon`: target null, rendered DISABLED with a
// tooltip naming the track that delivers it (never a fake window). Labels are string keys (i18n/ws/rpt.js, EN + ID).
//
//   { id, labelKey, kind: 'item' | 'submenu', children?, sep?, target: { windowId, props? } | { command: <runAct act> } | null,
//     status: 'open' | 'soon', track: 'R1'..'R4', req: [Spider PRD ids] }
//
//   R1 general reports, histograms, S-curves, export, overload + availability reports, schedule statistics
//   R2 EVA, variance trends, 2D reports, Aggregate     R3 success-probability trends, probability distribution     R4 truncation, copy critical schedule, transfer to results statistics
//   `track` of an open entry is the track that deepens it; of a soon entry, the track that builds it.
import { canOpen } from '../registry.js';

type ReportTarget = { windowId: string; props?: Record<string, any> } | { command: Record<string, any> };
export interface ReportMenuItem {
  id: string;
  labelKey: string;
  kind: 'item' | 'submenu';
  children?: ReportMenuItem[];
  sep?: boolean;
  target: ReportTarget | null;
  status: 'open' | 'soon';
  track: string;
  req: string[];
}
export interface ReportMenuCtx {
  t: (key: string) => string;
  features: Map<string, any>;
  role: any;
  pick: (act: any) => void;
  calculated?: boolean;
}
export interface ReportMenuRow {
  type: 'item';
  key: string;
  label: string;
  hint: string;
  on: boolean;
  sep: boolean;
  testid: string;
  disabled: boolean;
  reason?: string;
  subTestid?: string;
  sub?: ReportMenuRow[];
  run: () => void;
}

const win = (windowId: string, props?: Record<string, any>): ReportTarget => ({ windowId, ...(props ? { props } : {}) });
const cmd = (command: Record<string, any>): ReportTarget => ({ command });
const open = (id: string, track: string, req: string[], target: ReportTarget, extra?: Partial<ReportMenuItem>): ReportMenuItem => ({ id, labelKey: 'ws.rpt.l_' + id, kind: 'item', target, status: 'open', track, req, ...extra });
const soon = (id: string, track: string, req: string[], extra?: Partial<ReportMenuItem>): ReportMenuItem => ({ id, labelKey: 'ws.rpt.l_' + id, kind: 'item', target: null, status: 'soon', track, req, ...extra });
const sub = (id: string, track: string, req: string[], children: ReportMenuItem[], extra?: Partial<ReportMenuItem>): ReportMenuItem => ({ id, labelKey: 'ws.rpt.l_' + id, kind: 'submenu', children, target: null, status: children.some(c => c.status === 'open') ? 'open' : 'soon', track, req, ...extra });

export const REPORTS_MENU: ReportMenuItem[] = [
  sub('general', 'R1', ['RPT-001', 'HIS-001', 'GNT-001'], [
    open('g_gantt', 'R1', ['GNT-001'], cmd({ do: 'tab', tab: 'gantt' })),
    open('g_scurve', 'R1', ['HIS-001'], cmd({ do: 'tab', tab: 'timecost' })),
    open('g_costhist', 'R1', ['HIS-001'], win('F14', { tab: 'hist', htype: 'cost' })),
    open('g_cashflow', 'R1', ['HIS-001', 'CST-001'], win('F64', { tab: 'cash' })),
    open('g_reshist', 'R1', ['HIS-001', 'RES-001'], win('F14', { tab: 'hist', htype: 'resource' })),
    open('g_mathist', 'R1', ['HIS-001', 'MAT-001'], win('F68')),
    open('g_wbs', 'R1', ['NET-001'], win('F55', { view: 'wbs' })),
    open('g_obs', 'R1', ['NET-001'], win('F55', { view: 'obs' })),
    open('g_network', 'R1', ['NET-001'], win('F55', { view: 'network' })),
    open('g_linear', 'R1', ['LOB-001'], win('F72', { view: 'timeloc' })),
    open('g_templates', 'R1', ['RPT-001'], win('F47', { tab: 'report' })),
  ]),
  sub('eva', 'R2', ['EVA-001', 'EVA-002'], [
    open('e_table', 'R2', ['EVA-001'], win('F46', { tab: 'ind' })),
    open('e_chart', 'R2', ['EVA-002'], win('F46', { tab: 'pane' })),
    open('e_trend', 'R2', ['EVA-003'], win('F46', { tab: 'trend' })),
    open('e_reports', 'R2', ['RPT-001'], win('F46', { tab: 'rep' })),
  ]),
  sub('variance', 'R2', ['CMP-003', 'EVA-003'], [
    open('v_table', 'R2', ['CMP-003'], win('F62', { tab: 'variance' })),
    open('v_trend', 'R2', ['EVA-003'], win('F62', { tab: 'trend' })),
    open('v_finish', 'R2', ['CMP-003'], win('F62', { tab: 'finish' })),
    open('v_recreate', 'R2', ['CMP-003'], win('F62', { recreate: true })),
  ]),
  sub('sp3', 'R3', ['RSK-007'], [
    open('s3_trends', 'R3', ['RSK-007'], win('F63', { recreate: true })),
    open('s3_calc', 'R3', ['RSK-001', 'RSK-002'], win('F60', { tab: 'results' })),
    open('s3_report', 'R3', ['RPT-001', 'RSK-007'], win('F63', { tab: 'export' })),
  ]),
  sub('spmc', 'R3', ['RSK-007', 'MC-003'], [
    open('sm_trends', 'R3', ['RSK-007'], win('F62', { tab: 'prob' })),
    open('sm_results', 'R3', ['MC-003'], win('F66', { tab: 'results' })),
    open('sm_report', 'R3', ['RPT-001', 'RSK-007'], win('F62', { tab: 'reports', tpl: 'sp-trend' })),
  ]),
  sub('pdist', 'R3', ['MC-003'], [
    open('p_finish', 'R3', ['MC-003'], win('F66', { tab: 'results' })),
    open('p_tornado', 'R3', ['MC-003', 'RSK-008'], win('F66', { tab: 'tornado' })),
    open('p_gantt', 'R3', ['MC-003'], win('F66', { tab: 'gantt' })),
  ]),
  sub('ddist', 'R3', ['MC-003'], [
    open('d_finish', 'R3', ['MC-003'], win('F66', { tab: 'distribution', dist: 'finish' })),
    open('d_cum', 'R3', ['MC-003'], win('F66', { tab: 'distribution', dist: 'finish', cum: true })),
    open('d_cost', 'R3', ['MC-003'], win('F66', { tab: 'distribution', dist: 'cost' })),
    soon('d_dur', 'R3', ['MC-003']),
    soon('d_res', 'R3', ['MC-003']),
  ]),
  open('overbar', 'R1', ['RES-001', 'HIS-001'], win('F14', { tab: 'gantt' })),
  open('stats', 'R1', ['RPT-002'], win('F47', { tab: 'stats' })),
  open('avail', 'R1', ['RPT-002', 'RES-005'], win('F47', { tab: 'avail' })),
  open('overrep', 'R1', ['RPT-002'], win('F14', { tab: 'report' })),
  open('trunc', 'R4', ['CMP-004'], win('F54', { tab: 'trunc' })),
  open('copycrit', 'R4', ['RSK-006'], win('F63', { tab: 'critical' })),
  open('aggregate', 'R2', ['RPT-002'], win('F47', { tab: 'aggregate' })),
  open('pivot2d', 'R2', ['RPT-002'], win('F47', { tab: 'pivot' })),
  open('transfer', 'R4', ['RPT-002'], win('F47', { tab: 'stats', transfer: true })),
].map((it, i) => (i === 6 || i === 8 || i === 11 ? { ...it, sep: true } : it));
// separators: a rule above item 7 (Data distribution), 9 (Schedule statistics) and 12 (Create project truncation), as in the Spider menu

/** The act that opens an open entry (through barActions.runAct), or null. */
export function actOf(it: ReportMenuItem | null | undefined): any {
  if (!it || it.status !== 'open' || !it.target) return null;
  if ('windowId' in it.target) return { do: 'open', id: it.target.windowId, ...(it.target.props ? { props: it.target.props } : {}) };
  return it.target.command;
}

// one registry entry -> one row of the shared keyboard menu (quick/ContextMenu.jsx); test id reports-menu-<id>
function rowOf(it: ReportMenuItem, ctx: ReportMenuCtx, child = false): ReportMenuRow {
  const { t, features, role, pick, calculated } = ctx;
  const base = { type: 'item' as const, key: 'rpt:' + it.id, label: t(it.labelKey), hint: '', on: false, sep: !!it.sep, testid: 'reports-menu-' + it.id };
  if (child) base.hint = it.status === 'soon' ? t('ws.rpt.soon_hint') : it.target && 'windowId' in it.target ? it.target.windowId + (it.target.props && it.target.props.tab ? ' · ' + it.target.props.tab : '') : '';
  if (it.status === 'soon') return { ...base, disabled: true, reason: t('ws.rpt.soon_' + it.track), run: () => {} };
  if (it.kind === 'submenu') {
    const children = it.children || [];
    const sub = children.map(c => rowOf(c, ctx, true)), live = sub.filter((_r, i) => children[i].status === 'open');
    const locked = live.length && live.every(r => r.disabled) ? live[0].reason : '';   // every live entry refused (edition / role): the parent row says so too
    return { ...base, disabled: !!locked, reason: locked, subTestid: 'reports-menu-sub-' + it.id, sub, run: () => {} };
  }
  const act = actOf(it);
  const wid = it.target && 'windowId' in it.target ? it.target.windowId : null;
  const f = wid ? features.get(wid) : null;
  if (wid && !f) return { ...base, disabled: true, reason: t('ws.shell.not_available'), run: () => {} };
  const g: { ok: boolean; reason?: string } = f ? canOpen(f, role) : { ok: true };
  if (g.ok && it.id === 'transfer' && calculated === false) return { ...base, disabled: true, reason: t('ws.imx.av_no_calc'), run: () => {} }; // I-01: nothing calculated, nothing to transfer
  return { ...base, disabled: !g.ok, reason: g.ok ? '' : g.reason, run: () => pick(act) };
}

/** The 12th group of the ☰ Menus dropdown. ctx = { t, features: Map, role, pick(act), calculated (false = no calculation yet: Transfer is disabled) }. */
export function reportsGroup(ctx: ReportMenuCtx) {
  return { type: 'item', key: 'rpt:menu', label: ctx.t('ws.rpt.group'), testid: 'reports-menu', subTestid: 'reports-menu-list', sub: REPORTS_MENU.map(it => rowOf(it, ctx)) };
}
