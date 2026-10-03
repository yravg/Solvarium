// F44 Levelling results: the post-run report (finish, duration, cost, peaks before / after, overloads, runtime, seed and solve parameters), the
// resource dependencies with Disable / Enable (AIRL: as flagged FS logic links; Spider: as Spider's own f_ResourLink links), resource-constrained
// floats, the Resource Critical Path with its unlimited-resource check, reasons for delay, assignment floats, determinism and the engine invariants.
import React from 'react';
import { levelResults, withResourceLinks, withoutResourceLinks, storedResourceLinks, storeSpiderResourceLinks, dropSpiderResourceLinks, spiderStoredLinks, replayJ12051 } from '../logic/levelResults.js';
import { peaksOf, costsOf } from '../logic/calcCommands.js';
import { createRunLog } from '../logic/calcReport.js';
import { calcCommand } from './F10Window.jsx';
import { useAppRev, showInGantt, Chip, Btn, Sec, Kpi, signed, money, runKey } from './c04kit.jsx';

let j227 = null; // the j12051_2 replay, once per page (the stored order through plain airl())
function useJ227(api) {
  const [v, setV] = React.useState(j227);
  React.useEffect(() => {
    if (j227) return;
    const app = api.app, order = app._fileBest && app._fileBest.order;
    const emb = typeof window !== 'undefined' && window.__AIRL_EMBED__;
    const text = emb && emb.sm ? Promise.resolve(emb.sm) : fetch('/uploads/j12051_2.sm').then(r => (r.ok ? r.text() : null));
    const ord = order ? Promise.resolve(order) : fetch('/best-order-227.json').then(r => (r.ok ? r.json() : null)).then(j => j && j.order);
    Promise.all([text, ord]).then(([t, o]) => { if (t && o) { j227 = replayJ12051(app.E, t, o); setV(j227); } }).catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return v;
}

export default function F44Window({ api }) {
  const t = api.t, app = api.app, rev = useAppRev(api);
  const r = React.useMemo(() => levelResults(app), [rev]); // eslint-disable-line react-hooks/exhaustive-deps
  const j = useJ227(api);
  const ext = api.ext('F44') || {}, disabled = Array.isArray(ext.disabled) ? ext.disabled : [];
  const spider = !!(app.project && app.project.spiderSource && app.calcProfile && app.calcProfile() === 'spider');
  const stored = spider ? spiderStoredLinks(app.project) : storedResourceLinks(app.project);
  const key = (l) => l.from + '>' + l.to;
  const isStored = (l) => stored.some(x => key(x) === key(l)), isOff = (l) => disabled.some(x => key(x) === key(l));
  const commit = (p, label) => api.commit(p, label);
  const storeAll = (links) => commit(spider ? storeSpiderResourceLinks(app.project, links) : withResourceLinks(app.project, links), t(spider ? 'ws.lev.store_spider' : 'ws.lev.add_logic'));
  const disable = (l) => { const res = commit(spider ? dropSpiderResourceLinks(app.project, [l]) : withoutResourceLinks(app.project, [l]), t('ws.lev.disable') + ' ' + l.from + ' -> ' + l.to); if (res.ok) api.setExt('F44', { ...ext, disabled: [...disabled.filter(x => key(x) !== key(l)), { from: l.from, to: l.to, resource: l.resource || '' }] }); };
  const enable = (l) => { const res = commit(spider ? storeSpiderResourceLinks(app.project, [l]) : withResourceLinks(app.project, [l]), t('ws.lev.enable') + ' ' + l.from + ' -> ' + l.to); if (res.ok) api.setExt('F44', { ...ext, disabled: disabled.filter(x => key(x) !== key(l)) }); };
  const csv = (rows) => app.downloadText && app.downloadText('resource-links.csv', 'pred,succ,resource,gap,status\n' + rows.map(l => [l.from, l.to, l.resource || '', l.gap ?? '', l.status].join(',')).join('\n') + '\n', 'text/csv');
  const tests = (app.state.tests || []);
  const testOk = (re) => { const x = tests.find(y => re.test(y.name)); return x ? x.pass : null; };
  const inv = [
    [t('ws.lev.inv_j30'), testOk(/Ordering search improves/)], [t('ws.lev.inv_replay'), testOk(/best order replays identically/)], [t('ws.lev.inv_unl'), testOk(/unlimited resources AIRL reproduces CPM/)],
    [t('ws.lev.inv_227', { mk: j ? j.mk : '…' }), j ? j.ok && j.mk === 227 : null],
  ];
  const InvChips = () => <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }} data-testid="f44-invariants">{inv.map(([l, v]) => <Chip key={l} kind={v == null ? 'na' : v ? 'good' : 'bad'}>{l}{v ? ' ok' : v === false ? ' x' : ''}</Chip>)}</div>;
  const unitTxt = (v) => (v == null ? '—' : v + (r && r.unit === 'h' ? ' h' : ' wd'));
  const runs = createRunLog(api.prefs('F10'), runKey(api)).list(), lastLevel = runs.slice().reverse().find(x => x.cmd === 'level');
  const tw = app.tw ? app.tw() : {};
  if (!r) {
    const off = disabled.filter(l => !isStored(l));
    return (
      <div className="c4" data-testid="f44">
        <div className="c4-head"><span className="c4-title">{t('ws.lev.title')}</span><span className="c4-grow" /><Btn kind="primary" onClick={() => calcCommand(api, 'level')} data-testid="f44-level">{t('ws.calc.level')} <span className="c4-key">Ctrl+F9</span></Btn></div>
        <div className="c4-body">
          <Sec testid="f44-none"><div className="c4-note">{t('ws.lev.none')}</div></Sec>
          {stored.length || off.length ? <Sec title={t('ws.lev.stored_only')} testid="f44-stored">
            {[...stored.map(l => ({ ...l, status: 'stored' })), ...off.map(l => ({ ...l, status: 'off' }))].map(l => (
              <div key={key(l)} className="c4-row" data-testid={'f44-stored-' + l.from + '-' + l.to}><b>{l.from}</b> -&gt; <b>{l.to}</b><Chip kind={l.status === 'off' ? 'na' : 'good'}>{t('ws.lev.st_' + l.status)}</Chip><span className="c4-grow" />
                {l.status === 'off' ? <Btn kind="link" onClick={() => enable(l)}>{t('ws.lev.enable')}</Btn> : <Btn kind="link" onClick={() => disable(l)}>{t('ws.lev.disable')}</Btn>}</div>
            ))}
          </Sec> : null}
          <Sec title={t('ws.lev.inv')}><InvChips /></Sec>
        </div>
      </div>
    );
  }
  const peaks = peaksOf(app, 'level');
  const cost = costsOf(app, 'level'), cpmCost = costsOf(app, 'cpm');
  const fmtMs = (ms) => (ms == null ? '—' : app.spiderFmt ? app.spiderFmt().dateLong(ms) : new Date(ms).toISOString().slice(0, 16));
  const finTxt = r.mode === 'spider-rsc' ? fmtMs(r.finish.ms) : app.fmtDate ? app.fmtDate(r.finish.day) : r.finish.day;
  const cpmTxt = r.mode === 'spider-rsc' ? fmtMs(r.cpm.ms) : app.fmtDate ? app.fmtDate(r.cpm.day) : r.cpm.day;
  const dWd = r.finish.wd != null && r.cpm.wd != null ? Math.round((r.finish.wd - r.cpm.wd) * 10) / 10 : null;
  const linkRows = [
    ...r.links.map(l => ({ ...l, status: isOff(l) ? 'off' : isStored(l) ? 'stored' : 'gen' })),
    ...stored.filter(s => !r.links.some(l => key(l) === key(s))).map(s => ({ ...s, status: 'stored' })),
    ...disabled.filter(d => !r.links.some(l => key(l) === key(d)) && !isStored(d)).map(d => ({ ...d, status: 'off' })),
  ];
  const fresh = r.links.filter(l => !isStored(l) && !isOff(l));
  const rcpSet = new Set(r.rcp);
  return (
    <div className="c4" data-testid="f44">
      <div className="c4-head">
        <span className="c4-title">{t('ws.lev.title')}</span>
        <Chip kind="good" testid="f44-mode">{r.mode === 'spider-rsc' ? 'Spider RSC' : 'AIRL'}</Chip>
        <span className="c4-sub" data-testid="f44-delta">{t('ws.lev.delta', { cpm: unitTxt(r.mode === 'spider-rsc' ? r.cpm.wd : r.cpm.wd), lev: unitTxt(r.finish.wd), d: signed(dWd, 1) + ' wd' })}</span>
        <span className="c4-grow" />
        <Btn onClick={() => showInGantt(api, r.rcp)} data-testid="f44-show-rcp">{t('ws.calc.show')}: {t('ws.lev.rcp')}</Btn>
        <Btn onClick={() => api.open('F18')}>F18</Btn>
        <Btn kind="primary" onClick={() => calcCommand(api, 'level')} data-testid="f44-level">{t('ws.lev.again')}</Btn>
      </div>
      <div className="c4-body">
        <Sec title={t('ws.lev.report')} testid="f44-report">
          <div className="c4-kpis">
            <Kpi label={t('ws.lev.k_finish')} value={finTxt} sub={'CPM ' + cpmTxt} testid="f44-k-finish" />
            <Kpi label={t('ws.lev.k_dur')} value={unitTxt(r.finish.wd).replace(' h', ' wd')} sub={r.mode === 'spider-rsc' ? r.finish.h + ' h · CPM ' + r.cpm.h + ' h' : 'CPM ' + r.cpm.wd + ' wd'} testid="f44-k-dur" />
            <Kpi label={t('ws.lev.k_cost')} value={money(cost.currency, cost.total)} sub={t('ws.lev.k_cpmcost') + ' ' + money(cpmCost.currency, cpmCost.total)} />
            <Kpi label={t('ws.lev.k_over')} value={peaks.reduce((s, p) => s + p.over, 0)} sub={'CPM ' + peaks.reduce((s, p) => s + p.overCpm, 0)} testid="f44-k-over" />
            <Kpi label={t('ws.lev.k_runtime')} value={lastLevel && lastLevel.ms != null ? lastLevel.ms + ' ms' : '—'} sub={lastLevel ? (lastLevel.method || '') : ''} />
          </div>
          <div className="c4-stamp" style={{ marginTop: 8 }} data-testid="f44-params">{t('ws.lev.params')}: {r.mode === 'spider-rsc'
            ? `{ field: "${r.options.field}", direction: "${r.options.direction}", variant: "${r.options.variant}" }`
            : `{ seed: ${tw.seed ?? 12}, saIterations: ${tw.saIterations ?? 'auto'}, saSamples: ${tw.saSamples ?? 'auto'}, effort: "${tw.searchEffort || 'standard'}", rule: "${app.orderRule || tw.rule || 'LST'}" }`}</div>
          <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
            <Chip kind={r.determinism.identical ? 'good' : 'bad'} testid="f44-det">{t(r.determinism.identical ? 'ws.lev.det_ok' : 'ws.lev.det_bad')}</Chip>
            <Chip kind={r.unlimited.equal ? 'good' : 'bad'} testid="f44-unl">{t(r.unlimited.equal ? 'ws.lev.unl_ok' : 'ws.lev.unl_bad')}</Chip>
          </div>
          <div className="c4-note" style={{ marginTop: 4 }}>{t('ws.lev.det_note')}</div>
        </Sec>
        <div className="c4-grid">
          <Sec title={t('ws.lev.peaks')} testid="f44-peaks">
            <table className="c4-tbl"><thead><tr><th>{t('ws.calc.col_res')}</th><th className="n">{t('ws.calc.col_cap')}</th><th className="n">{t('ws.calc.col_peak_cpm')}</th><th className="n">CPM {t('ws.calc.col_over')}</th><th className="n">{t('ws.calc.col_peak')}</th><th className="n">{t('ws.calc.col_over')}</th></tr></thead>
              <tbody>{peaks.map(p => <tr key={p.res}><td><b>{p.res}</b></td><td className="n">{p.cap === Infinity ? '∞' : p.cap}</td><td className={'n ' + (p.peakCpm > p.cap ? 'c4-bad' : '')}>{p.peakCpm}</td><td className="n">{p.overCpm}</td><td className="n">{p.peak}</td><td className={'n ' + (p.over ? 'c4-bad' : 'c4-good')}>{p.over}</td></tr>)}</tbody></table>
          </Sec>
          <Sec title={t('ws.lev.delays') + ' · ' + r.delays.length} testid="f44-delays">
            {r.delays.length ? r.delays.map(dl => (
              <div key={dl.id} className="c4-row" data-testid={'f44-delay-' + dl.id}><b>{dl.id}</b><span className="c4-mono c4-bad">+{dl.delay} {r.unit}</span><span>{t('ws.lev.delay_row', { res: dl.resource || '—', by: dl.blocker || '—' })}</span><span className="c4-grow" /><Btn kind="link" onClick={() => showInGantt(api, [dl.id, dl.blocker].filter(Boolean))}>{t('ws.calc.show')}</Btn></div>
            )) : <div className="c4-note">—</div>}
          </Sec>
        </div>
        <Sec title={<>{t('ws.lev.links')} <Chip>{linkRows.length}</Chip></>} testid="f44-links" right={<>
          {fresh.length ? <Btn onClick={() => storeAll(fresh)} data-testid="f44-store" title={t(spider ? 'ws.lev.store_spider_sub' : 'ws.lev.add_logic_sub')}>{t(spider ? 'ws.lev.store_spider' : 'ws.lev.add_logic')}</Btn> : null}
          <Btn kind="link" onClick={() => csv(linkRows)}>{t('ws.lev.csv')}</Btn></>}>
          <table className="c4-tbl"><thead><tr><th>#</th><th>{t('ws.lev.l_pred')}</th><th>{t('ws.lev.l_succ')}</th><th>{t('ws.lev.l_res')}</th><th className="n">{t('ws.lev.l_gap')}</th><th>{t('ws.lev.l_status')}</th><th /></tr></thead>
            <tbody>{linkRows.map((l, i) => (
              <tr key={key(l) + l.status} data-testid={'f44-link-' + l.from + '-' + l.to}><td className="n">{i + 1}</td><td><b>{l.from}</b></td><td><b>{l.to}</b></td><td>{l.resource || ''}</td><td className="n">{l.gap ?? ''}</td>
                <td><Chip kind={l.status === 'off' ? 'na' : l.status === 'stored' ? 'good' : null}>{t('ws.lev.st_' + l.status)}</Chip></td>
                <td>{l.status === 'stored' ? <Btn kind="link" onClick={() => disable(l)} data-testid={'f44-disable-' + l.from + '-' + l.to}>{t('ws.lev.disable')}</Btn> : l.status === 'off' ? <Btn kind="link" onClick={() => enable(l)} data-testid={'f44-enable-' + l.from + '-' + l.to}>{t('ws.lev.enable')}</Btn> : null}</td></tr>
            ))}</tbody></table>
          <div className="c4-note" style={{ marginTop: 6 }}>{t(spider ? 'ws.lev.store_spider_sub' : 'ws.lev.add_logic_sub')}</div>
        </Sec>
        <Sec title={t('ws.lev.rcp')} testid="f44-rcp">
          <div className="c4-mono" style={{ lineHeight: 1.8 }}>{r.rcp.join(' -> ')}</div>
          <div className="c4-note">{t('ws.lev.rcp_sub', { n: r.rcp.length })}</div>
        </Sec>
        <div className="c4-grid">
          <Sec title={t('ws.lev.rcfloat')} testid="f44-rc">
            <table className="c4-tbl"><thead><tr><th>ID</th><th>{t('ws.lev.c_start')}</th><th className="n">{t('ws.lev.c_tf')}</th><th className="n">{t('ws.lev.c_rc')}</th></tr></thead>
              <tbody>{r.rows.map(x => <tr key={x.id} data-testid={'f44-rc-' + x.id} style={rcpSet.has(x.id) ? { background: '#FCF1EC' } : null}><td><b>{x.id}</b> <span className="c4-muted">{x.name}</span></td>
                <td className="c4-mono">{r.mode === 'spider-rsc' ? fmtMs(x.S) : app.fmtDate ? app.fmtDate(x.S) : x.S}</td><td className="n">{x.cpmTf ?? '—'}</td><td className={'n ' + (x.rcCritical ? 'c4-bad' : '')}><b>{x.rcTf ?? '—'}</b></td></tr>)}</tbody></table>
          </Sec>
          <Sec title={t('ws.lev.assign')} testid="f44-assign">
            <table className="c4-tbl"><thead><tr><th>ID</th><th>{t('ws.calc.col_res')}</th><th className="n">{t('ws.lev.c_rc')}</th><th className="n">{t('ws.lev.assign')}</th></tr></thead>
              <tbody>{r.assign.map(x => <tr key={x.id + x.res}><td><b>{x.id}</b></td><td>{x.res} x{x.units}</td><td className="n">{x.rcTf ?? '—'}</td><td className="n">{x.float ?? '—'}</td></tr>)}</tbody></table>
            <div className="c4-note" style={{ marginTop: 6 }}>{t('ws.lev.assign_note')} ({r.unit})</div>
          </Sec>
        </div>
        <Sec title={t('ws.lev.inv')}><InvChips /></Sec>
      </div>
    </div>
  );
}
