// F155 Weather windows and downtime (XLG-234, board 15): a weather window (From / To, engine days) and one of two downtime models on the vessel
// bars of the plan: a fixed share of each vessel's days inside the window (logic/xlgVessel.js shareDowntime), or sea-state limits per operation
// against a daily Hs / wind series the planner pastes, or the synthetic demo series (analysis/xlg/weather.js weatherDowntime). Preview: days
// lost and delay per vessel, the moved finish, per platform. Apply and compare lodges the scenario with the lost days on the durations
// (logic/chatWire.js addScenario) and opens Compare. The synthetic sample campaign without a linked workbook (preview only).
import React from 'react';
import { weatherDowntime } from '../../analysis/xlg/weather.js';
import { platformOf } from '../../analysis/xlg/sequence.js';
import { vesselSource, weatherInput, withWeather, shareDowntime, parseSeries, demoSeries, LIMITS } from '../logic/xlgVessel.js';
import { useAppRev, Sec, Kpi, Btn, Radio, signed } from './c04kit.jsx';
import { addStrings } from '../../i18n/index.js';
import strings from '../../i18n/ws/xlgvessel.json' with { type: 'json' };
addStrings(strings);

const num = (v) => (v === '' ? NaN : +v);

export default function F155Window({ api }) {
  useAppRev(api);
  const t = api.t, app = api.app, pf = api.prefs('F155'), project = api.project(), cpm = api.cpm();
  const src = React.useMemo(() => vesselSource(project, cpm), [project, cpm]);
  const input = React.useMemo(() => weatherInput(src.project, src.plan), [src]);
  const span = input.acts.reduce((m, a) => Math.max(m, a.end), 1);
  const [win, setWinS] = React.useState(() => pf.get('window', null) || { from: Math.floor(span / 3), to: Math.floor((2 * span) / 3) });
  const [model, setModel] = React.useState('share');
  const [shares, setShares] = React.useState({});
  const [text, setText] = React.useState('');
  const [msg, setMsg] = React.useState(null);
  const setWin = (k, v) => setWinS(w => { const n = { ...w, [k]: v }; pf.set('window', n); return n; });
  const vessels = (src.project.resources || []).filter(r => input.acts.some(a => a.vessel === r.id));
  const share = (id) => (shares[id] ?? 20);
  const parsed = React.useMemo(() => (text.trim() ? parseSeries(text, app.day0ISO ? app.day0ISO() : null) : null), [text, app]);
  const series = React.useMemo(() => (parsed && parsed.series.length ? parsed.series : demoSeries(0, span + 30, win)), [parsed, span, win]);
  const okWin = Number.isInteger(win.from) && Number.isInteger(win.to) && win.to > win.from;
  const res = React.useMemo(() => {
    if (!okWin) return null;
    try {
      if (model === 'share') return shareDowntime({ acts: input.acts, from: win.from, to: win.to, shares: Object.fromEntries(vessels.map(v => [v.id, share(v.id)])) });
      return weatherDowntime({ acts: input.acts, limits: LIMITS, series: series.filter(s => s.day >= win.from && s.day < win.to) });
    } catch (e) { return { error: e.message || String(e) }; }
  }, [input, model, win, shares, series, okWin]); // eslint-disable-line react-hooks/exhaustive-deps
  const dt = (d) => (src.sample || !app.fmtDate ? t('ws.xlgvessel.day_n', { n: d }) : app.fmtDate(d));
  const name = new Map((src.project.resources || []).map(r => [r.id, r.name || r.id]));
  const label = new Map(src.project.activities.map(a => [a.id, a.name]));
  const perPlat = res && !res.error ? src.coords.map(p => { const mine = res.acts.filter(a => platformOf(label.get(a.id) || '', src.coords) === p.code); return mine.length ? { code: p.code, d: Math.max(...mine.map(a => a.end2)) - Math.max(...mine.map(a => a.end)) } : null; }).filter(Boolean) : [];
  const over = (op) => { const l = LIMITS.find(x => x.op === op); return series.filter(s => s.day >= win.from && s.day < win.to && ((l.hs != null && s.hs > l.hs) || (l.wind != null && s.wind != null && s.wind > l.wind))).length; };
  const apply = () => {
    const sc = withWeather(src.project, res), nm = t(model === 'share' ? 'ws.xlgvessel.wx_name_share' : 'ws.xlgvessel.wx_name_sea', { from: dt(win.from), to: dt(win.to) });
    import('../logic/chatWire.js').then(m => { m.addScenario(app, { name: nm, project: sc, note: nm }); setMsg(t('ws.xlgvessel.wx_applied', { name: nm })); api.open('F153', { cmd: 'compare' }); })
      .catch(e => setMsg(e.message || String(e)));
  };
  // the scale runs to the moved finish too, so a bar pushed past the plan's end stays inside the lane chart instead of being cut off
  const last = Math.max(span, win.to, ...(res && !res.error ? res.acts.map(a => a.end2) : []));
  const W = 560, xs = (d) => 90 + (d / last) * (W - 100);
  return (
    <div className="c4" data-testid="f155" data-help="F155">
      <div className="c4-head"><span className="c4-title">{t('ws.xlgvessel.wx_title')}</span></div>
      <div className="c4-body">
        {src.sample ? <div className="c4-note" role="status" data-testid="f155-sample">{t('ws.xlgvessel.sample')}</div> : null}
        {!input.acts.length ? <div className="c4-note" role="status" data-testid="f155-empty">{t('ws.xlgvessel.wx_none')}</div> : (<>
          <Sec title={t('ws.xlgvessel.window')} testid="f155-window">
            <div className="c4-row" style={{ flexWrap: 'wrap' }}>
              <label className="c4-field">{t('ws.xlgvessel.from')}<input type="number" step="1" value={Number.isFinite(win.from) ? win.from : ''} onChange={e => setWin('from', num(e.target.value))} data-testid="f155-from" style={{ width: 70 }} /></label>
              <label className="c4-field">{t('ws.xlgvessel.to')}<input type="number" step="1" value={Number.isFinite(win.to) ? win.to : ''} onChange={e => setWin('to', num(e.target.value))} data-testid="f155-to" style={{ width: 70 }} /></label>
              <span className="c4-note">{okWin ? dt(win.from) + ' - ' + dt(win.to - 1) + ' · ' + t('ws.xlgvessel.n_days', { n: win.to - win.from }) : ''}</span>
            </div>
            {!okWin ? <div className="c4-note c4-bad" role="alert" data-testid="f155-badwin">{t('ws.xlgvessel.err_window')}</div> : null}
            <Radio value={model} onChange={setModel} testid="f155-model" options={[{ v: 'share', label: t('ws.xlgvessel.m_share') }, { v: 'sea', label: t('ws.xlgvessel.m_sea') }]} />
          </Sec>
          {model === 'share' ? <Sec title={t('ws.xlgvessel.per_vessel')} testid="f155-shares">
            {vessels.map(v => { const r = res && res.vessels ? res.vessels.find(x => x.id === v.id) : null; return (
              <div key={v.id} className="c4-row" style={{ flexWrap: 'wrap' }}>
                <label className="c4-field" style={{ flex: '1 1 220px' }}><b style={{ minWidth: 70 }}>{name.get(v.id)}</b>
                  <input type="range" min="0" max="100" step="5" value={share(v.id)} onChange={e => setShares(s => ({ ...s, [v.id]: +e.target.value }))} data-testid={'f155-share-' + v.id} aria-label={t('ws.xlgvessel.share_aria', { v: name.get(v.id) })} />
                  <span className="c4-mono">{share(v.id)} %</span></label>
                <span className="c4-note">{r ? t('ws.xlgvessel.in_win', { n: r.inWin, lost: r.lost }) : ''}</span>
              </div>); })}
            <div className="c4-note">{t('ws.xlgvessel.share_rule')}</div>
          </Sec> : <Sec title={t('ws.xlgvessel.limits')} testid="f155-limits">
            <table className="c4-tbl"><thead><tr><th>{t('ws.xlgvessel.op')}</th><th>{t('ws.xlgvessel.hs')}</th><th>{t('ws.xlgvessel.wind')}</th><th>{t('ws.xlgvessel.days_over')}</th></tr></thead>
              <tbody>{LIMITS.map(l => <tr key={l.op}><td>{t('ws.xlgvessel.op_' + l.op)}</td><td>{l.hs}</td><td>{l.wind}</td><td>{over(l.op)}</td></tr>)}</tbody></table>
            <label className="c4-field" style={{ display: 'grid', gap: 4 }}>{t('ws.xlgvessel.series')}
              <textarea rows="4" value={text} onChange={e => setText(e.target.value)} placeholder={t('ws.xlgvessel.series_ph')} data-testid="f155-series" style={{ width: '100%', fontFamily: 'monospace' }} /></label>
            <div className="c4-note" role="status" data-testid="f155-series-note">{parsed && parsed.series.length ? t('ws.xlgvessel.series_read', { n: parsed.series.length, bad: parsed.bad.length }) : t('ws.xlgvessel.series_demo')}</div>
          </Sec>}
          {res && res.error ? <div className="c4-note c4-bad" role="alert" data-testid="f155-error">{res.error}</div> : null}
          {res && !res.error ? <Sec title={t('ws.xlgvessel.preview')} testid="f155-preview">
            <div className="c4-kpis">
              <Kpi label={t('ws.xlgvessel.k_lost')} value={res.lost} testid="f155-lost" />
              <Kpi label={t('ws.xlgvessel.k_finish')} value={dt(res.finish2)} sub={signed(res.delta) + ' d'} testid="f155-finish" />
            </div>
            <table className="c4-tbl"><thead><tr><th>{t('ws.xlgvessel.vessel')}</th><th>{t('ws.xlgvessel.lost')}</th><th>{t('ws.xlgvessel.delay')}</th></tr></thead>
              <tbody>{res.vessels.map(v => <tr key={v.id} data-testid="f155-vrow"><td>{name.get(v.id)}</td><td>{v.lost}</td><td>{signed(v.delay)}</td></tr>)}</tbody></table>
            {perPlat.length ? <div className="c4-note" data-testid="f155-platforms">{perPlat.map(p => p.code + ' ' + signed(p.d)).join(' · ')}</div> : null}
            <svg viewBox={`0 0 ${W} ${vessels.length * 18 + 8}`} width="100%" role="img" aria-label={t('ws.xlgvessel.lanes_aria')} style={{ maxWidth: W }}>
              {okWin ? <rect x={xs(win.from)} y="0" width={Math.max(1, xs(win.to) - xs(win.from))} height={vessels.length * 18 + 8} fill="#7A8CA0" fillOpacity="0.15" /> : null}
              {vessels.map((v, i) => <g key={v.id}><text x="0" y={i * 18 + 15} fontSize="10">{name.get(v.id)}</text>
                {res.acts.filter(a => a.vessel === v.id).map(a => <rect key={a.id} x={xs(a.start2)} y={i * 18 + 5} width={Math.max(1, xs(a.end2) - xs(a.start2))} height="10" fill={a.lost ? '#B4532A' : '#2F6FB0'} fillOpacity={a.end <= win.from || a.start >= win.to ? 0.4 : 1}><title>{(label.get(a.id) || a.id) + ': ' + t('ws.xlgvessel.lost') + ' ' + a.lost}</title></rect>)}</g>)}
            </svg>
          </Sec> : null}
          {msg ? <div className="c4-note" role="status" data-testid="f155-msg">{msg}</div> : null}
          <div className="c4-row" style={{ flexWrap: 'wrap' }}>
            <Btn onClick={() => { setShares({}); setText(''); }} data-testid="f155-reset">{t('ws.xlgvessel.reset')}</Btn>
            <Btn onClick={() => api.open('F154', { cmd: 'book' })} data-testid="f155-book">{t('ws.xlgvessel.book_title')}</Btn>
            <span className="c4-grow" />
            <Btn kind="primary" disabled={src.sample || !res || !!res.error} onClick={apply} data-testid="f155-apply">{t('ws.xlgvessel.apply_compare')}</Btn>
          </div>
        </>)}
      </div>
    </div>
  );
}
