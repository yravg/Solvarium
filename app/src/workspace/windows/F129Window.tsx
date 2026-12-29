// F129 POB + Actions + Gates (XLG-128..139; boards 53, 54, 55). POB: a POB list workbook read without its identity columns (fieldPob,
// io/fieldXlsx readPobSheets: name, passport, birth date and ID columns are never decoded); only the capacity per vessel is kept. Actions:
// the action register from the MOMs read in F127 (one ID for an action's whole life, due dates from text). Gates: the MWS chain from a
// pasted certificate register and install list; a planned install without its CoA is held. Nothing here marks a gate passed.
// POB movements (XLG-129): pasted in / out per vessel and day run from the roster POB, a day over the beds is flagged. Passage plans
// (XLG-137): one pasted row per approval step, the transit needs every step 12 h ahead. Handover (XLG-138): one row per punch item, carried
// to the follow-up vessel as rows, with the site and QC memo lag. Actions on the Gantt (XLG-135): an open action linked to an activity of
// the open schedule, red once its due passes the activity start; Show on the Gantt selects that row.
import React, { useState } from 'react';
import { useAppRev } from './c08kit.tsx';
import { ROOT, muted, Tabs, Table, FilePick, Paste, Btn, Err, Note } from './fieldkit.tsx';
import { readPobSheets } from '../../io/fieldXlsx.js';
import { pobRoster, pobCapacity, certChecks, pobForecast } from '../../analysis/xlg/fieldPob.ts';
import { actionRegister, onGantt, momsOf } from '../../analysis/xlg/fieldActions.ts';
import { mwsChain, gateWarnings, passagePlans, handover } from '../../analysis/xlg/fieldGates.ts';
import { textDate } from '../../analysis/xlg/fieldUtil.ts';
import { sizeProblem } from '../../io/uploadGuard.js';
import { parsePaste, pickRows, fieldData, movesFrom, plansFrom, handoversFrom } from '../logic/fieldView.ts';
import { useHostView } from '../logic/hostView.ts';

type TFunc = (k: string, v?: Record<string, unknown>) => string;

interface PobEntry {
  vessel: string;
  date: string;
  pob: number;
  beds: number | null;
  free: number | null;
  over: number;
  manhours: number;
}

interface MoveEntry {
  vessel: string;
  [k: string]: unknown;
}

interface CertEntry {
  id: string;
  type: string;
  platform: string;
  date: string;
  scan: boolean;
}

interface InstallEntry {
  platform: string;
  planned: string | null;
  date: string | null;
  coa: string | null;
}

interface HandoverInput {
  h: Parameters<typeof handover>[0];
  firstNo?: number;
}

interface F129Data {
  pob: PobEntry[];
  moves: MoveEntry[];
  certs: CertEntry[];
  installs: InstallEntry[];
  plans: Parameters<typeof passagePlans>[0];
  handovers: HandoverInput[];
}

interface F129ReadInfo {
  excluded: string[];
  excludedSheets: string[];
  expired: number;
  expiring: number;
  duplicates: number;
  rows: number;
}

interface ActionRow {
  id: string;
  vessel: string;
  text: string;
  owner: string;
  due?: { iso?: string; confirm?: boolean } | null;
  written?: string;
  status: string;
  late?: unknown;
}

interface OnGanttRow {
  action: string;
  vessel: string;
  activity: string;
  start: string;
  due?: string | null;
  red: boolean;
}

interface F129Api {
  t: TFunc;
  ext: (k: string) => Partial<F129Data> | null | undefined;
  setExt: (k: string, next: F129Data, label: string) => { ok?: boolean; error?: string } | null | undefined;
  cpm: () => { S?: Record<string, number> } | null | undefined;
  project: () => { activities: Array<{ id: string }> };
  app: { startUTC?: () => number };
  select: (ids: string[]) => void;
  goTab: (tab: string) => void;
  on?: (ev: string, fn: () => void) => () => void;
}

