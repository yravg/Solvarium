import React from 'react'; // F207 Pipeline: the right pane (Details, Trace, Needs attention), the pinned summary column, comments, and the run-state badge. Rules: logic/pipeline.js.
import * as P from '../logic/pipeline.js';
import type { WinApi, WinWindowProps } from './winApi.ts';

const Check = () => <svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><path d="M2.5 6.2l2.3 2.3 4.7-4.8" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>;
const Cross = () => <svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><path d="M3 3l6 6M9 3l-6 6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>;
const GLYPH = { changed: '●', stale: '↻', todo: '○', bypass: '⤳', skip: '–', warn: '!' };
export const Glyph = ({ st }: any) => (st === 'done' ? <Check /> : st === 'failed' ? <Cross /> : <span aria-hidden="true">{(GLYPH as any)[st] || ''}</span>);
export const KIND = { source: 'k_source', rule: 'k_rule', run: 'k_run', check: 'k_check', view: 'k_view', snap: 'k_snap', chart: 'k_chart', report: 'k_report', link: 'k_link', note: 'k_note' };
export const kindName = (t: any, k?: any) => t('ws.pl.' + ((KIND as any)[k] || 'k_view'));

export function Badge({ st, t, small }: any) { // the run-state badge: glyph and word, the meaning on hover
  return (
    <span className={'f207-badge s-' + st + (small ? ' sm' : '')} title={t('ws.pl.st_' + st)} data-testid={'f207-badge-' + st}>
      <Glyph st={st} />{small ? null : <span>{t('ws.pl.rs_' + st)}</span>}
    </span>
  );
}

function Comments({ id, cmt, onAdd, onDel, t, autoFocus }: any) {
  const [text, setText] = React.useState('');
  const list = cmt[id] || [];
  const save = () => { if (text.trim()) { onAdd(id, text.trim()); setText(''); } };
  return (
    <div className="f207-cmts" data-testid="f207-comments">
      {list.map((c: any, i?: any) => (
        <div key={i} className="f207-cmt">
          <div className="f207-muted">{t('ws.pl.you')}{c.at ? ' · ' + c.at.slice(0, 16).replace('T', ' ') : ''}</div>
          <div className="f207-cmt-text">{c.text}</div>
          <button type="button" className="f207-link" onClick={() => onDel(id, i)} data-testid={'f207-cmt-del-' + i}>{t('ws.pl.comment_del')}</button>
        </div>
      ))}
      <textarea rows={2} value={text} placeholder={t('ws.pl.comment_ph')} aria-label={t('ws.pl.comment_ph')} autoFocus={autoFocus}
        onChange={(e: any) => setText(e.target.value)} onKeyDown={(e: any) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); save(); } }}
        data-testid="f207-cmt-input" maxLength={500} />
      <div className="f207-row">
        <button type="button" className="btn sm primary" disabled={!text.trim()} title={text.trim() ? '' : t('ws.pl.comment_ph')} onClick={save} data-testid="f207-cmt-save">{t('ws.pl.comment_save')}</button>
        {text ? <button type="button" className="btn sm ghost" onClick={() => setText('')}>{t('ws.pl.comment_cancel')}</button> : null}
      </div>
    </div>
  );
}

