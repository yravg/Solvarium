// Contract: buildShowcaseDigest(opts) -> { ok, visible, signature, versionStamp, unseenTotal, latestRelease, cards, vbpPlaybooks }; runRcpspRlShowcase(caseId, opts) -> { ok, rlMakespan, lftMakespan, savedDays, verified, shiftedActivities }
// Units: durations and makespans in integer working days; percentages rounded to 0.1%; seeds and schedule budgets are integers.
// Refuses: { ok: false, visible: false } when releases is empty; { ok: false, error } if CPM or rcpsp-rl fails; never throws.
// Source of rule: MAIN-SHOWCASE / RCPSP-RL release-wave visibility & ADR-0003 option-gated rcpsp-rl solver audit.
import { airl, auditSchedule, buildJ30, makeCalendar, makeOrder, solveCPM } from '../../engine/engine.js';
import { engineApi } from '../../engine/engineApi.js';
import { solveRcpspRlJs } from '../../engine/rcpspRl.js';
import { SDPM_VALUE_PLAYBOOKS } from '../../agent/simplePlaybooks.ts';
import { bestEffort } from '../../util/safe.ts';

export const SHOWCASE_DISMISS_KEY = 'solvarium.showcase.dismissed.v1';

export function waveSignature(releases?: any, seen = new Set<any>()) {
  const top = Array.isArray(releases) && releases.length ? releases[0] : null;
  if (!top || !top.id) return '';
  const shipped = (top.entries || []).filter((e?: any) => e.status !== 'soon');
  const unseenIds = shipped.filter((e?: any) => !seen.has(e.id)).map((e?: any) => e.id).join(',');
  return `${top.id}|${top.date || ''}|${unseenIds}`;
}

export function readDismissedWave(st = globalThis.localStorage) {
  try { return (st && st.getItem(SHOWCASE_DISMISS_KEY)) || ''; } catch { return ''; }
}

export function writeDismissedWave(sig?: any, st = globalThis.localStorage) {
  try {
    if (!st) return '';
    if (sig) st.setItem(SHOWCASE_DISMISS_KEY, String(sig));
    else st.removeItem(SHOWCASE_DISMISS_KEY);
    return String(sig || '');
  } catch (err: any) {
    bestEffort('showcase dismiss: storage blocked, kept in memory only')(err);
    return String(sig || '');
  }
}

export function buildShowcaseDigest({
  releases = [],
  seen = new Set<any>(),
  dismissedSig = '',
  appVersion = '1.3.0',
  appCommit = 'dev',
  limit = 4,
}: any = {}) {
  const list = Array.isArray(releases) ? releases : [];
  const top = list[0] || null;
  if (!top) {
    return {
      ok: false,
      visible: false,
      signature: '',
      versionStamp: `v${appVersion}`,
      unseenTotal: 0,
      latestRelease: null,
      cards: [],
      vbpPlaybooks: SDPM_VALUE_PLAYBOOKS,
    };
  }
  const allShipped = list.flatMap((r?: any) => (r.entries || [])
    .filter((e?: any) => e.status !== 'soon')
    .map((e?: any) => ({ ...e, date: r.date, releaseId: r.id, releaseTitle: r.title })));
  const unseenTotal = allShipped.filter((e?: any) => !seen.has(e.id)).length;
  const topShipped = (top.entries || [])
    .filter((e?: any) => e.status !== 'soon')
    .map((e?: any) => ({ ...e, date: top.date, releaseId: top.id, releaseTitle: top.title }));
  const unseenInWave = topShipped.filter((e?: any) => !seen.has(e.id)).length;
  const restUnseen = allShipped.filter((e?: any) => e.releaseId !== top.id && !seen.has(e.id));
  const picked = [...topShipped, ...restUnseen].slice(0, Math.max(1, limit));
  const signature = waveSignature(list, seen);
  const commitClean = appCommit && appCommit !== 'dev' ? String(appCommit).slice(0, 7) : '';
  return {
    ok: true,
    visible: Boolean(signature && signature !== dismissedSig),
    signature,
    versionStamp: commitClean ? `v${appVersion} · ${commitClean}` : `v${appVersion}`,
    unseenTotal,
    latestRelease: {
      id: top.id,
      date: top.date,
      title: top.title,
      totalEntries: topShipped.length,
      unseenInWave,
    },
    cards: picked.map((e?: any) => ({
      id: e.id,
      status: e.status,
      date: e.date,
      releaseId: e.releaseId,
      releaseTitle: e.releaseTitle,
      title: e.title,
      summary: e.summary,
      windowId: e.windowId,
      firstStep: (e.steps && e.steps[0]) || null,
      entry: e,
      unseen: !seen.has(e.id),
      hasLiveRlDemo: e.id === 'RCPSP-RL',
      hasVbpPlaybooks: e.id === 'F222' || e.id === 'SDV-WHATIF',
    })),
    vbpPlaybooks: SDPM_VALUE_PLAYBOOKS,
  };
}

