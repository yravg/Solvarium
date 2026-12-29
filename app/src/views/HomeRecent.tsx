import React from 'react';
import { tr } from '../i18n/index.js';
import { Icon } from '../../vendor/yravg-a1/screens/app-shell';
import EmptyState from '../workspace/EmptyState.tsx';
import { runAct } from '../workspace/shell/barActions.ts';
import { CATALOG, latestCutoff, fmtDate, ago } from '../projects/store.ts';
import { openDemoProject, demoFirst } from '../projects/demo.ts';
import { bestEffort } from '../util/safe.ts';
import { getPanels } from '../workspace/logic/panels.js';
import { readFavs, resolveItem } from '../workspace/logic/favs.ts';
import * as S from '../workspace/logic/homeStarts.ts';
import { RECENT_KEY as DRIVE_RECENT } from '../io/google/drive.js';

export interface HomeRecentProps {
  app: any;
  bare?: boolean;
}

const VIEW_KEY = 'solvarium.home.recent.v1:';
const readView = (user: string): string => { try { return S.recentView(localStorage.getItem(VIEW_KEY + user)); } catch (e) { bestEffort('no storage: Recent schedules shows Cards')(e); return 'cards'; } };
const saveView = (user: string, v: string): void => { try { localStorage.setItem(VIEW_KEY + user, v); } catch (e) { bestEffort('no storage: the view choice lasts this visit only')(e); } };

function readUsage(app: any) {
  try {
    const fav = (x: string) => { const l = /^lk:/.test(x) ? resolveItem(x) : null; return !l ? x : l.type === 'tab' ? 'tab:' + l.key : l.id; };
    return { tabs: Object.values(getPanels().get('header').last || {}), screens: app.wsRecent ? app.wsRecent() : [], favs: readFavs().mine.flatMap((t: any) => t.items).map(fav) };
  } catch (e) { bestEffort('no usage readable: the first demo is recommended')(e); return {}; }
}

function useWidth(): number {
  const [w, setW] = React.useState<number>(() => (typeof window === 'undefined' ? 1528 : window.innerWidth));
  React.useEffect(() => { const on = () => setW(window.innerWidth); window.addEventListener('resize', on); return () => window.removeEventListener('resize', on); }, []);
  return w;
}

const THUMBS = new Map<string, any>();
async function loadThumb(app: any, p: any): Promise<any> {
  const c = latestCutoff(p), key = c ? c.id + '@' + (p.updated_at || '') : null;
  if (!key || !app.projApi || !app.projApi.loadVersion || !app.E) return { kind: 'none' };
  if (THUMBS.has(key)) return THUMBS.get(key);
  const { project } = await app.projApi.loadVersion(c.id);
  const acts: any[] = (project && project.activities) || [];
  let res: any = null; try { res = app.E.solveCPM(project); } catch { res = null; }
  const bars = res && res.ok ? acts.map((a) => ({ es: res.ES[a.id], ef: res.EF[a.id], crit: res.critical.has(a.id) })) : [];
  const names: Record<string, string> = (project && project.wbsNames) || {};
  const wbs = [...new Set(acts.map((a) => a.wbs).filter(Boolean))].map((w) => names[w] || w);
  const t = S.thumbOf({ bars, wbs });
  THUMBS.set(key, t);
  return t;
}

function Thumb({ app, p }: { app: any; p: any }) {
  const [t, setT] = React.useState<any>(null);
  React.useEffect(() => { let live = true; loadThumb(app, p).then((x) => { if (live) setT(x); }, () => { if (live) setT({ kind: 'none' }); }); return () => { live = false; }; }, [p.id, p.updated_at]);
  return (
    <span className="home-th" aria-hidden="true" data-thumb={t ? t.kind : 'loading'}>
      {t && t.kind === 'bars' ? (
        <svg viewBox="0 0 100 100" preserveAspectRatio="none">
          {t.bars.map((b: any, i: number) => <rect key={i} x={b.x} y={6 + i * (88 / t.bars.length)} width={b.w} height={Math.max(3, 88 / t.bars.length - 4)} rx="1" className={b.crit ? 'crit' : undefined} />)}
        </svg>) : null}
      {t && t.kind === 'wbs' ? t.rows.map((r: string, i: number) => <span key={i}>{r}</span>) : null}
    </span>
  );
}

