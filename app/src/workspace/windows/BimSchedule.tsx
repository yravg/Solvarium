// F187 bottom dock Schedule Editor, first part (IFC / BIM 3D step 5, board BM05; matrix BIM-040 to BIM-043, BIM-182): the activities of the
// open project with their dates and linked element count. Click a task: its elements are selected in the 3D view and the tree, and the task
// in an open Gantt. Select elements: their tasks are marked here and selected in the Gantt. Link Selection, Unlink and Link by Rule write
// ext.F187.links (bim/links.js) in one undo step each; the viewer role and "no project" only read. Nothing here changes dates.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, ReactElement } from 'react';
import { tr } from '../../i18n/index.js';
import { G as RawG } from '../shell/glyphs.jsx';
import { isoOf } from '../logic/projectProps.js';
import { linksOf, linkTo, unlink, countsOf } from '../../bim/links.js';

const G = RawG as (props: { n: string; s?: number; style?: CSSProperties; cls?: string }) => ReactElement | null;

interface BimActivity {
  id: string;
  name: string;
  dur: number;
}

interface BimIndexEntry {
  id: string;
  guid: string;
}

interface BimLinksView {
  byId: Map<string, string>;
  store: unknown;
  fromF12?: number;
  stale: unknown[];
  gone: unknown[];
}

interface ToolProps {
  id: string;
  icon: string;
  label: string;
  off?: boolean;
  title?: string;
  onClick?: () => void;
}

const Tool = ({ id, icon, label, off, title, onClick }: ToolProps) => (
  <button type="button" className="bim-ib wide" data-testid={'bim-se-' + id} aria-disabled={off ? 'true' : undefined} title={title || label} onClick={off ? undefined : onClick}>
    <G n={'p6:' + icon} s={16} /><span>{label}</span>
  </button>
);

export interface BimScheduleProps {
  api: {
    project: () => { activities?: BimActivity[] } | null | undefined;
    cpm: () => { S?: Record<string, number>; F?: Record<string, number> } | null | undefined;
    role?: () => string;
    app?: { state?: { startDate?: string } };
    select: (ids: string[]) => void;
    ext: (id: string) => Record<string, unknown> | null | undefined;
    setExt: (id: string, val: unknown, label?: string) => void;
  };
  data?: { index: BimIndexEntry[] } | null;
  selected: string[];
  onSelect: (ids: string[]) => void;
  onOpenRule: () => void;
  onMsg: (msg: string) => void;
}

