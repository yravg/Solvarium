// @ts-nocheck
// P6 "Group and Sort" dialog (Gantt Group button): Display Options, the Group By grid (WBS level 1..9: indent, to level, font and colour),
// Group By Options and the Sort sub-dialog. Reads and writes the same `st.gantt` keys as the Rows tab (analysis/gantt/groupSort.js).
import { Select } from '../design/ui/index.jsx';
import React from 'react';
import { createPortal } from 'react-dom';
import { tr, addStrings } from '../i18n/index.js';
import w3b from '../i18n/ws/p6Wave3b.json' with { type: 'json' };

addStrings(w3b);
import { normalizeSettings } from '../analysis/gantt/settings.js';
import { P6_BANDS } from '../analysis/gantt/groupSort.ts';

const SIZES = [12, 11, 9, 8, 8, 8, 8, 8, 8];
const SORT_KEYS = [[null, 'gs.grp.unsorted'], ['id', 'gs.f.id'], ['name', 'gs.f.name'], ['dur', 'gs.f.dur'], ['sd', 'gs.f.sd'], ['fd', 'gs.f.fd'], ['tf', 'gs.f.tf']];
const KEYS = ['groupTotals', 'summariesOnly', 'groupIndent', 'groupNoIndent', 'groupToLevel', 'groupHideEmpty', 'groupAlpha', 'groupShow', 'bandColors', 'sortKey', 'sortDir', 'groupInterval', 'groupPageBreak'];
const fromSettings = (s) => ({ ...Object.fromEntries(KEYS.map(k => [k, s[k]])), showCode: s.groupShow !== 'name', showName: s.groupShow !== 'code' });
const INDENT_LEVELS = P6_BANDS.map((_, i) => i + 1);
const DEFAULTS = fromSettings(normalizeSettings({}));