const TABS = ['pob', 'actions', 'gates'];
// the header row each paste expects (data keys, matched case-insensitively; not UI text)
const COLS_CERTS = ['ID', 'Type', 'Platform', 'Date', 'Scan'].join('\t');
const COLS_INSTALLS = ['Platform', 'Planned', 'Date', 'CoA'].join('\t');
const COLS_MOVES = ['Vessel', 'Date', 'In', 'Out', 'By'].join('\t');
const COLS_PLANS = ['Plan', 'Route', 'Status', 'Transit', 'Who', 'Date'].join('\t');
const COLS_HANDOVER = ['Platform', 'Effective', 'Vessel', 'Prefix', 'First no', 'Site memo', 'QC memo', 'Punch'].join('\t');
const today = () => new Date().toISOString().slice(0, 10);
const data129 = (api: F129Api): F129Data => ({ pob: [], moves: [], certs: [], installs: [], plans: [], handovers: [], ...(api.ext('F129') || {}) });
const pasted = (text: string): Array<Record<string, string>> => pickRows(parsePaste(text)).rows;
const errMsg = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const save = (api: F129Api, t: TFunc, setErr: (m: string) => void, next: F129Data, label: string): boolean => {
  const r = api.setExt('F129', next, label);
  if (r && r.ok === false) { setErr(r.error || t('ws.xlgfield.refused')); return false; }
  return true;
};

function Pob({ api, t }: { api: F129Api; t: TFunc }) {
  const d = data129(api);
  const [vessel, setVessel] = useState('');
  const [beds, setBeds] = useState('');
  const [date, setDate] = useState(today());
  const [err, setErr] = useState('');
  const [read, setRead] = useState<F129ReadInfo | null>(null);
  const take = async ([f]: File[]) => {
    setErr('');
    try {
      const big = sizeProblem(f.size); if (big) throw new Error(big);
      if (!vessel.trim()) throw new Error(t('ws.xlgfield.need_vessel'));
      const v = vessel.trim(), { sources, excludedSheets } = readPobSheets(await f.arrayBuffer(), { vessel: v });
      const ro = pobRoster(sources, { date }), cap = pobCapacity(ro.rows, beds ? { [v]: +beds } : {}), chk = certChecks(ro.rows, date);
      setRead({ excluded: ro.excluded, excludedSheets, expired: chk.expired.length, expiring: chk.expiring.length, duplicates: chk.duplicates.length, rows: ro.rows.length });
      const keep: PobEntry[] = (cap.vessels as unknown as PobEntry[]).filter(x => x.vessel === v).map(x => ({ vessel: x.vessel, date, pob: x.pob, beds: x.beds, free: x.free, over: x.over, manhours: x.manhours }));
      save(api, t, setErr, { ...d, pob: [...d.pob.filter(x => x.vessel !== v), ...keep] }, t('ws.xlgfield.pob_label', { v }));
    } catch (e) { setErr(errMsg(e)); }
  };
  return (
    <div style={{ display: 'grid', gap: 8, alignContent: 'start', overflow: 'auto' }} data-testid="f129-pob">
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', fontSize: 11, alignItems: 'center' }}>
        <label>{t('ws.xlgfield.vessel')} <input value={vessel} onChange={e => setVessel(e.target.value)} data-testid="f129-vessel" style={{ width: 130 }} /></label>
        <label>{t('ws.xlgfield.beds')} <input type="number" min="0" value={beds} onChange={e => setBeds(e.target.value)} data-testid="f129-beds" style={{ width: 60 }} /></label>
        <label>{t('ws.xlgfield.day')} <input type="date" value={date} onChange={e => setDate(e.target.value)} data-testid="f129-date" /></label>
        <FilePick accept=".xlsx,.xlsm" label={t('ws.xlgfield.pick_pob')} title={t('ws.xlgfield.pick_pob_tip')} onFiles={take} testid="f129-pobfile" />
      </div>
      <span style={muted}>{t('ws.xlgfield.pob_note')}</span>
      <Err msg={err} testid="f129-error" />
      {read ? <Note testid="f129-read" msg={t('ws.xlgfield.pob_read', { n: read.rows, cols: read.excluded.join(', ') || '-', sheets: read.excludedSheets.join(', ') || '-', x: read.expired, s: read.expiring, d: read.duplicates })} /> : null}
      <Table testid="f129-capacity" caption={t('ws.xlgfield.capacity')} empty={t('ws.xlgfield.pob_empty')}
        cols={[['vessel', t('ws.xlgfield.vessel')], ['date', t('ws.xlgfield.day')], ['pob', 'POB'], ['beds', t('ws.xlgfield.beds')], ['free', t('ws.xlgfield.free')], ['manhours', t('ws.xlgfield.manhours')]]} rows={d.pob as unknown as Array<Record<string, unknown>>} />
      <Moves api={api} t={t} d={d} />
    </div>
  );
}

