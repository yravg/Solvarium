// F04 Activity types: the Type DPH of every activity (Duration, Productivity, Hammock, Milestone; Switch and Trigger on F61), volume and unit,
// the productivity formula (duration read-only, computed from volume and the assignments), workload back-calculation with the 100 % warning,
// the hammock panel (span from its links, resource-hours and cost over the span, abort without a finish condition), milestone cost,
// scalable / key volume with a multiplier preview. Every edit is one api.commit (one undo step); the Spider source follows.
import React, { useMemo, useState } from 'react';
import { tr } from '../../i18n/index.js';
import * as AT from '../logic/activityTypes.ts';
import { solve, fmtWhen } from '../logic/c02common.ts';
import * as LK from '../logic/links.ts';
import { Root, Strip, Panel, Seg, Btn, Note, Tag, Field, Table, Check, inp, lbl, mono } from './c02ui.tsx';
import css from './f04.css?inline';
import { injectCss } from './injectCss.ts';
import type { WinApi, WinWindowProps } from './winApi.ts';

injectCss('f04', css);

const TYPE_TAG = { Duration: null, Productivity: 'ok', Hammock: 'warn', Milestone: 'ink', Switch: 'bad', Trigger: 'bad' };
const num = (v: any) => { const x = Number(String(v).replace(',', '.')); return Number.isFinite(x) ? x : NaN; };
const f2 = (x: any) => (x == null || !Number.isFinite(x) ? '—' : (+x.toFixed(3)).toLocaleString('en-GB'));

