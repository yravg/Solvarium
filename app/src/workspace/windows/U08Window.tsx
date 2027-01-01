// U08 Side-by-side: two versions (or projects) read-only beside each other on one time axis. Header strip per pane (project, version, data date,
// finish), difference markers on the bars that moved (the finish delta in days), a change count and the finish delta in working days,
// linked scrolling and linked selection (each can be switched off). The numbers are the forensic comparison tools' (logic/sideBySide.js).
// props: { left, right } = version ids, or '$cur' for the version that is open now. The pinned baseline of the project is the "from" side.
import React, { useEffect, useMemo, useReducer, useState } from 'react';
import { tr } from '../../i18n/index.js';
import { getDocTabs, tabLabel } from '../logic/docTabs.js';
import { compareTargetForProject } from '../logic/compareVersion.ts';
import { compare, barBox, deltaText } from '../logic/sideBySide.ts';
import { sideDiff, bringActivities, bringResource, missingResources } from '../logic/versionBring.ts';
import { injectCss } from './injectCss.ts';
import css from './w3win.css?inline';
import { keyActivate } from '../../util/keyActivate.ts';
import type { WinApi, WinWindowProps } from './winApi.ts';

injectCss('w3win', css);

const activeCid = (app: any) => { const a = app.projActive && app.projActive(); return a ? a.cutoff.id : null; };

// One side from the store, or from the live project when it is the open version.
async function loadSide(app: any, cid?: any) {
  const rows = app.state.projRows || [];
  const row = rows.find((r: any) => r.cutoffs.some((c: any) => c.id === cid)), cut = row && row.cutoffs.find((c: any) => c.id === cid);
  const label = row ? row.code + ' ' + (cut ? cut.label : '') : String(cid);
  if (cid === activeCid(app) || cid === '$cur') return { label, code: row ? row.code : '', version: cut ? cut.label : '', project: app.project, startDate: app.state.startDate, live: true, cid: activeCid(app) };
  const v = await app.projApi.loadVersion(cid);
  return { label, code: row ? row.code : '', version: cut ? cut.label : '', project: v.project, startDate: v.startDate || app.state.startDate, live: false, cid };
}

