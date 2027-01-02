// Home suggestions panel (owner feedback 2026-11-09): left of the Home chat, what to do with the schedule waiting in the import check or the open
// one: Ask Skedy questions (sent from the composer, which imports a waiting file first) and the analysis screens (Assure / Risk / Forensics /
// Time–Cost). A screen picked while a file waits imports it first. The list comes from workspace/logic/homeSuggest.js; this view only renders.
// Folds to its header (remembered per browser); it stays in view while the thread scrolls (sticky, CSS home-page.css .home-sug*).
import type { CSSProperties, ReactElement } from 'react';
import React, { useState } from 'react';
import { bestEffort } from '../util/safe.ts';
import { tr } from '../i18n/index.js';
import { G as RawG } from '../workspace/shell/glyphs.jsx';
import * as S from '../workspace/logic/homeSuggest.ts';

const G = RawG as (props: { n: string; s?: number; style?: CSSProperties; cls?: string }) => ReactElement | null;

interface SuggestAction {
  ask?: string;
  tab?: string;
  sub?: string;
}

interface SuggestItem {
  id: string;
  label: string;
  why: string;
  act: SuggestAction;
}

export interface HomeSuggestProps {
  app: {
    project?: { name?: string } | null;
    state: { customKind?: string; customName?: string; sub?: Record<string, unknown> };
    setState: (fn: (st: { sub?: Record<string, unknown> }) => Record<string, unknown>, cb?: () => void) => void;
  };
  v: {
    importPreview?: { project?: { name?: string }; kind?: string; name?: string } | null;
    onPreviewConfirm?: () => void;
  };
  ask?: (q: string) => void;
  open?: boolean;
}

const FOLD_KEY = 'solvarium.home.sugfold.v1';
const readFold = (): boolean => { try { return localStorage.getItem(FOLD_KEY) === '1'; } catch { return false; } };
const saveFold = (on: boolean): void => { try { localStorage.setItem(FOLD_KEY, on ? '1' : '0'); } catch (e) { bestEffort('no storage: the fold lasts this visit only')(e); } };

export default function HomeSuggest({ app, v, ask, open }: HomeSuggestProps) {
  const [fold, setFold] = useState(readFold);
  const wait = v.importPreview && v.importPreview.project ? v.importPreview : null;
  const project = wait ? wait.project : open ? app.project : null;
  // the sub-line names the file's OWN format (extension truth), never the parser-family label an internal
  // workbook conversion stamped: a *.csv upload says CSV here whatever the reader reported.
  const fileWord = S.announcedKind(wait ? wait.kind : app.state.customKind, wait ? String(wait.name || '') : String(app.state.customName || ''));
  const f = S.facts(project, wait ? wait.kind : app.state.customKind) as { kind?: string; activities: number };
  const s = S.suggest(f) as { ask: SuggestItem[]; open: SuggestItem[] };
  if (!s.ask.length && !s.open.length) return null;
  const name = wait ? String(wait.name || '').replace(/\.[^.]*$/, '') : String((project && project.name) || '');
  const go = (act: SuggestAction) => {
    if (act.ask) { if (ask) ask(act.ask); return; }
    const nav = () => app.setState(st => ({ tab: act.tab, menu: null, sub: { ...st.sub, [act.tab || '']: act.sub } }));
    if (wait && v.onPreviewConfirm) { v.onPreviewConfirm(); app.setState(st => st, nav); } else nav(); // a waiting file is imported first
  };
  const flip = () => { setFold(!fold); saveFold(!fold); };
  const row = (it: SuggestItem) => (
    <li key={it.id}>
      <button type="button" className="home-sug-it" data-testid={'home-sug-' + it.id} title={tr(it.why)} onClick={() => go(it.act)}>
        <G n={it.act.ask ? 'spark' : 'chevr'} s={14} /><span><b>{tr(it.label)}</b>{' '}<small>{tr(it.why)}</small></span>
      </button>
    </li>);
  return (
    <div className="home-sug-dock">
      <aside className="home-sug" aria-label={tr('ws.home.sg_region')} data-testid="home-suggest" data-folded={fold ? '1' : undefined}>
        <div className="home-sug-h">
          <span className="home-sug-t"><b title={name}>{tr('ws.home.sg_title', { name })}</b>
            <small>{f.kind ? tr('ws.home.sg_sub', { kind: fileWord || f.kind, n: f.activities }) : tr('ws.home.sg_sub_nokind', { n: f.activities })}</small></span>
          <button type="button" className="home-imp-x" aria-expanded={!fold} aria-label={tr(fold ? 'ws.home.sg_unfold' : 'ws.home.sg_fold')} title={tr(fold ? 'ws.home.sg_unfold' : 'ws.home.sg_fold')}
            data-testid="home-sug-fold" onClick={flip}><G n={fold ? 'chevd' : 'chevu'} s={14} /></button>
        </div>
        {fold ? null : <>
          {wait ? <p className="home-sug-n" data-testid="home-sug-wait">{tr('ws.home.sg_wait')}</p> : null}
          <p className="home-sug-g">{tr('ws.home.sg_ask')}</p>
          <ul className="home-sug-l">{s.ask.map(row)}</ul>
          <p className="home-sug-g">{tr('ws.home.sg_open')}</p>
          <ul className="home-sug-l">{s.open.map(row)}</ul>
        </>}
      </aside>
    </div>
  );
}
