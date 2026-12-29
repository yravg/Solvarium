// Back / Forward through the views: the pair of buttons beside Undo and Save.
import React from 'react';
import { tr } from '../../i18n/index.ts';
import { G as RawG } from '../shell/glyphs.jsx';
import { getQuick } from '../logic/quick.js';
import { navHistory } from './QuickAccess.jsx';
import { navStep, navGo } from '../logic/viewNav.ts';

const G = RawG as unknown as (props: { n: string; s?: number; cls?: string; style?: any }) => React.ReactElement | null;

export interface BackNavProps {
  app: any;
  tid?: string;
  ribbon?: boolean;
  fallback?: boolean;
}

const LONG_MS = 500, LIST = 10;
const two = (n: number): string => String(n).padStart(2, '0');
const hhmm = (ms: number): string => { const d = new Date(ms); return two(d.getHours()) + ':' + two(d.getMinutes()); };

export default function BackNav({ app, tid = 'wq-nav', ribbon, fallback }: BackNavProps) {
  const rev = React.useSyncExternalStore(navHistory.subscribe, navHistory.version, navHistory.version);
  const press = React.useRef<{ t: ReturnType<typeof setTimeout> | undefined; long: boolean }>({ t: undefined, long: false });
  const box = React.useRef<HTMLDivElement | null>(null);
  if (fallback && !(app.wsApi && app.wsApi().prefs('U06').get('strip', true) === false)) return null;
  const list = navHistory.list() as Array<{ i: number; label: string; now?: boolean; last?: number; at: number }>;
  const at = navHistory.index();
  const prev = list[at - 1] || null, next = list[at + 1] || null;
  const menu = (anchor: Element | null): void => {
    const el = anchor || box.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    getQuick().menu({
      x: r.left, y: r.bottom + 4, title: tr('ws.bk.menu'),
      items: list.slice().reverse().slice(0, LIST).map((h) => ({ type: 'item', key: 'h' + h.i, label: h.label, hint: h.now ? tr('ws.bk.now') : hhmm(h.last || h.at), on: h.now, run: () => navGo(app, navHistory, h.i) })),
    });
  };
  const tip = (dir: number, to: { label: string } | null): string =>
    (to ? tr('ws.bk.tip', { tip: tr(dir < 0 ? 'ws.bk.back_tip' : 'ws.bk.forward_tip'), key: dir < 0 ? 'Alt+Left' : 'Alt+Right', label: to.label }) : tr(dir < 0 ? 'ws.bk.none_back' : 'ws.bk.none_forward'));
  const hold = (e: any): void => {
    if (e.button) return;
    const el = e.currentTarget;
    press.current.long = false;
    clearTimeout(press.current.t);
    press.current.t = setTimeout(() => { press.current.long = true; menu(el); }, LONG_MS);
  };
  const free = (): void => clearTimeout(press.current.t);
  const click = (dir: number) => (e: React.MouseEvent<HTMLButtonElement>): void => {
    if (press.current.long) { press.current.long = false; e.preventDefault(); return; }
    navStep(app, navHistory, dir);
  };
  const btn = (dir: number, to: { label: string } | null, glyph: string, id: string) => (
    <button type="button" className={ribbon ? 'cmd rb-cmd' : 'btn ghost'} disabled={!to} data-testid={tid + '-' + id} aria-label={tip(dir, to)} title={tip(dir, to) + ' · ' + tr('ws.bk.hint')}
      onContextMenu={(e: any) => { e.preventDefault(); menu(e.currentTarget); }} onPointerDown={hold} onPointerUp={free} onPointerLeave={free} onClick={click(dir)}>
      <G n={glyph} s={ribbon ? 18 : 14} />
    </button>
  );
  return (
    <div className={'split nav-pair' + (ribbon ? ' rb-undo' : '')} role="group" aria-label={tr('ws.bk.group')} data-testid={tid} data-rev={rev} style={{ position: 'relative' }} ref={box}>
      {btn(-1, prev, 'arrowl', 'back')}
      {btn(1, next, 'arrowr', 'forward')}
      <button type="button" className={ribbon ? 'rb-caret' : 'btn ghost'} disabled={list.length < 2} aria-haspopup="menu" aria-label={tr('ws.bk.caret')} title={tr('ws.bk.caret')} data-testid={tid + '-caret'} onClick={(e) => menu(e.currentTarget.parentElement)}><G n="chevd" s={ribbon ? 10 : 11} /></button>
    </div>
  );
}