export default function BimSchedule({ api, data, selected, onSelect, onOpenRule, onMsg }: BimScheduleProps) {
  const p = api.project();
  const cpm = api.cpm();
  const viewer = api.role && api.role() === 'viewer';
  const start = (api.app && api.app.state && api.app.state.startDate) || '';
  const [act, setAct] = useState('');
  const [q, setQ] = useState('');
  const L = useMemo<BimLinksView | null>(() => (data ? (linksOf(p, data.index) as BimLinksView) : null), [p, data]);
  const byAct = useMemo(() => {
    const m = new Map<string, string[]>();
    if (L) for (const [el, a] of L.byId) m.set(a, [...(m.get(a) || []), el]);
    return m;
  }, [L]);
  const counts = useMemo<Map<string, number> | null>(() => (L ? null : (countsOf(p) as Map<string, number>)), [L, p]);
  const marked = useMemo(() => new Set<string>(L ? selected.map((id) => L.byId.get(id)).filter((x): x is string => Boolean(x)) : []), [L, selected]);
  const listRef = useRef<HTMLDivElement | null>(null);
  // elements picked in 3D or the tree: their tasks are selected in an open Gantt too, and the first one scrolled into view here
  useEffect(() => {
    if (!marked.size) return;
    api.select([...marked]);
    const row = listRef.current && listRef.current.querySelector('[data-act="' + CSS.escape([...marked][0]) + '"]');
    if (row && row.scrollIntoView) row.scrollIntoView({ block: 'nearest' });
  }, [marked]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!p) return <p className="bim-note" data-testid="bim-se-noproj">{tr('ws.bim.se_noproj')}</p>;

  const acts = p.activities || [];
  const ql = q.trim().toLowerCase();
  const rows = ql ? acts.filter((a) => (a.id + ' ' + a.name).toLowerCase().includes(ql)) : acts;
  const nOf = (id: string) => (L ? (byAct.get(id) || []).length : (counts ? counts.get(id) || 0 : 0));
  const day = (x: number | null | undefined) => (x == null ? '' : isoOf(x, start));
  const guids = (ids: string[]) => {
    const by = new Map((data ? data.index : []).map((e) => [e.id, e.guid]));
    return ids.map((id) => by.get(id)).filter((g): g is string => Boolean(g));
  };
  const save = (links: unknown, label: string) => api.setExt('F187', { ...(api.ext('F187') || {}), links }, label);
  const pickAct = (id: string) => { setAct(id); api.select([id]); if (L) onSelect(byAct.get(id) || []); };
  const canEdit = !viewer && !!L;
  const doLink = () => {
    if (!L) return;
    const r = linkTo(L.store, guids(selected), act) as { links: unknown; moved: number };
    save(r.links, tr('ws.bim.link_label', { a: act }));
    onMsg(tr(r.moved ? 'ws.bim.linked_moved' : 'ws.bim.linked', { n: selected.length, a: act, m: r.moved }));
  };
  const doUnlink = () => {
    if (!L) return;
    const r = unlink(L.store, guids(selected)) as { n: number; links: unknown };
    if (r.n) save(r.links, tr('ws.bim.unlink_label'));
    onMsg(tr('ws.bim.unlinked', { n: r.n }));
  };
  const linked = L ? L.byId.size : 0;
  const offWhy = viewer ? tr('ws.bim.se_viewer') : !L ? tr('ws.bim.se_nomodel') : '';

  return (
    <div className="bim-se" data-testid="bim-se">
      <div className="bim-be-tools" role="toolbar" aria-label={tr('ws.bim.t_schedule_editor')}>
        <Tool id="selection" icon="cp-select" label={tr('ws.bim.t_selection')} off={!L || !act} title={offWhy || undefined} onClick={() => onSelect(byAct.get(act) || [])} />
        <Tool id="link" icon="link" label={tr('ws.bim.se_link', { a: act || '…' })} off={!canEdit || !act || !selected.length} title={offWhy || (!act ? tr('ws.bim.se_pick_act') : !selected.length ? tr('ws.bim.se_pick_el') : undefined)} onClick={doLink} />
        <Tool id="unlink" icon="unlink" label={tr('ws.bim.t_unlink')} off={!canEdit || !selected.length} title={offWhy || undefined} onClick={doUnlink} />
        <Tool id="rule" icon="filter" label={tr('ws.bim.t_link_by_rule_dots')} off={!canEdit} title={offWhy || undefined} onClick={onOpenRule} />
        <span className="bim-be-find"><G n="p6:find" s={14} /><input type="search" aria-label={tr('ws.bim.t_find_in')} placeholder={tr('ws.bim.t_find_in')} value={q} onChange={(e) => setQ(e.target.value)} data-testid="bim-se-find" /></span>
      </div>
      <p className="bim-se-sum" data-testid="bim-se-sum">
        {L && data ? tr('ws.bim.se_linked', { n: linked, t: data.index.length }) : tr('ws.bim.se_stored', { n: counts ? [...counts.values()].reduce((s, x) => s + x, 0) : 0 })}
        {L && L.fromF12 ? ' · ' + tr('ws.bim.se_from_f12', { n: L.fromF12 }) : ''}
        {L && L.stale.length ? <span className="bim-warn" data-testid="bim-se-stale"> · {tr('ws.bim.se_stale', { n: L.stale.length })}</span> : null}
        {L && L.gone.length ? <span className="bim-warn" data-testid="bim-se-gone"> · {tr('ws.bim.se_gone', { n: L.gone.length })}</span> : null}
      </p>
      <div className="bim-se-list" ref={listRef}>
        <table className="bim-se-t"><colgroup><col /><col className="w-d" /><col className="w-t" /><col className="w-t" /><col className="w-d" /></colgroup>
          <thead><tr><th>{tr('ws.bim.t_name')}</th><th>{tr('ws.bim.t_duration')}</th><th>{tr('ws.bim.t_start')}</th><th>{tr('ws.bim.t_finish')}</th><th>{tr('ws.bim.t_elements')}</th></tr></thead>
          <tbody>
            {rows.map((a) => {
              const s = cpm && cpm.S ? cpm.S[a.id] : null;
              const f = cpm && cpm.F ? cpm.F[a.id] : null;
              const n = nOf(a.id);
              return (
                <tr key={a.id} data-act={a.id} data-testid={'bim-se-row-' + a.id} aria-selected={a.id === act} className={marked.has(a.id) ? 'hl' : undefined} tabIndex={0}
                  onClick={() => pickAct(a.id)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pickAct(a.id); } }}>
                  <td>{a.id} {a.name}</td><td className="n">{a.dur} d</td><td>{day(s)}</td><td>{day(f != null && s != null && f > s ? f - 1 : f)}</td><td className="n" data-testid={'bim-se-n-' + a.id}>{n || ''}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