export default function U08Window({ api, props }: WinWindowProps) {
  const app = api.app, tabs = getDocTabs(app.wsUser ? app.wsUser() : 'local');
  const [, bump] = useReducer((n: any) => n + 1, 0);
  const cur = activeCid(app);
  const [left, setLeft] = useState((props && props.left) || '$cur');
  const [right, setRight] = useState((props && props.right) || null);
  const [swapped, setSwapped] = useState(false);
  const [linkScroll, setLinkScroll] = useState(true);
  const [linkSel, setLinkSel] = useState(true);
  const [onlyMoved, setOnlyMoved] = useState(false);
  const [sel, setSel] = useState<any>(null); // { pane: 'l' | 'r', id }
  const [data, setData] = useState<any>(null);
  const [err, setErr] = useState('');
  const actProj = app.projActive ? app.projActive() : null;
  const projOpts = actProj && actProj.project && Array.isArray(actProj.project.cutoffs)
    ? actProj.project.cutoffs.map((c: any) => ({ pid: actProj.project.id, cid: c.id, code: actProj.project.code, name: actProj.project.name, label: c.label, date: c.cutoff_date || '', baseline: tabs.baselineOf(actProj.project.id) === c.id }))
    : [];
  const rawOpts = tabs.list();
  const seenCid = new Set(projOpts.map((o: any) => o.cid));
  const options = [...projOpts, ...rawOpts.filter((o: any) => !seenCid.has(o.cid))];
  const lc = left === '$cur' ? cur : left;
  const rc = right || (lc != null ? (tabs.baselineOf((tabs.get(lc) || {}).pid, lc) || (actProj ? compareTargetForProject(actProj.project, lc, tabs.baselineOf(actProj.project.id, lc)) : null) || (options.find((t: any) => t.cid !== lc) || {}).cid) : null) || null;
  useEffect(() => tabs.subscribe(bump), []);
  // opened again with other versions (a tab dropped on the workspace, the tab menu): follow the new props
  useEffect(() => {
    if (props && props.left != null) setLeft(props.left);
    if (props && props.right != null) setRight(props.right);
    setSwapped(false);
  }, [props && props.left, props && props.right]);
  const pinned = actProj ? tabs.baselineOf(actProj.project.id) : null;
  const key = [lc, rc, pinned, swapped, (app as any)!.state.editRev].join('|');
  useEffect(() => {
    let live = true;
    if (lc == null || rc == null) { setData(null); return undefined; }
    (async () => {
      try {
        const [L, R] = [await loadSide(app, lc), await loadSide(app, rc)];
        const leftPinned = (pinned != null && pinned === lc) || !!tabs.get(lc)?.baseline;
        const rightPinned = (pinned != null && pinned === rc) || !!tabs.get(rc)?.baseline;
        const leftIsBase = leftPinned !== rightPinned ? leftPinned : swapped;
        const [base, curS] = leftIsBase ? [L, R] : [R, L];
        const cmp = compare({ label: base.label, project: base.project, startDate: base.startDate }, { label: curS.label, project: curS.project, startDate: curS.startDate });
        if (live) { setData({ L, R, cmp, leftIsBase }); setErr(''); }
      } catch (e) { if (live) { setData(null); setErr(String((e && (e as any).message) || e)); } }
    })();
    return () => { live = false; };
  }, [key]);

  // bring-across: the open (live) side is the target, the other side the source; one api.commit = one undo step
  const tgt = data && (data.L.live ? data.L : data.R.live ? data.R : null), srcS = tgt && (tgt === data.L ? data.R : data.L);
  const diff = useMemo(() => (tgt ? sideDiff({ label: tgt.label, project: tgt.project, startDate: tgt.startDate }, { label: srcS.label, project: srcS.project, startDate: srcS.startDate }) : null), [data]);
  const miss = useMemo(() => (tgt ? missingResources(tgt.project, srcS.project) : []), [data]);
  const viewer = api.role() === 'viewer';
  const bring = (plan: any) => {
    if (!plan.ok) { api.toast(tr(plan.reason === 'viewer' ? 'ws.dt.bring_viewer' : 'ws.dt.bring_fail')); return; }
    api.commit(plan.edited, plan.label);
    api.toast(tr('ws.dt.brought', { l: plan.label }));
  };
  const o = () => ({ role: api.role(), sourceLabel: srcS.label });
  const swap = () => { setLeft(rc); setRight(lc); setSwapped(value => !value); };
  const pick = (setter: any) => (e: any) => {
    setter(e.target.value === '$cur' ? '$cur' : Number(e.target.value));
    setSwapped(false);
  };
  const optionsList = options.map((t: any) => <option key={t.cid} value={t.cid}>{tabLabel(t)}{t.baseline ? ' (' + tr('ws.dt.baseline') + ')' : ''}</option>);

  // unified rows: the current pane's order, then activities only the baseline has
  const model = useMemo(() => {
    if (!data) return null;
    const { cmp, leftIsBase } = data;
    const curPane = cmp.B, basePane = cmp.A;
    const ids = [...curPane.rows.map((r: any) => r.id), ...basePane.rows.filter((r: any) => !curPane.rows.some((x: any) => x.id === r.id)).map((r: any) => r.id)];
    const byCur = new Map(curPane.rows.map((r: any) => [r.id, r])), byBase = new Map(basePane.rows.map((r: any) => [r.id, r]));
    let list = ids.map((id: any) => ({ id, cur: byCur.get(id) || null, base: byBase.get(id) || null, mv: cmp.moved.get(id) || null, added: cmp.added.includes(id), removed: cmp.removed.includes(id) }));
    if (onlyMoved) list = list.filter((r: any) => r.mv || r.added || r.removed);
    return { list, curIsLeft: !leftIsBase, cmp };
  }, [data, onlyMoved]);

  const onSel = (pane: any, id?: any) => { setSel({ pane, id }); if (data && data.L.live && (pane === 'l' || linkSel)) api.select([id]); };
  const isSel = (pane: any, id?: any) => !!sel && sel.id === id && (linkSel || sel.pane === pane);

  const header = (S: any, other?: any, isBase?: any) => {
    const p = isBase ? data.cmp.A : data.cmp.B, o = isBase ? data.cmp.B : data.cmp.A;
    return (
      <div className="u08-head" data-testid={'u08-head-' + (S === data.L ? 'l' : 'r')}>
        <b>{S.code}</b> <span className="pill">{S.version}</span>{isBase ? <span className="pill" data-testid="u08-base-tag">{tr('ws.dt.baseline')}</span> : null}
        <div className="note">{tr('ws.dt.data_date')}: <b data-testid="u08-dd">{p.dataDate}</b> {isBase ? '' : tr('ws.dt.vs', { d: o.dataDate })}</div>
        <div className="note">{tr('ws.dt.finish')}: <b data-testid="u08-fin">{p.finish}</b></div>
      </div>
    );
  };
  const bars = (side: any) => model!.list.map((r: any) => {
    const A = data.cmp.axis, x = side === 'cur' ? r.cur : r.base;
    const box = x ? barBox(A, x.s, x.f, x.ms) : null;
    const ghost = side === 'cur' && r.mv && r.base ? barBox(A, r.base.s, r.base.f, r.base.ms) : null;
    return { r, x, box, ghost };
  });
  const pane = (side: any, paneKey?: any) => {
    const arr = bars(side);
    return (
      <div className="u08-pane" data-testid={'u08-pane-' + paneKey}>
        {arr.map(({ r, x, box, ghost }: any) => (
          <div key={r.id} className={'u08-row' + (isSel(paneKey, r.id) ? ' sel' : '') + (r.mv && side === 'cur' ? ' mv' : '')} data-testid={'u08-row-' + paneKey + '-' + r.id} data-moved={r.mv && side === 'cur' ? '1' : '0'} onClick={() => onSel(paneKey, r.id)} role="button" tabIndex={0} onKeyDown={keyActivate(() => onSel(paneKey, r.id))}>
            <span className="id">{r.id}</span>
            <span className="nm" title={x ? x.name : ''}>{x ? x.name : <i className="note">{r.removed ? tr('ws.dt.removed') : tr('ws.dt.not_here')}</i>}</span>
            <span className="trk">
              {ghost ? <i className="ghost" style={{ left: ghost.left + '%', width: Math.max(ghost.width, 0.4) + '%' }} /> : null}
              {box ? <i className={'bar' + (x && x.ms ? ' ms' : '') + (r.mv && side === 'cur' ? ' mv' : '')} style={{ left: box.left + '%', width: box.width + '%' }} /> : null}
              {r.mv && side === 'cur' ? <b className="dl" data-testid={'u08-delta-' + paneKey + '-' + r.id} style={{ left: Math.min(92, (box ? box.left + box.width : 0) + 0.6) + '%' }}>{r.mv.df > 0 ? '+' : ''}{r.mv.df}{tr('ws.dt.d')}</b> : null}
            </span>
          </div>
        ))}
      </div>
    );
  };

  return (
    <div className="w3 u08" data-testid="u08">
      <div className="w3-bar" style={{ padding: '10px 14px 0' }}>
        <select value={left === '$cur' ? '$cur' : left} onChange={pick(setLeft)} aria-label={tr('ws.dt.left')} data-testid="u08-left">
          <option value="$cur">{tr('ws.dt.open_now')}</option>{optionsList}
        </select>
        <button type="button" className="btn sm" data-testid="u08-swap" onClick={swap} title={tr('ws.dt.swap')} aria-label={tr('ws.dt.swap')}>&#8646;</button>
        <select value={rc == null ? '' : rc} onChange={pick(setRight)} aria-label={tr('ws.dt.right')} data-testid="u08-right">
          <option value="" disabled>{tr('ws.dt.choose')}</option>{optionsList}
        </select>
        <span className="sp" />
        {data ? <span className={'pill chipdiff' + (data.cmp.finish.wd > 0 ? ' late' : data.cmp.finish.wd < 0 ? ' early' : '')} data-testid="u08-diff">{tr('ws.dt.diffs', { n: data.cmp.diffCount, d: deltaText(data.cmp.finish.wd) })}</span> : null}
        <label className="row"><input type="checkbox" checked={linkScroll} onChange={(e: any) => setLinkScroll(e.target.checked)} data-testid="u08-link-scroll" /><span>{tr('ws.dt.link_scroll')}</span></label>
        <label className="row"><input type="checkbox" checked={linkSel} onChange={(e: any) => setLinkSel(e.target.checked)} data-testid="u08-link-sel" /><span>{tr('ws.dt.link_sel')}</span></label>
        <label className="row"><input type="checkbox" checked={onlyMoved} onChange={(e: any) => setOnlyMoved(e.target.checked)} data-testid="u08-only-moved" /><span>{tr('ws.dt.only_moved')}</span></label>
      </div>
      {err ? <div className="warn" role="alert" style={{ margin: 12 }} data-testid="u08-err">{err}</div> : null}
      {!data && !err ? (
        <div style={{ padding: 16 }}><div className="empty" data-testid="u08-empty"><b>{tr('ws.dt.empty_title')}</b><span>{tr('ws.dt.empty_body')}</span></div></div>
      ) : null}
      {data && model ? (
        <div className={'u08-split' + (linkScroll ? ' linked' : ' free')} data-testid="u08-split">
          <div className="u08-heads">
            {header(data.L, data.R, data.leftIsBase)}
            {header(data.R, data.L, !data.leftIsBase)}
          </div>
          <div className="u08-body" data-testid="u08-body">
            {linkScroll ? (
              <div className="u08-scroll" data-testid="u08-scroll">{pane(model.curIsLeft ? 'cur' : 'base', 'l')}{pane(model.curIsLeft ? 'base' : 'cur', 'r')}</div>
            ) : (
              <><div className="u08-scroll" data-testid="u08-scroll-l">{pane(model.curIsLeft ? 'cur' : 'base', 'l')}</div><div className="u08-scroll" data-testid="u08-scroll-r">{pane(model.curIsLeft ? 'base' : 'cur', 'r')}</div></>
            )}
          </div>
          <div className="u08-axis note"><span>{data.cmp.axis.from}</span><span>{tr('ws.dt.axis_note')}</span><span>{data.cmp.axis.to}</span></div>
          {diff && (diff.moved.length || diff.rows.some((r: any) => r.only === 'ref') || miss.length) ? (
            <div className="u08-diffs" data-testid="u08-diffs" style={{ maxHeight: 150, overflow: 'auto', fontSize: 12, marginTop: 6 }}>
              <div className="note">{tr('ws.dt.bring_head', { d: deltaText(diff.finishDeltaWd) })}{diff.causes.length ? ' · ' + tr('ws.dt.cause') + ': ' + diff.causes.map((c: any) => c.id + ' ' + c.from + '>' + c.to + tr('ws.dt.d')).join(', ') : ''}</div>
              {diff.rows.filter((r: any) => r.moved || r.only === 'ref').map((r: any) => (
                <div key={r.id} className="row" data-testid={'u08-drow-' + r.id}>
                  <span className="id">{r.id}</span><span className="nm">{r.name}</span>
                  {r.only === 'ref' ? <button type="button" className="btn sm" disabled={viewer} data-testid={'u08-bring-' + r.id} onClick={() => bring(bringActivities(tgt.project, srcS.project, [r.id], o()))}>{tr('ws.dt.bring')}</button>
                    : <span data-testid={'u08-shift-' + r.id}>{deltaText(r.dFinish)}{r.critical ? ' · ' + tr('ws.dt.critical') : ''}</span>}
                </div>
              ))}
              {miss.map((r: any) => (
                <div key={'r' + r.id} className="row"><span className="id">{r.id}</span><span className="nm">{r.name || ''}</span>
                  <button type="button" className="btn sm" disabled={viewer} data-testid={'u08-bring-res-' + r.id} onClick={() => bring(bringResource(tgt.project, srcS.project, r.id, o()))}>{tr('ws.dt.bring')}</button></div>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
