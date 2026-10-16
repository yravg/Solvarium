// P6 "Group and Sort" dialog (Gantt Group button): Display Options, the Group By grid (WBS level 1..9: indent, to level, font and colour),
// Group By Options and the Sort sub-dialog. Reads and writes the same `st.gantt` keys as the Rows tab (analysis/gantt/groupSort.js).
import React from 'react';
import { createPortal } from 'react-dom';
import { tr } from '../i18n/index.js';
import { normalizeSettings } from '../analysis/gantt/settings.js';
import { P6_BANDS } from '../analysis/gantt/groupSort.js';

const SIZES = [12, 11, 9, 8, 8, 8, 8, 8, 8];
const SORT_KEYS = [[null, 'gs.grp.unsorted'], ['id', 'gs.f.id'], ['name', 'gs.f.name'], ['dur', 'gs.f.dur'], ['sd', 'gs.f.sd'], ['fd', 'gs.f.fd'], ['tf', 'gs.f.tf']];
const KEYS = ['groupTotals', 'summariesOnly', 'groupIndent', 'groupToLevel', 'groupHideEmpty', 'groupAlpha', 'groupShow', 'bandColors', 'sortKey', 'sortDir', 'sortInBands'];
const fromSettings = (s) => ({ ...Object.fromEntries(KEYS.map(k => [k, s[k]])), showCode: s.groupShow !== 'name', showName: s.groupShow !== 'code' });
const DEFAULTS = fromSettings(normalizeSettings({}));

export default function GroupSortDialog({ app }) {
  const [d, setD] = React.useState(() => fromSettings(normalizeSettings(app.state.gantt || {})));
  const [sortOpen, setSortOpen] = React.useState(false);
  const set = (k, v) => setD(x => ({ ...x, [k]: v }));
  const close = () => app.setState({ gtGroupDlg: false });
  const apply = () => {
    const show = d.showCode && d.showName ? 'both' : d.showCode ? 'code' : 'name';
    for (const k of KEYS) app.gtSet(k, k === 'groupShow' ? show : d[k]);
  };
  const ok = () => { apply(); close(); };
  React.useEffect(() => { const h = (e) => { if (e.key === 'Escape') (sortOpen ? setSortOpen(false) : close()); }; document.addEventListener('keydown', h); return () => document.removeEventListener('keydown', h); }, [sortOpen]); // eslint-disable-line react-hooks/exhaustive-deps
  const chk = (label, k, extra = {}) => (
    <label className="gsd-chk"><input type="checkbox" checked={!!(extra.v === undefined ? d[k] : extra.v)} disabled={extra.disabled} title={extra.disabled ? tr('gsd.na') : undefined}
      onChange={e => set(k, e.target.checked)} data-testid={'gsd-' + k} />{label}</label>
  );
  const btn = (label, onClick, tid, disabled) => <button type="button" className="gsd-btn" onClick={onClick} disabled={disabled} data-testid={tid}>{label}</button>;
  return createPortal(
    <div className="gsd-back" data-testid="gantt-group-dialog" onMouseDown={e => { if (e.target === e.currentTarget) close(); }}>
      <style>{CSS}</style>
      <div className="gsd" role="dialog" aria-modal="true" aria-label={tr('gsd.title')}>
        <div className="gsd-bar"><span className="gsd-logo">P6</span>{tr('gsd.title')}<button type="button" className="gsd-x" aria-label={tr('gsd.cancel')} onClick={close}>×</button></div>
        <div className="gsd-body">
          <div className="gsd-main">
            <fieldset className="gsd-box"><legend>{tr('gsd.display')}</legend>
              {chk(tr('gsd.totals'), 'groupTotals')}
              <div className="gsd-sub">{chk(tr('gsd.grand'), 'grand', { v: false, disabled: true })}{chk(tr('gsd.summ'), 'summariesOnly')}</div>
              {chk(tr('gsd.shrink'), 'shrink', { v: false, disabled: true })}
            </fieldset>
            <fieldset className="gsd-box"><legend>{tr('gsd.groupby')}</legend>
              <div className="gsd-grid" role="table">
                <div className="gsd-h">{tr('gsd.c_group')}</div><div className="gsd-h">{tr('gsd.c_indent')}</div><div className="gsd-h">{tr('gsd.c_level')}</div><div className="gsd-h">{tr('gsd.c_interval')}</div><div className="gsd-h">{tr('gsd.c_break')}</div><div className="gsd-h">{tr('gsd.c_font')}</div>
                {P6_BANDS.map(([bg, ink], i) => (
                  <React.Fragment key={i}>
                    <div className={'gsd-c' + (i ? ' dim' : ' sel')}>{tr('gsd.wbs_level', { n: i + 1 })}</div>
                    <div className="gsd-c ctr">{i ? null : <input type="checkbox" checked={!!d.groupIndent} onChange={e => set('groupIndent', e.target.checked)} aria-label={tr('gsd.c_indent')} data-testid="gsd-indent" />}</div>
                    <div className="gsd-c">{i ? null : <select value={d.groupToLevel || ''} onChange={e => set('groupToLevel', e.target.value ? +e.target.value : null)} aria-label={tr('gsd.c_level')} data-testid="gsd-level">
                      <option value="">{tr('gsd.all')}</option>{Array.from({ length: 12 }, (_, n) => <option key={n} value={n + 1}>{n + 1}</option>)}</select>}</div>
                    <div className="gsd-c" />
                    <div className="gsd-c ctr">{i ? null : <input type="checkbox" disabled title={tr('gsd.na')} aria-label={tr('gsd.c_break')} />}</div>
                    <div className="gsd-c gsd-sw" style={{ background: bg, color: ink, fontSize: SIZES[i] + 4, opacity: d.bandColors ? 1 : 0.45 }}>{SIZES[i] + ' Arial'}</div>
                  </React.Fragment>
                ))}
              </div>
              {chk(tr('gsd.p6colors'), 'bandColors')}
            </fieldset>
            <fieldset className="gsd-box"><legend>{tr('gsd.options')}</legend>
              {chk(tr('gsd.hide_empty'), 'groupHideEmpty')}
              {chk(tr('gsd.alpha'), 'groupAlpha')}
              <div className="gsd-show">{tr('gsd.show')}</div>
              {chk(tr('gsd.title_f'), 'title', { v: false, disabled: true })}
              {chk(tr('gsd.code'), 'showCode')}
              {chk(tr('gsd.name'), 'showName')}
            </fieldset>
          </div>
          <div className="gsd-side">
            {btn(tr('gsd.ok'), ok, 'gsd-ok')}{btn(tr('gsd.cancel'), close, 'gsd-cancel')}{btn(tr('gsd.apply'), apply, 'gsd-apply')}
            {btn(tr('gsd.delete'), () => {}, 'gsd-delete', true)}{btn(tr('gsd.sort'), () => setSortOpen(true), 'gsd-sort')}
            {btn(tr('gsd.default'), () => setD(DEFAULTS), 'gsd-default')}{btn(tr('gsd.help'), () => app.wsOpen && app.wsOpen('F07'), 'gsd-help')}
          </div>
        </div>
        {sortOpen ? (
          <div className="gsd-sortback"><div className="gsd gsd-sortdlg" role="dialog" aria-modal="true" aria-label={tr('gsd.sort_title')} data-testid="gsd-sort-dialog">
            <div className="gsd-bar">{tr('gsd.sort_title')}</div>
            <div className="gsd-sortbody">
              <label>{tr('gsd.sort_by')}<select value={d.sortKey || ''} onChange={e => set('sortKey', e.target.value || null)} data-testid="gsd-sortkey">{SORT_KEYS.map(([v, l]) => <option key={l} value={v || ''}>{tr(l)}</option>)}</select></label>
              <label>{tr('gsd.sort_dir')}<select value={d.sortDir} onChange={e => set('sortDir', e.target.value)} data-testid="gsd-sortdir"><option value="asc">{tr('gs.grp.asc')}</option><option value="desc">{tr('gs.grp.desc')}</option></select></label>
              {chk(tr('gsd.sort_bands'), 'sortInBands')}
              <div className="gsd-row">{btn(tr('gsd.ok'), () => setSortOpen(false), 'gsd-sort-ok')}</div>
            </div>
          </div></div>
        ) : null}
      </div>
    </div>, document.body);
}