function buildTurnaroundShowcaseProject() {
  const horizon = 120;
  const all7 = makeCalendar('all7', 'Continuous 7d', [1, 1, 1, 1, 1, 1, 1], 0, horizon);
  const rawActs = [
    { id: 'T01', name: 'Unit Isolation & Purge', dur: 2, preds: [], req: { MECH: 3 } },
    { id: 'T02', name: 'Column Manway Open', dur: 6, preds: ['T01'], req: { MECH: 2 } },
    { id: 'T03', name: 'Exchanger Bundle Pull A', dur: 3, preds: ['T01'], req: { MECH: 4, WELD: 1 } },
    { id: 'T04', name: 'Exchanger Bundle Pull B', dur: 2, preds: ['T01'], req: { MECH: 4, WELD: 1 } },
    { id: 'T05', name: 'Relief Valve Bench Overhaul', dur: 5, preds: ['T01'], req: { MECH: 2, INSP: 1 } },
    { id: 'T06', name: 'Tray Strip & Inspection', dur: 4, preds: ['T02'], req: { MECH: 3, INSP: 2 } },
    { id: 'T07', name: 'Shell Nozzle Weld Repair A', dur: 5, preds: ['T03'], req: { MECH: 2, WELD: 3 } },
    { id: 'T08', name: 'Tube Retube & Weld B', dur: 4, preds: ['T04'], req: { MECH: 2, WELD: 3 } },
    { id: 'T09', name: 'Header Spool Tie-In', dur: 3, preds: ['T03', 'T05'], req: { MECH: 2, WELD: 2 } },
    { id: 'T10', name: 'Column Tray Re-Install', dur: 4, preds: ['T06'], req: { MECH: 4, WELD: 1 } },
    { id: 'T11', name: 'PWHT & Radiographic NDT A', dur: 4, preds: ['T07'], req: { WELD: 1, INSP: 2 } },
    { id: 'T12', name: 'Hydrotest Exchanger B', dur: 3, preds: ['T08'], req: { MECH: 3, INSP: 1 } },
    { id: 'T13', name: 'Header NDT & Re-Bolt', dur: 2, preds: ['T09'], req: { MECH: 2, INSP: 2 } },
    { id: 'T14', name: 'Column Box-Up & Torque', dur: 3, preds: ['T10', 'T11'], req: { MECH: 4, INSP: 1 } },
    { id: 'T15', name: 'System Leak Test', dur: 2, preds: ['T12', 'T13', 'T14'], req: { MECH: 4, INSP: 2 } },
    { id: 'T16', name: 'N2 Purge & Start-Up Ready', dur: 1, preds: ['T15'], req: { MECH: 2 } },
  ];
  return {
    key: 'turnaround-crew-16',
    name: 'Refinery Unit Turnaround (16 Tasks · 3 Trade Pools)',
    unit: 'd',
    horizon,
    defaultCal: 'all7',
    calendars: { all7 },
    resources: [
      { id: 'MECH', name: 'Mechanical Fitters', cap: 6 },
      { id: 'WELD', name: 'Coded Welders', cap: 4 },
      { id: 'INSP', name: 'NDT Inspectors', cap: 2 },
    ],
    activities: rawActs.map((a?: any) => ({
      ...a,
      cal: 'all7',
      preds: a.preds.map((p?: any) => ({ id: p, type: 'FS', lag: 0 })),
    })),
  };
}