// XLG-129 movements and crew change forecast from the roster POB of each vessel read above
function Moves({ api, t, d }: { api: F129Api; t: TFunc; d: F129Data }) {
  const [err, setErr] = useState('');
  const read = (text: string) => { setErr(''); try { save(api, t, setErr, { ...d, moves: movesFrom(pasted(text)) }, t('ws.xlgfield.moves_label')); } catch (e) { setErr(errMsg(e)); } };
  const start = Object.fromEntries(d.pob.map(p => [p.vessel, p.pob]));
  const beds = Object.fromEntries(d.pob.filter(p => p.beds != null).map(p => [p.vessel, p.beds]));
  const fc = pobForecast(start, d.moves, beds) as Record<string, Array<{ date: string; start: number; in: number; out: number; by: string; end: number; beds: number | null; over: number }>>;
  const rows = Object.entries(fc).flatMap(([vessel, days]) => days.map(x => ({ vessel, ...x, overText: x.over ? '+' + x.over : '' })));
  const over = rows.filter(r => r.over);
  const loose = [...new Set(d.moves.map(m => m.vessel).filter(v => !(v in start)))];
  return (
    <section style={{ display: 'grid', gap: 8 }} aria-label={t('ws.xlgfield.moves')}>
      <Paste t={t} label={t('ws.xlgfield.paste_moves')} hint={COLS_MOVES} onRead={read} testid="f129-moves" />
      <Err msg={err} testid="f129-moves-error" />
      <Table testid="f129-forecast" caption={t('ws.xlgfield.moves')} empty={t('ws.xlgfield.moves_empty')}
        cols={[['vessel', t('ws.xlgfield.vessel')], ['date', t('ws.xlgfield.day')], ['start', t('ws.xlgfield.pob_start')], ['in', t('ws.xlgfield.pob_in')], ['out', t('ws.xlgfield.pob_out')], ['by', t('ws.xlgfield.pob_by')], ['end', 'POB'], ['beds', t('ws.xlgfield.beds')], ['overText', t('ws.xlgfield.pob_over')]]} rows={rows} />
      {over.length ? <div role="alert" data-testid="f129-over" style={{ color: '#9B2C2C', fontSize: 12 }}>{over.map(r => t('ws.xlgfield.pob_over_day', { date: r.date, v: r.vessel, pob: r.end, beds: r.beds })).join('; ')}</div> : null}
      {loose.length ? <Note testid="f129-moves-loose" msg={t('ws.xlgfield.moves_loose', { list: loose.join(', ') })} /> : null}
    </section>
  );
}

function Actions({ api, t }: { api: F129Api; t: TFunc }) {
  const moms = momsOf(fieldData(api).extracts);
  const reg = actionRegister(moms, { dataDate: today() } as never) as { fleet: { moms: number; actions: number; open: number; closed: number }; actions: ActionRow[] };
  return (
    <div style={{ display: 'grid', gap: 8, alignContent: 'start', overflow: 'auto' }} data-testid="f129-actions">
      <span style={{ fontSize: 12 }} data-testid="f129-fleet">{t('ws.xlgfield.fleet', { moms: reg.fleet.moms, n: reg.fleet.actions, open: reg.fleet.open, closed: reg.fleet.closed })}</span>
      <Table testid="f129-register" empty={t('ws.xlgfield.actions_empty')}
        cols={[['id', 'ID'], ['vessel', t('ws.xlgfield.vessel')], ['text', t('ws.xlgfield.action')], ['owner', t('ws.xlgfield.owner')], ['dueText', t('ws.xlgfield.due')], ['status', t('ws.xlgfield.status')], ['late', t('ws.xlgfield.late')]]}
        rows={reg.actions.map(a => ({ ...a, dueText: a.due && a.due.iso ? a.due.iso + (a.due.confirm ? ' ?' : '') : (a.written || '-') }))} />
      <span style={muted}>{t('ws.xlgfield.actions_note')}</span>
      <OnGantt api={api} t={t} actions={reg.actions} />
    </div>
  );
}