export function Details({ c, n, compact }: any) { // the card's details: why, what it comes from and feeds, checks, the last run, reviewed, comments
  const { g, rs, t, revd, cmt } = c;
  if (!n) return <div className="f207-empty" data-testid="f207-det-none">{t('ws.pl.quick_none')}</div>;
  const st = P.badge(g, rs, n), rec = rs.rec[n.id];
  const ins = g.edges.filter((e: any) => e[1] === n.id), outs = g.edges.filter((e: any) => e[0] === n.id);
  const nm = (id: any) => (g.nodes.find((x: any) => x.id === id) || {}).l || id;
  const link = (id: any, lab?: any) => <button type="button" className="f207-link" onClick={() => c.pick(id, true)} data-testid={'f207-go-' + id}>{nm(id)}{lab ? <span className="f207-muted"> · {lab}</span> : null}</button>;
  const isRev = revd.includes(n.id);
  return (
    <div className="f207-det" data-testid="f207-details">
      <div className="f207-det-h">
        <span className={'f207-kind k-' + n.k}>{kindName(t, n.k)}</span>
        <Badge st={st} t={t} />
      </div>
      <h3 className="f207-det-name">{n.l}</h3>
      {n.s ? <div className="f207-muted">{n.s}</div> : null}
      <h4>{t('ws.pl.why')}</h4>
      <p>{n.why}</p>
      <h4>{t('ws.pl.inputs')}</h4>
      {ins.length ? <ul className="f207-ul">{ins.map((e: any, i?: any) => <li key={i}>{link(e[0], e[2])}</li>)}</ul> : <div className="f207-muted">{t('ws.pl.start_chain')}</div>}
      <h4>{t('ws.pl.outputs')}</h4>
      {outs.length ? <ul className="f207-ul">{outs.map((e: any, i?: any) => <li key={i}>{link(e[1], e[2])}</li>)}</ul> : <div className="f207-muted">{t('ws.pl.end_chain')}</div>}
      {compact ? null : (
        <>
          <h4>{t('ws.pl.checks')}</h4>
          <ul className="f207-ul">
            <li>{ins.length ? t('ws.pl.ck_inputs', { n: ins.length }) : t('ws.pl.ck_noinput')}</li>
            {n.f ? <li className={'f207-flagline f-' + n.f}>{t('ws.pl.flag_' + n.f)}: {n.why}</li> : null}
            {g.fail[n.id] ? <li className="f207-flagline f-bad">{g.fail[n.id]}</li> : null}
          </ul>
          <h4>{t('ws.pl.last_run')}</h4>
          <div data-testid="f207-det-rec">{st === 'bypass' ? t('ws.pl.rec_byp') : st === 'skip' ? t('ws.pl.rec_skip') : !rec ? t('ws.pl.st_' + st)
            : rec.cached ? t('ws.pl.rec_cache', { sum: rec.sum }) : t('ws.pl.rec_ran', { sum: rec.sum, ms: rec.ms, run: 'R-' + String(rec.run).padStart(4, '0') })}</div>
          <div className="f207-row f207-gap">
            <button type="button" className={'btn sm' + (isRev ? ' on' : '')} aria-pressed={isRev} onClick={() => c.toggleRev(n.id)} data-testid="f207-det-rev">
              {isRev ? t('ws.pl.rev_on') : t('ws.pl.rev_mark')}
            </button>
            <button type="button" className="btn sm" onClick={() => c.openTab(n.id)} data-testid="f207-det-open">{t('ws.pl.open_tab')}</button>
            <button type="button" className="btn sm" onClick={() => c.showPane(n.id, 'trace')} data-testid="f207-det-trace">{t('ws.pl.trace')}</button>
          </div>
          <h4>{t('ws.pl.comments')}</h4>
          <Comments id={n.id} cmt={cmt} onAdd={c.addCmt} onDel={c.delCmt} t={t} autoFocus={c.cmtFocus === n.id} />
        </>
      )}
    </div>
  );
}

export function Trace({ c, n }: any) {
  const { g, rs, t } = c;
  if (!n) return <div className="f207-empty">{t('ws.pl.quick_none')}</div>;
  const path = P.tracePath(g, n.id), down = P.dns(g, n.id).size;
  const text = path.map((x: any) => g.stages[x.st] + ' · ' + x.l + (x.s ? ' (' + x.s + ')' : '')).join('\n');
  return (
    <div className="f207-trace" data-testid="f207-trace">
      <h3 className="f207-det-name">{t('ws.pl.trace_h', { name: n.l })}</h3>
      <div className="f207-muted">{t('ws.pl.trace_sum', { n: path.length - 1, d: down })}</div>
      <ol className="f207-trace-list">
        {path.map((x: any) => (
          <li key={x.id}>
            <Badge st={P.badge(g, rs, x)} t={t} small />
            <button type="button" className="f207-link" onClick={() => c.pick(x.id, true)}>{x.l}</button>
            <span className="f207-muted"> · {g.stages[x.st]}</span>
          </li>
        ))}
      </ol>
      <button type="button" className="btn sm" onClick={() => c.copy(text)} data-testid="f207-copy-trace">{t('ws.pl.copy_trace')}</button>
    </div>
  );
}

