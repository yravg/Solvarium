// AUTO-DASH A01 (AD-03, AD-12, AD-21): the generator gallery under the Templates panel. Filters (question, audience, kind) refill the cards;
// each card shows its gate result on the open project (pass, or the first failing rule), Preview lists the tiles with their live titles,
// Apply adds the page (one undo step, Board.jsx), Fix all applies the fixes the gate can make itself. Drafted-by-Skedy pages on the board
// count gate passes per project and are saved to the company gallery only after 3 (tag "drafted by Skedy").
import React from 'react';
import { tr } from '../i18n/index.ts';
import { gatePage } from './gate.ts';
import { galleryOf, fixAll, profileOf, recordPass, canSave, NEED_PASSES } from './autoDash.ts';
import { QUESTIONS, AUDIENCES, KINDS } from './templateGen.ts';
import { saveAsTemplate } from './templates.ts';
import { addTemplate } from './addins.ts';

export interface GalleryProps {
  b: Record<string, any>;
  ro: boolean;
  pages?: Array<Record<string, any>>;
  onPage: (page: Record<string, any>, label?: string) => void;
}

const store = (): Storage | null => { try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; } };

export default function Gallery({ b, ro, pages, onPage }: GalleryProps) {
  const pr = React.useMemo(() => profileOf(b.project, b.ctx), [b.project, b.ctx]);
  const [f, setF] = React.useState<{ question: string; audience: string; kind: string }>({ question: '', audience: pr.audience || 'planner', kind: pr.kind });
  const [open, setOpen] = React.useState<string | null>(null), [msg, setMsg] = React.useState('');
  const cards = React.useMemo(() => { try { return galleryOf(b.project, b.schedule, b.ctx, f); } catch { return []; } }, [b.project, b.schedule, b.ctx, f]);
  const drafts = (pages || []).filter(p => p.gen && p.gen.source === 'Drafted by Skedy');
  const sel = (k: 'question' | 'audience' | 'kind', label: string, opts: React.ReactNode) => (
    <label className="dshb-gf">{label}
      <select value={f[k]} onChange={e => setF({ ...f, [k]: e.target.value })} data-testid={'dash-gen-' + k}>{opts}</select>
    </label>);
  const apply = (c: any, fix: boolean) => {
    const x = fix ? fixAll(c.page, b.project, b.schedule, b.ctx) : c;
    if (fix && !x.gate.pass) { setMsg(tr('ws.wc.adg_fix_left', { r: x.gate.failures.map((r: any) => r.rule).join(', ') })); return; }
    onPage({ ...x.page, gen: { ...x.page.gen, source: 'By Solvarium' } }, c.spec.name);
  };
  const save = (pg: Record<string, any>) => {
    const s = store(), r: any = s ? addTemplate(s, { ...saveAsTemplate(pg, { name: pg.title, tags: ['drafted by Skedy'], description: tr('ws.wc.adg_drafted') }) }) : { ok: false, error: tr('ws.wc.adg_no_store') };
    setMsg(r.ok ? tr('ws.wc.adg_saved', { n: pg.title }) : r.error);
  };
  return (
    <section className="dshb-gen" aria-label={tr('ws.wc.adg_title')} data-testid="dash-gen">
      <h4>{tr('ws.wc.adg_title')}</h4>
      <div className="dshb-row">
        {sel('question', tr('ws.wc.adg_q'), [<option key="" value="">{tr('ws.wc.db_all')}</option>, ...QUESTIONS.map(q => <option key={q.id} value={q.id}>{q.id + ' ' + q.ask}</option>)])}
        {sel('audience', tr('ws.wc.adg_aud'), AUDIENCES.map(a => <option key={a.id} value={a.id}>{tr('ws.wc.adg_a_' + a.id)}</option>))}
        {sel('kind', tr('ws.wc.adg_kind'), KINDS.map(k => <option key={k.id} value={k.id}>{tr('ws.wc.adg_k_' + k.id)}</option>))}
      </div>
      <p className="m">{tr('ws.wc.adg_profile', { t: pr.tier, n: cards.filter(c => c.gate.pass).length, of: cards.length })}</p>
      <div className="tpls" role="list">{cards.map(c => {
        const bad = c.gate.failures[0], id = c.spec.id;
        return (
          <div className="tpl" role="listitem" key={id} data-testid={'dash-gen-' + id}>
            <b>{c.spec.name}</b>
            <span className="d">{id + ' · ' + tr('ws.wc.adg_needs', { t: c.spec.tier })}</span>
            <span className={'dshb-gate ' + (bad ? 'fail' : 'ok')} data-testid={'dash-gen-gate-' + id}>{bad ? tr('ws.wc.adg_fail', { r: bad.rule, why: bad.why }) : tr('ws.wc.adg_pass')}</span>
            {open === id ? <ul className="dshb-prev" data-testid={'dash-gen-prev-' + id}>{c.page.widgets.map((w: any) => <li key={w.id}>{w.title}</li>)}</ul> : null}
            <span className="ft">
              <button type="button" className="btn sm" aria-expanded={open === id} onClick={() => setOpen(open === id ? null : id)}>{tr('ws.wc.adg_preview')}</button>
              {bad ? <button type="button" className="btn sm" disabled={ro} data-testid={'dash-gen-fix-' + id} onClick={() => apply(c, true)}>{tr('ws.wc.adg_fixall')}</button> : null}
              <button type="button" className="btn sm primary" disabled={ro || !!bad} title={bad ? bad.fix : undefined} data-testid={'dash-gen-apply-' + id} onClick={() => apply(c, false)}>{tr('ws.wc.adg_apply')}</button>
            </span>
          </div>);
      })}</div>
      {drafts.length ? <div className="dshb-row" data-testid="dash-gen-drafts">{drafts.map(pg => {
        const s = store(), n = s ? recordPass(s, pg, b.code, gatePage(pg, b.project, b.schedule, b.ctx)) : [], can = canSave(n); // idempotent: this project counts once
        return <button type="button" key={pg.id} className="btn sm" disabled={ro || !can.ok} title={can.ok ? undefined : can.why} data-testid={'dash-gen-save-' + pg.id} onClick={() => save(pg)}>{tr('ws.wc.adg_save', { n: pg.title, k: n.length, of: NEED_PASSES })}</button>;
      })}</div> : null}
      <p className="m" role="status">{msg}</p>
    </section>);
}
