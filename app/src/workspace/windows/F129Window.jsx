// F129 POB + Actions + Gates (XLG-128..139; boards 53, 54, 55). POB: a POB list workbook read without its identity columns (fieldPob,
// io/fieldXlsx readPobSheets: name, passport, birth date and ID columns are never decoded); only the capacity per vessel is kept. Actions:
// the action register from the MOMs read in F127 (one ID for an action's whole life, due dates from text). Gates: the MWS chain from a
// pasted certificate register and install list; a planned install without its CoA is held. Nothing here marks a gate passed.
import React from 'react';
import { useAppRev } from './c08kit.jsx';
import { ROOT, muted, Tabs, Table, FilePick, Paste, Err, Note } from './fieldkit.jsx';
import { readPobSheets } from '../../io/fieldXlsx.js';
import { pobRoster, pobCapacity, certChecks } from '../../analysis/xlg/fieldPob.js';
import { actionRegister } from '../../analysis/xlg/fieldActions.js';
import { mwsChain, gateWarnings } from '../../analysis/xlg/fieldGates.js';
import { textDate } from '../../analysis/xlg/fieldUtil.js';
import { sizeProblem } from '../../io/uploadGuard.js';
import { parsePaste, pickRows, fieldData } from '../logic/fieldView.js';
import { useHostView } from '../logic/hostView.js';

const TABS = ['pob', 'actions', 'gates'];
// the header row each paste expects (data keys, matched case-insensitively; not UI text)
const COLS_CERTS = ['ID', 'Type', 'Platform', 'Date', 'Scan'].join('\t'), COLS_INSTALLS = ['Platform', 'Planned', 'Date', 'CoA'].join('\t');
const today = () => new Date().toISOString().slice(0, 10);
const data129 = (api) => ({ pob: [], certs: [], installs: [], ...(api.ext('F129') || {}) });
const save = (api, t, setErr, next, label) => { const r = api.setExt('F129', next, label); if (r && r.ok === false) { setErr(r.error || t('ws.xlgfield.refused')); return false; } return true; };

function Pob({ api, t }) {
  const d = data129(api), [vessel, setVessel] = React.useState(''), [beds, setBeds] = React.useState(''), [date, setDate] = React.useState(today());
  const [err, setErr] = React.useState(''), [read, setRead] = React.useState(null);
  const take = async ([f]) => {
    setErr('');
    try {
      const big = sizeProblem(f.size); if (big) throw new Error(big);
      if (!vessel.trim()) throw new Error(t('ws.xlgfield.need_vessel'));
      const v = vessel.trim(), { sources, excludedSheets } = readPobSheets(await f.arrayBuffer(), { vessel: v });
      const ro = pobRoster(sources, { date }), cap = pobCapacity(ro.rows, beds ? { [v]: +beds } : {}), chk = certChecks(ro.rows, date);
      setRead({ excluded: ro.excluded, excludedSheets, expired: chk.expired.length, expiring: chk.expiring.length, duplicates: chk.duplicates.length, rows: ro.rows.length });
      const keep = cap.vessels.filter(x => x.vessel === v).map(x => ({ vessel: x.vessel, date, pob: x.pob, beds: x.beds, free: x.free, over: x.over, manhours: x.manhours }));
      save(api, t, setErr, { ...d, pob: [...d.pob.filter(x => x.vessel !== v), ...keep] }, t('ws.xlgfield.pob_label', { v }));
    } catch (e) { setErr(e.message); }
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
        cols={[['vessel', t('ws.xlgfield.vessel')], ['date', t('ws.xlgfield.day')], ['pob', 'POB'], ['beds', t('ws.xlgfield.beds')], ['free', t('ws.xlgfield.free')], ['manhours', t('ws.xlgfield.manhours')]]} rows={d.pob} />
    </div>
  );
}

function Actions({ api, t }) {
  const moms = fieldData(api).extracts.filter(x => x.mom).map(x => ({ vessel: x.vessel || '-', mom: 'MOM-' + (x.mom.no || x.name), date: x.mom.date, actions: x.mom.actions })).filter(m => m.date);
  const reg = actionRegister(moms, { dataDate: today() });
  return (
    <div style={{ display: 'grid', gap: 8, alignContent: 'start', overflow: 'auto' }} data-testid="f129-actions">
      <span style={{ fontSize: 12 }} data-testid="f129-fleet">{t('ws.xlgfield.fleet', { moms: reg.fleet.moms, n: reg.fleet.actions, open: reg.fleet.open, closed: reg.fleet.closed })}</span>
      <Table testid="f129-register" empty={t('ws.xlgfield.actions_empty')}
        cols={[['id', 'ID'], ['vessel', t('ws.xlgfield.vessel')], ['text', t('ws.xlgfield.action')], ['owner', t('ws.xlgfield.owner')], ['dueText', t('ws.xlgfield.due')], ['status', t('ws.xlgfield.status')], ['late', t('ws.xlgfield.late')]]}
        rows={reg.actions.map(a => ({ ...a, dueText: a.due && a.due.iso ? a.due.iso + (a.due.confirm ? ' ?' : '') : (a.written || '-') }))} />
      <span style={muted}>{t('ws.xlgfield.actions_note')}</span>
    </div>
  );
}

function Gates({ api, t }) {
  const d = data129(api), [err, setErr] = React.useState('');
  const rows = (text) => pickRows(parsePaste(text)).rows;
  const readCerts = (text) => { setErr(''); try { save(api, t, setErr, { ...d, certs: rows(text).map(r => ({ id: r.id, type: r.type || 'MWS CoA', platform: r.platform, date: textDate(r.date) || r.date, scan: /^(y|yes|true|1|x|scan)/i.test(String(r.scan || '').trim()) })) }, t('ws.xlgfield.certs_label')); } catch (e) { setErr(e.message); } };
  const readInstalls = (text) => { setErr(''); try { save(api, t, setErr, { ...d, installs: rows(text).map(r => ({ platform: r.platform, planned: textDate(r.planned) || r.planned || null, date: textDate(r.date) || null, coa: r.coa || null })) }, t('ws.xlgfield.installs_label')); } catch (e) { setErr(e.message); } };
  const chain = mwsChain({ certs: d.certs, installs: d.installs }), warn = gateWarnings({ chain, certs: d.certs });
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
      {warn.missing.length ? <Note testid="f129-missing" msg={t('ws.xlgfield.missing', { list: warn.missing.map(m => m.kind + ' ' + (m.id || '') + ' / ' + m.for).join('; ') })} /> : null}
      <span style={muted}>{t('ws.xlgfield.gates_note')}</span>
    </div>
  );
}

export default function F129Window({ api, props }) {
  const t = api.t; useAppRev(api);
  const [tab, setTab] = useHostView(props, TABS, 'pob');
  return (
    <div className="c4" data-testid="f129" data-help="F129" style={ROOT}>
      <Tabs t={t} tabs={TABS} tab={tab} setTab={setTab} id="f129" />
      {tab === 'pob' ? <Pob api={api} t={t} /> : tab === 'actions' ? <Actions api={api} t={t} /> : <Gates api={api} t={t} />}
    </div>
  );
}
