// Home tab, Recent schedules (docs/requirements/home-tab.prd.md HOM-031, HOM-043, HOM-080; canvas boards HM01, HM06). The view only renders
// workspace/logic/homeStarts.js: rows from the Projects store (app.state.projRows), shown with the Projects page's own formatters
// (fmtDate, ago) so the values match Projects. A card or row opens the schedule as the side menu does (app.projGo, then the dashboard).
// With an empty store one demo card is "Recommended for you" (homeStarts.recommendDemo, from the usage the browser keeps) and Open a demo opens it.
// The thumbnail is drawn from the latest saved version's own CPM dates (app.E.solveCPM ES / EF), or its first WBS rows, never invented.
import React from 'react';
import { tr } from '../i18n/index.js';
import { Icon } from '../../vendor/yravg-a1/screens/app-shell';
import EmptyState from '../workspace/EmptyState.jsx';
import { runAct } from '../workspace/shell/barActions.js';
import { CATALOG, latestCutoff, fmtDate, ago } from '../projects/store.js';
import { openDemoProject, demoFirst } from '../projects/demo.js';
import { bestEffort } from '../util/safe.js';
import { getPanels } from '../workspace/logic/panels.js';
import { readFavs, resolveItem } from '../workspace/logic/favs.js';
import * as S from '../workspace/logic/homeStarts.js';
import { RECENT_KEY as DRIVE_RECENT } from '../io/google/drive.js';

const VIEW_KEY = 'solvarium.home.recent.v1:'; // Cards or Table per user (HOM-031)
const readView = (user) => { try { return S.recentView(localStorage.getItem(VIEW_KEY + user)); } catch (e) { bestEffort('no storage: Recent schedules shows Cards')(e); return 'cards'; } };
const saveView = (user, v) => { try { localStorage.setItem(VIEW_KEY + user, v); } catch (e) { bestEffort('no storage: the view choice lasts this visit only')(e); } };

// the usage signals the browser already keeps, for homeStarts.recommendDemo: remembered header tabs, recent screens, own favourite sets
function readUsage(app) {
  try {
    const fav = (x) => { const l = /^lk:/.test(x) ? resolveItem(x) : null; return !l ? x : l.type === 'tab' ? 'tab:' + l.key : l.id; };
    return { tabs: Object.values(getPanels().get('header').last || {}), screens: app.wsRecent ? app.wsRecent() : [], favs: readFavs().mine.flatMap(t => t.items).map(fav) };
  } catch (e) { bestEffort('no usage readable: the first demo is recommended')(e); return {}; }
}

function useWidth() {
  const [w, setW] = React.useState(() => (typeof window === 'undefined' ? 1528 : window.innerWidth));
  React.useEffect(() => { const on = () => setW(window.innerWidth); window.addEventListener('resize', on); return () => window.removeEventListener('resize', on); }, []);
  return w;
}

const THUMBS = new Map(); // cutoff id + edit time -> thumbOf result, for this visit
async function loadThumb(app, p) {
  const c = latestCutoff(p), key = c ? c.id + '@' + (p.updated_at || '') : null;
  if (!key || !app.projApi || !app.projApi.loadVersion || !app.E) return { kind: 'none' };
  if (THUMBS.has(key)) return THUMBS.get(key);
  const { project } = await app.projApi.loadVersion(c.id);
  const acts = (project && project.activities) || [];
  let res = null; try { res = app.E.solveCPM(project); } catch { res = null; } // a schedule the engine cannot solve shows its WBS rows
  const bars = res && res.ok ? acts.map(a => ({ es: res.ES[a.id], ef: res.EF[a.id], crit: res.critical.has(a.id) })) : [];
  const names = (project && project.wbsNames) || {};
  const wbs = [...new Set(acts.map(a => a.wbs).filter(Boolean))].map(w => names[w] || w);
  const t = S.thumbOf({ bars, wbs });
  THUMBS.set(key, t);
  return t;
}

