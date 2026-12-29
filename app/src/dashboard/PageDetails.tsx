import React, { useId } from 'react';
import { tr } from '../i18n/index.ts';
import { fmtV } from './Chart.tsx';
import { directionOf, styleLabel } from './styles.js';
import * as D from './pageDetails.ts';

// DFS-020 (canvas F08): each uiux direction's memorable detail on the page, drawn above (or beside) the grid in the page style.
//   Ledger (A2 / B2)    a toolbar row: page, tile count, data date and the keys that work on the board (F filter, E edit, Esc clear)
//   Console (A4 / B4)   a command line that runs filter / style / export / edit through the board's own actions (ctl), with history
//   Tactile (A5 / B5)   a sliding period thumb (Week / Month) wired to the page period, like the rail
//   Poster (A6 / B6)    the hero band: the headline KPI (pageDetails.js headlineOf) in a giant number
//   Editorial (A3 / B3) the numbered margin index of findings beside the grid (Margin)
// ctl = { ro, onFilters(patch), setLook(patch), openExport(fmt), toggleEdit | null, dataDate }; order / res = the grid's tiles and results.

export interface PageDetailCtl {
  ro: boolean;
  onFilters: (patch: Record<string, any>) => void;
  setLook: (patch: Record<string, any>) => void;
  openExport: (fmt: string) => void;
  toggleEdit: (() => void) | null;
  dataDate: string;
}

export interface PageHeadProps {
  look: { name: string; skin?: string; mode?: string };
  page: Record<string, any>;
  order: Array<Record<string, any>>;
  res: Record<string, any>;
  ctl: PageDetailCtl;
  options?: Record<string, any>;
}

export interface MarginProps {
  order: Array<Record<string, any>>;
  res: Record<string, any>;
}

export function Keys({ items }: { items: Array<[string, string]> }) { // [[key label, action label]]: the keys as kbd chips, read as "F filter, E edit"
  return <span className="keys">{items.map(([k, a]) => <React.Fragment key={k}><kbd>{k}</kbd>{a} </React.Fragment>)}</span>;
}
const keyItems = (edit: boolean): Array<[string, string]> => [['F', tr('ws.wc.dfp_k_filter')], ...(edit ? [['E', tr('ws.wc.dfp_k_edit')] as [string, string]] : []), [tr('ws.wc.dfp_key_esc'), tr('ws.wc.dfp_k_clear')]];

function Ledger({ page, order, ctl }: { page: Record<string, any>; order: Array<Record<string, any>>; ctl: PageDetailCtl }) {
  return (
    <div className="dshb-ledger" data-testid="dash-ledger">
      <b>{page.title || tr('ws.wc.db_new_page')}</b><span className="cnt">{tr('ws.wc.dfp_tiles', { n: order.length })}</span>
      <span>{tr('ws.wc.dfp_dd', { d: ctl.dataDate })}</span><Keys items={keyItems(!!ctl.toggleEdit)} />
    </div>);
}

function Command({ page, ctl, options }: { page: Record<string, any>; ctl: PageDetailCtl; options?: Record<string, any> }) {
  const [v, setV] = React.useState(''), [out, setOut] = React.useState<{ t: string; err?: boolean } | null>(null), hist = React.useRef<string[]>([]), at = React.useRef(-1), id = useId();
  const say = (key: string, slots?: Record<string, any>, err?: boolean) => setOut({ t: tr('ws.wc.dfp_' + key, slots), err });
  const run = (e: React.FormEvent) => {
    e.preventDefault();
    const c: any = D.parseCommand(v, options); if (c.kind === 'none') return;
    hist.current = [v.trim(), ...hist.current.filter(x => x !== v.trim())].slice(0, 20); at.current = -1; setV('');
    if (c.kind === 'error') return say(c.key, c.slots, true);
    if (c.kind === 'help') return say('cmd_help');
    if (c.kind === 'filter') { ctl.onFilters(c.patch); return say('cmd_filtered', { f: D.filterCommand({ ...page.filters, ...c.patch }).slice(7) }); }
    if (c.kind === 'style') { if (ctl.ro && Object.keys(c.patch).some(k => k !== 'mode')) return say('cmd_ro', {}, true); ctl.setLook(c.patch); return say('cmd_styled', { s: [c.patch.name && styleLabel(c.patch.name), c.patch.skin, c.patch.mode].filter(Boolean).join(' · ') }); }
    if (c.kind === 'export') { ctl.openExport(c.fmt); return say('cmd_export', { f: c.fmt.toUpperCase() }); }
    if (!ctl.toggleEdit) return say('cmd_ro', {}, true);
    ctl.toggleEdit(); return say('cmd_edit');
  };
  const key = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const d = e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0, h = hist.current;
    if (d && h.length) { e.preventDefault(); at.current = Math.max(-1, Math.min(h.length - 1, at.current + d)); setV(at.current < 0 ? '' : h[at.current]); }
    else if (e.key === 'Escape' && v) { e.preventDefault(); setV(''); at.current = -1; }
  };
  return (
    <form className="dshb-cmd" onSubmit={run} data-testid="dash-cmd" role="search" aria-label={tr('ws.wc.dfp_cmd')}>
      <label htmlFor={id}><b aria-hidden="true">›</b><span className="sr-only">{tr('ws.wc.dfp_cmd')}</span></label>
      <input id={id} value={v} onChange={e => setV(e.target.value)} onKeyDown={key} placeholder={D.filterCommand(page.filters)} autoComplete="off" spellCheck={false} maxLength={200}
        aria-describedby={id + '-o'} data-testid="dash-cmd-input" />
      <span className="hint" aria-hidden="true">{tr('ws.wc.dfp_cmd_hint')}</span>
      <output id={id + '-o'} className={'out' + (out && out.err ? ' err' : '')} role="status" data-testid="dash-cmd-out">{out ? out.t : ''}</output>
    </form>);
}