// XLG-135 the open actions that name an activity of the open schedule, on that row; red once the due passes its start
function OnGantt({ api, t, actions }: { api: F129Api; t: TFunc; actions: ActionRow[] }) {
  const cpm = api.cpm(), day0 = api.app.startUTC ? api.app.startUTC() : Date.UTC(2024, 6, 15), dd = today();
  const starts = cpm && cpm.S ? Object.fromEntries(api.project().activities.filter(a => cpm.S![a.id] != null).map(a => [a.id, new Date(day0 + cpm.S![a.id] * 86400000).toISOString().slice(0, 10)])) : {};
  const G = onGantt(actions, starts, dd) as OnGanttRow[];
  const [pick, setPick] = useState('');
  const why = (g: OnGanttRow) => (!g.due ? t('ws.xlgfield.og_nodue') : g.due > g.start ? t('ws.xlgfield.og_after') : g.due < dd ? t('ws.xlgfield.og_overdue') : t('ws.xlgfield.og_ok'));
  const show = () => { const g = G.find(x => x.action === pick); if (g) { api.select([g.activity]); api.goTab('gantt'); } };
  return (
    <section style={{ display: 'grid', gap: 6 }} aria-label={t('ws.xlgfield.og_title')}>
      <span style={{ fontSize: 12 }} data-testid="f129-og-n">{t('ws.xlgfield.og_n', { n: G.length, open: actions.filter(a => a.status === 'Open').length, red: G.filter(g => g.red).length })}</span>
      <Table testid="f129-og" caption={t('ws.xlgfield.og_title')} empty={t('ws.xlgfield.og_empty')}
        cols={[['action', 'ID'], ['vessel', t('ws.xlgfield.vessel')], ['activity', t('ws.xlgfield.activity')], ['start', t('ws.xlgfield.og_start')], ['due', t('ws.xlgfield.due')], ['state', t('ws.xlgfield.status')]]}
        rows={G.map(g => ({ ...g, state: (g.red ? t('ws.xlgfield.og_red') + ': ' : '') + why(g) }))} />
      {G.length ? <div style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 11 }}>
        <label>{t('ws.xlgfield.og_pick')} <select value={pick} onChange={e => setPick(e.target.value)} data-testid="f129-og-pick"><option value="">-</option>{G.map(g => <option key={g.action} value={g.action}>{g.action + ' / ' + g.activity}</option>)}</select></label>
        <Btn disabled={!pick} onClick={show} data-testid="f129-og-show">{t('ws.xlgfield.og_show')}</Btn>
      </div> : null}
    </section>
  );
}