function Thumb({ app, p }) {
  const [t, setT] = React.useState(null);
  React.useEffect(() => { let live = true; loadThumb(app, p).then(x => { if (live) setT(x); }, () => { if (live) setT({ kind: 'none' }); }); return () => { live = false; }; }, [p.id, p.updated_at]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <span className="home-th" aria-hidden="true" data-thumb={t ? t.kind : 'loading'}>
      {t && t.kind === 'bars' ? (
        <svg viewBox="0 0 100 100" preserveAspectRatio="none">
          {t.bars.map((b, i) => <rect key={i} x={b.x} y={6 + i * (88 / t.bars.length)} width={b.w} height={Math.max(3, 88 / t.bars.length - 4)} rx="1" className={b.crit ? 'crit' : undefined} />)}
        </svg>) : null}
      {t && t.kind === 'wbs' ? t.rows.map((r, i) => <span key={i}>{r}</span>) : null}
    </span>
  );
}

export default function HomeRecent({ app }) {
  const width = useWidth(), user = app.wsUser ? app.wsUser() : 'local';
  const [view, setView] = React.useState(() => readView(user));
  const store = app.state.projRows;
  const pick = (v) => { setView(v); saveView(user, v); };
  const goPlan = () => app.setState({ tab: 'projects', menu: null });
  const toDash = (ok) => { if (ok) app.setState({ tab: 'dash', menu: null }); };
  const open = (r) => { // a demo the store has no copy of opens as the Projects demo gallery does (clone once, then open)
    if (r.catalog) { openDemoProject(app, { key: r.catalog }).then(toDash); return; }
    const p = (store || []).find(x => x.id === r.id); if (p && app.projGo) app.projGo(p).then(toDash);
  };
  const plain = (store || []).map(p => { const c = latestCutoff(p); return { id: p.id, name: p.name, code: p.code, kind: p.kind, activities: c ? c.activity_count : null, dataDate: c ? c.cutoff_date : '', updated: p.updated_at }; });
  const slots = S.cardSlots(width), cols = S.tableCols(width);
  const rows = S.recentRows(plain, view === 'cards' ? slots - 1 : slots, demoFirst(CATALOG.filter(c => c.shelf === 'demos'))); // HOM-031: demos fill a short list
  const byId = new Map((store || []).map(p => [p.id, p]));
  const meta = (r) => (r.catalog ? r.code : r.activities != null ? tr('ws.home.card_meta', { code: r.code, n: r.activities, when: ago(r.updated) }) : tr('ws.home.card_meta_nocount', { code: r.code, when: ago(r.updated) }));
  const cell = (r, c) => (c === 'activities' ? (r.activities != null ? r.activities : '—') : c === 'dataDate' ? fmtDate(r.dataDate) : c === 'edited' ? (r.updated ? ago(r.updated) : '—') : r[c]);
  const head = (
    <div className="home-sh">
      <h2 className="home-cap">{tr('ws.home.recent')}</h2>
      {rows.length ? (
        <span className="home-shr">
          <span className="home-seg" role="group" aria-label={tr('ws.home.recent_view')}>
            <button type="button" aria-pressed={view === 'cards'} data-testid="home-recent-cards" onClick={() => pick('cards')}>{tr('ws.home.cards')}</button>
            <button type="button" aria-pressed={view === 'table'} data-testid="home-recent-table" onClick={() => pick('table')}>{tr('ws.home.table')}</button>
          </span>
          <button type="button" className="home-lnk" data-testid="home-go-plan" onClick={goPlan}>{tr('ws.home.go_plan')}<Icon name="right" size={14} /></button>
        </span>) : null}
    </div>
  );
  if (!Array.isArray(store)) return null; // the store has not answered yet (HomeTab asks it on mount)
  const rec = !plain.length ? S.recommendDemo(readUsage(app), rows.filter(r => r.catalog).map(r => r.catalog)) : null; // one demo marked, from usage
  const none = !plain.length ? ( // HOM-043: only when the store holds no project; the demos fill the cards under it (HOM-031)
    <div className="home-em" data-testid="home-recent-empty">
      <EmptyState title={tr('ws.home.recent_none')} body={tr('ws.home.recent_none_body')}
        actions={[{ id: 'demo', label: tr('ws.home.open_demo'), onClick: () => (rec ? open({ catalog: rec.key }) : openDemoProject(app)) }]} />
    </div>) : null;
  const isRec = (r) => !!(rec && r.catalog === rec.key);
  if (!rows.length) return <section className="home-sec" aria-label={tr('ws.home.recent')} data-testid="home-recent">{head}{none}</section>;
  return (
    <section className="home-sec" aria-label={tr('ws.home.recent')} data-testid="home-recent">
      {head}
      {none}
      {view === 'cards' ? (
        <div className="home-cg" data-testid="home-recent-grid">
          {rows.map(r => (
            <button key={r.id} type="button" className={isRec(r) ? 'home-ca home-ca-rec' : 'home-ca'} data-testid={r.catalog ? 'home-demo-' + r.catalog : 'home-card-' + r.id} title={tr('ws.home.open_schedule', { name: r.name })} onClick={() => open(r)}>
              {r.catalog ? <span className="home-th" aria-hidden="true" data-thumb="none" /> : <Thumb app={app} p={byId.get(r.id)} />}
              <span className="home-cb"><b>{r.name}{r.demo ? <i className="home-tag">{tr('ws.home.demo')}</i> : null}</b><span>{meta(r)}</span>
                {isRec(r) ? <span className="home-rec-why"><i className="home-tag home-rec" data-testid="home-rec">{tr('ws.home.rec_tag')}</i> {tr(rec.reason)}</span> : null}</span>
            </button>))}
          <button type="button" className="home-ca home-nw" data-testid="home-card-template" onClick={() => runAct(app, { do: 'new-project' })}>
            <Icon name="plus" size={16} />{tr('ws.home.from_template')}
          </button>
        </div>
      ) : (
        <table className="home-tb" data-testid="home-recent-tablebox" aria-label={tr('ws.home.recent')}>
          <thead><tr>{cols.map(c => <th key={c} className={c === 'activities' ? 'num' : undefined}>{tr('ws.home.col_' + c)}</th>)}</tr></thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.id} data-testid={r.catalog ? 'home-demorow-' + r.catalog : 'home-row-' + r.id} onClick={() => open(r)} tabIndex={0} onKeyDown={keyActivate(() => open(r))}>
                {cols.map(c => (
                  <td key={c} className={c === 'name' ? 'nm' : c === 'activities' ? 'num' : 'mu'}>
                    {c === 'name' ? <button type="button" className="home-rn" onClick={e => { e.stopPropagation(); open(r); }}>{r.name}</button> : cell(r, c)}
                    {c === 'name' && r.demo ? <i className="home-tag">{tr('ws.home.demo')}</i> : null}
                    {c === 'name' && isRec(r) ? <i className="home-tag home-rec" data-testid="home-rec" title={tr(rec.reason)}>{tr('ws.home.rec_tag')}</i> : null}
                  </td>))}
              </tr>))}
          </tbody>
        </table>
      )}
      <DriveRecent app={app} />
    </section>
  );
}

// GDS-004: the Drive files opened or saved through F188 lately; a click opens F188 on that file (Google asks for the token on a click there)
function DriveRecent({ app }) {
  let list = [];
  try { list = JSON.parse(localStorage.getItem(DRIVE_RECENT) || '[]'); } catch (e) { bestEffort('home: Drive recent list unreadable')(e); }
  if (!Array.isArray(list) || !list.length) return null;
  return (
    <div className="home-drive" data-testid="home-drive">
      <span className="home-tag">{tr('ws.home.drive_recent')}</span>
      {list.slice(0, 5).map(r => (
        <button key={r.id} type="button" className="home-lnk" data-testid={'home-drive-' + r.id} title={tr('ws.home.drive_open', { name: r.name })} onClick={() => app.wsOpen && app.wsOpen('F188', { reopen: { id: r.id, name: r.name } })}>{r.name}</button>
      ))}
    </div>
  );
}