export default function GroupSortDialog({ app }: Record<string, any>) {
  const [d, setD] = React.useState(() => fromSettings(normalizeSettings(app.state.gantt || {})));
  const [sortOpen, setSortOpen] = React.useState(false);
  const set = (k, v) => setD(x => ({ ...x, [k]: v }));
  const indentOn = (l) => !!d.groupIndent && !d.groupNoIndent.includes(l);
  const setIndent = (l, on) => setD(x => { const off = new Set(x.groupIndent ? x.groupNoIndent : INDENT_LEVELS); on ? off.delete(l) : off.add(l); return { ...x, groupIndent: true, groupNoIndent: [...off].sort((a, b) => a - b) }; });
  const close = () => app.setState({ gtGroupDlg: false });
  const apply = () => {
    const show = d.showCode && d.showName ? 'both' : d.showCode ? 'code' : 'name';
    for (const k of KEYS) app.gtSet(k, k === 'groupShow' ? show : d[k]);
    app.gtSet('groupIndent', INDENT_LEVELS.some(l => indentOn(l)));
    app.gtSet('groupNoIndent', INDENT_LEVELS.filter(l => !indentOn(l)));
  };
  const ok = () => { apply(); close(); };
  React.useEffect(() => { const h = (e) => { if (e.key === 'Escape') (sortOpen ? setSortOpen(false) : close()); }; document.addEventListener('keydown', h); return () => document.removeEventListener('keydown', h); }, [sortOpen]); // eslint-disable-line react-hooks/exhaustive-deps
  const chk = (label, k, extra = {}) => (
    <label className="gsd-chk"><input type="checkbox" checked={!!(extra.v === undefined ? d[k] : extra.v)} disabled={extra.disabled} title={extra.disabled ? tr('ws.gsd.na') : undefined}
      onChange={e => set(k, e.target.checked)} data-testid={'gsd-' + k} />{label}</label>
  );
  const btn = (label, onClick, tid, disabled) => <button type="button" className="gsd-btn" onClick={onClick} disabled={disabled} data-testid={tid}>{label}</button>;
  return createPortal(
    <div className="gsd-back" data-testid="gantt-group-dialog" onMouseDown={e => { if (e.target === e.currentTarget) close(); }}>
      <style>{CSS}</style>
      <div className="gsd" role="dialog" aria-modal="true" aria-label={tr('ws.gsd.title')}>
        <div className="gsd-bar"><span className="gsd-logo">P6</span>{tr('ws.gsd.title')}<button type="button" className="gsd-x" aria-label={tr('ws.gsd.cancel')} onClick={close}>×</button></div>
        <div className="gsd-body">
          <div className="gsd-main">
            <fieldset className="gsd-box"><legend>{tr('ws.gsd.display')}</legend>
              {chk(tr('ws.gsd.totals'), 'groupTotals')}
              <div className="gsd-sub">{chk(tr('ws.gsd.grand'), 'grand', { v: false, disabled: true })}{chk(tr('ws.gsd.summ'), 'summariesOnly')}</div>
              {chk(tr('ws.gsd.shrink'), 'shrink', { v: false, disabled: true })}
            </fieldset>
            <fieldset className="gsd-box"><legend>{tr('ws.gsd.groupby')}</legend>
              <div className="gsd-grid" role="table">
                <div className="gsd-h">{tr('ws.gsd.c_group')}</div><div className="gsd-h">{tr('ws.gsd.c_indent')}</div><div className="gsd-h">{tr('ws.gsd.c_level')}</div><div className="gsd-h">{tr('ws.gsd.c_interval')}</div><div className="gsd-h">{tr('ws.gsd.c_break')}</div><div className="gsd-h">{tr('ws.gsd.c_font')}</div>
                {P6_BANDS.map(([bg, ink], i) => (
                  <React.Fragment key={i}>
                    <div className="gsd-c">{tr('ws.gsd.wbs_level', { n: i + 1 })}</div>
                    <div className="gsd-c ctr"><input type="checkbox" checked={indentOn(i + 1)} onChange={e => setIndent(i + 1, e.target.checked)} aria-label={tr('ws.gsd.c_indent') + ' ' + (i + 1)} data-testid={'gsd-indent-' + (i + 1)} /></div>
                    <div className="gsd-c">{i ? null : <Select value={d.groupToLevel || ''} onChange={e => set('groupToLevel', e.target.value ? +e.target.value : null)} aria-label={tr('ws.gsd.c_level')} data-testid="gsd-level">
                      <option value="">{tr('ws.gsd.all')}</option>{Array.from({ length: 12 }, (_, n) => <option key={n} value={n + 1}>{n + 1}</option>)}</Select>}</div>
                    <div className="gsd-c">{i ? null : <Select value={d.groupInterval || 'none'} onChange={e => set('groupInterval', e.target.value)} aria-label={tr('ws.gsd.c_interval')} data-testid="gsd-interval" data-feature="PXO48">
                      <option value="none">{tr('ws.w3b.int_none')}</option><option value="week">{tr('ws.w3b.int_week')}</option><option value="month">{tr('ws.w3b.int_month')}</option></Select>}</div>
                    <div className="gsd-c ctr">{i ? null : <input type="checkbox" checked={!!d.groupPageBreak} onChange={e => set('groupPageBreak', e.target.checked)} aria-label={tr('ws.gsd.c_break')} data-testid="gsd-pagebreak" data-feature="PXO48" />}</div>
                    <div className="gsd-c gsd-sw" style={{ background: bg, color: ink, fontSize: SIZES[i] + 4, opacity: d.bandColors ? 1 : 0.45 }}>{SIZES[i] + ' Arial'}</div>
                  </React.Fragment>
                ))}
              </div>
              {chk(tr('ws.gsd.p6colors'), 'bandColors')}
            </fieldset>
            <fieldset className="gsd-box"><legend>{tr('ws.gsd.options')}</legend>
              {chk(tr('ws.gsd.hide_empty'), 'groupHideEmpty')}
              {chk(tr('ws.gsd.alpha'), 'groupAlpha')}
              <div className="gsd-show">{tr('ws.gsd.show')}</div>
              {chk(tr('ws.gsd.title_f'), 'title', { v: false, disabled: true })}
              {chk(tr('ws.gsd.code'), 'showCode')}
              {chk(tr('ws.gsd.name'), 'showName')}
            </fieldset>
          </div>
          <div className="gsd-side">
            {btn(tr('ws.gsd.ok'), ok, 'gsd-ok')}{btn(tr('ws.gsd.cancel'), close, 'gsd-cancel')}{btn(tr('ws.gsd.apply'), apply, 'gsd-apply')}
            {btn(tr('ws.gsd.delete'), () => {}, 'gsd-delete', true)}{btn(tr('ws.gsd.sort'), () => setSortOpen(true), 'gsd-sort')}
            {btn(tr('ws.gsd.default'), () => setD(DEFAULTS), 'gsd-default')}{btn(tr('ws.gsd.help'), () => app.wsOpen && app.wsOpen('F07'), 'gsd-help')}
          </div>
        </div>
        {sortOpen ? (
          <div className="gsd-sortback"><div className="gsd gsd-sortdlg" role="dialog" aria-modal="true" aria-label={tr('ws.gsd.sort_title')} data-testid="gsd-sort-dialog">
            <div className="gsd-bar">{tr('ws.gsd.sort_title')}</div>
            <div className="gsd-sortbody">
              <label>{tr('ws.gsd.sort_by')}<Select value={d.sortKey || ''} onChange={e => set('sortKey', e.target.value || null)} data-testid="gsd-sortkey">{SORT_KEYS.map(([v, l]) => <option key={l} value={v || ''}>{tr(l)}</option>)}</Select></label>
              <label>{tr('ws.gsd.sort_dir')}<Select value={d.sortDir} onChange={e => set('sortDir', e.target.value)} data-testid="gsd-sortdir"><option value="asc">{tr('gs.grp.asc')}</option><option value="desc">{tr('gs.grp.desc')}</option></Select></label>
              <div className="gsd-row">{btn(tr('ws.gsd.ok'), () => setSortOpen(false), 'gsd-sort-ok')}</div>
            </div>
          </div></div>
        ) : null}
      </div>
    </div>, document.body);
}