export default function F04Window({ api, props }: WinWindowProps) {
  const T = (k: any, v?: any) => api.t('ws.atype.' + k, v);
  const app = api.app, E = api.engine(), project = api.project();
  const startUTC = app.startUTC ? app.startUTC() : Date.UTC(2024, 6, 15);
  const spiderOn = !!(app.spiderOn && app.spiderOn());
  const display = (((app.state || {}).an || {}).parity || {}).display || 'h:mm';
  const [sel, setSel] = useState((props && props.id) || null);
  const [filter, setFilter] = useState('all');
  const [msg, setMsg] = useState<any>(null);
  const [k, setK] = useState('1.5');
  const result = useMemo(() => { try { return project ? solve(project, ({ E: (E as any), spider: spiderOn, startUTC } as any)) : null; } catch { return null; } }, [project, spiderOn, startUTC]);
  if (!project) return <Root testid="f04"><div style={{ padding: 16 }}>{T('no_project')}</div></Root>;
  const acts = project.activities;
  const a = acts.find((x: any) => x.id === sel) || acts.find((x: any) => AT.dphOf(x) === 'Productivity') || acts[0];
  const type = a ? AT.dphOf(a) : null;
  const rateOf = (r: any) => (((project.resources || []).find((x: any) => x.id === r) || {}) as any).rate || 0;
  const commit = (r: any, label?: any) => {
    if (r.error) { setMsg({ kind: 'bad', text: r.error }); return false; }
    const c = api.commit(r.project, label);
    if (!c || !c.ok) { setMsg({ kind: 'bad', text: (c && c.error) || T('commit_failed') }); return false; }
    setMsg({ kind: 'ok', text: T('applied', { label }) }); return true;
  };
  const hpd = a ? AT.hpdFor(project, a.cal) : 8;
  const hoursOf = (x: any) => (x.durH > 0 ? x.durH : x.dur * AT.hpdFor(project, x.cal));
  const rows = acts.filter((x: any) => filter === 'all' || AT.dphOf(x) === filter).map((x: any) => {
    const v = AT.volumeOf(x), t = AT.dphOf(x), r = result && result.rows.get(x.id);
    const p = AT.productivityOf(x);
    return { id: x.id, name: x.name, type: t, vol: x.vol ? v.rem : null, unit: v.unit, dur: x.dur, hours: hoursOf(x), req: Object.entries(x.req || {}).filter(([, q]: any) => q > 0).map(([rr, q]: any) => rr + ' ' + q).join(' · '), prod: p.total > 0 ? p.total : null, s: r && r.s, f: r && r.f };
  });
  const kind = result ? result.kind : 'day';
  const cols = [
    { k: 'id', label: 'ID', w: '46px', mono: true, render: (r: any) => <b>{r.id}</b> },
    { k: 'name', label: T('activity'), w: 'minmax(80px,1.3fr)' },
    { k: 'type', label: T('type'), w: '86px', render: (r: any) => <Tag kind={(TYPE_TAG as any)[r.type]}>{r.type}</Tag> },
    { k: 'vol', label: T('vol_rem'), w: '68px', align: 'right', mono: true, render: (r: any) => (r.vol == null ? '—' : f2(r.vol) + (r.unit ? ' ' + r.unit : '')) },
    { k: 'dur', label: T('dur'), w: '38px', align: 'right', mono: true, render: (r: any) => r.dur + 'd' },
    { k: 'hours', label: T('hours'), w: '54px', align: 'right', mono: true, render: (r: any) => f2(r.hours) },
    { k: 'req', label: T('assignments'), w: 'minmax(60px,.8fr)', mono: true },
    { k: 'prod', label: T('prod_h'), w: '52px', align: 'right', mono: true, render: (r: any) => (r.prod == null ? '—' : f2(r.prod)) },
    { k: 's', label: T('start'), w: kind === 'spider' ? '104px' : '74px', mono: true, render: (r: any) => fmtWhen(r.s, kind, display) },
    { k: 'f', label: T('finish'), w: kind === 'spider' ? '104px' : '74px', mono: true, render: (r: any) => fmtWhen(r.f, kind, display) },
  ];
  const v = a ? AT.volumeOf(a) : null;
  // SP-01-07: the volume-driven lags that start from this activity (the lag follows its volume); the table of all links is F15
  const volLags = a ? LK.linkList(project).filter((l: any) => l.pred === a.id && l.lagType === 'Volume') : [];
  const prodD = a && type === 'Productivity' ? AT.productivityDuration(project, a) : null;
  const wl = a && type === 'Duration' ? AT.workloadOf(project, a) : null;
  const span = a && type === 'Hammock' && result ? result.rows.get(a.id) : null;
  const spanHours = span ? (kind === 'spider' ? spiderSpanHours(result, a.id) : (span.F - span.S) > 0 ? E.wdBetween(project.calendars[a.cal || project.defaultCal], span.S, span.F) * hpd : 0) : 0;
  const hamProblem = a && type === 'Hammock' ? AT.hammockProblem(project, a) : null;
  const satMain = a ? AT.satelliteMain(project, a) : null;
  const sc = a ? AT.scalePreview(project, a, num(k) || 1, { rateOf: (rateOf as any) }) : null;

  const detail = a ? (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <Panel testid="f04-type" title={T('activity') + ' · ' + a.id} sub={a.name}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={lbl}>{T('type_dph')}</span>
          <Seg testid="f04-dph" value={type} onChange={(t: any) => commit(AT.setType(project, a.id, t), T('label_type', { id: a.id, type: t }))}
            options={['Duration', 'Productivity', 'Hammock', 'Milestone'].map((t: any) => ({ k: t, label: T('t_' + t.toLowerCase()) }))} />
          <Btn testid="f04-open-f61" onClick={() => api.open('F61', { id: a.id })} title={T('f61_t')}>{T('switch_trigger')} →</Btn>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 80px', gap: 8, marginTop: 8 }}>
          <Field label={T('vol_plan')}><input style={{ ...inp, textAlign: 'right' }} data-testid="f04-vol" key={'v' + a.id + v!.plan} defaultValue={a.vol ? v!.plan : ''} placeholder="—"
            onBlur={(e: any) => { const x = num(e.target.value); if (e.target.value !== '' && x !== v!.plan) commit(AT.setVolume(project, a.id, ({ plan: x } as any)), T('label_vol', { id: a.id })); }} onKeyDown={(e: any) => e.key === 'Enter' && e.target.blur()} /></Field>
          <Field label={T('vol_done')}><input style={{ ...inp, textAlign: 'right' }} data-testid="f04-done" key={'d' + a.id + v!.done} defaultValue={a.vol ? v!.done : ''} placeholder="0"
            onBlur={(e: any) => { const x = num(e.target.value || 0); if (x !== v!.done) commit(AT.setVolume(project, a.id, ({ done: x } as any)), T('label_vol', { id: a.id })); }} onKeyDown={(e: any) => e.key === 'Enter' && e.target.blur()} /></Field>
          <Field label={T('vol_rem')}><input style={{ ...inp, textAlign: 'right', background: 'var(--card-2)' }} readOnly value={a.vol ? f2(v!.rem) : '—'} data-testid="f04-rem" /></Field>
          <Field label={T('unit')}><input style={inp} data-testid="f04-unit" key={'u' + a.id + v!.unit} defaultValue={v!.unit}
            onBlur={(e: any) => { if (e.target.value !== v!.unit) commit(AT.setVolume(project, a.id, ({ unit: e.target.value } as any)), T('label_vol', { id: a.id })); }} onKeyDown={(e: any) => e.key === 'Enter' && e.target.blur()} /></Field>
        </div>
        <div style={{ display: 'flex', gap: 14, marginTop: 8 }}>
          <Check testid="f04-scalable" checked={!!a.scalable} onChange={(c: any) => commit(AT.setFlags(project, a.id, { scalable: c }), T('label_flags', { id: a.id }))}>{T('scalable')}</Check>
          <Check testid="f04-keyvol" checked={!!a.keyVol} onChange={(c: any) => commit(AT.setFlags(project, a.id, { keyVol: c }), T('label_flags', { id: a.id }))}>{T('key_volume')}</Check>
        </div>
      </Panel>
      {type === 'Productivity' ? (
        <Panel testid="f04-prod" title={T('prod_panel')} sub={T('prod_formula')}>
          <Table cols={[
            { k: 'res', label: T('resource'), w: '70px', mono: true },
            { k: 'prod', label: T('prod_unit', { unit: (v!.unit || T('units')) + '/h' }), w: '1fr', render: (t: any) => <input style={{ ...inp, height: 22, width: '100%', textAlign: 'right' }} data-testid={'f04-prod-' + t.res} key={a.id + t.res + t.prod} defaultValue={t.prod || ''} onBlur={(e: any) => { const x = num(e.target.value || 0); if (x !== t.prod) commit(AT.setProductivity(project, a.id, t.res, x), T('label_prod', { id: a.id, res: t.res })); }} onKeyDown={(e: any) => e.key === 'Enter' && e.target.blur()} /> },
            { k: 'number', label: T('number'), w: '70px', render: (t: any) => <input style={{ ...inp, height: 22, width: '100%', textAlign: 'right' }} data-testid={'f04-num-' + t.res} key={a.id + t.res + 'n' + t.number} defaultValue={t.number} onBlur={(e: any) => { const x = num(e.target.value); if (x !== t.number) commit(AT.setQuantity(project, a.id, t.res, x), T('label_qty', { id: a.id, res: t.res })); }} onKeyDown={(e: any) => e.key === 'Enter' && e.target.blur()} /> },
            { k: 'load', label: T('load'), w: '50px', align: 'right', mono: true, render: (t: any) => t.load + ' %' },
            { k: 'rate', label: T('rate'), w: '70px', align: 'right', mono: true, render: (t: any) => <b>{f2(t.rate)}</b> },
          ]} rows={AT.productivityOf(a).terms.map((t: any) => ({ ...t, id: t.res }))} empty={T('no_assignments')} />
          {prodD && prodD.error ? <Note kind="bad" testid="f04-prod-error" style={{ marginTop: 8 }}>{prodD.error}</Note> : prodD ? (
            <div data-testid="f04-formula" style={{ ...mono, fontSize: 12, marginTop: 8, lineHeight: 1.6 }}>
              {f2(prodD.rem)} {v!.unit} ÷ {f2(prodD.total)} {v!.unit}/h = <b>{f2(prodD.hours)} h</b> → ÷ {f2(prodD.hpd)} h/d = {f2(prodD.dayExact)} d<br />
              {T('grid_rounds')} <b style={{ color: 'var(--accent-ink)' }}>{prodD.days} {T('wd')}</b> ({T('hours_kept', { h: f2(prodD.hours) })})
            </div>
          ) : null}
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 6 }}>
            <span style={lbl}>{T('duration')}</span><input readOnly style={{ ...inp, width: 150, background: 'var(--card-2)', textAlign: 'right' }} data-testid="f04-dur-ro" value={a.dur + ' ' + T('wd') + ' · ' + f2(a.durH) + ' h'} />
            <span style={{ fontSize: 11, color: 'var(--muted)' }}>{T('ro_note')}</span>
          </div>
        </Panel>
      ) : null}
      {type === 'Duration' ? (
        <Panel testid="f04-workload" title={T('workload_panel')} sub={T('workload_sub')}>
          {wl ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ ...mono, fontSize: 12 }}>{T('wl_needed', { vol: f2(v!.rem), unit: v!.unit, h: f2(wl.hours), set: f2(wl.setRate), each: f2(wl.each), n: wl.numbers })}</div>
              <Table cols={[
                { k: 'res', label: T('resource'), w: '70px', mono: true },
                { k: 'prod', label: T('prod_hist', { unit: (v!.unit || T('units')) + '/h' }), w: '1fr', render: (t: any) => <input style={{ ...inp, height: 22, width: '100%', textAlign: 'right' }} data-testid={'f04-wprod-' + t.res} key={a.id + t.res + t.prod} defaultValue={t.prod || ''} placeholder="—" onBlur={(e: any) => { const x = num(e.target.value || 0); if (x !== t.prod) commit(AT.setProductivity(project, a.id, t.res, x), T('label_prod', { id: a.id, res: t.res })); }} onKeyDown={(e: any) => e.key === 'Enter' && e.target.blur()} /> },
                { k: 'number', label: T('number'), w: '60px', align: 'right', mono: true },
              ]} rows={AT.productivityOf(a).terms.map((t: any) => ({ ...t, id: t.res }))} empty={T('no_assignments')} />
              {wl.workload != null ? (
                <div data-testid="f04-wl">
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}><span>{T('workload')}</span><b style={{ color: wl.over ? 'var(--bad-ink)' : 'var(--ok-ink)' }}>{f2(wl.workload)} %</b></div>
                  <div style={{ height: 8, background: 'var(--track)', borderRadius: 4, overflow: 'hidden', marginTop: 3 }}><div style={{ width: Math.min(100, wl.workload) + '%', height: '100%', background: wl.over ? 'var(--accent)' : 'var(--ok-ink)' }} /></div>
                  {wl.over ? <Note kind="warn" testid="f04-wl-warn" style={{ marginTop: 6 }}>{T('wl_over', { w: f2(wl.workload) })}</Note> : null}
                </div>
              ) : <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>{T('wl_enter')}</span>}
            </div>
          ) : <span style={{ fontSize: 12, color: 'var(--muted)' }}>{T('wl_needs_volume')}</span>}
        </Panel>
      ) : null}
      {type === 'Hammock' ? (
        <Panel testid="f04-hammock" title={T('hammock_panel')} sub={T('hammock_sub')}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <Field label={T('start_from')}><div style={{ ...mono, fontSize: 12 }}>{(a.preds || []).filter((p: any) => p.type === 'SS' || p.type === 'FS' || !p.type).map((p: any) => p.id + ' · ' + (p.type || 'FS') + (p.lag ? (p.lag > 0 ? '+' : '') + p.lag : '')).join(', ') || '—'}</div></Field>
            <Field label={T('finish_from')}><div style={{ ...mono, fontSize: 12 }}>{(a.preds || []).filter((p: any) => p.type === 'FF' || p.type === 'SF').map((p: any) => p.id + ' · ' + p.type + (p.lag ? (p.lag > 0 ? '+' : '') + p.lag : '')).join(', ') || '—'}</div></Field>
          </div>
          {hamProblem ? <Note kind="bad" testid="f04-ham-abort" style={{ marginTop: 8 }}>{hamProblem}</Note> : null}
          <div style={{ marginTop: 8 }}><Check testid="f04-satellite" checked={!!a.satellite} onChange={(c: any) => commit(AT.setFlags(project, a.id, { satellite: c }), T('label_flags', { id: a.id }))}>{T('satellite')}</Check></div>
          {a.satellite ? (satMain ? <div data-testid="f04-sat-main" style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 4 }}>{T('satellite_main', { id: satMain.id })}</div> : <Note kind="warn" testid="f04-sat-nomain" style={{ marginTop: 6 }}>{T('satellite_nomain')}</Note>) : null}
          {span ? (
            <div data-testid="f04-span" style={{ ...mono, fontSize: 12, marginTop: 8 }}>{T('span', { hs: fmtWhen(span.s, kind, display), hf: fmtWhen(span.f, kind, display), h: f2(spanHours), d: f2(spanHours / hpd) })}</div>
          ) : null}
          <Table cols={[{ k: 'res', label: T('resource'), w: '70px', mono: true }, { k: 'number', label: T('number'), w: '50px', align: 'right', mono: true }, { k: 'load', label: T('load'), w: '50px', align: 'right', mono: true, render: (r: any) => r.load + ' %' },
            { k: 'hours', label: T('res_hours'), w: '1fr', align: 'right', mono: true, render: (r: any) => f2(r.hours) + ' h' }, { k: 'cost', label: T('cost'), w: '90px', align: 'right', mono: true, render: (r: any) => f2(r.cost) }]}
            rows={AT.hammockLoad(project, a, spanHours, { rateOf: (rateOf as any) }).map((r: any) => ({ ...r, id: r.res }))} empty={T('ham_no_res')} />
          <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>{T('ham_note')}</div>
        </Panel>
      ) : null}
      {type === 'Milestone' ? (
        <Panel testid="f04-milestone" title={T('milestone_panel')}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'end' }}>
            <Field label={T('fixed_cost')}><input style={{ ...inp, width: 130, textAlign: 'right' }} data-testid="f04-fixed" key={'fc' + a.id + (a.fixedCost || 0)} defaultValue={a.fixedCost || ''} placeholder="0"
              onBlur={(e: any) => { const x = num(e.target.value || 0); if (x !== (a.fixedCost || 0)) commit(AT.setFlags(project, a.id, { fixedCost: x }), T('label_cost', { id: a.id })); }} onKeyDown={(e: any) => e.key === 'Enter' && e.target.blur()} /></Field>
            <span style={{ fontSize: 12 }}>{T('ms_assign', { list: Object.entries(a.req || {}).filter(([, q]: any) => q > 0).map(([r, q]: any) => r + ' × ' + q).join(', ') || '—' })}</span>
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 6 }}>{T('ms_note')}</div>
        </Panel>
      ) : null}
      <Panel testid="f04-scale" title={T('scale_panel')} sub={a.scalable ? T('scalable') : T('not_scalable')}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <span style={lbl}>k</span><input className="f04-k" style={{ ...inp, width: 60, textAlign: 'right' }} aria-label={tr('ws.au.scale_k')} data-testid="f04-k" value={k} onChange={(e: any) => setK(e.target.value)} />
          <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>{T('scale_note')}</span>
        </div>
        {sc ? (
          <div data-testid="f04-scale-table" style={{ ...mono, fontSize: 12, display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '2px 10px', marginTop: 6 }}>
            <span /><span style={lbl}>k = 1</span><span style={lbl}>k = {sc.k}</span>
            <span>{T('volume')}</span><span>{f2(sc.volume[0])} {v!.unit}</span><span>{f2(sc.volume[1])} {v!.unit}</span>
            <span>{T('duration')}</span><span>{f2(sc.hours[0])} h · {sc.days[0]} {T('wd')}</span><span>{f2(sc.hours[1])} h · {sc.days[1]} {T('wd')}</span>
            <span>{T('cost')}</span><span>{f2(sc.cost[0])}</span><span>{f2(sc.cost[1])}</span>
          </div>
        ) : null}
      </Panel>
      {volLags.length ? (
        <Panel testid="f04-vol-lags" title={T('vol_lags')} sub={T('vol_lags_sub')} right={<Btn testid="f04-open-f15" onClick={() => api.open('F15', { filter: 'volume' })}>{T('open_links')}</Btn>}>
          {volLags.map((l: any) => <div key={l.key} style={{ ...mono, fontSize: 12 }}>{l.pred + ' \u2192 ' + l.succ + ' ' + l.type + ' \u00B7 ' + (l.lagVal > 0 ? '+' : '') + f2(l.lagVal) + ' ' + (/%/.test(l.lagUnit) ? '%' : l.lagUnit) + ' = ' + f2(l.hours) + ' h'}</div>)}
        </Panel>
      ) : null}
    </div>
  ) : null;

  return (
    <Root testid="f04">
      <Strip title={T('title')} sub={<>{project.spiderSource ? <Tag kind="ink">{T('src_spider')}</Tag> : <Tag>{T('src_grid')}</Tag>} <span style={{ fontSize: 11.5 }}>{kind === 'spider' ? T('dates_spider') : T('dates_grid')}</span></>}>
        <Seg testid="f04-filter" value={filter} onChange={setFilter} options={[{ k: 'all', label: T('all') }, ...AT.TYPES.map((t: any) => ({ k: t, label: t + ' ' + acts.filter((x: any) => AT.dphOf(x) === t).length }))]} />
      </Strip>
      <div className="f04-main" style={{ flex: 1, minHeight: 0, display: 'grid', gap: 10, padding: 10, overflow: 'auto' }}>
        <Panel testid="f04-table" title={T('activities')} sub={T('table_sub')} bodyStyle={{ padding: 0 }}>
          <Table cols={cols} rows={rows} selected={a ? [a.id] : []} onSelect={setSel} rowTestid={(r: any) => 'f04-row-' + r.id} />
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', padding: '8px 10px', borderTop: '1px solid var(--line)' }}>
            <span style={lbl}>{T('colour_rule')}</span>{AT.TYPES.map((t: any) => <Tag key={t} kind={(TYPE_TAG as any)[t]}>{t}</Tag>)}
          </div>
        </Panel>
        <div style={{ minWidth: 0 }}>{detail}</div>
      </div>
      {msg ? <div style={{ borderTop: '1px solid var(--line)', padding: '8px 12px', background: 'var(--card)' }}><Note kind={msg.kind} testid="f04-msg">{msg.text}</Note></div> : null}
    </Root>
  );
}

// working hours of a hammock's span in its own effective calendar (the Spider float rows carry the dates; the calendar counts the hours)
function spiderSpanHours(result: any, code?: any) {
  const a = result.analysis, r = a && a.byCode.get(code);
  if (!r) return 0;
  const cal = a.net.cals[r.cal];
  return cal ? (cal.idx(r.EF) - cal.idx(r.ES)) * a.unit / 3600000 : 0;
}