export function Attention({ c }: any) {
  const { g, rs, t, revd } = c;
  const att = g.nodes.filter((n: any) => P.inAtt(g, rs, n));
  if (!att.length) return <div className="f207-empty" data-testid="f207-att-none">{t('ws.pl.att_none')}</div>;
  return (
    <div className="f207-att" data-testid="f207-att">
      <div className="f207-muted">{t('ws.pl.att_h', { n: att.length })}</div>
      {g.stages.map((s: any, i?: any) => {
        const inS = g.nodes.filter((n: any) => n.st === i), a = att.filter((n: any) => n.st === i);
        if (!a.length) return null;
        return (
          <section key={s}>
            <h4>{s} <span className="f207-muted">{t('ws.pl.att_of', { n: a.length, of: inS.length })}</span></h4>
            <ul className="f207-ul">
              {a.map((n: any) => (
                <li key={n.id} className="f207-att-row">
                  <Badge st={P.badge(g, rs, n)} t={t} small />
                  <button type="button" className="f207-link" onClick={() => c.pick(n.id, true)} data-testid={'f207-att-' + n.id}>{n.l}</button>
                  {revd.includes(n.id) ? <span className="f207-rev" title={t('ws.pl.rev_on')}><Glyph st="done" /></span> : null}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

export function RightPane({ c, n }: any) {
  const { t, paneTab, g, rs } = c;
  const nAtt = g.nodes.filter((x: any) => P.inAtt(g, rs, x)).length;
  const tabs = [['det', t('ws.pl.details')], ['trace', t('ws.pl.trace')], ['att', t('ws.pl.att_tab', { n: nAtt })]];
  return (
    <aside className="f207-pane" aria-label={t('ws.pl.right_pane')} data-testid="f207-pane" data-f207="pane">
      <div className="f207-pane-tabs" role="tablist">
        {tabs.map(([k, l]: any) => (
          <button key={k} type="button" role="tab" aria-selected={paneTab === k} className={paneTab === k ? 'on' : ''} onClick={() => c.setPaneTab(k)} data-testid={'f207-pane-' + k}>{l}</button>
        ))}
        <span className="f207-grow" />
        <button type="button" className="f207-ib" aria-label={t('ws.pl.close')} title={t('ws.pl.close')} onClick={c.closePane} data-testid="f207-pane-close">×</button>
      </div>
      <div className="f207-pane-body">
        {paneTab === 'trace' ? <Trace c={c} n={n} /> : paneTab === 'att' ? <Attention c={c} /> : <Details c={c} n={n} />}
      </div>
    </aside>
  );
}

export function Pinned({ c }: any) { // the pinned summary: what Skedy would run next, the card it is on, a mini map and three counts
  const { g, rs, t, pos } = c;
  const next = P.rerunSet(g, rs).sort((a: any, b?: any) => a.st - b.st);
  const here = next[0];
  const att = g.nodes.filter((n: any) => P.inAtt(g, rs, n)).length;
  const rep = g.nodes.find((n: any) => n.id === 'REP');
  const last = rs.runs[0];
  const box = P.worldBox(pos), s = Math.min(200 / Math.max(1, box.w), 110 / Math.max(1, box.h));
  return (
    <aside className="f207-pin" aria-label={t('ws.pl.pin')} data-testid="f207-pin" data-f207="pin">
      <div className="f207-pin-h">
        <b>{t('ws.pl.pin')}</b>
        <span className="f207-grow" />
        <button type="button" className="f207-ib" aria-label={t('ws.pl.pin_close')} title={t('ws.pl.pin_close')} onClick={c.closePin} data-testid="f207-pin-close">×</button>
      </div>
      <div className="f207-pin-task">{next.length ? t('ws.pl.pin_task') : t('ws.pl.pin_task_done')}</div>
      <div className="f207-muted">{next.length ? t('ws.pl.pin_now', { n: 1, of: next.length }) : t('ws.pl.pin_idle')}</div>
      <ol className="f207-pin-steps" data-testid="f207-pin-steps">
        {(c.lastRun ? c.lastRun.ran : []).filter((id: any) => !next.some((n: any) => n.id === id)).slice(-3).map((id: any) => g.nodes.find((n: any) => n.id === id)).filter(Boolean).map((n: any) => (
          <li key={n.id} className="done">
            <button type="button" className="f207-link" onClick={() => c.pick(n.id, true)}>{n.l}</button><span className="f207-muted"> · {t('ws.pl.ps_done')}</span>
          </li>
        ))}
        {next.slice(0, 8).map((n: any, i?: any) => (
          <li key={n.id} className={i === 0 ? 'here' : ''}>
            <button type="button" className="f207-link" onClick={() => c.pick(n.id, true)} data-testid={'f207-pin-step-' + n.id}>{n.l}</button>
            <span className="f207-muted"> · {t(i === 0 && c.running ? 'ws.pl.ps_working' : 'ws.pl.ps_todo')}</span>
            {i === 0 ? <span className="f207-here-tag">{t('ws.pl.here')}</span> : null}
          </li>
        ))}
      </ol>
      <h4>{t('ws.pl.pin_where')}</h4>
      <svg className="f207-pin-map" viewBox={`0 0 ${Math.ceil(box.w * s) + 2} ${Math.ceil(box.h * s) + 2}`} role="img" aria-label={t('ws.pl.pin_where')}>
        {g.nodes.map((n: any) => pos[n.id] ? (
          <rect key={n.id} x={pos[n.id].x * s} y={pos[n.id].y * s} width={P.CARD_W * s} height={P.nodeH(n) * s} rx="1.5"
            className={'f207-pm ' + (here && here.id === n.id ? 'here' : P.inAtt(g, rs, n) ? 'att' : '')} onClick={() => c.pick(n.id, true)} />
        ) : null)}
      </svg>
      <div className="f207-row">
        {here ? <button type="button" className="btn sm" onClick={() => c.pick(here.id, true)} data-testid="f207-pin-go">{t('ws.pl.show_canvas')}</button> : null}
        <button type="button" className="btn sm ghost" onClick={c.fit} data-testid="f207-pin-fit">{t('ws.pl.pin_fit')}</button>
      </div>
      <div className="f207-pin-counts">
        <div><b>{g.nodes.length}</b><span>{t('ws.pl.items')}</span></div>
        <button type="button" onClick={() => c.showPane(null, 'att')} title={t('ws.pl.att_tab', { n: att })} data-testid="f207-pin-att"><b>{att}</b><span>{t('ws.pl.att_short')}</span></button>
        <div><b>{next.length}</b><span>{t('ws.pl.rerun_short')}</span></div>
      </div>
      {rep ? <div className="f207-muted">{t('ws.pl.pin_report', { st: t('ws.pl.rs_' + P.badge(g, rs, rep)), id: last ? last.id : '—' })}</div> : null}
    </aside>
  );
}