const CSS = `
.gsd-back{position:fixed;inset:0;z-index:9000;background:rgba(14,36,31,.45);display:flex;align-items:center;justify-content:center}
.gsd{position:relative;width:min(780px,96vw);max-height:94vh;overflow:auto;background:var(--panel);border:1px solid var(--line-2);border-radius:10px;box-shadow:var(--shadow-pop);font:13px/1.35 var(--font-sans);color:var(--text)}
.gsd-bar{display:flex;align-items:center;gap:8px;padding:10px 14px;background:var(--ink);color:var(--on-ink-2);font-size:15px;font-weight:600;border-radius:10px 10px 0 0}
.gsd-logo{background:var(--accent);color:var(--on-accent);font-weight:700;font-size:11px;padding:2px 5px;border-radius:4px}
.gsd-x{margin-left:auto;border:0;background:none;color:inherit;font-size:22px;cursor:pointer;line-height:1}
.gsd-body{display:flex;gap:14px;padding:12px 14px}.gsd-main{flex:1;min-width:0}
.gsd-side{display:flex;flex-direction:column;gap:8px;width:128px}
.gsd-btn{padding:7px 10px;background:var(--card);border:1px solid var(--line-2);border-radius:6px;cursor:pointer;font:inherit;color:var(--text)}.gsd-btn:hover:not(:disabled){border-color:var(--accent);background:var(--accent-soft)}.gsd-btn:disabled{color:var(--dim);opacity:.6;cursor:default}
.gsd-btn[data-testid=gsd-ok]{background:var(--accent);border-color:var(--accent);color:var(--on-accent);font-weight:600}.gsd-btn[data-testid=gsd-ok]:hover{background:var(--accent-2)}
.gsd-box{border:1px solid var(--line);border-radius:8px;margin:0 0 10px;padding:6px 12px 10px;background:var(--card)}.gsd-box legend{font-weight:700;font-size:12px;letter-spacing:.04em;text-transform:uppercase;color:var(--accent-2);padding:0 4px}
.gsd-chk{display:flex;align-items:center;gap:7px;margin:5px 0}.gsd-chk input,.gsd-c input{accent-color:var(--accent)}.gsd-sub{margin-left:26px}
.gsd-show{margin:6px 0 0;color:var(--muted)}
.gsd-grid{display:grid;grid-template-columns:1.6fr .6fr .8fr 1fr 1fr 1.4fr;border:1px solid var(--line-2);border-radius:6px;background:var(--panel);max-height:250px;overflow:auto}
.gsd-h{background:var(--card-2);border-bottom:1px solid var(--line-2);padding:4px 8px;font-weight:600;font-size:12px;position:sticky;top:0;z-index:1}
.gsd-c{border-bottom:1px solid var(--line);padding:2px 8px;min-height:26px;display:flex;align-items:center}.gsd-c.ctr{justify-content:center}
.gsd-c select{width:100%;font:inherit;color:var(--text);background:var(--panel);border:1px solid var(--line-2);border-radius:4px}
.gsd-sw{font-weight:700;font-family:Arial,sans-serif;padding:0 8px}
.gsd-sortback{position:absolute;inset:0;background:rgba(14,36,31,.3);display:flex;align-items:center;justify-content:center;border-radius:10px}
.gsd-sortdlg{width:330px;max-height:none}.gsd-sortbody{display:flex;flex-direction:column;gap:10px;padding:12px 14px}.gsd-sortbody label{display:flex;justify-content:space-between;gap:8px;align-items:center}
.gsd-sortbody select{font:inherit;color:var(--text);background:var(--panel);border:1px solid var(--line-2);border-radius:4px;padding:3px}
.gsd-row{display:flex;justify-content:flex-end}
@media (max-width:640px){.gsd-body{flex-direction:column}.gsd-side{width:auto;flex-direction:row;flex-wrap:wrap}}
`;