const CSS = `
.gsd-back{position:fixed;inset:0;z-index:9000;background:rgba(0,0,0,.25);display:flex;align-items:center;justify-content:center}
.gsd{position:relative;width:min(760px,96vw);max-height:94vh;overflow:auto;background:#F0F0F0;border:1px solid #777;box-shadow:0 8px 30px rgba(0,0,0,.4);font:12px/1.3 'Segoe UI',Arial,sans-serif;color:#000}
.gsd-bar{display:flex;align-items:center;gap:8px;padding:6px 8px;background:#fff;font-size:15px}
.gsd-logo{background:#D2232A;color:#fff;font-weight:700;font-size:11px;padding:2px 3px;border-radius:2px}
.gsd-x{margin-left:auto;border:0;background:none;font-size:22px;cursor:pointer;line-height:1}
.gsd-body{display:flex;gap:10px;padding:8px}.gsd-main{flex:1;min-width:0}
.gsd-side{display:flex;flex-direction:column;gap:6px;width:130px}
.gsd-btn{padding:6px 8px;background:#E1E1E1;border:1px solid #ADADAD;cursor:pointer;font:inherit}.gsd-btn:hover:not(:disabled){background:#E5F1FB;border-color:#0078D7}.gsd-btn:disabled{color:#888;cursor:default}
.gsd-box{border:0;border-top:2px solid #999;margin:0 0 8px;padding:4px 10px 8px;background:#F0F0F0}.gsd-box legend{font-weight:700;font-size:14px;padding:0 2px}
.gsd-chk{display:flex;align-items:center;gap:6px;margin:5px 0;font-size:13px}.gsd-sub{margin-left:26px}
.gsd-show{margin:6px 0 0}
.gsd-grid{display:grid;grid-template-columns:1.6fr .6fr .8fr 1fr 1fr 1.4fr;border:1px solid #888;background:#fff;max-height:240px;overflow:auto}
.gsd-h{background:#F0F0F0;border-right:1px solid #aaa;border-bottom:1px solid #666;padding:3px 6px;font-weight:600;position:sticky;top:0}
.gsd-c{border-right:1px solid #ccc;border-bottom:1px solid #ccc;padding:2px 6px;min-height:24px;display:flex;align-items:center}.gsd-c.ctr{justify-content:center}.gsd-c.dim{color:#999}
.gsd-c.sel{outline:2px solid #F59E0B;outline-offset:-2px;background:#0078D7;color:#fff}.gsd-c select{width:100%;font:inherit}
.gsd-sw{font-weight:700;font-family:Arial,sans-serif;padding:0 6px}
.gsd-sortback{position:absolute;inset:0;background:rgba(0,0,0,.15);display:flex;align-items:center;justify-content:center}
.gsd-sortdlg{width:320px;max-height:none}.gsd-sortbody{display:flex;flex-direction:column;gap:8px;padding:10px}.gsd-sortbody label{display:flex;justify-content:space-between;gap:8px;align-items:center}
.gsd-row{display:flex;justify-content:flex-end}
@media (max-width:640px){.gsd-body{flex-direction:column}.gsd-side{width:auto;flex-direction:row;flex-wrap:wrap}}
`;
