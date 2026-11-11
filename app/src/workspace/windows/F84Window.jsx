// F84 Schedule changes (PlanLab parity: GNT-004, 005, 012, 014..017, 019..022). The open schedule against a reference plan (the state before
// the last change, or a scenario): Change column and changed rows with ghost bars, an inserted fragnet with its tie-in links and the finish
// shift, the critical path comparison, one search over activities / codes / resources / WBS and the left views, floating Effort and Cost
// cards. Pure logic: workspace/logic/scheduleView.js. A row click selects the activity everywhere (api.select); edits go through api.commit.
import React from 'react';
import { tr } from '../../i18n/index.js';
import { useAppRev, Btn, Chip, Sec, Tabs, Kpi, signed } from './c04kit.jsx';
import { changeRows, critCompare, fragnetView, searchSchedule, leftView, LEFT_VIEWS, kpiCards, rowWindow, gridKey } from '../logic/scheduleView.js';
import { editActivity } from '../logic/inspector.js';
import { fromEvent } from '../logic/keys.js';
import F84Review from './F84Review.jsx';

const ROW_H = 26, VIEW_H = 360, TONE = { late: '#B4451F', early: '#2E7D4F', same: '#6B6650', none: '#6B6650' };

export default function F84Window({ api, props }) {
  const t = api.t, app = api.app, E = app.E, live = app.project;
  useAppRev(api);
  const [tab, setTab] = React.useState((props && props.tab) || 'chg');
  const [refKey, setRefKey] = React.useState((props && props.refKey) || '');
  const [onlyChanged, setOnlyChanged] = React.useState(!!(props && props.only));
  const [q, setQ] = React.useState((props && props.q) || '');
  const [view, setView] = React.useState('wbs');
  const [top, setTop] = React.useState(0);
  const [grid, setGrid] = React.useState({ row: 0, editing: false });
  const [draft, setDraft] = React.useState('');
  const [msg, setMsg] = React.useState('');
  const gridRef = React.useRef(null);
  const fmt = (d) => (app.fmtDate ? app.fmtDate(d) : String(d));
  const unit = api.unit();
  const withCal = (p) => ({ ...p, calendars: p.calendars || live.calendars });
  const plan = (p) => { const x = withCal(p); return { project: x, res: E.solveCPM(x) }; };
  const scen = app.scenarios || [], prev = app._undo && app._undo.project;
  const refs = [...(prev ? [{ key: 'undo', label: t('ws.pl2s.ref_undo'), project: prev }] : []), ...scen.map(s => ({ key: 's:' + s.id, label: s.name, project: s.project }))];
  const refOpt = refs.find(r => r.key === refKey) || refs[0] || null;
  const cur = plan(live), ref = refOpt ? plan(refOpt.project) : null;
  const all = ref ? changeRows(cur, ref, fmt).sort((x, y) => cur.res.S[x.id] - cur.res.S[y.id]) : [], rows = onlyChanged ? all.filter(r => r.changed) : all;
  const fv = ref ? fragnetView(ref, cur, fmt, unit) : null, frag = new Set(fv ? fv.fragIds : []);
  const cards = kpiCards(E, cur, ref);
  const win = rowWindow(rows.length, ROW_H, top, VIEW_H);
  const span = Math.max(1, cur.res.makespan, ref ? ref.res.makespan : 0), pct = (d) => (100 * d / span).toFixed(2) + '%';
  const sel = api.selection();
  const pick = (id) => api.select([id]);
  const row = Math.min(grid.row, Math.max(0, rows.length - 1));

  const onKey = (e) => {
    const k = fromEvent(e); if (!['Up', 'Down', 'Enter', 'Esc'].includes(k)) return; // Ctrl+Z is the app's own key handler (state/history.js)
    const r = gridKey({ row, n: rows.length, editing: grid.editing }, k);
    e.preventDefault(); e.stopPropagation();
    if (r.commit) {
      const out = editActivity(live, rows[row].id, 'dur', draft);
      if (!out.ok) { setMsg(t('ws.pl2s.bad_dur')); return; }
      if (!out.same) { const c = api.commit(out.project, out.label); if (!c || !c.ok) { setMsg((c && c.error) || t('ws.pl2s.bad_dur')); return; } }
      setMsg('');
    }
    if (grid.editing && !r.state.editing && gridRef.current) gridRef.current.focus(); // the cell input goes away: keep the keyboard on the grid
    if (r.state.editing && !grid.editing) setDraft(String((live.activities.find(a => a.id === rows[row].id) || {}).dur));
    if (r.state.row !== row && rows[r.state.row]) { pick(rows[r.state.row].id); if (r.state.row < win.from + 8 || r.state.row >= win.to - 8) setTop(Math.max(0, (r.state.row - 4) * ROW_H)); }
    setGrid({ row: r.state.row, editing: r.state.editing });
  };
  const delta = (d) => <span style={{ color: TONE[d.tone] }}>{d.arrow ? d.arrow + ' ' : ''}{d.text}</span>;
  const B = ({ on, children }) => (on ? <b>{children}</b> : children);

  const cc = ref ? critCompare(ref, cur) : null;
  const hits = searchSchedule(live, q), groups = leftView(live, view);
  const MARK = { both: '', added: 'good', removed: 'bad' };

  return (
    <div className="c4" data-testid="f84" data-help="F84">
      <div className="c4-head">
        <span className="c4-title">{t('ws.pl2s.title')}</span>
        <span className="c4-sub">{t('ws.pl2s.sub')}</span>
        <span className="c4-grow" />
        {fv ? <Chip kind={fv.finish.tone === 'late' ? 'bad' : fv.finish.tone === 'early' ? 'good' : ''} testid="f84-finish" title={t('ws.pl2s.finish_tip')}>{t('ws.pl2s.finish', { id: fv.finish.id })} {fv.finish.label}</Chip> : null}
      </div>
      <div className="c4-row" data-testid="f84-cards" style={{ position: 'sticky', top: 0, zIndex: 2, justifyContent: 'flex-end' }}>
        {cards.map(c => <Kpi key={c.key} testid={'f84-kpi-' + c.key} label={t('ws.pl2s.kpi_' + c.key)} value={Math.round(c.value).toLocaleString('en-GB')} sub={c.delta == null ? null : signed(c.delta)} />)}
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ v: 'chg', label: t('ws.pl2s.tab_chg') }, { v: 'crit', label: t('ws.pl2s.tab_crit') }, { v: 'find', label: t('ws.pl2s.tab_find') }, { v: 'review', label: t('ws.pl2s.tab_review') }]} />
      <div className="c4-body">
        {msg ? <div className="c4-note" role="alert" data-testid="f84-msg">{msg}</div> : null}
        {tab === 'review' ? <F84Review api={api} fmt={fmt} /> : null}
        {tab !== 'find' && tab !== 'review' ? (
          <div className="c4-row">
            <label>{t('ws.pl2s.ref')} <select value={refOpt ? refOpt.key : ''} onChange={e => setRefKey(e.target.value)} data-testid="f84-ref" disabled={!refs.length}>
              {refs.map(r => <option key={r.key} value={r.key}>{r.label}</option>)}
            </select></label>
            {tab === 'chg' ? <label className="c4-check"><input type="checkbox" checked={onlyChanged} onChange={e => { setOnlyChanged(e.target.checked); setTop(0); }} data-testid="f84-only" />{t('ws.pl2s.only_changed')}</label> : null}
          </div>
        ) : null}
        {tab !== 'find' && !ref ? <div className="c4-muted" data-testid="f84-noref">{t('ws.pl2s.no_ref')}</div> : null}
        {tab === 'chg' && ref ? (
          <>
            {fv.fragIds.length ? (
              <Sec title={t('ws.pl2s.frag_title', { n: fv.fragIds.length })} testid="f84-frag">
                <div className="c4-row">{fv.tieIns.map(l => <Chip key={l.from + '>' + l.to} kind="warn" testid="f84-tie">{l.from} {'→'} {l.to} {l.type}{l.lag ? (l.lag > 0 ? '+' : '') + l.lag : ''}</Chip>)}</div>
                <div className="c4-muted">{t('ws.pl2s.frag_note', { n: fv.affected.length, crit: fv.finish.newlyCritical.length })}</div>
              </Sec>
            ) : null}
            <div ref={gridRef} tabIndex={0} role="grid" aria-label={t('ws.pl2s.tab_chg')} aria-rowcount={rows.length} onKeyDown={onKey} onScroll={e => setTop(e.currentTarget.scrollTop)} data-testid="f84-grid" style={{ maxHeight: VIEW_H, overflowY: 'auto' }} {...api.tip(t('ws.pl2s.grid_tip'), ['Up', 'Down', 'Enter', 'Esc', 'Ctrl+Z'])}>
              <table className="c4-tbl">
                <thead><tr><th aria-label={tr('ws.au.col_actions')} /><th>{t('ws.pl2s.col_id')}</th><th>{t('ws.pl2s.col_name')}</th><th>{t('ws.pl2s.col_dur')}</th><th>{t('ws.pl2s.col_start')}</th><th>{t('ws.pl2s.col_finish')}</th><th>{t('ws.pl2s.col_change')}</th><th style={{ width: 160 }}>{t('ws.pl2s.col_bar')}</th></tr></thead>
                <tbody>
                  {win.padTop ? <tr style={{ height: win.padTop }}><td colSpan={8} /></tr> : null}
                  {rows.slice(win.from, win.to).map((r, i) => {
                    const idx = win.from + i, S = cur.res.S[r.id], F = cur.res.F[r.id], isFrag = frag.has(r.id), crit = cur.res.critical.has(r.id);
                    return (
                      <tr key={r.id} role="row" aria-rowindex={idx + 1} aria-selected={sel.includes(r.id) || idx === row} onClick={() => { setGrid({ row: idx, editing: false }); pick(r.id); }} data-testid={'f84-row-' + r.id} style={{ height: ROW_H, cursor: 'pointer' }} tabIndex={0} onKeyDown={keyActivate(() => { setGrid({ row: idx, editing: false }); pick(r.id); })}>
                        <td>{r.dot ? <span title={t('ws.pl2s.changed')} aria-label={t('ws.pl2s.changed')} data-testid="f84-dot" style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 4, background: '#2E7D4F' }} /> : null}</td>
                        <td className="c4-mono">{r.id}</td>
                        <td>{r.name} {isFrag ? <Chip kind="warn" testid="f84-fragtag">{t('ws.pl2s.fragnet')}</Chip> : null}</td>
                        <td>{grid.editing && idx === row ? <input type="text" autoFocus value={draft} aria-label={t('ws.pl2s.col_dur')} onChange={e => setDraft(e.target.value)} data-testid="f84-edit" style={{ width: 56 }} /> : <B on={r.bold.dur}>{r.durText || ''}</B>}</td>
                        <td><B on={r.bold.start}>{r.startText}</B></td>
                        <td><B on={r.bold.finish}>{r.finishText}</B></td>
                        <td className="c4-mono" data-testid={'f84-chg-' + r.id}>{delta(r.start)} / {delta(r.finish)}</td>
                        <td><div style={{ position: 'relative', height: 14 }}>
                          {r.ghost ? <i data-testid="f84-ghost" title={t('ws.pl2s.ghost')} style={{ position: 'absolute', top: 9, height: 4, left: pct(r.ghost.S), width: pct(Math.max(0.5, r.ghost.F - r.ghost.S)), background: '#C2B695' }} /> : null}
                          <i style={{ position: 'absolute', top: 1, height: 7, left: pct(S), width: pct(Math.max(0.5, F - S)), background: isFrag ? '#7A4FD0' : crit ? 'var(--bad)' : '#3E7CB1' }} />
                        </div></td>
                      </tr>
                    );
                  })}
                  {win.padBottom ? <tr style={{ height: win.padBottom }}><td colSpan={8} /></tr> : null}
                </tbody>
              </table>
            </div>
            <div className="c4-muted">{t('ws.pl2s.chg_note', { n: all.filter(r => r.changed).length, total: all.length, unit })}</div>
          </>
        ) : null}
        {tab === 'crit' && cc ? (
          <Sec title={t('ws.pl2s.crit_title', { a: cc.counts.a, b: cc.counts.b, both: cc.counts.both })}>
            <table className="c4-tbl" data-testid="f84-crit">
              <thead><tr><th>{t('ws.pl2s.col_id')}</th><th>{t('ws.pl2s.col_name')}</th><th>{t('ws.pl2s.crit_a', { name: refOpt.label })}</th><th>{t('ws.pl2s.crit_b')}</th><th aria-label={tr('ws.au.col_actions')} /></tr></thead>
              <tbody>{cc.rows.map(r => (
                <tr key={r.id} onClick={() => pick(r.id)} aria-selected={sel.includes(r.id)} data-testid={'f84-crit-' + r.id} style={{ cursor: 'pointer' }} tabIndex={0} onKeyDown={keyActivate(() => pick(r.id))}>
                  <td className="c4-mono">{r.id}</td><td>{r.name}</td><td>{r.inA ? '●' : ''}</td><td>{r.inB ? '●' : ''}</td>
                  <td><Chip kind={MARK[r.mark]}>{r.mark === 'added' ? '+ ' : r.mark === 'removed' ? '− ' : ''}{t('ws.pl2s.mark_' + r.mark)}</Chip></td>
                </tr>
              ))}</tbody>
            </table>
          </Sec>
        ) : null}
        {tab === 'find' ? (
          <>
            <div className="c4-row">
              <input type="search" value={q} placeholder={t('ws.pl2s.search')} aria-label={t('ws.pl2s.search')} onChange={e => setQ(e.target.value)} data-testid="f84-q" style={{ flex: 1 }} />
              <label>{t('ws.pl2s.view')} <select value={view} onChange={e => setView(e.target.value)} data-testid="f84-view">{LEFT_VIEWS.map(v => <option key={v} value={v}>{t('ws.pl2s.view_' + v)}</option>)}</select></label>
            </div>
            {q.trim() ? (
              <Sec title={t('ws.pl2s.hits', { n: hits.length })}>
                {hits.length ? <table className="c4-tbl" data-testid="f84-hits"><tbody>{hits.map(h => (
                  <tr key={h.kind + h.id}><td><Chip>{t('ws.pl2s.kind_' + h.kind)}</Chip></td><td className="c4-mono">{h.id}</td><td>{h.label}</td>
                    <td><Btn onClick={() => api.select(h.ids)} data-testid={'f84-hit-' + h.kind + '-' + h.id}>{t('ws.pl2s.select_n', { n: h.ids.length })}</Btn></td></tr>
                ))}</tbody></table> : <div className="c4-muted" data-testid="f84-nohits">{t('ws.pl2s.no_hits')}</div>}
              </Sec>
            ) : (
              <Sec title={t('ws.pl2s.view_' + view)}>
                <table className="c4-tbl" data-testid="f84-groups"><tbody>{groups.map(g => (
                  <tr key={g.key}><td>{g.label || t('ws.pl2s.unassigned')}</td><td>{g.ids.length}</td><td><Btn onClick={() => api.select(g.ids)}>{t('ws.pl2s.select_n', { n: g.ids.length })}</Btn></td></tr>
                ))}</tbody></table>
              </Sec>
            )}
          </>
        ) : null}
      </div>
    </div>
  );
}