const PERIODS = ['week', 'month'];
function Dial({ page, ctl }: { page: Record<string, any>; ctl: PageDetailCtl }) { // a radio group with a thumb that slides to the picked period; the arrows move and pick (roving focus)
  const i = Math.max(0, PERIODS.indexOf(page.filters.period)), refs = React.useRef<Array<HTMLButtonElement | null>>([]);
  const go = (k: number) => { ctl.onFilters({ period: PERIODS[k] }); requestAnimationFrame(() => refs.current[k] && refs.current[k]!.focus()); };
  const key = (e: React.KeyboardEvent<HTMLDivElement>) => { const d = ({ ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 } as Record<string, number>)[e.key]; if (!d) return; e.preventDefault(); go((i + d + PERIODS.length) % PERIODS.length); };
  return (
    <div className="dshb-dial" role="radiogroup" aria-label={tr('ws.wc.db_f_period')} data-testid="dash-dial" style={{ '--i': i, '--n': PERIODS.length } as React.CSSProperties} onKeyDown={key}>
      <span className="thumb" aria-hidden="true" />
      {PERIODS.map((p, k) => <button type="button" role="radio" key={p} ref={el => { refs.current[k] = el; }} aria-checked={k === i} tabIndex={k === i ? 0 : -1}
        onClick={() => go(k)} data-testid={'dash-dial-' + p}>{tr('ws.wc.db_' + p)}</button>)}
    </div>);
}

const unitOf = (u?: string | null): string => (u === '%' ? ' %' : u ? ' ' + u : '');
function Hero({ order, res }: MarginProps) {
  const h = D.headlineOf(order, res); if (!h) return null;
  const u = unitOf(h.unit), t = h.w.title || h.w.id, from = t.toLowerCase().includes(h.name.toLowerCase()) ? t : h.name + ' · ' + t;
  return (
    <div className={'dshb-hero' + (h.rag ? ' ' + h.rag : '')} data-testid="dash-hero">
      <b>{fmtV(h.v, h.w.options.decimals)}{u}</b><span>{from}{h.rag ? <><br />{tr('ws.wc.db_rag_' + h.rag)}</> : null}</span>
    </div>);
}

/** the page detail above the grid for the page style's direction (null for Classic, A1, B1 and Editorial, whose detail is the Margin) */
export function PageHead({ look, page, order, res, ctl, options }: PageHeadProps) {
  const dir = directionOf(look.name);
  if (dir === 'ledger') return <Ledger page={page} order={order} ctl={ctl} />;
  if (dir === 'console') return <Command page={page} ctl={ctl} options={options} />;
  if (dir === 'tactile') return <div className="dshb-head"><Dial page={page} ctl={ctl} /></div>;
  if (dir === 'poster') return <Hero order={order} res={res} />;
  return null;
}

/** Editorial: the margin index of findings, serif numerals i, ii, iii (pageDetails.js findingsOf) */
export function Margin({ order, res }: MarginProps) {
  const items = D.findingsOf(order, res);
  return (
    <aside className="dshb-margin" aria-label={tr('ws.wc.dfp_findings')} data-testid="dash-margin">
      <ol>{items.map((f, i) => <li key={i}><b>{D.roman(i + 1)}</b>{f.label}{f.v != null ? ' ' + fmtV(f.v, (order.find(w => w.id === f.id) || { options: {} }).options.decimals) + unitOf(f.unit) : ''}{f.text ? ': ' + f.text : ''}</li>)}</ol>
    </aside>);
}