export const RCPSP_RL_SHOWCASE_CASES = [
  { id: 'psplib-j301-1', label: 'PSPLIB j301_1 (30 Tasks · 4 Resource Pools)', build: () => buildJ30() },
  { id: 'turnaround-crew-16', label: 'Refinery Unit Turnaround (16 Tasks · 3 Trade Pools)', build: buildTurnaroundShowcaseProject },
];

export function runRcpspRlShowcase(caseId = 'psplib-j301-1', opts: any = {}) {
  const def = RCPSP_RL_SHOWCASE_CASES.find((c?: any) => c.id === caseId) || RCPSP_RL_SHOWCASE_CASES[0];
  const proj = def.build();
  const seed = Number.isInteger(opts.seed) ? opts.seed : 12;
  const schedules = Math.max(40, Math.min(2000, Number(opts.schedules) || 250));
  const cpm = solveCPM(proj);
  if (!cpm || cpm.ok === false) return { ok: false, error: 'CPM solve failed' };
  const lft = airl(proj, makeOrder(proj, 'LFT'));
  const lst = airl(proj, makeOrder(proj, 'LST'));
  const autoOut = engineApi.rcpspAuto(proj, { engine: 'rcpsp-rl', seed, schedules });
  const rl = autoOut && autoOut.ok && autoOut.engine === 'rcpsp-rl'
    ? autoOut
    : solveRcpspRlJs(proj, { seed, schedules });
  if (!rl || !rl.ok) return { ok: false, error: (rl && rl.error) || 'rcpsp-rl solve failed' };
  const rlReplay = Array.isArray(rl.order) && rl.order.length === proj.activities.length
    ? airl(proj, rl.order)
    : null;
  const auditOk = rlReplay ? auditSchedule(proj, rlReplay).ok : Boolean(rl.verified);
  const starts = (rlReplay && (rlReplay as any).S) || rl.start || {};
  const finishes = (rlReplay && (rlReplay as any).F) || rl.finish || {};
  const shiftedActivities: any[] = [];
  for (const a of proj.activities) {
    const lftS = (lft as any).S ? (lft as any).S[a.id] : null;
    const rlS = starts[a.id];
    if (lftS != null && rlS != null && lftS !== rlS) {
      shiftedActivities.push({
        id: a.id,
        name: a.name || a.id,
        lftStart: lftS,
        rlStart: rlS,
        rlFinish: finishes[a.id] ?? (rlS + (a.dur || 0)),
        deltaDays: rlS - lftS,
      });
    }
  }
  shiftedActivities.sort((a?: any, b?: any) => Math.abs(b.deltaDays) - Math.abs(a.deltaDays) || a.id.localeCompare(b.id));
  const savedDays = (lft as any).makespan - rl.makespan;
  return {
    ok: true,
    caseId: def.id,
    caseLabel: def.label,
    backend: engineApi.lastEngine === 'wasm' && autoOut && autoOut.engine === 'rcpsp-rl' ? 'Rust/WASM' : 'JS Policy',
    activityCount: proj.activities.length,
    resourceCount: (proj.resources || []).length,
    cpmMakespan: cpm.makespan,
    lowerBound: rl.lowerBound ?? cpm.makespan,
    lftMakespan: (lft as any).makespan,
    lstMakespan: (lst as any).makespan,
    rlMakespan: rl.makespan,
    savedDays,
    savedPct: (lft as any).makespan > 0 ? Math.round((savedDays / (lft as any).makespan) * 1000) / 10 : 0,
    schedulesEvaluated: rl.schedules || schedules,
    schedulesToBest: rl.schedulesToBest || 1,
    verified: Boolean(rl.verified && auditOk),
    shiftedCount: shiftedActivities.length,
    shiftedActivities: shiftedActivities.slice(0, 5),
  };
}