export default function HomeRecent({ app, bare }: HomeRecentProps) {
  const width = useWidth(), user: string = app.wsUser ? app.wsUser() : 'local';
  const [view, setView] = React.useState<string>(() => readView(user));
  const store = app.state.projRows;
  const pick = (v: string) => { setView(v); saveView(user, v); };
  const goPlan = () => app.setState({ tab: 'projects', menu: null });
  const toDash = (ok: boolean) => { if (ok) app.setState({ tab: 'dash', menu: null }); };
  const open = (r: any) => {
    if (r.catalog) { openDemoProject(app, { key: r.catalog }).then(toDash); return; }
    const p = (store || []).find((x: any) => x.id === r.id); if (p && app.projGo) app.projGo(p).then(toDash);
  };
  const plain = (store || []).map((p: any) => { const c = latestCutoff(p); return { id: p.id, name: p.name, code: p.code, kind: p.kind, activities: c ? c.activity_count : null, dataDate: c ? c.cutoff_date : '', updated: p.updated_at }; });
  const slots = S.cardSlots(width), cols: string[] = S.tableCols(width);
  const rows: any[] = S.recentRows(plain, view === 'cards' ? slots - 1 : slots, demoFirst(CATALOG.filter((c: any) => c.shelf === 'demos')));
  const byId = new Map<any, any>((store || []).map((p: any) => [p.id, p]));
  const meta = (r: any) => (r.catalog ? r.code : r.activities != null ? tr('ws.home.card_meta', { code: r.code, n: r.activities, when: ago(r.updated) }) : tr('ws.home.card_meta_nocount', { code: r.code, when: ago(r.updated) }));
  const cell = (r: any, c: string) => (c === 'activities' ? (r.activities != null ? r.activities : '—') : c === 'dataDate' ? fmtDate(r.dataDate) : c === 'edited' ? (r.updated ? ago(r.updated) : '—') : r[c]);
  const head = (
    <div className="home-sh">
      {bare ? <span /> : <h2 className="home-cap">{tr('ws.home.recent')}</h2>}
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
  if (!Array.isArray(store)) return null;
  const rec: any = !plain.length ? S.recommendDemo(readUsage(app), rows.filter((r) => r.catalog).map((r) => r.catalog)) : null;
  const none = !plain.length ? (
    <div className="home-em" data-testid="home-recent-empty">
      <EmptyState kind={undefined} app={app} title={tr('ws.home.recent_none')} body={tr('ws.home.recent_none_body')}
        actions={[{ id: 'demo', label: tr('ws.home.open_demo'), onClick: () => (rec ? open({ catalog: rec.key }) : openDemoProject(app)) }]} />
    </div>) : null;
  const isRec = (r: any) => !!(rec && r.catalog === rec.key);
  if (!rows.length) return <section className="home-sec" aria-label={tr('ws.home.recent')} data-testid="home-recent">{head}{none}</section>;
  return (
    <section className="home-sec" aria-label={tr('ws.home.recent')} data-testid="home-recent">
      {head}
      {none}
      {view === 'cards' ? (
        <div className="home-cg" data-testid="home-recent-grid">
          {rows.map((r) => (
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
          <thead><tr>{cols.map((c) => <th key={c} className={c === 'activities' ? 'num' : undefined}>{tr('ws.home.col_' + c)}</th>)}</tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} data-testid={r.catalog ? 'home-demorow-' + r.catalog : 'home-row-' + r.id} onClick={() => open(r)}>
                {cols.map((c) => (
                  <td key={c} className={c === 'name' ? 'nm' : c === 'activities' ? 'num' : 'mu'}>
                    {c === 'name' ? <button type="button" className="home-rn" onClick={(e) => { e.stopPropagation(); open(r); }}>{r.name}</button> : cell(r, c)}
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

function DriveRecent({ app }: { app: any }) {
  let list: any[] = [];
  try { list = JSON.parse(localStorage.getItem(DRIVE_RECENT) || '[]'); } catch (e) { bestEffort('home: Drive recent list unreadable')(e); }
  if (!Array.isArray(list) || !list.length) return null;
  return (
    <div className="home-drive" data-testid="home-drive">
      <span className="home-tag">{tr('ws.home.drive_recent')}</span>
      {list.slice(0, 5).map((r) => (
        <button key={r.id} type="button" className="home-lnk" data-testid={'home-drive-' + r.id} title={tr('ws.home.drive_open', { name: r.name })} onClick={() => app.wsOpen && app.wsOpen('F188', { reopen: { id: r.id, name: r.name } })}>{r.name}</button>
      ))}
    </div>
  );
}