function Gates({ api, t }: { api: F129Api; t: TFunc }) {
  const d = data129(api);
  const [err, setErr] = useState('');
  const rows = (text: string): Array<Record<string, string>> => pickRows(parsePaste(text)).rows;
  const readCerts = (text: string) => { setErr(''); try { save(api, t, setErr, { ...d, certs: rows(text).map(r => ({ id: r.id, type: r.type || 'MWS CoA', platform: r.platform, date: textDate(r.date) || r.date, scan: /^(y|yes|true|1|x|scan)/i.test(String(r.scan || '').trim()) })) }, t('ws.xlgfield.certs_label')); } catch (e) { setErr(errMsg(e)); } };
  const readInstalls = (text: string) => { setErr(''); try { save(api, t, setErr, { ...d, installs: rows(text).map(r => ({ platform: r.platform, planned: textDate(r.planned) || r.planned || null, date: textDate(r.date) || null, coa: r.coa || null })) }, t('ws.xlgfield.installs_label')); } catch (e) { setErr(errMsg(e)); } };
  const readPlans = (text: string) => { setErr(''); try { save(api, t, setErr, { ...d, plans: plansFrom(rows(text)) }, t('ws.xlgfield.plans_label')); } catch (e) { setErr(errMsg(e)); } };
  const readHandover = (text: string) => { setErr(''); try { save(api, t, setErr, { ...d, handovers: handoversFrom(rows(text)) }, t('ws.xlgfield.handover_label')); } catch (e) { setErr(errMsg(e)); } };
  const pp = passagePlans(d.plans);
  const hos = d.handovers.map(x => handover(x.h, { firstNo: x.firstNo }));
  const chain = mwsChain({ certs: d.certs, installs: d.installs });
  const warn = gateWarnings({ chain, handovers: hos, certs: d.certs });
  return (
    <div style={{ display: 'grid', gap: 8, alignContent: 'start', overflow: 'auto' }} data-testid="f129-gates">
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 8 }}>
        <Paste t={t} label={t('ws.xlgfield.paste_certs')} hint={COLS_CERTS} onRead={readCerts} testid="f129-certs" />
        <Paste t={t} label={t('ws.xlgfield.paste_installs')} hint={COLS_INSTALLS} onRead={readInstalls} testid="f129-installs" />
      </div>
      <Err msg={err} testid="f129-gate-error" />
      <Table testid="f129-chain" caption={t('ws.xlgfield.chain')} empty={t('ws.xlgfield.gates_empty')}
        cols={[['platform', t('ws.xlgfield.platform')], ['coaId', 'CoA'], ['install', t('ws.xlgfield.installed')], ['planned', t('ws.xlgfield.planned')], ['state', t('ws.xlgfield.status')]]}
        rows={chain.map(c => ({ ...c, state: c.held ? t('ws.xlgfield.held') : c.complete ? t('ws.xlgfield.complete') : '-' }))} />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 8 }}>
        <Paste t={t} label={t('ws.xlgfield.paste_plans')} hint={COLS_PLANS} onRead={readPlans} testid="f129-plans" />
        <Paste t={t} label={t('ws.xlgfield.paste_handover')} hint={COLS_HANDOVER} onRead={readHandover} testid="f129-handover" />
      </div>
      {pp.routes ? <span style={{ fontSize: 12 }} data-testid="f129-pp-register">{t('ws.xlgfield.pp_register', { a: pp.approved, n: pp.routes, p: pp.pending, c: pp.cancelled })}</span> : null}
      <Table testid="f129-pp" caption={t('ws.xlgfield.pp')} empty={t('ws.xlgfield.pp_empty')}
        cols={[['id', t('ws.xlgfield.pp_plan')], ['route', t('ws.xlgfield.pp_route')], ['stepsText', t('ws.xlgfield.pp_steps')], ['pendingWith', t('ws.xlgfield.pp_pending')], ['transit', t('ws.xlgfield.pp_transit')], ['neededBy', t('ws.xlgfield.pp_needed')], ['state', t('ws.xlgfield.status')]]}
        rows={pp.plans.filter(p => p.transit || !p.approved).map(p => ({ ...p, stepsText: p.done + ' / ' + p.steps, pendingWith: p.pendingWith || '-', transit: p.transit || '-', neededBy: p.neededBy || '-', state: p.cancelled ? t('ws.xlgfield.pp_cancelled') : p.approved ? t('ws.xlgfield.complete') : t('ws.xlgfield.pp_waiting') }))} />
      <Table testid="f129-ho" caption={t('ws.xlgfield.ho')} empty={t('ws.xlgfield.ho_empty')}
        cols={[['platform', t('ws.xlgfield.platform')], ['effective', t('ws.xlgfield.ho_effective')], ['n', t('ws.xlgfield.ho_rows')], ['site', t('ws.xlgfield.ho_site')], ['qc', t('ws.xlgfield.ho_qc')]]}
        rows={hos.map(h => ({ ...h, n: h.rows.length + (h.rows[0] ? ' (' + h.rows[0].vessel + ')' : ''), site: h.siteLag == null ? '-' : t('ws.xlgfield.ho_lag', { n: h.siteLag }), qc: h.qcPending ? t('ws.xlgfield.ho_pending') : t('ws.xlgfield.ho_lag', { n: h.qcLag }) }))} />
      {hos.some(h => h.rows.length) ? <Table testid="f129-ho-rows" caption={t('ws.xlgfield.ho_carried')} empty=""
        cols={[['id', 'ID'], ['name', t('ws.xlgfield.activity')], ['vessel', t('ws.xlgfield.vessel')], ['from', t('ws.xlgfield.ho_from')], ['gate', t('ws.xlgfield.ho_gate')]]} rows={hos.flatMap(h => h.rows) as unknown as Array<Record<string, unknown>>} /> : null}
      {warn.missing.length ? <Note testid="f129-missing" msg={t('ws.xlgfield.missing', { list: warn.missing.map(m => m.kind + ' ' + (m.id || '') + ' / ' + m.for).join('; ') })} /> : null}
      <span style={muted}>{t('ws.xlgfield.gates_note')}</span>
    </div>
  );
}

export default function F129Window({ api, props }: { api: F129Api; props?: Record<string, unknown> }) {
  const t = api.t; useAppRev(api);
  const [tab, setTab] = useHostView(props, TABS, 'pob');
  return (
    <div className="c4" data-testid="f129" data-help="F129" style={ROOT}>
      <Tabs t={t} tabs={TABS} tab={tab} setTab={setTab} id="f129" />
      {tab === 'pob' ? <Pob api={api} t={t} /> : tab === 'actions' ? <Actions api={api} t={t} /> : <Gates api={api} t={t} />}
    </div>
  );
}
